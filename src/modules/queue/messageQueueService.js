const { logger } = require('../../config');
const prisma = require('../../database/prisma');
const tenantService = require('../tenants/tenantService');
const stockService = require('../stock/stockService');
const aiService = require('../ai/aiService');
const chatSessionService = require('../chat/chatSessionService');
const evolutionClient = require('../whatsapp/evolutionClient');
const whatsappSyncService = require('../whatsapp/whatsappSyncService');
const antiBanService = require('../whatsapp/antiBanService');
const { splitIntoHumanBubbles } = require('../ai/humanizerFilter');
const crmExtensions = require('../business/crmExtensionsService');
const agendaService = require('../business/agendaService');
const billingService = require('../business/billingService');
const salesService = require('../business/salesService');

class MessageQueueService {
  constructor() {
    this.debounceTimeMs = Number(process.env.WA_DEBOUNCE_MS) || 6500; // 6.5 segundos (agrupa rajadas naturais)
    this.buffer = new Map(); // queueKey -> { timer, messages, mediaItems, audioItems, documentItems, ... }
    this.processingLocks = new Set(); // Trava de concorrência por conversa
    this.inFlightInboundWaIds = new Set(); // IDs de mensagens do cliente em debounce/processamento (evita duplicata com sync Evolution)
    this.conversationEpochs = new Map(); // queueKey -> número monotônico incrementado a cada nova msg do cliente
    this.activeDispatches = new Map(); // queueKey -> { epoch, abortController, phase, inboundPersisted, carried*, typingSession }
  }

