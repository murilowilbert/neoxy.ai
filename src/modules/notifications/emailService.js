/**
 * Serviço Unificado de Envio de E-mails Transacionais — NEO
 * Prioridade 1: SMTP (Hostinger / Nodemailer) na porta 465 (SSL) com fallback automático
 *               para porta 587 (STARTTLS/TLS) quando houver falha de conexão/socket/TLS.
 * Prioridade 2: Resend API (fallback opcional se SMTP não estiver configurado).
 */
const axios = require('axios');
const nodemailer = require('nodemailer');
const { email: emailCfg, leadNotifications, logger } = require('../../config');

function stripHeaderNewlines(value) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[<>"]/g, '')
    .trim();
}

function isValidEmail(raw) {
  const s = String(raw || '').trim();
  return Boolean(s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

function extractEmailAddress(fromHeader) {
  const str = String(fromHeader || '').trim();
  const match = str.match(/<([^>]+)>/);
  const addr = match ? match[1].trim() : str;
  return isValidEmail(addr) ? addr : '';
}

function getRuntimeConfig() {
  const smtpHost = String(process.env.SMTP_HOST || emailCfg?.smtpHost || 'smtp.hostinger.com').trim();
  const smtpPortRaw = process.env.SMTP_PORT ?? emailCfg?.smtpPort ?? 465;
  const smtpPort = Number.isFinite(Number(smtpPortRaw)) && Number(smtpPortRaw) > 0 ? Number(smtpPortRaw) : 465;
  const smtpSecureEnv = process.env.SMTP_SECURE;
  const smtpSecure =
    smtpSecureEnv !== undefined && smtpSecureEnv !== ''
      ? smtpSecureEnv === 'true'
      : smtpPort === 465;
  const smtpUser = String(process.env.SMTP_USER || emailCfg?.smtpUser || '').trim();
  const smtpPass = String(process.env.SMTP_PASS || emailCfg?.smtpPass || '').trim();
  const resendApiKey = String(process.env.RESEND_API_KEY || emailCfg?.resendApiKey || leadNotifications?.resendApiKey || '').trim();

  const configuredFrom = String(process.env.NEO_EMAIL_FROM || emailCfg?.emailFrom || leadNotifications?.emailFrom || '').trim();
  const senderAddress =
    extractEmailAddress(configuredFrom) ||
    (isValidEmail(smtpUser) ? smtpUser : 'noreply@useneo.tech');

  const rawFrom = configuredFrom || `NEO <${senderAddress}>`;

  return {
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    resendApiKey,
    senderAddress,
    rawFrom
  };
}

function isSmtpConfigured(cfg = getRuntimeConfig()) {
  return Boolean(cfg.smtpHost && cfg.smtpUser && cfg.smtpPass);
}

function isEmailConfigured() {
  const cfg = getRuntimeConfig();
  return isSmtpConfigured(cfg) || Boolean(cfg.resendApiKey);
}

function buildSmtpAttempts(cfg) {
  const primary = {
    port: cfg.smtpPort,
    secure: cfg.smtpPort === 465 ? true : cfg.smtpPort === 587 ? false : cfg.smtpSecure,
    requireTLS: cfg.smtpPort === 587
  };

  if (cfg.smtpPort === 465) {
    return [primary, { port: 587, secure: false, requireTLS: true }];
  }
  if (cfg.smtpPort === 587) {
    return [primary, { port: 465, secure: true, requireTLS: false }];
  }
  return [primary];
}

function isRetryableSmtpError(err) {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const responseCode = Number(err.responseCode || 0);
  // Credenciais inválidas não adiantam tentar outra porta
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return false;
  }
  return (
    code === 'ECONNECTION' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ESOCKET' ||
    code === 'EDNS' ||
    code === 'EPROTOCOL' ||
    code === 'HANDSHAKE_ERROR' ||
    /timeout|greeting|connection|socket|ssl|tls|wrong version|handshake/i.test(String(err.message || ''))
  );
}

function formatFromHeader(fromName, cfg) {
  if (fromName) {
    const cleanName = stripHeaderNewlines(fromName);
    if (cleanName) {
      return `"${cleanName}" <${cfg.senderAddress}>`;
    }
  }
  return cfg.rawFrom;
}

function defaultCreateTransport(options) {
  return nodemailer.createTransport({
    ...options,
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000
  });
}

async function sendViaSmtp(
  { to, subject, html, text, fromName, replyTo, attachments = [] },
  { cfg = getRuntimeConfig(), createTransport = defaultCreateTransport } = {}
) {
  const attempts = buildSmtpAttempts(cfg);
  const fromHeader = formatFromHeader(fromName, cfg);
  const mailOptions = {
    from: fromHeader,
    to,
    subject,
    html,
    ...(text ? { text } : {}),
    ...(replyTo && isValidEmail(replyTo) ? { replyTo: String(replyTo).trim() } : {}),
    ...(Array.isArray(attachments) && attachments.length > 0
      ? {
          attachments: attachments.map((att) => ({
            filename: att.filename,
            content: att.content,
            contentType: att.contentType || undefined,
            cid: att.cid || undefined,
            contentDisposition: att.cid ? 'inline' : 'attachment'
          }))
        }
      : {})
  };

  let lastErr = null;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    const transport = createTransport({
      host: cfg.smtpHost,
      port: attempt.port,
      secure: attempt.secure,
      ...(attempt.requireTLS ? { requireTLS: true } : {}),
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass
      }
    });

    try {
      const info = await transport.sendMail(mailOptions);
      if (i > 0) {
        logger.info(
          { host: cfg.smtpHost, port: attempt.port, mode: attempt.secure ? 'SSL' : 'STARTTLS' },
          'E-mail enviado via porta SMTP de fallback'
        );
      }
      return {
        status: 'sent',
        provider: 'smtp',
        port: attempt.port,
        mode: attempt.secure ? 'SSL' : 'STARTTLS',
        id: info?.messageId || null
      };
    } catch (err) {
      lastErr = err;
      const canRetry = i < attempts.length - 1 && isRetryableSmtpError(err);
      logger.warn(
        {
          host: cfg.smtpHost,
          port: attempt.port,
          code: err?.code || null,
          canRetry,
          err: err?.message
        },
        canRetry
          ? 'Falha na porta SMTP principal — tentando fallback TLS/STARTTLS'
          : 'Falha ao enviar e-mail via SMTP'
      );
      if (!canRetry) break;
    } finally {
      if (typeof transport.close === 'function') {
        try {
          transport.close();
        } catch {
          // ignora erro ao fechar socket
        }
      }
    }
  }

  throw lastErr || new Error('Falha ao enviar e-mail via SMTP.');
}

