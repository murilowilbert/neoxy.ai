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
const testPhones = ['5551977770001', '5551977770002', '5551977770003', '5551977770004', '5551977770005', '5551977770006', '5551977770007', '5551977770088'];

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
    assert(!disabledPrompt.includes('[BOOK_APPOINTMENT:'), 'Com clientSelfBooking=false, prompt não deve oferecer autoagendamento');
    assert.strictEqual(disabledPrompt, '', 'Com "Dono controla a agenda" (query_availability OFF & manage_appointments OFF), buildAvailabilityPromptContext deve retornar vazio');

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

    // Grava agendamento de 90 min às 10:00 via bot no 1º profissional ativo (valida capacidade multi-equipe)
    const firstProf = await prisma.professional.findFirst({
      where: { tenantId: guri.id, active: true },
      select: { id: true }
    });
    const targetProfId = firstProf?.id || null;

    const bookedOk = await agendaService.createBotBookedAppointment({
      tenant: guriClinic,
      customerPhone: testPhones[4],
      customerName: 'Paciente Ana',
      booking: {
        customerName: 'Paciente Ana',
        serviceName: 'Consulta Especial',
        date: wedIso,
        time: '10:00',
        durationMinutes: 90,
        professionalId: targetProfId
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

    // Verifica que 10:00, 10:30, 11:00 ficam indisponíveis; 11:30 não comporta 60m antes do almoço (12:00),
    // mas comporta 30m, e 13:30 fica livre para 60m no turno da tarde
    const avail = await agendaService.getAvailableSlots(guriClinic, wedIso, 60, targetProfId);
    assert.strictEqual(avail.isOpen, true);
    assert(!avail.availableTimes.includes('10:00'), '10:00 deve estar ocupado');
    assert(!avail.availableTimes.includes('10:30'), '10:30 deve estar ocupado (duração 90m)');
    assert(!avail.availableTimes.includes('11:00'), '11:00 deve estar ocupado (duração 90m)');
    assert(!avail.availableTimes.includes('11:30'), '11:30 não comporta 60m antes do intervalo das 12:00');
    assert(avail.availableTimes.includes('13:30'), '13:30 deve estar livre no turno da tarde');
    const avail30 = await agendaService.getAvailableSlots(guriClinic, wedIso, 30, targetProfId);
    assert(avail30.availableTimes.includes('11:30'), '11:30 deve estar livre para serviço de 30m (11:30-12:00)');

    // Tenta agendar em conflito às 10:30 no mesmo profissional -> deve rejeitar
    const conflictAttempt = await agendaService.createBotBookedAppointment({
      tenant: guriClinic,
      customerPhone: testPhones[4],
      customerName: 'Paciente Conflito',
      booking: {
        date: wedIso,
        time: '10:30',
        serviceName: 'Consulta',
        durationMinutes: 60,
        professionalId: targetProfId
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

    // 10. Agenda Inteligente: feriados, horário especial, duração inteira, ocupação configurável, lock simultâneo, cancelamento e duração na mensagem WhatsApp
    const origBh = guri.parsedSettings?.businessHours ? JSON.parse(JSON.stringify(guri.parsedSettings.businessHours)) : {};
    const businessModuleService = require('../src/modules/business/businessModuleService');
    const smartApptIds = [];

    try {
      // Configura expediente fixo de teste: Seg-Sáb 08:00-18:00, exceção closed em 2027-01-15, horario_especial no feriado 2027-01-01 (08:00-12:00)
      const testTenant = {
        ...guri,
        parsedSettings: {
          ...guri.parsedSettings,
          businessHours: {
            timezone: 'America/Sao_Paulo',
            autoNationalHolidays: true,
            schedule: {
              '0': [],
              '1': [{ start: '08:00', end: '18:00' }],
              '2': [{ start: '08:00', end: '18:00' }],
              '3': [{ start: '08:00', end: '18:00' }],
              '4': [{ start: '08:00', end: '18:00' }],
              '5': [{ start: '08:00', end: '18:00' }],
              '6': [{ start: '08:00', end: '12:00' }]
            },
            exceptions: [
              { date: '2027-01-15', type: 'closed', reason: 'Manutenção interna' },
              { date: '2027-01-01', type: 'horario_especial', reason: 'Plantão Ano Novo', specialHours: { open: '08:00', close: '12:00' } }
            ]
          },
          agendaFeatures: {
            ...agendaService.getAgendaFeatures(guri),
            almostFullThresholdPct: 70
          }
        }
      };

      // 10a. Feriado nacional (2027-12-25 Natal) fecha por padrão; horário especial reabre 2027-01-01; exceção 'closed' fecha 2027-01-15
      const natalMeta = agendaService.getDayScheduleMeta(testTenant, '2027-12-25');
      assert.strictEqual(natalMeta.isOpen, false, 'Feriado nacional deve fechar por padrão');
      assert.strictEqual(natalMeta.isHoliday, true);
      assert.strictEqual(natalMeta.holidayName, 'Natal');

      const plantaoMeta = agendaService.getDayScheduleMeta(testTenant, '2027-01-01');
      assert.strictEqual(plantaoMeta.isOpen, true, 'Exceção horario_especial deve reabrir feriado');
      assert.strictEqual(plantaoMeta.isHoliday, true);
      assert.strictEqual(plantaoMeta.isSpecialHours, true);
      assert.strictEqual(plantaoMeta.periods[0].open, '08:00');
      assert.strictEqual(plantaoMeta.periods[0].close, '12:00');

      const closedExMeta = agendaService.getDayScheduleMeta(testTenant, '2027-01-15');
      assert.strictEqual(closedExMeta.isOpen, false, 'Exceção type="closed" deve fechar o dia');

      // 10b. Duração inteira precisa caber antes do fechamento
      const fitFail = await agendaService.validateAppointmentSlot(testTenant, {
        scheduledAt: agendaService.buildDateInTimeZone(2027, 2, 10, 17, 0, 'America/Sao_Paulo'),
        durationMinutes: 90
      });
      assert.strictEqual(fitFail.ok, false, 'Serviço de 90 min às 17:00 (fecha 18:00) deve ser recusado');
      assert.strictEqual(fitFail.code, 'INSUFFICIENT_DURATION');

      const fitOk = await agendaService.validateAppointmentSlot(testTenant, {
        scheduledAt: agendaService.buildDateInTimeZone(2027, 2, 10, 17, 0, 'America/Sao_Paulo'),
        durationMinutes: 60
      });
      assert.strictEqual(fitOk.ok, true, 'Serviço de 60 min às 17:00 (fecha 18:00) deve caber perfeitamente');

      // 10c. Threshold configurável de Quase cheio (70%) + cancelamento liberando horário
      const profCount = Math.max(1, await prisma.professional.count({ where: { tenantId: guri.id, active: true } }));
      // Cria compromissos para testar exatamente 1 slot concorrente (usando 1 profissional ou sem prof)
      const busyDate = agendaService.buildDateInTimeZone(2027, 3, 18, 9, 0, 'America/Sao_Paulo');
      const [r1, r2] = await Promise.allSettled([
        businessModuleService.createOrUpdateAppointment(
          guri.id,
          {
            customerName: 'Concorrente A',
            customerPhone: '5551977770091',
            title: 'Teste Lock A',
            scheduledAt: busyDate.toISOString(),
            agreedDuration: 60
          },
          testTenant
        ),
        businessModuleService.createOrUpdateAppointment(
          guri.id,
          {
            customerName: 'Concorrente B',
            customerPhone: '5551977770092',
            title: 'Teste Lock B',
            scheduledAt: busyDate.toISOString(),
            agreedDuration: 60
          },
          testTenant
        )
      ]);
      if (r1.status === 'fulfilled') smartApptIds.push(r1.value.id);
      if (r2.status === 'fulfilled') smartApptIds.push(r2.value.id);

      if (profCount <= 1) {
        const fulfilledCount = [r1, r2].filter((r) => r.status === 'fulfilled').length;
        const rejectedCount = [r1, r2].filter((r) => r.status === 'rejected' && r.reason?.statusCode === 409).length;
        assert.strictEqual(fulfilledCount, 1, 'Lock simultâneo deve permitir apenas 1 marcação no mesmo horário/profissional');
        assert.strictEqual(rejectedCount, 1, 'A segunda marcação simultânea deve receber 409 SLOT_CONFLICT');
      } else {
        // Se houver mais de 1 profissional ativo, testa lock específico no mesmo profissional
        const oneProf = await prisma.professional.findFirst({ where: { tenantId: guri.id, active: true } });
        const lockDate = agendaService.buildDateInTimeZone(2027, 3, 19, 10, 0, 'America/Sao_Paulo');
        const [p1, p2] = await Promise.allSettled([
          businessModuleService.createOrUpdateAppointment(
            guri.id,
            {
              customerName: 'Prof Lock A',
              customerPhone: '5551977770093',
              title: 'Teste Prof Lock A',
              professionalId: oneProf.id,
              scheduledAt: lockDate.toISOString(),
              agreedDuration: 60
            },
            testTenant
          ),
          businessModuleService.createOrUpdateAppointment(
            guri.id,
            {
              customerName: 'Prof Lock B',
              customerPhone: '5551977770094',
              title: 'Teste Prof Lock B',
              professionalId: oneProf.id,
              scheduledAt: lockDate.toISOString(),
              agreedDuration: 60
            },
            testTenant
          )
        ]);
        if (p1.status === 'fulfilled') smartApptIds.push(p1.value.id);
        if (p2.status === 'fulfilled') smartApptIds.push(p2.value.id);
        assert.strictEqual([p1, p2].filter((r) => r.status === 'fulfilled').length, 1);
        assert.strictEqual([p1, p2].filter((r) => r.status === 'rejected' && r.reason?.statusCode === 409).length, 1);

        // Cancela e valida liberação imediata do horário
        const winnerId = p1.status === 'fulfilled' ? p1.value.id : p2.value.id;
        const avBefore = await agendaService.getDayAvailability(testTenant, '2027-03-19', {
          durationMinutes: 60,
          professionalId: oneProf.id
        });
        assert.ok(!avBefore.availableTimes.includes('10:00'), 'Horário 10:00 deve estar bloqueado antes do cancelamento');

        await agendaService.updateConfirmationStatus(guri.id, winnerId, 'DECLINED', 'Cancelado no teste');
        const avAfter = await agendaService.getDayAvailability(testTenant, '2027-03-19', {
          durationMinutes: 60,
          professionalId: oneProf.id
        });
        assert.ok(avAfter.availableTimes.includes('10:00'), 'Horário 10:00 deve voltar a ficar livre imediatamente após cancelar');
      }

      // 10d. Duração exibida e editável na mensagem de comprovação do WhatsApp
      const draftMsg = agendaService.formatAgendaConfirmationMessage(
        {
          customerName: 'Carlos Duração',
          customerPhone: '5551999887766',
          scheduledAt: agendaService.buildDateInTimeZone(2027, 4, 12, 14, 0, 'America/Sao_Paulo').toISOString(),
          durationMinutes: 90,
          serviceTitle: 'Limpeza de Caixa de Gordura',
          localAddress: 'Rua Central, 50',
          city: 'Igrejinha'
        },
        { hasConflict: false, conflicts: [] },
        'America/Sao_Paulo',
        { dayAvailability: { status: 'almost_full', occupancyPct: 85 } }
      );
      assert.ok(draftMsg.includes('Duração: *1h 30min*'), 'Mensagem de comprovação WhatsApp deve incluir campo Duração formatado');
      assert.ok(draftMsg.includes('quase cheio (85% ocupado)'), 'Mensagem deve alertar quando o dia estiver quase cheio');

      const parsedDur1 = aiService.fallbackParseOperatorDraftFollowUp('muda a duração para 2 horas');
      assert.strictEqual(parsedDur1.action, 'UPDATE');
      assert.strictEqual(parsedDur1.patch.durationMinutes, 120);

      const parsedDur2 = aiService.fallbackParseOperatorDraftFollowUp('vai levar 1 hora e meia');
      assert.strictEqual(parsedDur2.action, 'UPDATE');
      assert.strictEqual(parsedDur2.patch.durationMinutes, 90);

      // 10e. Resumo mensal e próximos dias disponíveis
      const monthSum = await agendaService.getMonthAvailabilitySummary(testTenant, '2027-12');
      assert.strictEqual(monthSum.days['2027-12-25'].status, 'closed');
      assert.strictEqual(monthSum.days['2027-12-25'].holidayName, 'Natal');
      assert.ok(monthSum.holidays.some((h) => h.date === '2027-12-25'), 'Feriado de Natal deve aparecer na lista do mês');

      const nextDays = await agendaService.findNextAvailableDays(testTenant, {
        fromDate: '2027-12-25',
        durationMinutes: 60,
        limit: 3
      });
      assert.ok(nextDays.length >= 1 && nextDays[0].date > '2027-12-25', 'Deve pular o feriado e sugerir próximo dia aberto');

      pass('10. Feriados, horário especial, duração inteira, lock simultâneo 409, cancelamento liberando horário e duração na mensagem WhatsApp');

      // 11. Regressão: confirmação/cancelamento com telefone mascarado + sessão pausada + prioridade confirmationSentAt DESC
      const regPhoneClean = testPhones[7]; // 5551977770088
      const regPhoneMasked = '(51) 97777-0088';

      // Cria 2 agendamentos AWAITING_REPLY com telefone mascarado; o 2º teve confirmação enviada mais recentemente
      const oldSentAt = new Date(Date.now() - 3600 * 1000);
      const newSentAt = new Date(Date.now() - 60 * 1000);
      const regApptOlder = await prisma.appointment.create({
        data: {
          tenantId: guri.id,
          customerName: 'Regressão Antigo',
          customerPhone: regPhoneMasked,
          title: 'Serviço Antigo',
          scheduledAt: agendaService.buildDateInTimeZone(2027, 5, 10, 9, 0, 'America/Sao_Paulo'),
          agreedDuration: 60,
          status: 'SCHEDULED',
          confirmationStatus: 'AWAITING_REPLY',
          confirmationSentAt: oldSentAt,
          source: 'PANEL'
        }
      });
      smartApptIds.push(regApptOlder.id);

      const regApptNewer = await prisma.appointment.create({
        data: {
          tenantId: guri.id,
          customerName: 'Regressão Recente',
          customerPhone: regPhoneMasked,
          title: 'Serviço Recente',
          scheduledAt: agendaService.buildDateInTimeZone(2027, 5, 12, 10, 0, 'America/Sao_Paulo'),
          agreedDuration: 60,
          status: 'SCHEDULED',
          confirmationStatus: 'AWAITING_REPLY',
          confirmationSentAt: newSentAt,
          source: 'PANEL'
        }
      });
      smartApptIds.push(regApptNewer.id);

      // Pausa a sessão simulando atendimento humano no mesmo dia (HUMAN_HANDOFF)
      await chatSessionService.getOrCreateSession(guri.id, regPhoneClean);
      await prisma.chatSession.update({
        where: { tenantId_customerPhone: { tenantId: guri.id, customerPhone: regPhoneClean } },
        data: {
          state: 'HUMAN_HANDOFF',
          pausedUntil: new Date(Date.now() + 8 * 3600 * 1000)
        }
      });

      // Resposta "pode confirmar" deve atualizar o agendamento mais recente mesmo com sessão pausada e telefone mascarado
      const confirmReply = await messageQueueService.processQueueItemDirect({
        tenant: testTenant,
        customerPhone: regPhoneClean,
        text: 'pode confirmar'
      });
      assert.strictEqual(confirmReply?.agendaConfirmation?.handled, true, '"pode confirmar" deve ser interceptado mesmo com sessão pausada');
      const afterConfirmNewer = await prisma.appointment.findUnique({ where: { id: regApptNewer.id } });
      const afterConfirmOlder = await prisma.appointment.findUnique({ where: { id: regApptOlder.id } });
      assert.strictEqual(afterConfirmNewer.confirmationStatus, 'CONFIRMED', 'Agendamento com confirmationSentAt mais recente deve virar CONFIRMED');
      assert.strictEqual(afterConfirmOlder.confirmationStatus, 'AWAITING_REPLY', 'Agendamento mais antigo deve permanecer AWAITING_REPLY');

      // Resposta "não vou poder, pode cancelar" deve cancelar o restante (mais antigo) mesmo com sessão pausada
      const cancelReply = await messageQueueService.processQueueItemDirect({
        tenant: testTenant,
        customerPhone: regPhoneClean,
        text: 'não vou poder, pode cancelar'
      });
      assert.strictEqual(cancelReply?.agendaConfirmation?.handled, true, '"não vou poder, pode cancelar" deve ser interceptado mesmo com sessão pausada');
      const afterCancelOlder = await prisma.appointment.findUnique({ where: { id: regApptOlder.id } });
      assert.strictEqual(afterCancelOlder.confirmationStatus, 'DECLINED', 'Agendamento restante deve virar DECLINED');
      assert.strictEqual(afterCancelOlder.status, 'CANCELLED', 'Status operacional deve virar CANCELLED');

      pass('11. Regressão: confirmação/cancelamento com telefone mascarado, sessão pausada (HUMAN_HANDOFF) e prioridade confirmationSentAt DESC');
    } finally {
      if (smartApptIds.length > 0) {
        await prisma.appointment.deleteMany({ where: { id: { in: smartApptIds } } }).catch(() => {});
      }
      await tenantService.updateTenantSettings('desentupidora-guri', { businessHours: origBh }).catch(() => {});
    }
  } finally {
    // Restaura configuração original da Desentupidora Guri (Modo Equipe)
    await agendaService
      .updateTenantAgendaFeatures('desentupidora-guri', initialGuriFeatures)
      .catch(() => {});
    await cleanup(guri.id);
    await prisma.$disconnect();
  }

  console.log('\n✅ [PASS] Todos os 11 blocos de teste do Módulo de Agenda passaram!\n');
}

main().catch((err) => {
  console.error('\n❌ [FAIL] Erro na suíte de testes da Agenda:', err);
  process.exit(1);
});
