const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { Resvg } = require('@resvg/resvg-js');

const FONTS_DIR = path.join(__dirname, '..', '..', 'assets', 'fonts');
const FONT_FILES = [
  path.join(FONTS_DIR, 'IBMPlexSans-Regular.ttf'),
  path.join(FONTS_DIR, 'IBMPlexSans-Medium.ttf'),
  path.join(FONTS_DIR, 'IBMPlexSans-SemiBold.ttf'),
  path.join(FONTS_DIR, 'IBMPlexSans-Bold.ttf')
].filter((f) => fs.existsSync(f));

const BRAND_DIRS = [
  path.join(__dirname, '..', '..', '..', 'web', 'public', 'brand'),
  path.join(__dirname, '..', '..', '..', 'web', 'src', 'assets', 'brand')
];

let cachedLogos = null;

function loadBrandLogoDataUris() {
  if (cachedLogos) return cachedLogos;
  const readPngBase64 = (fileName) => {
    for (const dir of BRAND_DIRS) {
      const candidate = path.join(dir, fileName);
      if (fs.existsSync(candidate)) {
        const b64 = fs.readFileSync(candidate).toString('base64');
        return `data:image/png;base64,${b64}`;
      }
    }
    return null;
  };
  cachedLogos = {
    cube: readPngBase64('neo_cubo_logo.png'),
    wordmark: readPngBase64('neo_logo.png')
  };
  return cachedLogos;
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(text, maxChars) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatPhoneBr(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '(A preencher)';
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+55 (${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `+${digits}`;
}

function isBlockedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h === '::1' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (/^(fc|fd|fe80):/i.test(h)) return true;
  return false;
}

/**
 * Baixa a foto de perfil do WhatsApp com proteção SSRF e validação estrita de imagem.
 */
async function fetchSafeAvatarDataUri(avatarUrl) {
  const raw = String(avatarUrl || '').trim();
  if (!raw) return null;

  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(raw)) {
    return raw.length <= 4 * 1024 * 1024 ? raw : null;
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' || isBlockedHost(parsed.hostname)) {
    return null;
  }

  try {
    const res = await axios.get(parsed.toString(), {
      responseType: 'arraybuffer',
      timeout: 4000,
      maxRedirects: 2,
      maxContentLength: 3 * 1024 * 1024,
      validateStatus: (status) => status >= 200 && status < 300
    });
    const contentType = String(res.headers?.['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!contentType.startsWith('image/') || contentType.includes('svg')) {
      return null;
    }
    const buf = Buffer.from(res.data);
    if (!buf.length || buf.length > 3 * 1024 * 1024) return null;
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

/**
 * Gera um cartão PNG horizontal NEO Carbono/Volt para confirmar visualmente
 * o contato encontrado no WhatsApp antes de salvar na agenda.
 */
async function renderContactPreviewCard({
  name = 'Contato WhatsApp',
  phone = '',
  avatarUrl = null,
  sourceLabel = 'CONTATO ENCONTRADO NO WHATSAPP'
}) {
  const width = 800;
  const height = 420;
  const outputWidth = 1600;
  const outputHeight = 840;
  const displayName = truncateText(name || 'Contato WhatsApp', 24);
  const formattedPhone = formatPhoneBr(phone);
  const badgeText = truncateText(sourceLabel || 'CONTATO ENCONTRADO NO WHATSAPP', 34).toUpperCase();
  const initials = escapeXml(getInitials(displayName));

  const nameFontSize =
    displayName.length > 20 ? 32 : displayName.length > 15 ? 37 : 42;

  const [avatarDataUri, logos] = await Promise.all([
    fetchSafeAvatarDataUri(avatarUrl),
    Promise.resolve(loadBrandLogoDataUris())
  ]);

  const badgeWidth = Math.min(430, Math.max(220, badgeText.length * 8.4 + 44));

  const avatarMarkup = avatarDataUri
    ? `<image href="${avatarDataUri}" x="60" y="124" width="172" height="172" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" image-rendering="optimizeQuality" />`
    : `<circle cx="146" cy="210" r="86" fill="#101116" />
       <text x="146" y="230" text-anchor="middle" font-family="IBM Plex Sans" font-weight="700" font-size="60" fill="#D4FF00">${initials}</text>`;

  const logoMarkup = logos.cube && logos.wordmark
    ? `<g filter="url(#neoWhite)" opacity="0.96">
         <image href="${logos.cube}" x="634" y="40" width="30" height="30" preserveAspectRatio="xMidYMid meet" image-rendering="optimizeQuality" />
         <image href="${logos.wordmark}" x="672" y="45" width="84" height="20" preserveAspectRatio="xMidYMid meet" image-rendering="optimizeQuality" />
       </g>`
    : `<text x="756" y="62" text-anchor="end" font-family="IBM Plex Sans" font-weight="700" font-size="24" letter-spacing="3" fill="#F6F6F4">NEO</text>`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${outputWidth}" height="${outputHeight}" viewBox="0 0 ${width} ${height}" shape-rendering="geometricPrecision">
  <defs>
    <radialGradient id="voltGlowTop" cx="88%" cy="15%" r="55%">
      <stop offset="0%" stop-color="#D4FF00" stop-opacity="0.07" />
      <stop offset="55%" stop-color="#D4FF00" stop-opacity="0.015" />
      <stop offset="100%" stop-color="#050506" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="voltGlowAvatar" cx="18%" cy="50%" r="36%">
      <stop offset="0%" stop-color="#D4FF00" stop-opacity="0.05" />
      <stop offset="100%" stop-color="#050506" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="cardSurface" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0B0C0E" />
      <stop offset="100%" stop-color="#060608" />
    </linearGradient>
    <clipPath id="cardClip">
      <rect x="14" y="14" width="772" height="392" rx="28" />
    </clipPath>
    <clipPath id="avatarClip">
      <circle cx="146" cy="210" r="86" />
    </clipPath>
    <filter id="neoWhite">
      <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" />
    </filter>
  </defs>

  <rect width="${width}" height="${height}" fill="#050506" />
  <rect x="14" y="14" width="772" height="392" rx="28" fill="url(#cardSurface)" stroke="#1B1C22" stroke-width="1.5" />

  <g clip-path="url(#cardClip)">
    <rect x="14" y="14" width="772" height="392" fill="url(#voltGlowTop)" />
    <rect x="14" y="14" width="772" height="392" fill="url(#voltGlowAvatar)" />
    <rect x="14" y="14" width="7" height="392" fill="#D4FF00" />
  </g>

  ${logoMarkup}

  <circle cx="146" cy="210" r="93" fill="none" stroke="#D4FF00" stroke-width="2.5" stroke-opacity="0.88" />
  <circle cx="146" cy="210" r="88.5" fill="none" stroke="#050506" stroke-width="4" />
  ${avatarMarkup}

  <rect x="272" y="104" width="${badgeWidth}" height="30" rx="15" fill="#D4FF00" fill-opacity="0.11" stroke="#D4FF00" stroke-opacity="0.34" stroke-width="1" />
  <circle cx="290" cy="119" r="4" fill="#D4FF00" />
  <text x="302" y="123.5" font-family="IBM Plex Sans" font-weight="600" font-size="11.5" letter-spacing="0.9" fill="#D4FF00">${escapeXml(badgeText)}</text>

  <text x="272" y="192" font-family="IBM Plex Sans" font-weight="700" font-size="${nameFontSize}" fill="#F6F6F4">${escapeXml(displayName)}</text>

  <g transform="translate(272, 218)">
    <rect x="0" y="2" width="26" height="26" rx="8" fill="#D4FF00" fill-opacity="0.14" />
    <path d="M9.5 8.5c.3-.5.8-.6 1.2-.3l1.3 1c.4.3.5.8.2 1.2l-.6.9c.5.9 1.3 1.7 2.2 2.2l.9-.6c.4-.3.9-.2 1.2.2l1 1.3c.3.4.2.9-.3 1.2l-1 .6c-.7.4-1.6.4-2.4 0-1.9-.9-3.6-2.6-4.5-4.5-.4-.8-.4-1.7 0-2.4l.8-.8z" fill="#D4FF00" />
    <text x="38" y="24" font-family="IBM Plex Sans" font-weight="600" font-size="26" fill="#D4FF00">${escapeXml(formattedPhone)}</text>
  </g>

  <line x1="272" y1="292" x2="754" y2="292" stroke="#1A1B21" stroke-width="1" />
  <text x="272" y="320" font-family="IBM Plex Sans" font-weight="400" font-size="14" fill="#9A9CA6">Não é esse contato? Peça por áudio ou texto</text>
  <text x="272" y="340" font-family="IBM Plex Sans" font-weight="400" font-size="14" fill="#9A9CA6">para deixar em branco.</text>
</svg>`;

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: outputWidth },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'IBM Plex Sans'
    }
  });

  const pngData = resvg.render();
  const buffer = Buffer.from(pngData.asPng());
  const base64 = buffer.toString('base64');

  return {
    buffer,
    base64,
    dataUrl: `data:image/png;base64,${base64}`,
    width: outputWidth,
    height: outputHeight,
    formattedPhone,
    hasAvatar: Boolean(avatarDataUri)
  };
}

module.exports = {
  renderContactPreviewCard,
  fetchSafeAvatarDataUri,
  formatPhoneBr
};
