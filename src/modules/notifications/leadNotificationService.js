const axios = require('axios');
const { leadNotifications, logger } = require('../../config');
const prisma = require('../../database/prisma');
const evolutionClient = require('../whatsapp/evolutionClient');
const { assertSafePublicUrl } = require('../../middleware/security');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Remove espaços, parênteses, traços e símbolos do número e garante o DDI 55 (Brasil).
 * Ex: "(51) 99999-9999" -> "5551999999999"
 *     "+55 51 99999-9999" -> "5551999999999"
 */
function sanitizeWhatsAppBr(rawPhone) {
  let digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  // Remove zero inicial de discagem longa distância (ex: 051999999999)
  if (digits.startsWith('0') && digits.length >= 11 && digits.length <= 12) {
    digits = digits.slice(1);
  }
  // Garante DDI 55 para números brasileiros (10 ou 11 dígitos)
  if (!digits.startsWith('55') && (digits.length === 10 || digits.length === 11)) {
    digits = `55${digits}`;
  }
  return digits;
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatServicesList(interests = [], otherInterest = null) {
  const list = Array.isArray(interests)
    ? interests.map((s) => String(s || '').trim()).filter(Boolean)
    : [];
  const base = list.join(', ');
  if (otherInterest && String(otherInterest).trim()) {
    return base ? `${base} (${String(otherInterest).trim()})` : String(otherInterest).trim();
  }
  return base || 'Solução digital personalizada';
}

function getFirstName(fullName) {
  const clean = String(fullName || '').trim();
  if (!clean) return 'tudo bem';
  return clean.split(/\s+/)[0];
}

/**
 * 1) Modelo WhatsApp para o Cliente (curto, humano e conversacional)
 */
function buildClientWhatsAppText(lead) {
  const firstName = getFirstName(lead.name);
  const servicesLabel = formatServicesList(lead.interests, lead.otherInterest);
  return [
    `Olá, ${firstName}! Tudo bem?`,
    '',
    `Recebemos a sua solicitação de projeto para ${servicesLabel} aqui na NEO.`,
    '',
    'Já estou analisando as informações que você enviou e em breve entro em contato por aqui mesmo para conversarmos sobre os próximos passos. Se quiser já adiantar alguma referência ou dúvida, pode mandar aqui!'
  ].join('\n');
}

/**
 * 2) Modelo WhatsApp para o Admin (Você)
 */
function buildAdminWhatsAppText(lead) {
  const waDigits = sanitizeWhatsAppBr(lead.phone);
  const companyLabel = lead.company && String(lead.company).trim() ? String(lead.company).trim() : 'Não informado';
  const urgencyLabel = lead.urgency && String(lead.urgency).trim() ? String(lead.urgency).trim() : 'Não informado';
  const messageLabel = lead.message && String(lead.message).trim() ? String(lead.message).trim() : 'Não informado';
  const servicesLabel = formatServicesList(lead.interests, lead.otherInterest);

  return [
    '🚀 Novo Lead no Site!',
    '',
    `Nome: ${lead.name}`,
    `Empresa / Instagram: ${companyLabel}`,
    `Nicho: ${lead.niche}`,
    `Soluções: ${servicesLabel}`,
    `Prazo: ${urgencyLabel}`,
    `Objetivo: ${messageLabel}`,
    `E-mail: ${lead.email}`,
    '',
    `Chamar no WhatsApp: https://wa.me/${waDigits}`
  ].join('\n');
}

/**
 * 3) E-mail HTML limpo com identidade visual NEO para o Cliente
 */
function buildClientEmailPayload(lead) {
  const firstName = escapeHtml(getFirstName(lead.name));
  const nicheHtml = escapeHtml(lead.niche);
  const servicesHtml = escapeHtml(formatServicesList(lead.interests, lead.otherInterest));
  const urgencyHtml = escapeHtml(lead.urgency || 'A combinar');
  const messageHtml = lead.message
    ? escapeHtml(lead.message).replace(/\n/g, '<br/>')
    : '<span style="color:#71717A;">Nenhuma observação adicional informada.</span>';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background-color:#F6F6F4;font-family:'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0A0A0B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#0A0A0B;padding:24px 28px;">
        <div style="font-size:18px;font-weight:800;letter-spacing:0.12em;color:#FFFFFF;">NEO <span style="color:#D4FF00;">·</span></div>
        <div style="font-size:12px;color:#A1A1AA;margin-top:4px;">Soluções Digitais &amp; Inteligência Artificial</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0A0A0B;">Olá, ${firstName}! Recebemos sua solicitação.</h1>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#52525B;">
          Obrigado por entrar em contato com a NEO. Nossa equipe já recebeu os detalhes do seu projeto e retornará em até <strong>24h úteis</strong> pelo WhatsApp ou por este e-mail.
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F6F4;border:1px solid #E4E4E7;border-radius:12px;margin-bottom:20px;">
          <tr>
            <td style="padding:16px 18px;font-size:13px;line-height:1.6;">
              <div style="margin-bottom:8px;"><strong style="color:#0A0A0B;">Nicho:</strong> <span style="color:#3F3F46;">${nicheHtml}</span></div>
              <div style="margin-bottom:8px;"><strong style="color:#0A0A0B;">Soluções:</strong> <span style="color:#3F3F46;">${servicesHtml}</span></div>
              <div style="margin-bottom:8px;"><strong style="color:#0A0A0B;">Prazo desejado:</strong> <span style="color:#3F3F46;">${urgencyHtml}</span></div>
              <div><strong style="color:#0A0A0B;">Resumo / Objetivo:</strong><br/><span style="color:#3F3F46;">${messageHtml}</span></div>
            </td>
          </tr>
        </table>

        <p style="margin:0;font-size:12px;line-height:1.5;color:#71717A;">
          Se quiser adiantar alguma referência, basta responder diretamente a este e-mail.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 28px;border-top:1px solid #E4E4E7;font-size:11px;color:#71717A;">
        NEO · useneo.tech · contato@useneo.tech
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: 'Recebemos sua solicitação de projeto — NEO',
    html
  };
}

