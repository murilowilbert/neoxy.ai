/**
 * Teste Automatizado — Pipeline Humanizado do WhatsApp (NEO)
 * Valida:
 *  1. Debounce canônico (agrupa rajadas de mensagens inclusive variantes BR 12/13 dígitos)
 *  2. Barge-In pré-envio (cliente envia 2ª msg enquanto IA pensa -> aborta 1ª e mescla tudo)
 *  3. Barge-In no meio dos balões (cliente envia msg entre balão 1 e 2 -> cancela balões 2 e 3)
 *  4. "Digitando..." padrão em TODOS os balões e em sendTextMessage sem delay explícito
 *  5. Bloqueio de foto aleatória de Serviço (só envia se cliente pedir foto explicitamente)
 *  6. Separação natural em balões (splitIntoHumanBubbles) preservando saudações, listas e preços
 */
const assert = require('assert');
const messageQueueService = require('../src/modules/queue/messageQueueService');
const evolutionClient = require('../src/modules/whatsapp/evolutionClient');
const aiService = require('../src/modules/ai/aiService');
const chatSessionService = require('../src/modules/chat/chatSessionService');
const crmExtensions = require('../src/modules/business/crmExtensionsService');
const agendaService = require('../src/modules/business/agendaService');
const billingService = require('../src/modules/business/billingService');
const salesService = require('../src/modules/business/salesService');
const stockService = require('../src/modules/stock/stockService');
const antiBanService = require('../src/modules/whatsapp/antiBanService');
const prisma = require('../src/database/prisma');
const { splitIntoHumanBubbles } = require('../src/modules/ai/humanizerFilter');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function run() {
  console.log('\n💬 Iniciando testes do Pipeline Humanizado do WhatsApp...\n');

  // 6. splitIntoHumanBubbles (puro)
  const shortGreeting = splitIntoHumanBubbles('Opa, tudo certo! Como posso te ajudar hoje?');
  assert.strictEqual(shortGreeting.length, 1, 'Saudação curta deve ficar em 1 único balão');

  const longWall = splitIntoHumanBubbles(
    'Trabalhamos sim com limpeza de caixa de gordura residencial e comercial! O serviço costuma levar em torno de 1 hora e deixamos tudo limpo no local. Os valores começam a partir de R$ 320,00 para caixa residencial. Qual bairro fica o atendimento?'
  );
  assert.ok(longWall.length >= 2 && longWall.length <= 3, `Deve dividir blocão em 2-3 balões, veio ${longWall.length}`);
  assert.ok(longWall[longWall.length - 1].endsWith('?'), 'Pergunta final deve ir no último balão');
  assert.ok(longWall.join(' ').includes('R$ 320,00'), 'Valor monetário deve permanecer intacto');

  const numberedList = splitIntoHumanBubbles(
    'Encontrei 2 cobranças:\n1. Orçamento Q2PH - R$ 1.230,00\n2. NF-e 3244 - R$ 117,20\nQual deseja ver?'
  );
  assert.strictEqual(numberedList.length, 1, 'Lista numerada não deve ser picada em vários balões');
  console.log('✅ [1/6] splitIntoHumanBubbles divide blocões naturalmente e preserva saudações/listas');

  // 4. "Digitando..." padrão em sendTextMessage e em TODOS os balões
  const origSendTyping = evolutionClient.sendTypingIndicator;
  const origHttpClient = evolutionClient.getHttpClient;
  const origRemember = evolutionClient.rememberOutboundKey;
  const origGetCached = evolutionClient.getCachedContactJids;
  const typingCalls = [];
  const sentTexts = [];

  evolutionClient.sendTypingIndicator = async (inst, phone, durationMs, _cfg, _alt, opts) => {
    typingCalls.push({ inst, phone, durationMs, aborted: Boolean(opts?.signal?.aborted) });
    if (opts?.signal?.aborted) return { aborted: true };
    await sleep(15);
    return { targets: [phone], delay: durationMs };
  };
  evolutionClient.getCachedContactJids = async () => null;
  evolutionClient.rememberOutboundKey = () => {};
  evolutionClient.getHttpClient = () => ({
    post: async (_url, payload) => {
      sentTexts.push(payload.text);
      return { data: { key: { id: `wa-${sentTexts.length}` } } };
    }
  });

  // sendTextMessage sem options.delay DEVE chamar sendTypingIndicator automaticamente!
  await evolutionClient.sendTextMessage('inst-test', '5551999106294', 'Aviso automático sem delay explícito');
  assert.strictEqual(typingCalls.length, 1, 'sendTextMessage sem delay deve acionar "digitando..." por padrão');
  assert.ok(typingCalls[0].durationMs >= 1500, 'Delay padrão deve ser >= 1500ms');

  // sendTextBubblesWithTyping DEVE chamar sendTypingIndicator para balão 1, 2 e 3
  typingCalls.length = 0;
  sentTexts.length = 0;
  const bubbleRes = await evolutionClient.sendTextBubblesWithTyping(
    'inst-test',
    '5551999106294',
    ['Balão um curto.', 'Balão dois com detalhe.', 'Balão três pergunta?'],
    { typingEnabled: true, firstBubbleTypingHandled: false, interBubblePauseMs: 5 }
  );
  assert.strictEqual(typingCalls.length, 3, 'Deve acionar "digitando..." em TODOS os 3 balões');
  assert.strictEqual(sentTexts.length, 3, 'Todos os 3 balões devem ser enviados');
  assert.strictEqual(bubbleRes.interrupted, false);
  console.log('✅ [2/6] "Digitando..." padrão ativo em sendTextMessage e em todos os balões');

  // 3. Barge-In no meio do timer entre balões
  typingCalls.length = 0;
  sentTexts.length = 0;
  const abortCtrl = new AbortController();
  let callNum = 0;
  evolutionClient.sendTypingIndicator = async (_inst, phone, durationMs, _cfg, _alt, opts) => {
    callNum += 1;
    typingCalls.push({ callNum, durationMs });
    if (callNum === 2) {
      // Simula cliente mandando mensagem enquanto "digitando..." do 2º balão está ativo!
      abortCtrl.abort('customer_interrupted');
      return { aborted: true };
    }
    await sleep(5);
    return { targets: [phone], delay: durationMs };
  };

  const midAbortRes = await evolutionClient.sendTextBubblesWithTyping(
    'inst-test',
    '5551999106294',
    ['Primeiro balão vai sair.', 'Segundo balão deve cancelar.', 'Terceiro também.'],
    { typingEnabled: true, firstBubbleTypingHandled: false, interBubblePauseMs: 5, signal: abortCtrl.signal }
  );
  assert.strictEqual(midAbortRes.interrupted, true, 'Deve sinalizar interrupção');
  assert.strictEqual(sentTexts.length, 1, 'Apenas o 1º balão deve ter sido enviado');
  assert.strictEqual(midAbortRes.remainingBubbles.length, 2, 'Balões 2 e 3 devem ficar como não enviados');
  console.log('✅ [3/6] Barge-In entre balões cancela balões 2 e 3 imediatamente');

  // Restaura stubs do evolutionClient para os testes da fila
  evolutionClient.sendTypingIndicator = origSendTyping;
  evolutionClient.getHttpClient = origHttpClient;
  evolutionClient.rememberOutboundKey = origRemember;
  evolutionClient.getCachedContactJids = origGetCached;

  // 1. Debounce canônico (12 e 13 dígitos BR caem na mesma chave e são agrupados)
  const origDebounce = messageQueueService.debounceTimeMs;
  messageQueueService.debounceTimeMs = 120;

  const mockTenant = {
    id: 'tenant-pipe-test',
    slug: 'pipe-test',
    name: 'Desentupidora Teste',
    businessType: 'SERVICES',
    parsedModules: ['services', 'appointments'],
    parsedSettings: {
      botFeatures: { debounceMs: 2000 }, // clamped mínimo; usaremos override direto abaixo
      whatsappCapabilities: { whatsappEnabled: true, catalogMediaSend: true, quotedReplies: true }
    }
  };
  const key13 = messageQueueService.getCanonicalQueueKey(mockTenant.id, '5551999106294');
  const key12 = messageQueueService.getCanonicalQueueKey(mockTenant.id, '555199106294');
  assert.strictEqual(key13, key12, 'Telefones BR 12 e 13 dígitos devem compartilhar a mesma chave canônica');

  // Salva mocks de dependências do processQueueItem
  const origTouch = crmExtensions.touchContact;
  const origIsBlocked = crmExtensions.isPhoneAiBlocked;
  const origPromos = crmExtensions.getActivePromotions;
  const origProfile = crmExtensions.buildCustomerProfileContext;
  const origAutoQr = crmExtensions.matchAutoQuickReply;
  const origAuthStaff = agendaService.isAuthorizedAgendaOperator;
  const origAvailCtx = agendaService.buildAvailabilityPromptContext;
  const origApptsCtx = agendaService.buildCustomerAppointmentsContext;
  const origBillCtx = billingService.buildCustomerBillingContext;
  const origQuoteCtx = salesService.buildCustomerQuotesContext;
  const origStockSearch = stockService.searchProduct;
  const origGetSess = chatSessionService.getOrCreateSession;
  const origIsPaused = chatSessionService.isSessionPaused;
  const origHist = chatSessionService.getRecentHistory;
  const origAppend = chatSessionService.appendMessage;
  const origMarkRead = evolutionClient.markAsRead;
  const origCreateTyping = evolutionClient.createTypingSession;
  const origSendBubbles = evolutionClient.sendTextBubblesWithTyping;
  const origGen = aiService.generateResponse;
  const origFindCatalog = prisma.catalogItem.findMany;
  const origFindService = prisma.serviceItem.findMany;
  const origSleep = antiBanService.sleep;
  const origRateLimit = antiBanService.enforceRateLimit;
  const origChatUpdate = prisma.chatSession.update;
  antiBanService.sleep = async () => {};
  antiBanService.enforceRateLimit = async () => ({ throttled: false, remaining: 20 });
  prisma.chatSession.update = async () => ({});

  const aiCalls = [];
  const appendedMessages = [];
  const dispatchedBatches = [];

  crmExtensions.touchContact = async () => {};
  crmExtensions.isPhoneAiBlocked = async () => false;
  crmExtensions.getActivePromotions = async () => [];
  crmExtensions.buildCustomerProfileContext = async () => '';
  crmExtensions.matchAutoQuickReply = async () => null;
  agendaService.isAuthorizedAgendaOperator = async () => null;
  agendaService.buildAvailabilityPromptContext = async () => '';
  agendaService.buildCustomerAppointmentsContext = async () => '';
  billingService.buildCustomerBillingContext = async () => '';
  salesService.buildCustomerQuotesContext = async () => '';
  stockService.searchProduct = async () => [];
  chatSessionService.getOrCreateSession = async () => ({ id: 'sess-1', state: 'IDLE', customerName: 'Murilo' });
  chatSessionService.isSessionPaused = async () => false;
  chatSessionService.getRecentHistory = async () => [];
  chatSessionService.appendMessage = async (msg) => { appendedMessages.push(msg); return msg; };
  evolutionClient.markAsRead = async () => null;
  evolutionClient.createTypingSession = () => ({
    start: () => {},
    stop: () => {},
    finishBeforeFirstBubble: async () => 2000,
    isActive: () => false
  });
  evolutionClient.sendTextBubblesWithTyping = async (_inst, _num, bubbles, opts) => {
    dispatchedBatches.push(bubbles);
    const out = bubbles.map((b, i) => ({ key: { id: `m-${i}` }, text: b }));
    out.sentBubbles = bubbles;
    out.interrupted = false;
    out.remainingBubbles = [];
    if (opts?.signal?.aborted) {
      out.sentBubbles = [];
      out.interrupted = true;
    }
    return out;
  };

  // Força debounce curto sem afetar lógica de produção
  const origGetDebounce = messageQueueService.getDebounceMsForTenant.bind(messageQueueService);
  messageQueueService.getDebounceMsForTenant = () => 60;

  aiService.generateResponse = async ({ customerText }) => {
    aiCalls.push(customerText);
    return {
      text: 'Trabalhamos sim!\n\nQuer que eu anote seu endereço?',
      isHandoff: false,
      isNoResponse: false,
      photoCodes: [],
      missedDemands: [],
      sentiment: 'NEUTRAL'
    };
  };

  await messageQueueService.enqueueMessage({
    tenant: mockTenant,
    customerPhone: '5551999106294',
    text: 'precisa limpar uma caixa de gordura',
    instanceName: 'inst-test',
    messageKey: { id: 'in-1', remoteJid: '5551999106294@s.whatsapp.net' }
  });
  await sleep(15);
  await messageQueueService.enqueueMessage({
    tenant: mockTenant,
    customerPhone: '555199106294',
    text: 'vcs trabalham com isso?',
    instanceName: 'inst-test',
    messageKey: { id: 'in-2', remoteJid: '555199106294@s.whatsapp.net' }
  });
  await sleep(180);

  assert.strictEqual(aiCalls.length, 1, `Rajada deve gerar APENAS 1 chamada à IA (gerou ${aiCalls.length})`);
  assert.ok(aiCalls[0].includes('caixa de gordura') && aiCalls[0].includes('vcs trabalham com isso?'), 'IA deve receber as 2 mensagens agrupadas');
  assert.strictEqual(dispatchedBatches.length, 1, 'Deve enviar 1 única resposta em balões');
  assert.strictEqual(dispatchedBatches[0].length, 2, 'Resposta deve sair em 2 balões');
  console.log('✅ [4/6] Debounce canônico agrupa rajada (12/13 dígitos) em 1 única resposta');

  // 2. Barge-In pré-envio: 2ª mensagem chega enquanto a IA ainda está pensando na 1ª
  aiCalls.length = 0;
  dispatchedBatches.length = 0;
  appendedMessages.length = 0;

  let firstCallStartedResolve;
  const firstCallStarted = new Promise((r) => { firstCallStartedResolve = r; });

  aiService.generateResponse = async ({ customerText }) => {
    aiCalls.push(customerText);
    if (aiCalls.length === 1) {
      firstCallStartedResolve();
      await sleep(140); // IA demora pensando no 1º turno
      return {
        text: 'Resposta obsoleta que NAO pode ser enviada.',
        isHandoff: false,
        isNoResponse: false,
        photoCodes: [],
        missedDemands: [],
        sentiment: 'NEUTRAL'
      };
    }
    return {
      text: 'Vi que é em Igrejinha também!\n\nQual é o melhor horário pra você?',
      isHandoff: false,
      isNoResponse: false,
      photoCodes: [],
      missedDemands: [],
      sentiment: 'NEUTRAL'
    };
  };

  await messageQueueService.enqueueMessage({
    tenant: mockTenant,
    customerPhone: '5551988887777',
    text: 'preciso limpar fossa',
    instanceName: 'inst-test',
    messageKey: { id: 'barge-1', remoteJid: '5551988887777@s.whatsapp.net' }
  });
  await firstCallStarted;
  // Cliente envia complemento enquanto a IA ainda está gerando a 1ª resposta
  await messageQueueService.enqueueMessage({
    tenant: mockTenant,
    customerPhone: '5551988887777',
    text: 'aqui em Igrejinha',
    instanceName: 'inst-test',
    messageKey: { id: 'barge-2', remoteJid: '5551988887777@s.whatsapp.net' }
  });
  await sleep(500);

  assert.strictEqual(dispatchedBatches.length, 1, 'Resposta obsoleta deve ser descartada (só 1 envio final)');
  assert.ok(dispatchedBatches[0][0].includes('Igrejinha'), 'Resposta final deve considerar a 2ª mensagem');
  assert.ok(
    aiCalls[1].includes('preciso limpar fossa') && aiCalls[1].includes('aqui em Igrejinha'),
    '2º turno deve receber msg 1 + msg 2 mescladas'
  );
  console.log('✅ [5/6] Barge-In pré-envio descarta resposta obsoleta e mescla mensagens no novo turno');

  // 5. Bloqueio de foto aleatória de serviço
  prisma.catalogItem.findMany = async () => [];
  prisma.serviceItem.findMany = async () => [
    {
      id: 'srv-hidro-1234',
      sku: 'GURI-HIDRO-02',
      name: 'Hidrojateamento & Caixa de Gordura',
      imageUrl: 'https://images.unsplash.com/photo-1581094794329-c8112a89af12',
      videoUrl: null
    }
  ];

  const mediaWithoutAsk = await messageQueueService.resolveCatalogMedia('t1', ['GURI-HIDRO-02'], {
    customerText: 'vcs trabalham com isso?'
  });
  assert.strictEqual(mediaWithoutAsk.length, 0, 'Não deve enviar foto de serviço sem o cliente pedir');

  const mediaWithAsk = await messageQueueService.resolveCatalogMedia('t1', ['GURI-HIDRO-02'], {
    customerText: 'vcs tem foto desse serviço?'
  });
  assert.strictEqual(mediaWithAsk.length, 1, 'Deve enviar foto de serviço quando cliente pedir explicitamente');
  console.log('✅ [6/6] Guarda anti-spam bloqueia foto aleatória de serviço e libera quando cliente pede');

  // Restaura tudo
  messageQueueService.debounceTimeMs = origDebounce;
  messageQueueService.getDebounceMsForTenant = origGetDebounce;
  crmExtensions.touchContact = origTouch;
  crmExtensions.isPhoneAiBlocked = origIsBlocked;
  crmExtensions.getActivePromotions = origPromos;
  crmExtensions.buildCustomerProfileContext = origProfile;
  crmExtensions.matchAutoQuickReply = origAutoQr;
  agendaService.isAuthorizedAgendaOperator = origAuthStaff;
  agendaService.buildAvailabilityPromptContext = origAvailCtx;
  agendaService.buildCustomerAppointmentsContext = origApptsCtx;
  billingService.buildCustomerBillingContext = origBillCtx;
  salesService.buildCustomerQuotesContext = origQuoteCtx;
  stockService.searchProduct = origStockSearch;
  chatSessionService.getOrCreateSession = origGetSess;
  chatSessionService.isSessionPaused = origIsPaused;
  chatSessionService.getRecentHistory = origHist;
  chatSessionService.appendMessage = origAppend;
  evolutionClient.markAsRead = origMarkRead;
  evolutionClient.createTypingSession = origCreateTyping;
  evolutionClient.sendTextBubblesWithTyping = origSendBubbles;
  aiService.generateResponse = origGen;
  prisma.catalogItem.findMany = origFindCatalog;
  prisma.serviceItem.findMany = origFindService;
  antiBanService.sleep = origSleep;
  antiBanService.enforceRateLimit = origRateLimit;
  prisma.chatSession.update = origChatUpdate;

  console.log('\n🎉 Todos os 6 testes do Pipeline Humanizado do WhatsApp passaram!\n');
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ Falha nos testes do pipeline humanizado:', err);
  process.exit(1);
});