async function sendViaResend({ to, subject, html, text, fromName, replyTo, attachments = [] }, cfg) {
  const fromHeader = formatFromHeader(fromName, cfg);
  const payload = {
    from: fromHeader,
    to: [to],
    subject,
    html
  };
  if (text) payload.text = text;
  if (replyTo && isValidEmail(replyTo)) payload.reply_to = String(replyTo).trim();
  if (Array.isArray(attachments) && attachments.length > 0) {
    payload.attachments = attachments.map((att) => ({
      filename: att.filename,
      content: Buffer.isBuffer(att.content) ? att.content.toString('base64') : String(att.content || ''),
      ...(att.cid ? { content_id: att.cid } : {})
    }));
  }

  const response = await axios.post('https://api.resend.com/emails', payload, {
    headers: {
      Authorization: `Bearer ${cfg.resendApiKey}`,
      'Content-Type': 'application/json'
    },
    timeout: 15000
  });

  return {
    status: 'sent',
    provider: 'resend',
    id: response.data?.id || null
  };
}

/**
 * Envia um e-mail transacional com validação anti-Header-Injection.
 */
async function sendEmail(
  { to, subject, html, text = '', fromName = '', replyTo = null, attachments = [] },
  options = {}
) {
  const safeTo = String(to || '').trim();
  if (!isValidEmail(safeTo) || /[\r\n]/.test(safeTo)) {
    throw new Error('Destinatário de e-mail inválido.');
  }

  const safeSubject = String(subject || '').replace(/[\r\n]+/g, ' ').trim();
  if (!safeSubject) {
    throw new Error('Assunto do e-mail é obrigatório.');
  }

  const safeReplyTo = replyTo && isValidEmail(replyTo) && !/[\r\n]/.test(String(replyTo))
    ? String(replyTo).trim()
    : null;

  const cfg = options.cfg || getRuntimeConfig();

  if (isSmtpConfigured(cfg)) {
    return sendViaSmtp(
      { to: safeTo, subject: safeSubject, html, text, fromName, replyTo: safeReplyTo, attachments },
      { cfg, createTransport: options.createTransport }
    );
  }

  if (cfg.resendApiKey && !options.smtpOnly) {
    return sendViaResend(
      { to: safeTo, subject: safeSubject, html, text, fromName, replyTo: safeReplyTo, attachments },
      cfg
    );
  }

  return {
    status: 'skipped',
    reason: 'SMTP (SMTP_USER/SMTP_PASS) e RESEND_API_KEY não configurados'
  };
}

/**
 * Testa conectividade SMTP (465 SSL com fallback 587 STARTTLS) para diagnóstico.
 */
async function verifySmtpConnection({ cfg = getRuntimeConfig(), createTransport = defaultCreateTransport } = {}) {
  if (!isSmtpConfigured(cfg)) {
    return { ok: false, configured: false, reason: 'SMTP_USER/SMTP_PASS não configurados.' };
  }
  const attempts = buildSmtpAttempts(cfg);
  let lastErr = null;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    const transport = createTransport({
      host: cfg.smtpHost,
      port: attempt.port,
      secure: attempt.secure,
      ...(attempt.requireTLS ? { requireTLS: true } : {}),
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass
      }
    });
    try {
      await transport.verify();
      return {
        ok: true,
        configured: true,
        host: cfg.smtpHost,
        port: attempt.port,
        mode: attempt.secure ? 'SSL' : 'STARTTLS',
        user: cfg.smtpUser
      };
    } catch (err) {
      lastErr = err;
      if (i >= attempts.length - 1 || !isRetryableSmtpError(err)) break;
    } finally {
      if (typeof transport.close === 'function') {
        try {
          transport.close();
        } catch {
          // ignora
        }
      }
    }
  }
  return {
    ok: false,
    configured: true,
    host: cfg.smtpHost,
    code: lastErr?.code || null,
    reason: lastErr?.message || 'Falha ao conectar ao SMTP.'
  };
}

module.exports = {
  isEmailConfigured,
  isSmtpConfigured,
  getRuntimeConfig,
  stripHeaderNewlines,
  buildSmtpAttempts,
  isRetryableSmtpError,
  sendEmail,
  sendViaSmtp,
  verifySmtpConnection
};