/**
 * 4) E-mail HTML estruturado para o Admin (Você)
 */
function buildAdminEmailPayload(lead) {
  const primaryService =
    (Array.isArray(lead.interests) && lead.interests[0]) || lead.otherInterest || 'Projeto';
  const waDigits = sanitizeWhatsAppBr(lead.phone);
  const waLink = `https://wa.me/${waDigits}`;

  const nameHtml = escapeHtml(lead.name);
  const companyHtml = escapeHtml(lead.company || 'Não informado');
  const nicheHtml = escapeHtml(lead.niche);
  const servicesHtml = escapeHtml(formatServicesList(lead.interests, lead.otherInterest));
  const urgencyHtml = escapeHtml(lead.urgency || 'Não informado');
  const emailHtml = escapeHtml(lead.email);
  const phoneHtml = escapeHtml(lead.phone);
  const messageHtml = lead.message
    ? escapeHtml(lead.message).replace(/\n/g, '<br/>')
    : 'Não informado';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px;background-color:#F6F6F4;font-family:'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0A0A0B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#0A0A0B;padding:20px 28px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#D4FF00;">Novo Lead · Solicitar Projeto</div>
        <div style="font-size:18px;font-weight:700;color:#FFFFFF;margin-top:4px;">${nameHtml}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 28px;font-size:13.5px;line-height:1.65;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
          <tr><td style="padding:6px 0;color:#71717A;width:155px;">Nome</td><td style="padding:6px 0;font-weight:600;color:#0A0A0B;">${nameHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">Empresa / Instagram</td><td style="padding:6px 0;font-weight:600;color:#0A0A0B;">${companyHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">Nicho</td><td style="padding:6px 0;color:#0A0A0B;">${nicheHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">Soluções</td><td style="padding:6px 0;font-weight:600;color:#0A0A0B;">${servicesHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">Prazo</td><td style="padding:6px 0;font-weight:600;color:#0A0A0B;">${urgencyHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">WhatsApp</td><td style="padding:6px 0;color:#0A0A0B;">${phoneHtml}</td></tr>
          <tr><td style="padding:6px 0;color:#71717A;">E-mail</td><td style="padding:6px 0;color:#0A0A0B;">${emailHtml}</td></tr>
        </table>

        <div style="margin-top:16px;padding:14px 16px;background:#F6F6F4;border:1px solid #E4E4E7;border-radius:12px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;color:#71717A;margin-bottom:6px;">Objetivo / Mensagem</div>
          <div style="color:#27272A;">${messageHtml}</div>
        </div>

        <div style="margin-top:22px;">
          <a href="${waLink}" style="display:inline-block;padding:12px 22px;background:#D4FF00;color:#0A0A0B;font-weight:700;font-size:13px;text-decoration:none;border-radius:999px;">
            Chamar no WhatsApp →
          </a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `[Novo Projeto] ${lead.name} — ${primaryService}`,
    html
  };
}

