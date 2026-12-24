/**
 * Enriquecimento seguro de sites comerciais para Prospecção Regional.
 *
 * Segurança OWASP / Anti-SSRF:
 *  - Valida URL com `assertSafePublicUrl` antes de cada requisição.
 *  - Desabilita redirects automáticos (`maxRedirects: 0`) e valida CADA salto manualmente
 *    contra IPs privados, localhost e metadados de nuvem (impede bypass de SSRF via 302).
 *  - Limita timeout (4.5s), tamanho máximo (256 KB) e concorrência (3 sites por vez).
 *  - Sanitiza todos os links retornados via `validateSafeExternalUrl`.
 */
const axios = require('axios');
const { assertSafePublicUrl, validateSafeExternalUrl } = require('../../middleware/security');

const MAX_BYTES = 262_144; // 256 KB
const REQUEST_TIMEOUT_MS = 4500;
const MAX_REDIRECT_HOPS = 3;

const IGNORED_INSTAGRAM_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'explore',
  'stories',
  'share',
  'accounts',
  'about',
  'legal',
  'developer',
  'directory'
]);

const IGNORED_FACEBOOK_SEGMENTS = new Set([
  'sharer',
  'sharer.php',
  'share.php',
  'tr',
  'plugins',
  'dialog',
  'login',
  'watch',
  'help',
  'policies',
  'privacy'
]);

function normalizeCandidateUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}/i.test(s)) return `https://${s}`;
  return null;
}

function cleanSocialUrl(raw, kind) {
  try {
    const safe = validateSafeExternalUrl(raw, { allowRelative: false });
    if (!safe) return null;
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const firstSeg = parsed.pathname.split('/').filter(Boolean)[0]?.toLowerCase() || '';

    if (kind === 'instagram') {
      if (!host.endsWith('instagram.com') || !firstSeg || IGNORED_INSTAGRAM_SEGMENTS.has(firstSeg)) {
        return null;
      }
      return `https://www.instagram.com/${parsed.pathname.split('/').filter(Boolean)[0]}`;
    }
    if (kind === 'facebook') {
      if (
        !(host === 'facebook.com' || host === 'fb.com' || host.endsWith('.facebook.com')) ||
        !firstSeg ||
        IGNORED_FACEBOOK_SEGMENTS.has(firstSeg)
      ) {
        return null;
      }
      return `https://www.facebook.com/${parsed.pathname.split('/').filter(Boolean)[0]}`;
    }
    return safe;
  } catch {
    return null;
  }
}

function extractContactsFromHtml(html) {
  const text = String(html || '');
  const result = {
    instagramUrl: null,
    facebookUrl: null,
    whatsappPhone: null,
    email: null,
    socialLinks: {}
  };

  // Instagram
  const igMatches = text.match(/https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._-]{2,60}\/?/gi) || [];
  for (const m of igMatches) {
    const clean = cleanSocialUrl(m, 'instagram');
    if (clean) {
      result.instagramUrl = clean;
      result.socialLinks.instagram = clean;
      break;
    }
  }

  // Facebook
  const fbMatches = text.match(/https?:\/\/(?:www\.|m\.)?(?:facebook|fb)\.com\/[A-Za-z0-9._-]{2,80}\/?/gi) || [];
  for (const m of fbMatches) {
    const clean = cleanSocialUrl(m, 'facebook');
    if (clean) {
      result.facebookUrl = clean;
      result.socialLinks.facebook = clean;
      break;
    }
  }

  // TikTok
  const ttMatch = text.match(/https?:\/\/(?:www\.)?tiktok\.com\/@[A-Za-z0-9._-]{2,60}/i);
  if (ttMatch) {
    const clean = cleanSocialUrl(ttMatch[0], 'other');
    if (clean) result.socialLinks.tiktok = clean;
  }

  // LinkedIn
  const liMatch = text.match(/https?:\/\/(?:www\.|br\.)?linkedin\.com\/(?:company|in)\/[A-Za-z0-9._-]{2,80}/i);
  if (liMatch) {
    const clean = cleanSocialUrl(liMatch[0], 'other');
    if (clean) result.socialLinks.linkedin = clean;
  }

  // WhatsApp (wa.me / api.whatsapp.com)
  const waMatch =
    text.match(/https?:\/\/wa\.me\/(\d{10,15})/i) ||
    text.match(/https?:\/\/(?:api|web)\.whatsapp\.com\/send\?[^"'<>\s]*phone=(\d{10,15})/i);
  if (waMatch && waMatch[1]) {
    result.whatsappPhone = waMatch[1].replace(/\D/g, '');
  }

  // E-mail (prioriza mailto:, depois texto geral)
  const mailtoMatches = Array.from(text.matchAll(/mailto:([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gi)).map(
    (m) => m[1]
  );
  const plainMatches = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,12}/g) || [];
  for (const raw of [...mailtoMatches, ...plainMatches]) {
    const email = String(raw || '').trim().toLowerCase();
    if (
      email &&
      !/\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf)$/i.test(email) &&
      !/(sentry\.io|wixpress\.com|example\.com|schema\.org|googleapis\.com|w3\.org|cloudflare)/i.test(email)
    ) {
      result.email = email;
      break;
    }
  }

  return result;
}

