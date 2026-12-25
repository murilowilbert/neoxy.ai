const http = require('http');
const https = require('https');
const axios = require('axios');
const { evolutionApi, webhookSecret, logger } = require('../../config');
const redis = require('../../database/redis');

const keepAliveHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 100 });
const keepAliveHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 100 });
const CONTACT_JID_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 dias
const CONTACT_JID_MISS_TTL_MS = 15 * 60 * 1000; // 15 minutos

function cancellableSleep(ms, signal = null) {
  const wait = Math.max(0, Math.round(Number(ms) || 0));
  if (wait <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, wait);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

function waitForAbort(signal) {
  if (!signal) return new Promise(() => {});
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => resolve(), { once: true });
  });
}

class EvolutionClient {
  constructor() {
    this.client = axios.create({
      baseURL: String(evolutionApi.baseUrl || '').replace(/\/+$/, ''),
      headers: {
        apikey: evolutionApi.apiKey,
        'Content-Type': 'application/json'
      },
      timeout: 12000,
      httpAgent: keepAliveHttpAgent,
      httpsAgent: keepAliveHttpsAgent
    });
    // Cache em memória de baixa latência (instance:digits -> { lidJid, canonicalJid, checkedAt })
    this.jidMemoryCache = new Map();
  }

  cleanPhone(number) {
    return String(number || '').replace(/[^0-9]/g, '');
  }

