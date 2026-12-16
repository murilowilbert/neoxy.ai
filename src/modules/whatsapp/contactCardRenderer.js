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
 * Gera um cartão PNG horizontal NEO Carbono/Volt (full-bleed, sem bordas arredondadas externas
 * nem transparência PNG) para confirmar visualmente o contato encontrado no WhatsApp.
 */
async function renderContactPreviewCard({
  name = 'Contato WhatsApp',
  phone = '',
  avatarUrl = null,
  sourceLabel = 'CONTATO ENCONTRADO NO WHATSAPP'
}) {
  const width = 680;
  const height = 300;
  const outputWidth = 1360;
  const outputHeight = 600;
  const displayName = truncateText(name || 'Contato WhatsApp', 23);
  const formattedPhone = formatPhoneBr(phone);
  const badgeText = truncateText(sourceLabel || 'CONTATO ENCONTRADO NO WHATSAPP', 32).toUpperCase();
  const initials = escapeXml(getInitials(displayName));

  const nameFontSize =
    displayName.length > 20 ? 28 : displayName.length > 15 ? 32 : 36;

  const [avatarDataUri, logos] = await Promise.all([
    fetchSafeAvatarDataUri(avatarUrl),
    Promise.resolve(loadBrandLogoDataUris())
  ]);

  const badgeWidth = Math.min(390, Math.max(200, badgeText.length * 7.8 + 40));

  const avatarMarkup = avatarDataUri
    ? `<image href="${avatarDataUri}" x="50" y="82" width="136" height="136" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" image-rendering="optimizeQuality" />`
    : `<circle cx="118" cy="150" r="68" fill="#101116" />
       <text x="118" y="166" text-anchor="middle" font-family="IBM Plex Sans" font-weight="700" font-size="48" fill="#D4FF00">${initials}</text>`;

  const logoMarkup = logos.cube && logos.wordmark
    ? `<g filter="url(#neoWhite)" opacity="0.96">
         <image href="${logos.cube}" x="540" y="24" width="24" height="24" preserveAspectRatio="xMidYMid meet" image-rendering="optimizeQuality" />
         <image href="${logos.wordmark}" x="570" y="28" width="72" height="16" preserveAspectRatio="xMidYMid meet" image-rendering="optimizeQuality" />
       </g>`
    : `<text x="646" y="42" text-anchor="end" font-family="IBM Plex Sans" font-weight="700" font-size="20" letter-spacing="3" fill="#F6F6F4">NEO</text>`;

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${outputWidth}" height="${outputHeight}" viewBox="0 0 ${width} ${height}" shape-rendering="geometricPrecision">
  <defs>
    <radialGradient id="voltGlowTop" cx="88%" cy="15%" r="55%">
      <stop offset="0%" stop-color="#D4FF00" stop-opacity="0.08" />
      <stop offset="55%" stop-color="#D4FF00" stop-opacity="0.015" />
      <stop offset="100%" stop-color="#060608" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="voltGlowAvatar" cx="18%" cy="50%" r="36%">
      <stop offset="0%" stop-color="#D4FF00" stop-opacity="0.06" />
      <stop offset="100%" stop-color="#060608" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="cardSurface" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0C0D10" />
      <stop offset="100%" stop-color="#050507" />
    </linearGradient>
    <clipPath id="avatarClip">
      <circle cx="118" cy="150" r="68" />
    </clipPath>
    <filter id="neoWhite">
      <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" />
    </filter>
  </defs>

  <rect x="0" y="0" width="${width}" height="${height}" fill="url(#cardSurface)" />
  <rect x="0" y="0" width="${width}" height="${height}" fill="url(#voltGlowTop)" />
  <rect x="0" y="0" width="${width}" height="${height}" fill="url(#voltGlowAvatar)" />
  <rect x="0" y="0" width="6" height="${height}" fill="#D4FF00" />

  ${logoMarkup}

  <circle cx="118" cy="150" r="74" fill="none" stroke="#D4FF00" stroke-width="2.2" stroke-opacity="0.9" />
  <circle cx="118" cy="150" r="70" fill="none" stroke="#060608" stroke-width="3.5" />
  ${avatarMarkup}

  <rect x="224" y="64" width="${badgeWidth}" height="26" rx="13" fill="#D4FF00" fill-opacity="0.12" stroke="#D4FF00" stroke-opacity="0.34" stroke-width="1" />
  <circle cx="240" cy="77" r="3.5" fill="#D4FF00" />
  <text x="251" y="81" font-family="IBM Plex Sans" font-weight="600" font-size="10.5" letter-spacing="0.8" fill="#D4FF00">${escapeXml(badgeText)}</text>

  <text x="224" y="138" font-family="IBM Plex Sans" font-weight="700" font-size="${nameFontSize}" fill="#F6F6F4">${escapeXml(displayName)}</text>

  <g transform="translate(224, 158)">
    <rect x="0" y="2" width="24" height="24" rx="7" fill="#D4FF00" fill-opacity="0.14" />
    <path d="M8.7 8c.3-.4.7-.5 1.1-.2l1.2.9c.3.3.4.7.2 1.1l-.5.8c.4.8 1.1 1.5 1.9 1.9l.8-.5c.4-.2.8-.1 1.1.2l.9 1.2c.3.4.2.8-.2 1.1l-.9.5c-.6.3-1.4.3-2.1 0-1.7-.8-3.1-2.2-3.9-3.9-.3-.7-.3-1.5 0-2.1l.4-.8z" fill="#D4FF00" />
    <text x="34" y="21" font-family="IBM Plex Sans" font-weight="600" font-size="22" fill="#D4FF00">${escapeXml(formattedPhone)}</text>
  </g>

  <line x1="224" y1="216" x2="646" y2="216" stroke="#1C1D24" stroke-width="1" />
  <text x="224" y="242" font-family="IBM Plex Sans" font-weight="400" font-size="12.5" fill="#9A9CA6">Não é esse contato? Peça por áudio ou texto</text>
  <text x="224" y="260" font-family="IBM Plex Sans" font-weight="400" font-size="12.5" fill="#9A9CA6">para deixar em branco.</text>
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
