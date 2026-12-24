/**
 * Cliente HTTP para o container dedicado `gosom/google-maps-scraper` (Go)
 * + geocodificação segura via OpenStreetMap Nominatim (com cache TTL).
 *
 * Mantém a imagem principal do NEO leve e desacoplada do Chromium/Playwright.
 */
const axios = require('axios');
const { prospecting: prospectingCfg, logger } = require('../../config');
const { assertSafePublicUrl, validateSafeExternalUrl } = require('../../middleware/security');

const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
const geocodeCache = new Map();

function getScraperBaseUrl() {
  return String(process.env.PROSPECTING_SCRAPER_URL || prospectingCfg?.scraperUrl || '')
    .trim()
    .replace(/\/+$/, '');
}

function getScraperHeaders() {
  const apiKey = String(process.env.PROSPECTING_SCRAPER_API_KEY || prospectingCfg?.scraperApiKey || '').trim();
  const headers = { Accept: 'application/json' };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
    headers['X-API-Key'] = apiKey;
  }
  return headers;
}

function isConfigured() {
  return Boolean(getScraperBaseUrl());
}

/**
 * Converte raio em km para um nível de zoom aproximado no Google Maps.
 */
function radiusKmToZoom(radiusKm = 5) {
  const r = Number(radiusKm);
  if (!Number.isFinite(r) || r <= 1.5) return 15;
  if (r <= 3) return 14;
  if (r <= 7) return 13;
  if (r <= 15) return 12;
  if (r <= 30) return 11;
  return 10;
}

/**
 * Distância real (Haversine) em quilômetros entre dois pontos geográficos.
 */
function haversineKm(lat1, lon1, lat2, lon2) {
  const nums = [lat1, lon1, lat2, lon2].map(Number);
  if (nums.some((n) => !Number.isFinite(n))) return null;
  const [aLat, aLon, bLat, bLon] = nums;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  return Math.round(R * c * 100) / 100;
}

function parseNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(String(val).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function parseFirstValidEmail(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
    ? raw.split(/[;,|\s]+/)
    : [];
  for (const item of list) {
    const email = String(item || '').trim().toLowerCase();
    if (
      email &&
      /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) &&
      !/\.(png|jpe?g|gif|svg|webp)$/i.test(email) &&
      !/(sentry\.io|wixpress\.com|example\.com|schema\.org)/i.test(email)
    ) {
      return email;
    }
  }
  return null;
}

function extractPhotoUrl(raw) {
  const candidates = [
    raw?.thumbnail,
    raw?.photo_url,
    raw?.photoUrl,
    raw?.main_photo,
    Array.isArray(raw?.images) ? raw.images[0]?.image || raw.images[0]?.url || raw.images[0] : null
  ];
  for (const candidate of candidates) {
    const str = String(candidate || '').trim();
    if (!str) continue;
    try {
      return validateSafeExternalUrl(str, { allowRelative: false });
    } catch {
      continue;
    }
  }
  return null;
}

function safeExternalUrlOrNull(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  try {
    const withProto = /^https?:\/\//i.test(str) ? str : `https://${str}`;
    return validateSafeExternalUrl(withProto, { allowRelative: false });
  } catch {
    return null;
  }
}

/**
 * Parser CSV minimalista compatível com aspas escapadas para o fallback do download do gosom.
 */
