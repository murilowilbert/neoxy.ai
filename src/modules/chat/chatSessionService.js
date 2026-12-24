const crypto = require('crypto');
const prisma = require('../../database/prisma');
const { logger } = require('../../config');
const realtimeBus = require('../realtime/realtimeBus');

function getBrazilianPhoneVariants(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return [String(rawPhone || '').trim()].filter(Boolean);
  const set = new Set([String(rawPhone || '').trim(), digits]);
  if (digits.startsWith('55') && digits.length === 13 && digits[4] === '9') {
    set.add(`${digits.slice(0, 4)}${digits.slice(5)}`);
  } else if (digits.startsWith('55') && digits.length === 12) {
    set.add(`${digits.slice(0, 4)}9${digits.slice(4)}`);
  }
  return Array.from(set).filter(Boolean);
}

/**
 * Retorna a chave de data local (YYYY-MM-DD) em um fuso horário IANA (padrão America/Sao_Paulo).
 */
function getCalendarDayKey(date = new Date(), timezone = 'America/Sao_Paulo') {
  const tz = timezone || 'America/Sao_Paulo';
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date instanceof Date ? date : new Date(date));
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date instanceof Date ? date : new Date(date));
  }
}

/**
 * Calcula o instante UTC exato correspondente a 23:59:59.999 do dia calendário atual
 * no fuso do estabelecimento (padrão America/Sao_Paulo), garantindo pausa somente no dia atual
 * e retorno automático à 00:00 do dia seguinte.
 */
function getEndOfDayInTimezone(timezone = 'America/Sao_Paulo', baseDate = new Date()) {
  const tz = timezone || 'America/Sao_Paulo';
  const ref = baseDate instanceof Date ? baseDate : new Date(baseDate);
  const dayKey = getCalendarDayKey(ref, tz);
  const [y, m, d] = dayKey.split('-').map(Number);

  // Calcula o offset real do fuso no dia de referência usando Intl (tolerante a qualquer fuso)
  try {
    const probeUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(probeUtc);
    const map = {};
    for (const p of parts) map[p.type] = Number(p.value);
    const localAsUtcMs = Date.UTC(map.year, map.month - 1, map.day, map.hour === 24 ? 0 : map.hour, map.minute, map.second);
    const offsetMs = localAsUtcMs - probeUtc.getTime();
    const targetLocalAsUtcMs = Date.UTC(y, m - 1, d, 23, 59, 59, 999);
    return new Date(targetLocalAsUtcMs - offsetMs);
  } catch {
    // Fallback seguro BRT (-03:00)
    return new Date(`${dayKey}T23:59:59.999-03:00`);
  }
}

class ChatSessionService {
  getBrazilianPhoneVariants(rawPhone) {
    return getBrazilianPhoneVariants(rawPhone);
  }

  getCalendarDayKey(date = new Date(), timezone = 'America/Sao_Paulo') {
    return getCalendarDayKey(date, timezone);
  }

  getEndOfDayInTimezone(timezone = 'America/Sao_Paulo', baseDate = new Date()) {
    return getEndOfDayInTimezone(timezone, baseDate);
  }

  /**
   * Resolve o telefone canônico já existente para o contato (unificando variantes 12/13 dígitos BR)
   * evitando que a mesma conversa seja dividida em duas sessões separadas.
   */
  async resolveCanonicalPhone(tenantId, customerPhone) {
    const clean = String(customerPhone || '').replace(/\D/g, '') || String(customerPhone || '').trim();
    const variants = getBrazilianPhoneVariants(clean);
    if (variants.length === 0) return clean;

    const existing = await prisma.chatSession.findFirst({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : variants[0]
      },
      orderBy: { lastInteraction: 'desc' },
      select: { customerPhone: true }
    });

