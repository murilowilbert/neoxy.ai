/**
 * Template HTML Multi-Tenant de E-mails Transacionais — NEO
 * Compatível com Gmail, Outlook, Apple Mail e mobile (layout em tabelas com CSS inline).
 * Suporta logo real da empresa via anexo inline (cid:company-logo), aviso explícito de
 * mensagem automática e direcionamento direto para o e-mail oficial da empresa responsável.
 */
const fs = require('fs');
const path = require('path');
const prisma = require('../../database/prisma');
const { email: emailCfg, leadNotifications } = require('../../config');

const TENANT_ASSETS_DIR = path.join(__dirname, '..', '..', 'assets', 'tenants');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHref(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^(https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  return '';
}

function isValidEmail(raw) {
  const s = String(raw || '').trim();
  return Boolean(s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
}

function getTenantInitials(name) {
  const parts = String(name || 'NEO')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'N';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Resolve o e-mail oficial de atendimento da empresa responsável:
 *  1. storeInfo.contactEmail / storeInfo.email
 *  2. Primeiro TenantMember (OWNER/ADMIN) da empresa
 *  3. Fallback NEO_ADMIN_EMAIL
 */
async function resolveTenantContactEmail(tenant) {
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const directCandidate = String(storeInfo.contactEmail || storeInfo.email || '').trim();
  if (isValidEmail(directCandidate)) return directCandidate;

  if (tenant?.id) {
    try {
      const ownerMember = await prisma.tenantMember.findFirst({
        where: {
          tenantId: tenant.id,
          role: { in: ['OWNER', 'ADMIN'] }
        },
        include: { user: { select: { email: true } } },
        orderBy: { createdAt: 'asc' }
      });
      const memberEmail = String(ownerMember?.user?.email || '').trim();
      if (isValidEmail(memberEmail)) return memberEmail;
    } catch {
      // ignora e usa fallback abaixo
    }
  }

  return String(process.env.NEO_ADMIN_EMAIL || leadNotifications?.adminEmail || 'contato@useneo.tech').trim();
}

function resolvePublicBaseUrl(overrideBaseUrl = '') {
  return String(
    overrideBaseUrl || process.env.PUBLIC_BASE_URL || emailCfg?.publicBaseUrl || 'https://useneo.tech'
  )
    .trim()
    .replace(/\/+$/, '');
}

/**
 * Resolve uma URL HTTPS pública para a logo da empresa (sem anexar imagem no e-mail).
 */
function resolveTenantPublicLogoUrl(tenant, baseUrlOverride = '') {
  const baseUrl = resolvePublicBaseUrl(baseUrlOverride);
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const rawLogo = String(storeInfo.logoUrl || '').trim();
  if (/^https:\/\//i.test(rawLogo)) {
    return rawLogo;
  }
  if (rawLogo.startsWith('/uploads/') && !rawLogo.includes('..') && !rawLogo.includes('\\')) {
    return `${baseUrl}${rawLogo}`;
  }
  const slug = String(tenant?.slug || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  if (slug) {
    const localLogo = path.join(TENANT_ASSETS_DIR, slug, 'logo.png');
    if (fs.existsSync(localLogo)) {
      return `${baseUrl}/api/public/tenants/${slug}/logo.png`;
    }
  }
  return '';
}

/**
 * Gera HTML e versão texto simples para e-mails multi-tenant enviados pela plataforma NEO.
 */
function renderTenantEmailTemplate({
  tenant,
  customerName = '',
  badgeText = '',
  title = '',
  introText = '',
  summaryRows = [],
  attachmentLabel = '',
  cta = null,
  companyEmail = '',
  companyPhones = [],
  companyAddress = '',
  logoUrl = '',
  dotBgUrl = '',
  neoLogoUrl = '',
  neoWordmarkUrl = '',
  hasInlineLogo = false,
  senderEmail = 'noreply@useneo.tech'
} = {}) {
  const baseUrl = resolvePublicBaseUrl();
  const safeLogoUrl = sanitizeHref(logoUrl);
  const resolvedDotBgUrl =
    sanitizeHref(dotBgUrl) || `${baseUrl}/brand/email-dot-bg.png`;
  const safeDotBgAttr = escapeHtml(resolvedDotBgUrl);
  const resolvedNeoLogoUrl =
    sanitizeHref(neoLogoUrl) || `${baseUrl}/brand/neo_cubo_logo.png`;
  const resolvedNeoWordmarkUrl =
    sanitizeHref(neoWordmarkUrl) || `${baseUrl}/brand/neo_logo.png`;
  const hasVisibleLogo = Boolean(safeLogoUrl || hasInlineLogo);
  const resolvedLogoSrc = safeLogoUrl || (hasInlineLogo ? 'cid:company-logo' : '');
  const companyName = String(tenant?.name || 'Empresa').trim();
  const safeCompany = escapeHtml(companyName);
  const safeCustomer = escapeHtml(String(customerName || '').trim());
  const safeBadge = escapeHtml(String(badgeText || '').trim());
  const safeTitle = escapeHtml(String(title || '').trim());
  const safeIntro = escapeHtml(String(introText || '').trim()).replace(/\n/g, '<br/>');
  const safeAttachment = escapeHtml(String(attachmentLabel || '').trim());
  const safeCompanyEmail = isValidEmail(companyEmail) ? String(companyEmail).trim() : '';
  const safeCompanyEmailHtml = escapeHtml(safeCompanyEmail);
  const safeSenderHtml = escapeHtml(String(senderEmail || 'noreply@useneo.tech').trim());
  const safeAddressHtml = escapeHtml(String(companyAddress || '').trim());
  const phonesClean = (Array.isArray(companyPhones) ? companyPhones : [])
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  const safePhonesHtml = phonesClean.map((p) => escapeHtml(p)).join(' · ');
  const initialsHtml = escapeHtml(getTenantInitials(companyName));

  const validRows = (Array.isArray(summaryRows) ? summaryRows : []).filter(
    (r) => r && r.label && r.value !== undefined && r.value !== null && String(r.value).trim() !== ''
  );

  const summaryHtml =
    validRows.length > 0
      ? `<div style="margin:22px 0 0;border-radius:16px;overflow:hidden;border:1px solid #E4E4E7;background:#FAFAFA;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#FAFAFA;">
            ${validRows
              .map((row, idx) => {
                if (row.highlight) {
                  return `<tr>
                    <td style="padding:16px 18px;background-color:#EFEFED;border-top:1px solid #E4E4E7;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#52525B;width:36%;vertical-align:middle;">${escapeHtml(row.label)}</td>
                    <td style="padding:16px 18px;background-color:#EFEFED;border-top:1px solid #E4E4E7;font-size:18px;font-weight:800;color:#18181B;text-align:right;vertical-align:middle;letter-spacing:-0.01em;white-space:nowrap;">${escapeHtml(row.value)}</td>
                  </tr>`;
                }
                const borderTop = idx > 0 ? 'border-top:1px solid #EBEBE8;' : '';
                return `<tr>
                  <td style="padding:13px 18px;${borderTop}background-color:#FAFAFA;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#71717A;width:36%;vertical-align:top;line-height:1.45;">${escapeHtml(row.label)}</td>
                  <td style="padding:13px 18px;${borderTop}background-color:#FAFAFA;font-size:13.5px;font-weight:600;color:#18181B;text-align:right;vertical-align:top;line-height:1.4;">${escapeHtml(row.value)}</td>
                </tr>`;
              })
              .join('')}
          </table>
        </div>`
      : '';

  const extMatch = String(attachmentLabel || '').trim().match(/\.([a-z0-9]{2,4})$/i);
  const attachmentBadgeLabel = escapeHtml(extMatch ? extMatch[1].toUpperCase() : 'ARQ');

  const attachmentHtml = safeAttachment
    ? `<div style="margin:16px 0 0;border-radius:14px;overflow:hidden;border:1px solid #E4E4E7;background:#FFFFFF;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#FFFFFF;">
          <tr>
            <td style="padding:12px 0 12px 14px;width:40px;vertical-align:middle;">
              <div style="width:38px;height:38px;line-height:36px;background-color:#F4F4F5;border:1px solid #E4E4E7;color:#3F3F46;border-radius:10px;text-align:center;font-size:10px;font-weight:800;letter-spacing:0.05em;box-sizing:border-box;">${attachmentBadgeLabel}</div>
            </td>
            <td style="padding:12px 16px 12px 12px;vertical-align:middle;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;color:#71717A;margin-bottom:2px;">Anexo incluído</div>
              <div style="font-size:13px;font-weight:700;color:#18181B;line-height:1.35;word-break:break-word;">${safeAttachment}</div>
            </td>
          </tr>
        </table>
      </div>`
    : '';

  const ctaUrl = cta?.url ? sanitizeHref(cta.url) : '';
  const ctaHtml =
    cta && cta.label && ctaUrl
      ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0 0;">
          <tr>
            <td style="background-color:#27272A;border-radius:999px;">
              <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 24px;font-size:13px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">
                ${escapeHtml(cta.label)}
              </a>
            </td>
          </tr>
        </table>`
      : '';

  const logoBlockHtml = hasVisibleLogo
    ? `<img src="${escapeHtml(resolvedLogoSrc)}" alt="${safeCompany}" style="max-height:44px;max-width:165px;width:auto;height:auto;display:block;border:0;outline:none;text-decoration:none;" />`
    : `<table role="presentation" cellspacing="0" cellpadding="0">
        <tr>
          <td style="width:40px;height:40px;background-color:#F4F4F5;border:1px solid #E4E4E7;border-radius:10px;text-align:center;vertical-align:middle;font-size:14px;font-weight:800;color:#18181B;letter-spacing:0.04em;">
            ${initialsHtml}
          </td>
          <td style="padding-left:12px;font-size:15px;font-weight:700;color:#18181B;">
            ${safeCompany}
          </td>
        </tr>
      </table>`;

  const badgeHtml = safeBadge
    ? `<span style="display:inline-block;padding:6px 12px;background-color:#F4F4F5;border:1px solid #E4E4E7;color:#3F3F46;font-size:10.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;border-radius:999px;white-space:nowrap;">${safeBadge}</span>`
    : '';

  const greetingLine = safeCustomer
    ? `<p style="margin:0 0 10px;font-size:14px;line-height:1.5;color:#27272A;">Olá, <strong>${safeCustomer}</strong>!</p>`
    : '';

  const emailPillHtml = safeCompanyEmail
    ? `<div style="margin-top:10px;">
        <a href="mailto:${safeCompanyEmailHtml}" style="display:inline-block;padding:7px 14px;background-color:#FFFFFF;border:1px solid #D4D4D8;border-radius:999px;font-size:12px;font-weight:700;color:#18181B;text-decoration:none;word-break:break-all;">${safeCompanyEmailHtml}</a>
      </div>`
    : '';

  const phonesLineHtml = safePhonesHtml
    ? `<div style="margin-top:9px;font-size:11.5px;line-height:1.5;color:#52525B;">WhatsApp / Telefone: <strong style="color:#18181B;letter-spacing:0.01em;">${safePhonesHtml}</strong></div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle || safeCompany}</title>
</head>
<body background="${safeDotBgAttr}" style="margin:0;padding:0;background-color:#F6F6F4;background-image:url('${safeDotBgAttr}');background-repeat:repeat;background-position:top left;font-family:'IBM Plex Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#18181B;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" background="${safeDotBgAttr}" style="width:100%;background-color:#F6F6F4;background-image:url('${safeDotBgAttr}');background-repeat:repeat;background-position:top left;padding:32px 14px;">
    <tr>
      <td align="center" background="${safeDotBgAttr}" style="background-color:#F6F6F4;background-image:url('${safeDotBgAttr}');background-repeat:repeat;background-position:top left;">
        <div style="max-width:600px;width:100%;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #E4E4E7;background:#FFFFFF;box-shadow:0 8px 28px rgba(24,24,27,0.06);">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#FFFFFF;">
          <!-- Cabeçalho com logo da empresa -->
          <tr>
            <td style="padding:24px 28px 22px;border-bottom:1px solid #F0F0F2;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:middle;text-align:left;">
                    ${logoBlockHtml}
                    ${hasVisibleLogo ? `<div style="font-size:11.5px;color:#71717A;margin-top:6px;font-weight:500;">${safeCompany}</div>` : ''}
                  </td>
                  <td style="vertical-align:middle;text-align:right;padding-left:12px;">
                    ${badgeHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Corpo principal -->
          <tr>
            <td style="padding:28px 28px 24px;">
              ${safeTitle ? `<h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;font-weight:700;color:#18181B;">${safeTitle}</h1>` : ''}
              ${greetingLine}
              ${safeIntro ? `<p style="margin:0;font-size:14px;line-height:1.6;color:#3F3F46;">${safeIntro}</p>` : ''}
              ${summaryHtml}
              ${attachmentHtml}
              ${ctaHtml}
            </td>
          </tr>

          <!-- Aviso de mensagem automática + e-mail da empresa responsável -->
          <tr>
            <td style="padding:0 28px 26px;">
              <div style="border-radius:14px;overflow:hidden;border:1px solid #E4E4E7;background:#F8F8F7;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#F8F8F7;">
                  <tr>
                    <td style="padding:16px 18px;text-align:left;">
                      <span style="display:inline-block;padding:4px 10px;background-color:#FFFFFF;border:1px solid #E4E4E7;color:#52525B;border-radius:999px;font-size:9.5px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">Aviso automático</span>
                      <div style="margin-top:9px;font-size:12.5px;font-weight:700;line-height:1.45;color:#18181B;">Mensagem automática — não responda para ${safeSenderHtml}</div>
                      <div style="margin-top:4px;font-size:12px;line-height:1.5;color:#52525B;">Para dúvidas, ajustes ou retorno, fale diretamente com a equipe da <strong style="color:#18181B;">${safeCompany}</strong>${safeCompanyEmail ? ' pelo e-mail abaixo' : ''}:</div>
                      ${emailPillHtml}
                      ${phonesLineHtml}
                    </td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>

          <!-- Rodapé institucional com selo oficial NEO -->
          <tr>
            <td style="padding:16px 28px;background:#F6F6F4;border-top:1px solid #E4E4E7;font-size:11px;line-height:1.5;color:#71717A;text-align:center;">
              <div style="font-weight:600;color:#52525B;">${safeCompany}</div>
              ${safeAddressHtml ? `<div style="margin-top:2px;">${safeAddressHtml}</div>` : ''}
              <div style="margin-top:10px;">
                <a href="https://useneo.tech" style="display:inline-block;text-decoration:none;color:#71717A;">
                  <table role="presentation" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 auto;">
                    <tr>
                      <td style="vertical-align:middle;font-size:11px;line-height:15px;color:#71717A;padding-right:6px;">
                        Feito com
                      </td>
                      <td style="vertical-align:middle;padding-right:5px;line-height:0;">
                        <img src="${escapeHtml(resolvedNeoLogoUrl)}" alt="" width="15" height="15" style="display:block;width:15px;height:15px;border:0;outline:none;" />
                      </td>
                      <td style="vertical-align:middle;line-height:0;">
                        <img src="${escapeHtml(resolvedNeoWordmarkUrl)}" alt="NEO" height="10" style="display:block;height:10px;width:auto;border:0;outline:none;" />
                      </td>
                    </tr>
                  </table>
                </a>
              </div>
            </td>
          </tr>
          </table>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [];
  if (badgeText) textLines.push(`[${badgeText}]`);
  textLines.push(companyName);
  if (title) textLines.push('', title);
  if (customerName) textLines.push('', `Olá, ${customerName}!`);
  if (introText) textLines.push('', introText);
  if (validRows.length > 0) {
    textLines.push('');
    for (const r of validRows) {
      textLines.push(`- ${r.label}: ${r.value}`);
    }
  }
  if (attachmentLabel) textLines.push('', `Anexo incluído: ${attachmentLabel}`);
  if (cta?.label && ctaUrl) textLines.push('', `${cta.label}: ${ctaUrl}`);
  textLines.push(
    '',
    '---',
    `Mensagem automática enviada em nome de ${companyName} (não responda para ${senderEmail}).`,
    safeCompanyEmail
      ? `Em caso de dúvidas, escreva para ${safeCompanyEmail}${phonesClean.length ? ` ou ligue/chame no ${phonesClean.join(' / ')}` : ''}.`
      : `Em caso de dúvidas, fale diretamente com ${companyName}${phonesClean.length ? ` (${phonesClean.join(' / ')})` : ''}.`,
    'Enviado automaticamente pela plataforma NEO · useneo.tech'
  );

  return {
    html,
    text: textLines.join('\n')
  };
}

module.exports = {
  escapeHtml,
  isValidEmail,
  resolvePublicBaseUrl,
  resolveTenantPublicLogoUrl,
  resolveTenantContactEmail,
  renderTenantEmailTemplate
};
