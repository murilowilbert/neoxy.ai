/**
 * Suíte Automatizada de Testes — Módulo de Agenda Inteligente (Neoxy.ai)
 * Valida:
 *  1. Flags granulares por empresa (Modo Equipe Desentupidora vs Modo Clínica)
 *  2. Disparo de confirmação no WhatsApp + resposta "Sim" -> CONFIRMED + Notificação no Sino
 *  3. Resposta "Não" -> DECLINED + Alerta no Sino
 *  4. Comando !agenda via WhatsApp (bloqueado para não autorizado; 2 etapas com SIM para autorizado mesmo com aiBlocked=true)
 *  5. Motor de disponibilidade e conflitos por duração (Cal.com pattern) + Autoagendamento IA condicional
 *  6. Isolamento Multi-Tenant (Anti-IDOR entre tenants)
 */
const assert = require('assert');
const prisma = require('../src/database/prisma');
const { ensureDatabaseReady } = require('../src/database/bootstrap');
const tenantService = require('../src/modules/tenants/tenantService');
const agendaService = require('../src/modules/business/agendaService');
const contactCardRenderer = require('../src/modules/whatsapp/contactCardRenderer');
const crmExtensions = require('../src/modules/business/crmExtensionsService');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const aiService = require('../src/modules/ai/aiService');
const webhookController = require('../src/modules/whatsapp/webhookController');
const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
const chatSessionService = require('../src/modules/chat/chatSessionService');

const createdApptIds = [];
const createdNotifIds = [];
const testPhones = ['5551977770001', '5551977770002', '5551977770003', '5551977770004', '5551977770005', '5551977770006', '5551977770007'];

function pass(label) {
  console.log(`  ✅ ${label}`);
}

async function cleanup(tenantId) {
  if (createdApptIds.length > 0) {
    await prisma.appointment.deleteMany({ where: { id: { in: createdApptIds } } }).catch(() => {});
  }
  if (createdNotifIds.length > 0) {
    await prisma.systemNotification.deleteMany({ where: { id: { in: createdNotifIds } } }).catch(() => {});
  }
  if (tenantId) {
    await prisma.chatMessage.deleteMany({
      where: { tenantId, customerPhone: { in: testPhones } }
    }).catch(() => {});
    await prisma.chatSession.deleteMany({
      where: { tenantId, customerPhone: { in: testPhones } }
    }).catch(() => {});
    await prisma.whatsAppContact.deleteMany({
      where: { tenantId, phone: { in: testPhones } }
    }).catch(() => {});
  }
}