    return existing?.customerPhone || clean;
  }

  async getOrCreateSession(tenantId, customerPhone, customerName = null) {
    const clean = String(customerPhone || '').replace(/\D/g, '') || String(customerPhone || '').trim();
    const variants = getBrazilianPhoneVariants(clean);
    let session = await prisma.chatSession.findFirst({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : clean
      },
      orderBy: { lastInteraction: 'desc' }
    });

    if (!session) {
      session = await prisma.chatSession.create({
        data: {
          tenantId,
          customerPhone: clean,
          customerName: customerName || null,
          state: 'IDLE',
          lastInteraction: new Date()
        }
      });
    } else if (customerName && !session.customerName) {
      session = await prisma.chatSession.update({
        where: { id: session.id },
        data: { customerName }
      });
    }

    return session;
  }

  async updateSessionState(tenantId, customerPhone, state, stateData = null) {
    const serialized =
      stateData === null || stateData === undefined
        ? null
        : typeof stateData === 'string'
        ? stateData
        : JSON.stringify(stateData);

    const clean = String(customerPhone || '').replace(/\D/g, '') || String(customerPhone || '').trim();
    const variants = getBrazilianPhoneVariants(clean);
    const existing = await prisma.chatSession.findFirst({
      where: {
        tenantId,
        customerPhone: { in: variants }
      },
      orderBy: { lastInteraction: 'desc' }
    });

    if (existing) {
      return prisma.chatSession.update({
        where: { id: existing.id },
        data: {
          state: String(state || 'IDLE'),
          stateData: serialized,
          lastInteraction: new Date()
        }
      });
    }

    return prisma.chatSession.create({
      data: {
        tenantId,
        customerPhone: clean,
        state: String(state || 'IDLE'),
        stateData: serialized,
        lastInteraction: new Date()
      }
    });
  }

  /**
   * Verifica se a sessão está pausada para atendimento humano.
   * Quando a pausa do dia anterior expira (virou o dia), reativa a sessão automaticamente para IDLE.
   */
  async isSessionPaused(session, options = {}) {
    if (!session) return false;
    const ephemeral = Boolean(options?.ephemeral);
    const now = new Date();
    if (session.pausedUntil && new Date(session.pausedUntil) > now) {
      return true;
    }

    // Também checa se existe uma sessão irmã (variante 12/13 dígitos) ativamente pausada hoje
    if (session.tenantId && session.customerPhone) {
      const variants = getBrazilianPhoneVariants(session.customerPhone);
      if (variants.length > 1) {
        const pausedSibling = await prisma.chatSession.findFirst({
          where: {
            tenantId: session.tenantId,
            customerPhone: { in: variants },
            pausedUntil: { gt: now }
          }
        });
        if (pausedSibling) return true;
      }
    }

    // Pausa expirou (virou o dia!): limpa estado HUMAN_HANDOFF automaticamente para retomar a IA
    // Em modo efêmero (simulação), nunca muta banco nem emite SSE.
    if (!ephemeral && session.id && (session.state === 'HUMAN_HANDOFF' || session.pausedUntil)) {
      let nextStateData = session.stateData || null;
      try {
        const parsed = session.stateData ? JSON.parse(session.stateData) : {};
        parsed.autoResumedAt = now.toISOString();
        parsed.resumedFromPreviousDayHandoff = true;
        nextStateData = JSON.stringify(parsed);
      } catch {
        // preserva stateData se não for JSON
      }
      await prisma.chatSession
        .update({
          where: { id: session.id },
          data: {
            state: 'IDLE',
            pausedUntil: null,
            stateData: nextStateData
          }
        })
        .catch(() => {});
      if (session.tenantId) {
        realtimeBus.emitTenantEvent(session.tenantId, 'inbox_updated', {
          customerPhone: session.customerPhone,
          autoResumed: true
        });
      }
    }

    return false;
  }

  /**
   * Pausa a IA somente até o fim do dia atual (23:59:59 no fuso do estabelecimento).
   * No dia seguinte (00:00), o bot volta a atender automaticamente se o cliente mandar nova mensagem.
   */
  async pauseSessionUntilEndOfDay(
    tenantId,
    customerPhone,
    { reason = 'human_handoff', attendantName = null, timezone = 'America/Sao_Paulo' } = {}
  ) {
    const now = new Date();
    const pausedUntil = getEndOfDayInTimezone(timezone, now);
    const session = await this.getOrCreateSession(tenantId, customerPhone);
    const variants = getBrazilianPhoneVariants(session.customerPhone);

    let parsed = {};
    if (session.stateData) {
      try {
        parsed = JSON.parse(session.stateData);
      } catch {
        parsed = {};
      }
    }
    parsed.handoffReason = reason;
    parsed.handoffAt = now.toISOString();
    parsed.handoffDay = getCalendarDayKey(now, timezone);
    parsed.pausedUntilIso = pausedUntil.toISOString();
    parsed.resumedFromPreviousDayHandoff = false;
    if (attendantName) parsed.attendantName = attendantName;
    const serialized = JSON.stringify(parsed);

    const updated = await prisma.chatSession.update({
      where: { id: session.id },
      data: {
        state: 'HUMAN_HANDOFF',
        pausedUntil,
        stateData: serialized,
        lastInteraction: now
      }
    });

    // Sincroniza eventuais sessões irmãs (variante 12/13 dígitos) para evitar vazamento de resposta da IA
    if (variants.length > 1) {
      await prisma.chatSession
        .updateMany({
          where: {
            tenantId,
            customerPhone: { in: variants },
            id: { not: session.id }
          },
          data: {
            state: 'HUMAN_HANDOFF',
            pausedUntil,
            stateData: serialized
          }
        })
        .catch(() => {});
    }

    logger.info(
      { tenantId, customerPhone: session.customerPhone, reason, pausedUntil: pausedUntil.toISOString() },
      'IA pausada até o fim do dia (atendimento humano ativo; retorno automático amanhã).'
    );
    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', {
      customerPhone: session.customerPhone,
      pausedUntil: pausedUntil.toISOString(),
      reason
    });
    return updated;
  }

  async pauseSession(tenantId, customerPhone, durationHours = null, options = {}) {
    if (options?.forceHours && Number.isFinite(Number(durationHours)) && Number(durationHours) > 0) {
      const session = await this.getOrCreateSession(tenantId, customerPhone);
      const pausedUntil = new Date(Date.now() + Number(durationHours) * 60 * 60 * 1000);
      const updated = await prisma.chatSession.update({
        where: { id: session.id },
        data: {
          state: 'HUMAN_HANDOFF',
          pausedUntil,
          lastInteraction: new Date()
        }
      });
      realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone: session.customerPhone });
      return updated;
    }

    return this.pauseSessionUntilEndOfDay(tenantId, customerPhone, {
      reason: options?.reason || 'ai_handoff',
      attendantName: options?.attendantName || null,
      timezone: options?.timezone || 'America/Sao_Paulo'
    });
  }

  async resumeSession(tenantId, customerPhone) {
    const session = await this.getOrCreateSession(tenantId, customerPhone);
    const variants = getBrazilianPhoneVariants(session.customerPhone);
    let nextStateData = null;
    if (session?.stateData) {
      try {
        const parsed = JSON.parse(session.stateData);
        parsed.sentiment = 'NEUTRAL';
        parsed.alertResolvedAt = new Date().toISOString();
        parsed.resumedAt = new Date().toISOString();
        parsed.resumedFromPreviousDayHandoff = false;
        nextStateData = JSON.stringify(parsed);
      } catch {
        nextStateData = null;
      }
    }
    const updated = await prisma.chatSession.update({
      where: { id: session.id },
      data: {
        state: 'IDLE',
        pausedUntil: null,
        stateData: nextStateData,
        lastInteraction: new Date()
      }
    });

    if (variants.length > 1) {
      await prisma.chatSession
        .updateMany({
          where: {
            tenantId,
            customerPhone: { in: variants },
            id: { not: session.id }
          },
          data: {
            state: 'IDLE',
            pausedUntil: null,
            stateData: nextStateData
          }
        })
        .catch(() => {});
    }

    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone: session.customerPhone });
    return updated;
  }

  async updateSessionSentiment(tenantId, customerPhone, { sentiment, reason = null }) {
    const existing = await this.getOrCreateSession(tenantId, customerPhone);
    let parsed = {};
    if (existing?.stateData) {
      try {
        parsed = JSON.parse(existing.stateData);
      } catch {
        parsed = {};
      }
    }
    parsed.sentiment = sentiment;
    parsed.sentimentUpdatedAt = new Date().toISOString();
    if (sentiment === 'URGENT' || sentiment === 'FRUSTRATED') {
      parsed.sentimentReason = reason || (sentiment === 'URGENT' ? 'Cliente em situação urgente' : 'Cliente demonstrou insatisfação');
      parsed.flaggedAt = new Date().toISOString();
    }
    const updated = await prisma.chatSession.update({
      where: { id: existing.id },
      data: {
        stateData: JSON.stringify(parsed)
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone: existing.customerPhone, sentiment });
    return updated;
  }

  async getRecentHistory(tenantId, customerPhone, limit = 12) {
    const variants = getBrazilianPhoneVariants(customerPhone);
    const messages = await prisma.chatMessage.findMany({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : customerPhone
      },
      orderBy: { createdAt: 'desc' },
      take: limit
    });

    return messages.reverse();
  }

  async persistChatAudio(tenant, audioPart) {
    const rawData = String(audioPart?.inlineData?.data || '').trim();
    if (!tenant?.id || !tenant?.slug || !rawData) return null;

    const cleanB64 = rawData.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
      return null;
    }

    const rawMime = String(audioPart?.inlineData?.mimeType || 'audio/ogg')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const mimeExtMap = {
      'audio/ogg': { mime: 'audio/ogg', ext: 'ogg' },
      'audio/opus': { mime: 'audio/ogg', ext: 'ogg' },
      'audio/mpeg': { mime: 'audio/mpeg', ext: 'mp3' },
      'audio/mp3': { mime: 'audio/mpeg', ext: 'mp3' },
      'audio/mp4': { mime: 'audio/mp4', ext: 'm4a' },
      'audio/x-m4a': { mime: 'audio/mp4', ext: 'm4a' },
      'audio/m4a': { mime: 'audio/mp4', ext: 'm4a' },
      'audio/webm': { mime: 'audio/webm', ext: 'webm' },
      'audio/wav': { mime: 'audio/wav', ext: 'wav' },
      'audio/aac': { mime: 'audio/aac', ext: 'aac' }
    };
    const resolved = mimeExtMap[rawMime] || { mime: 'audio/ogg', ext: 'ogg' };
    const filename = `chat-audio-${crypto.randomUUID()}.${resolved.ext}`;

    await prisma.mediaAsset.create({
      data: {
        tenantId: tenant.id,
        filename,
        mimeType: resolved.mime,
        sizeBytes: buffer.length,
        data: buffer
      }
    });

    return `/api/tenants/${tenant.slug}/chat-media/${filename}`;
  }

  async persistChatMedia(tenant, rawBase64, rawMimeType = 'application/octet-stream') {
    if (!tenant?.id || !tenant?.slug || !rawBase64) return null;
    const cleanB64 = String(rawBase64).replace(/^data:[^;]+;base64,/, '').trim();
    const buffer = Buffer.from(cleanB64, 'base64');
    if (!buffer.length || buffer.length > 15 * 1024 * 1024) {
      throw new Error('Arquivo excede o limite de 15MB ou está vazio.');
    }

    const mime = String(rawMimeType || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const extMap = {
      'image/jpeg': { ext: 'jpg', mediaType: 'image' },
      'image/jpg': { ext: 'jpg', mediaType: 'image' },
      'image/png': { ext: 'png', mediaType: 'image' },
      'image/webp': { ext: 'webp', mediaType: 'image' },
      'image/gif': { ext: 'gif', mediaType: 'image' },
      'video/mp4': { ext: 'mp4', mediaType: 'video' },
      'video/webm': { ext: 'webm', mediaType: 'video' },
      'video/quicktime': { ext: 'mov', mediaType: 'video' },
      'audio/ogg': { ext: 'ogg', mediaType: 'audio' },
      'audio/opus': { ext: 'ogg', mediaType: 'audio' },
      'audio/mpeg': { ext: 'mp3', mediaType: 'audio' },
      'audio/mp3': { ext: 'mp3', mediaType: 'audio' },
      'audio/mp4': { ext: 'm4a', mediaType: 'audio' },
      'audio/webm': { ext: 'webm', mediaType: 'audio' },
      'audio/wav': { ext: 'wav', mediaType: 'audio' },
      'application/pdf': { ext: 'pdf', mediaType: 'document' },
      'text/plain': { ext: 'txt', mediaType: 'document' },
      'text/csv': { ext: 'csv', mediaType: 'document' },
      'application/msword': { ext: 'doc', mediaType: 'document' },
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', mediaType: 'document' },
      'application/vnd.ms-excel': { ext: 'xls', mediaType: 'document' },
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: 'xlsx', mediaType: 'document' }
    };

    const resolved = extMap[mime];
    if (!resolved) {
      throw new Error(`Tipo de arquivo não permitido: ${mime}`);
    }

    const prefix = resolved.mediaType === 'audio' ? 'chat-audio' : resolved.mediaType === 'document' ? 'chat-doc' : 'chat-media';
    const filename = `${prefix}-${crypto.randomUUID()}.${resolved.ext}`;

    await prisma.mediaAsset.create({
      data: {
        tenantId: tenant.id,
        filename,
        mimeType: mime,
        sizeBytes: buffer.length,
        data: buffer
      }
    });

    return {
      url: `/api/tenants/${tenant.slug}/chat-media/${filename}`,
      mediaType: resolved.mediaType,
      mimeType: mime,
      filename
    };
  }

  async appendMessage({ tenantId, customerPhone, role, content, mediaType, mediaUrl, metadata, createdAt, silent = false }) {
    const canonicalPhone = await this.resolveCanonicalPhone(tenantId, customerPhone);
    const variants = getBrazilianPhoneVariants(canonicalPhone);
    const incomingMeta = metadata && typeof metadata === 'object' ? { ...metadata } : {};
    const msgDate = createdAt ? new Date(createdAt) : new Date();

    const stripPrefix = (txt) =>
      String(txt || '')
        .replace(/^\*[^*\n]{1,32}:\*\s*\r?\n?/, '')
        .replace(/^IA:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

    const collectWaIds = (metaObj) => {
      const set = new Set();
      if (metaObj?.waMessageKey?.id) set.add(String(metaObj.waMessageKey.id));
      if (Array.isArray(metaObj?.waMessageIds)) {
        for (const id of metaObj.waMessageIds) {
          if (id) set.add(String(id));
        }
      }
      return set;
    };

    const incomingWaIds = collectWaIds(incomingMeta);
    const incomingNorm = stripPrefix(content);
    const incomingMediaType = mediaType || null;
    const windowStart = new Date(msgDate.getTime() - 5 * 60 * 1000);
    const windowEnd = new Date(msgDate.getTime() + 5 * 60 * 1000);

    // Guarda idempotente: evita duplicação entre webhook/debounce e sync sob demanda da Evolution
    const recentMsgs = await prisma.chatMessage.findMany({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : canonicalPhone,
        createdAt: { gte: windowStart, lte: windowEnd }
      },
      orderBy: { createdAt: 'desc' },
      take: 25
    });

    let duplicate = null;
    for (const existing of recentMsgs) {
      let existingMeta = {};
      if (existing.metadata) {
        try {
          existingMeta = JSON.parse(existing.metadata);
        } catch {
          existingMeta = {};
        }
      }
      const existingWaIds = collectWaIds(existingMeta);
      let matchedByWaId = false;
      for (const id of incomingWaIds) {
        if (existingWaIds.has(id)) {
          matchedByWaId = true;
          break;
        }
      }
      if (matchedByWaId) {
        duplicate = { existing, existingMeta, existingWaIds };
        break;
      }

      const sameDirection =
        existing.role === role || (existing.role !== 'user' && role !== 'user');
      const timeDiff = Math.abs(new Date(existing.createdAt).getTime() - msgDate.getTime());
      const existingNorm = stripPrefix(existing.content);
      const sameMedia = (existing.mediaType || null) === incomingMediaType;
      if (
        sameDirection &&
        sameMedia &&
        timeDiff <= 60 * 1000 &&
        incomingNorm &&
        existingNorm &&
        existingNorm === incomingNorm
      ) {
        duplicate = { existing, existingMeta, existingWaIds };
        break;
      }
    }

    if (duplicate) {
      const { existing, existingMeta, existingWaIds } = duplicate;
      const mergedWaIds = Array.from(new Set([...existingWaIds, ...incomingWaIds]));
      const mergedMeta = {
        ...existingMeta,
        ...incomingMeta,
        ...(existingMeta?.waMessageKey?.id
          ? { waMessageKey: existingMeta.waMessageKey }
          : incomingMeta?.waMessageKey?.id
          ? { waMessageKey: incomingMeta.waMessageKey }
          : {}),
        ...(mergedWaIds.length > 0 ? { waMessageIds: mergedWaIds } : {})
      };
      const needsUpdate =
        (!existing.mediaUrl && Boolean(mediaUrl)) ||
        mergedWaIds.length > existingWaIds.size ||
        (!existingMeta?.waMessageKey?.id && Boolean(incomingMeta?.waMessageKey?.id));

      if (needsUpdate) {
        const updated = await prisma.chatMessage.update({
          where: { id: existing.id },
          data: {
            ...(mediaUrl && !existing.mediaUrl ? { mediaUrl } : {}),
            ...(Object.keys(mergedMeta).length > 0 ? { metadata: JSON.stringify(mergedMeta) } : {})
          }
        });
        return updated;
      }
      return existing;
    }

    const metadataStr = metadata ? JSON.stringify(incomingMeta) : null;

    const msg = await prisma.chatMessage.create({
      data: {
        tenantId,
        customerPhone: canonicalPhone,
        role,
        content,
        mediaType,
        mediaUrl,
        metadata: metadataStr,
        ...(createdAt ? { createdAt: msgDate } : {})
      }
    });

    const existingSession = await prisma.chatSession.findUnique({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone: canonicalPhone
        }
      },
      select: { id: true, lastInteraction: true }
    });

    if (existingSession) {
      const nextLastInteraction =
        !existingSession.lastInteraction || msgDate > new Date(existingSession.lastInteraction)
          ? msgDate
          : existingSession.lastInteraction;
      await prisma.chatSession.update({
        where: { id: existingSession.id },
        data: { lastInteraction: nextLastInteraction }
      });
    } else {
      await prisma.chatSession.create({
        data: {
          tenantId,
          customerPhone: canonicalPhone,
          lastInteraction: msgDate
        }
      });
    }

    if (!silent) {
      realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone: canonicalPhone, role });
    }
    return msg;
  }
}

module.exports = new ChatSessionService();
module.exports.getBrazilianPhoneVariants = getBrazilianPhoneVariants;
module.exports.getCalendarDayKey = getCalendarDayKey;
module.exports.getEndOfDayInTimezone = getEndOfDayInTimezone;
