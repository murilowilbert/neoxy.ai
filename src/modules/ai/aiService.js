const { GoogleGenerativeAI } = require('@google/generative-ai');
const promptFactory = require('./promptFactory');
const { humanizeWhatsAppReply } = require('./humanizerFilter');
const aiToolsService = require('./aiToolsService');
const { geminiApiKey, logger } = require('../../config');

class AIService {
  constructor() {
    this.cachedKey = null;
    this.genAI = null;
    this.modelFactoryOverride = null;
    this.maxConcurrent = Math.max(1, parseInt(process.env.GEMINI_MAX_CONCURRENCY || '15', 10) || 15);
    this.activeCalls = 0;
    this.waitQueue = [];
  }

  setModelFactory(factoryOrNull) {
    this.modelFactoryOverride = typeof factoryOrNull === 'function' ? factoryOrNull : null;
  }

  async withConcurrencyLimit(fn) {
    if (this.activeCalls >= this.maxConcurrent) {
      await new Promise((resolve) => this.waitQueue.push(resolve));
    }
    this.activeCalls += 1;
    try {
      return await fn();
    } finally {
      this.activeCalls -= 1;
      const next = this.waitQueue.shift();
      if (next) next();
    }
  }

  getModel(tenant) {
    if (typeof this.modelFactoryOverride === 'function') {
      return this.modelFactoryOverride(tenant);
    }

    const activeKey = process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey;
    if (!activeKey || activeKey === 'sua_chave_gemini_aqui') {
      throw new Error('GEMINI_API_KEY não configurada. Informe sua chave em Configurações → Módulos & IA.');
    }
    if (!this.genAI || this.cachedKey !== activeKey) {
      this.cachedKey = activeKey;
      this.genAI = new GoogleGenerativeAI(activeKey);
    }

    const modelName = tenant?.parsedSettings?.ai?.model || 'gemini-2.5-flash';
    const temperature = tenant?.parsedSettings?.ai?.temperature ?? 0.4;

    return this.genAI.getGenerativeModel({
      model: modelName,
      generationConfig: {
        temperature,
        maxOutputTokens: 1500
      }
    });
  }

  /**
   * Gera a resposta humanizada da IA para o cliente de um estabelecimento específico.
   */
  async generateResponse({
    tenant,
    customerText,
    customerPhone = '',
    customerName = '',
    chatHistory = [],
    stockContext = [],
    imageParts = [],
    audioParts = [],
    documentParts = [],
    activePromotions = [],
    availabilityContext = '',
    customerProfileContext = '',
    customerAppointmentsContext = '',
    customerBillingContext = '',
    customerQuotesContext = '',
    staffAgendaContext = '',
    isAgendaStaff = false,
    resumedFromPreviousDayHandoff = false,
    enableTools = true,
    instanceName = null,
    overrideCfg = null,
    activeProspectLead = null,
    prospectingContext = '',
    ephemeral = false,
    toolContext = null
  }) {
    const isEphemeral = Boolean(ephemeral || toolContext?.ephemeral);
    const MAX_RETRIES = 3;
    let delay = 1500;

    const timezone = tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    const dayFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const todayKey = dayFmt.format(new Date());
    const lastHistMsg = Array.isArray(chatHistory) && chatHistory.length > 0 ? chatHistory[chatHistory.length - 1] : null;
    const lastHistDate = lastHistMsg?.createdAt ? new Date(lastHistMsg.createdAt) : null;
    const lastHistDayKey = lastHistDate && !Number.isNaN(lastHistDate.getTime()) ? dayFmt.format(lastHistDate) : null;
    const lastMessageAgeHours = lastHistDate ? (Date.now() - lastHistDate.getTime()) / (60 * 60 * 1000) : null;
    const isNewDayConversation = !lastHistMsg || (lastHistDayKey && lastHistDayKey !== todayKey) || (lastMessageAgeHours !== null && lastMessageAgeHours >= 8);
    const hadRecentHumanAgent = (chatHistory || []).some((m) => m.role === 'human_agent');

    const systemPrompt = promptFactory.buildSystemPrompt(tenant);
    const sessionPrompt = promptFactory.buildSessionPrompt(
      tenant,
      stockContext,
      chatHistory,
      {
        hasImages: imageParts.length > 0,
        hasAudio: audioParts.length > 0,
        hasDocuments: documentParts.length > 0
      },
      activePromotions,
      availabilityContext,
      {
        isAgendaStaff,
        staffAgendaContext,
        customerProfileContext,
        customerAppointmentsContext,
        customerBillingContext,
        customerQuotesContext,
        isNewDayConversation,
        resumedFromPreviousDayHandoff: Boolean(resumedFromPreviousDayHandoff || (isNewDayConversation && hadRecentHumanAgent)),
        lastHistDayKey,
        prospectingContext
      }
    );

    const model = this.getModel(tenant);

    // Constrói histórico de conversa no formato Gemini
    // Remove assinaturas humanas (*Nome:*) das mensagens de human_agent para a IA NUNCA copiar assinatura de humano
    const contents = [];
    const recentHistory = chatHistory.slice(-10); // Janela rolante de 10 mensagens

    for (const msg of recentHistory) {
      const role = msg.role === 'user' ? 'user' : 'model';
      let cleanContent = String(msg.content || '').trim();
      if (msg.role === 'human_agent') {
        cleanContent = cleanContent.replace(/^\*[^*\n]{1,32}:\*\s*\r?\n?/, '').trim();
      }
      if (!cleanContent) continue;
      const part = { text: cleanContent };

      if (contents.length > 0 && contents[contents.length - 1].role === role) {
        contents[contents.length - 1].parts.push(part);
      } else {
        contents.push({ role, parts: [part] });
      }
    }

    // Mensagem atual do usuário (texto + imagens + áudio + PDFs/documentos)
    const currentParts = [];
    if (customerText) {
      currentParts.push({ text: customerText });
    }
    if (imageParts && imageParts.length > 0) {
      currentParts.push(...imageParts);
    }
    if (audioParts && audioParts.length > 0) {
      currentParts.push(...audioParts);
    }
    if (documentParts && documentParts.length > 0) {
      for (const doc of documentParts) {
        if (doc?.inlineData?.data) {
          currentParts.push({ inlineData: doc.inlineData });
        }
      }
    }

    if (currentParts.length > 0) {
      if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
        contents[contents.length - 1].parts.push(...currentParts);
      } else {
        contents.push({ role: 'user', parts: currentParts });
      }
    }

