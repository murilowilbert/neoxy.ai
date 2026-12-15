/**
 * Suíte Automatizada de Regressão, Governança Super Admin, Concorrência & Persistência
 * Valida:
 *  1. Sanitização de settings e invalidação imediata do cache `instance:<instanceName>`
 *  2. Governança Super Admin (`whatsappCapabilities`) + anti-escalação via `PUT /settings`
 *  3. Webhook Evolution: resolução `@lid` via `remoteJidAlt`, dedup Redis/memória e rajada de 30 webhooks sem HTTP 429
 *  4. Persistência de mídia em `MediaAsset` (sobrevive mesmo após remoção do disco local) + headers OWASP
 *  5. Idempotência de `bootstrap.js` (`_pilotSeeded`) — não reativa módulo desabilitado nem ressuscita demo data
 *  6. Triagem de emergência da Desentupidora Guri (coleta endereço antes do [HANDOFF]) + presets `guri_services`
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const http = require('http');

const { app } = require('../src/server');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');
const tenantService = require('../src/modules/tenants/tenantService');
const authService = require('../src/modules/auth/authService');
const promptFactory = require('../src/modules/ai/promptFactory');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const whatsappSyncService = require('../src/modules/whatsapp/whatsappSyncService');
const webhookController = require('../src/modules/whatsapp/webhookController');
const agendaService = require('../src/modules/business/agendaService');
const crmExtensions = require('../src/modules/business/crmExtensionsService');
const realtimeBus = require('../src/modules/realtime/realtimeBus');
const redis = require('../src/database/redis');

async function requestHttp(baseUrl, method, urlPath, { token, body, extraHeaders } = {}) {
  const headers = { ...(extraHeaders || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, text, json, buffer: Buffer.from(text, 'latin1') };
}

function pass(label) {
  console.log(`  ✅ ${label}`);
}

async function main() {
  console.log('\n🛡️ Iniciando Suíte de Escala, Governança, Webhook & Persistência NEO...\n');

  await ensureDatabaseReady();

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const guriSlug = 'desentupidora-guri';
  const initialGuri = await tenantService.getTenantBySlug(guriSlug);
  assert(initialGuri, 'Tenant desentupidora-guri deve existir');

  const initialGuriSettings = JSON.parse(JSON.stringify(initialGuri.parsedSettings || {}));
  const initialGuriModules = [...(initialGuri.parsedModules || [])];
  const createdUploadFilenames = [];
  const createdContactPhones = [];
  const createdApptIds = [];
  const originalEnqueue = messageQueueService.enqueueMessage.bind(messageQueueService);

  try {
    const adminUser = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
    const guriOwner = await prisma.user.findFirst({
      where: { memberships: { some: { tenantId: initialGuri.id } }, role: 'USER' }
    });
    assert(adminUser, 'SUPER_ADMIN deve existir');
    assert(guriOwner, 'Usuário dono da Desentupidora Guri deve existir');

    const adminToken = authService.generateToken(adminUser);
    const ownerToken = authService.generateToken(guriOwner);

    // 1. Sanitização de settings + invalidação imediata do cache instance:
    const session = await whatsappSyncService.ensureSessionRecord(initialGuri);
    const cachedBefore = await tenantService.getTenantByWhatsAppInstance(session.instanceName);
    assert(cachedBefore, 'Tenant deve carregar por instanceName');

    await tenantService.updateTenantSettings(guriSlug, {
      '0': '{',
      '1': '"',
      botFeatures: { ...(initialGuriSettings.botFeatures || {}), aiMasterEnabled: false }
    });

    const cachedAfterOff = await tenantService.getTenantByWhatsAppInstance(session.instanceName);
    assert.strictEqual(cachedAfterOff.parsedSettings['0'], undefined, 'Chaves numéricas espúrias devem ser removidas');
    assert.strictEqual(
      cachedAfterOff.parsedSettings.botFeatures.aiMasterEnabled,
      false,
      'Cache instance:<name> deve refletir Kill Switch imediatamente após alteração'
    );

    await tenantService.updateTenantSettings(guriSlug, {
      botFeatures: { ...(initialGuriSettings.botFeatures || {}), aiMasterEnabled: true }
    });
    pass('1. Settings sanitizados contra string-spread e cache instance:<name> invalidado em tempo real');

    // 2. Governança Super Admin (whatsappCapabilities) + Anti-Escalação
    const capRes = await requestHttp(baseUrl, 'PATCH', `/api/admin/tenants/${guriSlug}/whatsapp-capabilities`, {
      token: adminToken,
      body: { preset: 'guri_services' }
    });
    assert.strictEqual(capRes.status, 200);
    assert.strictEqual(capRes.json.whatsappCapabilities.pdfReading, false, 'Preset guri_services desativa pdfReading');
    assert.strictEqual(capRes.json.whatsappCapabilities.audioUnderstanding, true);

    // Usuário comum NÃO pode escalar whatsappCapabilities via PUT /settings
    const escRes = await requestHttp(baseUrl, 'PUT', `/api/tenants/${guriSlug}/settings`, {
      token: ownerToken,
      body: {
        settings: {
          whatsappCapabilities: { pdfReading: true, whatsappEnabled: true },
          botFeatures: { pdfReadingEnabled: true }
        }
      }
    });
    assert.strictEqual(escRes.status, 200);
    assert.strictEqual(
      escRes.json.tenant.parsedSettings.whatsappCapabilities.pdfReading,
      false,
      'Usuário comum não pode sobrescrever whatsappCapabilities definidas pelo Admin'
    );

    // Valida interseção em getBotFeatures e promptFactory
    const refreshedGuri = await tenantService.getTenantBySlug(guriSlug);
    const effective = messageQueueService.getBotFeatures(refreshedGuri);
    assert.strictEqual(effective.pdfReadingEnabled, false, 'Runtime deve respeitar bloqueio do Admin mesmo se tenant ligar botFeatures.pdfReadingEnabled');
    const promptGuri = promptFactory.buildSystemPrompt(refreshedGuri);
    assert(!promptGuri.includes('[DOC_EXTRACT:'), 'Prompt não deve injetar DOC_EXTRACT quando pdfReading está OFF pelo Admin');
    assert(promptGuri.includes('Antes de acionar [HANDOFF]'), 'Prompt da Guri deve instruir coleta de endereço antes de [HANDOFF]');

    // Usuário comum NÃO pode acessar rota Admin
    const forbiddenAdmin = await requestHttp(baseUrl, 'PATCH', `/api/admin/tenants/${guriSlug}/whatsapp-capabilities`, {
      token: ownerToken,
      body: { pdfReading: true }
    });
    assert.strictEqual(forbiddenAdmin.status, 403);
    pass('2. Governança Super Admin (whatsappCapabilities) + Anti-Escalação e triagem Guri validados');

    // 3. Webhook @lid, dedupe Redis/memória e rajada de 30 mensagens concorrentes sem 429
    const resolvedLid = webhookController.resolveCustomerPhone({
      remoteJid: '99887766554433@lid',
      remoteJidAlt: '5551988776655@s.whatsapp.net'
    });
    assert.strictEqual(resolvedLid, '5551988776655', 'Deve resolver telefone real quando remoteJid for @lid');

    const enqueuedEvents = [];
    messageQueueService.enqueueMessage = async (payload) => {
      enqueuedEvents.push(payload);
    };

    const allTenants = await tenantService.listTenants();
    const tenantSessions = [];
    for (const t of allTenants.slice(0, 5)) {
      const s = await whatsappSyncService.ensureSessionRecord(t);
      tenantSessions.push({ tenant: t, instanceName: s.instanceName });
    }

    // Dispara 30 webhooks simultâneos + 1 duplicado intencional
    const webhookSecret = (process.env.NEOXY_WEBHOOK_SECRET || '').trim();
    const webhookHeaders = webhookSecret ? { 'x-webhook-secret': webhookSecret } : undefined;
    const dupId = `DUP-TEST-${Date.now()}`;
    const burstPromises = [];
    for (let i = 0; i < 30; i++) {
      const ts = tenantSessions[i % tenantSessions.length];
      const msgId = i === 0 || i === 15 ? dupId : `BURST-${Date.now()}-${i}`;
      const instanceToUse = i === 15 ? tenantSessions[0].instanceName : ts.instanceName;
      burstPromises.push(
        requestHttp(baseUrl, 'POST', '/api/webhooks/whatsapp', {
          extraHeaders: webhookHeaders,
          body: {
            event: 'MESSAGES_UPSERT',
            instance: instanceToUse,
            data: {
              key: {
                id: msgId,
                fromMe: false,
                remoteJid: i % 3 === 0 ? `11223344${i}@lid` : `555199000${String(i).padStart(4, '0')}@s.whatsapp.net`,
                remoteJidAlt: i % 3 === 0 ? `555199111${String(i).padStart(4, '0')}@s.whatsapp.net` : undefined
              },
              pushName: `Cliente ${i}`,
              message: { conversation: `Teste carga ${i}` }
            }
          }
        })
      );
    }

    const burstResponses = await Promise.all(burstPromises);
    await new Promise((r) => setTimeout(r, 150));

    const status429Count = burstResponses.filter((r) => r.status === 429).length;
    assert.strictEqual(status429Count, 0, 'Webhook NUNCA deve retornar HTTP 429 em rajadas multi-tenant');
    assert.strictEqual(burstResponses.every((r) => r.status === 200), true, 'Todos os webhooks devem responder 200');
    assert.strictEqual(enqueuedEvents.length, 29, 'Mensagem com mesmo key.id deve ser deduplicada (30 -> 29)');
    pass('3. Webhook: resolução @lid, dedup por key.id e rajada de 30 webhooks sem HTTP 429');

    // 4. Persistência de imagem via MediaAsset mesmo sem arquivo no disco (simula redeploy Coolify)
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    const upRes = await requestHttp(baseUrl, 'POST', `/api/tenants/${guriSlug}/media/upload`, {
      token: ownerToken,
      body: {
        mimeType: 'image/png',
        fileBase64: `data:image/png;base64,${png1x1.toString('base64')}`
      }
    });
    assert.strictEqual(upRes.status, 200, 'Upload PNG deve retornar 200');
    assert.strictEqual(upRes.json.persistedInDatabase, true, 'Imagem deve ser persistida em MediaAsset');
    const uploadedUrl = upRes.json.url;
    const filename = path.basename(uploadedUrl);
    createdUploadFilenames.push(filename);

    // Apaga o arquivo local em uploads/ para simular container novo pós-redeploy
    const diskPath = path.join(__dirname, '..', 'uploads', filename);
    if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);

    const fetchImgRes = await fetch(`${baseUrl}${uploadedUrl}`);
    assert.strictEqual(fetchImgRes.status, 200, 'Imagem removida do disco deve continuar sendo servida via MediaAsset do banco');
    assert.strictEqual(fetchImgRes.headers.get('x-content-type-options'), 'nosniff');
    assert(String(fetchImgRes.headers.get('content-security-policy') || '').includes('sandbox'));
    pass('4. Upload de imagem persiste em MediaAsset no banco e sobrevive à perda do disco efêmero no redeploy');

    // 5. Idempotência de bootstrap.js (_pilotSeeded)
    const beforeMods = [...refreshedGuri.parsedModules];
    const withoutAppointments = beforeMods.filter((m) => m !== 'appointments');
    await tenantService.updateTenantSettings(guriSlug, {}, { enabledModules: withoutAppointments });
    await ensureDatabaseReady();
    const afterBoot = await tenantService.getTenantBySlug(guriSlug);
    assert(
      !afterBoot.parsedModules.includes('appointments'),
      'ensureDatabaseReady() pós-_pilotSeeded NÃO pode reativar módulo desabilitado pelo Admin'
    );
    pass('5. Bootstrap pós-_pilotSeeded preserva 100% os módulos desabilitados entre redeploys');

    // Reativa módulos da Guri antes dos testes de Agenda/SSE
    await tenantService.updateTenantSettings(guriSlug, initialGuriSettings, { enabledModules: initialGuriModules });
    const guriLive = await tenantService.getTenantBySlug(guriSlug);

    // 6. Fixação de contato (pinned first) + match do 9º dígito BR (ex: +555199106294 <-> 5551999106294)
    const staffNo9 = '555199106294';
    const staffWith9 = '5551999106294';
    createdContactPhones.push(staffNo9, '5551999887700');

    const cNormal = await crmExtensions.upsertContact(guriLive.id, {
      phone: '5551999887700',
      name: 'Contato Recente Teste'
    });
    const cToPin = await crmExtensions.upsertContact(guriLive.id, {
      phone: staffNo9,
      name: 'Murilo Operador Teste',
      aiBlocked: true,
      canUseAgendaCommand: true,
      contactRole: 'STAFF'
    });

    const pinRes = await requestHttp(baseUrl, 'PATCH', `/api/tenants/${guriSlug}/contacts/${cToPin.id}/pin`, {
      token: ownerToken,
      body: { pinned: true }
    });
    assert.strictEqual(pinRes.status, 200);
    assert.strictEqual(pinRes.json.contact.pinned, true);

    const listedContacts = await crmExtensions.listContacts(guriLive.id);
    assert.strictEqual(listedContacts[0].id, cToPin.id, 'Contato fixado deve aparecer em 1º lugar na lista');
    assert.strictEqual(await crmExtensions.isPhoneAiBlocked(guriLive.id, staffWith9), true, 'Deve casar aiBlocked ignorando 9º dígito BR');
    const matchedOp = await agendaService.isAuthorizedAgendaOperator(guriLive.id, staffWith9);
    assert(matchedOp && matchedOp.id === cToPin.id, 'Deve reconhecer operador !agenda mesmo com variação de 9º dígito');
    pass('6. Fixar contato no topo + variação de 9º dígito BR validados');

    // 7. Agenda WhatsApp: formato padrão, busca 3 níveis (Client -> WhatsAppContact + PNG -> A preencher), correções iterativas e delay/base64 Evolution
    const clientMatchRow = await prisma.client.create({
      data: {
        tenantId: guriLive.id,
        tradeName: 'Joao Sistema Teste',
        phone: '5551992223344',
        address: 'Rua Independência, 500, Centro, Taquara'
      }
    });

    const waContactLookupPhone = '5551993334455';
    createdContactPhones.push(waContactLookupPhone);
    await crmExtensions.upsertContact(guriLive.id, {
      phone: waContactLookupPhone,
      name: 'Mariana Contato WA Teste'
    });

    try {
      // Nível 1: Cliente cadastrado em Client
      const draftClient = await agendaService.createOrUpdateOperatorDraft({
        tenant: guriLive,
        operatorPhone: staffNo9,
        booking: {
          customerName: 'Joao Sistema Teste',
          serviceName: 'Limpeza de Caixa',
          date: '2026-12-25',
          time: '10:00'
        }
      });
      assert.strictEqual(draftClient.action, 'awaiting_confirm');
      assert(draftClient.text.includes('_*Confirmar Agendamento:*_'));
      assert(draftClient.text.includes('Celular: *+55 (51) 99222-3344*'));
      assert(draftClient.text.includes('Cidade: *Taquara*'));

      // Nível 2: Não está em Client, acha em WhatsAppContact e gera cartão PNG > 5KB
      const draftWa = await agendaService.createOrUpdateOperatorDraft({
        tenant: guriLive,
        operatorPhone: staffNo9,
        booking: {
          customerName: 'Mariana Contato WA Teste',
          serviceName: 'Desentupimento de pia',
          date: '2026-12-25',
          time: '11:00',
          localAddress: 'Rua Osvaldo Cruz, 417, Centro',
          city: 'Igrejinha'
        }
      });
      assert.strictEqual(draftWa.draft.contactSource, 'whatsapp_contact');
      assert(draftWa.contactCardDataUrl && draftWa.contactCardDataUrl.startsWith('data:image/png;base64,'));
      const pngBytes = Buffer.from(draftWa.contactCardDataUrl.split(',')[1], 'base64').length;
      assert(pngBytes > 5000, `PNG do cartão de contato deve ser > 5KB (atual: ${pngBytes})`);

      // Nível 3: Não encontrado em nenhum lugar -> Celular: (A preencher) + correção iterativa antes de confirmar
      const cmdStep1 = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: 'Agenda:\nPessoa Inexistente\n25/12\nRua das Flores, 10, Parobé\nLimpeza de Fossa'
      });
      assert(cmdStep1.agendaCommand?.handled, 'Sintaxe "Agenda:\\n..." deve ser reconhecida');
      assert.strictEqual(cmdStep1.agendaCommand.action, 'awaiting_confirm');
      assert(cmdStep1.text.includes('Celular: (A preencher)'), 'Contato não encontrado deve exibir (A preencher)');

      // Correção 1: altera o nome para um contato real do WhatsApp
      const corrName = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: 'O nome é Mariana Contato WA Teste'
      });
      assert.strictEqual(corrName.agendaCommand?.action, 'awaiting_confirm');
      assert(corrName.text.includes('Nome: *Mariana Contato WA Teste*'));
      assert(corrName.text.includes('Celular: *+55 (51) 99333-4455*'));
      assert(corrName.agendaCommand.contactCardDataUrl, 'Correção de nome para contato WA deve gerar cartão PNG');

      // Correção 2: altera horário mantendo nome/celular/local/cidade
      const corrTime = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: 'Horário 16:30'
      });
      assert.strictEqual(corrTime.agendaCommand?.action, 'awaiting_confirm');
      assert(corrTime.text.includes('Nome: *Mariana Contato WA Teste*'));
      assert(corrTime.text.includes('Horário: *16:30h*'));

      // Correção 3: pedir para limpar contato não pode cancelar rascunho
      const corrClear = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: 'Não é esse contato, deixa em branco que eu preencho depois'
      });
      assert.strictEqual(corrClear.agendaCommand?.action, 'awaiting_confirm', 'Pedir para deixar em branco NÃO pode cancelar o rascunho');
      assert(corrClear.text.includes('Nome: *Mariana Contato WA Teste*'));
      assert(corrClear.text.includes('Celular: (A preencher)'));
      assert(corrClear.text.includes('Horário: *16:30h*'));
      assert(!corrClear.agendaCommand.contactCardDataUrl, 'Quando celular é limpo, não deve enviar cartão de foto');

      // Correção 4: informa o celular novamente e confirma com SIM
      const corrSetPhoneAgain = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: `Celular ${waContactLookupPhone}`
      });
      assert.strictEqual(corrSetPhoneAgain.agendaCommand?.action, 'awaiting_confirm');
      assert(corrSetPhoneAgain.text.includes('Celular: *+55 (51) 99333-4455*'));

      // Confirma com SIM
      const cmdStep2 = await messageQueueService.processQueueItemDirect({
        tenant: guriLive,
        customerPhone: staffNo9,
        text: 'SIM'
      });
      assert.strictEqual(cmdStep2.agendaCommand?.action, 'saved');
      const savedCorr = cmdStep2.agendaCommand.appointment;
      createdApptIds.push(savedCorr.id);
      assert.strictEqual(savedCorr.customerName, 'Mariana Contato WA Teste');
      assert.strictEqual(savedCorr.customerPhone, waContactLookupPhone);
      assert.strictEqual(agendaService.formatTimeBr(savedCorr.scheduledAt, 'America/Sao_Paulo'), '16:30');

      // Valida conversão exata de fuso horário (08:00 BRT = 11:00 UTC)
      const builtBrDate = agendaService.buildDateInTimeZone(2027, 1, 7, 8, 0, 'America/Sao_Paulo');
      assert.strictEqual(builtBrDate.toISOString(), '2027-01-07T11:00:00.000Z');
      assert.strictEqual(agendaService.formatTimeBr(builtBrDate, 'America/Sao_Paulo'), '08:00');

      // Valida preservação de número ao editar apenas nome da rua
      assert.strictEqual(
        agendaService.mergeLocalAddressPreservingNumber('Rua Oscar Lindaum, 2273', 'rua oscar linden'),
        'Rua Oscar Linden, 2273',
        'Editar apenas nome da rua deve preservar o número original'
      );

      // Verifica delay+presence, base64 cru, sendTypingIndicator dual (@s/@lid) e ordem de envio (texto antes da foto sem legenda)
      const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
      assert.strictEqual(evolutionClient.resolveTargetNumber('189524122574884@lid'), '', '@lid nunca deve ir para sendText/sendMedia');
      assert.strictEqual(
        messageQueueService.getPresenceTarget(staffNo9, { remoteJid: '189524122574884@lid' }),
        staffNo9
      );

      const origHttp = evolutionClient.getHttpClient.bind(evolutionClient);
      const postedPayloads = [];
      evolutionClient.getHttpClient = () => ({
        post: async (url, data) => {
          postedPayloads.push({ url, data });
          return { data: { ok: true } };
        }
      });
      try {
        await evolutionClient.sendTextMessage('inst-test', '5551999990000', 'Teste delay', null, null, { delay: 1850 });
        await evolutionClient.sendTypingIndicator('inst-test', staffNo9, 1800, null, '189524122574884@lid');
        await evolutionClient.sendMediaMessage('inst-test', '5551999990000', draftWa.contactCardDataUrl, '', 'image');
        const streetInit = await agendaService.createOrUpdateOperatorDraft({
          tenant: guriLive,
          operatorPhone: staffNo9,
          booking: {
            customerName: 'Mariana Contato WA Teste',
            serviceName: 'Desentupimento de pia',
            date: '2027-01-07',
            time: '08:00',
            localAddress: 'Rua Oscar Lindaum, 2273',
            city: 'Taquara'
          },
          instanceName: 'inst-test',
          lastMessageKey: { id: 'K1', remoteJid: '189524122574884@lid' }
        });
        const streetEdit = await agendaService.createOrUpdateOperatorDraft({
          tenant: guriLive,
          operatorPhone: staffNo9,
          existingDraft: streetInit.draft,
          booking: { localAddress: 'rua oscar linden' }
        });
        assert.strictEqual(streetEdit.draft.localAddress, 'Rua Oscar Linden, 2273');
      } finally {
        evolutionClient.getHttpClient = origHttp;
        await prisma.chatSession.updateMany({
          where: { tenantId: guriLive.id, customerPhone: staffNo9 },
          data: { state: 'IDLE', stateData: null }
        }).catch(() => {});
      }
      const presencePayloads = postedPayloads.filter((p) => p.url.includes('/chat/sendPresence/'));
      assert(presencePayloads.some((p) => p.data.number === staffNo9 && p.data.presence === 'composing'));
      assert(presencePayloads.some((p) => p.data.number === '189524122574884@lid' && p.data.presence === 'composing'));

      const msgPayloads = postedPayloads.filter((p) => p.url.includes('/message/'));
      assert.strictEqual(msgPayloads[0].data.delay, 1850, 'sendTextMessage deve enviar delay quando fornecido');
      assert.strictEqual(msgPayloads[0].data.presence, 'composing', 'sendTextMessage com delay deve incluir presence: composing');
      assert(!String(msgPayloads[1].data.media).startsWith('data:'), 'sendMediaMessage deve remover prefixo data: URI');
      assert.strictEqual(msgPayloads[1].data.mimetype, 'image/png');
      assert(msgPayloads[2].url.includes('/message/sendText/'), 'Texto de confirmação deve ser enviado PRIMEIRO');
      assert(msgPayloads[3].url.includes('/message/sendMedia/'), 'Cartão horizontal deve ser enviado DEPOIS da mensagem');
      assert.strictEqual(msgPayloads[3].data.caption, '', 'Cartão horizontal deve ir avulso sem legenda para não cortar no iOS');
      assert.strictEqual(msgPayloads[2].data.number, staffNo9);

      // Confirmação de agendamento via ÁUDIO no WhatsApp deve atualizar painel + notificação + SSE
      const audioConfPhone = '5551994445566';
      createdContactPhones.push(audioConfPhone);
      const audioAppt = await prisma.appointment.create({
        data: {
          tenantId: guriLive.id,
          title: 'Limpeza de Fossa',
          address: 'Rua Oscar Linden, 2273, Taquara',
          customerName: 'Cliente Audio Conf Teste',
          customerPhone: audioConfPhone,
          scheduledAt: builtBrDate,
          status: 'CONFIRMED',
          confirmationStatus: 'AWAITING_REPLY',
          source: 'PANEL'
        }
      });
      createdApptIds.push(audioAppt.id);

      const aiService = require('../src/modules/ai/aiService');
      const origClassify = aiService.classifyClientConfirmationReply.bind(aiService);
      const origEmit = realtimeBus.emitTenantEvent.bind(realtimeBus);
      const emittedEvents = [];
      aiService.classifyClientConfirmationReply = async () => ({ decision: 'YES', summary: 'Sim, confirmado!' });
      realtimeBus.emitTenantEvent = (tId, evt, payload) => {
        emittedEvents.push({ tId, evt, payload });
        return origEmit(tId, evt, payload);
      };
      try {
        const audioConfRes = await messageQueueService.processQueueItemDirect({
          tenant: guriLive,
          customerPhone: audioConfPhone,
          audio: { base64: 'T2dnUwACAAAAAAAAAABtest', mimeType: 'audio/ogg' }
        });
        assert(audioConfRes.agendaConfirmation?.handled, 'Resposta em áudio deve acionar tryHandleConfirmationReply');
        assert.strictEqual(audioConfRes.agendaConfirmation.decision, 'YES');
      } finally {
        aiService.classifyClientConfirmationReply = origClassify;
        realtimeBus.emitTenantEvent = origEmit;
      }

      const refreshedAudioAppt = await prisma.appointment.findUnique({ where: { id: audioAppt.id } });
      assert.strictEqual(refreshedAudioAppt.confirmationStatus, 'CONFIRMED', 'Painel deve mudar para CONFIRMED após áudio de confirmação');
      assert(emittedEvents.some((e) => e.evt === 'notifications_updated'), 'Deve emitir notifications_updated no SSE');
      assert(emittedEvents.some((e) => e.evt === 'appointments_updated'), 'Deve emitir appointments_updated no SSE');
      await prisma.systemNotification
        .deleteMany({ where: { targetTenantId: guriLive.id, title: { contains: 'Cliente Audio Conf Teste' } } })
        .catch(() => {});
    } finally {
      await prisma.client.delete({ where: { id: clientMatchRow.id } }).catch(() => {});
    }

    // Também testa gravação direta via [BOOK_APPOINTMENT] (compatibilidade Clínica)
    const staffAiSave = await agendaService.createBotBookedAppointment({
      tenant: guriLive,
      customerPhone: staffWith9,
      booking: {
        customerName: 'Ana Beatriz',
        serviceName: 'Desentupimento de pia',
        date: '2026-12-25',
        time: '',
        address: 'Rua Osvaldo Cruz, 417, Centro Igrejinha'
      },
      allowStaffOverride: true
    });
    assert.strictEqual(staffAiSave.created, true, 'Operador autorizado deve salvar mesmo com clientSelfBooking=false');
    createdApptIds.push(staffAiSave.appointment.id);
    pass('7. Confirmação padronizada, busca 3 níveis + cartão PNG, correções iterativas e delay/base64 validados');

    // 8. Stream SSE em tempo real: bloqueia não autenticado e entrega eventos em tempo real
    const unauthSse = await fetch(`${baseUrl}/api/tenants/${guriSlug}/events`);
    assert.strictEqual(unauthSse.status, 401, 'SSE deve exigir JWT válido');

    const otherUser = await prisma.user.findFirst({
      where: { role: 'USER', NOT: { memberships: { some: { tenantId: guriLive.id } } } }
    });
    if (otherUser) {
      const otherToken = authService.generateToken(otherUser);
      const idorSse = await fetch(`${baseUrl}/api/tenants/${guriSlug}/events?token=${encodeURIComponent(otherToken)}`);
      assert.strictEqual(idorSse.status, 403, 'SSE deve bloquear IDOR entre tenants');
    }

    const sseAc = new AbortController();
    const sseRes = await fetch(
      `${baseUrl}/api/tenants/${guriSlug}/events?token=${encodeURIComponent(ownerToken)}`,
      { signal: sseResSignal(sseAc) }
    );
    assert.strictEqual(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value || new Uint8Array());
    assert(firstText.includes('event: connected'), 'SSE deve confirmar conexão inicial');

    realtimeBus.emitTenantEvent(guriLive.id, 'appointments_updated', { testMarker: 'live-ok' });
    const eventChunk = await reader.read();
    const eventText = decoder.decode(eventChunk.value || new Uint8Array());
    assert(eventText.includes('appointments_updated') && eventText.includes('live-ok'), 'SSE deve entregar evento em tempo real sem F5');
    sseAc.abort();
    pass('8. Stream SSE protegido contra IDOR entregou evento ao vivo em tempo real');
  } finally {
    messageQueueService.enqueueMessage = originalEnqueue;

    if (createdApptIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { id: { in: createdApptIds } } }).catch(() => {});
    }
    if (createdContactPhones.length > 0) {
      await prisma.chatMessage.deleteMany({ where: { tenantId: initialGuri.id, customerPhone: { in: createdContactPhones } } }).catch(() => {});
      await prisma.chatSession.deleteMany({ where: { tenantId: initialGuri.id, customerPhone: { in: createdContactPhones } } }).catch(() => {});
      await prisma.whatsAppContact.deleteMany({ where: { tenantId: initialGuri.id, phone: { in: createdContactPhones } } }).catch(() => {});
    }

    // Restaura estado original da Desentupidora Guri
    await tenantService
      .updateTenantSettings(guriSlug, initialGuriSettings, { enabledModules: initialGuriModules })
      .catch(() => {});

    if (createdUploadFilenames.length > 0) {
      await prisma.mediaAsset
        .deleteMany({ where: { filename: { in: createdUploadFilenames } } })
        .catch(() => {});
      for (const fn of createdUploadFilenames) {
        const p = path.join(__dirname, '..', 'uploads', fn);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }

    await new Promise((resolve) => server.close(resolve));
    await redis.disconnect().catch(() => {});
    await prisma.$disconnect();
  }

  console.log('\n✅ [PASS] Todos os 8 blocos de Escala, Governança, Webhook, Fixação, Agenda & SSE passaram!\n');
}

function sseResSignal(ac) {
  return ac.signal;
}

main().catch((err) => {
  console.error('\n❌ [FAIL] Erro na suíte backend/whatsapp/scale:', err);
  process.exit(1);
});
