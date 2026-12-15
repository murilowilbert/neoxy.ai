const { logger } = require('../../config');
const redis = require('../../database/redis');

/**
 * Camada Anti-Banimento e Ritmo Humano (HumanEntropy + Jitter + Rate Limiter).
 * Suporta janela distribuída no Redis com fallback seguro em memória.
 */
class AntiBanService {
  getConfig(tenant) {
    const cfg = tenant?.parsedSettings?.botFeatures || {};
    const adminCaps = tenant?.parsedSettings?.whatsappCapabilities || {};
    const adminAllowed = adminCaps.antiBan === undefined ? true : Boolean(adminCaps.antiBan);
    return {
      enabled: adminAllowed && cfg.antiBanEnabled !== false,
      maxMessagesPerMinute: Number(cfg.maxMessagesPerMinute || 20),
      minReadDelayMs: Number(cfg.minReadDelayMs || 1200),
      maxReadDelayMs: Number(cfg.maxReadDelayMs || 3200),
      charsPerSecond: Number(cfg.typingCharsPerSecond || 48)
    };
  }

  randomBetween(min, max) {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return Math.floor(lo + Math.random() * (hi - lo + 1));
  }

  /**
   * Calcula tempo realista de "digitando..." proporcional ao tamanho do texto + jitter humano.
   */
  computeTypingDelayMs(text, tenant) {
    const cfg = this.getConfig(tenant);
    if (!cfg.enabled) return 600;
    const len = String(text || '').length;
    const baseMs = Math.round((len / Math.max(15, cfg.charsPerSecond)) * 1000);
    const clamped = Math.min(6200, Math.max(1100, baseMs));
    const jitter = this.randomBetween(-250, 450);
    return Math.max(900, clamped + jitter);
  }

  /**
   * Tempo aleatório de leitura antes de marcar como lido (dois riscos azuis).
   */
  computeReadDelayMs(tenant) {
    const cfg = this.getConfig(tenant);
    if (!cfg.enabled) return 0;
    return this.randomBetween(cfg.minReadDelayMs, cfg.maxReadDelayMs);
  }

  /**
   * Pausa aleatória entre bolhas de texto para evitar padrão robótico fixo.
   */
  computeBubbleJitterMs(tenant) {
    const cfg = this.getConfig(tenant);
    if (!cfg.enabled) return 400;
    return this.randomBetween(700, 1650);
  }

  /**
   * Controla limite de disparos por minuto por estabelecimento (janela deslizante de 60s via Redis).
   */
  async enforceRateLimit(tenant) {
    const cfg = this.getConfig(tenant);
    if (!cfg.enabled || !tenant?.id) return { throttled: false, remaining: cfg.maxMessagesPerMinute };

    const windowMs = 60 * 1000;
    const key = `wa:antiban:${tenant.id}`;
    const win = await redis.recordSlidingWindow(key, windowMs, cfg.maxMessagesPerMinute);

    if (win.exceeded) {
      const now = Date.now();
      const waitMs = Math.min(5000, Math.max(500, windowMs - (now - win.oldestTs) + 250));
      logger.warn(
        { tenantId: tenant.id, count: win.count, waitMs },
        'Anti-Ban throttle ativado: aguardando janela segura de envio'
      );
      await this.sleep(waitMs);
    }

    return {
      throttled: Boolean(win.exceeded),
      remaining: Math.max(0, cfg.maxMessagesPerMinute - win.count)
    };
  }

  sleep(ms) {
    if (!ms || ms <= 0) return Promise.resolve();
    return new Promise((r) => setTimeout(r, ms));
  }
}

module.exports = new AntiBanService();
