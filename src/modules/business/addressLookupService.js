/**
 * Serviço de Resolução Regional de Endereços por Nome da Rua — NEO
 *
 * Permite que a IA busque automaticamente bairro, cidade, UF e CEP quando o cliente
 * informa apenas o nome da rua e número (por texto ou áudio transcrito), usando
 * a região de atuação cadastrada da empresa (storeInfo / locations).
 *
 * - 1 resultado único na região -> RESOLVED (preenche bairro + cidade + UF + CEP)
 * - 2+ cidades/bairros na região com a mesma rua -> AMBIGUOUS (IA pergunta qual cidade/bairro)
 * - 0 resultados -> NOT_FOUND (IA pede bairro e cidade gentilmente)
 *
 * Segurança:
 * - Somente leitura (nunca grava no banco nem agenda nada).
 * - Anti-SSRF via assertSafePublicUrl antes de qualquer chamada HTTP externa.
 * - Cache em memória com TTL de 24h (máx. 500 entradas).
 */
const axios = require('axios');
const { assertSafePublicUrl } = require('../../middleware/security');
const { geocodeRegion, haversineKm } = require('../prospecting/gosomClient');
const { logger } = require('../../config');

const ADDRESS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const addressCache = new Map();

const BRAZIL_STATE_TO_UF = {
  acre: 'AC',
  alagoas: 'AL',
  amapa: 'AP',
  amazonas: 'AM',
  bahia: 'BA',
  ceara: 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  goias: 'GO',
  maranhao: 'MA',
  'mato grosso': 'MT',
  'mato grosso do sul': 'MS',
  'minas gerais': 'MG',
  para: 'PA',
  paraiba: 'PB',
  parana: 'PR',
  pernambuco: 'PE',
  piaui: 'PI',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rio grande do sul': 'RS',
  rondonia: 'RO',
  roraima: 'RR',
  'santa catarina': 'SC',
  'sao paulo': 'SP',
  sergipe: 'SE',
  tocantins: 'TO'
};

const VALID_UFS = new Set(Object.values(BRAZIL_STATE_TO_UF));

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveStateUf(rawState, isoCode = '') {
  const iso = String(isoCode || '').trim().toUpperCase();
  const isoMatch = iso.match(/^BR-([A-Z]{2})$/);
  if (isoMatch && VALID_UFS.has(isoMatch[1])) {
    return isoMatch[1];
  }
  const clean = String(rawState || '').trim().toUpperCase();
  if (VALID_UFS.has(clean)) return clean;
  const norm = normalizeText(rawState);
  return BRAZIL_STATE_TO_UF[norm] || '';
}

function parseCityStateFromAddress(addressStr = '') {
  const raw = String(addressStr || '').trim();
  if (!raw) return { city: '', state: '' };
  // Ex: "Av. Presidente Castelo Branco, 123 - Centro, Igrejinha - RS" ou "Igrejinha/RS"
  const match = raw.match(/(?:^|[,\-–]\s*)([A-Za-zÀ-ÿ\s]{2,40})\s*[-/]\s*([A-Za-z]{2})(?:\b|$)/);
  if (match) {
    const candidateUf = match[2].toUpperCase();
    if (VALID_UFS.has(candidateUf)) {
      return { city: match[1].trim(), state: candidateUf };
    }
  }
  return { city: '', state: '' };
}

/**
 * Extrai cidade, UF e coordenadas de referência do estabelecimento (tenant).
 */
function extractTenantRegion(tenant) {
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const locations = Array.isArray(storeInfo.locations) ? storeInfo.locations : [];
  const primaryLoc = locations.find((l) => l && l.isPrimary) || locations[0] || null;

  let city = String(primaryLoc?.city || storeInfo.city || '').trim();
  let state = resolveStateUf(primaryLoc?.state || storeInfo.state || '');

  if (!city || !state) {
    const parsedFromLoc = parseCityStateFromAddress(primaryLoc?.address || '');
    const parsedFromStore = parseCityStateFromAddress(storeInfo.address || '');
    if (!city) city = parsedFromLoc.city || parsedFromStore.city || '';
    if (!state) state = parsedFromLoc.state || parsedFromStore.state || '';
  }

  const rawLat = primaryLoc?.latitude ?? storeInfo.latitude;
  const rawLng = primaryLoc?.longitude ?? storeInfo.longitude;
  const latitude = rawLat !== undefined && rawLat !== null && String(rawLat).trim() !== '' ? Number(rawLat) : null;
  const longitude = rawLng !== undefined && rawLng !== null && String(rawLng).trim() !== '' ? Number(rawLng) : null;

  return {
    city,
    state,
    latitude: Number.isFinite(latitude) ? latitude : null,
    longitude: Number.isFinite(longitude) ? longitude : null
  };
}

