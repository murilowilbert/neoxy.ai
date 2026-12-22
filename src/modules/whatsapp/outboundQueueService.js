const { logger } = require('../../config');
const antiBanService = require('./antiBanService');

/**
 * Fila Anti-Spam serializada por estabelecimento (tenantId) para disparos proativos
 * de Cobranças e Confirmações de Agenda no WhatsApp.
 *
 * Regras de proteção:
 * - Apenas 1 envio proativo por vez por instância WhatsApp (evita rajadas simultâneas).
 * - Deduplicação por jobKey (ex: "billing:<id>", "agenda:<id>").
 * - Espaçamento aleatório humanizado entre contatos (padrão 25s–55s).
 * - Micro-pausa maior (2–3 min) a cada 10 envios consecutivos.
 * - Teto seguro de envios proativos por hora por tenant (padrão 40/h).
 * - Janela diurna (08h–20h no fuso do tenant) apenas para disparos automáticos.
 */
class OutboundQueueService {
  constructor(defaults = {}) {
    this.states = new Map(); // tenantId -> { queue: [], running: false, jobKeys: Set, sentInBatch: 0, recentTimestamps: [], lastSentAt: 0 }
    this.defaults = {
      minDelayMs: defaults.minDelayMs ?? 25_000,
      maxDelayMs: defaults.maxDelayMs ?? 55_000,
      batchSize: defaults.batchSize ?? 10,
      batchPauseMinMs: defaults.batchPauseMinMs ?? 120_000,
      batchPauseMaxMs: defaults.batchPauseMaxMs ?? 180_000,
      maxPerHour: defaults.maxPerHour ?? 40,
      quietStartHour: defaults.quietStartHour ?? 8,
      quietEndHour: defaults.quietEndHour ?? 20
    };
  }

  getTenantConfig(tenant) {
    const botCfg = tenant?.parsedSettings?.botFeatures || {};
    const minDelayMs = Number.isFinite(Number(botCfg.outboundMinDelayMs))
      ? Math.max(0, Number(botCfg.outboundMinDelayMs))
      : this.defaults.minDelayMs;
    const maxDelayMs = Number.isFinite(Number(botCfg.outboundMaxDelayMs))
      ? Math.max(minDelayMs, Number(botCfg.outboundMaxDelayMs))
      : Math.max(minDelayMs, this.defaults.maxDelayMs);

    return {
      minDelayMs,
      maxDelayMs,
      batchSize: Math.max(1, Number(botCfg.outboundBatchSize || this.defaults.batchSize)),
      batchPauseMinMs: Number.isFinite(Number(botCfg.outboundBatchPauseMinMs))
        ? Math.max(0, Number(botCfg.outboundBatchPauseMinMs))
        : this.defaults.batchPauseMinMs,
      batchPauseMaxMs: Number.isFinite(Number(botCfg.outboundBatchPauseMaxMs))
        ? Math.max(0, Number(botCfg.outboundBatchPauseMaxMs))
        : this.defaults.batchPauseMaxMs,
      maxPerHour: Math.max(1, Number(botCfg.outboundMaxPerHour || this.defaults.maxPerHour)),
      quietStartHour: this.defaults.quietStartHour,
      quietEndHour: this.defaults.quietEndHour,
      timezone: tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo'
    };
  }

  getOrCreateState(tenantId) {
    let state = this.states.get(tenantId);
    if (!state) {
      state = {
        queue: [],
        running: false,
        jobKeys: new Set(),
        sentInBatch: 0,
        recentTimestamps: [],
        lastSentAt: 0,
        completedCount: 0,
        failedCount: 0
      };
      this.states.set(tenantId, state);
    }
    return state;
  }

