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
  email: {
    smtpHost: process.env.SMTP_HOST || 'smtp.hostinger.com',
    smtpPort: parseInt(process.env.SMTP_PORT || '465', 10),
    smtpSecure: process.env.SMTP_SECURE !== undefined && process.env.SMTP_SECURE !== ''
      ? process.env.SMTP_SECURE === 'true'
      : undefined,
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    emailFrom:
      process.env.NEO_EMAIL_FROM ||
      (process.env.SMTP_USER ? `NEO <${process.env.SMTP_USER}>` : 'NEO <noreply@useneo.tech>'),
    publicBaseUrl: String(process.env.PUBLIC_BASE_URL || 'https://useneo.tech').replace(/\/+$/, ''),
    resendApiKey: process.env.RESEND_API_KEY || ''
  },
  leadNotifications: {
    resendApiKey: process.env.RESEND_API_KEY || '',
    emailFrom:
      process.env.NEO_EMAIL_FROM ||
      (process.env.SMTP_USER ? `NEO <${process.env.SMTP_USER}>` : 'NEO <noreply@useneo.tech>'),
    adminEmail: process.env.NEO_ADMIN_EMAIL || 'contato@useneo.tech',
    adminWhatsApp: process.env.NEO_ADMIN_WHATSAPP || '5551997582102',
    whatsAppInstance: process.env.NEO_WHATSAPP_INSTANCE || '',
    webhookUrl: process.env.LEAD_WEBHOOK_URL || '',
    clientWhatsAppDelayMinMs: parseInt(process.env.LEAD_WA_DELAY_MIN_MS || '3000', 10),
    clientWhatsAppDelayMaxMs: parseInt(process.env.LEAD_WA_DELAY_MAX_MS || '5000', 10)
  },
  webhookSecret: process.env.NEOXY_WEBHOOK_SECRET || 'neoxy-super-secret',
  superAdmin: {
    email: String(process.env.SUPER_ADMIN_EMAIL || 'admin@neoxy.ai').trim().toLowerCase(),
    passwordHash: String(process.env.SUPER_ADMIN_PASSWORD_HASH || '').trim(),
    password: String(process.env.SUPER_ADMIN_PASSWORD || ''),
    jwtSecret: String(process.env.SUPER_ADMIN_JWT_SECRET || '').trim()
  },
  prospecting: {
    scraperUrl: String(process.env.PROSPECTING_SCRAPER_URL || '').replace(/\/+$/, ''),
    scraperTimeoutMs: parseInt(process.env.PROSPECTING_SCRAPER_TIMEOUT_MS || '180000', 10),
    maxResultsPerSearch: Math.min(
      120,
      Math.max(5, parseInt(process.env.PROSPECTING_MAX_RESULTS_PER_SEARCH || '60', 10))
    ),
    scraperApiKey: process.env.PROSPECTING_SCRAPER_API_KEY || ''
  },
  logger
};