/**
 * Separa "Rua Osvaldo Cruz, 417" caso o número venha colado no nome da rua.
 */
function splitStreetAndNumber(rawStreet = '', rawNumber = '') {
  let street = String(rawStreet || '').trim();
  let number = String(rawNumber || '').trim();

  if (!number && street) {
    const trailingNum = street.match(/^(.+?)[,\s]+(?:n[º°o.]?\s*)?(\d{1,6}[A-Za-z]?)\s*$/);
    if (trailingNum && trailingNum[1].trim().length >= 3) {
      street = trailingNum[1].replace(/[,\s]+$/, '').trim();
      number = trailingNum[2].trim();
    }
  }

  return { street, number };
}

function formatFullAddress(candidate, number = '') {
  const parts = [];
  if (candidate.street) {
    parts.push(number ? `${candidate.street}, ${number}` : candidate.street);
  }
  if (candidate.neighborhood) {
    parts.push(candidate.neighborhood);
  }
  if (candidate.city) {
    parts.push(candidate.state ? `${candidate.city} - ${candidate.state}` : candidate.city);
  } else if (candidate.state) {
    parts.push(candidate.state);
  }
  if (candidate.postcode) {
    parts.push(`CEP ${candidate.postcode}`);
  }
  return parts.join(', ');
}

function parseNominatimItem(item, fallbackStreet, baseLat, baseLng) {
  const addr = item?.address && typeof item.address === 'object' ? item.address : {};
  const street = String(
    addr.road || addr.pedestrian || addr.residential || addr.footway || addr.path || item?.name || fallbackStreet || ''
  ).trim();
  const neighborhood = String(
    addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district || addr.hamlet || ''
  ).trim();
  const city = String(addr.city || addr.town || addr.municipality || addr.village || '').trim();
  const state = resolveStateUf(addr.state, addr['ISO3166-2-lvl4']);
  const postcode = String(addr.postcode || '').trim();

  if (!city) return null;

  const lat = Number(item?.lat);
  const lon = Number(item?.lon);
  let distanceKm = null;
  if (
    Number.isFinite(baseLat) &&
    Number.isFinite(baseLng) &&
    Number.isFinite(lat) &&
    Number.isFinite(lon)
  ) {
    distanceKm = Number(haversineKm(baseLat, baseLng, lat, lon).toFixed(1));
  }

  return {
    street: street || fallbackStreet,
    neighborhood,
    city,
    state,
    postcode,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
    distanceKm
  };
}

async function defaultNominatimFetcher(url) {
  await assertSafePublicUrl(url);
  const res = await axios.get(url, {
    timeout: 6500,
    headers: {
      'User-Agent': 'NEO-AddressResolver/1.0 (https://useneo.tech)',
      'Accept-Language': 'pt-BR,pt;q=0.9'
    }
  });
  return Array.isArray(res.data) ? res.data : [];
}

/**
 * Busca uma rua na região de atuação da empresa e resolve bairro/cidade/UF/CEP.
 */
