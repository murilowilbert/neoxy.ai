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

class ChatSessionService {
  async getOrCreateSession(tenantId, customerPhone, customerName = null) {
    const variants = getBrazilianPhoneVariants(customerPhone);
    let session = await prisma.chatSession.findUnique({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      }
    });

    if (!session && variants.length > 1) {
      session = await prisma.chatSession.findFirst({
        where: {
          tenantId,
          customerPhone: { in: variants }
        },
        orderBy: { lastInteraction: 'desc' }
      });
    }

    if (!session) {
      session = await prisma.chatSession.create({
        data: {
          tenantId,
          customerPhone,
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

    const variants = getBrazilianPhoneVariants(customerPhone);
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
        customerPhone,
        state: String(state || 'IDLE'),
        stateData: serialized,
        lastInteraction: new Date()
      }
    });
  }

  async isSessionPaused(session) {
    if (!session || !session.pausedUntil) return false;
    return new Date(session.pausedUntil) > new Date();
  }

  async pauseSession(tenantId, customerPhone, durationHours = 6) {
    const pausedUntil = new Date(Date.now() + durationHours * 60 * 60 * 1000);
    const updated = await prisma.chatSession.update({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      },
      data: {
        state: 'HUMAN_HANDOFF',
        pausedUntil,
        lastInteraction: new Date()
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone });
    return updated;
  }

  async resumeSession(tenantId, customerPhone) {
    const existing = await prisma.chatSession.findUnique({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      }
    });
    let nextStateData = null;
    if (existing?.stateData) {
      try {
        const parsed = JSON.parse(existing.stateData);
        parsed.sentiment = 'NEUTRAL';
        parsed.alertResolvedAt = new Date().toISOString();
        nextStateData = JSON.stringify(parsed);
      } catch {
        nextStateData = null;
      }
    }
    const updated = await prisma.chatSession.update({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      },
      data: {
        state: 'IDLE',
        pausedUntil: null,
        stateData: nextStateData,
        lastInteraction: new Date()
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone });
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
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      },
      data: {
        stateData: JSON.stringify(parsed)
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone, sentiment });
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

  async appendMessage({ tenantId, customerPhone, role, content, mediaType, mediaUrl, metadata }) {
    const metadataStr = metadata ? JSON.stringify(metadata) : null;

    const msg = await prisma.chatMessage.create({
      data: {
        tenantId,
        customerPhone,
        role,
        content,
        mediaType,
        mediaUrl,
        metadata: metadataStr
      }
    });

    await prisma.chatSession.upsert({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      },
      update: { lastInteraction: new Date() },
      create: {
        tenantId,
        customerPhone,
        lastInteraction: new Date()
      }
    });

    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { customerPhone, role });
    return msg;
  }
}

module.exports = new ChatSessionService();