async function resolveWhatsAppInstanceName() {
  const configured = String(process.env.NEO_WHATSAPP_INSTANCE || leadNotifications.whatsAppInstance || '').trim();
  if (configured) return configured;
  try {
    const activeSession = await prisma.tenantWhatsAppSession.findFirst({
      where: { status: 'CONNECTED' },
      orderBy: { updatedAt: 'desc' },
      select: { instanceName: true }
    });
    return activeSession?.instanceName || '';
  } catch {
    return '';
  }
}

async function sendResendEmail({ to, subject, html, replyTo = null }) {
  const apiKey = String(process.env.RESEND_API_KEY || leadNotifications.resendApiKey || '').trim();
  if (!apiKey) {
    return { status: 'skipped', reason: 'RESEND_API_KEY não configurada' };
  }
  const from = String(process.env.NEO_EMAIL_FROM || leadNotifications.emailFrom || 'NEO <contato@useneo.tech>').trim();
  const payload = {
    from,
    to: [to],
    subject,
    html
  };
  if (replyTo) {
    payload.reply_to = replyTo;
  }

  const response = await axios.post('https://api.resend.com/emails', payload, {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    timeout: 12000
  });
  return { status: 'sent', id: response.data?.id || null };
}

async function sendClientWhatsApp(lead, instanceName, options = {}) {
  const clientNumber = sanitizeWhatsAppBr(lead.phone);
  if (!instanceName) {
    return { status: 'skipped', reason: 'Nenhuma instância WhatsApp conectada configurada' };
  }
  if (!clientNumber || clientNumber.length < 12) {
    return { status: 'skipped', reason: 'Número do cliente inválido para WhatsApp' };
  }

  // Proteção anti-bloqueio: delay humanizado de 3 a 5 segundos antes de enviar ao cliente
  const minDelay = Number.isFinite(options.delayMinMs)
    ? options.delayMinMs
    : Math.max(0, leadNotifications.clientWhatsAppDelayMinMs);
  const maxDelay = Number.isFinite(options.delayMaxMs)
    ? options.delayMaxMs
    : Math.max(minDelay, leadNotifications.clientWhatsAppDelayMaxMs);
  const waitMs =
    maxDelay > minDelay
      ? Math.floor(minDelay + Math.random() * (maxDelay - minDelay))
      : minDelay;

  if (waitMs > 0) {
    await evolutionClient.sendPresence(instanceName, clientNumber, 'composing', waitMs).catch(() => {});
    await sleep(waitMs);
  }

  const text = buildClientWhatsAppText(lead);
  const sent = await evolutionClient.sendTextMessage(instanceName, clientNumber, text);
  if (!sent) {
    throw new Error('Evolution API indisponível ao enviar WhatsApp para o cliente');
  }
  return { status: 'sent', to: clientNumber, delayMs: waitMs };
}

async function sendAdminWhatsApp(lead, instanceName) {
  const adminNumber = sanitizeWhatsAppBr(
    process.env.NEO_ADMIN_WHATSAPP || leadNotifications.adminWhatsApp || ''
  );
  if (!instanceName) {
    return { status: 'skipped', reason: 'Nenhuma instância WhatsApp conectada configurada' };
  }
  if (!adminNumber || adminNumber.length < 12) {
    return { status: 'skipped', reason: 'NEO_ADMIN_WHATSAPP não configurado' };
  }

  const text = buildAdminWhatsAppText(lead);
  const sent = await evolutionClient.sendTextMessage(instanceName, adminNumber, text);
  if (!sent) {
    throw new Error('Evolution API indisponível ao enviar WhatsApp para o admin');
  }
  return { status: 'sent', to: adminNumber };
}