async function resolveRegionalStreetAddress({
  street: rawStreet = '',
  number: rawNumber = '',
  hintCity = '',
  hintState = '',
  tenant = null,
  maxRadiusKm = 90,
  fetcher = null
} = {}) {
  const { street, number } = splitStreetAndNumber(rawStreet, rawNumber);
  if (!street || street.length < 3) {
    return {
      status: 'NOT_FOUND',
      found: false,
      ambiguous: false,
      error: 'Informe ao menos o nome da rua para consultar na região.',
      instructionForAi: 'Peça ao cliente o nome da rua, número, bairro e cidade.'
    };
  }

  const region = extractTenantRegion(tenant);
  const effectiveHintCity = String(hintCity || '').trim();
  const effectiveState = resolveStateUf(hintState) || region.state || '';

  let baseLat = region.latitude;
  let baseLng = region.longitude;

  // Se o tenant tem cidade cadastrada mas não tem lat/lng salvo, geocodifica a cidade-sede (cache 24h)
  if ((baseLat === null || baseLng === null) && region.city && !fetcher) {
    try {
      const geo = await geocodeRegion({ city: region.city, state: region.state });
      if (geo && Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
        baseLat = geo.latitude;
        baseLng = geo.longitude;
      }
    } catch {
      // Segue sem coordenadas base
    }
  }

  const cacheKey = JSON.stringify({
    s: normalizeText(street),
    hc: normalizeText(effectiveHintCity),
    st: effectiveState,
    bc: normalizeText(region.city),
    blat: baseLat !== null ? Number(baseLat.toFixed(2)) : null,
    blng: baseLng !== null ? Number(baseLng.toFixed(2)) : null
  });

  if (!fetcher) {
    const cached = addressCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return hydrateNumberInResult(cached.value, number);
    }
  }

  const runFetch = fetcher || defaultNominatimFetcher;

  const queryParts = [street];
  if (effectiveHintCity) queryParts.push(effectiveHintCity);
  if (effectiveState) queryParts.push(effectiveState);
  queryParts.push('Brasil');

  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    countrycodes: 'br',
    limit: '10',
    q: queryParts.join(', ')
  });

  // Se não veio cidade explícita do cliente e temos coordenadas da empresa, restringimos à região (~70-80km)
  const useViewbox = !effectiveHintCity && baseLat !== null && baseLng !== null;
  if (useViewbox) {
    const latDelta = 0.65; // ~72 km norte/sul
    const lonDelta = 0.75; // ~72 km leste/oeste
    const minLon = (baseLng - lonDelta).toFixed(4);
    const maxLat = (baseLat + latDelta).toFixed(4);
    const maxLon = (baseLng + lonDelta).toFixed(4);
    const minLat = (baseLat - latDelta).toFixed(4);
    params.set('viewbox', `${minLon},${maxLat},${maxLon},${minLat}`);
    params.set('bounded', '1');
  }

  let rawItems = [];
  try {
    const primaryUrl = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
    rawItems = await runFetch(primaryUrl);

    // Fallback: se busca restrita no viewbox veio vazia, tenta no estado inteiro
    if ((!Array.isArray(rawItems) || rawItems.length === 0) && useViewbox && effectiveState) {
      const fallbackParams = new URLSearchParams({
        format: 'jsonv2',
        addressdetails: '1',
        countrycodes: 'br',
        limit: '10',
        q: `${street}, ${effectiveState}, Brasil`
      });
      const fallbackUrl = `https://nominatim.openstreetmap.org/search?${fallbackParams.toString()}`;
      rawItems = await runFetch(fallbackUrl);
    }
  } catch (err) {
    logger.warn({ err: err?.message, street, effectiveState }, 'Falha ao consultar endereço regional no Nominatim');
    return {
      status: 'NOT_FOUND',
      found: false,
      ambiguous: false,
      query: { street, number, hintCity: effectiveHintCity, hintState: effectiveState },
      regionBase: { city: region.city, state: region.state },
      instructionForAi:
        'Não consegui consultar o endereço no mapa agora. Pergunte gentilmente o bairro e a cidade ao cliente.'
    };
  }

  const parsed = (Array.isArray(rawItems) ? rawItems : [])
    .map((item) => parseNominatimItem(item, street, baseLat, baseLng))
    .filter(Boolean);

  // Filtra por UF (se conhecida) e distância máxima regional (quando não veio cidade explícita)
  const filtered = parsed.filter((cand) => {
    if (effectiveState && cand.state && cand.state !== effectiveState) return false;
    if (effectiveHintCity) {
      const normHint = normalizeText(effectiveHintCity);
      const normCandCity = normalizeText(cand.city);
      if (normHint && normCandCity && !normCandCity.includes(normHint) && !normHint.includes(normCandCity)) {
        return false;
      }
    } else if (cand.distanceKm !== null && cand.distanceKm > maxRadiusKm) {
      return false;
    }
    return true;
  });

  // Deduplica por (rua normalizada + bairro normalizado + cidade normalizada + UF)
  const dedupMap = new Map();
  for (const cand of filtered) {
    const key = [
      normalizeText(cand.street),
      normalizeText(cand.neighborhood),
      normalizeText(cand.city),
      cand.state
    ].join('|');
    const existing = dedupMap.get(key);
    if (!existing) {
      dedupMap.set(key, cand);
    } else if (!existing.postcode && cand.postcode) {
      dedupMap.set(key, cand);
    }
  }

  const candidates = Array.from(dedupMap.values()).sort((a, b) => {
    // Prioriza a cidade-sede do tenant se distância não estiver disponível
    if (a.distanceKm !== null && b.distanceKm !== null) {
      return a.distanceKm - b.distanceKm;
    }
    const normBaseCity = normalizeText(region.city);
    const aIsBase = normBaseCity && normalizeText(a.city) === normBaseCity ? 0 : 1;
    const bIsBase = normBaseCity && normalizeText(b.city) === normBaseCity ? 0 : 1;
    return aIsBase - bIsBase;
  });

  let baseResult;
  if (candidates.length === 0) {
    baseResult = {
      status: 'NOT_FOUND',
      found: false,
      ambiguous: false,
      query: { street, number: '', hintCity: effectiveHintCity, hintState: effectiveState },
      regionBase: { city: region.city, state: region.state },
      instructionForAi:
        'Não encontrei essa rua automaticamente na região. Pergunte gentilmente qual é o bairro e a cidade do atendimento.'
    };
  } else {
    // Verifica se há mais de uma cidade ou bairro distinto
    const distinctLocations = new Map();
    for (const c of candidates) {
      const locKey = `${normalizeText(c.city)}|${normalizeText(c.neighborhood)}`;
      if (!distinctLocations.has(locKey)) {
        distinctLocations.set(locKey, c);
      }
    }
    const uniqueCandidates = Array.from(distinctLocations.values()).slice(0, 5);

    if (uniqueCandidates.length === 1) {
      const match = uniqueCandidates[0];
      baseResult = {
        status: 'RESOLVED',
        found: true,
        ambiguous: false,
        address: match,
        regionBase: { city: region.city, state: region.state },
        instructionForAi:
          'Endereço encontrado na região! Confirme naturalmente o bairro e a cidade com o cliente (ex: "Fica no bairro X, em Cidade, né?") e salve o endereço completo na tag [TRIAGE_DATA].'
      };
    } else {
      baseResult = {
        status: 'AMBIGUOUS',
        found: true,
        ambiguous: true,
        candidates: uniqueCandidates,
        regionBase: { city: region.city, state: region.state },
        instructionForAi:
          'Encontrei essa rua em mais de uma cidade/bairro da região. Pergunte ao cliente de forma natural e direta em qual dessas cidades/bairros fica o endereço (cite apenas as opções retornadas).'
      };
    }
  }

  if (!fetcher) {
    if (addressCache.size > 500) {
      const oldestKey = addressCache.keys().next().value;
      if (oldestKey) addressCache.delete(oldestKey);
    }
    addressCache.set(cacheKey, { value: baseResult, expiresAt: Date.now() + ADDRESS_CACHE_TTL_MS });
  }

  return hydrateNumberInResult(baseResult, number);
}

function hydrateNumberInResult(baseResult, number) {
  if (!baseResult) return baseResult;
  if (baseResult.status === 'RESOLVED' && baseResult.address) {
    const addr = {
      ...baseResult.address,
      number: number || '',
      formatted: formatFullAddress(baseResult.address, number)
    };
    return { ...baseResult, address: addr };
  }
  if (baseResult.status === 'AMBIGUOUS' && Array.isArray(baseResult.candidates)) {
    const candidates = baseResult.candidates.map((c) => ({
      ...c,
      number: number || '',
      formatted: formatFullAddress(c, number)
    }));
    return { ...baseResult, candidates };
  }
  return {
    ...baseResult,
    query: baseResult.query ? { ...baseResult.query, number: number || '' } : undefined
  };
}

module.exports = {
  resolveRegionalStreetAddress,
  extractTenantRegion,
  splitStreetAndNumber,
  resolveStateUf,
  formatFullAddress
};
