const assert = require('assert');
const webhookController = require('../src/modules/whatsapp/webhookController');
const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const tenantService = require('../src/modules/tenants/tenantService');
const redis = require('../src/database/redis');

async function run() {
  const secret = (process.env.NEOXY_WEBHOOK_SECRET || '').trim();
  const headers = secret ? { 'x-webhook-secret': secret } : {};
  const fakeRes = { status: () => ({ json: () => {} }) };

  const origGetTenant = tenantService.getTenantByWhatsAppInstance;
  const origEnqueue = messageQueueService.enqueueMessage;
  const origResolveLid = evolutionClient.resolveLidToPhone;
  const origGetHttpClient = evolutionClient.getHttpClient;

  const enqueued = [];
  const fakeTenant = {
    id: 'tenant-test-lid',
    slug: 'tenant-test-lid',
    name: 'Tenant Teste LID',
    active: true,
    parsedSettings: { whatsappSync: { preferences: { ignoreGroups: true } } }
  };

  tenantService.getTenantByWhatsAppInstance = async () => fakeTenant;
  messageQueueService.enqueueMessage = async (payload) => {
    enqueued.push(payload);
  };

  // Speed up grace delay for unit test
  const prevGrace = webhookController.lidGraceDelayMs;
  webhookController.lidGraceDelayMs = 80;

  try {
    // -----------------------------------------------------------------------
    // 1. Race condition: @lid-only event arrives FIRST, paired remoteJidAlt arrives 25ms later
    // -----------------------------------------------------------------------
    const inst = 'inst-test-race-' + Date.now();
    const lid = '189524122574884';
    const keyId1 = 'MSG_RACE_1_' + Date.now();
    evolutionClient.resolveLidToPhone = async () => null;

    const evLidOnly = {
      event: 'messages.upsert',
      instance: inst,
      data: {
        key: { id: keyId1, fromMe: false, remoteJid: `${lid}@lid` },
        pushName: lid,
        message: { conversation: 'Boa tarde, tudo bem?' }
      }
    };
    const evWithAlt = {
      event: 'messages.upsert',
      instance: inst,
      data: {
        key: {
          id: keyId1,
          fromMe: false,
          remoteJid: `${lid}@lid`,
          remoteJidAlt: '555199106294@s.whatsapp.net'
        },
        pushName: 'murilo',
        message: { conversation: 'Boa tarde, tudo bem?' }
      }
    };

    const p1 = webhookController.handleEvolutionWebhook({ body: evLidOnly, headers, query: {}, ip: '127.0.0.1' }, fakeRes);
    await new Promise((r) => setTimeout(r, 25));
    const p2 = webhookController.handleEvolutionWebhook({ body: evWithAlt, headers, query: {}, ip: '127.0.0.1' }, fakeRes);
    await Promise.all([p1, p2]);

    assert.strictEqual(enqueued.length, 1, 'Deve enfileirar exatamente 1 mensagem sem duplicar');
    assert.strictEqual(enqueued[0].customerPhone, '555199106294', 'Deve resolver telefone real e não o @lid');
    assert.strictEqual(enqueued[0].pushName, 'murilo', 'Deve preservar pushName real');
    console.log('✅ Teste 1 OK: @lid-only primeiro + remoteJidAlt segundo -> resolveu telefone real sem duplicar');

    // -----------------------------------------------------------------------
    // 2. Warm Redis cache: @lid-only event without paired event resolves from cache & strips numeric pushName
    // -----------------------------------------------------------------------
    const keyId2 = 'MSG_WARM_2_' + Date.now();
    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst,
          data: {
            key: { id: keyId2, fromMe: false, remoteJid: `${lid}@lid` },
            pushName: lid,
            message: { conversation: 'Segunda mensagem' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );

    assert.strictEqual(enqueued.length, 2, 'Deve enfileirar segunda mensagem via cache LID');
    assert.strictEqual(enqueued[1].customerPhone, '555199106294', 'Cache LID deve retornar telefone canônico');
    assert.strictEqual(enqueued[1].pushName, null, 'PushName numérico igual ao LID deve ser descartado');
    assert.strictEqual(
      enqueued[1].messageKey.remoteJidAlt,
      '555199106294@s.whatsapp.net',
      'messageKey deve ser enriquecida com remoteJidAlt canônico'
    );
    console.log('✅ Teste 2 OK: Cache Redis @lid quente resolve telefone real e higieniza pushName');

    // -----------------------------------------------------------------------
    // 3. Cold unresolvable @lid event must NOT poison dedup lock for delayed remoteJidAlt event
    // -----------------------------------------------------------------------
    const inst3 = 'inst-test-unres-' + Date.now();
    const keyId3 = 'MSG_UNRES_3_' + Date.now();
    evolutionClient.resolveLidToPhone = async () => null;

    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst3,
          data: {
            key: { id: keyId3, fromMe: false, remoteJid: '999888777666555@lid' },
            pushName: '999888777666555',
            message: { conversation: 'Oi' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );
    assert.strictEqual(enqueued.length, 2, 'Evento @lid sem telefone resolvível não deve enfileirar');

    // Now delayed paired event arrives with remoteJidAlt
    await webhookController.handleEvolutionWebhook(
      {
        body: {
          event: 'messages.upsert',
          instance: inst3,
          data: {
            key: {
              id: keyId3,
              fromMe: false,
              remoteJid: '999888777666555@lid',
              remoteJidAlt: '5551988887777@s.whatsapp.net'
            },
            pushName: 'Cliente Real',
            message: { conversation: 'Oi' }
          }
        },
        headers,
        query: {},
        ip: '127.0.0.1'
      },
      fakeRes
    );
    assert.strictEqual(enqueued.length, 3, 'Evento tardio com remoteJidAlt deve ser processado (dedup não envenenado)');
    assert.strictEqual(enqueued[2].customerPhone, '5551988887777');
    console.log('✅ Teste 3 OK: Evento @lid não resolvível não envenena trava de dedup');

    // -----------------------------------------------------------------------
    // 4. sendTextMessage fallback when Evolution API rejects `quoted` with HTTP 400
    //    + parallel @lid composing presence for iOS Multi-Device
    // -----------------------------------------------------------------------
    const postPayloads = [];
    const presencePayloads = [];
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        if (String(url).includes('/chat/sendPresence/')) {
          presencePayloads.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
          return { data: { ok: true } };
        }
        postPayloads.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
        if (payload.quoted) {
          const err = new Error('Request failed with status code 400');
          err.response = { status: 400, data: { message: 'quoted key invalid for lid' } };
          throw err;
        }
        return { data: { key: { id: 'SENT_OK_1' } } };
      }
    });

    const sent1 = await evolutionClient.sendTextMessage(
      'neo-desentupidora-guri',
      '555199106294',
      'Oi, tudo bem?',
      {
        id: 'INCOMING_1',
        fromMe: false,
        remoteJid: '189524122574884@lid',
        remoteJidAlt: '555199106294@s.whatsapp.net',
        participant: ''
      },
      null,
      { delay: 1600, presence: 'composing' }
    );

    assert.ok(sent1?.key?.id === 'SENT_OK_1', 'sendTextMessage deve ter sucesso via fallback sem quoted');
    assert.strictEqual(postPayloads.length, 2, 'Deve tentar com quoted sanitizado e fazer fallback sem quoted');
    assert.strictEqual(
      postPayloads[0].payload.quoted.key.remoteJid,
      '555199106294@s.whatsapp.net',
      'quoted.key.remoteJid deve usar @s.whatsapp.net canônico'
    );
    assert.strictEqual(postPayloads[0].payload.quoted.key.participant, undefined, 'participant vazio deve ser omitido');
    assert.strictEqual(postPayloads[1].payload.quoted, undefined, 'Fallback deve remover quoted');
    assert.strictEqual(postPayloads[1].payload.number, '555199106294@s.whatsapp.net');
    assert.strictEqual(presencePayloads.length, 1, 'Deve disparar presença composing em paralelo para @lid');
    assert.strictEqual(presencePayloads[0].payload.number, '189524122574884@lid');
    assert.strictEqual(presencePayloads[0].payload.presence, 'composing');
    console.log('✅ Teste 4 OK: sendTextMessage sanitiza quoted, faz fallback e dispara composing dual @lid');

    // -----------------------------------------------------------------------
    // 5. sendTextMessage fallback 2: minimal payload when presence/delay also fails
    // -----------------------------------------------------------------------
    const postPayloads2 = [];
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        postPayloads2.push({ url, payload: JSON.parse(JSON.stringify(payload)) });
        if (payload.quoted || payload.presence || payload.delay) {
          const err = new Error('Request failed with status code 400');
          err.response = { status: 400, data: { message: 'invalid presence' } };
          throw err;
        }
        return { data: { key: { id: 'SENT_MINIMAL_OK' } } };
      }
    });

    const sent2 = await evolutionClient.sendTextMessage(
      'neo-desentupidora-guri',
      '555199106294',
      'Resposta garantida',
      { id: 'INCOMING_2', fromMe: false, remoteJid: '555199106294@s.whatsapp.net' },
      null,
      { delay: 2000, presence: 'composing' }
    );
    assert.ok(sent2?.key?.id === 'SENT_MINIMAL_OK', 'Deve cair no fallback mínimo { number, text }');
    assert.strictEqual(postPayloads2.length, 3);
    assert.deepStrictEqual(postPayloads2[2].payload, {
      number: '555199106294@s.whatsapp.net',
      text: 'Resposta garantida'
    });
    console.log('✅ Teste 5 OK: sendTextMessage faz fallback mínimo se presence/delay falhar');

    // -----------------------------------------------------------------------
    // 6. setInstanceSettings always keeps Evolution native readMessages=false
    // -----------------------------------------------------------------------
    let sentSettings = null;
    evolutionClient.getHttpClient = () => ({
      post: async (url, payload) => {
        sentSettings = { url, payload };
        return { data: { ok: true } };
      }
    });
    await evolutionClient.setInstanceSettings('neo-desentupidora-guri', {
      ignoreGroups: true,
      rejectCalls: true,
      alwaysOnline: false,
      readReceipts: true,
      syncContactsOnConnect: true
    });
    assert.strictEqual(sentSettings.payload.readMessages, false, 'readMessages nativo na Evolution deve ficar false');
    assert.strictEqual(sentSettings.payload.alwaysOnline, false);
    console.log('✅ Teste 6 OK: setInstanceSettings mantém readMessages=false na Evolution');

    await redis.del(`wa:lid:${inst}:${lid}`);
    await redis.del(`wa:lid:${inst3}:999888777666555`);

    // -----------------------------------------------------------------------
    // 7. promptFactory.buildSessionPrompt com isAgendaStaff=true sem crash + contextos adaptativos
    // -----------------------------------------------------------------------
    const promptFactory = require('../src/modules/ai/promptFactory');
    const sessionPrompt = promptFactory.buildSessionPrompt(
      {
        id: 't1',
        name: 'Desentupidora Guri',
        parsedSettings: { storeInfo: { city: 'Igrejinha' } },
        parsedModules: ['services', 'appointments', 'billing']
      },
      [],
      [],
      {},
      [],
      '',
      {
        isAgendaStaff: true,
        customerAppointmentsContext: '=== AGENDAMENTOS REAIS ===\n- [ID: a1] Pia',
        customerBillingContext: '=== COBRANÇAS EM ABERTO ===\n- Boleto R$ 200,00'
      }
    );
    assert(sessionPrompt.includes('Igrejinha'), 'Deve incluir cidade da storeInfo sem ReferenceError');
    assert(sessionPrompt.includes('AGENDAMENTOS REAIS'), 'Deve injetar agendamentos do cliente');
    assert(sessionPrompt.includes('COBRANÇAS EM ABERTO'), 'Deve injetar cobranças do cliente');
    console.log('✅ Teste 7 OK: promptFactory com isAgendaStaff=true sem ReferenceError e com contextos adaptativos');

    // -----------------------------------------------------------------------
    // 8. aiService.parseModelResponse extrai e limpa tags adaptativas de agenda e cobrança
    // -----------------------------------------------------------------------
    const aiService = require('../src/modules/ai/aiService');
    const parsedCancel = aiService.parseModelResponse(
      'Sem problemas, Murilo. Já cancelei por aqui! [CANCEL_APPOINTMENT:{"appointmentId":"appt-99","reason":"Mudou planos"}] [SEND_BILLING_FILES] [SENTIMENT:NEUTRAL]'
    );
    assert.strictEqual(parsedCancel.cancelAppointment?.appointmentId, 'appt-99');
    assert.strictEqual(parsedCancel.cancelAppointment?.reason, 'Mudou planos');
    assert.strictEqual(parsedCancel.sendBillingFiles, true);
    assert(!parsedCancel.text.includes('CANCEL_APPOINTMENT'), 'Tag CANCEL_APPOINTMENT não pode vazar');
    assert(!parsedCancel.text.includes('SEND_BILLING_FILES'), 'Tag SEND_BILLING_FILES não pode vazar');

    const parsedResched = aiService.parseModelResponse(
      'Remarcado! [CONFIRM_APPOINTMENT:{"appointmentId":"appt-10"}] [RESCHEDULE_APPOINTMENT:{"appointmentId":"appt-10","newDate":"2026-12-20","newTime":"15:00","reason":"Preferiu tarde"}]'
    );
    assert.strictEqual(parsedResched.confirmAppointment?.appointmentId, 'appt-10');
    assert.strictEqual(parsedResched.rescheduleAppointment?.newDate, '2026-12-20');
    assert.strictEqual(parsedResched.rescheduleAppointment?.newTime, '15:00');
    assert(!parsedResched.text.includes('RESCHEDULE_APPOINTMENT'), 'Tag RESCHEDULE_APPOINTMENT não pode vazar');
    console.log('✅ Teste 8 OK: parseModelResponse extrai e higieniza tags de cancelamento/confirmação/remarcação/cobrança');

    // -----------------------------------------------------------------------
    // 9. Formatação de nome/empresa + artigo o/a para confirmação em 3 balões
    // -----------------------------------------------------------------------
    const agendaService = require('../src/modules/business/agendaService');
    assert.strictEqual(agendaService.formatClientGreetingName('Murilo Henrique Wilbert'), 'Murilo');
    assert.strictEqual(agendaService.formatClientGreetingName('Ferragens Modelo Ltda'), 'Ferragens Modelo');
    assert.strictEqual(agendaService.getServiceArticle('Desentupimento de Pia'), 'o');
    assert.strictEqual(agendaService.getServiceArticle('Limpeza de Fossa'), 'a');
    console.log('✅ Teste 9 OK: saudação pessoa/empresa e artigo o/a validados');

    // -----------------------------------------------------------------------
    // 10. Cancelamento/reconfirmação adaptativa pela IA com isolamento Anti-IDOR
    // -----------------------------------------------------------------------
    const prisma = require('../src/database/prisma');
    const tenantService = require('../src/modules/tenants/tenantService');
    const guri = await tenantService.getTenantBySlug('desentupidora-guri');
    if (guri) {
      const ownerPhone = '5551999112233';
      const otherPhone = '5551988445566';
      const futureAt = new Date(Date.now() + 48 * 3600 * 1000);
      const appt = await prisma.appointment.create({
        data: {
          tenantId: guri.id,
          title: 'Limpeza de Fossa',
          address: 'Rua Teste Adaptativo, 50',
          customerName: 'Carlos Teste',
          customerPhone: ownerPhone,
          scheduledAt: futureAt,
          status: 'CONFIRMED',
          confirmationStatus: 'CONFIRMED',
          agreedDuration: 60,
          source: 'PANEL'
        }
      });
      try {
        // Confirmação em 3 balões separados
        const sentConf = await agendaService.sendAppointmentConfirmation(guri, appt.id, null);
        assert.strictEqual(sentConf.bubbles.length, 3, 'Confirmação automática deve gerar exatamente 3 balões');
        assert.strictEqual(sentConf.bubbles[0], 'Olá, Carlos! Tudo bem?');
        assert(sentConf.bubbles[1].includes('Passando para confirmar a *Limpeza de Fossa* agendada'));
        assert(sentConf.bubbles[2].includes('Podemos confirmar o serviço?'));

        // Outro telefone tentando cancelar o agendamento de Carlos (Anti-IDOR) -> BLOQUEADO!
        const idorTry = await agendaService.cancelAppointmentByCustomerAi({
          tenant: guri,
          customerPhone: otherPhone,
          appointmentId: appt.id,
          reason: 'Ataque IDOR'
        });
        assert.strictEqual(idorTry.updated, false, 'Outro telefone não pode cancelar compromisso de terceiros');

        // Próprio cliente cancelando após confirmar -> CANCELLED no painel!
        const okCancel = await agendaService.cancelAppointmentByCustomerAi({
          tenant: guri,
          customerPhone: ownerPhone,
          appointmentId: appt.id,
          reason: 'Mudou de ideia'
        });
        assert.strictEqual(okCancel.updated, true);
        assert.strictEqual(okCancel.appointment.status, 'CANCELLED');
        assert.strictEqual(okCancel.appointment.confirmationStatus, 'DECLINED');

        // Próprio cliente reconfirmando depois -> CONFIRMED novamente!
        const okReconfirm = await agendaService.confirmAppointmentByCustomerAi({
          tenant: guri,
          customerPhone: ownerPhone,
          appointmentId: appt.id
        });
        assert.strictEqual(okReconfirm.updated, true);
        assert.strictEqual(okReconfirm.appointment.status, 'CONFIRMED');
        assert.strictEqual(okReconfirm.appointment.confirmationStatus, 'CONFIRMED');
        console.log('✅ Teste 10 OK: 3 balões + cancelamento/reconfirmação adaptativa no painel + Anti-IDOR validado');
      } finally {
        await prisma.appointment.deleteMany({ where: { id: appt.id } });
        await prisma.chatMessage.deleteMany({ where: { tenantId: guri.id, customerPhone: ownerPhone } });
        await prisma.chatSession.deleteMany({ where: { tenantId: guri.id, customerPhone: ownerPhone } });
        await prisma.systemNotification.deleteMany({
          where: { targetTenantId: guri.id, message: { contains: 'Carlos Teste' } }
        });
      }

      // -----------------------------------------------------------------------
      // TESTE 11: Contexto de agenda da equipe exclusivo para isAgendaStaff + tags [EDIT_APPOINTMENT]/[STAFF_CANCEL_APPOINTMENT]
      // -----------------------------------------------------------------------
      const parsedStaffEdit = aiService.parseModelResponse(
        'Encontrei o serviço do João! [EDIT_APPOINTMENT:{"appointmentId":"appt-edit-1","customerQuery":"João Silva","newDate":"2027-02-20","newTime":"10:30"}]'
      );
      assert.strictEqual(parsedStaffEdit.editAppointment?.appointmentId, 'appt-edit-1');
      assert.strictEqual(parsedStaffEdit.editAppointment?.newDate, '2027-02-20');
      assert.strictEqual(parsedStaffEdit.editAppointment?.newTime, '10:30');
      assert.ok(!parsedStaffEdit.text.includes('EDIT_APPOINTMENT'));

      const parsedStaffCancel = aiService.parseModelResponse(
        'Serviço cancelado na agenda! [STAFF_CANCEL_APPOINTMENT:{"appointmentId":"appt-cancel-1","customerQuery":"Carlos","reason":"Cancelado pela equipe"}]'
      );
      assert.strictEqual(parsedStaffCancel.staffCancelAppointment?.appointmentId, 'appt-cancel-1');
      assert.ok(!parsedStaffCancel.text.includes('STAFF_CANCEL_APPOINTMENT'));

      const staffOnlyPrompt = promptFactory.buildSessionPrompt(
        guri,
        [],
        [{ role: 'user', content: 'troca o serviço do João' }],
        {},
        [],
        '',
        {
          isAgendaStaff: true,
          staffAgendaContext: '=== AGENDA ATUAL DA EMPRESA ===\n- [ID: secret-1] Cliente: João Secreto'
        }
      );
      assert.ok(staffOnlyPrompt.includes('João Secreto'), 'Operador autorizado deve receber a agenda da empresa');

      const clientPromptNoLeak = promptFactory.buildSessionPrompt(
        guri,
        [],
        [{ role: 'user', content: 'troca o serviço do João' }],
        {},
        [],
        '',
        {
          isAgendaStaff: false,
          staffAgendaContext: '=== AGENDA ATUAL DA EMPRESA ===\n- [ID: secret-1] Cliente: João Secreto'
        }
      );
      assert.ok(!clientPromptNoLeak.includes('João Secreto'), 'Cliente comum NUNCA pode receber a agenda de terceiros');
      console.log('✅ Teste 11 OK: Isolamento do contexto de agenda da equipe e parser de edição/cancelamento');

      // -----------------------------------------------------------------------
      // TESTE 12: Fluxo real de edição de agendamento por operador autorizado (2 etapas: Resumo -> Sim) + bloqueio para não autorizado
      // -----------------------------------------------------------------------
      const staffPhone = '5551988881111';
      const outsiderPhone = '5551988882222';
      const clientPhone = '5551988883333';
      const staffContact = await prisma.whatsAppContact.upsert({
        where: { tenantId_phone: { tenantId: guri.id, phone: staffPhone } },
        update: { name: 'Operador Teste', canUseAgendaCommand: true },
        create: { tenantId: guri.id, phone: staffPhone, name: 'Operador Teste', canUseAgendaCommand: true }
      });
      const editAppt = await prisma.appointment.create({
        data: {
          tenantId: guri.id,
          title: 'Limpeza de Fossa',
          customerName: 'Padaria Central Teste',
          customerPhone: clientPhone,
          address: 'Rua Independência, 120, Igrejinha',
          scheduledAt: agendaService.buildDateInTimeZone(2027, 2, 15, 14, 30, 'America/Sao_Paulo'),
          status: 'CONFIRMED',
          confirmationStatus: 'CONFIRMED',
          agreedDuration: 60
        }
      });

      try {
        // Não autorizado NÃO pode editar agendamento de terceiros
        const deniedEdit = await agendaService.createOrUpdateOperatorEditDraft({
          tenant: guri,
          operatorPhone: outsiderPhone,
          editPayload: { appointmentId: editAppt.id, newDate: '2027-02-20', newTime: '10:00' },
          instanceName: null
        });
        assert.strictEqual(deniedEdit.handled, false);
        assert.strictEqual(deniedEdit.reason, 'unauthorized');

        // Operador autorizado busca por nome ("Padaria Central") e pede nova data/hora
        const editDraftRes = await agendaService.createOrUpdateOperatorEditDraft({
          tenant: guri,
          operatorPhone: staffPhone,
          editPayload: { customerQuery: 'Padaria Central', newDate: '2027-02-20', newTime: '10:00' },
          instanceName: null
        });
        assert.strictEqual(editDraftRes.handled, true);
        assert.strictEqual(editDraftRes.action, 'awaiting_confirm');
        assert.ok(editDraftRes.text.includes('Confirmar Alteração na Agenda'));
        assert.ok(editDraftRes.text.includes('20/02/2027'));
        assert.ok(editDraftRes.text.includes('10:00h'));
        assert.ok(editDraftRes.text.includes('antes: 15/02/2027'));
        assert.ok(editDraftRes.text.includes('Rua Independência, 120'));

        // Operador confirma com "Sim" -> atualiza no banco e reativa confirmação automática
        const commitRes = await agendaService.handleOperatorPendingDraftTurn({
          tenant: guri,
          operatorPhone: staffPhone,
          text: 'Sim',
          instanceName: null
        });
        assert.strictEqual(commitRes.handled, true);
        assert.strictEqual(commitRes.action, 'updated');
        assert.strictEqual(commitRes.appointment.id, editAppt.id);
        assert.strictEqual(commitRes.appointment.confirmationStatus, 'PENDING');
        assert.strictEqual(
          agendaService.formatDateIsoLocal(commitRes.appointment.scheduledAt, 'America/Sao_Paulo'),
          '2027-02-20'
        );
        assert.strictEqual(
          agendaService.formatTimeBr(commitRes.appointment.scheduledAt, 'America/Sao_Paulo'),
          '10:00'
        );
        console.log('✅ Teste 12 OK: Edição de agendamento em 2 etapas por operador autorizado + bloqueio de terceiros');

        // -----------------------------------------------------------------------
        // TESTE 13: Modo "Somente Automações" (aiMasterEnabled=false) bloqueia chat livre mas mantém confirmação Sim/Não ativa
        // -----------------------------------------------------------------------
        const guriAutomationOnly = {
          ...guri,
          parsedSettings: {
            ...(guri.parsedSettings || {}),
            botFeatures: {
              ...((guri.parsedSettings && guri.parsedSettings.botFeatures) || {}),
              aiMasterEnabled: false
            }
          }
        };

        // Cliente sem confirmação pendente recebe pausa do Kill Switch
        const blockedChat = await messageQueueService.processQueueItemDirect({
          tenant: guriAutomationOnly,
          customerPhone: outsiderPhone,
          text: 'Oi, qual o preço?'
        });
        assert.strictEqual(blockedChat.pausedByKillSwitch, true);

        // Cliente com confirmação AWAITING_REPLY respondendo "Sim" É confirmado mesmo com IA livre desligada!
        await prisma.appointment.update({
          where: { id: editAppt.id },
          data: { confirmationStatus: 'AWAITING_REPLY' }
        });
        const confWhileOff = await messageQueueService.processQueueItemDirect({
          tenant: guriAutomationOnly,
          customerPhone: clientPhone,
          text: 'Sim, confirmado!'
        });
        assert.strictEqual(confWhileOff.agendaConfirmation?.handled, true);
        assert.strictEqual(confWhileOff.agendaConfirmation?.decision, 'YES');
        assert.ok(confWhileOff.text.includes('Perfeito, Padaria Central Teste. Qualquer coisa é só chamar por aqui!'));
        console.log('✅ Teste 13 OK: Modo somente automações pausa chat livre mas mantém confirmação Sim/Não ativa');
      } finally {
        await prisma.appointment.deleteMany({ where: { id: editAppt.id } });
        await prisma.whatsAppContact.deleteMany({ where: { id: staffContact.id } });
        await prisma.chatMessage.deleteMany({
          where: { tenantId: guri.id, customerPhone: { in: [staffPhone, outsiderPhone, clientPhone] } }
        });
        await prisma.chatSession.deleteMany({
          where: { tenantId: guri.id, customerPhone: { in: [staffPhone, outsiderPhone, clientPhone] } }
        });
        await prisma.systemNotification.deleteMany({
          where: { targetTenantId: guri.id, message: { contains: 'Padaria Central Teste' } }
        });
      }
    }

    console.log('\n🎉 Todos os 13 testes do pipeline WhatsApp @lid, 3 balões, edição pela equipe e modo automação passaram!');
  } finally {
    webhookController.lidGraceDelayMs = prevGrace;
    tenantService.getTenantByWhatsAppInstance = origGetTenant;
    messageQueueService.enqueueMessage = origEnqueue;
    evolutionClient.resolveLidToPhone = origResolveLid;
    evolutionClient.getHttpClient = origGetHttpClient;
  }
}

run().catch((err) => {
  console.error('❌ Falha nos testes:', err);
  process.exit(1);
});
