const tenantService = require('../tenants/tenantService');
const messageQueueService = require('../queue/messageQueueService');
const evolutionClient = require('./evolutionClient');
const whatsappSyncService = require('./whatsappSyncService');
const redis = require('../../database/redis');
const { logger } = require('../../config');
const { timingSafeEqualStr } = require('../../middleware/security');

function stripDataUrl(raw) {
  if (!raw) return null;
  const str = String(raw);
  return str.includes(',') ? str.split(',')[1] : str;
}

function cleanJidToDigits(jid) {
  return String(jid || '')
    .replace(/@(s\.whatsapp\.net|lid|c\.us|g\.us)$/i, '')
    .replace(/[^0-9]/g, '');
}

function normalizeSharedContactPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }
  if ((digits.length === 10 || digits.length === 11) && /^[1-9]\d/.test(digits)) {
    digits = `55${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return '';
  return digits;
}

function parseVcardEntry(contactMsg) {
  if (!contactMsg || typeof contactMsg !== 'object') return null;
  const vcard = String(contactMsg.vcard || '');
  let displayName = String(contactMsg.displayName || '').trim();
  if (!displayName && vcard) {
    const fnMatch = vcard.match(/^FN(?:;[^:]*)?:(.+)$/im);
    if (fnMatch?.[1]) displayName = fnMatch[1].trim();
  }

  let phone = '';
  const waidMatch = vcard.match(/waid=(\d{8,15})/i);
  if (waidMatch?.[1]) {
    phone = normalizeSharedContactPhone(waidMatch[1]);
  }
  if (!phone && vcard) {
    const telLines = vcard.match(/^TEL[^:]*:([^\r\n]+)/gim) || [];
    for (const line of telLines) {
      const idx = line.indexOf(':');
      if (idx < 0) continue;
      const candidate = normalizeSharedContactPhone(line.slice(idx + 1));
      if (candidate) {
        phone = candidate;
        break;
      }
    }
  }
  if (!phone) return null;
  return { name: displayName || null, phone };
}

function extractSharedContacts(messageContent = {}) {
  if (!messageContent || typeof messageContent !== 'object') return [];
  const rawEntries = [];
  if (messageContent.contactMessage) {
    rawEntries.push(messageContent.contactMessage);
  }
  if (Array.isArray(messageContent.contactsArrayMessage?.contacts)) {
    rawEntries.push(...messageContent.contactsArrayMessage.contacts);
  }
  const quoted = messageContent.extendedTextMessage?.contextInfo?.quotedMessage;
  if (quoted?.contactMessage) {
    rawEntries.push(quoted.contactMessage);
  }
  if (Array.isArray(quoted?.contactsArrayMessage?.contacts)) {
    rawEntries.push(...quoted.contactsArrayMessage.contacts);
  }

  const seen = new Set();
  const parsed = [];
  for (const entry of rawEntries) {
    const c = parseVcardEntry(entry);
    if (c && !seen.has(c.phone)) {
      seen.add(c.phone);
      parsed.push(c);
    }
  }
  return parsed;
}

const LID_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Inspeciona identidade do remetente diferenciando JIDs tradicionais (@s.whatsapp.net) e modernos (@lid).
 */
function inspectCustomerIdentity(key = {}, data = {}) {
  const remoteJid = String(key.remoteJid || '').trim();
  const isLid = /@lid$/i.test(remoteJid);
  const lidDigits = isLid ? cleanJidToDigits(remoteJid) : '';

  const altCandidates = [key.remoteJidAlt, key.senderPn, data?.senderPn, data?.sender];
  let altPhone = '';
  for (const cand of altCandidates) {
    const str = String(cand || '').trim();
    if (!str || /@lid$/i.test(str) || /@g\.us$/i.test(str)) continue;
    const digits = cleanJidToDigits(str);
    if (digits.length >= 10 && digits.length <= 15) {
      altPhone = digits;
      break;
    }
  }

  if (isLid) {
    return {
      isLid: true,
      lidDigits,
      remoteJid,
      phone: altPhone || '',
      resolvedFromAlt: Boolean(altPhone)
    };
  }

  return {
    isLid: false,
    lidDigits: '',
    remoteJid,
    phone: cleanJidToDigits(remoteJid),
    resolvedFromAlt: false
  };
}

/**
 * Resolve telefone real tolerando contatos modernos @lid do WhatsApp (remoteJidAlt / senderPn).
 */
function resolveCustomerPhone(key = {}, data = {}) {
  const info = inspectCustomerIdentity(key, data);
  if (info.phone) return info.phone;
  return cleanJidToDigits(key.remoteJid);
}

class WebhookController {
  constructor() {
    this.lidGraceDelayMs = 250;
  }

  lidCacheKey(instance, lidDigits) {
    return `wa:lid:${instance}:${lidDigits}`;
  }

  async resolveLidPhoneWithCache(instance, identity, overrideCfg) {
    const cacheKey = this.lidCacheKey(instance, identity.lidDigits);

    if (identity.resolvedFromAlt && identity.phone) {
      await redis.setJson(cacheKey, { phone: identity.phone }, LID_CACHE_TTL_SECONDS);
      return identity.phone;
    }

    const cached = await redis.getJson(cacheKey);
    if (cached?.phone) {
      return String(cached.phone);
    }

    // Dá uma janela curta para o evento pareado da Evolution (que traz remoteJidAlt + pushName real)
    // chegar primeiro e reivindicar o dedup com o telefone canônico.
    if (this.lidGraceDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.lidGraceDelayMs));
    }

    const cachedAfterGrace = await redis.getJson(cacheKey);
    if (cachedAfterGrace?.phone) {
      return String(cachedAfterGrace.phone);
    }

    const lookedUp = await evolutionClient.resolveLidToPhone(instance, identity.remoteJid, overrideCfg);
    if (lookedUp) {
      await redis.setJson(cacheKey, { phone: lookedUp }, LID_CACHE_TTL_SECONDS);
      return lookedUp;
    }

    return '';
  }

  async handleEvolutionWebhook(req, res) {
    // Validação opcional de segredo do webhook quando NEOXY_WEBHOOK_SECRET estiver configurado
    const configuredSecret = (process.env.NEOXY_WEBHOOK_SECRET || '').trim();
    if (configuredSecret && configuredSecret !== 'neoxy-super-secret') {
      const provided = String(
        req.headers['x-webhook-secret'] || req.headers['apikey'] || req.query?.secret || ''
      ).trim();
      if (!timingSafeEqualStr(provided, configuredSecret)) {
        logger.warn({ ip: req.ip }, 'Webhook Evolution rejeitado: segredo inválido');
        return res.status(401).json({ received: false, error: 'Webhook não autorizado.' });
      }
    }

    const { event, instance, data } = req.body || {};

    // Responde 200 imediatamente para o gateway de mensageria
    res.status(200).json({ received: true });

    if (!event || !instance) {
      return;
    }

    try {
      await this.processEvolutionEvent(event, instance, data);
    } catch (err) {
      logger.error(
        { err: err?.message || err, event, instance },
        'Erro inesperado ao processar evento de webhook da Evolution API'
      );
    }
  }

  async processEvolutionEvent(event, instance, data) {

    const evtUpper = String(event).toUpperCase();
    logger.debug({ event: evtUpper, instance }, 'Evento de webhook recebido da Evolution API');

    const tenant = await tenantService.getTenantByWhatsAppInstance(instance);
    if (!tenant) {
      logger.warn({ instance }, 'Instância de WhatsApp não mapeada para nenhum tenant no NEO');
      return;
    }

    // Atualização de estado da conexão WhatsApp (open / connecting / close)
    if (evtUpper === 'CONNECTION_UPDATE' || evtUpper === 'CONNECTION.UPDATE') {
      const state = data?.state || data?.connection || data?.status;
      const ownerJid = data?.wuid || data?.instance?.ownerJid || '';
      const phoneNumber = ownerJid ? String(ownerJid).split('@')[0] : null;
      await whatsappSyncService
        .handleWebhookConnectionUpdate(tenant, {
          instanceName: instance,
          state,
          phoneNumber,
          profileName: data?.profileName || null
        })
        .catch((err) => logger.warn({ err: err.message }, 'Erro ao processar CONNECTION_UPDATE'));
      return;
    }

    // Atualização de QR Code em tempo real enviado pela Evolution API
    if (evtUpper === 'QRCODE_UPDATED' || evtUpper === 'QRCODE.UPDATED') {
      const qrBase64 = data?.qrcode?.base64 || data?.base64 || null;
      const qrCode = data?.qrcode?.code || data?.code || null;
      await whatsappSyncService
        .handleWebhookQrUpdate(tenant, { qrBase64, qrCode })
        .catch((err) => logger.warn({ err: err.message }, 'Erro ao processar QRCODE_UPDATED'));
      return;
    }

    if (!tenant.active) {
      logger.info({ tenantId: tenant.id }, 'Tenant inativo. Ignorando mensagem.');
      return;
    }

    // Processa novas mensagens recebidas
    if (evtUpper === 'MESSAGES_UPSERT' || evtUpper === 'MESSAGES.UPSERT') {
      const messageData = data?.message?.key ? data.message : data;
      if (!messageData) return;

      const key = messageData.key || {};
      const fromMe = key.fromMe;
      const remoteJid = key.remoteJid || '';
      const syncPrefs = whatsappSyncService.getSyncSettings(tenant).preferences;
      const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);

      // Ignora status e grupos (quando ignoreGroups ativo)
      if (
        remoteJid.includes('status@broadcast') ||
        (syncPrefs.ignoreGroups !== false && remoteJid.includes('@g.us'))
      ) {
        return;
      }

      // Se a mensagem foi enviada pelo próprio aparelho/WhatsApp Web (fromMe),
      // sincroniza na aba Conversas E pausa a IA automaticamente pelo restante do dia
      // caso não tenha sido disparada pelo próprio NEO (evita o bot interromper atendimento humano).
      if (fromMe) {
        if (key.id) {
          const sentByNeo = await redis.get(`wa:outbound:${instance}:${key.id}`).catch(() => null);
          if (sentByNeo) return;
          const isFirst = await redis.acquireDedup(`wa:dedup:${instance}:${key.id}`, 300);
          if (!isFirst) return;
        }
        const outIdentity = inspectCustomerIdentity(key, data);
        let outPhone = outIdentity.phone;
        if (outIdentity.isLid) {
          outPhone = await this.resolveLidPhoneWithCache(instance, outIdentity, overrideCfg);
        }
        if (!outPhone) return;
        const msgObj = messageData.message || {};
        // Ignora eventos internos de protocolo/reação que não representam fala humana
        if (msgObj.protocolMessage || msgObj.reactionMessage) return;
        const outText = String(
          msgObj.conversation ||
            msgObj.extendedTextMessage?.text ||
            msgObj.imageMessage?.caption ||
            msgObj.videoMessage?.caption ||
            msgObj.documentMessage?.caption ||
            (msgObj.imageMessage
              ? '[Imagem enviada pelo WhatsApp]'
              : msgObj.videoMessage
              ? '[Vídeo enviado pelo WhatsApp]'
              : msgObj.audioMessage
              ? '[Áudio enviado pelo WhatsApp]'
              : msgObj.documentMessage
              ? `[Documento: ${msgObj.documentMessage.fileName || 'arquivo'}]`
              : '')
        ).trim();
        if (!outText) return;
        const chatSessionService = require('../chat/chatSessionService');
        const timezone = tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
        messageQueueService.cancelPendingForCustomer(tenant.id, outPhone);
        await chatSessionService.appendMessage({
          tenantId: tenant.id,
          customerPhone: outPhone,
          role: 'human_agent',
          content: outText,
          metadata: { waMessageKey: key, fromPhoneApp: true }
        });
        await chatSessionService
          .pauseSessionUntilEndOfDay(tenant.id, outPhone, {
            reason: 'human_phone_reply',
            timezone
          })
          .catch(() => {});
        return;
      }

      // 1. Resolve identidade real ANTES da deduplicação Redis (evita que evento duplicado @lid sem remoteJidAlt
      // trave o dedup e descarte o evento real com @s.whatsapp.net que chega milissegundos depois).
      const identity = inspectCustomerIdentity(key, data);
      let customerPhone = identity.phone;
      if (identity.isLid) {
        customerPhone = await this.resolveLidPhoneWithCache(instance, identity, overrideCfg);
        if (!customerPhone) {
          logger.warn(
            { instance, remoteJid, messageId: key.id },
            'Evento @lid sem remoteJidAlt e sem telefone resolvível ignorado sem travar dedup'
          );
          return;
        }
      }
      if (!customerPhone) return;

      // 2. Deduplicação idempotente por messageKey.id (somente após telefone canônico resolvido)
      if (key.id) {
        const isFirst = await redis.acquireDedup(`wa:dedup:${instance}:${key.id}`, 300);
        if (!isFirst) {
          logger.debug({ instance, messageId: key.id, customerPhone }, 'Webhook duplicado ignorado via dedup Redis');
          return;
        }
      }

      const normalizedKey =
        identity.isLid && !key.remoteJidAlt
          ? { ...key, remoteJidAlt: `${customerPhone}@s.whatsapp.net` }
          : key;

      // Memoriza mapeamento telefone <-> @lid / JID canônico para "digitando..." confiável (inclusive proativo)
      void evolutionClient
        .rememberContactJids(instance, {
          phone: customerPhone,
          lidJid: identity.isLid ? identity.remoteJid : '',
          canonicalJid: /@s\.whatsapp\.net$/i.test(String(normalizedKey.remoteJidAlt || ''))
            ? normalizedKey.remoteJidAlt
            : !identity.isLid && /@s\.whatsapp\.net$/i.test(identity.remoteJid)
            ? identity.remoteJid
            : ''
        })
        .catch(() => {});

      const rawPushName = messageData.pushName || data?.pushName || null;
      const pushName =
        identity.isLid && rawPushName && cleanJidToDigits(rawPushName) === identity.lidDigits
          ? null
          : rawPushName;
      const messageContent = messageData.message || messageData;

      let text = '';
      let imagePart = null;
      let audioPart = null;
      let documentPart = null;
      const sharedContacts = extractSharedContacts(messageContent);

      if (messageContent.conversation) {
        text = messageContent.conversation;
      } else if (messageContent.extendedTextMessage?.text) {
        text = messageContent.extendedTextMessage.text;
      } else if (messageContent.imageMessage?.caption) {
        text = messageContent.imageMessage.caption;
      } else if (messageContent.documentMessage?.caption) {
        text = messageContent.documentMessage.caption;
      }

      // 1. Foto enviada pelo cliente (Visão Computacional)
      if (messageContent.imageMessage) {
        let rawBase64 =
          data?.base64 ||
          messageData?.base64 ||
          messageContent.imageMessage?.jpegThumbnail ||
          null;
        let mimeType = messageContent.imageMessage.mimetype || 'image/jpeg';

        if (!rawBase64 && key.id) {
          const fetched = await evolutionClient.getMediaBase64(instance, key, overrideCfg);
          if (fetched?.base64) {
            rawBase64 = fetched.base64;
            if (fetched.mimeType) mimeType = fetched.mimeType;
          }
        }

        if (rawBase64) {
          imagePart = {
            inlineData: {
              mimeType,
              data: stripDataUrl(rawBase64)
            }
          };
        }
      }

      // 2. Áudio / Mensagem de Voz (Compreensão Nativa via Gemini)
      if (messageContent.audioMessage) {
        let rawBase64 = data?.base64 || messageData?.base64 || null;
        let mimeType = (messageContent.audioMessage.mimetype || 'audio/ogg').split(';')[0].trim();

        if (!rawBase64 && key.id) {
          const fetched = await evolutionClient.getMediaBase64(instance, key, overrideCfg);
          if (fetched?.base64) {
            rawBase64 = fetched.base64;
            if (fetched.mimeType) mimeType = String(fetched.mimeType).split(';')[0].trim();
          }
        }

        if (rawBase64) {
          audioPart = {
            inlineData: {
              mimeType,
              data: stripDataUrl(rawBase64)
            }
          };
        }
      }

      // 3. Documento PDF / Comprovante / Boleto
      if (messageContent.documentMessage) {
        let rawBase64 = data?.base64 || messageData?.base64 || null;
        let mimeType = (messageContent.documentMessage.mimetype || 'application/pdf').split(';')[0].trim();
        const fileName = messageContent.documentMessage.fileName || 'documento.pdf';

        if (!rawBase64 && key.id) {
          const fetched = await evolutionClient.getMediaBase64(instance, key, overrideCfg);
          if (fetched?.base64) {
            rawBase64 = fetched.base64;
            if (fetched.mimeType) mimeType = String(fetched.mimeType).split(';')[0].trim();
          }
        }

        if (rawBase64) {
          documentPart = {
            fileName,
            inlineData: {
              mimeType,
              data: stripDataUrl(rawBase64)
            }
          };
        }
      }

      await messageQueueService.enqueueMessage({
        tenant,
        customerPhone,
        pushName,
        text,
        media: imagePart,
        audio: audioPart,
        document: documentPart,
        sharedContacts,
        messageKey: normalizedKey,
        instanceName: instance
      });
    }
  }
}

module.exports = new WebhookController();
module.exports.resolveCustomerPhone = resolveCustomerPhone;
module.exports.parseVcardEntry = parseVcardEntry;
module.exports.extractSharedContacts = extractSharedContacts;
