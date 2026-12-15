const Redis = require('ioredis');
const { logger } = require('../config');

class RedisClientWrapper {
  constructor() {
    this.client = null;
    this.ready = false;
    this.memCache = new Map(); // key -> { value, expiresAt }
    this.memWindows = new Map(); // key -> number[]
    this.lastErrorLogAt = 0;
    this.initStarted = false;

    this.init();
  }

  init() {
    if (this.initStarted) return;
    this.initStarted = true;

    const rawUrl = String(process.env.REDIS_URL || '').trim();
    if (!rawUrl) {
      logger.info('REDIS_URL não definida — usando fallback seguro em memória local.');
      return;
    }

    try {
      const client = new Redis(rawUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        connectTimeout: 2500,
        retryStrategy: (times) => {
          if (times > 5) return 30000;
          return Math.min(times * 500, 3000);
        }
      });

      client.on('ready', () => {
        this.ready = true;
        logger.info('Redis conectado com sucesso (cache distribuído, dedupe e anti-ban ativos).');
      });

      client.on('close', () => {
        this.ready = false;
      });

      client.on('error', (err) => {
        this.ready = false;
        const now = Date.now();
        if (now - this.lastErrorLogAt > 30000) {
          this.lastErrorLogAt = now;
          logger.warn({ err: err?.message || err }, 'Redis indisponível no momento — usando fallback em memória.');
        }
      });

      this.client = client;
      client.connect().catch(() => {
        this.ready = false;
      });
    } catch (err) {
      logger.warn({ err: err?.message || err }, 'Falha ao inicializar Redis — usando fallback em memória.');
      this.client = null;
      this.ready = false;
    }
  }

  isRedisReady() {
    return Boolean(this.client && this.ready && this.client.status === 'ready');
  }

  cleanupMemKey(key) {
    const entry = this.memCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.memCache.delete(key);
      return null;
    }
    return entry;
  }

  async getJson(key) {
    if (this.isRedisReady()) {
      try {
        const raw = await this.client.get(key);
        if (raw) return JSON.parse(raw);
      } catch {
        // Fallback para memória
      }
    }
    const entry = this.cleanupMemKey(key);
    return entry ? entry.value : null;
  }

  async setJson(key, value, ttlSeconds = 60) {
    const ttl = Math.max(1, Number(ttlSeconds) || 60);
    // Atualiza sempre memória local como cache L1 / fallback
    this.memCache.set(key, {
      value,
      expiresAt: Date.now() + ttl * 1000
    });

    if (this.isRedisReady()) {
      try {
        await this.client.set(key, JSON.stringify(value), 'EX', ttl);
      } catch {
        // Mantém fallback em memória
      }
    }
  }

  async del(key) {
    this.memCache.delete(key);
    if (this.isRedisReady()) {
      try {
        await this.client.del(key);
      } catch {
        // Ignora
      }
    }
  }

  /**
   * Deduplicação atômica por TTL (retorna true se for a primeira vez, false se duplicado).
   */
  async acquireDedup(key, ttlSeconds = 300) {
    const ttl = Math.max(5, Number(ttlSeconds) || 300);

    if (this.isRedisReady()) {
      try {
        const res = await this.client.set(key, '1', 'EX', ttl, 'NX');
        return res === 'OK';
      } catch {
        // Fallback em memória abaixo
      }
    }

    const existing = this.cleanupMemKey(key);
    if (existing) {
      return false;
    }
    this.memCache.set(key, {
      value: '1',
      expiresAt: Date.now() + ttl * 1000
    });

    // Limpeza oportunista caso cresça muito
    if (this.memCache.size > 5000) {
      const now = Date.now();
      for (const [k, v] of this.memCache.entries()) {
        if (v.expiresAt && v.expiresAt <= now) this.memCache.delete(k);
      }
    }
    return true;
  }

  /**
   * Janela deslizante distribuída para controle anti-banimento por tenant.
   */
  async recordSlidingWindow(key, windowMs = 60000, limit = 20) {
    const now = Date.now();
    const minTs = now - windowMs;

    if (this.isRedisReady()) {
      try {
        const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
        const multi = this.client.multi();
        multi.zremrangebyscore(key, 0, minTs);
        multi.zcard(key);
        multi.zrange(key, 0, 0, 'WITHSCORES');
        multi.zadd(key, now, member);
        multi.pexpire(key, windowMs + 2000);
        const results = await multi.exec();

        const currentCount = Number(results?.[1]?.[1] || 0);
        const oldestScoreRaw = results?.[2]?.[1]?.[1];
        const oldestTs = oldestScoreRaw ? Number(oldestScoreRaw) : now;
        const totalAfter = currentCount + 1;

        return {
          count: totalAfter,
          oldestTs,
          exceeded: currentCount >= limit
        };
      } catch {
        // Fallback para memória
      }
    }

    const prev = (this.memWindows.get(key) || []).filter((ts) => ts > minTs);
    const exceeded = prev.length >= limit;
    const oldestTs = prev.length > 0 ? prev[0] : now;
    prev.push(now);
    this.memWindows.set(key, prev);

    return {
      count: prev.length,
      oldestTs,
      exceeded
    };
  }

  async disconnect() {
    if (this.client) {
      try {
        await this.client.quit();
      } catch {
        try {
          this.client.disconnect();
        } catch {
          // Ignora
        }
      }
      this.ready = false;
    }
  }
}

module.exports = new RedisClientWrapper();
