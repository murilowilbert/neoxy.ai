const http = require('http');
const https = require('https');
const axios = require('axios');
const { evolutionApi, webhookSecret, logger } = require('../../config');

const keepAliveHttpAgent = new http.Agent({ keepAlive: true, maxSockets: 100 });
const keepAliveHttpsAgent = new https.Agent({ keepAlive: true, maxSockets: 100 });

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
  }

  cleanPhone(number) {
    return String(number || '').replace(/[^0-9]/g, '');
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
   * Envia mensagem de texto com suporte opcional a citação (quotedMessageKey) e delay de digitação nativo.
   * Possui fallback resiliente caso a Evolution API rejeite `quoted` ou `presence` (ex: contatos @lid).
   */
  async sendTextMessage(instanceName, number, text, quotedMessageKey = null, overrideCfg = null, options = {}) {
    const httpClient = this.getHttpClient(overrideCfg);
    const quotedJid = String(quotedMessageKey?.remoteJid || '').trim();
    const quotedAltJid = String(quotedMessageKey?.remoteJidAlt || '').trim();
    const target = /@s\.whatsapp\.net$/i.test(quotedJid)
      ? quotedJid
      : /@s\.whatsapp\.net$/i.test(quotedAltJid)
      ? quotedAltJid
      : this.resolveTargetNumber(number);
    if (!target) return null;

    const basePayload = {
      number: target,
      text
    };
    const payload = { ...basePayload };
    const sanitizedQuoted = this.buildSanitizedQuotedKey(quotedMessageKey, target);
    if (sanitizedQuoted) {
      payload.quoted = { key: sanitizedQuoted };
    }
    const delayNum = Number(options?.delay);
    const reqConfig = {};
    if (Number.isFinite(delayNum) && delayNum > 0) {
      payload.delay = Math.round(delayNum);
      payload.presence = options?.presence || 'composing';
      reqConfig.timeout = Math.max(20000, payload.delay + 15000);
      // Em contatos @lid (comum no iOS Multi-Device), dispara presença em paralelo para o JID @lid
      // enquanto o sendText envia presença e texto para o JID canônico @s.whatsapp.net.
      if (/@lid$/i.test(quotedJid) && quotedJid !== target) {
        void this.sendPresence(instanceName, quotedJid, payload.presence, payload.delay, overrideCfg).catch(() => {});
      }
    }

    try {
      const response = await httpClient.post(`/message/sendText/${instanceName}`, payload, reqConfig);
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
          const withoutQuoted = { ...payload };
          delete withoutQuoted.quoted;
          const retryRes = await httpClient.post(`/message/sendText/${instanceName}`, withoutQuoted, reqConfig);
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

      // Fallback 2: payload mínimo sem `presence`/`delay`/`quoted`
      if (payload.delay || payload.presence) {
        try {
          const minimalRes = await httpClient.post(`/message/sendText/${instanceName}`, basePayload);
          return minimalRes.data;
        } catch (minErr) {
          logger.warn(
            {
              err: minErr.message,
              status: minErr?.response?.status,
              responseData: minErr?.response?.data,
              instanceName,
              target
            },
            'Fallback mínimo de envio de texto também falhou na Evolution API'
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
   * Simula "digitando..." por `durationMs` (1.6s–5.5s) para JID canônico @s.whatsapp.net e eventual @lid.
   */
  async sendTypingIndicator(instanceName, phoneNumber, durationMs = 2000, overrideCfg = null, altJid = null) {
    if (!instanceName) return null;
    const clampedMs = Math.min(5500, Math.max(1600, Math.round(Number(durationMs) || 2000)));
    const targets = [];
    const alt = String(altJid || '').trim();
    if (alt && /@(?:s\.whatsapp\.net|lid)$/i.test(alt)) {
      targets.push(alt);
    }
    const primary = this.resolveTargetNumber(phoneNumber);
    const primaryJid = primary && !primary.includes('@') ? `${primary}@s.whatsapp.net` : primary;
    if (primaryJid && !targets.some((t) => t === primaryJid || (primary && t.startsWith(`${primary}@`)))) {
      targets.push(primaryJid);
    }
    if (targets.length === 0) return null;

    await Promise.allSettled(
      targets.map((t) => this.sendPresence(instanceName, t, 'composing', clampedMs, overrideCfg))
    );
    return { targets, delay: clampedMs };
  }

  /**
   * Envia Enquete Nativa do WhatsApp (funciona em todas as contas, ideal para triagem e CSAT).
   */
  async sendPoll(instanceName, number, name, values = [], selectableCount = 1, overrideCfg = null) {
    if (!instanceName || !number || !name || !Array.isArray(values) || values.length < 2) {
      return null;
    }
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const response = await httpClient.post(`/message/sendPoll/${instanceName}`, {
        number: cleanNumber,
        name,
        selectableCount,
        values: values.slice(0, 12)
      });
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName, number }, 'Falha ao enviar enquete via Evolution API');
      return null;
    }
  }

  /**
   * Envia Localização Nativa (Pin clicável no Mapa do WhatsApp).
   */
  async sendLocation(instanceName, number, { name, address, latitude, longitude }, overrideCfg = null) {
    if (!instanceName || !number || !Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) {
      return null;
    }
    try {
      const httpClient = this.getHttpClient(overrideCfg);
      const cleanNumber = this.cleanPhone(number);
      const response = await httpClient.post(`/message/sendLocation/${instanceName}`, {
        number: cleanNumber,
        name: name || 'Nossa localização',
        address: address || '',
        latitude: Number(latitude),
        longitude: Number(longitude)
      });
      return response.data;
    } catch (err) {
      logger.warn({ err: err.message, instanceName, number }, 'Falha ao enviar localização via Evolution API');
      return null;
    }
  }

  /**
   * Envia Cartão de Contato oficial (vCard) da empresa.
   */
  async sendContactCard(instanceName, number, { fullName, phoneNumber, organization }, overrideCfg = null) {
    if (!instanceName || !number || !phoneNumber) return null;
    try {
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
      const httpClient = this.getHttpClient(overrideCfg);
      const target = this.resolveTargetNumber(number);
      if (!target) return null;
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