function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const text = String(csvText || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      row.push(cell);
      if (row.some((v) => String(v || '').trim() !== '')) rows.push(row);
      row = [];
      cell = '';
      if (ch === '\r') i += 1;
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    if (row.some((v) => String(v || '').trim() !== '')) rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h || '').trim());
  return rows.slice(1).map((cols) => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

function normalizePlaceRecord(raw = {}, fallbackCity = '', fallbackState = '') {
  const name = String(raw.title || raw.name || '').trim();
  if (!name) return null;

  const completeAddr =
    raw.complete_address && typeof raw.complete_address === 'object' ? raw.complete_address : null;

  const address =
    String(
      raw.address ||
        raw.full_address ||
        [completeAddr?.street, completeAddr?.borough, completeAddr?.city, completeAddr?.state]
          .filter(Boolean)
          .join(', ')
    ).trim() || null;

  const neighborhood = String(raw.neighborhood || completeAddr?.borough || '').trim() || null;
  const city = String(raw.city || completeAddr?.city || fallbackCity || '').trim() || null;
  const state = String(raw.state || completeAddr?.state || fallbackState || '').trim() || null;

  const latitude = parseNumberOrNull(raw.latitude ?? raw.lat ?? raw.gps_coordinates?.latitude);
  const longitude = parseNumberOrNull(raw.longitude ?? raw.long ?? raw.lng ?? raw.gps_coordinates?.longitude);

  const rating = parseNumberOrNull(raw.review_rating ?? raw.rating ?? raw.stars);
  const reviewCountRaw = parseNumberOrNull(raw.review_count ?? raw.reviews_count ?? raw.reviews);
  const reviewCount = reviewCountRaw !== null ? Math.max(0, Math.round(reviewCountRaw)) : 0;

  let openingHoursJson = null;
  if (raw.open_hours || raw.opening_hours || raw.hours) {
    try {
      const h = raw.open_hours || raw.opening_hours || raw.hours;
      openingHoursJson = typeof h === 'string' ? h : JSON.stringify(h);
    } catch {
      openingHoursJson = null;
    }
  }

  return {
    placeId: String(raw.place_id || raw.cid || raw.data_id || '').trim() || null,
    name: name.slice(0, 180),
    category:
      String(
        raw.category ||
          (Array.isArray(raw.categories) ? raw.categories[0] : '') ||
          ''
      ).trim() || null,
    address: address ? address.slice(0, 280) : null,
    neighborhood,
    city,
    state,
    latitude,
    longitude,
    googleMapsUrl: safeExternalUrlOrNull(raw.link || raw.google_maps_url || raw.url),
    photoUrl: extractPhotoUrl(raw),
    rating: rating !== null ? Math.max(0, Math.min(5, Math.round(rating * 10) / 10)) : null,
    reviewCount,
    openingHoursJson,
    phone: String(raw.phone || raw.phone_number || '').trim() || null,
    email: parseFirstValidEmail(raw.emails ?? raw.email),
    website: safeExternalUrlOrNull(raw.web_site || raw.website)
  };
}

class GosomClient {
  async checkHealth() {
    const baseUrl = getScraperBaseUrl();
    if (!baseUrl) {
      return {
        configured: false,
        online: false,
        baseUrl: '',
        error: 'Variável PROSPECTING_SCRAPER_URL não configurada.'
      };
    }
    try {
      const res = await axios.get(`${baseUrl}/api/v1/jobs`, {
        headers: getScraperHeaders(),
        timeout: 3500,
        validateStatus: (s) => s >= 200 && s < 500
      });
      if (res.status >= 200 && res.status < 300) {
        return { configured: true, online: true, baseUrl, error: null };
      }
      return {
        configured: true,
        online: false,
        baseUrl,
        error: `Scraper respondeu HTTP ${res.status}.`
      };
    } catch (err) {
      return {
        configured: true,
        online: false,
        baseUrl,
        error: err?.code === 'ECONNREFUSED'
          ? 'Container gmaps-scraper offline ou inacessível.'
          : err?.message || 'Falha ao conectar ao extrator.'
      };
    }
  }

  async createJob({
    name,
    keywords,
    lat,
    lng,
    radiusKm = 5,
    maxResults = 30,
    lang = 'pt-BR',
    extractEmail = true
  }) {
    const baseUrl = getScraperBaseUrl();
    if (!baseUrl) {
      throw new Error('Extrator de mapas não configurado (PROSPECTING_SCRAPER_URL).');
    }
    const kwList = (Array.isArray(keywords) ? keywords : [keywords])
      .map((k) => String(k || '').trim())
      .filter(Boolean);
    if (kwList.length === 0) {
      throw new Error('Informe ao menos um termo de busca (nicho + cidade).');
    }

    const safeMax = Math.min(120, Math.max(5, Number(maxResults) || 30));
    // No gosom, cada unidade de depth carrega ~10–20 lugares
    const depth = Math.max(1, Math.min(8, Math.ceil(safeMax / 12)));
    const safeRadiusKm = Math.max(1, Math.min(50, Number(radiusKm) || 5));

    const payload = {
      name: String(name || kwList[0]).slice(0, 80),
      keywords: kwList,
      lang: String(lang || 'pt-BR').slice(0, 10),
      zoom: radiusKmToZoom(safeRadiusKm),
      depth,
      email: Boolean(extractEmail),
      fast_mode: false,
      radius: Math.round(safeRadiusKm * 1000),
      max_time: Math.max(180, Math.min(600, Math.round((prospectingCfg?.scraperTimeoutMs || 180000) / 1000)))
    };

    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
      payload.lat = String(lat);
      payload.lon = String(lng);
    }

    const res = await axios.post(`${baseUrl}/api/v1/jobs`, payload, {
      headers: { ...getScraperHeaders(), 'Content-Type': 'application/json' },
      timeout: 15000
    });

    const jobId = res?.data?.id || res?.data?.job_id || res?.data?.ID;
    if (!jobId) {
      throw new Error('O extrator não retornou um identificador de job válido.');
    }
    return { jobId: String(jobId), raw: res.data };
  }

  async getJobStatus(jobId) {
    const baseUrl = getScraperBaseUrl();
    if (!baseUrl || !jobId) {
      throw new Error('Extrator ou ID do job inválido.');
    }
    const res = await axios.get(`${baseUrl}/api/v1/jobs/${encodeURIComponent(String(jobId))}`, {
      headers: getScraperHeaders(),
      timeout: 10000
    });
    const rawStatus = String(res?.data?.Status || res?.data?.status || '').toLowerCase().trim();
    if (rawStatus === 'ok' || rawStatus === 'finished' || rawStatus === 'completed' || rawStatus === 'done') {
      return { status: 'COMPLETED', rawStatus, data: res.data };
    }
    if (rawStatus === 'failed' || rawStatus === 'error') {
      return {
        status: 'FAILED',
        rawStatus,
        error: res?.data?.error || res?.data?.Error || 'Job falhou no extrator.',
        data: res.data
      };
    }
    return { status: 'RUNNING', rawStatus: rawStatus || 'working', data: res.data };
  }

  async downloadJobResults(jobId, { fallbackCity = '', fallbackState = '' } = {}) {
    const baseUrl = getScraperBaseUrl();
    if (!baseUrl || !jobId) {
      throw new Error('Extrator ou ID do job inválido.');
    }
    const res = await axios.get(`${baseUrl}/api/v1/jobs/${encodeURIComponent(String(jobId))}/download`, {
      headers: getScraperHeaders(),
      timeout: 30000,
      maxContentLength: 15 * 1024 * 1024,
      responseType: 'text',
      transformResponse: [(data) => data]
    });

    const rawBody = String(res.data || '').trim();
    if (!rawBody) return [];

    let items = [];
    if (rawBody.startsWith('[') || rawBody.startsWith('{')) {
      try {
        const parsed = JSON.parse(rawBody);
        items = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.results)
          ? parsed.results
          : Array.isArray(parsed?.data)
          ? parsed.data
          : [parsed];
      } catch {
        // Caso seja NDJSON (uma linha JSON por estabelecimento)
        items = rawBody
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            try {
              return JSON.parse(line);
            } catch {
              return null;
            }
          })
          .filter(Boolean);
      }
    } else {
      items = parseCsvRows(rawBody);
    }

    return items
      .map((item) => normalizePlaceRecord(item, fallbackCity, fallbackState))
      .filter(Boolean);
  }

  /**
   * Geocodificação segura via OpenStreetMap Nominatim com cache em memória (24h).
   */
  async geocodeRegion({ city, state = '', neighborhood = '' } = {}) {
    const parts = [neighborhood, city, state, 'Brasil']
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    if (parts.length < 2) {
      throw new Error('Informe ao menos a cidade para localizar no mapa.');
    }
    const query = parts.join(', ');
    const cacheKey = query.toLowerCase();
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(
      query
    )}`;
    await assertSafePublicUrl(url);

    try {
      const res = await axios.get(url, {
        timeout: 6000,
        headers: {
          'User-Agent': 'NEO-Prospecting/1.0 (https://useneo.tech)',
          'Accept-Language': 'pt-BR,pt;q=0.9'
        }
      });
      const first = Array.isArray(res.data) ? res.data[0] : null;
      if (!first) {
        return null;
      }
      const value = {
        latitude: Number(first.lat),
        longitude: Number(first.lon),
        displayName: String(first.display_name || query)
      };
      if (!Number.isFinite(value.latitude) || !Number.isFinite(value.longitude)) {
        return null;
      }
      if (geocodeCache.size > 500) {
        const oldestKey = geocodeCache.keys().next().value;
        if (oldestKey) geocodeCache.delete(oldestKey);
      }
      geocodeCache.set(cacheKey, { value, expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS });
      return value;
    } catch (err) {
      logger.warn({ err: err?.message, query }, 'Falha ao geocodificar região no Nominatim');
      return null;
    }
  }
}

module.exports = new GosomClient();
module.exports.GosomClient = GosomClient;
module.exports.radiusKmToZoom = radiusKmToZoom;
module.exports.haversineKm = haversineKm;
module.exports.normalizePlaceRecord = normalizePlaceRecord;
module.exports.parseCsvRows = parseCsvRows;