async function sendExternalWebhookIfConfigured(lead) {
  const webhookUrl = String(process.env.LEAD_WEBHOOK_URL || leadNotifications.webhookUrl || '').trim();
  if (!webhookUrl) {
    return { status: 'skipped', reason: 'LEAD_WEBHOOK_URL não configurada' };
  }

  // Validação anti-SSRF obrigatória (OWASP)
  await assertSafePublicUrl(webhookUrl);

  const clientWhatsApp = sanitizeWhatsAppBr(lead.phone);
  await axios.post(
    webhookUrl,
    {
      event: 'neo.service_lead.created',
      lead: {
        id: lead.id,
        name: lead.name,
        company: lead.company || null,
        niche: lead.niche,
        interests: lead.interests,
        otherInterest: lead.otherInterest || null,
        urgency: lead.urgency || null,
        phone: lead.phone,
        whatsappDigits: clientWhatsApp,
        whatsappLink: `https://wa.me/${clientWhatsApp}`,
        email: lead.email,
        message: lead.message || null,
        createdAt: lead.createdAt
      }
    },
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: 10000
    }
  );
  return { status: 'sent', url: webhookUrl };
}

/**
 * Dispara as 4 notificações (WhatsApp Cliente, WhatsApp Admin, E-mail Cliente, E-mail Admin)
 * + Webhook externo opcional (n8n / Make) em paralelo via Promise.allSettled.
 * Nunca lança exceção nem bloqueia o retorno da confirmação ao usuário.
 */
async function dispatchLeadNotifications(lead, options = {}) {
  const dryRun =
    options.dryRun === true ||
    String(process.env.LEAD_NOTIFICATIONS_DRY_RUN || '').toLowerCase() === 'true';

  const normalizedLead = {
    ...lead,
    interests: Array.isArray(lead.interests) ? lead.interests : []
  };

  if (dryRun) {
    return {
      dryRun: true,
      whatsappClient: { status: 'dry_run', to: sanitizeWhatsAppBr(normalizedLead.phone), text: buildClientWhatsAppText(normalizedLead) },
      whatsappAdmin: { status: 'dry_run', text: buildAdminWhatsAppText(normalizedLead) },
      emailClient: { status: 'dry_run', to: normalizedLead.email, ...buildClientEmailPayload(normalizedLead) },
      emailAdmin: { status: 'dry_run', to: process.env.NEO_ADMIN_EMAIL || leadNotifications.adminEmail, ...buildAdminEmailPayload(normalizedLead) }
    };
  }

  const instanceName = await resolveWhatsAppInstanceName();
  const adminEmail = String(
    process.env.NEO_ADMIN_EMAIL || leadNotifications.adminEmail || 'contato@useneo.tech'
  ).trim();
  const clientEmailPayload = buildClientEmailPayload(normalizedLead);
  const adminEmailPayload = buildAdminEmailPayload(normalizedLead);

  const tasks = [
    sendClientWhatsApp(normalizedLead, instanceName, options),
    sendAdminWhatsApp(normalizedLead, instanceName),
    sendResendEmail({
      to: normalizedLead.email,
      subject: clientEmailPayload.subject,
      html: clientEmailPayload.html
    }),
    sendResendEmail({
      to: adminEmail,
      subject: adminEmailPayload.subject,
      html: adminEmailPayload.html,
      replyTo: normalizedLead.email
    }),
    sendExternalWebhookIfConfigured(normalizedLead)
  ];

  const settled = await Promise.allSettled(tasks);
  const channelNames = ['whatsappClient', 'whatsappAdmin', 'emailClient', 'emailAdmin', 'externalWebhook'];
  const summary = {};

  settled.forEach((result, idx) => {
    const channel = channelNames[idx];
    if (result.status === 'fulfilled') {
      summary[channel] = result.value;
    } else {
      summary[channel] = {
        status: 'failed',
        error: result.reason?.message || String(result.reason || 'Erro desconhecido')
      };
      logger.warn(
        { leadId: normalizedLead.id, channel, err: summary[channel].error },
        'Falha isolada em notificação automática de lead (lead já salvo com segurança)'
      );
    }
  });

  return summary;
}

module.exports = {
  sanitizeWhatsAppBr,
  escapeHtml,
  buildClientWhatsAppText,
  buildAdminWhatsAppText,
  buildClientEmailPayload,
  buildAdminEmailPayload,
  dispatchLeadNotifications
};
