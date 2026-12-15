require('dotenv').config();
if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = 'file:./neoxy.db';
}
const pino = require('pino');

const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport:
    process.env.NODE_ENV !== 'production' && !process.env.VERCEL
      ? {
          target: 'pino-pretty',
          options: { colorize: true }
        }
      : undefined
});

module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl: process.env.DATABASE_URL,
  geminiApiKey: process.env.GEMINI_API_KEY || process.env.API_KEY,
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  evolutionApi: {
    baseUrl: process.env.EVOLUTION_API_URL || 'http://localhost:8080',
    apiKey: process.env.EVOLUTION_API_KEY || 'neoxy-secret-token'
  },
  leadNotifications: {
    resendApiKey: process.env.RESEND_API_KEY || '',
    emailFrom: process.env.NEO_EMAIL_FROM || 'NEO <contato@useneo.tech>',
    adminEmail: process.env.NEO_ADMIN_EMAIL || 'contato@useneo.tech',
    adminWhatsApp: process.env.NEO_ADMIN_WHATSAPP || '5551997582102',
    whatsAppInstance: process.env.NEO_WHATSAPP_INSTANCE || '',
    webhookUrl: process.env.LEAD_WEBHOOK_URL || '',
    clientWhatsAppDelayMinMs: parseInt(process.env.LEAD_WA_DELAY_MIN_MS || '3000', 10),
    clientWhatsAppDelayMaxMs: parseInt(process.env.LEAD_WA_DELAY_MAX_MS || '5000', 10)
  },
  webhookSecret: process.env.NEOXY_WEBHOOK_SECRET || 'neoxy-super-secret',
  logger
};
