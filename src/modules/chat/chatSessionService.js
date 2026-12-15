const prisma = require('../../database/prisma');
const { logger } = require('../../config');
const realtimeBus = require('../realtime/realtimeBus');

class ChatSessionService {
  async getOrCreateSession(tenantId, customerPhone, customerName = null) {
    let session = await prisma.chatSession.findUnique({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      }
    });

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
        where: {
          tenantId_customerPhone: {
            tenantId,
            customerPhone
          }
        },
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

    return prisma.chatSession.upsert({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone
        }
      },
      update: {
        state: String(state || 'IDLE'),
        stateData: serialized,
        lastInteraction: new Date()
      },
      create: {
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
    const messages = await prisma.chatMessage.findMany({
      where: {
        tenantId,
        customerPhone
      },
      orderBy: { createdAt: 'desc' },
      take: limit
    });

    return messages.reverse();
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