    const toolDeclarations =
      enableTools && customerPhone
        ? aiToolsService.getToolDeclarations(tenant, { isAgendaStaff, activeProspectLead })
        : [];
    const useTools = toolDeclarations.length > 0;
    const declaredTools = toolDeclarations.map((d) => d.name);
    const toolCallsExecuted = [];
    const toolSideEffects = {
      quotePdfSent: null,
      billingFilesSent: [],
      blockedTools: [],
      pendingApprovals: [],
      simulatedActions: []
    };

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const rawText = await this.withConcurrencyLimit(async () => {
          const workingContents = [...contents];
          const systemInstruction = {
            parts: [{ text: `${systemPrompt}\n\n${sessionPrompt}` }]
          };

          if (!useTools) {
            const result = await model.generateContent({
              contents: workingContents,
              systemInstruction
            });
            return result.response.text();
          }

          const tools = [{ functionDeclarations: toolDeclarations }];
          const MAX_TOOL_ROUNDS = 4;
          for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
            const result = await model.generateContent({
              contents: workingContents,
              systemInstruction,
              tools
            });
            const response = result.response;
            const calls = typeof response.functionCalls === 'function' ? response.functionCalls() : [];
            if (!calls || calls.length === 0) {
              return response.text();
            }

            const modelParts = response.candidates?.[0]?.content?.parts || [];
            if (modelParts.length > 0) {
              workingContents.push({ role: 'model', parts: modelParts });
            }

            const responseParts = [];
            for (const call of calls.slice(0, 5)) {
              const toolOutput = await aiToolsService.executeToolCall(call.name, call.args || {}, {
                tenant,
                customerPhone,
                customerName,
                isAgendaStaff,
                instanceName,
                overrideCfg,
                toolSideEffects,
                activeProspectLead,
                ephemeral: isEphemeral,
                toolContext
              });
              toolCallsExecuted.push({ name: call.name, args: call.args || {}, result: toolOutput });
              responseParts.push({
                functionResponse: {
                  name: call.name,
                  response: { result: toolOutput }
                }
              });
            }

            workingContents.push({ role: 'user', parts: responseParts });
          }

          const finalRes = await model.generateContent({
            contents: workingContents,
            systemInstruction
          });
          return finalRes.response.text();
        });

        const parsed = this.parseModelResponse(rawText);
        parsed.declaredTools = declaredTools;
        parsed.executedTools = toolCallsExecuted;
        parsed.toolCallsExecuted = toolCallsExecuted;
        parsed.toolSideEffects = toolSideEffects;
        return parsed;
      } catch (err) {
        const msg = String(err?.message || '');
        const isQuotaOrTransient = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|overloaded/i.test(msg);
        logger.warn(
          { err: msg, attempt, tenantId: tenant.id, isQuotaOrTransient },
          'Tentativa de geração Gemini falhou'
        );
        if (attempt === MAX_RETRIES) {
          throw err;
        }
        const jitter = Math.floor(Math.random() * 450);
        const waitMs = (isQuotaOrTransient ? Math.max(delay, 2500) : delay) + jitter;
        await new Promise((res) => setTimeout(res, waitMs));
        delay *= 2;
      }
    }
  }

  parseModelResponse(rawText) {
    if (!rawText) {
      return {
        text: '',
        isHandoff: false,
        isNoResponse: false,
        photoCodes: [],
        missedDemands: [],
        sentiment: 'NEUTRAL',
        reactionEmoji: null,
        sendLocation: false,
        sendVcard: false,
        sendReview: false,
        poll: null,
        docExtract: null,
        bookAppointment: null,
        draftAppointment: null,
        editAppointment: null,
        staffCancelAppointment: null,
        cancelAppointment: null,
        confirmAppointment: null,
        rescheduleAppointment: null,
        sendBillingFiles: false,
        sendQuotePdf: null
      };
    }

    const isNoResponse = rawText.includes('[NO_RESPONSE]');
    const isHandoff = rawText.includes('[HANDOFF]');
    const sendLocation = /\[SEND_LOCATION\]/i.test(rawText);
    const sendVcard = /\[SEND_VCARD\]/i.test(rawText);
    const sendReview = /\[SEND_REVIEW\]/i.test(rawText);
    const sendBillingFiles = /\[SEND_BILLING_FILES\]/i.test(rawText);

    // Termômetro de sentimento: [SENTIMENT:POSITIVE|NEUTRAL|FRUSTRATED|URGENT]
    const sentimentMatch = rawText.match(/\[SENTIMENT:(POSITIVE|NEUTRAL|FRUSTRATED|URGENT)\]/i);
    const sentiment = sentimentMatch ? sentimentMatch[1].toUpperCase() : 'NEUTRAL';

    // Reação com emoji: [REACT:👍]
    const reactMatch = rawText.match(/\[REACT:([^\]]+)\]/i);
    const reactionEmoji = reactMatch ? reactMatch[1].trim() : null;

    // Enquete nativa: [POLL:Pergunta|Opção 1|Opção 2|...]
    let poll = null;
    const pollMatch = rawText.match(/\[POLL:([^\]]+)\]/i);
    if (pollMatch) {
      const parts = pollMatch[1]
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length >= 3) {
        poll = {
          name: parts[0],
          values: parts.slice(1, 13)
        };
      }
    }

    // Extração estruturada de documento/comprovante: [DOC_EXTRACT:{...}]
    let docExtract = null;
    const docMatch = rawText.match(/\[DOC_EXTRACT:(\{[\s\S]*?\})\]/i);
    if (docMatch) {
      try {
        const parsed = JSON.parse(docMatch[1]);
        if (parsed && typeof parsed === 'object') {
          docExtract = {
            docType: String(parsed.docType || 'COMPROVANTE').toUpperCase(),
            title: String(parsed.title || 'Documento recebido via WhatsApp').trim(),
            amount:
              parsed.amount !== undefined && parsed.amount !== null && parsed.amount !== ''
                ? Number(String(parsed.amount).replace(',', '.'))
                : null,
            dueDate: parsed.dueDate ? String(parsed.dueDate).trim() : null,
            summary: parsed.summary ? String(parsed.summary).trim() : null
          };
          if (docExtract.amount !== null && !Number.isFinite(docExtract.amount)) {
            docExtract.amount = null;
          }
        }
      } catch {
        docExtract = null;
      }
    }

    const parseAppointmentTag = (regex) => {
      const m = rawText.match(regex);
      if (!m) return null;
      try {
        const parsed = JSON.parse(m[1]);
        if (parsed && typeof parsed === 'object' && (parsed.date || parsed.customerName || parsed.serviceName)) {
          return {
            customerName: parsed.customerName ? String(parsed.customerName).trim() : '',
            customerPhone: parsed.customerPhone ? String(parsed.customerPhone).trim() : '',
            serviceName: parsed.serviceName ? String(parsed.serviceName).trim() : '',
            date: parsed.date ? String(parsed.date).trim() : '',
            time: parsed.time ? String(parsed.time).trim() : '09:00',
            durationMinutes: parsed.durationMinutes ? Number(parsed.durationMinutes) : null,
            address: parsed.address ? String(parsed.address).trim() : '',
            localAddress: parsed.localAddress ? String(parsed.localAddress).trim() : '',
            city: parsed.city ? String(parsed.city).trim() : ''
          };
        }
      } catch {
        return null;
      }
      return null;
    };

    // Extração estruturada de rascunho de agendamento do operador (tolerante a typos da IA, ex: DRAFT_APPOINTnement)
    const draftAppointment = parseAppointmentTag(/\[DRAFT_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);

    // Extração estruturada de autoagendamento (tolerante a typos)
    const bookAppointmentRaw = parseAppointmentTag(/\[BOOK_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const bookAppointment = bookAppointmentRaw && bookAppointmentRaw.date ? bookAppointmentRaw : null;

    // Ações adaptativas em compromissos existentes do cliente
    const parseJsonTag = (regex) => {
      const m = rawText.match(regex);
      if (!m) return null;
      try {
        const parsed = JSON.parse(m[1]);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    };
    const cancelApptRaw = parseJsonTag(/\[CANCEL_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const cancelAppointment = cancelApptRaw
      ? {
          appointmentId: cancelApptRaw.appointmentId ? String(cancelApptRaw.appointmentId).trim() : '',
          reason: cancelApptRaw.reason ? String(cancelApptRaw.reason).trim() : ''
        }
      : null;

    const confirmApptRaw = parseJsonTag(/\[CONFIRM_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const confirmAppointment = confirmApptRaw
      ? {
          appointmentId: confirmApptRaw.appointmentId ? String(confirmApptRaw.appointmentId).trim() : ''
        }
      : null;

    const rescheduleApptRaw = parseJsonTag(/\[RESCHEDULE_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const rescheduleAppointment = rescheduleApptRaw
      ? {
          appointmentId: rescheduleApptRaw.appointmentId ? String(rescheduleApptRaw.appointmentId).trim() : '',
          newDate: rescheduleApptRaw.newDate ? String(rescheduleApptRaw.newDate).trim() : '',
          newTime: rescheduleApptRaw.newTime ? String(rescheduleApptRaw.newTime).trim() : '',
          reason: rescheduleApptRaw.reason ? String(rescheduleApptRaw.reason).trim() : ''
        }
      : null;

    const editApptRaw = parseJsonTag(/\[EDIT_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const editAppointment = editApptRaw
      ? {
          appointmentId: editApptRaw.appointmentId ? String(editApptRaw.appointmentId).trim() : '',
          customerQuery: editApptRaw.customerQuery ? String(editApptRaw.customerQuery).trim() : '',
          customerName: editApptRaw.customerName ? String(editApptRaw.customerName).trim() : '',
          newCustomerName: editApptRaw.newCustomerName ? String(editApptRaw.newCustomerName).trim() : '',
          currentDate: editApptRaw.currentDate ? String(editApptRaw.currentDate).trim() : '',
          date: editApptRaw.date ? String(editApptRaw.date).trim() : '',
          newDate: editApptRaw.newDate ? String(editApptRaw.newDate).trim() : '',
          time: editApptRaw.time ? String(editApptRaw.time).trim() : '',
          newTime: editApptRaw.newTime ? String(editApptRaw.newTime).trim() : '',
          serviceName: editApptRaw.serviceName ? String(editApptRaw.serviceName).trim() : '',
          newServiceName: editApptRaw.newServiceName ? String(editApptRaw.newServiceName).trim() : '',
          localAddress: editApptRaw.localAddress ? String(editApptRaw.localAddress).trim() : '',
          city: editApptRaw.city ? String(editApptRaw.city).trim() : '',
          address: editApptRaw.address ? String(editApptRaw.address).trim() : '',
          customerPhone: editApptRaw.customerPhone ? String(editApptRaw.customerPhone).trim() : '',
          durationMinutes: editApptRaw.durationMinutes ? Number(editApptRaw.durationMinutes) : null
        }
      : null;

    const staffCancelRaw = parseJsonTag(/\[STAFF_CANCEL_APPOINT[A-Z]*\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const staffCancelAppointment = staffCancelRaw
      ? {
          appointmentId: staffCancelRaw.appointmentId ? String(staffCancelRaw.appointmentId).trim() : '',
          customerQuery: staffCancelRaw.customerQuery ? String(staffCancelRaw.customerQuery).trim() : '',
          reason: staffCancelRaw.reason ? String(staffCancelRaw.reason).trim() : ''
        }
      : null;

    const sendQuoteRaw = parseJsonTag(/\[SEND_QUOTE_PDF\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    const sendQuotePlainMatch = !sendQuoteRaw
      ? rawText.match(/\[SEND_QUOTE_PDF\s*:\s*#?([A-Za-z0-9_-]{3,40})\s*\]/i)
      : null;
    const sendQuotePdf = sendQuoteRaw
      ? {
          quoteId: sendQuoteRaw.quoteId ? String(sendQuoteRaw.quoteId).trim() : '',
          code: sendQuoteRaw.code ? String(sendQuoteRaw.code).trim() : ''
        }
      : sendQuotePlainMatch
      ? { quoteId: '', code: sendQuotePlainMatch[1].trim() }
      : null;

    // Extrai códigos de fotos recomendados pela IA: {{COD:12345}}
    const photoRegex = /\{\{COD:([^\}]+)\}\}/g;
    const photoCodes = [];
    let match;
    while ((match = photoRegex.exec(rawText)) !== null) {
      photoCodes.push(match[1].trim());
    }

    // Extrai demandas não cadastradas detectadas pela IA: [MISSED_DEMAND:Serra Mármore]
    const missedRegex = /\[MISSED_DEMAND:([^\]]+)\]/gi;
    const missedDemands = [];
    let mMatch;
    while ((mMatch = missedRegex.exec(rawText)) !== null) {
      const term = mMatch[1].trim();
      if (term.length >= 2) missedDemands.push(term);
    }

    // Captura tag opcional [TRIAGE_DATA:{...}] emitida pela IA
    let triageData = null;
    const triageMatch = rawText.match(/\[TRIAGE_DATA\s*:\s*(\{[\s\S]*?\})\s*\]/i);
    if (triageMatch && triageMatch[1]) {
      try {
        const parsedTriage = JSON.parse(triageMatch[1]);
        if (parsedTriage && typeof parsedTriage === 'object' && !Array.isArray(parsedTriage)) {
          triageData = {};
          for (const key of ['customerName', 'cpfCnpj', 'email', 'address', 'serviceRequested', 'urgency', 'summary']) {
            const v = parsedTriage[key];
            if (typeof v === 'string' && v.trim()) {
              triageData[key] = v.trim().slice(0, 300);
            }
          }
          if (Object.keys(triageData).length === 0) triageData = null;
        }
      } catch {
        triageData = null;
      }
    }

    // Limpa todas as tags internas do texto final (incluindo catch-all para typos de tags JSON como [DRAFT_APPOINTnement:{...}])
    let cleanText = rawText
      .replace(/\[NO_RESPONSE\]/gi, '')
      .replace(/\[HANDOFF\]/gi, '')
      .replace(/\[SEND_LOCATION\]/gi, '')
      .replace(/\[SEND_VCARD\]/gi, '')
      .replace(/\[SEND_REVIEW\]/gi, '')
      .replace(/\[SEND_BILLING_FILES\]/gi, '')
      .replace(/\[SENTIMENT:[^\]]+\]/gi, '')
      .replace(/\[REACT:[^\]]+\]/gi, '')
      .replace(/\[POLL:[^\]]+\]/gi, '')
      .replace(/\[TRIAGE_DATA\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[DOC_EXTRACT\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[DRAFT_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[EDIT_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[STAFF_CANCEL_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[BOOK_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[CANCEL_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[CONFIRM_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[RESCHEDULE_APPOINT[A-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[SEND_QUOTE_PDF\s*:\s*\{[\s\S]*?\}\s*\]/gi, '')
      .replace(/\[SEND_QUOTE_PDF\s*:\s*#?[A-Za-z0-9_-]{3,40}\s*\]/gi, '')
      .replace(/\[MISSED_DEMAND:[^\]]+\]/gi, '')
      .replace(/\[[A-Z][A-Z0-9_]{2,}[a-zA-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/g, '')
      .replace(/\{\{COD:[^\}]+\}\}/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (!isNoResponse && cleanText) {
      cleanText = humanizeWhatsAppReply(cleanText);
    }

    return {
      text: cleanText,
      rawText,
      isHandoff,
      isNoResponse,
      photoCodes,
      missedDemands,
      sentiment,
      reactionEmoji,
      sendLocation,
      sendVcard,
      sendReview,
      poll,
      docExtract,
      bookAppointment,
      draftAppointment,
      editAppointment,
      staffCancelAppointment,
      cancelAppointment,
      confirmAppointment,
      rescheduleAppointment,
      sendBillingFiles,
      sendQuotePdf,
      triageData
    };
  }

  /**
   * Fallback determinístico quando a chave Gemini não estiver disponível ou offline em testes.
   */
  fallbackParseOperatorDraftFollowUp(customerText = '') {
    const raw = String(customerText || '').trim();
    if (!raw) return { action: 'NONE', patch: {} };

    const norm = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[!.,?;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (/^(sim|s|ss|confirmo|confirmado|pode salvar|pode confirmar|fechado|ok|beleza|blz|certo)$/.test(norm)) {
      return { action: 'CONFIRM', patch: {} };
    }

    const patch = {};
    if (/(?:n[aã]o\s+[eé]\s+ess[ae]\s+(?:contato|pessoa|n[uú]mero)|contato\s+(?:errado|nao\s+[eé])|tira(?:r)?\s+(?:o\s+)?(?:celular|telefone|contato|n[uú]mero)|remov\w*\s+(?:o\s+)?(?:celular|telefone|contato|n[uú]mero)|apag\w*\s+(?:o\s+)?(?:celular|telefone|contato|n[uú]mero)|deix\w*\s+(?:o\s+)?(?:celular|telefone|contato|n[uú]mero)?\s*em\s+branco|preench\w*\s+depois|sem\s+(?:celular|telefone|n[uú]mero)|a\s+preencher)/i.test(norm)) {
      patch.clearPhone = true;
    }

    if (
      !patch.clearPhone &&
      /^(nao|n|cancela|cancelar|descarta|descartar|esqueca|esquece|nao\s+agenda|nao\s+marca|cancela\s+(?:o\s+)?(?:agendamento|rascunho|tudo))$/.test(
        norm
      )
    ) {
      return { action: 'CANCEL', patch: {} };
    }
    const nameMatch = raw.match(/(?:o\s+)?nome\s+(?:certo\s+)?(?:[eé]|mudou\s+para|para|seria)\s*[:=-]?\s*([^\n,;]+)/i);
    if (nameMatch?.[1]) patch.customerName = nameMatch[1].trim();

    const phoneMatch = raw.match(/(?:celular|telefone|whatsapp|fone|n[uú]mero)\s*(?:[eé]|para)?\s*[:=-]?\s*(\+?[\d\s()-]{8,})/i);
    if (phoneMatch?.[1]) {
      const digits = phoneMatch[1].replace(/\D/g, '');
      if (digits.length >= 8) patch.customerPhone = digits;
    }

    const cityMatch = raw.match(/(?:a\s+)?cidade\s*(?:[eé]|para)?\s*[:=-]?\s*([^\n,;]+)/i);
    if (cityMatch?.[1]) {
      patch.city = cityMatch[1].trim();
    } else if (/^(?:(?:em|na|no|para)\s+)?[a-zA-ZÀ-ÿ0-9\s-]{3,36}$/.test(raw)) {
      try {
        const agendaSvc = require('../business/agendaService');
        const resolved = agendaSvc.resolveRegionalCity?.(raw);
        if (resolved) patch.city = resolved;
      } catch {}
    }

    const localMatch = raw.match(/(?:o\s+)?(?:local|endere[çc]o|rua)\s*(?:[eé]|para)?\s*[:=-]?\s*([^\n;]+)/i);
    if (localMatch?.[1]) patch.localAddress = localMatch[1].trim();

    const serviceMatch = raw.match(/(?:o\s+)?servi[çc]o\s*(?:[eé]|para)?\s*[:=-]?\s*([^\n,;]+)/i);
    if (serviceMatch?.[1]) patch.serviceName = serviceMatch[1].trim();

    const timeMatch = raw.match(/\b(?:hor[áa]rio\s*(?:[eé]|para)?\s*|[àa]s\s*)?([01]?\d|2[0-3])(?:[:h]([0-5]\d)|h)\b/i);
    if (timeMatch) {
      patch.time = `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2] || '00'}`;
    }

    const dateMatch = raw.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (dateMatch) {
      const now = new Date();
      let yyyy = dateMatch[3] ? Number(dateMatch[3]) : now.getFullYear();
      if (yyyy < 100) yyyy += 2000;
      patch.date = `${yyyy}-${String(Number(dateMatch[2])).padStart(2, '0')}-${String(Number(dateMatch[1])).padStart(2, '0')}`;
    }

    // Duração / tempo estimado (ex: "duração 2h", "tempo 1h30", "90 min", "1 hora e meia", "meia hora")
    const durHalfHour = /\bmeia\s+hora\b/i.test(norm);
    const durHourHalf = norm.match(/\b(\d)\s*horas?\s+e\s+meia\b/i);
    const durHrMin = norm.match(/(?:duracao|tempo|levar|estimad[oa])?[^\d]{0,18}\b(\d)\s*h\s*(\d{2})\b/i);
    const durLabeledMin = norm.match(/(?:duracao|tempo|prazo|estimad[oa]|levar|leva)\D{0,18}(\d{1,3})\s*(?:min(?:utos?)?|m)\b/i);
    const durLabeledHr = norm.match(/(?:duracao|tempo|prazo|estimad[oa]|levar|leva)\D{0,18}(\d{1,2})\s*(?:horas?|hrs?|h)\b/i);
    const durStandaloneMin = norm.match(/\b(\d{2,3})\s*(?:min(?:utos?)?)\b/i);
    if (durHourHalf) {
      patch.durationMinutes = Math.min(480, Math.max(15, Number(durHourHalf[1]) * 60 + 30));
    } else if (durHalfHour) {
      patch.durationMinutes = 30;
    } else if (durLabeledMin) {
      patch.durationMinutes = Math.min(480, Math.max(15, Number(durLabeledMin[1])));
    } else if (durHrMin && /(?:duracao|tempo|levar|leva|estimad[oa])/i.test(norm)) {
      patch.durationMinutes = Math.min(480, Math.max(15, Number(durHrMin[1]) * 60 + Number(durHrMin[2])));
    } else if (durLabeledHr) {
      patch.durationMinutes = Math.min(480, Math.max(15, Number(durLabeledHr[1]) * 60));
    } else if (durStandaloneMin) {
      patch.durationMinutes = Math.min(480, Math.max(15, Number(durStandaloneMin[1])));
    }

    return Object.keys(patch).length > 0
      ? { action: 'UPDATE', patch }
      : { action: 'NONE', patch: {} };
  }

  /**
   * Interpreta áudio ou texto do operador enquanto existe um rascunho pendente de confirmação.
   */
  async parseOperatorDraftFollowUp({
    tenant,
    currentDraft,
    customerText = '',
    audioParts = [],
    servicesList = []
  }) {
    if (!audioParts.length && customerText) {
      const quick = this.fallbackParseOperatorDraftFollowUp(customerText);
      if (quick.action === 'CONFIRM' || quick.action === 'CANCEL') {
        return quick;
      }
    }

    const activeKey = process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey;
    if (!activeKey || activeKey === 'sua_chave_gemini_aqui') {
      return this.fallbackParseOperatorDraftFollowUp(customerText);
    }

    const timezone = tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    const todayIso = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());

    const draftSummary = {
      customerName: currentDraft?.customerName || '',
      customerPhone: currentDraft?.customerPhone || '',
      serviceName: currentDraft?.serviceTitle || '',
      date: currentDraft?.dateIso || todayIso,
      time: currentDraft?.timeStr || '09:00',
      localAddress: currentDraft?.localAddress || '',
      city: currentDraft?.city || '',
      durationMinutes: currentDraft?.durationMinutes || 60
    };

    const svcNames = Array.isArray(servicesList)
      ? servicesList.map((s) => s.name).filter(Boolean).slice(0, 20).join(', ')
      : '';

    const systemPrompt =
      `Você interpreta a resposta de um colaborador interno que está revisando um rascunho de agendamento antes de confirmar.\n` +
      `Data atual: ${todayIso} (fuso ${timezone}).\n` +
      `Rascunho atual:\n${JSON.stringify(draftSummary)}\n` +
      `${svcNames ? `Serviços cadastrados: ${svcNames}\n` : ''}` +
      `Cidades principais da região (corrija variações fonéticas de áudio): Igrejinha, Três Coroas, Taquara, Parobé, Rolante, Riozinho, Gramado, Canela, São Francisco de Paula, Nova Petrópolis, Picada Café, Nova Hartz, Sapiranga, Araricá, Campo Bom, Novo Hamburgo, São Leopoldo, Estância Velha, Ivoti, Dois Irmãos, Morro Reuter, Santa Maria do Herval, Santo Antônio da Patrulha, Osório, Gravataí, Cachoeirinha, Canoas, Porto Alegre.\n` +
      `Classifique a mensagem (texto ou áudio) em UMA ação e retorne APENAS JSON válido sem markdown:\n` +
      `{"action":"CONFIRM"|"CANCEL"|"UPDATE"|"NONE","patch":{}}\n` +
      `Regras:\n` +
      `- Use "CONFIRM" se a pessoa confirmou o agendamento ("sim", "pode salvar", "tá certo, confirma").\n` +
      `- NUNCA use "CANCEL" quando o operador disser que o contato/telefone está errado, "não é esse contato", "não é essa pessoa", ou pedir para deixar o celular em branco ou preencher depois! Nesse caso retorne OBRIGATORIAMENTE {"action":"UPDATE","patch":{"clearPhone":true}} (ou somando outras alterações pedidas).\n` +
      `- Suporte também "clearLocal": true ou "clearCity": true se pedir para limpar endereço ou cidade.\n` +
      `- Use "CANCEL" APENAS quando o operador pedir explicitamente para cancelar ou descartar o agendamento inteiro.\n` +
      `- Use "UPDATE" se pediu para corrigir ou alterar QUALQUER dado (customerName, customerPhone, clearPhone, date, time, localAddress, city, serviceName, durationMinutes). Em "patch", inclua SOMENTE os campos alterados agora!\n` +
      `- DURAÇÃO/TEMPO: converta falas naturais em minutos inteiros em "durationMinutes" (ex: "meia hora" -> 30, "45 min" -> 45, "1 hora e meia" -> 90, "2 horas" -> 120, "1h40" -> 100). O operador pode falar e editar o tempo assim como qualquer outro campo.\n` +
      `- NUNCA coloque o nome de uma cidade (ex.: Taquara, Igrejinha, Três Coroas, Parobé, Rolante) em "serviceName": sempre coloque em "city"!\n` +
      `- Ao corrigir apenas o nome da rua ou bairro de localAddress, PRESERVE o número da casa/prédio e complemento/bairro já existentes no rascunho atual (ex.: se antes era "Rua Oscar Lindaum, 2273" e o operador disse "rua oscar linden", retorne localAddress: "Rua Oscar Linden, 2273"). Só troque ou remova o número se o operador falar um número novo ou pedir explicitamente para apagar.\n` +
      `- Formato de date em patch: "YYYY-MM-DD" (se falar dia/mês sem ano e o mês já tiver passado em relação a ${todayIso}, use o próximo ano!). Formato de time em patch: "HH:mm".\n` +
      `- Use "NONE" apenas se não tiver relação nenhuma com o rascunho.`;

    try {
      const model = this.getModel(tenant);
      const parts = [];
      if (customerText) parts.push({ text: customerText });
      if (audioParts.length > 0) parts.push(...audioParts);

      const raw = await this.withConcurrencyLimit(async () => {
        const res = await model.generateContent({
          contents: [{ role: 'user', parts }],
          systemInstruction: { parts: [{ text: systemPrompt }] }
        });
        return res.response.text();
      });

      const jsonMatch = String(raw || '').match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const action = String(parsed.action || 'NONE').toUpperCase();
        if (['CONFIRM', 'CANCEL', 'UPDATE', 'NONE'].includes(action)) {
          return {
            action,
            patch: parsed.patch && typeof parsed.patch === 'object' ? parsed.patch : {}
          };
        }
      }
    } catch (err) {
      logger.debug({ err: err?.message }, 'Fallback no parseOperatorDraftFollowUp');
    }

    return this.fallbackParseOperatorDraftFollowUp(customerText);
  }

  /**
   * Classifica resposta de texto natural ou ÁUDIO do cliente ao pedido de confirmação de agendamento.
   */
  async classifyClientConfirmationReply({
    tenant,
    pendingAppointment,
    customerText = '',
    audioParts = []
  }) {
    const cleanText = String(customerText || '').trim();
    const norm = cleanText
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[!.,?;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (audioParts.length === 0 && cleanText) {
      if (/\b(sim|confirmo|confirmado|pode vir|estarei|tudo certo|combinado|beleza|ok|fechado)\b/.test(norm) && !/\bnao\b/.test(norm)) {
        return { decision: 'YES', summary: cleanText.slice(0, 120) };
      }
      if (/\b(nao vou|nao posso|nao consigo|cancela|cancelar|desmarcar|remarcar|nao da|nao confirmo)\b/.test(norm)) {
        return { decision: 'NO', summary: cleanText.slice(0, 120) };
      }
    }

    const activeKey = process.env.GEMINI_API_KEY || process.env.API_KEY || geminiApiKey;
    if (!activeKey || activeKey === 'sua_chave_gemini_aqui') {
      return { decision: 'OTHER', summary: cleanText.slice(0, 120) };
    }

    const apptSummary = {
      customerName: pendingAppointment?.customerName || '',
      service: pendingAppointment?.title || pendingAppointment?.service?.name || 'atendimento',
      scheduledAt: pendingAppointment?.scheduledAt || ''
    };

    const systemPrompt =
      `Um cliente recebeu pedido de confirmação de um agendamento no WhatsApp e acabou de responder (por texto ou áudio).\n` +
      `Agendamento pendente: ${JSON.stringify(apptSummary)}\n` +
      `Retorne APENAS JSON válido sem markdown:\n` +
      `{"decision":"YES"|"NO"|"OTHER","summary":"resumo curto do que o cliente disse (até 100 chars)"}\n` +
      `Regras:\n` +
      `- "YES": confirmou o serviço/horário ("sim", "pode vir", "tá confirmado", "combinado", "tudo certo").\n` +
      `- "NO": desconfirmou, cancelou ou pediu para remarcar para outro dia/horário ("não posso", "cancela", "não vou estar", "remarca").\n` +
      `- "OTHER": fez outra pergunta sem confirmar nem cancelar.`;

    try {
      const model = this.getModel(tenant);
      const parts = [];
      if (cleanText) parts.push({ text: cleanText });
      if (audioParts.length > 0) parts.push(...audioParts);
      if (parts.length === 0) return { decision: 'OTHER', summary: '' };

      const raw = await this.withConcurrencyLimit(async () => {
        const res = await model.generateContent({
          contents: [{ role: 'user', parts }],
          systemInstruction: { parts: [{ text: systemPrompt }] }
        });
        return res.response.text();
      });

      const match = String(raw || '').match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const dec = String(parsed.decision || 'OTHER').toUpperCase();
        if (['YES', 'NO', 'OTHER'].includes(dec)) {
          return {
            decision: dec,
            summary: String(parsed.summary || cleanText || '[Áudio]').trim().slice(0, 180)
          };
        }
      }
    } catch (err) {
      logger.debug({ err: err?.message }, 'Falha silenciosa no classifyClientConfirmationReply');
    }

    return { decision: 'OTHER', summary: cleanText.slice(0, 120) };
  }
}

module.exports = new AIService();