  getHourInTimezone(timezone = 'America/Sao_Paulo', now = new Date()) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        hour: '2-digit',
        hour12: false
      }).formatToParts(now);
      const hStr = parts.find((p) => p.type === 'hour')?.value || '12';
      const h = Number(hStr);
      return h === 24 ? 0 : h;
    } catch {
      return now.getHours();
    }
  }

  randomBetween(min, max) {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return Math.floor(lo + Math.random() * (hi - lo + 1));
  }

  isWithinQuietWindow(cfg, now = new Date()) {
    const hour = this.getHourInTimezone(cfg.timezone, now);
    return hour >= cfg.quietStartHour && hour < cfg.quietEndHour;
  }

  /**
   * Enfileira um disparo proativo garantindo espaçamento seguro entre contatos.
   */
  async enqueue(tenant, { jobKey, category = 'general', isAutomatic = false, run, immediate = false, overrideConfig = null }) {
    if (!tenant?.id || typeof run !== 'function') {
      throw new Error('Configuração inválida para a fila segura de envio.');
    }

    if (immediate) {
      const result = await run();
      return { queued: false, executed: true, jobKey, result };
    }

    const cfg = overrideConfig ? { ...this.getTenantConfig(tenant), ...overrideConfig } : this.getTenantConfig(tenant);

    // Disparos automáticos respeitam janela comercial diurna (08h–20h BRT)
    if (isAutomatic && !this.isWithinQuietWindow(cfg)) {
      logger.info(
        { tenantId: tenant.id, jobKey, category, timezone: cfg.timezone },
        'Disparo automático adiado: fora da janela diurna (08h–20h).'
      );
      return { queued: false, skippedQuietHours: true, jobKey };
    }

    const state = this.getOrCreateState(tenant.id);
    const key = jobKey || `${category}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;

    if (state.jobKeys.has(key)) {
      return {
        queued: false,
        deduplicated: true,
        jobKey: key,
        queueLength: state.queue.length
      };
    }

    state.jobKeys.add(key);
    const job = {
      jobKey: key,
      category,
      isAutomatic,
      tenant,
      cfg,
      run,
      enqueuedAt: Date.now()
    };
    state.queue.push(job);

    const avgDelaySec = Math.round((cfg.minDelayMs + cfg.maxDelayMs) / 2000);
    const estimatedWaitSeconds = Math.max(0, (state.queue.length - 1) * avgDelaySec);

    if (!state.running) {
      void this.drain(tenant.id);
    }

    return {
      queued: true,
      jobKey: key,
      queueLength: state.queue.length,
      estimatedWaitSeconds
    };
  }

  async drain(tenantId) {
    const state = this.getOrCreateState(tenantId);
    if (state.running) return;
    state.running = true;

    try {
      while (state.queue.length > 0) {
        const job = state.queue.shift();
        const cfg = job.cfg || this.getTenantConfig(job.tenant);

        // Limpa janela horária deslizante (últimos 60 min)
        const now = Date.now();
        state.recentTimestamps = state.recentTimestamps.filter((ts) => now - ts < 60 * 60 * 1000);

        // Se atingiu o teto horário, aguarda a liberação da vaga mais antiga (máx 10s se em teste curto)
        if (state.recentTimestamps.length >= cfg.maxPerHour) {
          const oldest = state.recentTimestamps[0];
          const waitMs = Math.max(1000, oldest + 60 * 60 * 1000 - now + 1000);
          logger.warn(
            { tenantId, count: state.recentTimestamps.length, waitMs },
            'Fila Anti-Spam: teto horário atingido, aguardando janela segura.'
          );
          await antiBanService.sleep(waitMs);
        }

        // Espaçamento humanizado antes do próximo contato (apenas se já houve envio recente nesta fila)
        if (state.lastSentAt > 0) {
          let delayMs = this.randomBetween(cfg.minDelayMs, cfg.maxDelayMs);
          if (state.sentInBatch >= cfg.batchSize) {
            const batchPause = this.randomBetween(cfg.batchPauseMinMs, cfg.batchPauseMaxMs);
            delayMs = Math.max(delayMs, batchPause);
            state.sentInBatch = 0;
            logger.info(
              { tenantId, category: job.category, pauseMs: delayMs },
              'Fila Anti-Spam: pausa de lote concluída (cadência segura).'
            );
          }
          const elapsed = Date.now() - state.lastSentAt;
          const remaining = delayMs - elapsed;
          if (remaining > 0) {
            await antiBanService.sleep(remaining);
          }
        }

        try {
          if (!job.isAutomatic || this.isWithinQuietWindow(cfg)) {
            await antiBanService.enforceRateLimit(job.tenant).catch(() => {});
            await job.run();
            state.completedCount += 1;
            state.sentInBatch += 1;
            state.lastSentAt = Date.now();
            state.recentTimestamps.push(state.lastSentAt);
          } else {
            logger.info({ tenantId, jobKey: job.jobKey }, 'Job automático ignorado: entrou fora da janela 08h–20h.');
          }
        } catch (err) {
          state.failedCount += 1;
          logger.warn(
            { err: err?.message, tenantId, jobKey: job.jobKey, category: job.category },
            'Falha isolada em job da fila anti-spam (fila continua normalmente).'
          );
        } finally {
          state.jobKeys.delete(job.jobKey);
        }
      }
    } finally {
      state.running = false;
    }
  }

  getQueueStats(tenantId) {
    const state = this.states.get(tenantId);
    if (!state) {
      return {
        running: false,
        pendingCount: 0,
        completedCount: 0,
        failedCount: 0,
        sentLastHour: 0,
        pendingKeys: []
      };
    }
    const now = Date.now();
    const sentLastHour = state.recentTimestamps.filter((ts) => now - ts < 60 * 60 * 1000).length;
    return {
      running: state.running,
      pendingCount: state.queue.length,
      completedCount: state.completedCount,
      failedCount: state.failedCount,
      sentLastHour,
      pendingKeys: Array.from(state.jobKeys)
    };
  }

  clearForTests(tenantId = null) {
    if (tenantId) {
      this.states.delete(tenantId);
    } else {
      this.states.clear();
    }
  }
}

module.exports = new OutboundQueueService();
module.exports.OutboundQueueService = OutboundQueueService;