async function main() {
  console.log('\n📅 Iniciando Suíte de Testes — Módulo de Agenda Inteligente NEO...\n');

  await ensureDatabaseReady();

  let guri = await tenantService.getTenantBySlug('desentupidora-guri');
  const otherTenant = await tenantService.getTenantBySlug('petshop-demo');
  assert(guri, 'Tenant desentupidora-guri deve existir após bootstrap');
  assert(otherTenant, 'Tenant petshop-demo deve existir para teste multi-tenant');

  const initialGuriFeatures = agendaService.getAgendaFeatures(guri);
  const beforeNotifCount = await prisma.systemNotification.count({
    where: { targetTenantId: guri.id }
  });

  try {
    // 1. Verificar defaults da Desentupidora Guri (Modo Equipe)
    assert(guri.parsedModules.includes('appointments'), 'Módulo appointments deve estar ativo na Desentupidora Guri');
    assert.strictEqual(initialGuriFeatures.manualAgenda, true, 'manualAgenda deve ser true');
    assert.strictEqual(initialGuriFeatures.autoConfirmation, true, 'autoConfirmation deve ser true');
    assert.strictEqual(initialGuriFeatures.clientSelfBooking, false, 'Desentupidora Guri deve começar com clientSelfBooking=false');
    assert.strictEqual(initialGuriFeatures.whatsappCommand, true, 'whatsappCommand deve ser true');
    pass('1. Desentupidora Guri configurada em Modo Equipe (autoagendamento desativado, confirmação e !agenda ativos)');

    // 2. Confirmação via WhatsApp -> Cliente responde "Sim, pode vir!"
    const futureDate1 = new Date(Date.now() + 26 * 3600 * 1000);
    futureDate1.setHours(14, 0, 0, 0);

    const apptYes = await prisma.appointment.create({
      data: {
        tenantId: guri.id,
        title: 'Desentupimento de pia cozinha',
        address: 'Rua Teste Confirmado, 100',
        customerName: 'Roberto Teste',
        customerPhone: testPhones[0],
        scheduledAt: futureDate1,
        status: 'CONFIRMED',
        confirmationStatus: 'PENDING',
        agreedDuration: 60,
        source: 'PANEL'
      }
    });
    createdApptIds.push(apptYes.id);

    const dispatchRes = await agendaService.sendAppointmentConfirmation(guri, apptYes.id);
    assert.strictEqual(dispatchRes.appointment.confirmationStatus, 'AWAITING_REPLY');
    assert(dispatchRes.messageText.includes('Desentupimento de pia cozinha'));
    assert(dispatchRes.messageText.includes('Rua Teste Confirmado, 100'));

    const replyYes = await messageQueueService.processQueueItemDirect({
      tenant: guri,
      customerPhone: testPhones[0],
      text: 'Sim, pode vir!'
    });
    assert(replyYes.agendaConfirmation?.handled, 'Resposta Sim deve ser interceptada pela agenda');
    assert.strictEqual(replyYes.agendaConfirmation.decision, 'YES');

    const refreshedYes = await prisma.appointment.findUnique({ where: { id: apptYes.id } });
    assert.strictEqual(refreshedYes.confirmationStatus, 'CONFIRMED');
    assert.strictEqual(refreshedYes.confirmationReplyText, 'Sim, pode vir!');

    const confirmNotif = await prisma.systemNotification.findFirst({
      where: {
        targetTenantId: guri.id,
        linkTab: 'appointments',
        title: { contains: 'Roberto Teste' }
      },
      orderBy: { createdAt: 'desc' }
    });
    assert(confirmNotif, 'Deve criar notificação no Sino quando cliente confirma');
    createdNotifIds.push(confirmNotif.id);
    pass('2. Disparo WhatsApp + resposta "Sim, pode vir!" atualiza status para CONFIRMED e dispara alerta no Sino');

    // 3. Cliente responde "Não vou conseguir hoje" -> DECLINED + Alerta
    const futureDate2 = new Date(Date.now() + 28 * 3600 * 1000);
    futureDate2.setHours(16, 0, 0, 0);

    const apptNo = await prisma.appointment.create({
      data: {
        tenantId: guri.id,
        title: 'Limpeza caixa de gordura',
        address: 'Av. Teste Cancelado, 200',
        customerName: 'Marina Teste',
        customerPhone: testPhones[1],
        scheduledAt: futureDate2,
        status: 'CONFIRMED',
        confirmationStatus: 'PENDING',
        agreedDuration: 60,
        source: 'PANEL'
      }
    });
    createdApptIds.push(apptNo.id);

    await agendaService.sendAppointmentConfirmation(guri, apptNo.id);
    const replyNo = await messageQueueService.processQueueItemDirect({
      tenant: guri,
      customerPhone: testPhones[1],
      text: 'Não vou conseguir hoje, preciso remarcar'
    });
    assert(replyNo.agendaConfirmation?.handled);
    assert.strictEqual(replyNo.agendaConfirmation.decision, 'NO');

    const refreshedNo = await prisma.appointment.findUnique({ where: { id: apptNo.id } });
    assert.strictEqual(refreshedNo.confirmationStatus, 'DECLINED');
    assert.strictEqual(refreshedNo.status, 'CANCELLED');

    const declineNotif = await prisma.systemNotification.findFirst({
      where: {
        targetTenantId: guri.id,
        category: 'ALERT',
        title: { contains: 'Marina Teste' }
      },
      orderBy: { createdAt: 'desc' }
    });
    assert(declineNotif, 'Deve criar notificação ALERT no Sino quando cliente desconfirma');
    createdNotifIds.push(declineNotif.id);
    pass('3. Resposta "Não vou conseguir" atualiza para DECLINED e dispara alerta ALERT no Sino');

    // 4. Comando !agenda via WhatsApp (bloqueado para não autorizado vs permitido para autorizado mesmo com aiBlocked=true)
    const unauthCheck = await agendaService.tryHandleWhatsAppAgendaCommand({
      tenant: guri,
      customerPhone: testPhones[2],
      text: '!agenda Joao, 22/12 10:00, Rua X, Pia, 60min'
    });
    assert.strictEqual(unauthCheck, null, 'Contato não autorizado NÃO pode acionar !agenda');

    // Cadastra colaborador com aiBlocked=true E canUseAgendaCommand=true
    const staffContact = await crmExtensions.upsertContact(guri.id, {
      phone: testPhones[3],
      name: 'Técnico Lucas (Teste)',
      aiBlocked: true,
      canUseAgendaCommand: true,
      contactRole: 'STAFF'
    });
    assert.strictEqual(staffContact.canUseAgendaCommand, true);
    assert.strictEqual(staffContact.aiBlocked, true);

    const step1 = await messageQueueService.processQueueItemDirect({
      tenant: guri,
      customerPhone: testPhones[3],
      text: '!agenda Carlos Eduardo, 22/12 15:00, Rua Bento Gonçalves 450, Igrejinha, Desentupimento esgoto, 90min, 51988112233'
    });
    assert(step1.agendaCommand?.handled, 'Colaborador autorizado com aiBlocked=true deve conseguir usar !agenda');
    assert.strictEqual(step1.agendaCommand.action, 'awaiting_confirm');
    assert(step1.text.includes('_*Confirmar Agendamento:*_'), 'Deve usar cabeçalho padronizado');
    assert(step1.text.includes('Nome: *Carlos Eduardo*'));
    assert(step1.text.includes('Celular: *+55 (51) 98811-2233*'));
    assert(step1.text.includes('Horário: *15:00h*'));
    assert(step1.text.includes('Cidade: *Igrejinha*'));
    assert(step1.text.includes('_Digite *"Sim"* para confirmar!_'));

    const step2 = await messageQueueService.processQueueItemDirect({
      tenant: guri,
      customerPhone: testPhones[3],
      text: 'SIM'
    });
    assert(step2.agendaCommand?.handled);
    assert.strictEqual(step2.agendaCommand.action, 'saved');
    const cmdAppt = step2.agendaCommand.appointment;
    assert(cmdAppt && cmdAppt.id);
    createdApptIds.push(cmdAppt.id);
    assert.strictEqual(cmdAppt.source, 'WHATSAPP_CMD');
    assert.strictEqual(cmdAppt.agreedDuration, 90);
    assert.strictEqual(cmdAppt.customerName, 'Carlos Eduardo');
    assert(String(cmdAppt.address || '').includes('Bento Gonçalves 450'));

    const cmdNotif = await prisma.systemNotification.findFirst({
      where: {
        targetTenantId: guri.id,
        title: { contains: 'Carlos Eduardo' }
      },
      orderBy: { createdAt: 'desc' }
    });
    if (cmdNotif) createdNotifIds.push(cmdNotif.id);
    pass('4. Comando !agenda bloqueado para não autorizados e fluxo em 2 etapas (Resumo -> SIM) grava na agenda mesmo com aiBlocked=true');

    // 5. Motor de disponibilidade & conflito por duração + Autoagendamento IA condicional
    const disabledPrompt = await agendaService.buildAvailabilityPromptContext(guri);
    assert.strictEqual(disabledPrompt, '', 'Com clientSelfBooking=false, prompt não deve oferecer autoagendamento');

    const blockedBook = await agendaService.createBotBookedAppointment({
      tenant: guri,
      customerPhone: testPhones[4],
      customerName: 'Cliente Clínica',
      booking: { date: '2026-12-23', time: '10:00', serviceName: 'Avaliação', durationMinutes: 60 }
    });
    assert.strictEqual(blockedBook.created, false);
    assert.strictEqual(blockedBook.reason, 'clientSelfBooking_disabled');

    // Ativa temporariamente Modo Clínica (Super Admin toggle)
    await agendaService.updateTenantAgendaFeatures('desentupidora-guri', {
      preset: 'clinic_self_booking'
    });
    const guriClinic = await tenantService.getTenantBySlug('desentupidora-guri');
    assert.strictEqual(agendaService.getAgendaFeatures(guriClinic).clientSelfBooking, true);

    const enabledPrompt = await agendaService.buildAvailabilityPromptContext(guriClinic);
    assert(enabledPrompt.includes('[BOOK_APPOINTMENT:'), 'Modo Clínica deve injetar instruções de autoagendamento');

    // Escolhe próxima quarta-feira (dia útil garantido)
    const nextWed = new Date();
    nextWed.setDate(nextWed.getDate() + ((3 - nextWed.getDay() + 7) % 7 || 7));
    const wedIso = `${nextWed.getFullYear()}-${String(nextWed.getMonth() + 1).padStart(2, '0')}-${String(nextWed.getDate()).padStart(2, '0')}`;

    // Grava agendamento de 90 min às 10:00 via bot
    const bookedOk = await agendaService.createBotBookedAppointment({
      tenant: guriClinic,
      customerPhone: testPhones[4],
      customerName: 'Paciente Ana',
      booking: {
        customerName: 'Paciente Ana',
        serviceName: 'Consulta Especial',
        date: wedIso,
        time: '10:00',
        durationMinutes: 90
      }
    });
    assert.strictEqual(bookedOk.created, true, `Autoagendamento deve gravar horário livre (${bookedOk.reason || ''})`);
    createdApptIds.push(bookedOk.appointment.id);
    assert.strictEqual(bookedOk.appointment.source, 'WHATSAPP_BOT');

    const botNotif = await prisma.systemNotification.findFirst({
      where: { targetTenantId: guri.id, title: { contains: 'Paciente Ana' } },
      orderBy: { createdAt: 'desc' }
    });
    if (botNotif) createdNotifIds.push(botNotif.id);

    // Verifica que 10:00, 10:30, 11:00 ficam indisponíveis e 11:30 fica livre
    const avail = await agendaService.getAvailableSlots(guriClinic, wedIso, 60);
    assert.strictEqual(avail.isOpen, true);
    assert(!avail.availableTimes.includes('10:00'), '10:00 deve estar ocupado');
    assert(!avail.availableTimes.includes('10:30'), '10:30 deve estar ocupado (duração 90m)');
    assert(!avail.availableTimes.includes('11:00'), '11:00 deve estar ocupado (duração 90m)');
    assert(avail.availableTimes.includes('11:30'), '11:30 deve estar livre após 90m');

    // Tenta agendar em conflito às 10:30 -> deve rejeitar
    const conflictAttempt = await agendaService.createBotBookedAppointment({
      tenant: guriClinic,
      customerPhone: testPhones[4],
      customerName: 'Paciente Conflito',
      booking: {
        date: wedIso,
        time: '10:30',
        serviceName: 'Consulta',
        durationMinutes: 60
      }
    });
    assert.strictEqual(conflictAttempt.created, false);
    assert.strictEqual(conflictAttempt.reason, 'slot_conflict');

    // Testa parser de tag [BOOK_APPOINTMENT:{...}] no aiService
    const parsedAi = aiService.parseModelResponse(
      'Agendado com sucesso para quarta às 10:00! [BOOK_APPOINTMENT:{"customerName":"Ana","serviceName":"Consulta","date":"2026-12-23","time":"10:00","durationMinutes":60}] [SENTIMENT:POSITIVE]'
    );
    assert(parsedAi.bookAppointment && parsedAi.bookAppointment.time === '10:00');
    assert(!parsedAi.text.includes('[BOOK_APPOINTMENT:'), 'Tag oculta deve ser removida do texto final');
    pass('5. Motor de slots/duração bloqueia conflitos, respeita clientSelfBooking e extrai [BOOK_APPOINTMENT] sem vazar tag');

    // 6. Isolamento Multi-Tenant (Anti-IDOR)
    let idorBlocked = false;
    try {
      await agendaService.updateConfirmationStatus(otherTenant.id, apptYes.id, 'DECLINED');
    } catch {
      idorBlocked = true;
    }
    assert.strictEqual(idorBlocked, true, 'Outro tenant NÃO pode alterar confirmação de agendamento alheio');
    pass('6. Isolamento Multi-Tenant (Anti-IDOR) validado nas mutações da Agenda');

    // 7. Busca de contatos (nome salvo `name` + nome público `pushName` + fuzzy + cartão full-bleed)
    await prisma.whatsAppContact.upsert({
      where: { tenantId_phone: { tenantId: guri.id, phone: testPhones[5] } },
      update: { name: 'Lilian Agenda Salva', pushName: 'Lili Perfil Publico', pinned: true },
      create: {
        tenantId: guri.id,
        phone: testPhones[5],
        name: 'Lilian Agenda Salva',
        pushName: 'Lili Perfil Publico',
        pinned: true,
        source: 'test'
      }
    });
    await prisma.whatsAppContact.upsert({
      where: { tenantId_phone: { tenantId: guri.id, phone: testPhones[6] } },
      update: { name: null, pushName: 'Jéssica Oliveira Perfil' },
      create: {
        tenantId: guri.id,
        phone: testPhones[6],
        name: null,
        pushName: 'Jéssica Oliveira Perfil',
        source: 'test'
      }
    });

    // touchContact com novo pushName não pode apagar `name` salvo na agenda
    await crmExtensions.touchContact(guri.id, testPhones[5], 'Novo PushName Qualquer');
    const afterTouch = await prisma.whatsAppContact.findUnique({
      where: { tenantId_phone: { tenantId: guri.id, phone: testPhones[5] } }
    });
    assert.strictEqual(afterTouch.name, 'Lilian Agenda Salva', 'touchContact não deve sobrescrever o nome salvo na agenda');

    const bySaved = await agendaService.resolveContactForAgendaDraft(guri.id, 'Lilian Agenda');
    assert.strictEqual(bySaved.phone, testPhones[5], 'Deve encontrar pelo nome salvo na agenda');

    const byPushFuzzy = await agendaService.resolveContactForAgendaDraft(guri.id, 'Gessica Oliveira');
    assert.strictEqual(byPushFuzzy.phone, testPhones[6], 'Deve encontrar pelo pushName público com tolerância fuzzy');

    const card = await contactCardRenderer.renderContactPreviewCard({
      name: 'Lilian Agenda Salva',
      phone: testPhones[5]
    });
    assert.strictEqual(card.width, 1360, 'Largura do cartão full-bleed deve ser 1360');
    assert.strictEqual(card.height, 600, 'Altura do cartão full-bleed deve ser 600');
    assert(card.buffer && card.buffer.subarray(1, 4).toString('ascii') === 'PNG', 'Cartão deve retornar PNG válido');
    pass('7. Busca em nome salvo + pushName com tolerância fuzzy + preservação de nome + cartão full-bleed 1360x600');

    // 8. Extração de vCard (contactMessage / quotedMessage), cidades regionais e virada de ano
    const extractedSingle = webhookController.extractSharedContacts({
      contactMessage: {
        displayName: 'yasmin <3',
        vcard: 'BEGIN:VCARD\nVERSION:3.0\nFN:yasmin <3\nTEL;type=CELL;waid=555196870986:+55 51 9687-0986\nEND:VCARD'
      }
    });
    assert.strictEqual(extractedSingle.length, 1);
    assert.strictEqual(extractedSingle[0].phone, '555196870986');
    assert.strictEqual(extractedSingle[0].name, 'yasmin <3');

    const extractedQuoted = webhookController.extractSharedContacts({
      extendedTextMessage: {
        text: 'celular',
        contextInfo: {
          quotedMessage: {
            contactMessage: {
              displayName: 'Contato Teste',
              vcard: 'BEGIN:VCARD\nVERSION:3.0\nTEL;type=CELL:+55 (51) 99988-7766\nEND:VCARD'
            }
          }
        }
      }
    });
    assert.strictEqual(extractedQuoted.length, 1);
    assert.strictEqual(extractedQuoted[0].phone, '5551999887766');

    assert.strictEqual(agendaService.resolveRegionalCity('igrejina'), 'Igrejinha');
    assert.strictEqual(agendaService.resolveRegionalCity('3 coroas'), 'Três Coroas');
    assert.strictEqual(agendaService.resolveRegionalCity('parobe - RS'), 'Parobé');
    assert.strictEqual(agendaService.resolveRegionalCity('nova harts'), 'Nova Hartz');
    assert.strictEqual(agendaService.resolveRegionalCity('tacuara'), 'Taquara');

    const streetSplit = agendaService.splitAddressAndCity('Rua Oscar Linden, 2273 Taquara');
    assert.strictEqual(streetSplit.localAddress, 'Rua Oscar Linden, 2273');
    assert.strictEqual(streetSplit.city, 'Taquara');

    const homonymStreet = agendaService.splitAddressAndCity('Rua Igrejinha, 120');
    assert.strictEqual(homonymStreet.city, '', 'Não deve confundir "Rua Igrejinha" com cidade');

    // Simula IA confundindo cidade com serviço + ano anterior em virada de ano + preenchimento via vCard
    const draftBug = await agendaService.createOrUpdateOperatorDraft({
      tenant: guri,
      operatorPhone: testPhones[3],
      booking: {
        customerName: 'Yasmin de Souza',
        serviceName: 'Taquara',
        date: '2026-01-19',
        time: '09:00',
        localAddress: 'Rua Oscar Linden, 2273'
      }
    });
    assert.strictEqual(draftBug.draft.city, 'Taquara', 'Cidade colocada em serviceName deve ser resgatada para city');
    assert.strictEqual(draftBug.draft.serviceTitle, 'Atendimento agendado', 'serviceTitle não pode ficar como Taquara');
    assert.strictEqual(draftBug.draft.dateIso, '2027-01-19', 'Data de janeiro lançada em dezembro deve rolar para 2027');

    const vcardReply = await agendaService.handleOperatorPendingDraftTurn({
      tenant: guri,
      operatorPhone: testPhones[3],
      text: 'celular',
      sharedContacts: extractedSingle,
      instanceName: null
    });
    assert(vcardReply && vcardReply.handled, 'vCard compartilhado no rascunho deve ser tratado');
    assert.strictEqual(vcardReply.draft.customerPhone, '555196870986', 'Celular do vCard deve preencher o rascunho');
    assert.strictEqual(vcardReply.draft.customerName, 'Yasmin de Souza', 'Nome já informado no rascunho deve ser preservado');
    assert(vcardReply.text.includes('*+55 (51) 9687-0986*'), 'Card de confirmação deve exibir o celular preenchido');

    await prisma.chatSession.update({
      where: { tenantId_customerPhone: { tenantId: guri.id, customerPhone: testPhones[3] } },
      data: { state: 'IDLE', stateData: null }
    }).catch(() => {});
    pass('8. Leitura de vCard (contactMessage/quoted), reconhecimento de cidades da região e virada de ano validados');

    const afterNotifCount = await prisma.systemNotification.count({
      where: { targetTenantId: guri.id }
    });
    assert(afterNotifCount > beforeNotifCount, 'Notificações da agenda devem persistir no sino');

    // 9. Comprovante PDF real (pdfkit + QR) e filtragem de JIDs @lid na sincronização de contatos
    const voucherPdf = await agendaService.generateAppointmentVoucherPdf(guri, {
      id: 'cmtestvoucherabcd',
      customerName: 'Cliente Teste PDF',
      customerPhone: '5551999887766',
      scheduledAt: new Date(),
      agreedDuration: 90,
      agreedPrice: 280,
      title: 'Hidrojateamento Técnico',
      address: 'Av. Prefeito Hugo Sperb, 100 - Igrejinha',
      confirmationStatus: 'CONFIRMED',
      source: 'PANEL',
      notes: 'Validação automatizada de comprovante PDF'
    });
    assert(
      Buffer.isBuffer(voucherPdf.buffer) && voucherPdf.buffer.subarray(0, 5).toString('ascii') === '%PDF-',
      'Comprovante deve gerar PDF real válido (%PDF-)'
    );
    assert.strictEqual(voucherPdf.fileName, 'Comprovante-OS-ABCD.pdf');

    const origClientPost = evolutionClient.client.post;
    evolutionClient.client.post = async () => ({
      data: [
        { remoteJid: '171906284130370@lid', pushName: 'Contato Fantasma LID' },
        { remoteJid: '12036300123456@g.us', pushName: 'Grupo Teste' },
        { remoteJid: '555199106294@s.whatsapp.net', pushName: 'Murilo Real', profilePicUrl: 'https://example.com/pic.jpg' }
      ]
    });
    try {
      const parsedContacts = await evolutionClient.fetchContacts('inst-test');
      assert.strictEqual(parsedContacts.length, 1, 'Deve retornar apenas contatos @s.whatsapp.net válidos');
      assert.strictEqual(parsedContacts[0].phone, '555199106294');
    } finally {
      evolutionClient.client.post = origClientPost;
    }

    const audioUrl = await chatSessionService.persistChatAudio(guri, {
      inlineData: {
        mimeType: 'audio/ogg; codecs=opus',
        data: Buffer.from('OggS-test-audio').toString('base64')
      }
    });
    assert(
      typeof audioUrl === 'string' && /^\/api\/tenants\/desentupidora-guri\/chat-media\/chat-audio-[a-zA-Z0-9-]+\.ogg$/.test(audioUrl),
      'Áudio do chat deve ser persistido com URL autenticada segura'
    );
    const savedAudioFile = audioUrl.split('/').pop();
    const audioRow = await prisma.mediaAsset.findFirst({
      where: { filename: savedAudioFile, tenantId: guri.id }
    });
    assert(audioRow && Buffer.from(audioRow.data).toString('ascii') === 'OggS-test-audio');
    await prisma.mediaAsset.delete({ where: { id: audioRow.id } }).catch(() => {});

    pass('9. PDF do comprovante, filtro anti-@lid em fetchContacts e persistência segura de áudio em MediaAsset');
  } finally {
    // Restaura configuração original da Desentupidora Guri (Modo Equipe)
    await agendaService
      .updateTenantAgendaFeatures('desentupidora-guri', initialGuriFeatures)
      .catch(() => {});
    await cleanup(guri.id);
    await prisma.$disconnect();
  }

  console.log('\n✅ [PASS] Todos os 6 blocos de teste do Módulo de Agenda passaram!\n');
}

main().catch((err) => {
  console.error('\n❌ [FAIL] Erro na suíte de testes da Agenda:', err);
  process.exit(1);
});