  /**
   * Gera variantes 12/13 dígitos para telefones celulares brasileiros (ex: RS DDD 51 sem/com 9º dígito).
   */
  getBrazilianPhoneVariants(rawPhone) {
    const digits = this.cleanPhone(rawPhone);
    if (!digits) return [];
    const variants = new Set([digits]);
    // 55 + DDD (2) + 9 + 8 dígitos = 13 dígitos -> também indexa versão 12 dígitos sem o 9
    if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
      variants.add(`${digits.slice(0, 4)}${digits.slice(5)}`);
    }
    // 55 + DDD (2) + 8 dígitos = 12 dígitos -> também indexa versão 13 dígitos com o 9
    if (digits.startsWith('55') && digits.length === 12 && /^[6-9]/.test(digits[4])) {
      variants.add(`${digits.slice(0, 4)}9${digits.slice(4)}`);
    }
    return Array.from(variants);
  }

  jidCacheKey(instanceName, digits) {
    return `wa:phone_jids:${instanceName}:${digits}`;
  }

  /**
   * Armazena o mapeamento telefone -> { lidJid, canonicalJid } em memória + Redis.
   * Essencial para que "digitando..." funcione em contatos iOS Multi-Device (@lid)
   * inclusive em envios proativos (Agenda, Cobranças) e nos balões 2, 3...
   */
  async rememberContactJids(instanceName, { phone = '', lidJid = '', canonicalJid = '' } = {}) {
    if (!instanceName) return;
    const cleanLid = /@lid$/i.test(String(lidJid || '').trim()) ? String(lidJid).trim() : '';
    const cleanCanonical = /@s\.whatsapp\.net$/i.test(String(canonicalJid || '').trim())
      ? String(canonicalJid).trim()
      : '';
    const baseDigits =
      this.cleanPhone(phone) ||
      (cleanCanonical ? this.cleanPhone(cleanCanonical.split('@')[0]) : '');
    if (!baseDigits || (!cleanLid && !cleanCanonical)) return;

    const variants = this.getBrazilianPhoneVariants(baseDigits);
    for (const d of variants) {
      const memKey = `${instanceName}:${d}`;
      const prev = this.jidMemoryCache.get(memKey) || {};
      const next = {
        lidJid: cleanLid || prev.lidJid || '',
        canonicalJid: cleanCanonical || prev.canonicalJid || '',
        checkedAt: Date.now()
      };
      if (this.jidMemoryCache.size > 2000) {
        const firstKey = this.jidMemoryCache.keys().next().value;
        if (firstKey) this.jidMemoryCache.delete(firstKey);
      }
      this.jidMemoryCache.set(memKey, next);
      void redis
        .setJson(
          this.jidCacheKey(instanceName, d),
          { lidJid: next.lidJid, canonicalJid: next.canonicalJid },
          CONTACT_JID_CACHE_TTL_SECONDS
        )
        .catch(() => {});
    }
  }

  async getCachedContactJids(instanceName, phoneNumber) {
    if (!instanceName || !phoneNumber) return null;
    const raw = String(phoneNumber || '').trim();
    if (/@g\.us$/i.test(raw) || /@lid$/i.test(raw)) return null;
    const digits = this.cleanPhone(raw.includes('@') ? raw.split('@')[0] : raw);
    if (!digits) return null;

    const variants = this.getBrazilianPhoneVariants(digits);
    for (const d of variants) {
      const mem = this.jidMemoryCache.get(`${instanceName}:${d}`);
      if (mem && (mem.lidJid || mem.canonicalJid)) {
        return mem;
      }
    }

    for (const d of variants) {
      try {
        const cached = await redis.getJson(this.jidCacheKey(instanceName, d));
        if (cached && (cached.lidJid || cached.canonicalJid)) {
          const entry = {
            lidJid: String(cached.lidJid || ''),
            canonicalJid: String(cached.canonicalJid || ''),
            checkedAt: Date.now()
          };
          this.jidMemoryCache.set(`${instanceName}:${d}`, entry);
          return entry;
        }
      } catch {
        // Ignora erro transitório de Redis
      }
    }
    return null;
  }

  /**
   * Consulta leve (com cache) na Evolution API para descobrir o @lid e o JID canônico real
   * de um telefone antes do primeiro envio proativo (ex: Agenda / Cobranças pós-restart).
   */
  async lookupContactJidsFromEvolution(instanceName, phoneNumber, overrideCfg = null) {
    if (!instanceName || !phoneNumber) return null;
    const digits = this.cleanPhone(String(phoneNumber).split('@')[0]);
    if (digits.length < 10 || digits.length > 15) return null;

    const missKey = `${instanceName}:${digits}`;
    const existing = this.jidMemoryCache.get(missKey);
    if (existing?.checkedAt && Date.now() - existing.checkedAt < CONTACT_JID_MISS_TTL_MS) {
      return existing.lidJid || existing.canonicalJid ? existing : null;
    }

    let lidJid = existing?.lidJid || '';
    let canonicalJid = existing?.canonicalJid || '';

    try {
      const httpClient = this.getHttpClient(overrideCfg);
      // 1. Descobre o JID canônico real (resolve 12 vs 13 dígitos no Brasil via onWhatsApp)
      const wnRes = await httpClient
        .post(
          `/chat/whatsappNumbers/${instanceName}`,
          { numbers: [digits] },
          { timeout: 2500 }
        )
        .catch(() => null);
      const wnList = Array.isArray(wnRes?.data) ? wnRes.data : [];
      const wnHit = wnList.find((item) => item?.exists && /@s\.whatsapp\.net$/i.test(String(item?.jid || '')));
      if (wnHit?.jid) {
        canonicalJid = String(wnHit.jid).trim();
      }
      if (wnHit?.lid && /@lid$/i.test(String(wnHit.lid))) {
        lidJid = String(wnHit.lid).trim();
      }

      // 2. Se ainda não temos o @lid real, procura nas últimas mensagens recebidas desse contato
      if (!lidJid) {
        const searchCanonical = canonicalJid || `${digits}@s.whatsapp.net`;
        const msgRes = await httpClient
          .post(
            `/chat/findMessages/${instanceName}`,
            { where: { key: { remoteJidAlt: searchCanonical } }, limit: 5 },
            { timeout: 2500 }
          )
          .catch(() => null);
        const records =
          msgRes?.data?.messages?.records ||
          (Array.isArray(msgRes?.data?.messages) ? msgRes.data.messages : []) ||
          (Array.isArray(msgRes?.data) ? msgRes.data : []);
        for (const rec of records) {
          const rJid = String(rec?.key?.remoteJid || '').trim();
          if (/@lid$/i.test(rJid)) {
            lidJid = rJid;
            if (!canonicalJid && /@s\.whatsapp\.net$/i.test(String(rec?.key?.remoteJidAlt || ''))) {
              canonicalJid = String(rec.key.remoteJidAlt).trim();
            }
            break;
          }
        }
      }
    } catch {
      // Silencioso: nunca bloqueia envio
    }

    if (lidJid || canonicalJid) {
      await this.rememberContactJids(instanceName, { phone: digits, lidJid, canonicalJid });
      return { lidJid, canonicalJid, checkedAt: Date.now() };
    }

    this.jidMemoryCache.set(missKey, { lidJid: '', canonicalJid: '', checkedAt: Date.now() });
    return null;
  }

  /**
   * Resolve todos os destinos de presença ("digitando...") para garantir entrega em iOS (@lid)
   * e Android/Web (@s.whatsapp.net ou dígitos limpos resolvidos pela Evolution API).
   * NUNCA fabrica `@s.whatsapp.net` artificial sobre número cru de 13 dígitos (evita falha no RS/DDD 51).
   */
  async resolveTypingTargets(instanceName, phoneNumber, { altJid = null, quotedMessageKey = null, overrideCfg = null } = {}) {
    const targets = [];
    const addTarget = (val) => {
      const s = String(val || '').trim();
      if (!s) return;
      if (!targets.includes(s)) targets.push(s);
    };

    const rawPhone = String(phoneNumber || '').trim();
    const rawAlt = String(altJid || '').trim();
    const qRemote = String(quotedMessageKey?.remoteJid || '').trim();
    const qAlt = String(quotedMessageKey?.remoteJidAlt || '').trim();

    // 1. Destinos explícitos já conhecidos na mensagem atual
    if (/@lid$/i.test(rawAlt)) addTarget(rawAlt);
    if (/@lid$/i.test(qRemote)) addTarget(qRemote);
    if (/@lid$/i.test(rawPhone)) addTarget(rawPhone);

    // 2. Cache bidirecional telefone -> { lidJid, canonicalJid }
    let cached = await this.getCachedContactJids(instanceName, rawPhone || qAlt || rawAlt);
    if ((!cached || !cached.lidJid) && instanceName && !/@g\.us$/i.test(rawPhone)) {
      const digitsCandidate = this.cleanPhone(
        /@s\.whatsapp\.net$/i.test(qAlt)
          ? qAlt.split('@')[0]
          : /@s\.whatsapp\.net$/i.test(rawPhone)
          ? rawPhone.split('@')[0]
          : !rawPhone.includes('@')
          ? rawPhone
          : ''
      );
      if (digitsCandidate.length >= 10) {
        const lookedUp = await this.lookupContactJidsFromEvolution(instanceName, digitsCandidate, overrideCfg);
        if (lookedUp) cached = lookedUp;
      }
    }

    if (cached?.lidJid) addTarget(cached.lidJid);

    // 3. Destino canônico @s.whatsapp.net real (ou dígitos limpos para Evolution resolver via onWhatsApp)
    if (/@s\.whatsapp\.net$/i.test(qAlt)) {
      addTarget(qAlt);
    } else if (/@s\.whatsapp\.net$/i.test(qRemote)) {
      addTarget(qRemote);
    } else if (cached?.canonicalJid) {
      addTarget(cached.canonicalJid);
    } else if (/@s\.whatsapp\.net$/i.test(rawAlt)) {
      addTarget(rawAlt);
    } else if (/@s\.whatsapp\.net$/i.test(rawPhone) || /@g\.us$/i.test(rawPhone)) {
      addTarget(rawPhone);
    } else {
      const cleanDigits = this.resolveTargetNumber(rawPhone);
      if (cleanDigits) addTarget(cleanDigits);
    }

    return targets;
  }

  /**
   * Resolve destino compatível com Evolution API v2.3.7 evitando @lid em sendText/sendPresence/sendMedia.
   */
  resolveTargetNumber(number) {
    const raw = String(number || '').trim();
    if (!raw) return '';
    if (/@g\.us$/i.test(raw)) return raw;
    if (/@lid$/i.test(raw)) return '';
    if (/@s\.whatsapp\.net$/i.test(raw)) return this.cleanPhone(raw.split('@')[0]);
    return this.cleanPhone(raw);
  }

  getHttpClient(overrideCfg = null) {
    if (!overrideCfg?.baseUrl && !overrideCfg?.apiKey) return this.client;
    return axios.create({
      baseURL: String(overrideCfg.baseUrl || evolutionApi.baseUrl).replace(/\/+$/, ''),
      headers: {
        apikey: overrideCfg.apiKey || evolutionApi.apiKey,
        'Content-Type': 'application/json'
      },
      timeout: 12000,
      httpAgent: keepAliveHttpAgent,
      httpsAgent: keepAliveHttpsAgent
    });
  }

  /**
   * Monta objeto `quoted.key` enxuto e compatível com Evolution API v2 (evita campos extras/@lid quebrando citação).
   */
  buildSanitizedQuotedKey(quotedMessageKey, fallbackTarget = '') {
    if (!quotedMessageKey || !quotedMessageKey.id) return null;
    const rawRemote = String(quotedMessageKey.remoteJid || '').trim();
    const altRemote = String(quotedMessageKey.remoteJidAlt || '').trim();
    const safeRemoteJid = /@s\.whatsapp\.net$/i.test(rawRemote)
      ? rawRemote
      : /@s\.whatsapp\.net$/i.test(altRemote)
      ? altRemote
      : rawRemote || (fallbackTarget ? `${this.cleanPhone(fallbackTarget)}@s.whatsapp.net` : '');

    const sanitized = {
      id: String(quotedMessageKey.id),
      fromMe: Boolean(quotedMessageKey.fromMe)
    };
    if (safeRemoteJid) {
      sanitized.remoteJid = safeRemoteJid;
    }
    const participant = String(quotedMessageKey.participant || '').trim();
    if (participant) {
      sanitized.participant = participant;
    }
    return sanitized;
  }

  /**
   * Envia mensagem de texto com suporte opcional a citação (quotedMessageKey) e simulação confiável
   * de "digitando..." em TODOS os JIDs do destinatário (@lid iOS + @s.whatsapp.net canônico).
   * Envia payload limpo (sem `presence` na raiz de /message/sendText) para compatibilidade total com Evolution v2.3.7.
   */
  /**
   * Blindagem final anti-vazamento de tags internas de IA antes do envio real no WhatsApp.
   */
  sanitizeOutgoingText(rawText) {
    return String(rawText || '')
      .replace(/\[[A-Z][A-Z0-9_]{2,}[a-zA-Z]*\s*:\s*\{[\s\S]*?\}\s*\]/g, '')
      .replace(/\[(?:NO_RESPONSE|HANDOFF|SEND_LOCATION|SEND_VCARD|SEND_REVIEW|SEND_BILLING_FILES)\]/gi, '')
      .replace(/\[(?:SENTIMENT|REACT|POLL|MISSED_DEMAND):[^\]]+\]/gi, '')
      .replace(/\{\{COD:[^\}]+\}\}/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  rememberOutboundKey(instanceName, responseData) {
    const id = responseData?.key?.id;
    if (!id || !instanceName) return;
    try {
      const redis = require('../../database/redis');
      void redis.set(`wa:outbound:${instanceName}:${id}`, '1', 'EX', 600).catch(() => {});
    } catch {
      // ignore
    }
  }

  async sendTextMessage(instanceName, number, text, quotedMessageKey = null, overrideCfg = null, options = {}) {
    const safeText = this.sanitizeOutgoingText(text);
    if (!safeText) return null;

    const httpClient = this.getHttpClient(overrideCfg);
    const quotedJid = String(quotedMessageKey?.remoteJid || '').trim();
    const quotedAltJid = String(quotedMessageKey?.remoteJidAlt || '').trim();
    const cached = await this.getCachedContactJids(instanceName, number);
    const target = /@s\.whatsapp\.net$/i.test(quotedJid)
      ? quotedJid
      : /@s\.whatsapp\.net$/i.test(quotedAltJid)
      ? quotedAltJid
      : cached?.canonicalJid || this.resolveTargetNumber(number);
    if (!target) return null;

    const signal = options?.signal || null;
    if (signal?.aborted) return null;

    const explicitDelay = options?.delay;
    const hasExplicitDelay = explicitDelay !== undefined && explicitDelay !== null && explicitDelay !== '';
    const computedDefaultDelay = Math.min(3200, Math.max(1500, Math.round(safeText.length * 22)));
    const delayNum = hasExplicitDelay ? Number(explicitDelay) : computedDefaultDelay;

    if (Number.isFinite(delayNum) && delayNum > 0 && options?.skipPresence !== true) {
      const presenceType = options?.presence || 'composing';
      await this.sendTypingIndicator(
        instanceName,
        number || target,
        delayNum,
        overrideCfg,
        options?.altJid || quotedJid || null,
        { quotedMessageKey, presence: presenceType, signal }
      ).catch(() => {});
    }

    // Se o cliente interrompeu durante o "digitando...", aborta sem disparar o texto
    if (signal?.aborted) return null;

    const basePayload = {
      number: target,
      text: safeText
    };
    const payload = { ...basePayload };
    const sanitizedQuoted = this.buildSanitizedQuotedKey(quotedMessageKey, target);
    if (sanitizedQuoted) {
      payload.quoted = { key: sanitizedQuoted };
    }

    try {
      const response = await httpClient.post(`/message/sendText/${instanceName}`, payload, { timeout: 20000 });
      this.rememberOutboundKey(instanceName, response.data);
      return response.data;
    } catch (err) {
      const status = err?.response?.status;
      const responseData = err?.response?.data;
      logger.warn(
        { err: err.message, status, responseData, instanceName, target, hadQuoted: Boolean(payload.quoted) },
        'Falha ao enviar mensagem de texto via Evolution API — tentando fallback'
      );

      // Fallback 1: reenvia sem `quoted` (muito comum em contatos @lid na Evolution v2)
      if (payload.quoted) {
        try {
          const retryRes = await httpClient.post(`/message/sendText/${instanceName}`, basePayload, { timeout: 20000 });
          this.rememberOutboundKey(instanceName, retryRes.data);
          return retryRes.data;
        } catch (retryErr) {
          logger.warn(
            {
              err: retryErr.message,
              status: retryErr?.response?.status,
              responseData: retryErr?.response?.data,
              instanceName,
              target
            },
            'Fallback sem quoted também falhou na Evolution API'
          );
        }
      }

      return null;
    }
  }

  /**
   * Envia reação com emoji (ex: 👍) diretamente na mensagem do cliente.
   */
  async sendReaction(instanceName, messageKey, reaction = '👍', overrideCfg = null) {
    if (!instanceName || !messageKey?.id) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(`/message/sendReaction/${instanceName}`, {
        key: messageKey,
        reaction
      });
      return response.data;
    } catch (err) {
      logger.debug({ err: err.message, instanceName }, 'Falha silenciosa ao enviar reação');
      return null;
    }
  }

  /**
   * Marca mensagem como lida (dois riscos azuis) após atraso humano.
   */
  async markAsRead(instanceName, remoteJid, messageId, overrideCfg = null) {
    if (!instanceName || !remoteJid || !messageId) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(`/chat/markMessageAsRead/${instanceName}`, {
        readMessages: [{ remoteJid, id: messageId, fromMe: false }]
      });
      return response.data;
    } catch {
      return null;
    }
  }

  /**
   * Envia indicador de presença ("digitando..." ou "gravando áudio...").
   */
  async sendPresence(instanceName, number, presence = 'composing', delayMs = 1500, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const raw = String(number || '').trim();
      const target = raw.includes('@') ? raw : this.cleanPhone(raw);
      if (!target) return null;
      const delay = Math.max(300, Math.round(Number(delayMs) || 1500));
      const response = await httpClient.post(
        `/chat/sendPresence/${instanceName}`,
        {
          number: target,
          presence,
          delay
        },
        {
          timeout: Math.max(12000, delay + 6000)
        }
      );
      return response.data;
    } catch (err) {
      logger.warn({ err: err?.message, status: err?.response?.status, instanceName, presence }, 'Falha ao enviar presença para Evolution API');
      return null;
    }
  }

  /**
   * Simula "digitando..." por `durationMs` (1.2s–5.5s) para todos os JIDs reais do contato
   * (@lid no iOS Multi-Device + @s.whatsapp.net canônico / dígitos limpos).
   * Na Evolution API v2.3.7, /chat/sendPresence mantém `composing` durante `delay` ms e retorna ao concluir.
   */
  async sendTypingIndicator(
    instanceName,
    phoneNumber,
    durationMs = 2000,
    overrideCfg = null,
    altJid = null,
    extraOpts = {}
  ) {
    if (!instanceName) return null;
    const signal = extraOpts?.signal || null;
    if (signal?.aborted) return null;
    const clampedMs = Math.min(5500, Math.max(1200, Math.round(Number(durationMs) || 2000)));
    const presenceType = extraOpts?.presence || 'composing';
    const targets = await this.resolveTypingTargets(instanceName, phoneNumber, {
      altJid,
      quotedMessageKey: extraOpts?.quotedMessageKey || null,
      overrideCfg
    });
    if (targets.length === 0 || signal?.aborted) return null;

    const sendPromise = Promise.allSettled(
      targets.map((t) => this.sendPresence(instanceName, t, presenceType, clampedMs, overrideCfg))
    );
    if (signal) {
      await Promise.race([sendPromise, waitForAbort(signal)]);
    } else {
      await sendPromise;
    }
    return { targets, delay: clampedMs, presence: presenceType, aborted: Boolean(signal?.aborted) };
  }

  /**
   * Controlador sem corrida de "digitando..." contínuo durante debounce / raciocínio da IA.
   * Mantém pulsos encadeados de `composing` e aguarda o pulso em andamento finalizar antes de enviar o 1º balão,
   * garantindo que nenhum `paused` atrasado derrube o "digitando..." dos balões seguintes.
   */
  createTypingSession(instanceName, phoneNumber, { overrideCfg = null, altJid = null, quotedMessageKey = null, pulseMs = 2400 } = {}) {
    const self = this;
    let active = false;
    let startedAt = 0;
    let totalTypingMs = 0;
    let inFlight = null;
    let startDelayTimer = null;

    const MAX_SESSION_MS = 45000;
    const runLoop = async () => {
      while (active && (!startedAt || Date.now() - startedAt < MAX_SESSION_MS)) {
        const pulseStart = Date.now();
        await self.sendTypingIndicator(instanceName, phoneNumber, pulseMs, overrideCfg, altJid, {
          quotedMessageKey
        }).catch(() => {});
        const elapsed = Date.now() - pulseStart;
        totalTypingMs += Math.max(0, elapsed);
        // Proteção contra loop apertado caso a API esteja offline ou responda instantaneamente
        if (active && elapsed < 800) {
          const fallbackWait = Math.min(pulseMs, Math.max(400, pulseMs - elapsed));
          await new Promise((r) => setTimeout(r, fallbackWait));
        }
      }
      active = false;
    };

    return {
      start(initialDelayMs = 0) {
        if (!instanceName || active) return;
        active = true;
        const launch = () => {
          if (!active) return;
          if (!startedAt) startedAt = Date.now();
          if (!inFlight) {
            inFlight = runLoop().finally(() => {
              inFlight = null;
            });
          }
        };
        if (initialDelayMs > 0) {
          startDelayTimer = setTimeout(() => {
            startDelayTimer = null;
            launch();
          }, initialDelayMs);
        } else {
          launch();
        }
      },

      stop() {
        active = false;
        if (startDelayTimer) {
          clearTimeout(startDelayTimer);
          startDelayTimer = null;
        }
      },

      async finishBeforeFirstBubble(minDurationMs = 2000) {
        active = false;
        if (startDelayTimer) {
          clearTimeout(startDelayTimer);
          startDelayTimer = null;
        }
        if (inFlight) {
          await inFlight.catch(() => {});
        }
        const remaining = Math.max(0, Math.round(minDurationMs) - totalTypingMs);
        if (totalTypingMs === 0) {
          await self.sendTypingIndicator(instanceName, phoneNumber, minDurationMs, overrideCfg, altJid, {
            quotedMessageKey
          }).catch(() => {});
          totalTypingMs += minDurationMs;
        } else if (remaining >= 900) {
          await self.sendTypingIndicator(instanceName, phoneNumber, Math.max(1200, remaining), overrideCfg, altJid, {
            quotedMessageKey
          }).catch(() => {});
          totalTypingMs += remaining;
        }
        return totalTypingMs;
      },

      isActive() {
        return active || Boolean(inFlight);
      }
    };
  }

  /**
   * Envia múltiplos balões de texto em sequência com "digitando..." realista (~1.8s–3.8s) em TODOS os balões
   * e suporte a interrupção imediata (barge-in) caso o cliente envie nova mensagem no meio do disparo.
   */
  async sendTextBubblesWithTyping(
    instanceName,
    number,
    bubbles = [],
    {
      quotedMessageKey = null,
      overrideCfg = null,
      altJid = null,
      typingEnabled = true,
      firstBubbleTypingHandled = false,
      perBubbleTypingMs = 2100,
      interBubblePauseMs = 600,
      computeBubbleDelay = null,
      beforeEachBubble = null,
      signal = null,
      isInterrupted = null
    } = {}
  ) {
    const cleanBubbles = (Array.isArray(bubbles) ? bubbles : [])
      .map((b) => String(b || '').trim())
      .filter(Boolean);
    const results = [];
    results.sentBubbles = [];
    results.interrupted = false;
    results.remainingBubbles = [...cleanBubbles];
    if (!instanceName || cleanBubbles.length === 0) return results;

    const effectiveTyping = typingEnabled !== false;
    const shouldAbort = () =>
      Boolean(signal?.aborted || (typeof isInterrupted === 'function' && isInterrupted()));

    for (let idx = 0; idx < cleanBubbles.length; idx++) {
      if (shouldAbort()) {
        results.interrupted = true;
        break;
      }

      const bubble = cleanBubbles[idx];
      if (idx > 0 && interBubblePauseMs > 0) {
        const jitter = Math.floor(Math.random() * 300);
        await cancellableSleep(interBubblePauseMs + jitter, signal);
        if (shouldAbort()) {
          results.interrupted = true;
          break;
        }
      }
      if (typeof beforeEachBubble === 'function') {
        await beforeEachBubble(bubble, idx);
        if (shouldAbort()) {
          results.interrupted = true;
          break;
        }
      }

      const skipTypingThisBubble = idx === 0 && firstBubbleTypingHandled;
      let delayMs = 0;
      if (effectiveTyping && !skipTypingThisBubble) {
        const computed =
          typeof computeBubbleDelay === 'function'
            ? Number(computeBubbleDelay(bubble, idx))
            : Number(perBubbleTypingMs);
        delayMs = Math.min(3800, Math.max(1800, Number.isFinite(computed) ? computed : 2100));
        await this.sendTypingIndicator(
          instanceName,
          number,
          delayMs,
          overrideCfg,
          altJid || quotedMessageKey?.remoteJid || null,
          { quotedMessageKey: idx === 0 ? quotedMessageKey : null, presence: 'composing', signal }
        ).catch(() => {});

        // Checa interrupção LOGO após "digitando..." e ANTES de enviar este balão
        if (shouldAbort()) {
          results.interrupted = true;
          break;
        }
      }

      const res = await this.sendTextMessage(
        instanceName,
        number,
        bubble,
        idx === 0 ? quotedMessageKey : null,
        overrideCfg,
        { delay: 0, skipPresence: true, altJid: altJid || quotedMessageKey?.remoteJid || null, signal }
      );
      results.push(res);
      results.sentBubbles.push(bubble);
    }

    results.remainingBubbles = cleanBubbles.slice(results.sentBubbles.length);
    return results;
  }

  /**
   * Extrai os IDs de mensagem retornados pela Evolution API (suporta objeto único ou array de respostas).
   */
  extractWaMessageIds(sendResults) {
    const list = Array.isArray(sendResults) ? sendResults : sendResults ? [sendResults] : [];
    const ids = [];
    for (const r of list) {
      const id = r?.key?.id || r?.data?.key?.id || r?.message?.key?.id || null;
      if (id && !ids.includes(String(id))) {
        ids.push(String(id));
      }
    }
    return ids;
  }

  /**
   * Envia Enquete Nativa do WhatsApp (funciona em todas as contas, ideal para triagem e CSAT).
   */
  async sendPoll(instanceName, number, name, values = [], selectableCount = 1, overrideCfg = null, options = {}) {
    if (!instanceName || !number || !name || !Array.isArray(values) || values.length < 2) {
      return null;
    }
    try {
      const signal = options?.signal || null;
      if (signal?.aborted) return null;
      if (options?.skipPresence !== true) {
        await this.sendTypingIndicator(instanceName, number, 1300, overrideCfg, options?.altJid || null, { signal }).catch(() => {});
        if (signal?.aborted) return null;
      }
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const response = await httpClient.post(`/message/sendPoll/${instanceName}`, {
        number: cleanNumber,
        name,
        selectableCount,
        values: values.slice(0, 12)
      });
      this.rememberOutboundKey(instanceName, response.data);
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName, number }, 'Falha ao enviar enquete via Evolution API');
      return null;
    }
  }

  /**
   * Envia Localização Nativa (Pin clicável no Mapa do WhatsApp).
   */
  async sendLocation(instanceName, number, { name, address, latitude, longitude }, overrideCfg = null, options = {}) {
    if (!instanceName || !number || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
      return null;
    }
    try {
      const signal = options?.signal || null;
      if (signal?.aborted) return null;
      if (options?.skipPresence !== true) {
        await this.sendTypingIndicator(instanceName, number, 1300, overrideCfg, options?.altJid || null, { signal }).catch(() => {});
        if (signal?.aborted) return null;
      }
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const response = await httpClient.post(`/message/sendLocation/${instanceName}`, {
        number: cleanNumber,
        name: name || 'Nossa localização',
        address: address || '',
        latitude: Number(latitude),
        longitude: Number(longitude)
      });
      this.rememberOutboundKey(instanceName, response.data);
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName, number }, 'Falha ao enviar localização via Evolution API');
      return null;
    }
  }

  /**
   * Envia Cartão de Contato oficial (vCard) da empresa.
   */
  async sendContactCard(instanceName, number, { fullName, phoneNumber, organization }, overrideCfg = null, options = {}) {
    if (!instanceName || !number || !phoneNumber) return null;
    try {
      const signal = options?.signal || null;
      if (signal?.aborted) return null;
      if (options?.skipPresence !== true) {
        await this.sendTypingIndicator(instanceName, number, 1300, overrideCfg, options?.altJid || null, { signal }).catch(() => {});
        if (signal?.aborted) return null;
      }
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const cleanCardPhone = this.cleanPhone(phoneNumber);
      const response = await httpClient.post(`/message/sendContact/${instanceName}`, {
        number: cleanNumber,
        contact: [
          {
            fullName: fullName || organization || 'Atendimento',
            wuid: cleanCardPhone,
            phoneNumber: `+${cleanCardPhone}`,
            organization: organization || fullName || ''
          }
        ]
      });
      this.rememberOutboundKey(instanceName, response.data);
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName, number }, 'Falha ao enviar vCard via Evolution API');
      return null;
    }
  }

  /**
   * Baixa mídia (áudio, foto ou PDF) em base64 da Evolution API quando o webhook não enviar inline.
   */
  async getMediaBase64(instanceName, messageKey, overrideCfg = null) {
    if (!instanceName || !messageKey?.id) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(`/chat/getBase64FromMediaMessage/${instanceName}`, {
        message: { key: messageKey },
        convertToMp4: false
      });
      if (response.data?.base64) {
        return {
          base64: response.data.base64,
          mimeType: response.data.mimetype || null
        };
      }
      return null;
    } catch (err) {
      logger.debug({ err: err.message, instanceName }, 'Não foi possível baixar mídia base64 da Evolution API');
      return null;
    }
  }

  detectMediaType(mediaUrl, explicitType) {
    if (explicitType) return explicitType;
    const lower = String(mediaUrl || '').toLowerCase();
    if (/\.(mp4|mov|webm|mkv|avi)(\?|$)/.test(lower)) return 'video';
    if (/\.(pdf|doc|docx|xls|xlsx|csv)(\?|$)/.test(lower)) return 'document';
    return 'image';
  }

  async sendMediaMessage(instanceName, number, mediaUrl, caption = '', mediatype = null, overrideCfg = null, options = {}) {
    try {
      const signal = options?.signal || null;
      if (signal?.aborted) return null;
      const httpClient = this.getHttpClient(overrideCfg);
      const target = this.resolveTargetNumber(number);
      if (!target) return null;
      if (options?.skipPresence !== true) {
        await this.sendTypingIndicator(instanceName, number || target, 1300, overrideCfg, options?.altJid || null, { signal }).catch(() => {});
        if (signal?.aborted) return null;
      }
      const rawMedia = String(mediaUrl || '').trim();
      const dataUriMatch = rawMedia.match(/^data:([^;]+);base64,([\s\S]+)$/i);

      const resolvedType = dataUriMatch
        ? mediatype || (dataUriMatch[1].startsWith('video/') ? 'video' : 'image')
        : this.detectMediaType(rawMedia, mediatype);

      const payload = {
        number: target,
        mediatype: resolvedType,
        media: dataUriMatch ? dataUriMatch[2].replace(/\s+/g, '') : rawMedia,
        caption
      };

      if (dataUriMatch || options?.isBase64) {
        payload.mimetype = options?.mimetype || (dataUriMatch ? dataUriMatch[1] : 'image/png');
        payload.fileName = options?.fileName || 'neo-contato.png';
      } else {
        if (options?.mimetype) payload.mimetype = options.mimetype;
        if (options?.fileName) payload.fileName = options.fileName;
      }

      const sanitizedQuoted = this.buildSanitizedQuotedKey(options?.quoted, target);
      if (sanitizedQuoted) {
        payload.quoted = { key: sanitizedQuoted };
      }

      const delayNum = Number(options?.delay);
      const reqConfig = { timeout: 20000 };
      if (Number.isFinite(delayNum) && delayNum > 0) {
        payload.delay = Math.round(delayNum);
        reqConfig.timeout = Math.max(20000, payload.delay + 12000);
      }

      try {
        const response = await httpClient.post(`/message/sendMedia/${instanceName}`, payload, reqConfig);
        this.rememberOutboundKey(instanceName, response.data);
        return response.data;
      } catch (sendErr) {
        if (payload.quoted) {
          logger.warn(
            {
              err: sendErr.message,
              status: sendErr?.response?.status,
              responseData: sendErr?.response?.data,
              instanceName,
              target
            },
            'Falha ao enviar mídia com quoted na Evolution API — tentando sem quoted'
          );
          const withoutQuoted = { ...payload };
          delete withoutQuoted.quoted;
          const retryRes = await httpClient.post(`/message/sendMedia/${instanceName}`, withoutQuoted, reqConfig);
          this.rememberOutboundKey(instanceName, retryRes.data);
          return retryRes.data;
        }
        throw sendErr;
      }
    } catch (err) {
      logger.warn(
        {
          err: err.message,
          status: err?.response?.status,
          responseData: err?.response?.data,
          instanceName,
          number,
          mediaPreview: String(mediaUrl || '').slice(0, 80)
        },
        'Falha ao enviar mídia via Evolution API'
      );
      return null;
    }
  }

  async sendVideoMessage(instanceName, number, videoUrl, caption = '', overrideCfg = null) {
    return this.sendMediaMessage(instanceName, number, videoUrl, caption, 'video', overrideCfg);
  }

  async createInstance(instanceName, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post('/instance/create', {
        instanceName,
        qrcode: true,
        integration: 'WHATSAPP-BAILEYS'
      });
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName }, 'Erro ao criar instância na Evolution API');
      throw err;
    }
  }

  async connectInstance(instanceName, options = {}, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const params = {};
      if (options?.number) {
        params.number = this.cleanPhone(options.number);
      }
      const response = await httpClient.get(`/instance/connect/${instanceName}`, { params });
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName }, 'Erro ao conectar instância na Evolution API');
      throw err;
    }
  }

  async getConnectionState(instanceName, overrideCfg = null) {
    const start = Date.now();
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.get(`/instance/connectionState/${instanceName}`);
      const state =
        response.data?.instance?.state ||
        response.data?.state ||
        'close';
      return {
        reachable: true,
        authError: false,
        latencyMs: Date.now() - start,
        state: String(state).toLowerCase(),
        raw: response.data
      };
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        return {
          reachable: false,
          authError: true,
          latencyMs: Date.now() - start,
          state: 'auth_error',
          error: `Falha de autenticação na Evolution API (HTTP ${status}). Verifique EVOLUTION_API_KEY.`
        };
      }
      // 404 significa que a Evolution API está ONLINE, mas a instância ainda não foi criada
      if (status === 404 || status === 400) {
        return {
          reachable: true,
          authError: false,
          latencyMs: Date.now() - start,
          state: 'not_found',
          raw: null
        };
      }
      return {
        reachable: false,
        authError: false,
        latencyMs: null,
        state: 'offline',
        error: err.message
      };
    }
  }

  async fetchInstanceInfo(instanceName, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.get('/instance/fetchInstances', {
        params: { instanceName }
      });
      const list = Array.isArray(response.data) ? response.data : [];
      const found =
        list.find((it) => it?.name === instanceName || it?.instance?.instanceName === instanceName) ||
        list[0] ||
        null;
      if (!found) return null;
      const inst = found.instance || found;
      const ownerJid = inst.ownerJid || inst.owner || '';
      return {
        instanceName: inst.name || inst.instanceName || instanceName,
        profileName: inst.profileName || null,
        profilePicUrl: inst.profilePicUrl || null,
        phoneNumber: ownerJid ? this.cleanPhone(String(ownerJid).split('@')[0]) : null,
        connectionStatus: inst.connectionStatus || inst.status || null
      };
    } catch {
      return null;
    }
  }

  async logoutInstance(instanceName, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.delete(`/instance/logout/${instanceName}`);
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName }, 'Logout Evolution API retornou aviso');
      return null;
    }
  }

  async restartInstance(instanceName, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.put(`/instance/restart/${instanceName}`);
      return response.data;
    } catch {
      return null;
    }
  }

  async deleteInstance(instanceName, overrideCfg = null) {
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.delete(`/instance/delete/${instanceName}`);
      return response.data;
    } catch {
      return null;
    }
  }

  async setWebhook(instanceName, webhookUrl, overrideCfg = null) {
    if (!instanceName || !webhookUrl) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const secret = String(process.env.NEOXY_WEBHOOK_SECRET || webhookSecret || '').trim();
      const useSecret = Boolean(secret && secret !== 'neoxy-super-secret');

      let finalUrl = String(webhookUrl).trim();
      const headers = {};
      if (useSecret) {
        headers['x-webhook-secret'] = secret;
        if (!/[?&]secret=/.test(finalUrl)) {
          finalUrl += (finalUrl.includes('?') ? '&' : '?') + `secret=${encodeURIComponent(secret)}`;
        }
      }

      const webhookPayload = {
        enabled: true,
        url: finalUrl,
        webhookByEvents: false,
        webhookBase64: true,
        events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE', 'QRCODE_UPDATED']
      };
      if (useSecret) {
        webhookPayload.headers = headers;
      }

      const response = await httpClient.post(`/webhook/set/${instanceName}`, {
        webhook: webhookPayload
      });
      return response.data;
    } catch (err) {
      logger.debug({ err: err.message, instanceName }, 'Falha ao configurar webhook na Evolution API');
      return null;
    }
  }

  /**
   * Resolve telefone real (@s.whatsapp.net) para um contato @lid consultando mensagens recentes na Evolution API.
   */
  async resolveLidToPhone(instanceName, lidJid, overrideCfg = null) {
    const cleanLid = String(lidJid || '').trim();
    if (!instanceName || !cleanLid || !/@lid$/i.test(cleanLid)) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(
        `/chat/findMessages/${instanceName}`,
        {
          where: { key: { remoteJid: cleanLid } },
          limit: 15
        },
        { timeout: 4000 }
      );
      const records =
        response.data?.messages?.records ||
        (Array.isArray(response.data?.messages) ? response.data.messages : []) ||
        (Array.isArray(response.data) ? response.data : []);
      for (const rec of records) {
        const candidates = [
          rec?.key?.remoteJidAlt,
          rec?.key?.senderPn,
          rec?.senderPn,
          rec?.participantAlt
        ];
        for (const cand of candidates) {
          const str = String(cand || '').trim();
          if (/@s\.whatsapp\.net$/i.test(str)) {
            const digits = this.cleanPhone(str.split('@')[0]);
            if (digits.length >= 10 && digits.length <= 15) {
              return digits;
            }
          }
        }
      }
      return null;
    } catch (err) {
      logger.debug({ err: err?.message, instanceName, lidJid: cleanLid }, 'Falha ao consultar mapeamento @lid na Evolution API');
      return null;
    }
  }

  async setInstanceSettings(instanceName, settings = {}, overrideCfg = null) {
    if (!instanceName) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(`/settings/set/${instanceName}`, {
        rejectCall: Boolean(settings.rejectCalls),
        msgCall: settings.rejectCalls ? 'No momento não recebemos chamadas por aqui, envie uma mensagem de texto ou áudio.' : '',
        groupsIgnore: settings.ignoreGroups !== false,
        alwaysOnline: Boolean(settings.alwaysOnline),
        // Mantém readMessages=false na Evolution para que o NEO controle confirmação de leitura humanizada
        // respeitando `syncPrefs.readReceipts`, sem marcar azul instantaneamente quando IA está pausada/desligada.
        readMessages: false,
        readStatus: false,
        syncFullHistory: Boolean(settings.syncContactsOnConnect)
      });
      return response.data;
    } catch (err) {
      logger.warn(
        {
          err: err.message,
          status: err?.response?.status,
          responseData: err?.response?.data,
          instanceName
        },
        'Falha ao enviar configurações de instância para Evolution API'
      );
      return null;
    }
  }

  async fetchProfilePictureUrl(instanceName, number, overrideCfg = null) {
    if (!instanceName || !number) return null;
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const response = await httpClient.post(`/chat/fetchProfilePictureUrl/${instanceName}`, {
        number: cleanNumber
      });
      return response.data?.profilePictureUrl || response.data?.picture || null;
    } catch {
      return null;
    }
  }

  /**
   * Busca mensagens recentes diretamente da Evolution API para um contato,
   * consultando tanto `remoteJid` (@s.whatsapp.net em variantes 12/13 dígitos) quanto `remoteJidAlt` (mensagens @lid).
   */
  async fetchRecentMessagesForContact(instanceName, customerPhone, overrideCfg = null, limit = 25) {
    if (!instanceName || !customerPhone) return [];
    const variants = this.getBrazilianPhoneVariants(customerPhone);
    if (variants.length === 0) return [];

    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const queries = [];
      for (const digits of variants) {
        const jid = `${digits}@s.whatsapp.net`;
        queries.push(
          httpClient
            .post(`/chat/findMessages/${instanceName}`, { where: { key: { remoteJid: jid } }, limit }, { timeout: 3500 })
            .catch(() => null),
          httpClient
            .post(`/chat/findMessages/${instanceName}`, { where: { key: { remoteJidAlt: jid } }, limit }, { timeout: 3500 })
            .catch(() => null)
        );
      }

      const responses = await Promise.all(queries);
      const byId = new Map();

      for (const res of responses) {
        const recs =
          res?.data?.messages?.records ||
          (Array.isArray(res?.data?.messages) ? res.data.messages : []) ||
          (Array.isArray(res?.data) ? res.data : []);
        for (const rec of recs) {
          const waId = String(rec?.key?.id || '').trim();
          if (!waId || byId.has(waId)) continue;
          const msgObj = rec?.message || {};
          // Ignora mensagens de protocolo/reação sem conteúdo conversacional
          if (
            msgObj.protocolMessage ||
            msgObj.reactionMessage ||
            msgObj.senderKeyDistributionMessage && Object.keys(msgObj).length === 1
          ) {
            continue;
          }

          let mediaType = null;
          let fileName = null;
          let text = String(
            msgObj.conversation ||
              msgObj.extendedTextMessage?.text ||
              msgObj.imageMessage?.caption ||
              msgObj.videoMessage?.caption ||
              msgObj.documentMessage?.caption ||
              ''
          ).trim();

          if (msgObj.imageMessage) {
            mediaType = 'image';
            if (!text) text = '[Foto enviada]';
          } else if (msgObj.videoMessage) {
            mediaType = 'video';
            if (!text) text = '[Vídeo enviado]';
          } else if (msgObj.audioMessage) {
            mediaType = 'audio';
            if (!text) text = '[Áudio enviado]';
          } else if (msgObj.documentMessage) {
            mediaType = 'document';
            fileName = msgObj.documentMessage.fileName || 'documento.pdf';
            if (!text) text = `[Documento enviado: ${fileName}]`;
          } else if (msgObj.contactMessage) {
            const cName = msgObj.contactMessage.displayName || 'Contato';
            if (!text) text = `[Contato] ${cName}`;
          } else if (msgObj.locationMessage) {
            if (!text) text = `[Localização] ${msgObj.locationMessage.name || ''}`.trim();
          }

          if (!text && !mediaType) continue;

          const rawTs = Number(rec?.messageTimestamp || 0);
          const timestampMs = rawTs > 1e12 ? rawTs : rawTs > 0 ? rawTs * 1000 : Date.now();

          byId.set(waId, {
            waId,
            fromMe: Boolean(rec?.key?.fromMe),
            remoteJid: String(rec?.key?.remoteJid || ''),
            remoteJidAlt: String(rec?.key?.remoteJidAlt || ''),
            pushName: rec?.pushName || null,
            timestampMs,
            text,
            mediaType,
            fileName,
            messageKey: rec.key,
            mimeType:
              msgObj.imageMessage?.mimetype ||
              msgObj.videoMessage?.mimetype ||
              msgObj.audioMessage?.mimetype ||
              msgObj.documentMessage?.mimetype ||
              null
          });
        }
      }

      return Array.from(byId.values())
        .sort((a, b) => a.timestampMs - b.timestampMs)
        .slice(-limit);
    } catch (err) {
      logger.debug({ err: err?.message, instanceName, customerPhone }, 'Falha ao buscar mensagens recentes da Evolution API');
      return [];
    }
  }

  async fetchContacts(instanceName, overrideCfg = null) {
    if (!instanceName) return [];
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const response = await httpClient.post(`/chat/findContacts/${instanceName}`, {
        where: {}
      });
      const raw = Array.isArray(response.data) ? response.data : [];
      return raw
        .filter((c) => {
          const jid = String(c?.remoteJid || c?.id || '');
          // Aceita apenas contatos reais (@s.whatsapp.net); ignora @lid, grupos (@g.us), status e canais
          return Boolean(jid) && /@s\.whatsapp\.net$/i.test(jid);
        })
        .map((c) => {
          const jid = String(c.remoteJid || c.id || '');
          const phone = jid.replace(/@s\.whatsapp\.net$/i, '').replace(/[^0-9]/g, '');
          // Preserva separadamente o nome salvo na agenda (name) e o nome de perfil do usuário (pushName)
          const savedName = c.name || c.savedName || c.verifiedName || null;
          const profilePushName = c.pushName || c.notify || null;
          return {
            phone,
            pushName: profilePushName,
            name: savedName,
            avatarUrl: c.profilePicUrl || c.profilePictureUrl || c.imgUrl || null
          };
        })
        .filter((c) => c.phone.length >= 8 && c.phone.length <= 13);
    } catch (err) {
      logger.warn(
        { err: err.message, instanceName },
        'Evolution API offline ao sincronizar contatos (usando contatos locais)'
      );
      return [];
    }
  }
}

module.exports = new EvolutionClient();