/**
 * Busca HTML com proteção manual anti-SSRF em cada redirect hop.
 */
async function fetchHtmlSafely(rawUrl, httpClient = axios) {
  let currentUrl = normalizeCandidateUrl(rawUrl);
  if (!currentUrl) throw new Error('URL inválida ou ausente.');

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    // Valida DNS e IP em TODOS os saltos (bloqueia localhost, 10.x, 169.254.x, 192.168.x, etc.)
    currentUrl = await assertSafePublicUrl(currentUrl);

    const res = await httpClient.get(currentUrl, {
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
      maxContentLength: MAX_BYTES,
      maxBodyLength: MAX_BYTES,
      responseType: 'text',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NEO-Enricher/1.0; +https://useneo.tech)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1'
      },
      validateStatus: (status) => status >= 200 && status < 400
    });

    const location = res?.headers?.location || res?.headers?.Location;
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= MAX_REDIRECT_HOPS) {
        throw new Error('Limite de redirecionamentos excedido.');
      }
      currentUrl = new URL(String(location), currentUrl).toString();
      continue;
    }

    const contentType = String(res?.headers?.['content-type'] || '').toLowerCase();
    if (contentType && !contentType.includes('text/html') && !contentType.includes('xhtml')) {
      return '';
    }
    return String(res?.data || '').slice(0, MAX_BYTES);
  }

  return '';
}

async function enrichWebsite(rawUrl, options = {}) {
  const empty = {
    ok: false,
    instagramUrl: null,
    facebookUrl: null,
    whatsappPhone: null,
    email: null,
    socialLinks: {},
    error: null
  };

  if (!rawUrl) return empty;

  try {
    const html = await fetchHtmlSafely(rawUrl, options.httpClient || axios);
    const extracted = extractContactsFromHtml(html);
    return { ok: true, ...extracted, error: null };
  } catch (err) {
    return {
      ...empty,
      error: err?.message || 'Falha ao consultar site.'
    };
  }
}

/**
 * Executa enriquecimento em lote com concorrência limitada.
 */
async function enrichBatch(items = [], { concurrency = 3, enrichFn = enrichWebsite } = {}) {
  const results = new Array(items.length);
  let cursor = 0;

  const workerCount = Math.max(1, Math.min(concurrency, items.length || 1));
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (!item?.website) {
        results[idx] = null;
        continue;
      }
      results[idx] = await enrichFn(item.website);
    }
  });

  await Promise.all(workers);
  return results;
}

module.exports = {
  enrichWebsite,
  enrichBatch,
  extractContactsFromHtml,
  fetchHtmlSafely,
  normalizeCandidateUrl,
  cleanSocialUrl
};