  /**
   * Normaliza o telefone brasileiro (com/sem 9º dígito móvel) em uma chave canônica única
   * para que mensagens do mesmo contato sempre caiam no mesmo debounce e trava de concorrência.
   */
  getCanonicalQueueKey(tenantId, customerPhone) {
    let digits = String(customerPhone || '').replace(/\D/g, '');
    if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
      digits = `${digits.slice(0, 4)}${digits.slice(5)}`;
    } else if (digits.length === 11 && digits[2] === '9') {
      digits = `55${digits.slice(0, 2)}${digits.slice(3)}`;
    } else if (digits.length === 10 && /^[1-9]\d/.test(digits)) {
      digits = `55${digits}`;
    }
    return `${tenantId}:${digits || String(customerPhone || '').trim()}`;
  }

  getDebounceMsForTenant(tenant) {
    const raw = Number(tenant?.parsedSettings?.botFeatures?.debounceMs);
    if (Number.isFinite(raw) && raw >= 2000 && raw <= 15000) {
      return Math.round(raw);
    }
    return this.debounceTimeMs;
  }

  isInboundMessagePending(waId) {
    if (!waId) return false;
    return this.inFlightInboundWaIds.has(String(waId));
  }

  getBotFeatures(tenant) {
    const raw = tenant?.parsedSettings?.botFeatures || {};
    const storeInfo = tenant?.parsedSettings?.storeInfo || {};
    const adminCaps = tenantService.getTenantWhatsAppCapabilities(tenant);
    return {
      whatsappEnabled: adminCaps.whatsappEnabled,
      aiMasterEnabled: raw.aiMasterEnabled !== false,
      testModeEnabled: raw.testModeEnabled === true,
      testModePhone: String(raw.testModePhone || '').replace(/\D/g, ''),
      testModeContactName: String(raw.testModeContactName || '').trim(),
      audioUnderstandingEnabled: adminCaps.audioUnderstanding && raw.audioUnderstandingEnabled !== false,
      pdfReadingEnabled: adminCaps.pdfReading && raw.pdfReadingEnabled !== false,
      visionPhotosEnabled: adminCaps.visionPhotos,
      antiBanEnabled: adminCaps.antiBan && raw.antiBanEnabled !== false,
      quotedRepliesEnabled: adminCaps.quotedReplies && raw.quotedRepliesEnabled !== false,
      reactionsEnabled: adminCaps.reactions && raw.reactionsEnabled !== false,
      locationPinEnabled: adminCaps.locationPin && raw.locationPinEnabled !== false,
      pollsEnabled: adminCaps.polls,
      postServiceReviewEnabled: adminCaps.postServiceReview,
      sentimentAlertEnabled: adminCaps.sentimentAlert && raw.sentimentAlertEnabled !== false,
      quickRepliesEnabled: adminCaps.quickReplies,
      catalogMediaSendEnabled: adminCaps.catalogMediaSend,
      reviewMode: raw.reviewMode || (storeInfo.googleReviewUrl ? 'google_review' : 'poll_csat'),
      adminCaps
    };
  }

  getPresenceTarget(customerPhone, lastMessageKey = null) {
    const clean = String(customerPhone || '').replace(/\D/g, '');
    if (clean) return clean;
    const jid = String(lastMessageKey?.remoteJid || '').trim();
    if (jid && !/@lid$/i.test(jid)) return jid;
    return '';
  }

  /**
   * Compara dois números de WhatsApp tolerando prefixo DDI 55 e formatação.
   */
  phonesMatch(phoneA, phoneB) {
    const a = String(phoneA || '').replace(/\D/g, '');
    const b = String(phoneB || '').replace(/\D/g, '');
    if (!a || !b) return false;
    if (a === b) return true;
    const normA = a.startsWith('55') && a.length >= 12 ? a.slice(2) : a;
    const normB = b.startsWith('55') && b.length >= 12 ? b.slice(2) : b;
    if (normA === normB) return true;
    // Tolera diferença do 9º dígito celular mantendo DDD + últimos 8 dígitos iguais
    if (normA.length >= 10 && normB.length >= 10) {
      return normA.slice(0, 2) === normB.slice(0, 2) && normA.slice(-8) === normB.slice(-8);
    }
    return false;
  }

  /**
   * Verifica rapidamente se o bot está apto a responder este contato para iniciar "digitando..." cedo
   * (sem vazar "digitando..." em chats pausados, bloqueados ou fora do Modo de Teste).
   */
  async shouldStartEarlyTyping(tenant, customerPhone) {
    try {
      if (!tenant || !customerPhone) return false;
      const features = this.getBotFeatures(tenant);
      if (!features.whatsappEnabled) return false;
      if (features.testModeEnabled) {
        const isAllowed = Boolean(features.testModePhone) && this.phonesMatch(customerPhone, features.testModePhone);
        if (!isAllowed) return false;
      }
      const staffOperator = await agendaService.isAuthorizedAgendaOperator(tenant.id, customerPhone).catch(() => null);
      const isAgendaStaff = Boolean(staffOperator && agendaService.getAgendaFeatures(tenant).whatsappCommand);
      if (!features.aiMasterEnabled && !isAgendaStaff) return false;
      const isBlocked = await crmExtensions.isPhoneAiBlocked(tenant.id, customerPhone).catch(() => false);
      if (isBlocked && !isAgendaStaff) return false;
      const session = await chatSessionService.getOrCreateSession(tenant.id, customerPhone).catch(() => null);
      if (session) {
        const isPaused = await chatSessionService.isSessionPaused(session).catch(() => false);
        if (isPaused && !isAgendaStaff) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Cancela imediatamente qualquer buffer de debounce ou indicador "digitando..." pendente
   * para um cliente (ex: quando um atendente humano assume ou responde antes dos 4.5s).
   */
  cancelPendingForCustomer(tenantId, customerPhone) {
    if (!tenantId || !customerPhone) return false;
    const keysToCancel = new Set([this.getCanonicalQueueKey(tenantId, customerPhone)]);
    const variants = chatSessionService.getBrazilianPhoneVariants(customerPhone);
    for (const v of variants) keysToCancel.add(`${tenantId}:${v}`);

    let cancelled = false;
    for (const queueKey of keysToCancel) {
      const pending = this.buffer.get(queueKey);
      if (pending) {
        if (pending.timer) {
          clearTimeout(pending.timer);
          pending.timer = null;
        }
        if (pending.typingSession) {
          pending.typingSession.stop();
          pending.typingSession = null;
        }
        if (Array.isArray(pending.waIds)) {
          for (const id of pending.waIds) {
            this.inFlightInboundWaIds.delete(String(id));
          }
        }
        if (pending.lastMessageKey?.id) {
          this.inFlightInboundWaIds.delete(String(pending.lastMessageKey.id));
        }
        this.buffer.delete(queueKey);
        cancelled = true;
      }

      const active = this.activeDispatches.get(queueKey);
      if (active) {
        this.conversationEpochs.set(queueKey, (this.conversationEpochs.get(queueKey) || 0) + 1);
        active.abortController.abort('human_takeover');
        if (active.typingSession) {
          active.typingSession.stop();
        }
        cancelled = true;
      }
    }
    if (cancelled) {
      logger.info({ tenantId, customerPhone }, 'Buffer de debounce/disparo da IA cancelado após intervenção humana.');
    }
    return cancelled;
  }

  /**
   * Enfileira uma mensagem recebida com debounce automático.
   */
  async enqueueMessage({
    tenant,
    customerPhone,
    pushName = null,
    text,
    media,
    audio = null,
    document = null,
    sharedContacts = [],
    messageKey = null,
    instanceName
  }) {
    const queueKey = this.getCanonicalQueueKey(tenant.id, customerPhone);
    const nextEpoch = (this.conversationEpochs.get(queueKey) || 0) + 1;
    this.conversationEpochs.set(queueKey, nextEpoch);

    // Verifica se há geração/disparo da IA em andamento para este contato (Barge-In!)
    const activeDispatch = this.activeDispatches.get(queueKey);
    let interruptedPreSend = null;
    if (activeDispatch) {
      activeDispatch.abortController.abort('customer_interrupted');
      if (activeDispatch.typingSession) {
        activeDispatch.typingSession.stop();
      }
      if (activeDispatch.phase === 'pre_send' && !activeDispatch.mergedIntoBuffer) {
        activeDispatch.mergedIntoBuffer = true;
        interruptedPreSend = activeDispatch;
        logger.info(
          { queueKey, epoch: nextEpoch },
          'Nova mensagem do cliente durante geração da IA — abortando turno anterior e agrupando tudo.'
        );
      } else {
        logger.info(
          { queueKey, epoch: nextEpoch, phase: activeDispatch.phase },
          'Nova mensagem do cliente durante envio de balões — sinalizando interrupção imediata.'
        );
      }
    }

    let queueItem = this.buffer.get(queueKey);
    const isFirstInBurst = !queueItem;

    if (!queueItem) {
      queueItem = {
        tenant,
        customerPhone,
        pushName,
        instanceName,
        messages: [],
        mediaItems: [],
        audioItems: [],
        documentItems: [],
        sharedContacts: [],
        waIds: [],
        alreadyPersistedMessageCount: 0,
        lastMessageKey: null,
        typingSession: null,
        timer: null
      };
      this.buffer.set(queueKey, queueItem);
    }

    // Se interrompeu antes do 1º balão sair, resgata e prepende as mensagens/mídias anteriores no novo turno
    if (interruptedPreSend) {
      if (Array.isArray(interruptedPreSend.carriedMessages) && interruptedPreSend.carriedMessages.length > 0) {
        queueItem.messages.unshift(...interruptedPreSend.carriedMessages);
        if (interruptedPreSend.inboundPersisted) {
          queueItem.alreadyPersistedMessageCount =
            (queueItem.alreadyPersistedMessageCount || 0) + interruptedPreSend.carriedMessages.length;
        }
      }
      if (Array.isArray(interruptedPreSend.carriedMedia) && interruptedPreSend.carriedMedia.length > 0) {
        queueItem.mediaItems.unshift(...interruptedPreSend.carriedMedia);
      }
      if (Array.isArray(interruptedPreSend.carriedAudios) && interruptedPreSend.carriedAudios.length > 0) {
        queueItem.audioItems.unshift(...interruptedPreSend.carriedAudios);
      }
      if (Array.isArray(interruptedPreSend.carriedDocs) && interruptedPreSend.carriedDocs.length > 0) {
        queueItem.documentItems.unshift(...interruptedPreSend.carriedDocs);
      }
      if (Array.isArray(interruptedPreSend.carriedSharedContacts) && interruptedPreSend.carriedSharedContacts.length > 0) {
        for (const sc of interruptedPreSend.carriedSharedContacts) {
          if (sc?.phone && !queueItem.sharedContacts.some((e) => e.phone === sc.phone)) {
            queueItem.sharedContacts.unshift(sc);
          }
        }
      }
      if (Array.isArray(interruptedPreSend.carriedWaIds) && interruptedPreSend.carriedWaIds.length > 0) {
        for (const id of interruptedPreSend.carriedWaIds) {
          if (!queueItem.waIds.includes(id)) queueItem.waIds.push(id);
        }
      }
    }

    if (messageKey?.id) {
      const waIdStr = String(messageKey.id);
      this.inFlightInboundWaIds.add(waIdStr);
      if (!queueItem.waIds) queueItem.waIds = [];
      if (!queueItem.waIds.includes(waIdStr)) queueItem.waIds.push(waIdStr);
    }

    if (pushName && !queueItem.pushName) {
      queueItem.pushName = pushName;
    }
    if (text) {
      queueItem.messages.push(text);
    }
    if (media) {
      queueItem.mediaItems.push(media);
    }
    if (audio) {
      queueItem.audioItems.push(audio);
    }
    if (document) {
      queueItem.documentItems.push(document);
    }
    if (Array.isArray(sharedContacts) && sharedContacts.length > 0) {
      for (const sc of sharedContacts) {
        if (sc?.phone && !queueItem.sharedContacts.some((e) => e.phone === sc.phone)) {
          queueItem.sharedContacts.push(sc);
        }
      }
    }
    if (messageKey && messageKey.id) {
      queueItem.lastMessageKey = messageKey;
    }

    // Inicia "digitando..." logo após a 1ª mensagem do cliente (padrão global NEO),
    // mantendo presença viva sem corrida durante o debounce e o raciocínio da IA.
    if (isFirstInBurst && instanceName) {
      const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
      void this.shouldStartEarlyTyping(tenant, customerPhone).then((canType) => {
        if (!canType) return;
        if (queueItem.typingSession) return;
        const sessionCtrl = evolutionClient.createTypingSession(instanceName, customerPhone, {
          overrideCfg,
          altJid: messageKey?.remoteJid || null,
          quotedMessageKey: messageKey || null,
          pulseMs: 2400
        });
        queueItem.typingSession = sessionCtrl;
        sessionCtrl.start(650);
      });
    }

    // Cancela timer anterior e reinicia a janela de debounce
    if (queueItem.timer) {
      clearTimeout(queueItem.timer);
    }

    const waitMs = this.getDebounceMsForTenant(tenant);
    logger.debug(
      {
        queueKey,
        epoch: nextEpoch,
        debounceMs: waitMs,
        msgCount: queueItem.messages.length,
        images: queueItem.mediaItems.length,
        audios: queueItem.audioItems.length,
        docs: queueItem.documentItems.length
      },
      'Mensagem adicionada ao buffer de debounce'
    );

    queueItem.timer = setTimeout(() => {
      this.processQueueItem(queueKey);
    }, waitMs);
  }

  async trackMatchedDemands(tenantId, stockContext) {
    if (!Array.isArray(stockContext) || stockContext.length === 0) return;
    const topItem = stockContext.find((it) => it && (it['modelo/produto'] || it.name));
    if (!topItem) return;
    const itemName = topItem['modelo/produto'] || topItem.name;
    await crmExtensions
      .recordExistingDemand(tenantId, {
        itemType: 'PRODUCT',
        itemName
      })
      .catch(() => {});
  }

  /**
   * Dispara convite de avaliação (Google Meu Negócio direto, Enquete CSAT ou Ambos).
   */
  async dispatchReviewRequest(tenant, customerPhone, instanceName = null, overrideMode = null) {
    const storeInfo = tenant?.parsedSettings?.storeInfo || {};
    const features = this.getBotFeatures(tenant);
    const syncPrefs = whatsappSyncService.getSyncSettings(tenant).preferences;
    const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
    const mode = overrideMode || features.reviewMode;
    const googleUrl = String(storeInfo.googleReviewUrl || '').trim();
    const sentParts = [];

    if ((mode === 'google_review' || mode === 'both') && googleUrl) {
      const reviewText =
        `Obrigado pelo contato com *${tenant.name}*! Sua opinião faz toda a diferença para continuarmos melhorando.\n\n` +
        `Se puder deixar sua avaliação no nosso perfil do Google, leva menos de 15 segundos:\n${googleUrl}`;
      if (instanceName) {
        const typingMs =
          syncPrefs.typingIndicator !== false
            ? Math.min(4000, Math.max(1600, antiBanService.computeTypingDelayMs(reviewText, tenant)))
            : 0;
        await evolutionClient.sendTextMessage(
          instanceName,
          customerPhone,
          reviewText,
          null,
          overrideCfg,
          typingMs > 0 ? { delay: typingMs, presence: 'composing' } : {}
        );
      }
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: reviewText,
        metadata: { action: 'google_review_link', googleReviewUrl: googleUrl }
      });
      sentParts.push('google_review');
    }

    if (mode === 'poll_csat' || mode === 'both' || !googleUrl) {
      const pollTitle = `Como você avalia seu atendimento na ${tenant.name}?`;
      const pollValues = ['⭐⭐⭐⭐⭐ Excelente', '⭐⭐⭐⭐ Muito bom', '⭐⭐⭐ Regular', '⭐ Precisa melhorar'];
      if (instanceName) {
        await evolutionClient.sendPoll(instanceName, customerPhone, pollTitle, pollValues, 1, overrideCfg);
      }
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: `[Enquete CSAT] ${pollTitle} (${pollValues.join(' | ')})`,
        metadata: { action: 'csat_poll', poll: { name: pollTitle, values: pollValues } }
      });
      sentParts.push('poll_csat');
    }

    return {
      mode,
      sentParts,
      googleReviewUrl: googleUrl || null
    };
  }

  /**
   * Dispara Pin de Localização nativo (ou link Google Maps caso coordenadas não estejam preenchidas).
   */
  async dispatchLocationPin(tenant, customerPhone, instanceName = null) {
    const storeInfo = tenant?.parsedSettings?.storeInfo || {};
    const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
    const lat = Number(storeInfo.latitude);
    const lng = Number(storeInfo.longitude);
    const hasCoords =
      String(storeInfo.latitude || '').trim() !== '' &&
      String(storeInfo.longitude || '').trim() !== '' &&
      Number.isFinite(lat) &&
      Number.isFinite(lng);

    if (hasCoords) {
      if (instanceName) {
        await evolutionClient.sendLocation(instanceName, customerPhone, {
          name: tenant.name,
          address: storeInfo.address || storeInfo.city || '',
          latitude: lat,
          longitude: lng
        }, overrideCfg);
      }
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: `[Pin de Localização] ${tenant.name}${storeInfo.address ? ` — ${storeInfo.address}` : ''} (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        metadata: { action: 'location_pin', latitude: lat, longitude: lng }
      });
      return { type: 'native_pin', latitude: lat, longitude: lng };
    }

    const fallbackText = storeInfo.mapsUrl
      ? `Nossa localização no mapa: ${storeInfo.mapsUrl}${storeInfo.address ? `\nEndereço: ${storeInfo.address}` : ''}`
      : storeInfo.address
      ? `Nosso endereço: ${storeInfo.address}${storeInfo.city ? ` (${storeInfo.city})` : ''}`
      : null;

    if (fallbackText) {
      if (instanceName) {
        const syncPrefs = whatsappSyncService.getSyncSettings(tenant).preferences;
        const typingMs =
          syncPrefs.typingIndicator !== false
            ? Math.min(3500, Math.max(1600, antiBanService.computeTypingDelayMs(fallbackText, tenant)))
            : 0;
        await evolutionClient.sendTextMessage(
          instanceName,
          customerPhone,
          fallbackText,
          null,
          overrideCfg,
          typingMs > 0 ? { delay: typingMs, presence: 'composing' } : {}
        );
      }
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: fallbackText,
        metadata: { action: 'location_text' }
      });
      return { type: 'maps_link', text: fallbackText };
    }

    return { type: 'none' };
  }

  /**
   * Executa os efeitos colaterais das tags ocultas da IA (PDF extract, reação, pin, vCard, poll, review, sentimento).
   */
  async executeAiSideEffects({
    tenant,
    customerPhone,
    customerName,
    aiResult,
    instanceName = null,
    lastMessageKey = null,
    messageSnippet = '',
    allowStaffOverride = false,
    savedMediaUrl = null
  }) {
    const features = this.getBotFeatures(tenant);
    const storeInfo = tenant?.parsedSettings?.storeInfo || {};
    const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
    const sideEffects = {
      documentSaved: null,
      reactionSent: null,
      locationSent: false,
      vcardSent: false,
      pollSent: false,
      reviewSent: false,
      sentimentAlertTriggered: false,
      appointmentBooked: null,
      appointmentCancelled: null,
      appointmentConfirmed: null,
      appointmentRescheduled: null,
      staffAppointmentCancelled: null,
      billingFilesSent: [],
      quotePdfSent: null
    };

    // 1. Demandas perdidas (oportunidades vinculadas à conversa)
    if (Array.isArray(aiResult.missedDemands) && aiResult.missedDemands.length > 0) {
      for (const term of aiResult.missedDemands) {
        await crmExtensions
          .recordMissedDemand(tenant.id, term, {
            customerPhone,
            customerName: customerName || customerPhone,
            messageSnippet: String(messageSnippet || '').slice(0, 220)
          })
          .catch(() => {});
      }
    }

    // 2. Documento / Comprovante PIX / Boleto extraído -> concilia cobrança aberta ou cria DocumentSubmission
    if (aiResult.docExtract && features.pdfReadingEnabled) {
      try {
        const savedDoc = await billingService.reconcileCustomerPaymentReceipt(tenant.id, customerPhone, {
          docExtract: aiResult.docExtract,
          customerName: customerName || customerPhone,
          mediaUrl: savedMediaUrl,
          fallbackSummary: aiResult.text.slice(0, 300)
        });
        sideEffects.documentSaved = savedDoc;
      } catch (err) {
        logger.warn({ err: err.message, tenantId: tenant.id }, 'Erro ao conciliar/salvar DocumentSubmission extraído pela IA');
      }
    }

    // 3. Reação com emoji na mensagem do cliente
    const emoji = aiResult.reactionEmoji || (aiResult.docExtract && features.pdfReadingEnabled ? '👍' : null);
    if (emoji && features.reactionsEnabled) {
      sideEffects.reactionSent = emoji;
      if (instanceName && lastMessageKey?.id) {
        await evolutionClient.sendReaction(instanceName, lastMessageKey, emoji, overrideCfg);
      }
    }

    // 4. Pin de Localização nativo
    if (aiResult.sendLocation && features.locationPinEnabled) {
      const locRes = await this.dispatchLocationPin(tenant, customerPhone, instanceName);
      sideEffects.locationSent = locRes.type !== 'none';
    }

    // 5. Cartão de Contato (vCard)
    if (aiResult.sendVcard && features.locationPinEnabled && storeInfo.phone) {
      if (instanceName) {
        await evolutionClient.sendContactCard(instanceName, customerPhone, {
          fullName: tenant.name,
          phoneNumber: storeInfo.phone,
          organization: tenant.name
        }, overrideCfg);
      }
      sideEffects.vcardSent = true;
    }

    // 6. Enquete Nativa do WhatsApp
    if (features.pollsEnabled && aiResult.poll && aiResult.poll.name && Array.isArray(aiResult.poll.values) && aiResult.poll.values.length >= 2) {
      if (instanceName) {
        await evolutionClient.sendPoll(
          instanceName,
          customerPhone,
          aiResult.poll.name,
          aiResult.poll.values,
          1,
          overrideCfg
        );
      }
      sideEffects.pollSent = true;
    }

    // 7. Avaliação Pós-Atendimento (Google Meu Negócio ou Enquete CSAT)
    if (aiResult.sendReview && features.postServiceReviewEnabled) {
      await this.dispatchReviewRequest(tenant, customerPhone, instanceName);
      sideEffects.reviewSent = true;
    }

    // 8. Termômetro de Sentimento & Alerta Vermelho Urgente
    if (aiResult.sentiment) {
      await chatSessionService
        .updateSessionSentiment(tenant.id, customerPhone, {
          sentiment: aiResult.sentiment,
          reason:
            aiResult.sentiment === 'URGENT'
              ? 'Alerta Urgente detectado pela IA — prioridade máxima'
              : aiResult.sentiment === 'FRUSTRATED'
              ? 'Cliente insatisfeito / frustrado detectado pela IA'
              : null
        })
        .catch(() => {});

      const agendaFeatures = agendaService.getAgendaFeatures(tenant);
      const isTeamManagedServices =
        tenant.businessType === 'SERVICES' && !agendaFeatures.clientSelfBooking;

      if (
        features.sentimentAlertEnabled &&
        (aiResult.sentiment === 'FRUSTRATED' ||
          (aiResult.sentiment === 'URGENT' && !isTeamManagedServices))
      ) {
        sideEffects.sentimentAlertTriggered = true;
        aiResult.isHandoff = true;
      } else if (features.sentimentAlertEnabled && aiResult.sentiment === 'URGENT') {
        sideEffects.sentimentAlertTriggered = true;
      }
    }

    // 8.5 Autoagendamento solicitado pela IA ([BOOK_APPOINTMENT:{...}])
    if (aiResult.bookAppointment) {
      const bookRes = await agendaService
        .createBotBookedAppointment({
          tenant,
          customerPhone,
          customerName,
          booking: aiResult.bookAppointment,
          allowStaffOverride
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao gravar autoagendamento da IA');
          return { created: false, reason: 'error' };
        });
      sideEffects.appointmentBooked = bookRes;
      if (allowStaffOverride && bookRes?.created) {
        aiResult.isHandoff = false;
      }
    }

    // 8.6 Ações adaptativas da IA em agendamentos existentes do cliente (cancelar / confirmar / remarcar)
    if (aiResult.cancelAppointment) {
      sideEffects.appointmentCancelled = await agendaService
        .cancelAppointmentByCustomerAi({
          tenant,
          customerPhone,
          appointmentId: aiResult.cancelAppointment.appointmentId,
          reason: aiResult.cancelAppointment.reason || messageSnippet
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao cancelar agendamento via IA');
          return { updated: false, reason: 'error' };
        });
    }

    if (aiResult.confirmAppointment) {
      sideEffects.appointmentConfirmed = await agendaService
        .confirmAppointmentByCustomerAi({
          tenant,
          customerPhone,
          appointmentId: aiResult.confirmAppointment.appointmentId
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao confirmar agendamento via IA');
          return { updated: false, reason: 'error' };
        });
    }

    if (aiResult.rescheduleAppointment) {
      sideEffects.appointmentRescheduled = await agendaService
        .rescheduleAppointmentByCustomerAi({
          tenant,
          customerPhone,
          appointmentId: aiResult.rescheduleAppointment.appointmentId,
          newDate: aiResult.rescheduleAppointment.newDate,
          newTime: aiResult.rescheduleAppointment.newTime,
          reason: aiResult.rescheduleAppointment.reason || messageSnippet
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao remarcar agendamento via IA');
          return { updated: false, notified: false, reason: 'error' };
        });
    }

    // 8.6.5 Cancelamento de agendamento de qualquer cliente solicitado por operador autorizado
    if (allowStaffOverride && aiResult.staffCancelAppointment) {
      sideEffects.staffAppointmentCancelled = await agendaService
        .cancelAppointmentByStaffAi({
          tenant,
          operatorPhone: customerPhone,
          appointmentId: aiResult.staffCancelAppointment.appointmentId,
          customerQuery: aiResult.staffCancelAppointment.customerQuery,
          reason: aiResult.staffCancelAppointment.reason || messageSnippet
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao cancelar agendamento via operador autorizado');
          return { updated: false, reason: 'error' };
        });
    }

    // 8.7 Envio de PDFs (NF/Boleto) em aberto quando a IA emitir [SEND_BILLING_FILES] (pula se já enviado por tool)
    if (aiResult.sendBillingFiles && !(aiResult.toolSideEffects?.billingFilesSent?.length > 0)) {
      const sentRes = await billingService
        .sendOpenBillingAttachmentsForCustomer(tenant, customerPhone, {
          pushName: customerName || '',
          instanceName,
          overrideCfg
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao enviar anexos de cobrança via IA');
          return { sentFiles: [] };
        });
      sideEffects.billingFilesSent = sentRes.sentFiles || [];
    } else if (aiResult.toolSideEffects?.billingFilesSent?.length > 0) {
      sideEffects.billingFilesSent = aiResult.toolSideEffects.billingFilesSent;
    }

    // 8.8 Envio de PDF de orçamento (Vendas) pertencente ao cliente quando a IA emitir [SEND_QUOTE_PDF:{...}] (pula se já enviado por tool)
    if (aiResult.sendQuotePdf && !aiResult.toolSideEffects?.quotePdfSent?.sent) {
      sideEffects.quotePdfSent = await salesService
        .sendOwnedSalesQuotePdfForCustomer(tenant, customerPhone, {
          quoteId: aiResult.sendQuotePdf.quoteId,
          code: aiResult.sendQuotePdf.code,
          instanceName,
          overrideCfg
        })
        .catch((err) => {
          logger.warn({ err: err.message, tenantId: tenant.id }, 'Falha ao enviar PDF de orçamento via IA');
          return { sent: false, reason: 'error' };
        });
    } else if (aiResult.toolSideEffects?.quotePdfSent) {
      sideEffects.quotePdfSent = aiResult.toolSideEffects.quotePdfSent;
    }

    return sideEffects;
  }

  async processQueueItem(queueKey) {
    const item = this.buffer.get(queueKey);
    if (!item) return;

    if (this.processingLocks.has(queueKey)) {
      item.timer = setTimeout(() => this.processQueueItem(queueKey), 200);
      return;
    }

    this.processingLocks.add(queueKey);
    this.buffer.delete(queueKey);

      const {
        tenant,
        customerPhone,
        pushName,
        messages,
        mediaItems,
        audioItems,
        documentItems,
        sharedContacts = [],
        waIds = [],
        alreadyPersistedMessageCount = 0,
        lastMessageKey,
        instanceName
      } = item;
      let typingSession = item.typingSession || null;

      const myEpoch = this.conversationEpochs.get(queueKey) || 0;
      const abortController = new AbortController();
      const activeDispatch = {
        epoch: myEpoch,
        abortController,
        phase: 'pre_send',
        inboundPersisted: alreadyPersistedMessageCount > 0,
        mergedIntoBuffer: false,
        carriedMessages: [...messages],
        carriedMedia: [...mediaItems],
        carriedAudios: [...audioItems],
        carriedDocs: [...documentItems],
        carriedSharedContacts: [...sharedContacts],
        carriedWaIds: [...waIds],
        typingSession
      };
      this.activeDispatches.set(queueKey, activeDispatch);
      const isStale = () =>
        abortController.signal.aborted || (this.conversationEpochs.get(queueKey) || 0) !== myEpoch;

    const features = this.getBotFeatures(tenant);
    const syncPrefs = whatsappSyncService.getSyncSettings(tenant).preferences;
    const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
    const activeImages = features.visionPhotosEnabled ? mediaItems : [];
    const activeAudios = features.audioUnderstandingEnabled ? audioItems : [];
    const activeDocs = features.pdfReadingEnabled ? documentItems : [];
    const activeSharedContacts = Array.isArray(sharedContacts) ? sharedContacts : [];
    const consolidatedText = messages.join('\n').trim();

    const sharedContactLabel =
      activeSharedContacts.length > 0
        ? `[Contato compartilhado: ${
            activeSharedContacts[0].name
              ? `${activeSharedContacts[0].name} (+${activeSharedContacts[0].phone})`
              : `+${activeSharedContacts[0].phone}`
          }]`
        : '';

    const mediaSummaryLabel =
      consolidatedText ||
      sharedContactLabel ||
      (activeDocs.length > 0
        ? `[Documento enviado: ${activeDocs[0]?.fileName || 'arquivo.pdf'}]`
        : activeAudios.length > 0
        ? '[Áudio enviado pelo cliente]'
        : activeImages.length > 0
        ? '[Foto enviada pelo cliente]'
        : '[Mídia]');

    const mediaType =
      activeDocs.length > 0
        ? 'document'
        : activeAudios.length > 0
        ? 'audio'
        : activeImages.length > 0
        ? 'image'
        : null;

    // Persiste áudio, imagem ou PDF recebido pelo cliente para visualização/download na aba Conversas
    let savedMediaUrl = null;
    if (audioItems.length > 0) {
      savedMediaUrl = await chatSessionService.persistChatAudio(tenant, audioItems[0]).catch(() => null);
    } else if (documentItems.length > 0 && documentItems[0]?.inlineData?.data) {
      const persistedDoc = await chatSessionService
        .persistChatMedia(tenant, documentItems[0].inlineData.data, documentItems[0].inlineData.mimeType || 'application/pdf')
        .catch(() => null);
      savedMediaUrl = persistedDoc?.url || null;
    } else if (mediaItems.length > 0 && mediaItems[0]?.inlineData?.data) {
      const persistedImg = await chatSessionService
        .persistChatMedia(tenant, mediaItems[0].inlineData.data, mediaItems[0].inlineData.mimeType || 'image/jpeg')
        .catch(() => null);
      savedMediaUrl = persistedImg?.url || null;
    }
    const savedAudioUrl = savedMediaUrl;

    try {
      // 0. Registra/atualiza contato automaticamente no CRM (com pushName do WhatsApp)
      await crmExtensions.touchContact(tenant.id, customerPhone, pushName).catch(() => {});

      // 0.25 Comando `!agenda` / `Agenda:` e revisão/confirmação de rascunho por texto OU áudio — funciona mesmo com aiBlocked=true
      const staffOperator = await agendaService.isAuthorizedAgendaOperator(tenant.id, customerPhone);
      const isAgendaStaff = Boolean(staffOperator && agendaService.getAgendaFeatures(tenant).whatsappCommand);
      const presenceTarget = this.getPresenceTarget(customerPhone, lastMessageKey);

      if (isAgendaStaff && (consolidatedText || activeAudios.length > 0 || activeSharedContacts.length > 0)) {
        const pendingRes = await agendaService.handleOperatorPendingDraftTurn({
          tenant,
          operatorPhone: customerPhone,
          text: consolidatedText,
          audioParts: activeAudios,
          sharedContacts: activeSharedContacts,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession,
          userInputLabel: consolidatedText || mediaSummaryLabel,
          userMediaUrl: savedAudioUrl,
          logUserMessage: true
        });
        if (pendingRes?.handled) {
          return {
            text: pendingRes.text,
            isHandoff: false,
            isNoResponse: false,
            photoCodes: [],
            agendaCommand: pendingRes
          };
        }
      }

      if (consolidatedText) {
        const agendaCmdResult = await agendaService.tryHandleWhatsAppAgendaCommand({
          tenant,
          customerPhone,
          text: consolidatedText,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession
        });
        if (agendaCmdResult?.handled) {
          return {
            text: agendaCmdResult.text,
            isHandoff: false,
            isNoResponse: false,
            photoCodes: [],
            agendaCommand: agendaCmdResult
          };
        }
      }

      // 0.30 Módulo WhatsApp desativado pelo Super Admin para esta empresa
      if (!features.whatsappEnabled) {
        logger.info({ tenantId: tenant.id, customerPhone }, 'WhatsApp IA desativado pelo Super Admin para este estabelecimento.');
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: mediaSummaryLabel,
          mediaType,
          mediaUrl: savedAudioUrl,
          metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
        });
        return { text: '', isNoResponse: true, disabledByAdmin: true };
      }

      // 0.35 Chave Mestre Liga/Desliga da IA (Kill Switch)
      // Mesmo com o atendimento livre da IA desligado, respostas Sim/Não de confirmação automática
      // e comandos de voz/texto de operadores autorizados da Agenda continuam operando!
      if (!features.aiMasterEnabled) {
        if ((consolidatedText || activeAudios.length > 0) && agendaService.getAgendaFeatures(tenant).autoConfirmation) {
          const confResult = await agendaService.tryHandleConfirmationReply({
            tenant,
            customerPhone,
            text: consolidatedText,
            audioParts: activeAudios,
            instanceName,
            lastMessageKey,
            syncPrefs,
            overrideCfg,
            typingSession
          });
          if (confResult?.handled) {
            await chatSessionService.appendMessage({
              tenantId: tenant.id,
              customerPhone,
              role: 'user',
              content: mediaSummaryLabel,
              mediaType,
              mediaUrl: savedAudioUrl,
              metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
            });
            return {
              text: confResult.text,
              isHandoff: false,
              isNoResponse: false,
              photoCodes: [],
              agendaConfirmation: confResult
            };
          }
        }

        if (!isAgendaStaff) {
          logger.info({ tenantId: tenant.id, customerPhone }, 'IA pausada via Chave Mestre (Kill Switch). Mensagem apenas registrada.');
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'user',
            content: mediaSummaryLabel,
            mediaType,
            mediaUrl: savedAudioUrl,
            metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
          });
          return { text: '', isNoResponse: true, pausedByKillSwitch: true };
        }
      }

      // 0.40 Modo de Teste em Contato Específico (ignora todos os outros chats)
      if (features.testModeEnabled) {
        const isAllowedTestContact =
          Boolean(features.testModePhone) && this.phonesMatch(customerPhone, features.testModePhone);
        if (!isAllowedTestContact) {
          logger.info(
            { tenantId: tenant.id, customerPhone, testModePhone: features.testModePhone },
            'Modo de Teste ativo: mensagem de outro contato ignorada pela IA.'
          );
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'user',
            content: mediaSummaryLabel,
            mediaType,
            mediaUrl: savedAudioUrl,
            metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
          });
          return { text: '', isNoResponse: true, ignoredByTestMode: true };
        }
      }

      // 0.45 Resposta Sim/Não (texto ou áudio) de confirmação de serviço agendado
      // roda ANTES dos bloqueios isBlocked/isPaused para que respostas a pedidos de confirmação
      // da Agenda atualizem o status mesmo se um humano interagiu com o cliente hoje!
      if ((consolidatedText || activeAudios.length > 0) && agendaService.getAgendaFeatures(tenant).autoConfirmation) {
        const confEarly = await agendaService.tryHandleConfirmationReply({
          tenant,
          customerPhone,
          text: consolidatedText,
          audioParts: activeAudios,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession
        });
        if (confEarly?.handled) {
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'user',
            content: mediaSummaryLabel,
            mediaType,
            mediaUrl: savedAudioUrl,
            metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
          });
          return {
            text: confEarly.text,
            isHandoff: false,
            isNoResponse: false,
            photoCodes: [],
            agendaConfirmation: confEarly
          };
        }
      }

      // 0.5 Verifica se o contato está na Lista de Bloqueio da IA
      // Se o colaborador autorizado com Função Agenda mandar áudio/texto de agenda, liberamos o pipeline em Modo Operador
      const isBlocked = await crmExtensions.isPhoneAiBlocked(tenant.id, customerPhone);
      if (isBlocked && !isAgendaStaff) {
        logger.info({ tenantId: tenant.id, customerPhone }, 'Contato bloqueado para IA no filtro de Contatos. Mensagem apenas registrada.');
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: mediaSummaryLabel,
          mediaType,
          mediaUrl: savedAudioUrl,
          metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
        });
        return { text: '', isNoResponse: true, blockedByContactFilter: true };
      }

      // 1. Checa se o atendimento está em pausa/handoff humano hoje (expira automaticamente no dia seguinte)
      const session = await chatSessionService.getOrCreateSession(tenant.id, customerPhone);
      const hadExpiredHandoff = Boolean(
        (session.state === 'HUMAN_HANDOFF' || session.pausedUntil) &&
          (!session.pausedUntil || new Date(session.pausedUntil) <= new Date())
      );
      const isPaused = await chatSessionService.isSessionPaused(session);

      // 1.2 Contexto opcional de Prospecção Regional (Caixa Limpa + Triagem IA)
      let activeProspectLead = null;
      let prospectingContext = '';
      if (session.prospectLeadId) {
        activeProspectLead = await prisma.prospectLead
          .findFirst({
            where: { id: session.prospectLeadId, tenantId: tenant.id }
          })
          .catch(() => null);
        if (activeProspectLead) {
          await prisma.prospectLead
            .update({ where: { id: activeProspectLead.id }, data: { lastReplyAt: new Date() } })
            .catch(() => {});
          if (activeProspectLead.status === 'OPT_OUT') {
            await chatSessionService.appendMessage({
              tenantId: tenant.id,
              customerPhone,
              role: 'user',
              content: mediaSummaryLabel,
              mediaType,
              mediaUrl: savedAudioUrl,
              metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined,
              silent: Boolean(session.hideFromInbox)
            });
            return { text: '', isNoResponse: true, blockedByProspectOptOut: true };
          }
          const prospectingService = require('../prospecting/prospectingService');
          const pCfg = prospectingService.getProspectingConfig(tenant);
          prospectingContext =
            `### CONTEXTO DE PROSPECÇÃO ATIVA (TRIAGEM AUTOMÁTICA)\n` +
            `Você abordou recentemente o estabelecimento "${activeProspectLead.name}"` +
            `${activeProspectLead.category ? ` (${activeProspectLead.category})` : ''}` +
            `${activeProspectLead.city ? ` em ${activeProspectLead.city}` : ''}.\n` +
            (pCfg.offerPitch ? `Oferta/proposta da empresa: ${pCfg.offerPitch}\n` : '') +
            `Critério de interesse: ${pCfg.qualificationCriteria}\n` +
            (pCfg.objectionHandling ? `Como lidar com dúvidas/objeções: ${pCfg.objectionHandling}\n` : '') +
            `REGRAS OBRIGATÓRIAS:\n` +
            `- Se o contato pedir para parar/não chamar mais: agradeça em 1 frase educada sem insistir e CHAME \`classificar_lead_prospeccao\` com \`stage: "OPT_OUT"\`.\n` +
            `- Se recusar com educação ("obrigado, não precisamos", "já temos fornecedor"): agradeça com leveza sem insistir e CHAME \`classificar_lead_prospeccao\` com \`stage: "REJECTED"\`.\n` +
            `- Se demonstrar curiosidade, pedir detalhes/preço/orçamento ou quiser saber como funciona: responda naturalmente com dados REAIS das ferramentas e CHAME \`classificar_lead_prospeccao\` com \`stage: "INTERESTED"\` ou \`"HOT"\` (se quiser fechar/orçar/agendar já).\n`;
          const realtimeBus = require('../realtime/realtimeBus');
          realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { leadId: activeProspectLead.id });
        }
      }

      if (isPaused) {
        logger.info(
          { tenantId: tenant.id, customerPhone, pausedUntil: session.pausedUntil },
          'Sessão em pausa hoje por atendente humano. Mensagem arquivada sem resposta do bot.'
        );
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: mediaSummaryLabel,
          mediaType,
          mediaUrl: savedAudioUrl,
          metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined
        });
        return;
      }

      // 1.5 Anti-Ban: Atraso humano de leitura + dois riscos azuis (respeitando preferência readReceipts)
      if (instanceName && lastMessageKey?.id && syncPrefs.readReceipts !== false) {
        if (features.antiBanEnabled) {
          const readDelay = antiBanService.computeReadDelayMs(tenant);
          await antiBanService.sleep(readDelay);
        }
        await evolutionClient.markAsRead(
          instanceName,
          lastMessageKey.remoteJid || `${customerPhone}@s.whatsapp.net`,
          lastMessageKey.id,
          overrideCfg
        );
      }

      // 2. Busca histórico recente
      const history = await chatSessionService.getRecentHistory(tenant.id, customerPhone, 10);

      // 3. Salva apenas a parte nova da mensagem do usuário (evita duplicata após barge-in pré-envio)
      const newInboundLabel =
        alreadyPersistedMessageCount > 0
          ? messages.slice(alreadyPersistedMessageCount).join('\n').trim() || ''
          : mediaSummaryLabel;
      if (newInboundLabel) {
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: newInboundLabel,
          mediaType,
          mediaUrl: savedAudioUrl,
          metadata: lastMessageKey ? { waMessageKey: lastMessageKey } : undefined,
          silent: Boolean(session.hideFromInbox)
        });
      }
      activeDispatch.inboundPersisted = true;

      // 3.35 Intercepta consulta do cliente sobre cobranças/boletos em aberto (respeitando governança de ferramentas)
      const toolGovernanceService = require('../ai/toolGovernanceService');
      const { effective: effectiveTools } = toolGovernanceService.resolveEffectiveToolPolicies(tenant);
      if (
        consolidatedText &&
        activeImages.length === 0 &&
        activeDocs.length === 0 &&
        effectiveTools.query_catalog_prices !== 'OFF'
      ) {
        const billingInquiry = await billingService.tryHandleCustomerBillingInquiry({
          tenant,
          customerPhone,
          pushName,
          text: consolidatedText,
          session,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession
        });
        if (billingInquiry?.handled) {
          return {
            text: billingInquiry.text,
            isHandoff: false,
            isNoResponse: false,
            photoCodes: [],
            billingInquiry
          };
        }
      }

      // 3.5 Verifica Gatilhos Automáticos de Respostas Rápidas (Quick Replies)
      if (features.quickRepliesEnabled && consolidatedText && activeImages.length === 0 && activeAudios.length === 0 && activeDocs.length === 0) {
        const autoReply = await crmExtensions.matchAutoQuickReply(
          tenant,
          consolidatedText,
          session.customerName || pushName || ''
        );
        if (autoReply) {
          let qrSentResults = [];
          if (instanceName) {
            const canonicalTarget = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
              ? lastMessageKey.remoteJid
              : presenceTarget;
            const qrBubbles = splitIntoHumanBubbles(autoReply.renderedText || '');
            const typingOn = true; // Padrão global NEO
            if (typingSession) {
              await typingSession.finishBeforeFirstBubble(2000);
            }
            if (isStale()) {
              return { text: '', isNoResponse: true, interruptedBeforeSend: true };
            }
            activeDispatch.phase = 'sending';
            qrSentResults = await evolutionClient.sendTextBubblesWithTyping(instanceName, canonicalTarget, qrBubbles, {
              quotedMessageKey: features.quotedRepliesEnabled ? lastMessageKey : null,
              overrideCfg,
              altJid: lastMessageKey?.remoteJid || null,
              typingEnabled: typingOn,
              firstBubbleTypingHandled: Boolean(typingSession),
              perBubbleTypingMs: 2100,
              interBubblePauseMs: 550,
              computeBubbleDelay: (b) => Math.min(3500, Math.max(1800, antiBanService.computeTypingDelayMs(b, tenant))),
              beforeEachBubble: () => antiBanService.enforceRateLimit(tenant),
              signal: abortController.signal,
              isInterrupted: isStale
            });
          }
          const qrWaIds = evolutionClient.extractWaMessageIds(qrSentResults);
          if (autoReply.triggerHandoff) {
            const timezone = tenant.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
            await chatSessionService.pauseSessionUntilEndOfDay(tenant.id, customerPhone, {
              reason: 'quick_reply_handoff',
              timezone
            });
          }
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'model',
            content: autoReply.renderedText,
            metadata: {
              quickReplyShortcut: autoReply.quickReply.shortcut,
              isHandoff: autoReply.triggerHandoff,
              ...(qrWaIds.length > 0 ? { waMessageIds: qrWaIds } : {}),
              ...(qrSentResults?.[0]?.key ? { waMessageKey: qrSentResults[0].key } : {})
            }
          });
          return {
            text: autoReply.renderedText,
            isHandoff: autoReply.triggerHandoff,
            isNoResponse: false,
            photoCodes: []
          };
        }
      }

      // 4. Busca no estoque do tenant + promoções ativas
      let stockContext = [];
      if (consolidatedText) {
        stockContext = await stockService.searchProduct(tenant, consolidatedText);
        await this.trackMatchedDemands(tenant.id, stockContext);
      } else if (activeImages.length > 0 || activeAudios.length > 0) {
        stockContext = await stockService.searchProduct(tenant, 'a');
      }
      const [
        activePromotions,
        availabilityContext,
        customerProfileContext,
        customerAppointmentsContext,
        customerBillingContext,
        customerQuotesContext,
        staffAgendaContext
      ] = await Promise.all([
        crmExtensions.getActivePromotions(tenant.id, { tenant }).catch(() => []),
        agendaService.buildAvailabilityPromptContext(tenant).catch(() => ''),
        crmExtensions.buildCustomerProfileContext(tenant.id, customerPhone, { tenant }).catch(() => ''),
        agendaService.buildCustomerAppointmentsContext(tenant, customerPhone).catch(() => ''),
        billingService.buildCustomerBillingContext(tenant, customerPhone, session.customerName || pushName || '').catch(() => ''),
        salesService.buildCustomerQuotesContext(tenant, customerPhone).catch(() => ''),
        isAgendaStaff ? agendaService.buildStaffAgendaContext(tenant).catch(() => '') : Promise.resolve('')
      ]);

      const basePromptText =
        consolidatedText ||
        (activeDocs.length > 0
          ? 'Analise este documento/comprovante PDF enviado pelo cliente, identifique tipo, valor e vencimento, confirme o recebimento e emita [DOC_EXTRACT].'
          : activeAudios.length > 0
          ? 'Ouça o áudio enviado pelo cliente e responda naturalmente à sua solicitação.'
          : activeImages.length > 0
          ? 'Identifique o produto, problema ou comprovante mostrado nesta foto e verifique como podemos ajudar.'
          : sharedContactLabel || '');

      const fallbackPromptText =
        isAgendaStaff && activeSharedContacts.length > 0 && consolidatedText
          ? `${basePromptText}\n[Contato compartilhado pelo colaborador para Celular: ${activeSharedContacts[0].name || 'Contato'} (+${activeSharedContacts[0].phone})]`
          : basePromptText;

      // 4.9 Garante "digitando..." contínuo e sem corrida enquanto a IA gera a resposta (padrão global NEO)
      if (instanceName && !isStale()) {
        if (!typingSession) {
          typingSession = evolutionClient.createTypingSession(instanceName, presenceTarget || customerPhone, {
            overrideCfg,
            altJid: lastMessageKey?.remoteJid || null,
            quotedMessageKey: lastMessageKey || null,
            pulseMs: 2400
          });
          activeDispatch.typingSession = typingSession;
        }
        typingSession.start(0);
      }

      // 5. Gera resposta com o Gemini (Multimodal: texto + fotos + áudios + PDFs + Ferramentas em tempo real)
      const aiResult = await aiService.generateResponse({
        tenant,
        customerText: fallbackPromptText,
        customerPhone,
        customerName: session.customerName || pushName || '',
        chatHistory: history,
        stockContext,
        imageParts: activeImages,
        audioParts: activeAudios,
        documentParts: activeDocs,
        activePromotions,
        availabilityContext,
        customerProfileContext,
        customerAppointmentsContext,
        customerBillingContext,
        customerQuotesContext,
        staffAgendaContext,
        isAgendaStaff,
        resumedFromPreviousDayHandoff: hadExpiredHandoff,
        instanceName,
        overrideCfg,
        activeProspectLead,
        prospectingContext
      });

      // 6.0 Barge-In: se o cliente enviou nova mensagem enquanto a IA pensava, descarta esta resposta sem enviar nada
      if (isStale()) {
        if (typingSession) typingSession.stop();
        logger.info(
          { tenantId: tenant.id, customerPhone, queueKey },
          'Cliente enviou nova mensagem durante geração da IA — resposta descartada e agrupada no novo turno.'
        );
        return { text: '', isNoResponse: true, interruptedBeforeSend: true };
      }

      // 6. Verifica silêncio inteligente
      if (aiResult.isNoResponse) {
        logger.info({ tenantId: tenant.id, customerPhone }, 'Tag [NO_RESPONSE] detectada. Silêncio inteligente aplicado.');
        return aiResult;
      }

      // 6.1 Guarda anti-corrida: se um atendente humano assumiu/respondeu enquanto a IA gerava a resposta,
      // aborta imediatamente sem enviar mensagem sobreposta ao humano.
      if (!isAgendaStaff) {
        const freshSession = await chatSessionService.getOrCreateSession(tenant.id, customerPhone).catch(() => null);
        if (freshSession && (await chatSessionService.isSessionPaused(freshSession))) {
          logger.info(
            { tenantId: tenant.id, customerPhone },
            'Intervenção humana detectada durante geração da IA — resposta automática abortada com segurança.'
          );
          return { ...aiResult, text: '', isNoResponse: true, abortedByHumanTakeover: true };
        }
      }

      // 6.4 Edição de agendamento existente por Operador Autorizado (texto ou áudio -> confirmação em 2 etapas)
      if (isAgendaStaff && aiResult.editAppointment) {
        const editPayload = { ...aiResult.editAppointment };
        if (!editPayload.customerPhone && activeSharedContacts.length > 0) {
          editPayload.customerPhone = activeSharedContacts[0].phone;
        }
        const editRes = await agendaService.createOrUpdateOperatorEditDraft({
          tenant,
          operatorPhone: customerPhone,
          editPayload,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession
        });
        if (editRes?.handled) {
          return {
            ...aiResult,
            text: editRes.text,
            isHandoff: false,
            isNoResponse: false,
            agendaCommand: editRes
          };
        }
      }

      // 6.5 Rascunho padronizado de Agenda para Operador Autorizado (antes de disparar qualquer bolha bruta)
      if (isAgendaStaff && (aiResult.draftAppointment || aiResult.bookAppointment)) {
        const draftBooking = { ...(aiResult.draftAppointment || aiResult.bookAppointment) };
        if (!draftBooking.customerPhone && activeSharedContacts.length > 0) {
          draftBooking.customerPhone = activeSharedContacts[0].phone;
        }
        const draftRes = await agendaService.createOrUpdateOperatorDraft({
          tenant,
          operatorPhone: customerPhone,
          booking: draftBooking,
          existingDraft: null,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession
        });
        return {
          ...aiResult,
          text: draftRes.text,
          isHandoff: false,
          isNoResponse: false,
          agendaCommand: draftRes
        };
      }

      // 6.5 Interceptação pré-envio de tags ocultas e alucinações de pré-agendamento (ANTES de enviar no WhatsApp)
      const auditService = require('../audit/auditService');
      const sideEffectsMeta = aiResult.toolSideEffects || {};
      if (sideEffectsMeta.forceHandoff) {
        aiResult.isHandoff = true;
      }

      if (!isAgendaStaff) {
        // Bloqueio/Aprovação para tags de agendamento emitidas diretamente no texto
        const tagChecks = [
          { field: 'bookAppointment', toolKey: 'manage_appointments', subAction: 'book', title: 'Agendar serviço' },
          { field: 'cancelAppointment', toolKey: 'manage_appointments', subAction: 'cancel', title: 'Cancelar agendamento' },
          { field: 'rescheduleAppointment', toolKey: 'manage_appointments', subAction: 'reschedule', title: 'Remarcar agendamento' },
          { field: 'confirmAppointment', toolKey: 'send_appointment_confirmation', subAction: 'confirm', title: 'Enviar confirmação de agendamento' },
          { field: 'sendBillingFiles', toolKey: 'send_billing', subAction: 'send', title: 'Enviar cobrança' }
        ];
        for (const chk of tagChecks) {
          if (!aiResult[chk.field]) continue;
          const mode = effectiveTools[chk.toolKey] || 'OFF';
          if (mode === 'OFF') {
            await auditService.recordAuditLog({
              tenantId: tenant.id,
              actorType: 'AI_AGENT',
              action: 'AI_TOOL_BLOCKED',
              entityType: 'AiTool',
              entityId: chk.field,
              metadata: { toolKey: chk.toolKey, customerPhone, tagPayload: aiResult[chk.field], reason: 'tag_blocked_pre_send' }
            });
            aiResult[chk.field] = null;
          } else if (mode === 'APPROVAL') {
            const payload =
              typeof aiResult[chk.field] === 'object'
                ? { subAction: chk.subAction, ...aiResult[chk.field] }
                : { subAction: chk.subAction, raw: aiResult[chk.field] };
            await toolGovernanceService.createPendingAiAction(tenant, {
              customerPhone,
              customerName: session.customerName || pushName || customerPhone,
              toolKey: chk.toolKey,
              actionTitle: chk.title,
              payload
            });
            aiResult[chk.field] = null;
            if (!Array.isArray(sideEffectsMeta.pendingApprovals)) sideEffectsMeta.pendingApprovals = [];
            sideEffectsMeta.pendingApprovals.push({ toolKey: chk.toolKey, title: chk.title });
          }
        }

        // Guarda anti-alucinação em Modo Triagem Estrita (quando agendamento e disponibilidade estão OFF)
        const schedulingFullyOff =
          effectiveTools.manage_appointments === 'OFF' && effectiveTools.query_availability === 'OFF';
        const hallucinatedPreBooking =
          schedulingFullyOff &&
          /\b(pr[eé]-?agendad[oa]|visita\s+(?:t[eé]cnica\s+)?(?:agendada|marcada|confirmada)|agendad[oa]\s+para|marquei\s+para|deixei\s+marcad[oa]|hor[aá]rio\s+(?:reservado|confirmado))\b/i.test(
            aiResult.text || ''
          );
        if (hallucinatedPreBooking) {
          await auditService.recordAuditLog({
            tenantId: tenant.id,
            actorType: 'AI_AGENT',
            action: 'AI_TOOL_BLOCKED',
            entityType: 'AiTool',
            entityId: 'pre_send_scheduling_rewrite',
            metadata: { customerPhone, blockedSnippet: String(aiResult.text || '').slice(0, 260) }
          });
          const capturedParts = [];
          if (aiResult.triageData?.serviceRequested) capturedParts.push(`serviço (${aiResult.triageData.serviceRequested})`);
          if (aiResult.triageData?.address) capturedParts.push(`endereço (${aiResult.triageData.address})`);
          if (aiResult.triageData?.cpfCnpj) capturedParts.push(`CPF/CNPJ (${aiResult.triageData.cpfCnpj})`);
          const summaryStr = capturedParts.length > 0 ? ` com ${capturedParts.join(', ')}` : '';
          aiResult.text = `Anotei certinho os seus dados${summaryStr}. Já encaminhei aqui para a nossa equipe continuar o atendimento com você!`;
        }

        // Guarda para ações "Com aprovação": impede dizer que já está confirmado antes da aprovação humana
        if (
          Array.isArray(sideEffectsMeta.pendingApprovals) &&
          sideEffectsMeta.pendingApprovals.length > 0 &&
          /\b(j[aá]\s+est[aá]\s+(?:confirmad|agendad|emitid|enviad)|confirmad[oa]\s+com\s+sucesso|agendamento\s+confirmado)\b/i.test(
            aiResult.text || ''
          )
        ) {
          aiResult.text =
            'Registrei seu pedido e encaminhei para aprovação da nossa equipe. Assim que eles confirmarem por aqui, te avisamos!';
        }
      }

      // 6.6 Persiste dados estruturados de triagem (tag [TRIAGE_DATA] + regex determinístico de e-mail/CPF/CNPJ)
      let triageExtractToSave = null;
      const incomingText = String(consolidatedText || '').trim();
      const emailFound = incomingText.match(/\b([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/)?.[1]?.toLowerCase() || '';
      const docFound =
        incomingText.match(/\b(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{3}\.\d{3}\.\d{3}-\d{2})\b/)?.[1] ||
        incomingText.match(/\b(\d{14})\b/)?.[1] ||
        '';
      if (aiResult.triageData || emailFound || docFound) {
        triageExtractToSave = {
          ...(aiResult.triageData || {}),
          ...(emailFound && !aiResult.triageData?.email ? { email: emailFound } : {}),
          ...(docFound && !aiResult.triageData?.cpfCnpj ? { cpfCnpj: docFound } : {}),
          updatedAt: new Date().toISOString()
        };
        try {
          const freshSess = await chatSessionService.getOrCreateSession(tenant.id, customerPhone);
          let curStateData = {};
          try { curStateData = freshSess?.stateData ? JSON.parse(freshSess.stateData) : {}; } catch {}
          const mergedTriage = { ...(curStateData.triageData || {}), ...triageExtractToSave };
          await prisma.chatSession.update({
            where: { id: freshSess.id },
            data: { stateData: JSON.stringify({ ...curStateData, triageData: mergedTriage }) }
          });
        } catch {}
      }

      // 7. Envia resposta via Evolution API em balões humanizados com "digitando..." padrão em TODOS os balões
      // e interrupção imediata (barge-in) caso o cliente envie nova mensagem no meio dos balões.
      let aiSentResults = [];
      let wasInterruptedMidDispatch = false;
      const bubbles = aiResult.text ? splitIntoHumanBubbles(aiResult.text) : [];
      if (bubbles.length > 0 && instanceName) {
        const canonicalTarget = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
          ? lastMessageKey.remoteJid
          : presenceTarget;
        if (typingSession) {
          const firstBubbleMinMs = Math.min(
            3200,
            Math.max(1800, antiBanService.computeTypingDelayMs(bubbles[0] || '', tenant))
          );
          await typingSession.finishBeforeFirstBubble(firstBubbleMinMs);
        }

        if (isStale()) {
          logger.info(
            { tenantId: tenant.id, customerPhone, queueKey },
            'Interrupção detectada imediatamente antes do 1º balão — nada enviado.'
          );
          return { text: '', isNoResponse: true, interruptedBeforeSend: true };
        }

        activeDispatch.phase = 'sending';
        aiSentResults = await evolutionClient.sendTextBubblesWithTyping(instanceName, canonicalTarget, bubbles, {
          quotedMessageKey: features.quotedRepliesEnabled ? lastMessageKey : null,
          overrideCfg,
          altJid: lastMessageKey?.remoteJid || null,
          typingEnabled: true,
          firstBubbleTypingHandled: Boolean(typingSession),
          perBubbleTypingMs: 2100,
          interBubblePauseMs: 550,
          computeBubbleDelay: (b) => Math.min(3500, Math.max(1800, antiBanService.computeTypingDelayMs(b, tenant))),
          beforeEachBubble: () => antiBanService.enforceRateLimit(tenant),
          signal: abortController.signal,
          isInterrupted: isStale
        });
        wasInterruptedMidDispatch = Boolean(aiSentResults?.interrupted);
      }
      const aiSentWaIds = evolutionClient.extractWaMessageIds(aiSentResults);

      // Se o cliente mandou nova mensagem entre o balão 1 e o balão 2/3:
      // registra exatamente o que já foi entregue (para manter contexto fiel) e libera o novo turno.
      if (wasInterruptedMidDispatch) {
        const deliveredBubbles = Array.isArray(aiSentResults?.sentBubbles) ? aiSentResults.sentBubbles : [];
        const deliveredText = deliveredBubbles.join('\n\n').trim();
        logger.info(
          { tenantId: tenant.id, customerPhone, sentCount: deliveredBubbles.length, totalCount: bubbles.length },
          'Disparo de balões interrompido no meio por nova mensagem do cliente.'
        );
        if (deliveredText) {
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'model',
            content: deliveredText,
            metadata: {
              partialInterrupted: true,
              sentBubbles: deliveredBubbles.length,
              totalBubbles: bubbles.length,
              ...(aiSentWaIds.length > 0 ? { waMessageIds: aiSentWaIds } : {}),
              ...(aiSentResults?.[0]?.key ? { waMessageKey: aiSentResults[0].key } : {})
            },
            silent: Boolean(session.hideFromInbox)
          });
        }
        return { ...aiResult, text: deliveredText, interruptedMidDispatch: true };
      }

      // 7.1 Envia fotos/vídeos reais do catálogo (serviços SÓ quando o cliente pedir foto explicitamente)
      const resolvedMedia = features.catalogMediaSendEnabled
        ? await this.resolveCatalogMedia(tenant.id, aiResult.photoCodes, { customerText: consolidatedText })
        : [];
      if (resolvedMedia.length > 0 && instanceName && !isStale()) {
        for (const m of resolvedMedia) {
          if (isStale()) break;
          await antiBanService.enforceRateLimit(tenant);
          await evolutionClient.sendMediaMessage(
            instanceName,
            customerPhone,
            m.url,
            m.caption,
            m.mediaType,
            overrideCfg,
            { signal: abortController.signal }
          );
          await antiBanService.sleep(antiBanService.computeBubbleJitterMs(tenant));
        }
      }

      // 7.5 Executa ações nativas do bot (PDF extract, reação, pin, vCard, poll, review, sentimento, autoagendamento)
      const sideEffects = await this.executeAiSideEffects({
        tenant,
        customerPhone,
        customerName: session.customerName || pushName || customerPhone,
        aiResult,
        instanceName,
        lastMessageKey,
        messageSnippet: mediaSummaryLabel,
        allowStaffOverride: isAgendaStaff,
        savedMediaUrl
      });

      // Para operador autorizado que acabou de salvar na agenda, nunca pausa em handoff
      if (isAgendaStaff && sideEffects.appointmentBooked?.created) {
        aiResult.isHandoff = false;
      }

      // Guarda anti-handoff prematuro: se a IA pediu CPF/CNPJ ao cliente (sem irritação), NÃO pausa a sessão
      if (
        aiResult.isHandoff &&
        aiResult.sentiment !== 'FRUSTRATED' &&
        /\b(cpf|cnpj)\b/i.test(aiResult.text || '') &&
        /\?/.test(aiResult.text || '')
      ) {
        aiResult.isHandoff = false;
        logger.info(
          { tenantId: tenant.id, customerPhone },
          'Handoff ignorado temporariamente porque a IA está aguardando o cliente informar CPF/CNPJ.'
        );
      }

      // 8. Se houver Handoff (ou Alerta Vermelho de Sentimento), pausa a IA pelo restante do dia atual
      // (retornando automaticamente no dia seguinte se o cliente enviar nova mensagem)
      if (aiResult.isHandoff) {
        const timezone = tenant.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
        const paused = await chatSessionService.pauseSessionUntilEndOfDay(tenant.id, customerPhone, {
          reason: aiResult.sentiment === 'FRUSTRATED' ? 'sentiment_frustrated' : 'ai_handoff',
          timezone
        });
        logger.info(
          { tenantId: tenant.id, customerPhone, pausedUntil: paused?.pausedUntil, sentiment: aiResult.sentiment },
          'Handoff acionado. Sessão pausada até o fim do dia para atendente humano (volta amanhã).'
        );
      }

      // 9. Registra a resposta da IA no banco
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'model',
        content: aiResult.text,
        metadata: {
          isHandoff: aiResult.isHandoff,
          photoCodes: aiResult.photoCodes,
          resolvedMediaCount: resolvedMedia.length,
          sentiment: aiResult.sentiment,
          reactionEmoji: sideEffects.reactionSent,
          documentId: sideEffects.documentSaved?.id || null,
          docExtract: aiResult.docExtract || null,
          triageExtract: triageExtractToSave || null,
          poll: aiResult.poll || null,
          locationSent: sideEffects.locationSent,
          reviewSent: sideEffects.reviewSent,
          ...(aiSentWaIds.length > 0 ? { waMessageIds: aiSentWaIds } : {}),
          ...(aiSentResults?.[0]?.key ? { waMessageKey: aiSentResults[0].key } : {})
        },
        silent: Boolean(session.hideFromInbox && !aiResult?.toolCallsExecuted?.some((t) => t.name === 'classificar_lead_prospeccao' && t.result?.promotedToInbox))
      });

      return { ...aiResult, resolvedMedia, sideEffects };
    } catch (err) {
      logger.error({ err: err.message, stack: err.stack, tenantId: tenant.id, customerPhone }, 'Erro no pipeline de processamento de mensagens');
      throw err;
    } finally {
      if (typingSession) {
        typingSession.stop();
      }
      if (this.activeDispatches.get(queueKey)?.epoch === myEpoch) {
        this.activeDispatches.delete(queueKey);
      }
      if (Array.isArray(waIds) && waIds.length > 0) {
        for (const id of waIds) {
          this.inFlightInboundWaIds.delete(String(id));
        }
      }
      if (lastMessageKey?.id) {
        this.inFlightInboundWaIds.delete(String(lastMessageKey.id));
      }
      this.processingLocks.delete(queueKey);
    }
  }

  /**
   * Resolve códigos {{COD:...}} emitidos pela IA em URLs reais de foto/vídeo do catálogo ou serviços.
   * Regra anti-spam: imagens de SERVIÇOS (ServiceItem) só são enviadas quando o cliente pediu foto/vídeo explicitamente.
   */
  async resolveCatalogMedia(tenantId, photoCodes = [], { customerText = '' } = {}) {
    if (!tenantId || !Array.isArray(photoCodes) || photoCodes.length === 0) return [];
    const uniqueCodes = [...new Set(photoCodes.map((c) => String(c || '').trim()).filter(Boolean))].slice(0, 4);
    if (uniqueCodes.length === 0) return [];

    const customerAskedForMedia =
      /\b(foto|fotos|imagem|imagens|v[ií]deo|v[ií]deos|mostrar|mostra|ver\s+(?:a\s+|as\s+|o\s+|os\s+)?(?:foto|imagem|modelo|servi[cç]o|produto|como)|manda\s+(?:uma\s+|a\s+)?foto|envia\s+(?:uma\s+|a\s+)?foto|cat[aá]logo)\b/i.test(
        String(customerText || '')
      );

    const [products, services] = await Promise.all([
      prisma.catalogItem.findMany({
        where: { tenantId, code: { in: uniqueCodes } }
      }),
      prisma.serviceItem.findMany({
        where: { tenantId, active: true }
      })
    ]);

    const media = [];
    for (const code of uniqueCodes) {
      const prod = products.find((p) => p.code === code);
      if (prod) {
        if (prod.imageUrl) {
          media.push({ code, mediaType: 'image', url: prod.imageUrl, caption: prod.name });
        }
        if (prod.videoUrl) {
          media.push({ code, mediaType: 'video', url: prod.videoUrl, caption: prod.name });
        }
        continue;
      }
      const srv = services.find((s) => s.sku === code || s.id.slice(0, 8) === code);
      if (srv && customerAskedForMedia) {
        if (srv.imageUrl) {
          media.push({ code, mediaType: 'image', url: srv.imageUrl, caption: srv.name });
        }
        if (srv.videoUrl) {
          media.push({ code, mediaType: 'video', url: srv.videoUrl, caption: srv.name });
        }
      }
    }
    return customerAskedForMedia ? media : media.slice(0, 2);
  }

  normalizeMediaPart(m, fallbackMime = 'image/jpeg') {
    if (!m) return null;
    if (m.inlineData?.data) return m;
    if (typeof m === 'string' && m.startsWith('data:')) {
      const match = m.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        return { inlineData: { mimeType: match[1], data: match[2] } };
      }
    }
    if (m.base64) {
      const clean = String(m.base64).includes(',')
        ? String(m.base64).split(',')[1]
        : String(m.base64);
      return {
        fileName: m.fileName || undefined,
        inlineData: {
          mimeType: m.mimeType || fallbackMime,
          data: clean
        }
      };
    }
    return null;
  }

  /**
   * Processa uma mensagem imediatamente para fins de teste ou API síncrona (Simulador do Dashboard / Admin Efêmero).
   */
  async processQueueItemDirect({
    tenant,
    customerPhone = '5551999999999',
    customerName = '',
    text,
    media,
    audio,
    document,
    ephemeral = false,
    historyOverride = null
  }) {
    const isEphemeral = Boolean(ephemeral);
    const aiBehaviorService = require('../ai/aiBehaviorService');
    const toolGovernanceService = require('../ai/toolGovernanceService');
    const auditService = require('../audit/auditService');
    const appliedBehavior = aiBehaviorService.getTenantAiBehavior(tenant);

    const features = this.getBotFeatures(tenant);

    const rawImages = media ? (Array.isArray(media) ? media : [media]) : [];
    const mediaItems = features.visionPhotosEnabled
      ? rawImages.map((m) => this.normalizeMediaPart(m, 'image/jpeg')).filter(Boolean)
      : [];

    const rawAudios = audio ? (Array.isArray(audio) ? audio : [audio]) : [];
    const audioItems = features.audioUnderstandingEnabled
      ? rawAudios.map((a) => this.normalizeMediaPart(a, 'audio/ogg')).filter(Boolean)
      : [];

    const rawDocs = document ? (Array.isArray(document) ? document : [document]) : [];
    const documentItems = features.pdfReadingEnabled
      ? rawDocs.map((d) => this.normalizeMediaPart(d, 'application/pdf')).filter(Boolean)
      : [];

    const userLabel =
      text ||
      (documentItems.length > 0
        ? `[Documento PDF enviado: ${documentItems[0]?.fileName || 'documento.pdf'}]`
        : audioItems.length > 0
        ? '[Áudio de voz enviado pelo cliente]'
        : mediaItems.length > 0
        ? '[Foto enviada pelo cliente]'
        : '');

    const mediaType =
      documentItems.length > 0
        ? 'document'
        : audioItems.length > 0
        ? 'audio'
        : mediaItems.length > 0
        ? 'image'
        : null;

    // Persiste áudio, imagem ou PDF recebido pelo cliente apenas em modo não-efêmero
    let savedMediaUrl = null;
    if (!isEphemeral) {
      if (audioItems.length > 0) {
        savedMediaUrl = await chatSessionService.persistChatAudio(tenant, audioItems[0]).catch(() => null);
      } else if (documentItems.length > 0 && documentItems[0]?.inlineData?.data) {
        const persistedDoc = await chatSessionService
          .persistChatMedia(tenant, documentItems[0].inlineData.data, documentItems[0].inlineData.mimeType || 'application/pdf')
          .catch(() => null);
        savedMediaUrl = persistedDoc?.url || null;
      } else if (mediaItems.length > 0 && mediaItems[0]?.inlineData?.data) {
        const persistedImg = await chatSessionService
          .persistChatMedia(tenant, mediaItems[0].inlineData.data, mediaItems[0].inlineData.mimeType || 'image/jpeg')
          .catch(() => null);
        savedMediaUrl = persistedImg?.url || null;
      }
    }
    const savedAudioUrl = savedMediaUrl;

    if (!isEphemeral) {
      await crmExtensions.touchContact(tenant.id, customerPhone).catch(() => {});
    }

    // 0.25 Comando `!agenda` / `Agenda:` e revisão/confirmação por texto ou áudio — ignorado em simulação efêmera
    let isAgendaStaff = false;
    if (!isEphemeral) {
      const staffOperator = await agendaService.isAuthorizedAgendaOperator(tenant.id, customerPhone);
      isAgendaStaff = Boolean(staffOperator && agendaService.getAgendaFeatures(tenant).whatsappCommand);

      if (isAgendaStaff && (text || audioItems.length > 0)) {
        const pendingRes = await agendaService.handleOperatorPendingDraftTurn({
          tenant,
          operatorPhone: customerPhone,
          text: text || '',
          audioParts: audioItems,
          instanceName: null,
          userInputLabel: userLabel,
          userMediaUrl: savedAudioUrl,
          logUserMessage: true
        });
        if (pendingRes?.handled) {
          return {
            text: pendingRes.text,
            replyText: pendingRes.text,
            isNoResponse: false,
            isHandoff: false,
            agendaCommand: pendingRes,
            photoCodes: [],
            resolvedMedia: [],
            sentiment: 'NEUTRAL',
            imageAnalyzed: false,
            audioAnalyzed: audioItems.length > 0,
            documentAnalyzed: false,
            matchedStockCount: 0,
            sampleMatchedStock: []
          };
        }
      }

      if (text) {
        const agendaCmdResult = await agendaService.tryHandleWhatsAppAgendaCommand({
          tenant,
          customerPhone,
          text,
          instanceName: null
        });
        if (agendaCmdResult?.handled) {
          return {
            text: agendaCmdResult.text,
            replyText: agendaCmdResult.text,
            isNoResponse: false,
            isHandoff: false,
            agendaCommand: agendaCmdResult,
            photoCodes: [],
            resolvedMedia: [],
            sentiment: 'NEUTRAL',
            imageAnalyzed: false,
            audioAnalyzed: false,
            documentAnalyzed: false,
            matchedStockCount: 0,
            sampleMatchedStock: []
          };
        }
      }
    }

    // Módulo WhatsApp desativado pelo Super Admin (ignorado em simulação efêmera do Admin)
    if (!isEphemeral && !features.whatsappEnabled) {
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'user',
        content: userLabel,
        mediaType
      });
      return {
        text: '',
        replyText: '[Atendimento automático no WhatsApp desativado pelo Administrador para este estabelecimento.]',
        isNoResponse: true,
        isHandoff: false,
        disabledByAdmin: true,
        photoCodes: [],
        resolvedMedia: [],
        imageAnalyzed: false,
        audioAnalyzed: false,
        documentAnalyzed: false,
        matchedStockCount: 0,
        sampleMatchedStock: []
      };
    }

    // Chave Mestre Liga/Desliga da IA (Kill Switch — ignorado em simulação efêmera do Admin)
    if (!isEphemeral && !features.aiMasterEnabled) {
      if ((text || audioItems.length > 0) && agendaService.getAgendaFeatures(tenant).autoConfirmation) {
        const confResult = await agendaService.tryHandleConfirmationReply({
          tenant,
          customerPhone,
          text: text || '',
          audioParts: audioItems,
          instanceName: null
        });
        if (confResult?.handled) {
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'user',
            content: userLabel,
            mediaType,
            mediaUrl: savedAudioUrl
          });
          return {
            text: confResult.text,
            replyText: confResult.text,
            isNoResponse: false,
            isHandoff: false,
            agendaConfirmation: confResult,
            photoCodes: [],
            resolvedMedia: [],
            sentiment: 'NEUTRAL',
            imageAnalyzed: false,
            audioAnalyzed: audioItems.length > 0,
            documentAnalyzed: false,
            matchedStockCount: 0,
            sampleMatchedStock: []
          };
        }
      }

      if (!isAgendaStaff) {
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: userLabel,
          mediaType
        });
        return {
          text: '',
          replyText: '[IA Pausada pela Chave Mestre em Configurações → Ajustes da IA. Nenhuma resposta automática foi enviada.]',
          isNoResponse: true,
          isHandoff: false,
          pausedByKillSwitch: true,
          photoCodes: [],
          resolvedMedia: [],
          imageAnalyzed: false,
          audioAnalyzed: false,
          documentAnalyzed: false,
          matchedStockCount: 0,
          sampleMatchedStock: []
        };
      }
    }

    // Modo de Teste em Contato Específico (ignorado em simulação efêmera do Admin)
    if (!isEphemeral && features.testModeEnabled) {
      const isAllowedTestContact =
        Boolean(features.testModePhone) && this.phonesMatch(customerPhone, features.testModePhone);
      if (!isAllowedTestContact) {
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: userLabel,
          mediaType,
          mediaUrl: savedAudioUrl
        });
        return {
          text: '',
          replyText: `[Modo de Teste ativo: a IA está respondendo exclusivamente ao contato ${features.testModeContactName || features.testModePhone || 'selecionado'}.]`,
          isNoResponse: true,
          isHandoff: false,
          ignoredByTestMode: true,
          photoCodes: [],
          resolvedMedia: [],
          imageAnalyzed: false,
          audioAnalyzed: false,
          documentAnalyzed: false,
          matchedStockCount: 0,
          sampleMatchedStock: []
        };
      }
    }

    // Resposta Sim/Não de confirmação da Agenda (ignorada em simulação efêmera)
    if (!isEphemeral && (text || audioItems.length > 0) && agendaService.getAgendaFeatures(tenant).autoConfirmation) {
      const confEarly = await agendaService.tryHandleConfirmationReply({
        tenant,
        customerPhone,
        text: text || '',
        audioParts: audioItems,
        instanceName: null
      });
      if (confEarly?.handled) {
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'user',
          content: userLabel,
          mediaType,
          mediaUrl: savedAudioUrl
        });
        return {
          text: confEarly.text,
          replyText: confEarly.text,
          isNoResponse: false,
          isHandoff: false,
          agendaConfirmation: confEarly,
          photoCodes: [],
          resolvedMedia: [],
          sentiment: 'NEUTRAL',
          imageAnalyzed: false,
          audioAnalyzed: audioItems.length > 0,
          documentAnalyzed: false,
          matchedStockCount: 0,
          sampleMatchedStock: []
        };
      }
    }

    // Verifica filtro de bloqueio de IA por contato (read-only em efêmero; sem early-exit)
    const isBlocked = await crmExtensions.isPhoneAiBlocked(tenant.id, customerPhone).catch(() => false);
    if (!isEphemeral && isBlocked && !isAgendaStaff) {
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'user',
        content: userLabel,
        mediaType,
        mediaUrl: savedAudioUrl
      });
      return {
        text: '',
        replyText: '[IA bloqueada para este contato no filtro de WhatsApp → Contatos. Nenhuma resposta automática foi enviada.]',
        isNoResponse: true,
        isHandoff: false,
        blockedByContactFilter: true,
        photoCodes: [],
        resolvedMedia: [],
        imageAnalyzed: false,
        audioAnalyzed: false,
        documentAnalyzed: false,
        matchedStockCount: 0,
        sampleMatchedStock: []
      };
    }

    // Verifica sessão (em modo efêmero: SOMENTE leitura, sem criar/atualizar ChatSession nem emitir SSE)
    let session = null;
    if (isEphemeral) {
      const variants = chatSessionService.getBrazilianPhoneVariants(customerPhone);
      session = await prisma.chatSession
        .findFirst({
          where: {
            tenantId: tenant.id,
            customerPhone: variants.length > 1 ? { in: variants } : customerPhone
          },
          orderBy: { lastInteraction: 'desc' }
        })
        .catch(() => null);
      if (!session) {
        session = { state: 'IDLE', customerName: customerName || '' };
      }
    } else {
      session = await chatSessionService.getOrCreateSession(tenant.id, customerPhone);
    }

    const hadExpiredHandoff = Boolean(
      (session.state === 'HUMAN_HANDOFF' || session.pausedUntil) &&
        (!session.pausedUntil || new Date(session.pausedUntil) <= new Date())
    );
    const isPaused = await chatSessionService.isSessionPaused(session, { ephemeral: isEphemeral });

    if (!isEphemeral && isPaused) {
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'user',
        content: userLabel,
        mediaType,
        mediaUrl: savedAudioUrl
      });
      return {
        text: '',
        replyText: '[Sessão em pausa para atendimento humano (Handoff ativo). Clique em "Retomar IA" na conversa para reativar o bot.]',
        isNoResponse: true,
        isHandoff: true,
        pausedByHuman: true,
        photoCodes: [],
        resolvedMedia: [],
        imageAnalyzed: false,
        audioAnalyzed: false,
        documentAnalyzed: false,
        matchedStockCount: 0,
        sampleMatchedStock: []
      };
    }

    const gateStatus = isEphemeral
      ? {
          whatsappEnabled: features.whatsappEnabled,
          aiMasterEnabled: features.aiMasterEnabled,
          testModeEnabled: features.testModeEnabled,
          contactAiBlocked: Boolean(isBlocked),
          sessionPaused: Boolean(isPaused)
        }
      : null;

    let history = [];
    if (isEphemeral) {
      if (Array.isArray(historyOverride)) {
        history = historyOverride
          .slice(-20)
          .map((m) => ({
            role: m?.role === 'user' ? 'user' : 'model',
            content: String(m?.content || '').slice(0, 2000),
            ...(m?.createdAt ? { createdAt: m.createdAt } : {})
          }))
          .filter((m) => m.content.trim().length > 0);
      }
    } else {
      history = await chatSessionService.getRecentHistory(tenant.id, customerPhone, 10);
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone,
        role: 'user',
        content: userLabel,
        mediaType,
        mediaUrl: savedAudioUrl
      });
    }

    // Intercepta consulta do cliente sobre cobranças/boletos em aberto (apenas não-efêmero)
    if (!isEphemeral && text && mediaItems.length === 0 && documentItems.length === 0) {
      const billingInquiry = await billingService.tryHandleCustomerBillingInquiry({
        tenant,
        customerPhone,
        text,
        session,
        instanceName: null
      });
      if (billingInquiry?.handled) {
        return {
          text: billingInquiry.text,
          replyText: billingInquiry.text,
          isNoResponse: false,
          isHandoff: false,
          billingInquiry,
          photoCodes: [],
          resolvedMedia: [],
          sentiment: 'NEUTRAL',
          imageAnalyzed: false,
          audioAnalyzed: false,
          documentAnalyzed: false,
          matchedStockCount: 0,
          sampleMatchedStock: []
        };
      }
    }

    // Verifica gatilhos automáticos de respostas rápidas (dryRun em efêmero)
    if (features.quickRepliesEnabled && text && mediaItems.length === 0 && audioItems.length === 0 && documentItems.length === 0) {
      const autoReply = await crmExtensions.matchAutoQuickReply(
        tenant,
        text,
        customerName || session?.customerName || '',
        { dryRun: isEphemeral }
      );
      if (autoReply) {
        if (!isEphemeral) {
          await chatSessionService.appendMessage({
            tenantId: tenant.id,
            customerPhone,
            role: 'model',
            content: autoReply.renderedText,
            metadata: { quickReplyShortcut: autoReply.quickReply.shortcut, isHandoff: autoReply.triggerHandoff }
          });
          if (autoReply.triggerHandoff) {
            const timezone = tenant.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
            await chatSessionService.pauseSessionUntilEndOfDay(tenant.id, customerPhone, {
              reason: 'quick_reply_handoff',
              timezone
            });
          }
        }
        const simulatedTagsQr = {
          isHandoff: Boolean(autoReply.triggerHandoff),
          isNoResponse: false,
          sentiment: 'NEUTRAL',
          missedDemands: [],
          photoCodes: [],
          triageData: null,
          docExtract: null,
          bookAppointment: null,
          sendLocation: false,
          sendVcard: false,
          poll: null,
          sendReview: false,
          sendBillingFiles: false,
          sendQuotePdf: null,
          simulatedActions: isEphemeral
            ? [
                {
                  tool: 'auto_quick_reply',
                  shortcut: autoReply.quickReply.shortcut,
                  triggerHandoff: Boolean(autoReply.triggerHandoff),
                  simulated: true
                }
              ]
            : [],
          ...(gateStatus ? { gateStatus } : {})
        };
        const qrPayload = {
          text: autoReply.renderedText,
          replyText: autoReply.renderedText,
          isHandoff: autoReply.triggerHandoff,
          isNoResponse: false,
          quickReplyTriggered: autoReply.quickReply.shortcut,
          photoCodes: [],
          resolvedMedia: [],
          sentiment: 'NEUTRAL',
          imageAnalyzed: false,
          audioAnalyzed: false,
          documentAnalyzed: false,
          matchedStockCount: 0,
          sampleMatchedStock: []
        };
        return {
          ...qrPayload,
          toolsEvaluated: { declared: [], executed: [] },
          blockedTools: [],
          simulatedTags: simulatedTagsQr,
          appliedBehavior,
          response: { ...qrPayload }
        };
      }
    }

    let stockContext = [];
    if (text) {
      stockContext = await stockService.searchProduct(tenant, text);
      if (!isEphemeral) {
        await this.trackMatchedDemands(tenant.id, stockContext);
      }
    } else if (mediaItems.length > 0 || audioItems.length > 0) {
      stockContext = await stockService.searchProduct(tenant, 'a');
    }

    const effectiveCustomerName = customerName || session?.customerName || '';
    const [
      activePromotions,
      availabilityContext,
      customerProfileContext,
      customerAppointmentsContext,
      customerBillingContext,
      customerQuotesContext,
      staffAgendaContext
    ] = await Promise.all([
      crmExtensions.getActivePromotions(tenant.id, { tenant }).catch(() => []),
      agendaService.buildAvailabilityPromptContext(tenant).catch(() => ''),
      crmExtensions.buildCustomerProfileContext(tenant.id, customerPhone, { tenant }).catch(() => ''),
      agendaService.buildCustomerAppointmentsContext(tenant, customerPhone).catch(() => ''),
      billingService.buildCustomerBillingContext(tenant, customerPhone, effectiveCustomerName).catch(() => ''),
      salesService.buildCustomerQuotesContext(tenant, customerPhone).catch(() => ''),
      isAgendaStaff ? agendaService.buildStaffAgendaContext(tenant).catch(() => '') : Promise.resolve('')
    ]);

    const promptText =
      text ||
      (documentItems.length > 0
        ? 'Analise este documento/comprovante PDF enviado pelo cliente, identifique tipo, valor e vencimento, confirme o recebimento e emita [DOC_EXTRACT].'
        : audioItems.length > 0
        ? 'Ouça o áudio enviado pelo cliente e responda naturalmente à sua solicitação.'
        : mediaItems.length > 0
        ? 'Identifique o produto, problema ou comprovante mostrado nesta foto e verifique como podemos ajudar.'
        : '');

    const aiResult = await aiService.generateResponse({
      tenant,
      customerText: promptText,
      customerPhone,
      customerName: effectiveCustomerName,
      chatHistory: history,
      stockContext,
      imageParts: mediaItems,
      audioParts: audioItems,
      documentParts: documentItems,
      activePromotions,
      availabilityContext,
      customerProfileContext,
      customerAppointmentsContext,
      customerBillingContext,
      customerQuotesContext,
      staffAgendaContext,
      isAgendaStaff,
      resumedFromPreviousDayHandoff: hadExpiredHandoff,
      ephemeral: isEphemeral,
      toolContext: { ephemeral: isEphemeral }
    });

    if (!isEphemeral && isAgendaStaff && aiResult.editAppointment) {
      const editRes = await agendaService.createOrUpdateOperatorEditDraft({
        tenant,
        operatorPhone: customerPhone,
        editPayload: aiResult.editAppointment,
        instanceName: null
      });
      if (editRes?.handled) {
        return {
          ...aiResult,
          text: editRes.text,
          replyText: editRes.text,
          isNoResponse: false,
          isHandoff: false,
          agendaCommand: editRes,
          resolvedMedia: [],
          imageAnalyzed: mediaItems.length > 0,
          audioAnalyzed: audioItems.length > 0,
          documentAnalyzed: documentItems.length > 0,
          matchedStockCount: stockContext.length,
          sampleMatchedStock: stockContext.slice(0, 3)
        };
      }
    }

    if (!isEphemeral && isAgendaStaff && (aiResult.draftAppointment || aiResult.bookAppointment)) {
      const draftBooking = aiResult.draftAppointment || aiResult.bookAppointment;
      const draftRes = await agendaService.createOrUpdateOperatorDraft({
        tenant,
        operatorPhone: customerPhone,
        booking: draftBooking,
        existingDraft: null,
        instanceName: null
      });
      return {
        ...aiResult,
        text: draftRes.text,
        replyText: draftRes.text,
        isNoResponse: false,
        isHandoff: false,
        agendaCommand: draftRes,
        resolvedMedia: [],
        imageAnalyzed: mediaItems.length > 0,
        audioAnalyzed: audioItems.length > 0,
        documentAnalyzed: documentItems.length > 0,
        matchedStockCount: stockContext.length,
        sampleMatchedStock: stockContext.slice(0, 3)
      };
    }

    // Paridade com `processQueueItem`: guarda pré-envio de tags ocultas e alucinações de pré-agendamento
    const { effective: effectiveTools } = toolGovernanceService.resolveEffectiveToolPolicies(tenant);
    if (!aiResult.toolSideEffects || typeof aiResult.toolSideEffects !== 'object') {
      aiResult.toolSideEffects = {
        quotePdfSent: null,
        billingFilesSent: [],
        blockedTools: [],
        pendingApprovals: [],
        simulatedActions: []
      };
    }
    const sideEffectsMeta = aiResult.toolSideEffects;
    if (!Array.isArray(sideEffectsMeta.blockedTools)) sideEffectsMeta.blockedTools = [];
    if (!Array.isArray(sideEffectsMeta.pendingApprovals)) sideEffectsMeta.pendingApprovals = [];
    if (!Array.isArray(sideEffectsMeta.simulatedActions)) sideEffectsMeta.simulatedActions = [];

    if (sideEffectsMeta.forceHandoff) {
      aiResult.isHandoff = true;
    }

    if (!isAgendaStaff) {
      const tagChecks = [
        { field: 'bookAppointment', toolKey: 'manage_appointments', subAction: 'book', title: 'Agendar serviço' },
        { field: 'cancelAppointment', toolKey: 'manage_appointments', subAction: 'cancel', title: 'Cancelar agendamento' },
        { field: 'rescheduleAppointment', toolKey: 'manage_appointments', subAction: 'reschedule', title: 'Remarcar agendamento' },
        { field: 'confirmAppointment', toolKey: 'send_appointment_confirmation', subAction: 'confirm', title: 'Enviar confirmação de agendamento' },
        { field: 'sendBillingFiles', toolKey: 'send_billing', subAction: 'send', title: 'Enviar cobrança' }
      ];
      for (const chk of tagChecks) {
        if (!aiResult[chk.field]) continue;
        const mode = effectiveTools[chk.toolKey] || 'OFF';
        if (mode === 'OFF') {
          if (!isEphemeral) {
            await auditService.recordAuditLog({
              tenantId: tenant.id,
              actorType: 'AI_AGENT',
              action: 'AI_TOOL_BLOCKED',
              entityType: 'AiTool',
              entityId: chk.field,
              metadata: { toolKey: chk.toolKey, customerPhone, tagPayload: aiResult[chk.field], reason: 'tag_blocked_pre_send' }
            });
          }
          sideEffectsMeta.blockedTools.push(chk.field);
          aiResult[chk.field] = null;
        } else if (mode === 'APPROVAL') {
          const payload =
            typeof aiResult[chk.field] === 'object'
              ? { subAction: chk.subAction, ...aiResult[chk.field] }
              : { subAction: chk.subAction, raw: aiResult[chk.field] };
          if (!isEphemeral) {
            await toolGovernanceService.createPendingAiAction(tenant, {
              customerPhone,
              customerName: effectiveCustomerName || customerPhone,
              toolKey: chk.toolKey,
              actionTitle: chk.title,
              payload
            });
          } else {
            sideEffectsMeta.simulatedActions.push({
              simulated: true,
              toolKey: chk.toolKey,
              actionTitle: chk.title,
              tag: chk.field,
              payload
            });
          }
          aiResult[chk.field] = null;
          sideEffectsMeta.pendingApprovals.push({
            toolKey: chk.toolKey,
            title: chk.title,
            ...(isEphemeral ? { simulated: true } : {})
          });
        }
      }

      const schedulingFullyOff =
        effectiveTools.manage_appointments === 'OFF' && effectiveTools.query_availability === 'OFF';
      const hallucinatedPreBooking =
        schedulingFullyOff &&
        /\b(pr[eé]-?agendad[oa]|visita\s+(?:t[eé]cnica\s+)?(?:agendada|marcada|confirmada)|agendad[oa]\s+para|marquei\s+para|deixei\s+marcad[oa]|hor[aá]rio\s+(?:reservado|confirmado))\b/i.test(
          aiResult.text || ''
        );
      if (hallucinatedPreBooking) {
        if (!isEphemeral) {
          await auditService.recordAuditLog({
            tenantId: tenant.id,
            actorType: 'AI_AGENT',
            action: 'AI_TOOL_BLOCKED',
            entityType: 'AiTool',
            entityId: 'pre_send_scheduling_rewrite',
            metadata: { customerPhone, blockedSnippet: String(aiResult.text || '').slice(0, 260) }
          });
        } else {
          sideEffectsMeta.blockedTools.push('pre_send_scheduling_rewrite');
        }
        const capturedParts = [];
        if (aiResult.triageData?.serviceRequested) capturedParts.push(`serviço (${aiResult.triageData.serviceRequested})`);
        if (aiResult.triageData?.address) capturedParts.push(`endereço (${aiResult.triageData.address})`);
        if (aiResult.triageData?.cpfCnpj) capturedParts.push(`CPF/CNPJ (${aiResult.triageData.cpfCnpj})`);
        const summaryStr = capturedParts.length > 0 ? ` com ${capturedParts.join(', ')}` : '';
        aiResult.text = `Anotei certinho os seus dados${summaryStr}. Já encaminhei aqui para a nossa equipe continuar o atendimento com você!`;
      }

      if (
        Array.isArray(sideEffectsMeta.pendingApprovals) &&
        sideEffectsMeta.pendingApprovals.length > 0 &&
        /\b(j[aá]\s+est[aá]\s+(?:confirmad|agendad|emitid|enviad)|confirmad[oa]\s+com\s+sucesso|agendamento\s+confirmado)\b/i.test(
          aiResult.text || ''
        )
      ) {
        aiResult.text =
          'Registrei seu pedido e encaminhei para aprovação da nossa equipe. Assim que eles confirmarem por aqui, te avisamos!';
      }
    }

    const resolvedMedia = features.catalogMediaSendEnabled
      ? await this.resolveCatalogMedia(tenant.id, aiResult.photoCodes, { customerText: text || '' }).catch(() => [])
      : [];

    let sideEffects;
    if (isEphemeral) {
      const agendaFeatures = agendaService.getAgendaFeatures(tenant);
      const isTeamManagedServices =
        tenant.businessType === 'SERVICES' && !agendaFeatures.clientSelfBooking;
      let sentimentAlertTriggered = false;
      if (
        features.sentimentAlertEnabled &&
        (aiResult.sentiment === 'FRUSTRATED' ||
          (aiResult.sentiment === 'URGENT' && !isTeamManagedServices))
      ) {
        sentimentAlertTriggered = true;
        aiResult.isHandoff = true;
      } else if (features.sentimentAlertEnabled && aiResult.sentiment === 'URGENT') {
        sentimentAlertTriggered = true;
      }

      sideEffects = {
        simulated: true,
        documentSaved: null,
        reactionSent:
          aiResult.reactionEmoji || (aiResult.docExtract && features.pdfReadingEnabled ? '👍' : null),
        locationSent: Boolean(aiResult.sendLocation && features.locationPinEnabled),
        vcardSent: Boolean(aiResult.sendVcard && features.locationPinEnabled),
        pollSent: Boolean(features.pollsEnabled && aiResult.poll?.name),
        reviewSent: Boolean(aiResult.sendReview && features.postServiceReviewEnabled),
        sentimentAlertTriggered,
        appointmentBooked: null,
        appointmentCancelled: null,
        appointmentConfirmed: null,
        appointmentRescheduled: null,
        staffAppointmentCancelled: null,
        billingFilesSent: sideEffectsMeta.billingFilesSent || [],
        quotePdfSent: sideEffectsMeta.quotePdfSent || null
      };
    } else {
      sideEffects = await this.executeAiSideEffects({
        tenant,
        customerPhone,
        customerName: effectiveCustomerName || customerPhone,
        aiResult,
        instanceName: null,
        lastMessageKey: null,
        messageSnippet: userLabel,
        allowStaffOverride: isAgendaStaff,
        savedMediaUrl
      });

      if (isAgendaStaff && sideEffects.appointmentBooked?.created) {
        aiResult.isHandoff = false;
      }

      if (!aiResult.isNoResponse) {
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone,
          role: 'model',
          content: aiResult.text,
          metadata: {
            isHandoff: aiResult.isHandoff,
            photoCodes: aiResult.photoCodes,
            resolvedMediaCount: resolvedMedia.length,
            sentiment: aiResult.sentiment,
            reactionEmoji: sideEffects.reactionSent,
            documentId: sideEffects.documentSaved?.id || null,
            docExtract: aiResult.docExtract || null,
            triageExtract: aiResult.triageData || null,
            poll: aiResult.poll || null,
            locationSent: sideEffects.locationSent,
            reviewSent: sideEffects.reviewSent
          }
        });
      }

      if (aiResult.isHandoff) {
        const timezone = tenant.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
        await chatSessionService.pauseSessionUntilEndOfDay(tenant.id, customerPhone, {
          reason: aiResult.sentiment === 'FRUSTRATED' ? 'sentiment_frustrated' : 'ai_handoff',
          timezone
        });
      }
    }

    const replyText = aiResult.isNoResponse
      ? '[Silêncio inteligente ativado: cliente encerrou a conversa]'
      : aiResult.text;

    const declaredTools = Array.isArray(aiResult.declaredTools) ? aiResult.declaredTools : [];
    const executedTools = Array.isArray(aiResult.executedTools)
      ? aiResult.executedTools
      : Array.isArray(aiResult.toolCallsExecuted)
      ? aiResult.toolCallsExecuted
      : [];
    const blockedTools = Array.from(new Set(sideEffectsMeta.blockedTools || []));

    const simulatedTags = {
      isHandoff: Boolean(aiResult.isHandoff),
      isNoResponse: Boolean(aiResult.isNoResponse),
      sentiment: aiResult.sentiment || 'NEUTRAL',
      missedDemands: Array.isArray(aiResult.missedDemands) ? aiResult.missedDemands : [],
      photoCodes: Array.isArray(aiResult.photoCodes) ? aiResult.photoCodes : [],
      triageData: aiResult.triageData || null,
      docExtract: aiResult.docExtract || null,
      bookAppointment: aiResult.bookAppointment || null,
      sendLocation: Boolean(aiResult.sendLocation),
      sendVcard: Boolean(aiResult.sendVcard),
      poll: aiResult.poll || null,
      sendReview: Boolean(aiResult.sendReview),
      sendBillingFiles: Boolean(aiResult.sendBillingFiles),
      sendQuotePdf: aiResult.sendQuotePdf || null,
      simulatedActions: Array.isArray(sideEffectsMeta.simulatedActions) ? sideEffectsMeta.simulatedActions : [],
      ...(gateStatus ? { gateStatus } : {})
    };

    const responsePayload = {
      ...aiResult,
      sideEffects,
      resolvedMedia,
      replyText,
      imageAnalyzed: mediaItems.length > 0,
      audioAnalyzed: audioItems.length > 0,
      documentAnalyzed: documentItems.length > 0,
      matchedStockCount: stockContext.length,
      sampleMatchedStock: stockContext.slice(0, 3)
    };

    return {
      ...responsePayload,
      toolsEvaluated: {
        declared: declaredTools,
        executed: executedTools
      },
      blockedTools,
      simulatedTags,
      appliedBehavior,
      response: { ...responsePayload }
    };
  }

  /**
   * Drena buffers de debounce e aguarda travas ativas antes de desligar o servidor (Graceful Shutdown).
   */
  async drainPendingQueues(timeoutMs = 12000) {
    const pendingKeys = Array.from(this.buffer.keys());
    const flushPromises = [];
    for (const key of pendingKeys) {
      const item = this.buffer.get(key);
      if (item?.timer) {
        clearTimeout(item.timer);
        item.timer = null;
      }
      flushPromises.push(this.processQueueItem(key).catch(() => {}));
    }

    if (flushPromises.length > 0) {
      await Promise.race([
        Promise.allSettled(flushPromises),
        new Promise((r) => setTimeout(r, timeoutMs))
      ]);
    }

    const start = Date.now();
    while (this.processingLocks.size > 0 && Date.now() - start < timeoutMs) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
}

module.exports = new MessageQueueService();


