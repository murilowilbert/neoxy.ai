const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const prisma = require('../../database/prisma');
const { logger } = require('../../config');
const tenantService = require('../tenants/tenantService');
const chatSessionService = require('../chat/chatSessionService');
const evolutionClient = require('../whatsapp/evolutionClient');
const contactCardRenderer = require('../whatsapp/contactCardRenderer');
const antiBanService = require('../whatsapp/antiBanService');
const outboundQueueService = require('../whatsapp/outboundQueueService');
const holidaysService = require('./holidaysService');
const realtimeBus = require('../realtime/realtimeBus');
const auditService = require('../audit/auditService');
const emailService = require('../notifications/emailService');
const {
  isValidEmail,
  resolveTenantContactEmail,
  resolveTenantPublicLogoUrl,
  renderTenantEmailTemplate
} = require('../notifications/emailTemplate');

const DEFAULT_AGENDA_FEATURES = {
  manualAgenda: true,
  autoConfirmation: true,
  clientSelfBooking: false,
  whatsappCommand: true,
  confirmationLeadHours: 24,
  almostFullThresholdPct: 80
};

const AGENDA_PRESETS = {
  team_only: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: false,
    whatsappCommand: true,
    confirmationLeadHours: 24,
    almostFullThresholdPct: 80
  },
  clinic_self_booking: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: true,
    whatsappCommand: true,
    confirmationLeadHours: 24,
    almostFullThresholdPct: 80
  }
};

// Mutex sequencial em memória por tenantId para impedir conflitos em marcações simultâneas
const tenantAgendaLocks = new Map();

async function withTenantAgendaLock(tenantId, fn) {
  const key = String(tenantId || 'global');
  const prev = tenantAgendaLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current, () => current);
  tenantAgendaLocks.set(key, chained);

  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (tenantAgendaLocks.get(key) === chained) {
      tenantAgendaLocks.delete(key);
    }
  }
}

function formatDurationBr(minutes) {
  const total = Math.max(15, Math.round(Number(minutes) || 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${String(m).padStart(2, '0')}min`;
}

function normalizeDigits(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function phoneVariants(phone) {
  const digits = normalizeDigits(phone);
  if (!digits) return [];
  const set = new Set([digits]);

  const add9thVariants = (localDigits) => {
    if (localDigits.length === 10) {
      const with9 = `${localDigits.slice(0, 2)}9${localDigits.slice(2)}`;
      set.add(localDigits);
      set.add(`55${localDigits}`);
      set.add(with9);
      set.add(`55${with9}`);
    } else if (localDigits.length === 11 && localDigits[2] === '9') {
      const without9 = `${localDigits.slice(0, 2)}${localDigits.slice(3)}`;
      set.add(localDigits);
      set.add(`55${localDigits}`);
      set.add(without9);
      set.add(`55${without9}`);
    } else {
      set.add(localDigits);
      set.add(`55${localDigits}`);
    }
  };

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    add9thVariants(digits.slice(2));
  } else if (digits.length === 10 || digits.length === 11) {
    add9thVariants(digits);
  }
  return Array.from(set);
}

/**
 * Compara dois telefones tolerando máscara `(51) 99910-6294`, prefixo `55` e 9º dígito celular BR.
 */
function phonesMatchByVariants(storedPhone, incomingPhone) {
  const a = phoneVariants(storedPhone);
  const b = phoneVariants(incomingPhone);
  if (a.length === 0 || b.length === 0) return false;
  const setA = new Set(a);
  return b.some((v) => setA.has(v));
}

async function isAuthorizedAgendaOperator(tenantId, customerPhone) {
  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;
  return prisma.whatsAppContact.findFirst({
    where: {
      tenantId,
      phone: { in: variants },
      canUseAgendaCommand: true
    }
  });
}

function normalizeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getTenantTimeZone(tenant) {
  return tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
}

function getDatePartsInTimeZone(date, timeZone = 'America/Sao_Paulo') {
  const d = new Date(date);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(d);
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hh = map.hour === '24' ? '00' : map.hour;
    return {
      year: Number(map.year),
      month: Number(map.month),
      day: Number(map.day),
      hour: Number(hh),
      minute: Number(map.minute),
      second: Number(map.second || 0),
      dd: String(map.day).padStart(2, '0'),
      mm: String(map.month).padStart(2, '0'),
      yyyy: String(map.year),
      hh: String(hh).padStart(2, '0'),
      min: String(map.minute).padStart(2, '0')
    };
  } catch {
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      second: d.getSeconds(),
      dd: String(d.getDate()).padStart(2, '0'),
      mm: String(d.getMonth() + 1).padStart(2, '0'),
      yyyy: String(d.getFullYear()),
      hh: String(d.getHours()).padStart(2, '0'),
      min: String(d.getMinutes()).padStart(2, '0')
    };
  }
}

function buildDateInTimeZone(year, month, day, hour = 9, minute = 0, timeZone = 'America/Sao_Paulo') {
  const targetUtcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = targetUtcGuess;
  for (let i = 0; i < 2; i++) {
    const p = getDatePartsInTimeZone(candidate, timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diff = targetUtcGuess - asUtc;
    if (diff === 0) break;
    candidate += diff;
  }
  return new Date(candidate);
}

function parseIsoDateAndTimeInZone(dateIso, timeStr = '09:00', timeZone = 'America/Sao_Paulo') {
  const dm = String(dateIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dm) return null;
  const tm = String(timeStr || '09:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  const hh = tm ? Number(tm[1]) : 9;
  const mm = tm ? Number(tm[2]) : 0;
  return buildDateInTimeZone(Number(dm[1]), Number(dm[2]), Number(dm[3]), hh, mm, timeZone);
}

function formatDateBr(date, timeZone = 'America/Sao_Paulo') {
  const p = getDatePartsInTimeZone(date, timeZone);
  return `${p.dd}/${p.mm}`;
}

function formatDateFullBr(date, timeZone = 'America/Sao_Paulo') {
  const p = getDatePartsInTimeZone(date, timeZone);
  return `${p.dd}/${p.mm}/${p.yyyy}`;
}

function formatPhoneBr(phone) {
  return contactCardRenderer.formatPhoneBr(phone);
}

function toCleanStreetCase(str) {
  const clean = String(str || '').trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean !== clean.toLowerCase()) return clean;
  const lowerWords = new Set(['de', 'da', 'do', 'dos', 'das', 'e', 'em']);
  return clean
    .split(' ')
    .map((word, idx) => {
      if (idx > 0 && lowerWords.has(word.toLowerCase())) return word.toLowerCase();
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function mergeLocalAddressPreservingNumber(previousLocal = '', incomingLocal = '') {
  const prev = String(previousLocal || '').trim();
  const nextRaw = String(incomingLocal || '').trim();
  if (!nextRaw) return '';
  const nextFormatted = toCleanStreetCase(nextRaw);
  if (!prev || /\d/.test(nextRaw)) {
    return nextFormatted;
  }
  const numMatch = prev.match(/(?:,\s*|\s+n[º°o]?\s*|\s+)(\d[\s\S]*)$/i);
  if (!numMatch || !numMatch[1]) {
    return nextFormatted;
  }
  return `${nextFormatted.replace(/,\s*$/, '')}, ${numMatch[1].trim()}`;
}

const REGIONAL_CITIES_CATALOG = [
  // Vale do Paranhana
  { name: 'Igrejinha', aliases: ['igrejinha', 'igrejina', 'igrejinhas', 'igrijinha'] },
  { name: 'Três Coroas', aliases: ['tres coroas', '3 coroas', 'tres coroa', '3 coroa'] },
  { name: 'Taquara', aliases: ['taquara', 'tacuara', 'taquara rs'] },
  { name: 'Parobé', aliases: ['parobe', 'parobe rs'] },
  { name: 'Rolante', aliases: ['rolante', 'rolanti'] },
  { name: 'Riozinho', aliases: ['riozinho', 'rio zinho'] },
  // Serra Gaúcha
  { name: 'Gramado', aliases: ['gramado'] },
  { name: 'Canela', aliases: ['canela'] },
  { name: 'São Francisco de Paula', aliases: ['sao francisco de paula', 'sao chico', 'sao francisco'] },
  { name: 'Nova Petrópolis', aliases: ['nova petropolis'] },
  { name: 'Picada Café', aliases: ['picada cafe'] },
  { name: 'Cambará do Sul', aliases: ['cambara do sul', 'cambara'] },
  { name: 'Caxias do Sul', aliases: ['caxias do sul', 'caxias'] },
  { name: 'Bento Gonçalves', aliases: ['bento goncalves'] },
  { name: 'Farroupilha', aliases: ['farroupilha'] },
  { name: 'Garibaldi', aliases: ['garibaldi'] },
  // Vale dos Sinos & Encosta da Serra
  { name: 'Nova Hartz', aliases: ['nova hartz', 'nova harts', 'nova harte', 'nova hertz'] },
  { name: 'Sapiranga', aliases: ['sapiranga'] },
  { name: 'Araricá', aliases: ['ararica'] },
  { name: 'Campo Bom', aliases: ['campo bom'] },
  { name: 'Novo Hamburgo', aliases: ['novo hamburgo'] },
  { name: 'São Leopoldo', aliases: ['sao leopoldo', 'sao leo'] },
  { name: 'Estância Velha', aliases: ['estancia velha'] },
  { name: 'Ivoti', aliases: ['ivoti'] },
  { name: 'Dois Irmãos', aliases: ['dois irmaos', '2 irmaos'] },
  { name: 'Morro Reuter', aliases: ['morro reuter'] },
  { name: 'Santa Maria do Herval', aliases: ['santa maria do herval', 'herval'] },
  { name: 'Lindolfo Collor', aliases: ['lindolfo collor', 'lindolfo'] },
  { name: 'Presidente Lucena', aliases: ['presidente lucena'] },
  { name: 'Portão', aliases: ['portao'] },
  { name: 'São Sebastião do Caí', aliases: ['sao sebastiao do cai'] },
  // Litoral & Região Metropolitana
  { name: 'Santo Antônio da Patrulha', aliases: ['santo antonio da patrulha', 'santo antonio'] },
  { name: 'Caraá', aliases: ['caraa'] },
  { name: 'Osório', aliases: ['osorio'] },
  { name: 'Tramandaí', aliases: ['tramandai'] },
  { name: 'Imbé', aliases: ['imbe'] },
  { name: 'Capão da Canoa', aliases: ['capao da canoa', 'capao'] },
  { name: 'Xangri-Lá', aliases: ['xangri la', 'xangrila'] },
  { name: 'Torres', aliases: ['torres'] },
  { name: 'Glorinha', aliases: ['glorinha'] },
  { name: 'Gravataí', aliases: ['gravatai'] },
  { name: 'Cachoeirinha', aliases: ['cachoeirinha'] },
  { name: 'Canoas', aliases: ['canoas'] },
  { name: 'Porto Alegre', aliases: ['porto alegre'] },
  { name: 'Esteio', aliases: ['esteio'] },
  { name: 'Sapucaia do Sul', aliases: ['sapucaia do sul', 'sapucaia'] },
  { name: 'Viamão', aliases: ['viamao'] },
  { name: 'Alvorada', aliases: ['alvorada'] }
];

const REGIONAL_CITY_ALIAS_MAP = (() => {
  const map = new Map();
  for (const entry of REGIONAL_CITIES_CATALOG) {
    const canonNorm = normalizeText(entry.name);
    map.set(canonNorm, entry.name);
    for (const alias of entry.aliases) {
      map.set(normalizeText(alias), entry.name);
    }
  }
  return map;
})();

function getTenantCityNames(tenant) {
  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const list = [];
  if (storeInfo.city) list.push(String(storeInfo.city).trim());
  if (Array.isArray(storeInfo.locations)) {
    for (const loc of storeInfo.locations) {
      if (loc?.city) list.push(String(loc.city).trim());
    }
  }
  return list.filter(Boolean);
}

function cleanCityCandidateText(raw = '') {
  return String(raw || '')
    .trim()
    .replace(/^(?:cidade\s*[:=-]?\s*)/i, '')
    .replace(/^(?:em|na|no|para)\s+/i, '')
    .replace(/(?:\s*[-/,]\s*(?:RS|SC|PR|SP|MG|RJ|BR))+\s*$/i, '')
    .replace(/[.,;!?]+$/g, '')
    .trim();
}

function resolveRegionalCity(raw, extraCities = []) {
  const cleaned = cleanCityCandidateText(raw);
  if (!cleaned || /\d{3,}/.test(cleaned)) return null;
  const norm = normalizeText(cleaned);
  if (!norm || norm.length < 4) return null;

  if (REGIONAL_CITY_ALIAS_MAP.has(norm)) {
    return REGIONAL_CITY_ALIAS_MAP.get(norm);
  }

  for (const ec of extraCities || []) {
    const ecClean = cleanCityCandidateText(ec);
    const ecNorm = normalizeText(ecClean);
    if (ecNorm && ecNorm === norm) return ecClean;
  }

  if (norm.length >= 5) {
    let bestCity = null;
    let bestDist = Infinity;
    for (const [aliasNorm, canonical] of REGIONAL_CITY_ALIAS_MAP.entries()) {
      if (aliasNorm.length < 5) continue;
      if (Math.abs(aliasNorm.length - norm.length) > 2) continue;
      const dist = levenshteinDistance(norm, aliasNorm);
      const maxAllowed = aliasNorm.length >= 8 ? 2 : 1;
      if (dist <= maxAllowed && dist < bestDist) {
        bestDist = dist;
        bestCity = canonical;
      }
    }
    if (bestCity) return bestCity;
  }

  return null;
}

function extractRegionalCityFromText(text = '', extraCities = []) {
  const raw = String(text || '').trim();
  if (!raw) return { city: '', strippedText: '' };

  const allAliases = Array.from(
    new Set([
      ...Array.from(REGIONAL_CITY_ALIAS_MAP.keys()),
      ...(extraCities || []).map((c) => normalizeText(cleanCityCandidateText(c))).filter(Boolean)
    ])
  ).sort((a, b) => b.length - a.length);

  // Evita falso positivo quando o nome da cidade é nome da rua (ex: "Rua Igrejinha, 120")
  const trimmedNorm = normalizeText(raw).replace(/(?:\s*[-/,]\s*rs)+$/i, '').trim();
  for (const aliasNorm of allAliases) {
    if (!aliasNorm || aliasNorm.length < 4) continue;
    if (trimmedNorm === aliasNorm) {
      return { city: resolveRegionalCity(aliasNorm, extraCities) || '', strippedText: '' };
    }
    const suffixPatterns = [
      new RegExp(`^(.+?)\\s*(?:,|\\s+[-–]\\s+|\\s+(?:em|na|no)\\s+)${aliasNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s*[-/,]\\s*rs)?\\s*$`, 'i'),
      new RegExp(`^(.+?\\d[\\da-zA-Z\\/-]*)\\s+${aliasNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s*[-/,]\\s*rs)?\\s*$`, 'i')
    ];
    for (const rx of suffixPatterns) {
      const m = normalizeText(raw).match(rx);
      if (m && m[1]) {
        // Garante que o trecho anterior não termina em prefixo de logradouro (ex: "Rua Taquara")
        const beforeClean = m[1].trim();
        if (!/(?:^|\s)(?:rua|r\.?|av\.?|avenida|travessa|estrada|rodovia|alameda|bairro)\s*$/i.test(beforeClean)) {
          const matchedCity = resolveRegionalCity(aliasNorm, extraCities);
          if (matchedCity) {
            // Preserva capitalização original do início cortando pelo tamanho aproximado no fim
            const cutRx = new RegExp(
              `(?:,|\\s+[-–]\\s+|\\s+(?:em|na|no)\\s+|\\s+)${aliasNorm
                .split(' ')
                .map((w) => w.split('').map((ch) => `[${ch}àáâãéêíóôõúüç]`).join(''))
                .join('\\s+')}(?:\\s*[-/,]\\s*RS)?\\s*$`,
              'i'
            );
            const cutOrig = raw.replace(cutRx, '').trim();
            return {
              city: matchedCity,
              strippedText: cutOrig || raw
            };
          }
        }
      }
    }
  }
  return { city: '', strippedText: raw };
}

function splitAddressAndCity(fullAddress = '', explicitCity = '', extraCities = []) {
  const cleanFull = String(fullAddress || '')
    .trim()
    .replace(/(?:,|\s*[-–]\s*)?\s*CEP\s*:?\s*\d{5}-?\d{3}\s*$/i, '')
    .trim();
  const cleanExplicitCity = String(explicitCity || '').trim();
  if (cleanExplicitCity) {
    const canonicalExplicit = resolveRegionalCity(cleanExplicitCity, extraCities) || cleanCityCandidateText(cleanExplicitCity);
    let localOnly = cleanFull;
    if (localOnly) {
      const escaped = canonicalExplicit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const escapedRaw = cleanExplicitCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      localOnly = localOnly
        .replace(new RegExp(`(?:,|\\s+[-–]|\\s+(?:em|na|no))\\s*(?:${escaped}|${escapedRaw})(?:\\s*[-/]\\s*[A-Z]{2})?\\s*$`, 'i'), '')
        .trim();
    }
    return { localAddress: localOnly, city: canonicalExplicit };
  }

  if (!cleanFull) {
    return { localAddress: '', city: '' };
  }

  const regionalAtEnd = extractRegionalCityFromText(cleanFull, extraCities);
  if (regionalAtEnd.city) {
    return {
      localAddress: regionalAtEnd.strippedText,
      city: regionalAtEnd.city
    };
  }

  // Separa último segmento por vírgula ou travessão quando parecer nome de cidade (ex: "Igrejinha" ou "Igrejinha - RS")
  const commaParts = cleanFull.split(/\s*,\s*/).filter(Boolean);
  if (commaParts.length >= 2) {
    const last = commaParts[commaParts.length - 1];
    const resolvedLast = resolveRegionalCity(last, extraCities);
    if (resolvedLast) {
      return {
        localAddress: commaParts.slice(0, -1).join(', '),
        city: resolvedLast
      };
    }
    const looksLikeStreetOrNeighborhood =
      /^(?:rua|r\.|av\.?|avenida|travessa|estrada|rodovia|alameda|n[º°]?|casa|apto?|ap\b|sala|lote|quadra|qd|bloco|centro|bairro|vila)\b/i.test(
        last
      ) || /\d/.test(last);

    if (!looksLikeStreetOrNeighborhood && last.length >= 3 && last.length <= 42) {
      return {
        localAddress: commaParts.slice(0, -1).join(', '),
        city: last
      };
    }
  }

  const dashMatch = cleanFull.match(/^(.+?)\s+[-–]\s+([A-Za-zÀ-ÿ\s]{3,32}(?:\s*[-/]\s*[A-Z]{2})?)$/);
  if (dashMatch && !/\d/.test(dashMatch[2])) {
    const resolvedDash = resolveRegionalCity(dashMatch[2], extraCities);
    return {
      localAddress: dashMatch[1].trim(),
      city: resolvedDash || dashMatch[2].trim()
    };
  }

  return { localAddress: cleanFull, city: '' };
}

function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function tokenSimilarity(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 4) return 0;
  const dist = levenshteinDistance(a, b);
  return Math.max(0, 1 - dist / maxLen);
}

function scoreNameMatch(queryNorm, candidateStr) {
  const cNorm = normalizeText(candidateStr);
  if (!cNorm || !queryNorm || cNorm.length < 3 || queryNorm.length < 3) return 0;
  if (cNorm === queryNorm) return 100;

  const queryTokens = queryNorm.split(/\s+/).filter((t) => t.length >= 2);
  const candidateTokens = cNorm.split(/\s+/).filter((t) => t.length >= 2);
  if (queryTokens.length === 0) return 0;

  const matched = queryTokens.filter((tok) => cNorm.includes(tok));
  if (matched.length === queryTokens.length) {
    if (queryTokens.length >= 2 || queryTokens[0].length >= 4) {
      return 75 + Math.min(15, queryTokens.length * 4);
    }
  }

  // Similaridade fuzzy entre tokens (tolera variações de transcrição de áudio, ex: "Líllian" vs "Lilian")
  let fuzzyTotal = 0;
  let fuzzyHits = 0;
  for (const qt of queryTokens) {
    if (qt.length < 4) {
      if (candidateTokens.includes(qt)) fuzzyHits += 1;
      continue;
    }
    let bestSim = 0;
    for (const ct of candidateTokens) {
      const sim = ct.includes(qt) || qt.includes(ct) ? 0.92 : tokenSimilarity(qt, ct);
      if (sim > bestSim) bestSim = sim;
    }
    if (bestSim >= 0.76) {
      fuzzyHits += 1;
      fuzzyTotal += bestSim;
    }
  }
  if (fuzzyHits === queryTokens.length && (queryTokens.length >= 2 || fuzzyTotal / Math.max(1, queryTokens.length) >= 0.8)) {
    return Math.round(64 + Math.min(20, (fuzzyTotal / Math.max(1, queryTokens.length)) * 18));
  }

  // Prefixo só conta com fronteira de palavra completa (evita confundir nomes parecidos sem sobrenome igual)
  if (cNorm.length >= 4 && (cNorm.startsWith(`${queryNorm} `) || queryNorm.startsWith(`${cNorm} `))) {
    return 62;
  }
  return 0;
}

/**
 * Busca em 3 níveis para rascunho da agenda:
 * 1) Cadastro de Clientes (`Client`)
 * 2) Contatos sincronizados do WhatsApp (`WhatsAppContact`) + foto de perfil
 * 3) Não encontrado -> `(A preencher)`
 */
async function resolveContactForAgendaDraft(
  tenantId,
  customerName,
  explicitPhone = '',
  instanceName = null,
  overrideCfg = null
) {
  const cleanExplicit = normalizeDigits(explicitPhone);
  if (cleanExplicit.length >= 10 && cleanExplicit.length <= 13) {
    return {
      phone: cleanExplicit,
      source: 'operator_provided',
      matchedName: customerName || null,
      avatarUrl: null,
      addressHint: null
    };
  }

  const queryNorm = normalizeText(customerName);
  if (!queryNorm || queryNorm === 'cliente') {
    return {
      phone: '',
      source: 'not_found',
      matchedName: null,
      avatarUrl: null,
      addressHint: null
    };
  }

  // Nível 1: Clientes cadastrados no sistema
  try {
    const clients = await prisma.client.findMany({
      where: { tenantId },
      select: {
        id: true,
        tradeName: true,
        legalName: true,
        representativeName: true,
        phone: true,
        linkedContactPhone: true,
        avatarUrl: true,
        address: true
      }
    });

    let bestClient = null;
    let bestScore = 0;
    for (const c of clients) {
      const phoneDigits = normalizeDigits(c.linkedContactPhone || c.phone);
      if (phoneDigits.length < 8) continue;
      const score = Math.max(
        scoreNameMatch(queryNorm, c.tradeName),
        scoreNameMatch(queryNorm, c.legalName),
        scoreNameMatch(queryNorm, c.representativeName)
      );
      if (score > bestScore) {
        bestScore = score;
        bestClient = c;
      }
    }

    if (bestClient && bestScore >= 60) {
      return {
        phone: normalizeDigits(bestClient.linkedContactPhone || bestClient.phone),
        source: 'client_registry',
        matchedName: bestClient.tradeName || bestClient.legalName || bestClient.representativeName,
        avatarUrl: bestClient.avatarUrl || null,
        addressHint: bestClient.address || null
      };
    }
  } catch (err) {
    logger.debug({ err: err?.message, tenantId }, 'Falha silenciosa ao buscar cliente em Client');
  }

  // Nível 2: Contatos do WhatsApp (`WhatsAppContact` — busca tanto no nome salvo `name` quanto no nome público `pushName`)
  try {
    const contacts = await prisma.whatsAppContact.findMany({
      where: { tenantId },
      select: {
        id: true,
        phone: true,
        name: true,
        pushName: true,
        avatarUrl: true,
        pinned: true,
        updatedAt: true
      }
    });

    let bestContact = null;
    let bestScore = -1;
    let bestSavedScore = -1;

    for (const ct of contacts) {
      const phoneDigits = normalizeDigits(ct.phone);
      if (phoneDigits.length < 8) continue;
      const savedScore = scoreNameMatch(queryNorm, ct.name);
      const pushScore = scoreNameMatch(queryNorm, ct.pushName);
      const combinedScore =
        ct.name && ct.pushName && ct.name !== ct.pushName
          ? scoreNameMatch(queryNorm, `${ct.name} ${ct.pushName}`)
          : 0;
      const score = Math.max(savedScore, pushScore, combinedScore);
      if (score < 60) continue;

      const isBetter =
        score > bestScore ||
        (score === bestScore && savedScore > bestSavedScore) ||
        (score === bestScore && savedScore === bestSavedScore && Boolean(ct.pinned) && !bestContact?.pinned) ||
        (score === bestScore &&
          savedScore === bestSavedScore &&
          Boolean(ct.pinned) === Boolean(bestContact?.pinned) &&
          new Date(ct.updatedAt || 0).getTime() > new Date(bestContact?.updatedAt || 0).getTime());

      if (isBetter) {
        bestScore = score;
        bestSavedScore = savedScore;
        bestContact = ct;
      }
    }

    if (bestContact && bestScore >= 60) {
      let avatarUrl = bestContact.avatarUrl || null;
      if (!avatarUrl && instanceName) {
        avatarUrl = await evolutionClient
          .fetchProfilePictureUrl(instanceName, bestContact.phone, overrideCfg)
          .catch(() => null);
        if (avatarUrl) {
          await prisma.whatsAppContact
            .update({ where: { id: bestContact.id }, data: { avatarUrl } })
            .catch(() => {});
        }
      }
      return {
        phone: normalizeDigits(bestContact.phone),
        source: 'whatsapp_contact',
        matchedName: bestContact.name || bestContact.pushName || customerName,
        avatarUrl: avatarUrl || null,
        addressHint: null
      };
    }
  } catch (err) {
    logger.debug({ err: err?.message, tenantId }, 'Falha silenciosa ao buscar contato em WhatsAppContact');
  }

  // Nível 3: Não encontrado
  return {
    phone: '',
    source: 'not_found',
    matchedName: null,
    avatarUrl: null,
    addressHint: null
  };
}

function formatAgendaConfirmationMessage(
  draft,
  conflictInfo = { hasConflict: false, conflicts: [] },
  timeZone = 'America/Sao_Paulo',
  availabilityInfo = null
) {
  const isEdit = draft?.mode === 'EDIT' && Boolean(draft?.editAppointmentId);
  const prev = draft?.previousSummary || {};
  const dateFull = formatDateFullBr(draft.scheduledAt, timeZone);
  const timeBr = formatTimeBr(draft.scheduledAt, timeZone);
  const durationLabel = formatDurationBr(draft.durationMinutes || 60);
  const phoneDisplay = draft.customerPhone ? `*${formatPhoneBr(draft.customerPhone)}*` : '(A preencher)';
  const localDisplay = draft.localAddress ? `*${draft.localAddress}*` : '(A preencher)';
  const cityDisplay = draft.city ? `*${draft.city}*` : '(A preencher)';
  const serviceDisplay = draft.serviceTitle ? `*${draft.serviceTitle}*` : '(A preencher)';

  const warnings = [];
  if (conflictInfo?.hasConflict) {
    warnings.push(
      `⚠️ _Atenção: já existe "${conflictInfo.conflicts[0].title}" próximo deste horário._`
    );
  }
  if (availabilityInfo) {
    if (availabilityInfo.code === 'DAY_CLOSED') {
      warnings.push(
        `⚠️ _Atenção: dia fechado (${availabilityInfo.dayAvailability?.holidayName ? `Feriado: ${availabilityInfo.dayAvailability.holidayName}` : availabilityInfo.dayAvailability?.reason || 'fora do expediente'})._`
      );
    } else if (availabilityInfo.code === 'INSUFFICIENT_DURATION') {
      warnings.push(
        `⚠️ _Atenção: o horário não comporta a duração inteira (${durationLabel}) dentro do expediente._`
      );
    } else if (availabilityInfo.dayAvailability?.status === 'full') {
      warnings.push(`⚠️ _Atenção: este dia está cheio (100% ocupado)._`);
    } else if (availabilityInfo.dayAvailability?.status === 'almost_full') {
      warnings.push(
        `⚠️ _Atenção: este dia está quase cheio (${availabilityInfo.dayAvailability.occupancyPct}% ocupado)._`
      );
    }
  }
  const conflictWarning = warnings.length > 0 ? `${warnings.join('\n')}\n` : '';

  const diffTag = (currentVal, prevVal) =>
    isEdit && prevVal && String(prevVal).trim() !== String(currentVal).trim()
      ? ` _(antes: ${prevVal})_`
      : '';

  const header = isEdit ? '_*Confirmar Alteração na Agenda:*_' : '_*Confirmar Agendamento:*_';
  const footer = isEdit
    ? '_Digite *"Sim"* para salvar a alteração!_'
    : '_Digite *"Sim"* para confirmar!_';

  return (
    `${header}\n` +
    `=========================\n` +
    `Nome: *${draft.customerName || 'Cliente'}*${diffTag(draft.customerName || 'Cliente', prev.customerName)}\n` +
    `Celular: ${phoneDisplay}\n` +
    `Data: *${dateFull}*${diffTag(dateFull, prev.dateFull)}\n` +
    `Horário: *${timeBr}h*${diffTag(`${timeBr}h`, prev.timeBr ? `${prev.timeBr}h` : '')}\n` +
    `Duração: *${durationLabel}*${diffTag(durationLabel, prev.durationLabel || '')}\n` +
    `Local: ${localDisplay}${diffTag(draft.localAddress || '', prev.localAddress)}\n` +
    `Cidade: ${cityDisplay}${diffTag(draft.city || '', prev.city)}\n` +
    `Serviço: ${serviceDisplay}${diffTag(draft.serviceTitle || '', prev.serviceTitle)}\n` +
    `=========================\n` +
    `${conflictWarning}` +
    `${footer}`
  );
}

function formatDateIsoLocal(date, timeZone = 'America/Sao_Paulo') {
  const p = getDatePartsInTimeZone(date, timeZone);
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

function formatTimeBr(date, timeZone = 'America/Sao_Paulo') {
  const p = getDatePartsInTimeZone(date, timeZone);
  return `${p.hh}:${p.min}`;
}

function parseTimeToMinutes(hhmm) {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeAlmostFullThreshold(value, fallback = 80) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(50, Math.min(99, Math.round(n)));
}

function getAgendaFeatures(tenant) {
  const raw = tenant?.parsedSettings?.agendaFeatures || {};
  const lead = Number(raw.confirmationLeadHours);
  return {
    manualAgenda: raw.manualAgenda !== false,
    autoConfirmation: raw.autoConfirmation !== false,
    clientSelfBooking: Boolean(raw.clientSelfBooking),
    whatsappCommand: raw.whatsappCommand !== false,
    confirmationLeadHours: Number.isFinite(lead) && lead >= 1 && lead <= 168 ? lead : 24,
    almostFullThresholdPct: normalizeAlmostFullThreshold(raw.almostFullThresholdPct, 80)
  };
}

async function updateTenantAgendaFeatures(slug, payload = {}) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }

  let nextFeatures;
  const current = getAgendaFeatures(tenant);
  if (payload.preset && AGENDA_PRESETS[payload.preset]) {
    nextFeatures = {
      ...AGENDA_PRESETS[payload.preset],
      almostFullThresholdPct:
        payload.almostFullThresholdPct !== undefined
          ? normalizeAlmostFullThreshold(payload.almostFullThresholdPct, current.almostFullThresholdPct)
          : current.almostFullThresholdPct
    };
  } else {
    const lead = Number(payload.confirmationLeadHours);
    nextFeatures = {
      manualAgenda:
        typeof payload.manualAgenda === 'boolean' ? payload.manualAgenda : current.manualAgenda,
      autoConfirmation:
        typeof payload.autoConfirmation === 'boolean'
          ? payload.autoConfirmation
          : current.autoConfirmation,
      clientSelfBooking:
        typeof payload.clientSelfBooking === 'boolean'
          ? payload.clientSelfBooking
          : current.clientSelfBooking,
      whatsappCommand:
        typeof payload.whatsappCommand === 'boolean'
          ? payload.whatsappCommand
          : current.whatsappCommand,
      confirmationLeadHours:
        Number.isFinite(lead) && lead >= 1 && lead <= 168
          ? Math.round(lead)
          : current.confirmationLeadHours,
      almostFullThresholdPct:
        payload.almostFullThresholdPct !== undefined
          ? normalizeAlmostFullThreshold(payload.almostFullThresholdPct, current.almostFullThresholdPct)
          : current.almostFullThresholdPct
    };
  }

  // Garante módulo 'appointments' ativo se qualquer sub-função estiver ativada
  const currentModules = Array.isArray(tenant.parsedModules) ? [...tenant.parsedModules] : [];
  const metaUpdates = {};
  if (payload.enableModule && !currentModules.includes('appointments')) {
    metaUpdates.enabledModules = [...currentModules, 'appointments'];
  }

  // Mantém aiToolPolicies sincronizado quando clientSelfBooking é alterado via rota/preset legado de agenda
  const toolGovernanceService = require('../ai/toolGovernanceService');
  const currentPolicies = toolGovernanceService.resolveStoredToolPolicies(tenant);
  const nextPolicies =
    nextFeatures.clientSelfBooking !== current.clientSelfBooking
      ? {
          ...currentPolicies,
          manage_appointments: nextFeatures.clientSelfBooking ? 'DIRECT' : 'OFF',
          query_availability: nextFeatures.clientSelfBooking ? 'ON' : 'OFF',
          send_appointment_confirmation: nextFeatures.clientSelfBooking ? 'DIRECT' : 'OFF',
          human_handoff: 'ON'
        }
      : currentPolicies;

  const updated = await tenantService.updateTenantSettings(
    slug,
    { agendaFeatures: nextFeatures, aiToolPolicies: nextPolicies },
    metaUpdates
  );

  return {
    tenant: updated,
    agendaFeatures: getAgendaFeatures(updated)
  };
}

/**
 * Permite ao próprio tenant ajustar o limiar de ocupação "Quase cheio" (%) sem alterar flags de Super Admin.
 */
async function updateTenantAgendaPreferences(slug, { almostFullThresholdPct } = {}) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }
  const current = getAgendaFeatures(tenant);
  const nextThreshold = normalizeAlmostFullThreshold(almostFullThresholdPct, current.almostFullThresholdPct);
  const nextFeatures = {
    ...current,
    almostFullThresholdPct: nextThreshold
  };
  const updated = await tenantService.updateTenantSettings(slug, { agendaFeatures: nextFeatures });
  realtimeBus.emitTenantEvent(updated.id, 'appointments_updated', { reason: 'preferences' });
  return {
    tenant: updated,
    agendaFeatures: getAgendaFeatures(updated)
  };
}

function createHttpError(statusCode, message, code = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

function isValidIanaTimeZone(tz) {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function isValidCalendarDateIso(dateStr) {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

function buildDefaultWeeklySchedule() {
  return {
    '0': [],
    '1': [{ start: '08:00', end: '18:00' }],
    '2': [{ start: '08:00', end: '18:00' }],
    '3': [{ start: '08:00', end: '18:00' }],
    '4': [{ start: '08:00', end: '18:00' }],
    '5': [{ start: '08:00', end: '18:00' }],
    '6': [{ start: '08:00', end: '18:00' }]
  };
}

function normalizeAdminBusinessHours(rawBh = {}) {
  const bh = rawBh && typeof rawBh === 'object' && !Array.isArray(rawBh) ? rawBh : {};
  const timezone = isValidIanaTimeZone(bh.timezone) ? bh.timezone.trim() : 'America/Sao_Paulo';
  const autoNationalHolidays = bh.autoNationalHolidays !== false;

  const dayKeyMap = [
    ['0', 'domingo'],
    ['1', 'segunda'],
    ['2', 'terca'],
    ['3', 'quarta'],
    ['4', 'quinta'],
    ['5', 'sexta'],
    ['6', 'sabado']
  ];

  const rawSchedule = bh.schedule && typeof bh.schedule === 'object' && !Array.isArray(bh.schedule)
    ? bh.schedule
    : null;
  const defaults = buildDefaultWeeklySchedule();
  const schedule = {};

  if (!rawSchedule || Object.keys(rawSchedule).length === 0) {
    Object.assign(schedule, defaults);
  } else {
    for (const [numKey, legacyKey] of dayKeyMap) {
      let rawIntervals = null;
      if (Array.isArray(rawSchedule[numKey])) {
        rawIntervals = rawSchedule[numKey];
      } else if (rawSchedule[legacyKey] && typeof rawSchedule[legacyKey] === 'object') {
        const legacyDay = rawSchedule[legacyKey];
        if (legacyDay.closed) {
          rawIntervals = [];
        } else if (Array.isArray(legacyDay.periods)) {
          rawIntervals = legacyDay.periods;
        } else if (legacyDay.open && legacyDay.close) {
          rawIntervals = [{ start: legacyDay.open, end: legacyDay.close }];
        } else {
          rawIntervals = [];
        }
      } else {
        rawIntervals = defaults[numKey];
      }

      schedule[numKey] = rawIntervals
        .map((r) => {
          const sMin = parseTimeToMinutes(r?.start ?? r?.open);
          const eMin = parseTimeToMinutes(r?.end ?? r?.close);
          if (sMin === null || eMin === null || eMin <= sMin) return null;
          return { start: minutesToTime(sMin), end: minutesToTime(eMin), _s: sMin };
        })
        .filter(Boolean)
        .sort((a, b) => a._s - b._s)
        .map(({ start, end }) => ({ start, end }));
    }
  }

  const rawExceptions = Array.isArray(bh.exceptions) ? bh.exceptions : [];
  const exceptions = rawExceptions
    .filter((ex) => ex && typeof ex === 'object' && isValidCalendarDateIso(ex.date))
    .map((ex) => {
      const exTypeRaw = String(ex.type || '').trim().toLowerCase();
      const type = exTypeRaw === 'horario_especial' ? 'horario_especial' : 'closed';
      const reason = String(ex.reason || '').trim();
      const returnDate = ex.returnDate ? String(ex.returnDate).trim() : '';
      if (type === 'horario_especial') {
        const openMin = parseTimeToMinutes(ex.specialHours?.open ?? ex.open);
        const closeMin = parseTimeToMinutes(ex.specialHours?.close ?? ex.close);
        if (openMin === null || closeMin === null || closeMin <= openMin) return null;
        return {
          date: String(ex.date).trim(),
          type,
          reason: reason || 'Horário especial',
          ...(returnDate ? { returnDate } : {}),
          specialHours: { open: minutesToTime(openMin), close: minutesToTime(closeMin) }
        };
      }
      return {
        date: String(ex.date).trim(),
        type: 'closed',
        reason: reason || 'Fechado',
        ...(returnDate ? { returnDate } : {})
      };
    })
    .filter(Boolean);

  return {
    timezone,
    schedule,
    exceptions,
    autoNationalHolidays
  };
}

function getTenantParsedSettingsSafe(tenant) {
  if (tenant?.parsedSettings && typeof tenant.parsedSettings === 'object') {
    return tenant.parsedSettings;
  }
  if (typeof tenant?.settings === 'string') {
    try {
      return JSON.parse(tenant.settings || '{}');
    } catch {
      return {};
    }
  }
  return {};
}

function parseProfessionalScopes(raw) {
  const valid = ['inbox', 'sales', 'agenda'];
  if (raw === null || raw === undefined || raw === '') return [...valid];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [...valid];
    }
  }
  if (!Array.isArray(list)) return [...valid];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const key = String(item || '').trim().toLowerCase();
    if (valid.includes(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function hasAgendaScope(prof) {
  return parseProfessionalScopes(prof?.availableScopes).includes('agenda');
}

async function getAdminAgendaState(tenant) {
  if (!tenant?.id) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }
  const [services, professionals] = await Promise.all([
    prisma.serviceItem.findMany({
      where: { tenantId: tenant.id },
      orderBy: { name: 'asc' }
    }),
    prisma.professional.findMany({
      where: { tenantId: tenant.id },
      orderBy: { name: 'asc' }
    })
  ]);
  const settings = getTenantParsedSettingsSafe(tenant);
  return {
    businessHours: normalizeAdminBusinessHours(settings.businessHours),
    agendaFeatures: getAgendaFeatures(tenant),
    services,
    professionals: professionals.map((p) => ({
      ...p,
      availableScopes: parseProfessionalScopes(p.availableScopes)
    }))
  };
}

async function updateAdminAgendaHours(slug, payload = {}, actor = null) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createHttpError(400, 'Payload de horários inválido.');
  }

  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }

  const rawBeforeBh =
    tenant.parsedSettings?.businessHours &&
    typeof tenant.parsedSettings.businessHours === 'object' &&
    !Array.isArray(tenant.parsedSettings.businessHours)
      ? tenant.parsedSettings.businessHours
      : {};
  const currentNormalized = normalizeAdminBusinessHours(rawBeforeBh);

  let nextTimezone = currentNormalized.timezone;
  if (payload.timezone !== undefined) {
    if (!isValidIanaTimeZone(payload.timezone)) {
      throw createHttpError(400, 'Fuso horário IANA inválido.');
    }
    nextTimezone = payload.timezone.trim();
  }

  let nextAutoNationalHolidays = currentNormalized.autoNationalHolidays;
  if (payload.autoNationalHolidays !== undefined) {
    if (typeof payload.autoNationalHolidays !== 'boolean') {
      throw createHttpError(400, 'O campo autoNationalHolidays deve ser booleano.');
    }
    nextAutoNationalHolidays = payload.autoNationalHolidays;
  }

  let nextSchedule = currentNormalized.schedule;
  if (payload.schedule !== undefined) {
    if (!payload.schedule || typeof payload.schedule !== 'object' || Array.isArray(payload.schedule)) {
      throw createHttpError(400, 'O cronograma semanal (schedule) deve ser um objeto.');
    }
    const validDayKeys = new Set(['0', '1', '2', '3', '4', '5', '6']);
    for (const k of Object.keys(payload.schedule)) {
      if (!validDayKeys.has(String(k))) {
        throw createHttpError(400, `Dia da semana inválido no cronograma: "${k}". Use chaves de "0" a "6".`);
      }
    }
    nextSchedule = { ...currentNormalized.schedule };
    for (const dayKey of ['0', '1', '2', '3', '4', '5', '6']) {
      if (!Object.prototype.hasOwnProperty.call(payload.schedule, dayKey)) continue;
      const rawDayIntervals = payload.schedule[dayKey];
      if (!Array.isArray(rawDayIntervals)) {
        throw createHttpError(400, `Os intervalos do dia "${dayKey}" devem ser uma lista.`);
      }
      if (rawDayIntervals.length > 6) {
        throw createHttpError(400, `Máximo de 6 intervalos por dia excedido no dia "${dayKey}".`);
      }
      const validatedIntervals = [];
      for (const item of rawDayIntervals) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          throw createHttpError(400, `Intervalo inválido no dia "${dayKey}".`);
        }
        const startMin = parseTimeToMinutes(item.start);
        const endMin = parseTimeToMinutes(item.end);
        if (startMin === null || endMin === null || endMin <= startMin) {
          throw createHttpError(
            400,
            `Horário inválido no dia "${dayKey}": informe início e fim válidos (HH:mm) com fim posterior ao início.`
          );
        }
        validatedIntervals.push({
          start: minutesToTime(startMin),
          end: minutesToTime(endMin),
          _s: startMin
        });
      }
      validatedIntervals.sort((a, b) => a._s - b._s);
      nextSchedule[dayKey] = validatedIntervals.map(({ start, end }) => ({ start, end }));
    }
  }

  let nextExceptions = currentNormalized.exceptions;
  if (payload.exceptions !== undefined) {
    if (!Array.isArray(payload.exceptions)) {
      throw createHttpError(400, 'O campo exceptions deve ser uma lista.');
    }
    const validatedExceptions = [];
    for (const ex of payload.exceptions) {
      if (!ex || typeof ex !== 'object' || Array.isArray(ex)) {
        throw createHttpError(400, 'Exceção de calendário inválida.');
      }
      const dateStr = String(ex.date || '').trim();
      if (!isValidCalendarDateIso(dateStr)) {
        throw createHttpError(400, `Data de exceção inválida: "${dateStr}". Use YYYY-MM-DD com uma data real.`);
      }
      const exType = String(ex.type || '').trim();
      if (exType !== 'closed' && exType !== 'horario_especial') {
        throw createHttpError(400, 'Tipo de exceção inválido. Use "closed" ou "horario_especial".');
      }
      const reason = String(ex.reason || '').trim().slice(0, 200);
      if (!reason) {
        throw createHttpError(400, `Informe o motivo da exceção para a data ${dateStr}.`);
      }
      const returnDate = ex.returnDate !== undefined && ex.returnDate !== null
        ? String(ex.returnDate).trim().slice(0, 40)
        : '';
      if (returnDate && /^\d{4}-\d{2}-\d{2}$/.test(returnDate) && !isValidCalendarDateIso(returnDate)) {
        throw createHttpError(400, `Data de retorno inválida para ${dateStr}: "${returnDate}".`);
      }

      if (exType === 'horario_especial') {
        if (!ex.specialHours || typeof ex.specialHours !== 'object' || Array.isArray(ex.specialHours)) {
          throw createHttpError(400, `Informe specialHours { open, close } para o horário especial de ${dateStr}.`);
        }
        const openMin = parseTimeToMinutes(ex.specialHours.open);
        const closeMin = parseTimeToMinutes(ex.specialHours.close);
        if (openMin === null || closeMin === null || closeMin <= openMin) {
          throw createHttpError(
            400,
            `Horário especial inválido em ${dateStr}: fechamento deve ser posterior à abertura.`
          );
        }
        validatedExceptions.push({
          date: dateStr,
          type: 'horario_especial',
          reason,
          ...(returnDate ? { returnDate } : {}),
          specialHours: {
            open: minutesToTime(openMin),
            close: minutesToTime(closeMin)
          }
        });
      } else {
        validatedExceptions.push({
          date: dateStr,
          type: 'closed',
          reason,
          ...(returnDate ? { returnDate } : {})
        });
      }
    }
    nextExceptions = validatedExceptions;
  }

  const nextBusinessHours = {
    ...rawBeforeBh,
    timezone: nextTimezone,
    schedule: nextSchedule,
    exceptions: nextExceptions,
    autoNationalHolidays: nextAutoNationalHolidays
  };

  const updated = await tenantService.updateTenantSettings(slug, {
    businessHours: nextBusinessHours
  });

  await auditService.recordAuditLog({
    tenantId: updated.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : actor ? 'USER' : 'SYSTEM',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_UPDATE_AGENDA_HOURS',
    entityType: 'TenantSettings',
    entityId: updated.id,
    before: currentNormalized,
    after: normalizeAdminBusinessHours(updated.parsedSettings?.businessHours),
    metadata: { tenantSlug: updated.slug }
  });

  realtimeBus.emitTenantEvent(updated.id, 'appointments_updated', { reason: 'admin_hours' });
  realtimeBus.emitTenantEvent(updated.id, 'data_updated', { entity: 'business_hours' });

  return {
    tenant: updated,
    businessHours: normalizeAdminBusinessHours(updated.parsedSettings?.businessHours)
  };
}

async function updateAdminAgendaThreshold(slug, thresholdPct, actor = null) {
  if (
    thresholdPct === undefined ||
    thresholdPct === null ||
    typeof thresholdPct === 'boolean' ||
    Array.isArray(thresholdPct) ||
    String(thresholdPct).trim() === ''
  ) {
    throw createHttpError(400, 'O limite para "Quase cheio" deve ser um número entre 50% e 99%.');
  }
  const n = Number(thresholdPct);
  if (!Number.isFinite(n) || n < 50 || n > 99) {
    throw createHttpError(400, 'O limite para "Quase cheio" deve ficar entre 50% e 99%.');
  }

  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }

  const rawFeatures =
    tenant.parsedSettings?.agendaFeatures &&
    typeof tenant.parsedSettings.agendaFeatures === 'object' &&
    !Array.isArray(tenant.parsedSettings.agendaFeatures)
      ? tenant.parsedSettings.agendaFeatures
      : {};
  const beforeThreshold = getAgendaFeatures(tenant).almostFullThresholdPct;
  const nextThreshold = Math.round(n);
  const nextFeatures = {
    ...getAgendaFeatures(tenant),
    ...rawFeatures,
    almostFullThresholdPct: nextThreshold
  };

  const updated = await tenantService.updateTenantSettings(slug, {
    agendaFeatures: nextFeatures
  });

  await auditService.recordAuditLog({
    tenantId: updated.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : actor ? 'USER' : 'SYSTEM',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_UPDATE_AGENDA_THRESHOLD',
    entityType: 'TenantSettings',
    entityId: updated.id,
    before: { almostFullThresholdPct: beforeThreshold },
    after: { almostFullThresholdPct: nextThreshold },
    metadata: { tenantSlug: updated.slug }
  });

  realtimeBus.emitTenantEvent(updated.id, 'appointments_updated', { reason: 'admin_threshold' });
  realtimeBus.emitTenantEvent(updated.id, 'data_updated', { entity: 'agenda_threshold' });

  return {
    tenant: updated,
    agendaFeatures: getAgendaFeatures(updated)
  };
}

async function updateAdminServiceDuration(tenant, serviceId, { durationMinutes, active } = {}, actor = null) {
  if (!tenant?.id) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }
  const existing = await prisma.serviceItem.findFirst({
    where: { id: String(serviceId || ''), tenantId: tenant.id }
  });
  if (!existing) {
    throw createHttpError(404, 'Serviço não encontrado neste estabelecimento.');
  }

  if (
    durationMinutes === undefined ||
    durationMinutes === null ||
    typeof durationMinutes === 'boolean' ||
    Array.isArray(durationMinutes) ||
    String(durationMinutes).trim() === ''
  ) {
    throw createHttpError(400, 'A duração padrão do serviço deve ser um inteiro entre 15 e 480 minutos.');
  }
  const dur = Number(durationMinutes);
  if (!Number.isInteger(dur) || dur < 15 || dur > 480) {
    throw createHttpError(400, 'A duração padrão do serviço deve ser um inteiro entre 15 e 480 minutos.');
  }

  if (active !== undefined && typeof active !== 'boolean') {
    throw createHttpError(400, 'O campo active do serviço deve ser booleano.');
  }

  const updateData = {
    durationMinutes: dur,
    ...(typeof active === 'boolean' ? { active } : {})
  };

  const updated = await prisma.serviceItem.update({
    where: { id: existing.id },
    data: updateData
  });

  await auditService.recordAuditLog({
    tenantId: tenant.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : actor ? 'USER' : 'SYSTEM',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_UPDATE_SERVICE_DURATION',
    entityType: 'ServiceItem',
    entityId: existing.id,
    before: {
      id: existing.id,
      name: existing.name,
      durationMinutes: existing.durationMinutes,
      active: existing.active
    },
    after: {
      id: updated.id,
      name: updated.name,
      durationMinutes: updated.durationMinutes,
      active: updated.active
    },
    metadata: { tenantSlug: tenant.slug || null }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'service', serviceId: updated.id });
  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { reason: 'admin_service_duration', serviceId: updated.id });

  return updated;
}

async function upsertAdminProfessional(tenant, data = {}, actor = null) {
  if (!tenant?.id) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createHttpError(400, 'Dados do profissional inválidos.');
  }

  const idStr = data.id ? String(data.id).trim() : '';
  let existing = null;
  if (idStr) {
    existing = await prisma.professional.findFirst({
      where: { id: idStr, tenantId: tenant.id }
    });
    if (!existing) {
      throw createHttpError(404, 'Profissional não encontrado neste estabelecimento.');
    }
  }

  const name = String(data.name || '').trim();
  if (name.length < 2 || name.length > 100) {
    throw createHttpError(400, 'O nome do profissional deve ter entre 2 e 100 caracteres.');
  }

  let commissionPct = existing ? Number(existing.commissionPct ?? 30) : 30;
  if (data.commissionPct !== undefined && data.commissionPct !== null && String(data.commissionPct).trim() !== '') {
    if (typeof data.commissionPct === 'boolean' || Array.isArray(data.commissionPct)) {
      throw createHttpError(400, 'A comissão deve ser um número entre 0 e 100.');
    }
    const pct = Number(data.commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      throw createHttpError(400, 'A comissão deve ser um número entre 0 e 100.');
    }
    commissionPct = Math.round(pct * 100) / 100;
  }

  if (data.active !== undefined && typeof data.active !== 'boolean') {
    throw createHttpError(400, 'O campo active do profissional deve ser booleano.');
  }

  const role = data.role !== undefined
    ? String(data.role || '').trim().slice(0, 80) || 'Especialista'
    : existing?.role || 'Especialista';
  const specialty = data.specialty !== undefined
    ? String(data.specialty || '').trim().slice(0, 120) || null
    : existing?.specialty ?? null;
  const phone = data.phone !== undefined
    ? String(data.phone || '').trim().slice(0, 32) || null
    : existing?.phone ?? null;
  const active = typeof data.active === 'boolean' ? data.active : existing ? existing.active : true;

  const payload = {
    name,
    role,
    specialty,
    phone,
    commissionPct,
    active
  };
  if (data.availableScopes !== undefined) {
    payload.availableScopes = JSON.stringify(parseProfessionalScopes(data.availableScopes));
  } else if (!existing) {
    payload.availableScopes = JSON.stringify(['inbox', 'sales', 'agenda']);
  }

  const saved = existing
    ? await prisma.professional.update({
        where: { id: existing.id },
        data: payload
      })
    : await prisma.professional.create({
        data: {
          tenantId: tenant.id,
          ...payload
        }
      });

  const savedScopes = parseProfessionalScopes(saved.availableScopes);

  await auditService.recordAuditLog({
    tenantId: tenant.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : actor ? 'USER' : 'SYSTEM',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_UPSERT_PROFESSIONAL',
    entityType: 'Professional',
    entityId: saved.id,
    before: existing
      ? {
          id: existing.id,
          name: existing.name,
          role: existing.role,
          specialty: existing.specialty,
          phone: existing.phone,
          commissionPct: existing.commissionPct,
          active: existing.active,
          availableScopes: parseProfessionalScopes(existing.availableScopes)
        }
      : null,
    after: {
      id: saved.id,
      name: saved.name,
      role: saved.role,
      specialty: saved.specialty,
      phone: saved.phone,
      commissionPct: saved.commissionPct,
      active: saved.active,
      availableScopes: savedScopes
    },
    metadata: { tenantSlug: tenant.slug || null }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'professional', professionalId: saved.id });
  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { reason: 'admin_professional', professionalId: saved.id });

  return {
    ...saved,
    availableScopes: savedScopes
  };
}

async function deleteAdminProfessional(tenant, professionalId, actor = null) {
  if (!tenant?.id) {
    throw createHttpError(404, 'Estabelecimento não encontrado.');
  }
  const existing = await prisma.professional.findFirst({
    where: { id: String(professionalId || ''), tenantId: tenant.id }
  });
  if (!existing) {
    throw createHttpError(404, 'Profissional não encontrado neste estabelecimento.');
  }

  await prisma.professional.deleteMany({
    where: { id: existing.id, tenantId: tenant.id }
  });

  await auditService.recordAuditLog({
    tenantId: tenant.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : actor ? 'USER' : 'SYSTEM',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: 'ADMIN_DELETE_PROFESSIONAL',
    entityType: 'Professional',
    entityId: existing.id,
    before: {
      id: existing.id,
      name: existing.name,
      role: existing.role,
      specialty: existing.specialty,
      phone: existing.phone,
      commissionPct: existing.commissionPct,
      active: existing.active
    },
    after: null,
    metadata: { tenantSlug: tenant.slug || null }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { entity: 'professional', professionalId: existing.id });
  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { reason: 'admin_professional_deleted', professionalId: existing.id });

  return { deleted: true, id: existing.id };
}

/**
 * Emite notificação direta no Sino do painel para o tenant proprietário.
 */
async function createAgendaBellNotification(tenantId, { title, message, category = 'NEWS' }) {
  try {
    const notif = await prisma.systemNotification.create({
      data: {
        title: String(title || 'Atualização na Agenda').slice(0, 120),
        message: String(message || '').slice(0, 1000),
        category,
        targetTenantId: tenantId,
        adminOnly: false,
        linkTab: 'appointments',
        createdByName: 'Agenda NEO',
        active: true
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'notifications_updated', { notificationId: notif.id });
    return notif;
  } catch (err) {
    logger.warn({ err: err.message, tenantId }, 'Falha ao criar notificação da agenda no sino');
    return null;
  }
}

/**
 * Helpers internos de cálculo de expediente, equipe, ocupação e conflitos por duração.
 */
function parseDateIsoParts(dateIso, timeZone = 'America/Sao_Paulo') {
  const m = String(dateIso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const weekday = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0)).getUTCDay();
    return {
      year: y,
      month: mo,
      day: d,
      dow: weekday,
      iso: `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    };
  }
  const nowParts = getDatePartsInTimeZone(new Date(), timeZone);
  const weekday = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day, 12, 0, 0)).getUTCDay();
  return {
    year: nowParts.year,
    month: nowParts.month,
    day: nowParts.day,
    dow: weekday,
    iso: `${nowParts.yyyy}-${nowParts.mm}-${nowParts.dd}`
  };
}

function getDayBoundsInTimeZone(dateIso, timeZone = 'America/Sao_Paulo') {
  const p = parseDateIsoParts(dateIso, timeZone);
  const dayStart = buildDateInTimeZone(p.year, p.month, p.day, 0, 0, timeZone);
  const nextDay = new Date(Date.UTC(p.year, p.month - 1, p.day + 1, 12, 0, 0));
  const nextStart = buildDateInTimeZone(
    nextDay.getUTCFullYear(),
    nextDay.getUTCMonth() + 1,
    nextDay.getUTCDate(),
    0,
    0,
    timeZone
  );
  return {
    parts: p,
    dayStart,
    dayEnd: new Date(nextStart.getTime() - 1)
  };
}

function getHolidayMapForYear(year, cache = null) {
  const y = Number(year) || new Date().getFullYear();
  if (cache && cache.has(y)) return cache.get(y);
  const list = holidaysService.buildLocalBrazilHolidays(y) || [];
  const map = new Map();
  for (const h of list) {
    if (h?.date) map.set(h.date, h);
  }
  if (cache) cache.set(y, map);
  return map;
}

function extractPeriodsFromException(ex) {
  if (!ex) return [];
  if (Array.isArray(ex.periods) && ex.periods.length > 0) {
    return ex.periods
      .map((p) => ({ open: p.open || p.start, close: p.close || p.end }))
      .filter((p) => parseTimeToMinutes(p.open) !== null && parseTimeToMinutes(p.close) !== null);
  }
  const spOpen = ex.specialHours?.open || ex.open || '';
  const spClose = ex.specialHours?.close || ex.close || '';
  if (parseTimeToMinutes(spOpen) !== null && parseTimeToMinutes(spClose) !== null) {
    return [{ open: spOpen, close: spClose }];
  }
  return [];
}

/**
 * Resolve metadados de funcionamento de uma data com prioridade estrita:
 *   1. Exceções cadastradas (`closed`/`fechado` ou `horario_especial`) — permite abrir ou fechar datas específicas, inclusive feriados
 *   2. Feriados nacionais (prioridade sobre horário semanal regular; aparecem sempre na agenda)
 *   3. Horário comercial semanal (`businessHours.schedule`)
 */
function getDayScheduleMeta(tenant, dateIso, holidayCache = null) {
  const tz = getTenantTimeZone(tenant);
  const parts = parseDateIsoParts(dateIso, tz);
  const bh = tenant?.parsedSettings?.businessHours || {};
  const exceptions = Array.isArray(bh.exceptions) ? bh.exceptions : [];
  const customException = exceptions.find((ex) => ex && ex.date === parts.iso) || null;
  const holidayMap = getHolidayMapForYear(parts.year, holidayCache);
  const holidayHit = holidayMap.get(parts.iso) || null;
  const autoNationalHolidays = bh.autoNationalHolidays !== false;

  const isHoliday = Boolean(holidayHit && autoNationalHolidays);
  const holidayName = isHoliday ? holidayHit.name : null;

  // Prioridade 1: exceção explícita (fechado ou horário especial)
  if (customException) {
    const exType = String(customException.type || '').toLowerCase();
    if (exType === 'closed' || exType === 'fechado') {
      return {
        date: parts.iso,
        isOpen: false,
        source: 'exception_closed',
        isHoliday,
        holidayName,
        isSpecialHours: false,
        specialHoursReason: null,
        reason: customException.reason || (holidayName ? `Feriado: ${holidayName}` : 'Fechado (exceção cadastrada)'),
        periods: []
      };
    }
    if (exType === 'horario_especial') {
      const spPeriods = extractPeriodsFromException(customException);
      if (spPeriods.length > 0) {
        return {
          date: parts.iso,
          isOpen: true,
          source: 'exception_special',
          isHoliday,
          holidayName,
          isSpecialHours: true,
          specialHoursReason: customException.reason || 'Horário especial',
          reason: null,
          periods: spPeriods
        };
      }
    }
  }

  // Prioridade 2: feriado nacional (fechado por padrão quando não há horario_especial)
  if (isHoliday && holidayHit) {
    return {
      date: parts.iso,
      isOpen: false,
      source: 'holiday',
      isHoliday: true,
      holidayName: holidayHit.name,
      isSpecialHours: false,
      specialHoursReason: null,
      reason: `Feriado: ${holidayHit.name}`,
      periods: []
    };
  }

  // Prioridade 3: horário comercial semanal
  const dayKeys = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const dayKey = dayKeys[parts.dow];
  const numericKey = String(parts.dow);
  let periods = [];

  if (bh.schedule && Array.isArray(bh.schedule[numericKey])) {
    const ranges = bh.schedule[numericKey];
    periods = ranges
      .map((r) => ({ open: r.start || r.open, close: r.end || r.close }))
      .filter((r) => parseTimeToMinutes(r.open) !== null && parseTimeToMinutes(r.close) !== null);
    if (periods.length === 0) {
      return {
        date: parts.iso,
        isOpen: false,
        source: 'weekly_closed',
        isHoliday: false,
        holidayName: null,
        isSpecialHours: false,
        specialHoursReason: null,
        reason: 'Estabelecimento fechado neste dia da semana',
        periods: []
      };
    }
  } else if (bh.schedule && bh.schedule[dayKey]) {
    const dayCfg = bh.schedule[dayKey];
    if (dayCfg.closed) {
      return {
        date: parts.iso,
        isOpen: false,
        source: 'weekly_closed',
        isHoliday: false,
        holidayName: null,
        isSpecialHours: false,
        specialHoursReason: null,
        reason: 'Estabelecimento fechado neste dia da semana',
        periods: []
      };
    }
    if (Array.isArray(dayCfg.periods) && dayCfg.periods.length > 0) {
      periods = dayCfg.periods
        .map((p) => ({ open: p.open || p.start, close: p.close || p.end }))
        .filter((r) => parseTimeToMinutes(r.open) !== null && parseTimeToMinutes(r.close) !== null);
    } else if (dayCfg.open && dayCfg.close) {
      periods = [{ open: dayCfg.open, close: dayCfg.close }];
    }
    if (periods.length === 0) {
      return {
        date: parts.iso,
        isOpen: false,
        source: 'weekly_closed',
        isHoliday: false,
        holidayName: null,
        isSpecialHours: false,
        specialHoursReason: null,
        reason: 'Estabelecimento fechado neste dia da semana',
        periods: []
      };
    }
  } else {
    // Fallback comercial padrão (Seg-Sáb 08:00-18:00)
    if (parts.dow === 0) {
      return {
        date: parts.iso,
        isOpen: false,
        source: 'weekly_closed',
        isHoliday: false,
        holidayName: null,
        isSpecialHours: false,
        specialHoursReason: null,
        reason: 'Fechado aos domingos',
        periods: []
      };
    }
    periods = [{ open: '08:00', close: '18:00' }];
  }

  const normalizedPeriods = periods
    .map((p) => {
      const startMin = parseTimeToMinutes(p.open);
      const endMin = parseTimeToMinutes(p.close);
      return startMin !== null && endMin !== null && endMin > startMin
        ? { open: minutesToTime(startMin), close: minutesToTime(endMin), startMin, endMin }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.startMin - b.startMin);

  if (normalizedPeriods.length === 0) {
    return {
      date: parts.iso,
      isOpen: false,
      source: 'weekly_closed',
      isHoliday,
      holidayName,
      isSpecialHours: false,
      specialHoursReason: null,
      reason: 'Sem horários configurados para este dia',
      periods: []
    };
  }

  return {
    date: parts.iso,
    isOpen: true,
    source: 'weekly_schedule',
    isHoliday,
    holidayName,
    isSpecialHours: false,
    specialHoursReason: null,
    reason: null,
    periods: normalizedPeriods
  };
}

function getMinutesOfDayInTimeZone(date, timeZone = 'America/Sao_Paulo') {
  const p = getDatePartsInTimeZone(date, timeZone);
  return p.hour * 60 + p.minute;
}

function intervalOverlaps(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

function checkIntervalBlockedByAppointments(slotStart, slotEnd, dayAppts, { professionalId = null, activeProfessionalsCount = 1, timeZone = 'America/Sao_Paulo', targetDateIso = '' } = {}) {
  const overlapping = [];
  for (const appt of dayAppts) {
    const aDateParts = getDatePartsInTimeZone(appt.scheduledAt, timeZone);
    if (targetDateIso && `${aDateParts.yyyy}-${aDateParts.mm}-${aDateParts.dd}` !== targetDateIso) continue;
    const aStart = aDateParts.hour * 60 + aDateParts.minute;
    const aDur = Math.max(15, Number(appt.agreedDuration || appt.service?.durationMinutes || 60));
    const aEnd = aStart + aDur;
    if (intervalOverlaps(slotStart, slotEnd, aStart, aEnd)) {
      overlapping.push({ appt, aStart, aEnd, aDur });
    }
  }
  if (overlapping.length === 0) return { blocked: false, conflicts: [] };

  const capacity = Math.max(1, Number(activeProfessionalsCount) || 1);
  if (professionalId) {
    const profHits = overlapping.filter((o) => {
      if (o.appt.professionalId && String(o.appt.professionalId) === String(professionalId)) return true;
      // Quando há somente 1 profissional ativo, compromisso sem profissional ocupa a mesma agenda
      if (!o.appt.professionalId && capacity <= 1) return true;
      return false;
    });
    return { blocked: profHits.length > 0, conflicts: profHits.map((h) => h.appt) };
  }

  // Sem profissional especificado: bloqueia se a equipe inteira estiver ocupada no intervalo
  if (capacity <= 1) {
    return { blocked: true, conflicts: overlapping.map((h) => h.appt) };
  }

  // Sweep line: verifica pico de atendimentos simultâneos dentro de [slotStart, slotEnd)
  const events = [];
  for (const o of overlapping) {
    const s = Math.max(slotStart, o.aStart);
    const e = Math.min(slotEnd, o.aEnd);
    if (e > s) {
      events.push({ t: s, delta: 1 });
      events.push({ t: e, delta: -1 });
    }
  }
  events.sort((a, b) => a.t - b.t || a.delta - b.delta);
  let concurrent = 0;
  let peak = 0;
  for (const ev of events) {
    concurrent += ev.delta;
    if (concurrent > peak) peak = concurrent;
  }
  return { blocked: peak >= capacity, conflicts: peak >= capacity ? overlapping.map((h) => h.appt) : [] };
}

function computeOccupancyStats({ periods, dayAppts, professionalId = null, activeProfessionalsCount = 1, timeZone = 'America/Sao_Paulo', targetDateIso = '' }) {
  const normalizedPeriods = (periods || [])
    .map((p) => {
      const startMin = typeof p.startMin === 'number' ? p.startMin : parseTimeToMinutes(p.open);
      const endMin = typeof p.endMin === 'number' ? p.endMin : parseTimeToMinutes(p.close);
      return startMin !== null && endMin !== null && endMin > startMin ? { startMin, endMin } : null;
    })
    .filter(Boolean);

  const openMinutes = normalizedPeriods.reduce((acc, p) => acc + (p.endMin - p.startMin), 0);
  const capacityCount = professionalId ? 1 : Math.max(1, Number(activeProfessionalsCount) || 1);
  const totalCapacityMinutes = openMinutes * capacityCount;

  let bookedMinutes = 0;
  for (const appt of dayAppts) {
    if (professionalId) {
      const matchesProf =
        (appt.professionalId && String(appt.professionalId) === String(professionalId)) ||
        (!appt.professionalId && Math.max(1, Number(activeProfessionalsCount) || 1) <= 1);
      if (!matchesProf) continue;
    }
    const aParts = getDatePartsInTimeZone(appt.scheduledAt, timeZone);
    if (targetDateIso && `${aParts.yyyy}-${aParts.mm}-${aParts.dd}` !== targetDateIso) continue;
    const aStart = aParts.hour * 60 + aParts.minute;
    const aDur = Math.max(15, Number(appt.agreedDuration || appt.service?.durationMinutes || 60));
    const aEnd = aStart + aDur;
    for (const p of normalizedPeriods) {
      const overlapStart = Math.max(aStart, p.startMin);
      const overlapEnd = Math.min(aEnd, p.endMin);
      if (overlapEnd > overlapStart) bookedMinutes += overlapEnd - overlapStart;
    }
  }

  const occupancyPct =
    totalCapacityMinutes > 0
      ? Math.min(100, Math.round((bookedMinutes / totalCapacityMinutes) * 100))
      : 100;

  return { openMinutes, capacityCount, totalCapacityMinutes, bookedMinutes, occupancyPct };
}

function classifyDayStatus({ isOpen, availableCount, occupancyPct, almostFullThresholdPct = 80 }) {
  if (!isOpen) return { status: 'closed', statusLabel: 'Fechado' };
  if (availableCount === 0 || occupancyPct >= 100) return { status: 'full', statusLabel: 'Cheio' };
  if (occupancyPct >= almostFullThresholdPct) return { status: 'almost_full', statusLabel: 'Quase cheio' };
  return { status: 'available', statusLabel: 'Disponível' };
}

function computeDayAvailabilityFromLoadedData({
  tenant,
  dateIso,
  durationMinutes = 60,
  professionalId = null,
  dayAppts = [],
  activeProfessionalsCount = 1,
  includePastToday = false,
  holidayCache = null
}) {
  const tz = getTenantTimeZone(tenant);
  const dur = Math.max(15, Math.min(480, Number(durationMinutes) || 60));
  const threshold = getAgendaFeatures(tenant).almostFullThresholdPct;
  const meta = getDayScheduleMeta(tenant, dateIso, holidayCache);

  const relevantAppts = (dayAppts || []).filter((a) => {
    if (a.status === 'CANCELLED' || a.confirmationStatus === 'DECLINED') return false;
    const ap = getDatePartsInTimeZone(a.scheduledAt, tz);
    return `${ap.yyyy}-${ap.mm}-${ap.dd}` === meta.date;
  });

  if (!meta.isOpen) {
    return {
      date: meta.date,
      isOpen: false,
      status: 'closed',
      statusLabel: 'Fechado',
      occupancyPct: 0,
      almostFullThresholdPct: threshold,
      isHoliday: meta.isHoliday,
      holidayName: meta.holidayName,
      isSpecialHours: meta.isSpecialHours,
      specialHoursReason: meta.specialHoursReason,
      reason: meta.reason,
      periods: [],
      durationMinutes: dur,
      bookedMinutes: 0,
      totalCapacityMinutes: 0,
      activeProfessionalsCount: Math.max(1, Number(activeProfessionalsCount) || 1),
      busyCount: relevantAppts.length,
      slots: [],
      availableTimes: []
    };
  }

  const normalizedPeriods = meta.periods.map((p) => {
    const startMin = typeof p.startMin === 'number' ? p.startMin : parseTimeToMinutes(p.open);
    const endMin = typeof p.endMin === 'number' ? p.endMin : parseTimeToMinutes(p.close);
    return { open: minutesToTime(startMin), close: minutesToTime(endMin), startMin, endMin };
  });

  const occ = computeOccupancyStats({
    periods: normalizedPeriods,
    dayAppts: relevantAppts,
    professionalId,
    activeProfessionalsCount,
    timeZone: tz,
    targetDateIso: meta.date
  });

  const nowParts = getDatePartsInTimeZone(new Date(), tz);
  const todayIso = `${nowParts.yyyy}-${nowParts.mm}-${nowParts.dd}`;
  const isToday = meta.date === todayIso;
  const nowMinutes = nowParts.hour * 60 + nowParts.minute + 15;
  const parts = parseDateIsoParts(meta.date, tz);
  const stepMinutes = dur < 30 ? 15 : 30;
  const slots = [];

  for (const period of normalizedPeriods) {
    for (let cursor = period.startMin; cursor + dur <= period.endMin; cursor += stepMinutes) {
      const slotEnd = cursor + dur;
      const isPast = isToday && !includePastToday && cursor < nowMinutes;
      const blockCheck = checkIntervalBlockedByAppointments(cursor, slotEnd, relevantAppts, {
        professionalId,
        activeProfessionalsCount,
        timeZone: tz,
        targetDateIso: meta.date
      });
      const timeStr = minutesToTime(cursor);
      const slotDate = buildDateInTimeZone(
        parts.year,
        parts.month,
        parts.day,
        Math.floor(cursor / 60),
        cursor % 60,
        tz
      );
      slots.push({
        time: timeStr,
        endTime: minutesToTime(slotEnd),
        iso: slotDate.toISOString(),
        available: !isPast && !blockCheck.blocked
      });
    }
  }

  const availableTimes = slots.filter((s) => s.available).map((s) => s.time);
  const classified = classifyDayStatus({
    isOpen: true,
    availableCount: availableTimes.length,
    occupancyPct: occ.occupancyPct,
    almostFullThresholdPct: threshold
  });

  return {
    date: meta.date,
    isOpen: true,
    status: classified.status,
    statusLabel: classified.statusLabel,
    occupancyPct: occ.occupancyPct,
    almostFullThresholdPct: threshold,
    isHoliday: meta.isHoliday,
    holidayName: meta.holidayName,
    isSpecialHours: meta.isSpecialHours,
    specialHoursReason: meta.specialHoursReason,
    reason: null,
    periods: normalizedPeriods.map((p) => ({ open: p.open, close: p.close })),
    durationMinutes: dur,
    bookedMinutes: occ.bookedMinutes,
    totalCapacityMinutes: occ.totalCapacityMinutes,
    activeProfessionalsCount: Math.max(1, Number(activeProfessionalsCount) || 1),
    busyCount: relevantAppts.length,
    slots,
    availableTimes
  };
}

/**
 * Calcula conflitos de horário na agenda de um tenant considerando duração real do serviço e equipe.
 * Aceita chamada posicional (tenantId, scheduledAt, durationMinutes, excludeId, professionalId)
 * ou com objeto de opções como 4º argumento ({ excludeId, excludeAppointmentId, professionalId }).
 */
async function checkSlotConflict(
  tenantId,
  scheduledAt,
  durationMinutes = 60,
  excludeIdOrOptions = null,
  professionalIdArg = null
) {
  const start = new Date(scheduledAt);
  if (Number.isNaN(start.getTime())) return { hasConflict: false, conflicts: [] };
  const dur = Math.max(15, Number(durationMinutes) || 60);

  let excludeId = null;
  let professionalId = professionalIdArg;
  if (excludeIdOrOptions && typeof excludeIdOrOptions === 'object') {
    excludeId = excludeIdOrOptions.excludeAppointmentId || excludeIdOrOptions.excludeId || null;
    if (excludeIdOrOptions.professionalId !== undefined) {
      professionalId = excludeIdOrOptions.professionalId || null;
    }
  } else if (excludeIdOrOptions) {
    excludeId = String(excludeIdOrOptions);
  }

  const timeZone = 'America/Sao_Paulo';
  const startParts = getDatePartsInTimeZone(start, timeZone);
  const dateIso = `${startParts.yyyy}-${startParts.mm}-${startParts.dd}`;
  const { dayStart, dayEnd } = getDayBoundsInTimeZone(dateIso, timeZone);

  const where = {
    tenantId,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (excludeId) {
    where.id = { not: String(excludeId) };
  }

  const [sameDay, rawActiveProfs] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { service: true, professional: true },
      orderBy: { scheduledAt: 'asc' }
    }),
    prisma.professional.findMany({
      where: { tenantId, active: true },
      select: { id: true, availableScopes: true }
    })
  ]);
  const activeProfs = rawActiveProfs.filter(hasAgendaScope);

  const startMin = startParts.hour * 60 + startParts.minute;
  const endMin = startMin + dur;
  const blockCheck = checkIntervalBlockedByAppointments(startMin, endMin, sameDay, {
    professionalId: professionalId ? String(professionalId) : null,
    activeProfessionalsCount: Math.max(1, activeProfs.length),
    timeZone,
    targetDateIso: dateIso
  });

  return {
    hasConflict: blockCheck.blocked,
    conflicts: blockCheck.conflicts.map((c) => ({
      id: c.id,
      title: c.title || c.service?.name || 'Compromisso',
      customerName: c.customerName,
      scheduledAt: c.scheduledAt,
      professionalId: c.professionalId || null,
      professionalName: c.professional?.name || null,
      durationMinutes: Number(c.agreedDuration || c.service?.durationMinutes || 60)
    }))
  };
}

async function resolveServiceDuration(tenantId, { durationMinutes, serviceId } = {}) {
  if (durationMinutes !== undefined && durationMinutes !== null && durationMinutes !== '') {
    const parsed = Number(durationMinutes);
    if (Number.isFinite(parsed) && parsed > 0) return Math.max(15, Math.min(480, Math.round(parsed)));
  }
  if (serviceId) {
    const srv = await prisma.serviceItem.findFirst({
      where: { id: String(serviceId), tenantId },
      select: { durationMinutes: true }
    });
    if (srv?.durationMinutes) return Math.max(15, Math.min(480, Number(srv.durationMinutes)));
  }
  return 60;
}

/**
 * Motor completo de disponibilidade e ocupação diária.
 * Cruza horários comerciais, exceções/horários especiais, feriados, equipe responsável e duração inteira.
 */
async function getDayAvailability(
  tenant,
  dateIso,
  { durationMinutes, serviceId = null, professionalId = null, excludeAppointmentId = null, includePastToday = false } = {}
) {
  const tz = getTenantTimeZone(tenant);
  const parts = parseDateIsoParts(dateIso, tz);
  const dur = await resolveServiceDuration(tenant.id, { durationMinutes, serviceId });
  const { dayStart, dayEnd } = getDayBoundsInTimeZone(parts.iso, tz);

  const where = {
    tenantId: tenant.id,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (excludeAppointmentId) {
    where.id = { not: String(excludeAppointmentId) };
  }

  const [existing, rawActiveProfs] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: { service: true, professional: true },
      orderBy: { scheduledAt: 'asc' }
    }),
    prisma.professional.findMany({
      where: { tenantId: tenant.id, active: true },
      select: { id: true, availableScopes: true }
    })
  ]);
  const activeProfs = rawActiveProfs.filter(hasAgendaScope);

  return computeDayAvailabilityFromLoadedData({
    tenant,
    dateIso: parts.iso,
    durationMinutes: dur,
    professionalId: professionalId ? String(professionalId) : null,
    dayAppts: existing,
    activeProfessionalsCount: Math.max(1, activeProfs.length),
    includePastToday
  });
}

/**
 * Wrapper compatível com chamadas legadas de getAvailableSlots(tenant, dateIso, durationMinutes, professionalId).
 */
async function getAvailableSlots(tenant, dateIso, durationMinutes = 60, professionalId = null) {
  return getDayAvailability(tenant, dateIso, { durationMinutes, professionalId });
}

/**
 * Retorna resumo de ocupação, status e feriados/exceções para todos os dias de um mês (1 query de agendamentos).
 */
async function getMonthAvailabilitySummary(
  tenant,
  yearMonth,
  { durationMinutes = 60, serviceId = null, professionalId = null } = {}
) {
  const tz = getTenantTimeZone(tenant);
  const nowParts = getDatePartsInTimeZone(new Date(), tz);
  const mmMatch = String(yearMonth || '').match(/^(\d{4})-(\d{2})$/);
  const year = mmMatch ? Number(mmMatch[1]) : nowParts.year;
  const month = mmMatch ? Number(mmMatch[2]) : nowParts.month;
  const normalizedMonth = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const dur = await resolveServiceDuration(tenant.id, { durationMinutes, serviceId });
  const monthStart = buildDateInTimeZone(year, month, 1, 0, 0, tz);
  const nextMonth = new Date(Date.UTC(year, month, 1, 12, 0, 0));
  const monthEnd = new Date(
    buildDateInTimeZone(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 1, 0, 0, tz).getTime() - 1
  );

  const [monthAppts, rawActiveProfs] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        tenantId: tenant.id,
        scheduledAt: { gte: monthStart, lte: monthEnd },
        status: { not: 'CANCELLED' },
        confirmationStatus: { not: 'DECLINED' }
      },
      include: { service: true },
      orderBy: { scheduledAt: 'asc' }
    }),
    prisma.professional.findMany({
      where: { tenantId: tenant.id, active: true },
      select: { id: true, name: true, availableScopes: true },
      orderBy: { name: 'asc' }
    })
  ]);
  const activeProfs = rawActiveProfs.filter(hasAgendaScope).map(({ id, name }) => ({ id, name }));

  const apptsByDay = new Map();
  for (const a of monthAppts) {
    const ap = getDatePartsInTimeZone(a.scheduledAt, tz);
    const k = `${ap.yyyy}-${ap.mm}-${ap.dd}`;
    const arr = apptsByDay.get(k) || [];
    arr.push(a);
    apptsByDay.set(k, arr);
  }

  const holidayCache = new Map();
  const days = {};
  const holidays = [];
  const threshold = getAgendaFeatures(tenant).almostFullThresholdPct;

  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateIso = `${normalizedMonth}-${String(d).padStart(2, '0')}`;
    const dayAppts = apptsByDay.get(dateIso) || [];
    const av = computeDayAvailabilityFromLoadedData({
      tenant,
      dateIso,
      durationMinutes: dur,
      professionalId: professionalId ? String(professionalId) : null,
      dayAppts,
      activeProfessionalsCount: Math.max(1, activeProfs.length),
      includePastToday: true,
      holidayCache
    });
    let byProfessional = undefined;
    if (!professionalId && activeProfs.length > 1 && av.isOpen) {
      byProfessional = activeProfs.map((p) => {
        const pAv = computeDayAvailabilityFromLoadedData({
          tenant,
          dateIso,
          durationMinutes: dur,
          professionalId: p.id,
          dayAppts,
          activeProfessionalsCount: 1,
          includePastToday: true,
          holidayCache
        });
        return {
          id: p.id,
          name: p.name,
          occupancyPct: pAv.occupancyPct,
          status: pAv.status,
          statusLabel: pAv.statusLabel
        };
      });
    }
    days[dateIso] = {
      date: av.date,
      isOpen: av.isOpen,
      status: av.status,
      statusLabel: av.statusLabel,
      occupancyPct: av.occupancyPct,
      isHoliday: av.isHoliday,
      holidayName: av.holidayName,
      isSpecialHours: av.isSpecialHours,
      specialHoursReason: av.specialHoursReason,
      reason: av.reason,
      periods: av.periods,
      availableCount: av.availableTimes.length,
      busyCount: av.busyCount,
      bookedMinutes: av.bookedMinutes,
      totalCapacityMinutes: av.totalCapacityMinutes,
      nextFreeTime: av.availableTimes[0] || null,
      ...(byProfessional ? { byProfessional } : {})
    };
    if (av.isHoliday || av.isSpecialHours) {
      holidays.push({
        date: av.date,
        dateBr: `${String(d).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
        name: av.holidayName || av.specialHoursReason || av.reason || 'Data especial',
        isHoliday: av.isHoliday,
        isSpecialHours: av.isSpecialHours,
        isOpen: av.isOpen,
        periods: av.periods
      });
    }
  }

  return {
    month: normalizedMonth,
    durationMinutes: dur,
    almostFullThresholdPct: threshold,
    activeProfessionalsCount: Math.max(1, activeProfs.length),
    professionals: activeProfs,
    days,
    holidays
  };
}

/**
 * Encontra os próximos dias disponíveis (comportando a duração inteira do serviço).
 */
async function findNextAvailableDays(
  tenant,
  { fromDate = null, durationMinutes = 60, serviceId = null, professionalId = null, limit = 5, maxDaysAhead = 45 } = {}
) {
  const tz = getTenantTimeZone(tenant);
  const startParts = parseDateIsoParts(fromDate, tz);
  const dur = await resolveServiceDuration(tenant.id, { durationMinutes, serviceId });
  const maxLimit = Math.max(1, Math.min(14, Number(limit) || 5));
  const horizon = Math.max(7, Math.min(90, Number(maxDaysAhead) || 45));

  const rangeStart = buildDateInTimeZone(startParts.year, startParts.month, startParts.day, 0, 0, tz);
  const endUtc = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + horizon, 12, 0, 0));
  const rangeEnd = buildDateInTimeZone(endUtc.getUTCFullYear(), endUtc.getUTCMonth() + 1, endUtc.getUTCDate(), 23, 59, tz);

  const [allAppts, rawActiveProfs] = await Promise.all([
    prisma.appointment.findMany({
      where: {
        tenantId: tenant.id,
        scheduledAt: { gte: rangeStart, lte: rangeEnd },
        status: { not: 'CANCELLED' },
        confirmationStatus: { not: 'DECLINED' }
      },
      include: { service: true },
      orderBy: { scheduledAt: 'asc' }
    }),
    prisma.professional.findMany({
      where: { tenantId: tenant.id, active: true },
      select: { id: true, availableScopes: true }
    })
  ]);
  const activeProfs = rawActiveProfs.filter(hasAgendaScope);

  const apptsByDay = new Map();
  for (const a of allAppts) {
    const ap = getDatePartsInTimeZone(a.scheduledAt, tz);
    const k = `${ap.yyyy}-${ap.mm}-${ap.dd}`;
    const arr = apptsByDay.get(k) || [];
    arr.push(a);
    apptsByDay.set(k, arr);
  }

  const holidayCache = new Map();
  const weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const results = [];

  for (let offset = 0; offset < horizon && results.length < maxLimit; offset += 1) {
    const cur = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + offset, 12, 0, 0));
    const dateIso = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}-${String(cur.getUTCDate()).padStart(2, '0')}`;
    const av = computeDayAvailabilityFromLoadedData({
      tenant,
      dateIso,
      durationMinutes: dur,
      professionalId: professionalId ? String(professionalId) : null,
      dayAppts: apptsByDay.get(dateIso) || [],
      activeProfessionalsCount: Math.max(1, activeProfs.length),
      includePastToday: false,
      holidayCache
    });
    if (av.isOpen && av.availableTimes.length > 0) {
      results.push({
        date: av.date,
        dateBr: `${String(cur.getUTCDate()).padStart(2, '0')}/${String(cur.getUTCMonth() + 1).padStart(2, '0')}`,
        weekday: weekdays[cur.getUTCDay()],
        status: av.status,
        statusLabel: av.statusLabel,
        occupancyPct: av.occupancyPct,
        isSpecialHours: av.isSpecialHours,
        specialHoursReason: av.specialHoursReason,
        availableTimes: av.availableTimes.slice(0, 8),
        totalFreeSlots: av.availableTimes.length
      });
    }
  }

  return results;
}

/**
 * Valida se um horário específico pode ser agendado:
 *   1) Dia está aberto (respeitando exceções e feriados)
 *   2) A duração inteira do serviço cabe dentro de uma janela aberta (sem invadir intervalo ou ultrapassar fechamento)
 *   3) Não conflita com outro agendamento do mesmo profissional / capacidade da equipe
 */
async function validateAppointmentSlot(
  tenant,
  { scheduledAt, durationMinutes = 60, professionalId = null, excludeAppointmentId = null } = {}
) {
  const start = new Date(scheduledAt);
  if (Number.isNaN(start.getTime())) {
    return {
      ok: false,
      code: 'INVALID_DATETIME',
      message: 'Data ou horário inválido.'
    };
  }
  const tz = getTenantTimeZone(tenant);
  const startParts = getDatePartsInTimeZone(start, tz);
  const dateIso = `${startParts.yyyy}-${startParts.mm}-${startParts.dd}`;
  const startMin = startParts.hour * 60 + startParts.minute;
  const dur = Math.max(15, Math.min(480, Number(durationMinutes) || 60));
  const endMin = startMin + dur;

  const dayAvailability = await getDayAvailability(tenant, dateIso, {
    durationMinutes: dur,
    professionalId,
    excludeAppointmentId,
    includePastToday: true
  });

  if (!dayAvailability.isOpen) {
    const nextDayRef = new Date(Date.UTC(startParts.year, startParts.month - 1, startParts.day + 1, 12, 0, 0));
    const nextIso = `${nextDayRef.getUTCFullYear()}-${String(nextDayRef.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDayRef.getUTCDate()).padStart(2, '0')}`;
    const nextAvailableDays = await findNextAvailableDays(tenant, {
      fromDate: nextIso,
      durationMinutes: dur,
      professionalId,
      limit: 3
    });
    const reasonLabel = dayAvailability.holidayName
      ? `Feriado: ${dayAvailability.holidayName}`
      : dayAvailability.reason || 'estabelecimento fechado';
    return {
      ok: false,
      code: 'DAY_CLOSED',
      message: `Não é possível agendar neste dia (${reasonLabel}).`,
      dayAvailability,
      nextAvailableDays
    };
  }

  const fitsPeriod = dayAvailability.periods.some((p) => {
    const pStart = parseTimeToMinutes(p.open);
    const pEnd = parseTimeToMinutes(p.close);
    return pStart !== null && pEnd !== null && startMin >= pStart && endMin <= pEnd;
  });

  if (!fitsPeriod) {
    const windowsText = dayAvailability.periods.map((p) => `${p.open}–${p.close}`).join(' e ');
    return {
      ok: false,
      code: 'INSUFFICIENT_DURATION',
      message: `O horário ${minutesToTime(startMin)} não comporta a duração inteira de ${formatDurationBr(dur)} dentro do expediente (${windowsText}).`,
      dayAvailability
    };
  }

  const conflict = await checkSlotConflict(tenant.id, start, dur, {
    excludeAppointmentId,
    professionalId
  });

  if (conflict.hasConflict) {
    const nextAvailableDays =
      dayAvailability.availableTimes.length === 0
        ? await findNextAvailableDays(tenant, {
            fromDate: dateIso,
            durationMinutes: dur,
            professionalId,
            limit: 3
          })
        : [];
    const firstConflict = conflict.conflicts[0];
    return {
      ok: false,
      code: 'SLOT_CONFLICT',
      message: `Conflito de horário: já existe "${firstConflict?.title || 'compromisso'}" (${firstConflict?.customerName || 'cliente'}) ocupando este horário.`,
      conflicts: conflict.conflicts,
      dayAvailability,
      nextAvailableDays
    };
  }

  return {
    ok: true,
    dayAvailability,
    warningAlmostFull: dayAvailability.status === 'almost_full'
  };
}

/**
 * Monta resumo de disponibilidade dos próximos 5 dias para o prompt da IA
 * (sempre que o módulo appointments estiver ativo).
 */
async function buildAvailabilityPromptContext(tenant) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('appointments')) return '';

  const toolGovernanceService = require('../ai/toolGovernanceService');
  const { effective } = toolGovernanceService.resolveEffectiveToolPolicies(tenant);
  if (effective.query_availability === 'OFF' && effective.manage_appointments === 'OFF') {
    return '';
  }

  const features = getAgendaFeatures(tenant);
  const tz = getTenantTimeZone(tenant);
  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true },
    orderBy: { name: 'asc' },
    take: 25
  });

  const lines = [];
  const nowParts = getDatePartsInTimeZone(new Date(), tz);
  for (let offset = 0; offset < 5; offset++) {
    const dtUtc = new Date(Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day + offset, 12, 0, 0));
    const iso = `${dtUtc.getUTCFullYear()}-${String(dtUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(dtUtc.getUTCDate()).padStart(2, '0')}`;
    const dBr = `${String(dtUtc.getUTCDate()).padStart(2, '0')}/${String(dtUtc.getUTCMonth() + 1).padStart(2, '0')}`;
    const avail = await getDayAvailability(tenant, iso, { durationMinutes: 60 });
    if (!avail.isOpen) {
      lines.push(`- ${dBr} (${iso}): FECHADO (${avail.holidayName ? `Feriado: ${avail.holidayName}` : avail.reason})`);
    } else if (avail.status === 'full' || avail.availableTimes.length === 0) {
      lines.push(`- ${dBr} (${iso}): CHEIO (${avail.occupancyPct}% ocupado — sem horários livres para 60 min)`);
    } else {
      const sample = avail.availableTimes.slice(0, 8).join(', ');
      const spNote = avail.isSpecialHours ? ` [Horário especial: ${avail.specialHoursReason}]` : '';
      lines.push(
        `- ${dBr} (${iso}): ${avail.statusLabel.toUpperCase()} (${avail.occupancyPct}% ocupado)${spNote} -> livres: ${sample}`
      );
    }
  }

  const servicesBlock =
    services.length > 0
      ? services
          .map(
            (s) =>
              `• ${s.name}: ${formatDurationBr(s.durationMinutes || 60)}${s.price ? ` (R$ ${Number(s.price).toFixed(2).replace('.', ',')})` : ''}`
          )
          .join('\n')
      : '• Atendimento / Consulta padrão: 1h';

  const rulesBlock = features.clientSelfBooking
    ? [
        'REGRAS DE AGENDAMENTO (AUTOAGENDAMENTO ATIVO):',
        '1. Antes de confirmar qualquer horário, verifique a disponibilidade real (use a ferramenta verificar_disponibilidade_dia para datas fora do resumo ou durações diferentes de 60 min).',
        '2. Se o dia estiver QUASE CHEIO (≥ ' + features.almostFullThresholdPct + '%), avise o cliente que restam poucos horários e liste os horários livres.',
        '3. Se o dia estiver CHEIO ou FECHADO (feriado/folga), explique o motivo e sugira o dia mais próximo disponível (use buscar_proximos_dias_disponiveis).',
        '4. Peça a confirmação explícita do cliente (nome, dia, horário e serviço) e só então use agendar_servico ou a tag [BOOK_APPOINTMENT:{...}].'
      ]
    : [
        'REGRAS DE CONSULTA DE AGENDA (GERENCIADA PELA EQUIPE):',
        '1. Você PODE consultar disponibilidade real com verificar_disponibilidade_dia e buscar_proximos_dias_disponiveis.',
        '2. Se o dia pedido estiver QUASE CHEIO, CHEIO ou FECHADO (feriado/folga), avise com clareza e já sugira o dia mais próximo com horário livre.',
        '3. NÃO grave autoagendamento diretamente para o cliente: colete serviço, endereço e preferência de horário e encaminhe para a equipe confirmar.'
      ];

  return [
    `=== DISPONIBILIDADE REAL DA AGENDA (Quase cheio a partir de ${features.almostFullThresholdPct}%) ===`,
    'Serviços e durações padrão:',
    servicesBlock,
    '',
    'Resumo dos próximos 5 dias (referência 60 min — consulte a ferramenta verificar_disponibilidade_dia para outra duração ou data):',
    lines.join('\n'),
    '',
    ...rulesBlock
  ].join('\n');
}

function formatClientGreetingName(rawName) {
  const clean = String(rawName || '').trim();
  if (!clean) return 'cliente';
  const companyRx =
    /\b(ltda|me|epp|eireli|s\/a|s\.a\.|comercio|comércio|ferragens|mercado|supermercado|loja|restaurante|clinica|clínica|condominio|condomínio|padaria|farmacia|farmácia|oficina|auto\s+center|construtora|industria|indústria|distribuidora|servicos|serviços|hotel|pousada|escola|igreja|bar|cafe|café|lancheria|pizzaria|academia|salao|salão|barbearia|pet|vet|hospital|laboratorio|laboratório|agropecuaria|agropecuária|madeireira|metalurgica|metalúrgica|marmoraria|vidracaria|vidraçaria|transportadora)\b/i;
  if (companyRx.test(clean)) {
    const simplified = clean
      .replace(/\b(ltda\.?|me\.?|epp\.?|eireli\.?|s\/a|s\.a\.?)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/[-\s,]+$/g, '')
      .trim();
    return simplified || clean;
  }
  return clean.split(/\s+/)[0] || 'cliente';
}

function getServiceArticle(serviceLabel) {
  const norm = normalizeText(serviceLabel || '');
  const firstWord = norm.split(/\s+/)[0] || '';
  if (!firstWord) return 'o';
  const feminineStarts = new Set([
    'limpeza',
    'desobstrucao',
    'troca',
    'instalacao',
    'manutencao',
    'visita',
    'inspecao',
    'revisao',
    'dedetizacao',
    'higienizacao',
    'lavagem',
    'pintura',
    'reforma',
    'consulta',
    'avaliacao',
    'sessao',
    'escova',
    'hidratacao',
    'massagem',
    'succao',
    'caixa',
    'retirada',
    'entrega',
    'coleta',
    'verificacao',
    'aplicacao',
    'desinfeccao',
    'impermeabilizacao',
    'regulagem',
    'calibragem',
    'montagem',
    'desmontagem',
    'colocacao',
    'substituicao',
    'reparacao',
    'soldagem',
    'fossa',
    'pia',
    'calha'
  ]);
  if (feminineStarts.has(firstWord)) return 'a';
  if (/(?:cao|sao|gem|agem|peza)$/.test(firstWord)) return 'a';
  return 'o';
}

/**
 * Dispara a pergunta de confirmação no WhatsApp em 3 balões separados para um agendamento específico.
 */
async function sendAppointmentConfirmation(tenant, appointmentId, instanceName = null) {
  const appt = await prisma.appointment.findFirst({
    where: { id: String(appointmentId), tenantId: tenant.id },
    include: { service: true, professional: true }
  });
  if (!appt) {
    throw new Error('Compromisso não encontrado neste estabelecimento.');
  }
  const phone = normalizeDigits(appt.customerPhone);
  if (!phone) {
    throw new Error('Este compromisso não possui número de WhatsApp cadastrado.');
  }

  const tz = getTenantTimeZone(tenant);
  const serviceLabel = appt.title || appt.service?.name || 'serviço agendado';
  const article = getServiceArticle(serviceLabel);
  const agendadoWord = article === 'a' ? 'agendada' : 'agendado';
  const dateBr = formatDateBr(appt.scheduledAt, tz);
  const timeBr = formatTimeBr(appt.scheduledAt, tz);
  const displayName = formatClientGreetingName(appt.customerName);
  const addressPart = appt.address ? ` no endereço *${appt.address}*` : '';

  const bubbles = [
    `Olá, ${displayName}! Tudo bem?`,
    `Passando para confirmar ${article} *${serviceLabel}* ${agendadoWord} para o dia *${dateBr}* às *${timeBr}h*${addressPart}`,
    `Podemos confirmar o serviço? Fico no aguardo da sua confirmação!`
  ];
  const messageText = bubbles.join('\n\n');

  // Busca instância WhatsApp conectada do tenant (se não fornecida)
  let activeInstance = instanceName;
  if (!activeInstance) {
    const waAccount = await prisma.tenantWhatsAppSession.findFirst({
      where: { tenantId: tenant.id, status: 'CONNECTED' }
    });
    activeInstance = waAccount?.instanceName || null;
  }

  let deliveredViaWhatsApp = false;
  if (activeInstance) {
    try {
      const whatsappSyncService = require('../whatsapp/whatsappSyncService');
      const syncPrefs = whatsappSyncService.getSyncSettings(tenant).preferences;
      const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);

      await evolutionClient.sendTextBubblesWithTyping(activeInstance, phone, bubbles, {
        overrideCfg,
        typingEnabled: true,
        perBubbleTypingMs: 2100,
        interBubblePauseMs: 450,
        computeBubbleDelay: (b) => Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(b, tenant)))
      });
      deliveredViaWhatsApp = true;
    } catch (err) {
      logger.warn(
        { err: err.message, tenantId: tenant.id, appointmentId: appt.id },
        'WhatsApp desconectado ao disparar confirmação; registrado no histórico local'
      );
    }
  }

  await chatSessionService.getOrCreateSession(tenant.id, phone, appt.customerName);
  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone: phone,
    role: 'model',
    content: messageText,
    metadata: {
      action: 'agenda_confirmation_request',
      appointmentId: appt.id,
      bubbles
    }
  });

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      confirmationStatus: 'AWAITING_REPLY',
      confirmationSentAt: new Date()
    },
    include: { service: true, professional: true }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });

  return {
    appointment: updated,
    messageText,
    bubbles,
    deliveredViaWhatsApp
  };
}

/**
 * Resolve o e-mail do cliente de um agendamento consultando Pessoas -> Clientes (isolado por tenantId).
 */
async function resolveAppointmentCustomerEmail(tenantId, appt) {
  const clients = await prisma.client.findMany({
    where: { tenantId, email: { not: null } },
    select: {
      phone: true,
      linkedContactPhone: true,
      document: true,
      legalName: true,
      tradeName: true,
      representativeName: true,
      email: true
    }
  });
  const apptDoc = normalizeDigits(appt?.customerDocument);
  const apptPhone = normalizeDigits(appt?.customerPhone);
  const apptName = normalizeText(appt?.customerName).replace(/\s+/g, ' ');
  const phonesMatch = (a, b) => {
    const db = normalizeDigits(b);
    if (!a || !db || a.length < 8 || db.length < 8) return false;
    return a === db || a.slice(-9) === db.slice(-9) || a.slice(-8) === db.slice(-8);
  };
  for (const c of clients) {
    const em = String(c.email || '').trim();
    if (!isValidEmail(em)) continue;
    if (
      (apptDoc && apptDoc.length >= 11 && normalizeDigits(c.document) === apptDoc) ||
      phonesMatch(apptPhone, c.linkedContactPhone) ||
      phonesMatch(apptPhone, c.phone) ||
      (apptName &&
        (normalizeText(c.tradeName).replace(/\s+/g, ' ') === apptName ||
          normalizeText(c.legalName).replace(/\s+/g, ' ') === apptName ||
          normalizeText(c.representativeName).replace(/\s+/g, ' ') === apptName))
    ) {
      return em;
    }
  }
  return '';
}

/**
 * Envia confirmação do agendamento por e-mail usando o template multi-tenant neutro NEO.
 */
async function sendAppointmentConfirmationEmail(tenant, appointmentId) {
  const appt = await prisma.appointment.findFirst({
    where: { id: String(appointmentId), tenantId: tenant.id },
    include: { service: true, professional: true }
  });
  if (!appt) {
    throw new Error('Compromisso não encontrado neste estabelecimento.');
  }

  const customerEmail = await resolveAppointmentCustomerEmail(tenant.id, appt);
  if (!isValidEmail(customerEmail)) {
    throw new Error(
      'Este cliente não possui um e-mail cadastrado. Cadastre o e-mail em Pessoas → Clientes para enviar.'
    );
  }

  if (!emailService.isEmailConfigured()) {
    throw new Error('Servidor de e-mail SMTP não configurado.');
  }

  const tz = getTenantTimeZone(tenant);
  const p = getDatePartsInTimeZone(appt.scheduledAt, tz);
  const dateBr = `${p.dd}/${p.mm}/${p.year}`;
  const timeBr = formatTimeBr(appt.scheduledAt, tz);
  const serviceLabel = appt.title || appt.service?.name || 'Serviço agendado';
  const durationMin = Number(appt.agreedDuration || appt.service?.durationMinutes || 0);

  const storeInfo = tenant?.parsedSettings?.storeInfo || {};
  const companyEmail = await resolveTenantContactEmail(tenant);
  const publicLogoUrl = resolveTenantPublicLogoUrl(tenant);
  const companyPhones =
    Array.isArray(storeInfo.contactPhones) && storeInfo.contactPhones.length > 0
      ? storeInfo.contactPhones
      : storeInfo.phone
      ? [storeInfo.phone]
      : [];

  const summaryRows = [
    { label: 'Serviço', value: serviceLabel },
    ...(durationMin > 0 ? [{ label: 'Duração prevista', value: `${durationMin} min` }] : []),
    ...(appt.professional?.name ? [{ label: 'Equipe / Profissional', value: appt.professional.name }] : []),
    ...(appt.address ? [{ label: 'Local / Endereço', value: appt.address }] : []),
    { label: 'Data e horário', value: `${dateBr} às ${timeBr}h`, highlight: true }
  ];

  const runtimeEmailCfg = emailService.getRuntimeConfig();
  const { html, text } = renderTenantEmailTemplate({
    tenant,
    customerName: appt.customerName,
    badgeText: 'AGENDAMENTO',
    title: 'Confirmação do seu agendamento',
    introText: `Confirmamos os detalhes do seu agendamento com a equipe da ${tenant.name}. Caso precise confirmar, ajustar ou reagendar, entre em contato pelos canais abaixo.`,
    summaryRows,
    companyEmail,
    companyPhones,
    companyAddress: storeInfo.address || '',
    logoUrl: publicLogoUrl,
    senderEmail: runtimeEmailCfg.senderAddress
  });

  await emailService.sendEmail({
    to: customerEmail,
    fromName: tenant.name,
    replyTo: companyEmail,
    subject: `Confirmação de agendamento (${dateBr}) — ${tenant.name}`,
    html,
    text
  });

  const currentConfStatus = String(appt.confirmationStatus || 'PENDING').toUpperCase();
  const nextConfStatus =
    currentConfStatus === 'PENDING' || currentConfStatus === 'NO_RESPONSE'
      ? 'AWAITING_REPLY'
      : currentConfStatus;

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      confirmationSentAt: new Date(),
      confirmationStatus: nextConfStatus
    },
    include: { service: true, professional: true }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });

  return {
    appointment: { ...updated, customerEmail },
    sentEmail: true,
    email: customerEmail
  };
}

function classifyYesNo(rawText) {
  const rawStr = String(rawText || '').trim();
  // Perguntas nunca são confirmação/cancelamento automático (ex: "opa, tudo certo?")
  if (rawStr.includes('?')) return null;

  const norm = normalizeText(rawStr).replace(/[!.,?;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!norm) return null;

  // Saudações avulsas não devem disparar confirmação acidental de rascunho antigo
  if (/^(opa|oi|ola|bom dia|boa tarde|boa noite|fala|e ai|eae)\b/.test(norm)) {
    return null;
  }

  const negativePatterns = [
    /^(nao|n|negativo|cancela|cancelar|desmarcar|desmarco|remarcar|adiar)\b/,
    /\b(nao vou|nao posso|nao consigo|nao vai dar|nao da|nao confirmo|nao vou poder|pode cancelar|preciso cancelar|quero cancelar|prefiro cancelar|prefiro remarcar|preciso desmarcar|mudar o horario|outro dia|cancela ai|cancela pra mim|cancelado)\b/
  ];
  for (const rx of negativePatterns) {
    if (rx.test(norm)) return 'NO';
  }

  const positivePatterns = [
    /^(sim|s|ss|sss|ok|okay|beleza|blz|certo|confirmado|confirmo|positivo|fechado|combinado|pode|claro|com certeza|show|top|perfeito|ta certo|tudo certo|tudo ok|estarei)\b/,
    /\b(pode vir|pode confirmar|ta confirmado|esta confirmado|esta sim|tudo certo|confirmo sim|confirmadissimo|vou estar la|pode manter|mantem)\b/
  ];
  for (const rx of positivePatterns) {
    if (rx.test(norm)) return 'YES';
  }

  return null;
}

/**
 * Intercepta resposta Sim/Não (texto ou áudio) de um cliente que possui agendamento aguardando confirmação.
 */
async function tryHandleConfirmationReply({
  tenant,
  customerPhone,
  text = '',
  audioParts = [],
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.autoConfirmation) return null;

  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;

  // Busca todos os compromissos aguardando confirmação do tenant e compara telefones em memória
  // (garante compatibilidade mesmo se o telefone foi salvo com máscara "(51) 99910-6294").
  const awaitingList = await prisma.appointment.findMany({
    where: {
      tenantId: tenant.id,
      confirmationStatus: 'AWAITING_REPLY',
      status: { not: 'CANCELLED' }
    },
    include: { service: true, professional: true },
    orderBy: [{ confirmationSentAt: 'desc' }, { scheduledAt: 'asc' }],
    take: 50
  });

  const pendingAppt = awaitingList.find((a) => phonesMatchByVariants(a.customerPhone, customerPhone)) || null;
  if (!pendingAppt) return null;

  let decision = audioParts.length === 0 ? classifyYesNo(text) : null;
  let replySummary = String(text || '').trim();

  let localTypingSession = typingSession;
  let ownedTypingSession = false;

  if (!decision && (audioParts.length > 0 || replySummary)) {
    if (instanceName && true) {
      if (!localTypingSession) {
        localTypingSession = evolutionClient.createTypingSession(instanceName, customerPhone, {
          overrideCfg,
          altJid: lastMessageKey?.remoteJid || null,
          quotedMessageKey: lastMessageKey || null,
          pulseMs: 2400
        });
        ownedTypingSession = true;
      }
      localTypingSession.start(0);
    }
    const aiService = require('../ai/aiService');
    const aiClass = await aiService.classifyClientConfirmationReply({
      tenant,
      pendingAppointment: pendingAppt,
      customerText: replySummary,
      audioParts
    });
    if (aiClass.decision === 'YES' || aiClass.decision === 'NO') {
      decision = aiClass.decision;
      if (aiClass.summary) replySummary = aiClass.summary;
    }
  }

  if (decision !== 'YES' && decision !== 'NO') {
    if (ownedTypingSession && localTypingSession) localTypingSession.stop();
    return null;
  }

  const tz = getTenantTimeZone(tenant);
  const serviceLabel = pendingAppt.title || pendingAppt.service?.name || 'serviço';
  const article = getServiceArticle(serviceLabel);
  const dateBr = formatDateBr(pendingAppt.scheduledAt, tz);
  const timeBr = formatTimeBr(pendingAppt.scheduledAt, tz);
  const displayName = formatClientGreetingName(pendingAppt.customerName);

  const isConfirmed = decision === 'YES';
  const nextConfStatus = isConfirmed ? 'CONFIRMED' : 'DECLINED';
  const storedReply = (replySummary || (audioParts.length > 0 ? '[Áudio de confirmação]' : '')).slice(0, 220);

  const updated = await prisma.appointment.update({
    where: { id: pendingAppt.id },
    data: {
      confirmationStatus: nextConfStatus,
      confirmedAt: new Date(),
      confirmationReplyText: storedReply,
      ...(isConfirmed ? {} : { status: 'CANCELLED' })
    },
    include: { service: true, professional: true }
  });

  logger.info(
    {
      tenantId: tenant.id,
      appointmentId: updated.id,
      decision,
      confirmationStatus: nextConfStatus,
      status: updated.status
    },
    'Status de agendamento atualizado via resposta no WhatsApp'
  );

  const replyText = isConfirmed
    ? `Perfeito, ${displayName}. Qualquer coisa é só chamar por aqui!`
    : `Entendido, ${displayName}! Já deixei ${article} *${serviceLabel}* (${dateBr} às ${timeBr}h) cancelado aqui na agenda. Se quiser remarcar para outro dia ou horário, é só avisar.`;

  if (instanceName) {
    const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
      ? lastMessageKey.remoteJid
      : customerPhone;
    const typingOn = true;
    const typingMs = typingOn
      ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(replyText, tenant)))
      : 0;
    if (typingOn && localTypingSession) {
      await localTypingSession.finishBeforeFirstBubble(typingMs || 2000);
    }
    await evolutionClient
      .sendTextMessage(
        instanceName,
        targetJid,
        replyText,
        lastMessageKey,
        overrideCfg,
        typingOn && localTypingSession
          ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
          : typingMs > 0
          ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
          : {}
      )
      .catch(() => {});
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone,
    role: 'model',
    content: replyText,
    metadata: {
      action: isConfirmed ? 'agenda_confirmed_by_client' : 'agenda_declined_by_client',
      appointmentId: updated.id
    }
  });

  // Lança notificação imediata no Sino do painel da empresa
  await createAgendaBellNotification(tenant.id, {
    title: isConfirmed
      ? `Agenda confirmada: ${updated.customerName}`
      : `Serviço desconfirmado: ${updated.customerName}`,
    message: isConfirmed
      ? `${updated.customerName} confirmou "${serviceLabel}" para ${dateBr} às ${timeBr}. Resposta: "${storedReply.slice(0, 120)}".`
      : `${updated.customerName} desconfirmou "${serviceLabel}" (${dateBr} às ${timeBr}). Resposta: "${storedReply.slice(0, 120)}".`,
    category: isConfirmed ? 'TIP' : 'ALERT'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });

  return {
    handled: true,
    decision,
    appointment: updated,
    text: replyText
  };
}

/**
 * Parser inteligente para o comando `!agenda` via WhatsApp (aceita formato estruturado OU texto natural).
 */
function parseAgendaCommandText(rawText, services = [], extraCities = []) {
  const body = String(rawText || '')
    .replace(/^(?:!|\/)?agend(?:a|ar)\b[:\s-]*/i, '')
    .trim();
  if (!body || /^ajuda|help|\?$/i.test(body)) {
    return { isHelp: true };
  }

  const now = new Date();
  let customerName = '';
  let serviceTitle = '';
  let address = '';
  let city = '';
  let customerPhone = '';
  let dateIso = '';
  let timeStr = '';
  let durationMinutes = null;

  // 1. Tenta extrair campos rotulados (ex: "Cliente: João | Dia: 12/12 | Hora: 14:30 | Local: Rua X | Cidade: Igrejinha | Tel: ... | Serviço: ... | Duração: 90min")
  const extractLabeled = (patterns) => {
    for (const rx of patterns) {
      const m = body.match(rx);
      if (m && m[1]) return m[1].trim();
    }
    return '';
  };

  customerName = extractLabeled([
    /(?:^|[|\n,;])\s*(?:cliente|nome)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  serviceTitle = extractLabeled([
    /(?:^|[|\n,;])\s*(?:servi[çc]o|tipo|tarefa|compromisso)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  address = extractLabeled([
    /(?:^|[|\n,;])\s*(?:local|endere[çc]o|rua|av\.?)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  city = extractLabeled([
    /(?:^|[|\n,;])\s*cidade\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  if (city) {
    city = resolveRegionalCity(city, extraCities) || city;
  }
  const rawPhoneLabeled = extractLabeled([
    /(?:^|[|\n,;])\s*(?:tel(?:efone)?|whatsapp|fone|cel(?:ular)?)\s*[:=-]\s*([^|\n,;]+)/i
  ]);
  if (rawPhoneLabeled) customerPhone = normalizeDigits(rawPhoneLabeled);

  // 2. Extrai telefone em qualquer posição (10 a 13 dígitos)
  if (!customerPhone) {
    const phoneMatch = body.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/);
    if (phoneMatch) {
      const d = normalizeDigits(phoneMatch[0]);
      if (d.length >= 10 && d.length <= 13) customerPhone = d;
    }
  }

  // 3. Extrai data (DD/MM/YYYY, DD/MM, hoje, amanhã)
  const normBody = normalizeText(body);
  const fullDateMatch = body.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (fullDateMatch) {
    const dd = Number(fullDateMatch[1]);
    const mm = Number(fullDateMatch[2]);
    let yyyy = fullDateMatch[3] ? Number(fullDateMatch[3]) : now.getFullYear();
    if (yyyy < 100) yyyy += 2000;
    const candidate = new Date(yyyy, mm - 1, dd);
    if (!fullDateMatch[3] && candidate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      candidate.setFullYear(yyyy + 1);
    }
    dateIso = formatDateIsoLocal(candidate);
  } else if (/\bamanha\b/.test(normBody)) {
    const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    dateIso = formatDateIsoLocal(tmr);
  } else if (/\bhoje\b/.test(normBody)) {
    dateIso = formatDateIsoLocal(now);
  } else {
    // Próximo dia da semana (segunda, terca, quarta, quinta, sexta, sabado)
    const weekdays = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
    for (let i = 0; i < weekdays.length; i++) {
      if (new RegExp(`\\b${weekdays[i]}\\b`).test(normBody)) {
        let diff = (i - now.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        const nextWd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
        dateIso = formatDateIsoLocal(nextWd);
        break;
      }
    }
  }

  // 4. Extrai duração (ex: "90min", "60 min", "1h30", "2 horas", "duração: 45")
  const durMinMatch = body.match(/\b(\d{2,3})\s*(?:min(?:utos?)?|m)\b/i);
  const durHrMinMatch = body.match(/\b(\d)\s*h\s*(\d{2})\b/i);
  const durHrOnlyMatch = body.match(/\b(\d)\s*(?:horas?|hrs?)\b/i);
  const durLabeled = extractLabeled([/(?:^|[|\n,;])\s*dura[çc][ãa]o\s*[:=-]\s*([^|\n,;]+)/i]);

  if (durLabeled) {
    const n = parseInt(durLabeled, 10);
    if (Number.isFinite(n)) {
      durationMinutes = /h/i.test(durLabeled) && n <= 8 ? n * 60 : n;
    }
  } else if (durMinMatch) {
    durationMinutes = Number(durMinMatch[1]);
  } else if (durHrOnlyMatch) {
    durationMinutes = Number(durHrOnlyMatch[1]) * 60;
  }

  // 5. Extrai horário (HH:mm ou HHhMM ou HHh — evitando confundir com duração)
  const timeColonMatch = body.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  const timeHMatch = body.match(/(?:[àa]s\s*|\b)([01]?\d|2[0-3])h([0-5]\d)?\b/i);
  if (timeColonMatch) {
    timeStr = `${String(Number(timeColonMatch[1])).padStart(2, '0')}:${timeColonMatch[2]}`;
  } else if (timeHMatch) {
    const h = Number(timeHMatch[1]);
    const min = timeHMatch[2] ? Number(timeHMatch[2]) : 0;
    // Se for algo tipo "1h" sem "às" e já sem duração, trata > 6 como horário
    if (h >= 6 || /[àa]s/i.test(timeHMatch[0]) || timeHMatch[2]) {
      timeStr = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }
  if (!durationMinutes && durHrMinMatch && !timeHMatch) {
    durationMinutes = Number(durHrMinMatch[1]) * 60 + Number(durHrMinMatch[2]);
  }

  // 6. Se não vieram rótulos explícitos, extrai partes separadas por vírgula / pipe / quebra de linha
  const segments = body
    .split(/[|\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((s) => !/^(?:cliente|nome|servi[çc]o|tipo|local|endere[çc]o|cidade|tel(?:efone)?|whatsapp|cel(?:ular)?|dia|data|hora|hor[áa]rio|dura[çc][ãa]o)\s*[:=-]/i.test(s));

  const leftoverSegments = segments.filter((seg) => {
    const clean = seg
      .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, '')
      .replace(/\b(?:hoje|amanh[ãa]|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)\b/gi, '')
      .replace(/\b([01]?\d|2[0-3])[:h]([0-5]\d)?\b/gi, '')
      .replace(/\b\d{1,3}\s*(?:min(?:utos?)?|horas?|hrs?|h)\b/gi, '')
      .replace(/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9?\d{4}[-.\s]?\d{4})/g, '')
      .replace(/[àa]s/gi, '')
      .trim();
    return clean.length >= 2;
  });

  if (!customerName && leftoverSegments.length > 0) {
    customerName = leftoverSegments.shift();
  }
  let addrIdx = -1;
  if (!address) {
    addrIdx = leftoverSegments.findIndex((s) =>
      /\b(rua|r\.|av\.?|avenida|travessa|estrada|rodovia|alameda|bairro|n[º°]|\d{2,4})\b/i.test(s)
    );
    if (addrIdx >= 0) {
      address = leftoverSegments.splice(addrIdx, 1)[0];
    }
  }
  if (!city && leftoverSegments.length > 0) {
    const cityIdx = leftoverSegments.findIndex((s) => Boolean(resolveRegionalCity(s, extraCities)));
    if (cityIdx >= 0) {
      city = resolveRegionalCity(leftoverSegments.splice(cityIdx, 1)[0], extraCities) || '';
    }
  }
  if (address && !city) {
    const splitRes = splitAddressAndCity(address, '', extraCities);
    if (splitRes.city) {
      address = splitRes.localAddress;
      city = splitRes.city;
    }
  }
  if (!serviceTitle && leftoverSegments.length > 0) {
    const svcMatchIdx = leftoverSegments.findIndex((seg) => {
      const nSeg = normalizeText(seg);
      if (Array.isArray(services) && services.some((sv) => {
        const nSv = normalizeText(sv.name);
        return nSv === nSeg || (nSeg.length >= 4 && (nSv.includes(nSeg) || nSeg.includes(nSv)));
      })) {
        return true;
      }
      return /\b(desentup|limpeza|fossa|pia|ralo|vaso|hidrojateamento|caixa|gordura|esgoto|manuten|instala|reparo|visita|orcamento|atendimento|servico|troca|conserto|higieniz)\b/i.test(nSeg);
    });
    if (svcMatchIdx >= 0) {
      serviceTitle = leftoverSegments.splice(svcMatchIdx, 1)[0];
    } else if (leftoverSegments.length >= 2 && addrIdx >= 0) {
      // Se logo após a rua vier outra referência de local, pega o último como serviço
      serviceTitle = leftoverSegments.pop();
    } else {
      serviceTitle = leftoverSegments.shift();
    }
  }
  if (leftoverSegments.length > 0) {
    const extraLoc = leftoverSegments.shift();
    const resolvedExtra = !city ? resolveRegionalCity(extraLoc, extraCities) : null;
    if (resolvedExtra) {
      city = resolvedExtra;
    } else {
      address = address ? `${address}, ${extraLoc}` : extraLoc;
    }
  }

  // Tenta casar com ServiceItem cadastrado para puxar duração/preço padrão
  let matchedService = null;
  if (serviceTitle && Array.isArray(services) && services.length > 0) {
    const normTitle = normalizeText(serviceTitle);
    matchedService =
      services.find((s) => normalizeText(s.name) === normTitle) ||
      services.find(
        (s) => normalizeText(s.name).includes(normTitle) || normTitle.includes(normalizeText(s.name))
      ) ||
      null;
  }

  const finalDuration =
    durationMinutes || (matchedService ? Number(matchedService.durationMinutes) : 60);

  const tz = 'America/Sao_Paulo';
  if (!dateIso) {
    dateIso = formatDateIsoLocal(now, tz);
  }
  if (!timeStr) {
    timeStr = '09:00';
  }

  const [y, mo, d] = dateIso.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const scheduledDate = buildDateInTimeZone(y, mo, d, hh, mm, tz);

  const fullCombinedAddr = [address, city].filter(Boolean).join(', ') || null;

  return {
    isHelp: false,
    customerName: customerName || 'Cliente',
    serviceTitle: serviceTitle || matchedService?.name || 'Atendimento agendado',
    serviceId: matchedService?.id || null,
    agreedPrice: matchedService ? Number(matchedService.price) : null,
    address: fullCombinedAddr,
    city: city || '',
    customerPhone: customerPhone || '',
    dateIso,
    timeStr,
    scheduledAt: scheduledDate.toISOString(),
    durationMinutes: Math.max(15, Number(finalDuration) || 60)
  };
}

/**
 * Grava definitivamente um rascunho de agendamento confirmado pelo operador.
 */
async function commitOperatorDraft({
  tenant,
  operatorPhone,
  contact,
  draft,
  userInputLabel = 'Sim',
  userMediaUrl = null,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null,
  logUserMessage = true
}) {
  await chatSessionService.updateSessionState(tenant.id, operatorPhone, 'IDLE', null);

  if (logUserMessage && userInputLabel) {
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone: operatorPhone,
      role: 'user',
      content: userInputLabel,
      mediaType: userMediaUrl ? 'audio' : null,
      mediaUrl: userMediaUrl || null
    });
  }

  const combinedAddress =
    draft.address || [draft.localAddress, draft.city].filter(Boolean).join(', ') || null;

  const isEdit = draft?.mode === 'EDIT' && Boolean(draft?.editAppointmentId);
  let saved;
  let dateOrTimeChanged = false;

  const commitResult = await withTenantAgendaLock(tenant.id, async () => {
    if (isEdit) {
      const existing = await prisma.appointment.findFirst({
        where: { id: String(draft.editAppointmentId), tenantId: tenant.id },
        include: { service: true, professional: true }
      });
      if (!existing) {
        return { notFound: true };
      }

      const nextScheduledAt = new Date(draft.scheduledAt);
      dateOrTimeChanged = Math.abs(nextScheduledAt.getTime() - new Date(existing.scheduledAt).getTime()) >= 60 * 1000;
      const nextPhone = draft.customerPhone || '';
      const shouldResetConfirmation = Boolean(dateOrTimeChanged && nextPhone);

      const updated = await prisma.appointment.update({
        where: { id: existing.id },
        data: {
          serviceId: draft.serviceId !== undefined ? draft.serviceId : existing.serviceId,
          title: draft.serviceTitle || existing.title,
          address: combinedAddress,
          customerName: draft.customerName || existing.customerName,
          customerPhone: nextPhone,
          scheduledAt: nextScheduledAt,
          agreedPrice: draft.agreedPrice !== undefined ? draft.agreedPrice : existing.agreedPrice,
          agreedDuration: draft.durationMinutes || existing.agreedDuration || 60,
          status: existing.status === 'CANCELLED' ? 'CONFIRMED' : existing.status,
          ...(shouldResetConfirmation
            ? { confirmationStatus: 'PENDING', confirmationSentAt: null, confirmedAt: null }
            : {}),
          notes: `${existing.notes ? `${existing.notes} | ` : ''}Alterado via WhatsApp por ${contact?.name || contact?.phone || operatorPhone}`.slice(0, 500)
        },
        include: { service: true, professional: true }
      });
      return { saved: updated };
    }

    const created = await prisma.appointment.create({
      data: {
        tenantId: tenant.id,
        serviceId: draft.serviceId || null,
        title: draft.serviceTitle,
        address: combinedAddress,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone || '',
        scheduledAt: new Date(draft.scheduledAt),
        status: 'CONFIRMED',
        confirmationStatus: draft.customerPhone ? 'PENDING' : 'CONFIRMED',
        confirmedAt: draft.customerPhone ? null : new Date(),
        source: 'WHATSAPP_CMD',
        agreedPrice: draft.agreedPrice ?? null,
        agreedDuration: draft.durationMinutes || 60,
        checkinChecklist: JSON.stringify([]),
        notes: `Criado via WhatsApp por ${contact?.name || contact?.phone || operatorPhone}`
      },
      include: { service: true, professional: true }
    });
    return { saved: created };
  });

  if (commitResult.notFound) {
    const missingMsg = 'Não encontrei mais esse agendamento na agenda (pode já ter sido removido).';
    if (instanceName) {
      const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
        ? lastMessageKey.remoteJid
        : operatorPhone;
      await evolutionClient
        .sendTextMessage(instanceName, targetJid, missingMsg, lastMessageKey, overrideCfg, {})
        .catch(() => {});
    }
    return { handled: true, action: 'not_found', text: missingMsg };
  }
  saved = commitResult.saved;

  const tz = getTenantTimeZone(tenant);
  const dateFull = formatDateFullBr(saved.scheduledAt, tz);
  const dateBr = formatDateBr(saved.scheduledAt, tz);
  const timeBr = formatTimeBr(saved.scheduledAt, tz);
  const savedMsg = isEdit
    ? `Alteração salva na agenda! ✅\n\n` +
      `*${saved.title}* para *${saved.customerName}* atualizado para *${dateFull} às ${timeBr}h*` +
      `${saved.address ? ` (${saved.address})` : ''}.` +
      `${dateOrTimeChanged && saved.customerPhone ? ' Como a data/horário mudou, a confirmação automática do cliente foi reativada.' : ''}`
    : `Salvo na agenda! ✅\n\n` +
      `*${saved.title}* para *${saved.customerName}* em *${dateFull} às ${timeBr}h*` +
      `${saved.address ? ` (${saved.address})` : ''}.` +
      `${saved.customerPhone ? ' O cliente receberá o pedido de confirmação automático no WhatsApp.' : ''}`;

  const typingOn = true;
  const typingMs = typingOn
    ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(savedMsg, tenant)))
    : 0;

  if (instanceName) {
    const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
      ? lastMessageKey.remoteJid
      : operatorPhone;
    if (typingOn && typingSession) {
      await typingSession.finishBeforeFirstBubble(typingMs || 2000);
    }
    await evolutionClient
      .sendTextMessage(
        instanceName,
        targetJid,
        savedMsg,
        lastMessageKey,
        overrideCfg,
        typingOn && typingSession
          ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
          : typingMs > 0
          ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
          : {}
      )
      .catch(() => {});
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone: operatorPhone,
    role: 'model',
    content: savedMsg,
    metadata: { action: isEdit ? 'agenda_cmd_updated' : 'agenda_cmd_saved', appointmentId: saved.id }
  });

  await createAgendaBellNotification(tenant.id, {
    title: isEdit
      ? `Agendamento alterado via WhatsApp: ${saved.customerName}`
      : `Novo agendamento via WhatsApp: ${saved.customerName}`,
    message: isEdit
      ? `${contact?.name || contact?.phone || operatorPhone} alterou "${saved.title}" para ${dateBr} às ${timeBr}${saved.address ? ` em ${saved.address}` : ''}.`
      : `${contact?.name || contact?.phone || operatorPhone} adicionou "${saved.title}" para ${dateBr} às ${timeBr}${saved.address ? ` em ${saved.address}` : ''}.`,
    category: 'NEWS'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: saved.id });

  return { handled: true, action: isEdit ? 'updated' : 'saved', appointment: saved, text: savedMsg };
}

async function cancelOperatorDraft({
  tenant,
  operatorPhone,
  userInputLabel = 'Não',
  userMediaUrl = null,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null,
  logUserMessage = true
}) {
  await chatSessionService.updateSessionState(tenant.id, operatorPhone, 'IDLE', null);

  if (logUserMessage && userInputLabel) {
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone: operatorPhone,
      role: 'user',
      content: userInputLabel,
      mediaType: userMediaUrl ? 'audio' : null,
      mediaUrl: userMediaUrl || null
    });
  }

  const cancelMsg = 'Combinado, cancelei o rascunho. Nada foi salvo na agenda.';
  const typingOn = true;
  const typingMs = typingOn
    ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(cancelMsg, tenant)))
    : 0;

  if (instanceName) {
    const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
      ? lastMessageKey.remoteJid
      : operatorPhone;
    if (typingOn && typingSession) {
      await typingSession.finishBeforeFirstBubble(typingMs || 2000);
    }
    await evolutionClient
      .sendTextMessage(
        instanceName,
        targetJid,
        cancelMsg,
        lastMessageKey,
        overrideCfg,
        typingOn && typingSession
          ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
          : typingMs > 0
          ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
          : {}
      )
      .catch(() => {});
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone: operatorPhone,
    role: 'model',
    content: cancelMsg,
    metadata: { action: 'agenda_cmd_cancelled' }
  });

  return { handled: true, action: 'cancelled', text: cancelMsg };
}

/**
 * Salva o rascunho na sessão e envia a confirmação padronizada (com foto PNG horizontal se achou contato no WhatsApp).
 */
async function dispatchAgendaDraftPrompt({
  tenant,
  operatorPhone,
  draft,
  conflictInfo = { hasConflict: false, conflicts: [] },
  availabilityInfo = null,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null
}) {
  await chatSessionService.updateSessionState(
    tenant.id,
    operatorPhone,
    'AWAITING_AGENDA_CMD_CONFIRM',
    draft
  );

  const tz = getTenantTimeZone(tenant);
  const confirmMsg = formatAgendaConfirmationMessage(draft, conflictInfo, tz, availabilityInfo);
  const typingOn = true;
  const typingMs = typingOn
    ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(confirmMsg, tenant)))
    : 0;

  let contactCardDataUrl = null;
  if (draft.contactSource === 'whatsapp_contact' && draft.customerPhone) {
    try {
      const card = await contactCardRenderer.renderContactPreviewCard({
        name: draft.matchedContactName || draft.customerName,
        phone: draft.customerPhone,
        avatarUrl: draft.contactAvatarUrl || null,
        sourceLabel: 'CONTATO ENCONTRADO NO WHATSAPP'
      });
      contactCardDataUrl = card.dataUrl;
    } catch (err) {
      logger.warn({ err: err?.message }, 'Falha ao renderizar cartão visual do contato');
    }
  }

  if (instanceName) {
    // 1. Dispara mensagem de confirmação padronizada com "digitando..." confiável (@lid + canônico)
    const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
      ? lastMessageKey.remoteJid
      : operatorPhone;
    if (typingOn && typingSession) {
      await typingSession.finishBeforeFirstBubble(typingMs || 2000);
    }
    await evolutionClient
      .sendTextMessage(
        instanceName,
        targetJid,
        confirmMsg,
        lastMessageKey,
        overrideCfg,
        typingOn && typingSession
          ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
          : typingMs > 0
          ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
          : {}
      )
      .catch(() => {});

    // 2. Se achou contato no WhatsApp, envia logo em seguida o cartão horizontal avulso (sem legenda nem citação para não cortar no iOS)
    if (contactCardDataUrl) {
      await antiBanService.sleep(550);
      await evolutionClient
        .sendMediaMessage(instanceName, operatorPhone, contactCardDataUrl, '', 'image', overrideCfg, {
          fileName: 'neo-contato.png',
          mimetype: 'image/png'
        })
        .catch(() => null);
    }
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone: operatorPhone,
    role: 'model',
    content: confirmMsg,
    mediaType: contactCardDataUrl ? 'image' : null,
    mediaUrl: contactCardDataUrl || null,
    metadata: {
      action: 'agenda_cmd_confirm_prompt',
      draft,
      contactCardGenerated: Boolean(contactCardDataUrl)
    }
  });

  return {
    handled: true,
    action: 'awaiting_confirm',
    draft,
    text: confirmMsg,
    contactCardDataUrl
  };
}

/**
 * Cria ou atualiza um rascunho de agendamento do operador, executando busca de contato em 3 níveis.
 */
async function createOrUpdateOperatorDraft({
  tenant,
  operatorPhone,
  booking = {},
  existingDraft = null,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null
}) {
  const now = new Date();
  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const tenantCities = getTenantCityNames(tenant);

  const customerName =
    String(booking.customerName || existingDraft?.customerName || 'Cliente').trim() || 'Cliente';
  const rawIncomingService = String(booking.serviceName || booking.serviceTitle || '').trim();
  const serviceLooksLikeCity =
    rawIncomingService &&
    resolveRegionalCity(rawIncomingService, tenantCities) &&
    !services.some((s) => normalizeText(s.name) === normalizeText(rawIncomingService));

  const rescuedCityFromService = serviceLooksLikeCity
    ? resolveRegionalCity(rawIncomingService, tenantCities)
    : '';

  const serviceTitle = serviceLooksLikeCity
    ? String(existingDraft?.serviceTitle || 'Atendimento agendado').trim()
    : String(rawIncomingService || existingDraft?.serviceTitle || 'Atendimento agendado').trim();

  const normTitle = normalizeText(serviceTitle);
  const matchedService =
    services.find((s) => normalizeText(s.name) === normTitle) ||
    services.find((s) => normTitle && (normalizeText(s.name).includes(normTitle) || normTitle.includes(normalizeText(s.name)))) ||
    null;

  const tz = getTenantTimeZone(tenant);
  const dateIso = String(booking.date || booking.dateIso || existingDraft?.dateIso || formatDateIsoLocal(now, tz)).trim();
  const rawTime = String(booking.time || booking.timeStr || existingDraft?.timeStr || '09:00').trim();
  const timeMatch = rawTime.match(/^(\d{1,2}):(\d{2})$/);
  const timeStr = timeMatch
    ? `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`
    : existingDraft?.timeStr || '09:00';

  const dateMatch = dateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const nowParts = getDatePartsInTimeZone(now, tz);
  let [y, mo, d] = dateMatch
    ? [Number(dateMatch[1]), Number(dateMatch[2]), Number(dateMatch[3])]
    : [nowParts.year, nowParts.month, nowParts.day];

  // Se o operador citou uma data passada (ex: "19 de janeiro" estando em dezembro de 2026) e a IA gerou o ano atual no passado (>30 dias), avança automaticamente para o próximo ano
  if (dateMatch && (!existingDraft || booking.date || booking.dateIso)) {
    const todayEpoch = Date.UTC(nowParts.year, nowParts.month - 1, nowParts.day);
    const targetEpoch = Date.UTC(y, mo - 1, d);
    if (todayEpoch - targetEpoch > 30 * 24 * 60 * 60 * 1000 && y === nowParts.year && mo < nowParts.month) {
      y += 1;
    }
  }
  const [hh, mm] = timeStr.split(':').map(Number);
  const scheduledDate = buildDateInTimeZone(y, mo, d, Number.isFinite(hh) ? hh : 9, Number.isFinite(mm) ? mm : 0, tz);
  const finalDateIso = formatDateIsoLocal(scheduledDate, tz);

  const durationMinutes = Math.max(
    15,
    Number(booking.durationMinutes || existingDraft?.durationMinutes || matchedService?.durationMinutes || 60) || 60
  );

  // Separa Local e Cidade preservando campos anteriores durante edições iterativas
  let localAddress = existingDraft?.localAddress || '';
  let city = existingDraft?.city || '';
  if (booking.clearLocal) {
    localAddress = '';
  }
  if (booking.clearCity) {
    city = '';
  }
  if (rescuedCityFromService && !city && !booking.clearCity) {
    city = rescuedCityFromService;
  }
  if (!booking.clearLocal && (booking.localAddress !== undefined || booking.city !== undefined || booking.address !== undefined)) {
    const incomingAddr = booking.localAddress !== undefined ? booking.localAddress : booking.address;
    const incomingCity = booking.city !== undefined ? booking.city : '';
    const parsedAddr = splitAddressAndCity(
      incomingAddr !== undefined ? incomingAddr : localAddress,
      incomingCity !== undefined && incomingCity !== '' ? incomingCity : '',
      tenantCities
    );
    if (booking.localAddress !== undefined && !booking.city && !parsedAddr.city) {
      const nextLocalRaw = String(booking.localAddress || '').trim();
      localAddress = existingDraft?.localAddress
        ? mergeLocalAddressPreservingNumber(existingDraft.localAddress, nextLocalRaw)
        : toCleanStreetCase(nextLocalRaw);
    } else if (parsedAddr.localAddress || booking.localAddress !== undefined || booking.address !== undefined) {
      const candidateLocal = parsedAddr.localAddress || '';
      if (candidateLocal) {
        localAddress = existingDraft?.localAddress
          ? mergeLocalAddressPreservingNumber(existingDraft.localAddress, candidateLocal)
          : candidateLocal;
      }
    }
    if (booking.city !== undefined && String(booking.city || '').trim() && !booking.clearCity) {
      const rawC = String(booking.city || '').trim();
      city = resolveRegionalCity(rawC, tenantCities) || rawC;
    } else if (parsedAddr.city && !booking.clearCity) {
      city = resolveRegionalCity(parsedAddr.city, tenantCities) || parsedAddr.city;
    }
  }
  if (city) {
    city = resolveRegionalCity(city, tenantCities) || city;
  }

  // Busca de contato em 3 níveis (ou limpeza explícita pedida pelo operador sem cancelar rascunho)
  const prevNormName = normalizeText(existingDraft?.customerName || '');
  const nextNormName = normalizeText(customerName);
  const nameChanged = Boolean(nextNormName && nextNormName !== prevNormName);
  const rawPhoneVal = booking.customerPhone === null ? '' : String(booking.customerPhone || '').trim();
  const clearPhoneRequested =
    booking.clearPhone === true ||
    booking.customerPhone === null ||
    /^\(?\s*a\s+preencher\s*\)?$|^em\s+branco$|^vazio$|^limpar$|^nenhum$/i.test(rawPhoneVal);
  const explicitIncomingPhone = clearPhoneRequested ? '' : normalizeDigits(rawPhoneVal);

  let contactResolution;
  if (clearPhoneRequested) {
    contactResolution = {
      phone: '',
      source: 'cleared_by_operator',
      matchedName: null,
      avatarUrl: null,
      addressHint: null
    };
  } else if (explicitIncomingPhone.length >= 10) {
    contactResolution = {
      phone: explicitIncomingPhone,
      source: 'operator_provided',
      matchedName: customerName,
      avatarUrl: null,
      addressHint: null
    };
  } else if (!existingDraft || nameChanged) {
    contactResolution = await resolveContactForAgendaDraft(
      tenant.id,
      customerName,
      '',
      instanceName,
      overrideCfg
    );
  } else {
    contactResolution = {
      phone: existingDraft.customerPhone || '',
      source: existingDraft.contactSource || (existingDraft.customerPhone ? 'operator_provided' : 'not_found'),
      matchedName: existingDraft.matchedContactName || customerName,
      avatarUrl: existingDraft.contactAvatarUrl || null,
      addressHint: null
    };
  }

  if (contactResolution.addressHint && !localAddress && !city) {
    const fromClient = splitAddressAndCity(contactResolution.addressHint);
    localAddress = fromClient.localAddress;
    city = fromClient.city;
  }

  const combinedAddress = [localAddress, city].filter(Boolean).join(', ') || null;

  const draft = {
    isHelp: false,
    mode: existingDraft?.mode || 'CREATE',
    editAppointmentId: existingDraft?.editAppointmentId || null,
    previousSummary: existingDraft?.previousSummary || null,
    customerName,
    customerPhone: contactResolution.phone || '',
    contactSource: contactResolution.source,
    matchedContactName: contactResolution.matchedName || null,
    contactAvatarUrl: contactResolution.avatarUrl || null,
    serviceTitle: serviceTitle || matchedService?.name || 'Atendimento agendado',
    serviceId: matchedService?.id || existingDraft?.serviceId || null,
    agreedPrice: matchedService ? Number(matchedService.price) : existingDraft?.agreedPrice ?? null,
    localAddress,
    city,
    address: combinedAddress,
    dateIso: finalDateIso,
    timeStr,
    scheduledAt: scheduledDate.toISOString(),
    durationMinutes,
    updatedAt: Date.now()
  };

  const [conflictInfo, availabilityInfo] = await Promise.all([
    checkSlotConflict(tenant.id, draft.scheduledAt, draft.durationMinutes, {
      excludeAppointmentId: draft.editAppointmentId || null
    }),
    validateAppointmentSlot(tenant, {
      scheduledAt: draft.scheduledAt,
      durationMinutes: draft.durationMinutes,
      excludeAppointmentId: draft.editAppointmentId || null
    }).catch(() => null)
  ]);

  return dispatchAgendaDraftPrompt({
    tenant,
    operatorPhone,
    draft,
    conflictInfo,
    availabilityInfo,
    instanceName,
    lastMessageKey,
    syncPrefs,
    overrideCfg,
    typingSession
  });
}

const OPERATOR_DRAFT_TTL_MS = 20 * 60 * 1000;

/**
 * Trata respostas de texto OU áudio do operador enquanto existe um rascunho pendente de confirmação.
 * Permite confirmar ("Sim"), cancelar ("Não") ou corrigir qualquer campo quantas vezes precisar.
 */
async function handleOperatorPendingDraftTurn({
  tenant,
  operatorPhone,
  text = '',
  audioParts = [],
  sharedContacts = [],
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null,
  userInputLabel = null,
  userMediaUrl = null,
  logUserMessage = true
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.whatsappCommand) return null;

  const contact = await isAuthorizedAgendaOperator(tenant.id, operatorPhone);
  if (!contact) return null;

  const session = await chatSessionService.getOrCreateSession(tenant.id, operatorPhone);
  if (session.state !== 'AWAITING_AGENDA_CMD_CONFIRM') return null;

  const trimmed = String(text || '').trim();
  if (trimmed && /^(?:!|\/)?agend(?:a|ar)\b(?:\s*:|\s+|$)/i.test(trimmed)) {
    return null;
  }

  let draft = null;
  try {
    draft = session.stateData ? JSON.parse(session.stateData) : null;
  } catch {
    draft = null;
  }

  if (!draft) {
    await chatSessionService.updateSessionState(tenant.id, operatorPhone, 'IDLE', null);
    return null;
  }

  const draftTs = Number(
    draft.updatedAt ||
      draft.createdAt ||
      (session.lastInteraction ? new Date(session.lastInteraction).getTime() : 0)
  );
  if (!draftTs || Date.now() - draftTs > OPERATOR_DRAFT_TTL_MS) {
    await chatSessionService.updateSessionState(tenant.id, operatorPhone, 'IDLE', null);
    return null;
  }

  // Garante "digitando..." contínuo sem corrida enquanto processa confirmação/edição do rascunho
  let activeTypingSession = typingSession;
  let ownsTypingSession = false;
  if (instanceName && true) {
    if (!activeTypingSession) {
      activeTypingSession = evolutionClient.createTypingSession(instanceName, operatorPhone, {
        overrideCfg,
        altJid: lastMessageKey?.remoteJid || null,
        quotedMessageKey: lastMessageKey || null,
        pulseMs: 2400
      });
      ownsTypingSession = true;
    }
    activeTypingSession.start(0);
  }

  const validShared = Array.isArray(sharedContacts)
    ? sharedContacts.find((c) => c && normalizeDigits(c.phone).length >= 10)
    : null;

  // Cartão de contato (vCard) compartilhado no WhatsApp -> preenche o campo Celular do rascunho automaticamente
  if (validShared) {
    const sharedPhoneDigits = normalizeDigits(validShared.phone);
    const patch = {
      customerPhone: sharedPhoneDigits,
      ...((!draft.customerName || draft.customerName === 'Cliente') && validShared.name
        ? { customerName: validShared.name }
        : {})
    };
    const isShortContactLabel =
      !trimmed ||
      /^(?:o\s+)?(?:celular|telefone|contato|whatsapp|numero|n[uú]mero|aqui|segue|esse|este|esse\s+aqui)$/i.test(
        normalizeText(trimmed)
      );

    if ((trimmed && !isShortContactLabel) || audioParts.length > 0) {
      const aiService = require('../ai/aiService');
      const services = await prisma.serviceItem.findMany({
        where: { tenantId: tenant.id, active: true }
      });
      const extraFollowUp = await aiService
        .parseOperatorDraftFollowUp({
          tenant,
          currentDraft: { ...draft, customerPhone: sharedPhoneDigits },
          customerText: trimmed,
          audioParts,
          servicesList: services
        })
        .catch(() => null);
      if (extraFollowUp?.action === 'UPDATE' && extraFollowUp.patch) {
        Object.assign(patch, extraFollowUp.patch, { customerPhone: sharedPhoneDigits });
      }
    }

    const contactLogLabel =
      userInputLabel ||
      trimmed ||
      `[Contato compartilhado: ${validShared.name ? `${validShared.name} (+${sharedPhoneDigits})` : `+${sharedPhoneDigits}`}]`;

    if (logUserMessage && contactLogLabel) {
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone: operatorPhone,
        role: 'user',
        content: contactLogLabel,
        mediaType: audioParts.length > 0 || userMediaUrl ? 'audio' : null,
        mediaUrl: userMediaUrl || null
      });
    }

    return createOrUpdateOperatorDraft({
      tenant,
      operatorPhone,
      booking: patch,
      existingDraft: draft,
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession: activeTypingSession
    });
  }

  // Perguntas ou saudações avulsas (ex: "opa, tudo certo?" ou "tenho boleto em aberto?") não devem confirmar rascunho
  if (trimmed && audioParts.length === 0) {
    const billingService = require('./billingService');
    const normTrimmed = normalizeText(trimmed);
    if (
      trimmed.includes('?') ||
      /^(opa|oi|ola|bom dia|boa tarde|boa noite|fala|e ai|eae)\b/.test(normTrimmed) ||
      billingService.isOpenBillingInquiryIntent(trimmed)
    ) {
      if (ownsTypingSession && activeTypingSession) activeTypingSession.stop();
      return null;
    }
  }

  const label = userInputLabel || trimmed || (audioParts.length > 0 ? '[Áudio enviado pelo colaborador]' : '');

  const aiService = require('../ai/aiService');

  // Caminho rápido determinístico apenas para confirmações/cancelamentos curtos (evita interpretar "Não é esse contato..." como cancelamento)
  if (trimmed && audioParts.length === 0) {
    const quickCheck = aiService.fallbackParseOperatorDraftFollowUp(trimmed);
    const hasUpdatePatch = quickCheck.action === 'UPDATE' && quickCheck.patch && Object.keys(quickCheck.patch).length > 0;
    const normWords = normalizeText(trimmed).split(/\s+/).filter(Boolean);
    if (!hasUpdatePatch) {
      const decision = classifyYesNo(trimmed);
      if (decision === 'YES' && normWords.length <= 5) {
        return commitOperatorDraft({
          tenant,
          operatorPhone,
          contact,
          draft,
          userInputLabel: label,
          userMediaUrl,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession: activeTypingSession,
          logUserMessage
        });
      }
      if (decision === 'NO' && normWords.length <= 4) {
        return cancelOperatorDraft({
          tenant,
          operatorPhone,
          userInputLabel: label,
          userMediaUrl,
          instanceName,
          lastMessageKey,
          syncPrefs,
          overrideCfg,
          typingSession: activeTypingSession,
          logUserMessage
        });
      }
    }
  }

  // Áudio ou texto natural de correção/confirmação
  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const followUp = await aiService.parseOperatorDraftFollowUp({
    tenant,
    currentDraft: draft,
    customerText: trimmed,
    audioParts,
    servicesList: services
  });

  if (followUp.action === 'CONFIRM') {
    return commitOperatorDraft({
      tenant,
      operatorPhone,
      contact,
      draft,
      userInputLabel: label,
      userMediaUrl,
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession: activeTypingSession,
      logUserMessage
    });
  }

  if (followUp.action === 'CANCEL') {
    return cancelOperatorDraft({
      tenant,
      operatorPhone,
      userInputLabel: label,
      userMediaUrl,
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession: activeTypingSession,
      logUserMessage
    });
  }

  if (followUp.action === 'UPDATE' && followUp.patch && Object.keys(followUp.patch).length > 0) {
    if (logUserMessage && label) {
      await chatSessionService.appendMessage({
        tenantId: tenant.id,
        customerPhone: operatorPhone,
        role: 'user',
        content: label,
        mediaType: audioParts.length > 0 || userMediaUrl ? 'audio' : null,
        mediaUrl: userMediaUrl || null
      });
    }
    return createOrUpdateOperatorDraft({
      tenant,
      operatorPhone,
      booking: followUp.patch,
      existingDraft: draft,
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession: activeTypingSession
    });
  }

  if (ownsTypingSession && activeTypingSession) activeTypingSession.stop();
  return null;
}

/**
 * Processa o comando `!agenda` e sua confirmação em 2 etapas para contatos autorizados.
 */
async function tryHandleWhatsAppAgendaCommand({
  tenant,
  customerPhone,
  text,
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.whatsappCommand) return null;

  const trimmed = String(text || '').trim();
  if (!trimmed) return null;

  const contact = await isAuthorizedAgendaOperator(tenant.id, customerPhone);
  if (!contact) return null;

  const session = await chatSessionService.getOrCreateSession(tenant.id, customerPhone);
  const isAgendaCmdSyntax = /^(?:!|\/)?agend(?:a|ar)\b(?:\s*:|\s+|$)/i.test(trimmed);

  // Etapa 2: Resposta pendente (Sim / Não / Correção em texto)
  if (session.state === 'AWAITING_AGENDA_CMD_CONFIRM' && !isAgendaCmdSyntax) {
    return handleOperatorPendingDraftTurn({
      tenant,
      operatorPhone: customerPhone,
      text: trimmed,
      audioParts: [],
      instanceName,
      lastMessageKey,
      syncPrefs,
      overrideCfg,
      typingSession,
      userInputLabel: trimmed,
      logUserMessage: true
    });
  }

  // Etapa 1: Comando !agenda ou Agenda: recebido
  if (!isAgendaCmdSyntax) return null;

  let activeTypingSession = typingSession;
  if (instanceName && true) {
    if (!activeTypingSession) {
      activeTypingSession = evolutionClient.createTypingSession(instanceName, customerPhone, {
        overrideCfg,
        altJid: lastMessageKey?.remoteJid || null,
        quotedMessageKey: lastMessageKey || null,
        pulseMs: 2400
      });
    }
    activeTypingSession.start(0);
  }

  await chatSessionService.appendMessage({
    tenantId: tenant.id,
    customerPhone,
    role: 'user',
    content: trimmed
  });

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const parsed = parseAgendaCommandText(trimmed, services, getTenantCityNames(tenant));

  if (parsed.isHelp) {
    const helpMsg =
      `Para adicionar um compromisso direto na agenda, envie assim:\n\n` +
      `*!agenda João Silva, 15/12 14:30, Rua das Flores 120, Igrejinha, Desentupimento pia, 60min, 51999998888*\n\n` +
      `(Ou mande um áudio natural falando cliente, serviço, data, horário e endereço.)`;
    if (instanceName) {
      const typingOn = true;
      const typingMs = typingOn
        ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(helpMsg, tenant)))
        : 0;
      const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
        ? lastMessageKey.remoteJid
        : customerPhone;
      if (typingOn && activeTypingSession) {
        await activeTypingSession.finishBeforeFirstBubble(typingMs || 2000);
      }
      await evolutionClient
        .sendTextMessage(
          instanceName,
          targetJid,
          helpMsg,
          lastMessageKey,
          overrideCfg,
          typingOn && activeTypingSession
            ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
            : typingMs > 0
            ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
            : {}
        )
        .catch(() => {});
    }
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone,
      role: 'model',
      content: helpMsg,
      metadata: { action: 'agenda_cmd_help' }
    });
    return { handled: true, action: 'help', text: helpMsg };
  }

  return createOrUpdateOperatorDraft({
    tenant,
    operatorPhone: customerPhone,
    booking: {
      customerName: parsed.customerName,
      customerPhone: parsed.customerPhone,
      serviceName: parsed.serviceTitle,
      date: parsed.dateIso,
      time: parsed.timeStr,
      durationMinutes: parsed.durationMinutes,
      address: parsed.address || '',
      city: parsed.city || ''
    },
    existingDraft: null,
    instanceName,
    lastMessageKey,
    syncPrefs,
    overrideCfg,
    typingSession: activeTypingSession
  });
}

/**
 * Grava agendamento solicitado diretamente pelo cliente via IA ([BOOK_APPOINTMENT:...]).
 */
async function createBotBookedAppointment({
  tenant,
  customerPhone,
  customerName,
  booking,
  allowStaffOverride = false
}) {
  const features = getAgendaFeatures(tenant);
  if (!allowStaffOverride && !features.clientSelfBooking) {
    return { created: false, reason: 'clientSelfBooking_disabled' };
  }

  const m = String(booking.date || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const normalizedTime = String(booking.time || '').trim() || '09:00';
  const tm = normalizedTime.match(/^(\d{1,2}):(\d{2})$/);
  if (!m || !tm) {
    return { created: false, reason: 'invalid_datetime' };
  }

  const tz = getTenantTimeZone(tenant);
  const scheduledAt = buildDateInTimeZone(
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    Number(tm[1]),
    Number(tm[2]),
    tz
  );

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true }
  });
  const normSvc = normalizeText(booking.serviceName || '');
  const matchedService =
    services.find((s) => normalizeText(s.name) === normSvc) ||
    services.find((s) => normSvc && normalizeText(s.name).includes(normSvc)) ||
    null;

  let professionalId = booking.professionalId || null;
  if (!professionalId && booking.professionalName) {
    const rawProfs = await prisma.professional.findMany({
      where: { tenantId: tenant.id, active: true },
      select: { id: true, name: true, availableScopes: true }
    });
    const profs = rawProfs.filter(hasAgendaScope);
    const normProf = normalizeText(booking.professionalName);
    const matchedProf = profs.find((p) => normalizeText(p.name).includes(normProf) || normProf.includes(normalizeText(p.name)));
    if (matchedProf) professionalId = matchedProf.id;
  }

  const durationMinutes = Math.max(
    15,
    Number(booking.durationMinutes || matchedService?.durationMinutes || 60)
  );

  const resolvedCustomerPhone = allowStaffOverride
    ? normalizeDigits(booking.customerPhone || '')
    : normalizeDigits(customerPhone);

  return withTenantAgendaLock(tenant.id, async () => {
    const validation = await validateAppointmentSlot(tenant, {
      scheduledAt,
      durationMinutes,
      professionalId
    });

    if (!validation.ok && !allowStaffOverride) {
      const codeMap = {
        DAY_CLOSED: 'day_closed',
        INSUFFICIENT_DURATION: 'insufficient_duration',
        SLOT_CONFLICT: 'slot_conflict'
      };
      return {
        created: false,
        reason: codeMap[validation.code] || 'slot_conflict',
        message: validation.message,
        conflicts: validation.conflicts || [],
        dayAvailability: validation.dayAvailability || null,
        availableTimes: validation.dayAvailability?.availableTimes || [],
        nextAvailableDays: validation.nextAvailableDays || []
      };
    }

    const overlapNote =
      allowStaffOverride && !validation.ok
        ? ` (Observação: ${validation.message})`
        : '';

    const saved = await prisma.appointment.create({
      data: {
        tenantId: tenant.id,
        serviceId: matchedService?.id || null,
        professionalId: professionalId || null,
        title: booking.serviceName || matchedService?.name || 'Atendimento agendado',
        address: booking.address || null,
        customerName: booking.customerName || customerName || (resolvedCustomerPhone ? `Cliente ${resolvedCustomerPhone}` : 'Cliente'),
        customerPhone: resolvedCustomerPhone,
        scheduledAt,
        status: 'CONFIRMED',
        confirmationStatus: allowStaffOverride
          ? (resolvedCustomerPhone ? 'PENDING' : 'CONFIRMED')
          : 'CONFIRMED',
        confirmedAt: allowStaffOverride && resolvedCustomerPhone ? null : new Date(),
        source: allowStaffOverride ? 'WHATSAPP_CMD' : 'WHATSAPP_BOT',
        agreedPrice: matchedService ? Number(matchedService.price) : null,
        agreedDuration: durationMinutes,
        checkinChecklist: JSON.stringify([]),
        notes: allowStaffOverride
          ? `Agendado pela equipe via WhatsApp IA (${normalizeDigits(customerPhone)})${overlapNote}`
          : 'Agendado automaticamente pelo cliente via WhatsApp IA'
      },
      include: { service: true, professional: true }
    });

    await createAgendaBellNotification(tenant.id, {
      title: allowStaffOverride
        ? `Novo agendamento da equipe (WhatsApp): ${saved.customerName}`
        : `Novo agendamento pelo WhatsApp: ${saved.customerName}`,
      message: `${saved.customerName} — "${saved.title}" para ${formatDateBr(saved.scheduledAt, tz)} às ${formatTimeBr(saved.scheduledAt, tz)} (${formatDurationBr(durationMinutes)})${saved.address ? ` (${saved.address})` : ''}.`,
      category: 'NEWS'
    });

    realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: saved.id });

    return {
      created: true,
      appointment: saved,
      warningAlmostFull: Boolean(validation.warningAlmostFull),
      dayAvailability: validation.dayAvailability || null
    };
  });
}

let schedulerTimer = null;
let schedulerRunning = false;

/**
 * Scheduler de confirmação automática: verifica compromissos próximos e dispara confirmação no WhatsApp.
 */
async function runConfirmationScheduler() {
  if (schedulerRunning) return { skipped: true };
  schedulerRunning = true;
  const summary = { sent: 0, markedNoResponse: 0 };

  try {
    const tenants = await prisma.tenant.findMany({
      where: { active: true },
      include: { whatsappAccounts: true }
    });

    const now = Date.now();

    for (const rawTenant of tenants) {
      const tenant = tenantService.parseTenantSettings(rawTenant);
      if (!tenant.parsedModules.includes('appointments')) continue;
      const features = getAgendaFeatures(tenant);
      if (!features.autoConfirmation) continue;

      const leadMs = features.confirmationLeadHours * 3600 * 1000;
      const windowEnd = new Date(now + leadMs);
      const windowStart = new Date(now + 15 * 60 * 1000);

      // 1. Dispara confirmações pendentes dentro da janela configurada
      const pending = await prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          confirmationStatus: 'PENDING',
          status: { notIn: ['CANCELLED', 'COMPLETED'] },
          scheduledAt: { gte: windowStart, lte: windowEnd }
        },
        take: 10
      });

      const connectedWa = (rawTenant.whatsappAccounts || []).find((w) => w.status === 'CONNECTED');
      for (const appt of pending) {
        if (!normalizeDigits(appt.customerPhone)) continue;
        if (connectedWa?.instanceName) {
          // Enfileira com espaçamento humanizado anti-spam compartilhado com Cobranças
          const enqueueRes = await outboundQueueService.enqueue(tenant, {
            jobKey: `agenda:${appt.id}`,
            category: 'agenda',
            isAutomatic: true,
            run: () => sendAppointmentConfirmation(tenant, appt.id, connectedWa.instanceName)
          });
          if (enqueueRes.queued) {
            summary.queued = (summary.queued || 0) + 1;
          }
        } else {
          await sendAppointmentConfirmation(tenant, appt.id, null).catch(() => {});
          summary.sent += 1;
        }
      }

      // 2. Marca como NO_RESPONSE agendamentos que ficaram sem resposta faltando <= 45 min
      const noReplyCutoff = new Date(now + 45 * 60 * 1000);
      const stale = await prisma.appointment.findMany({
        where: {
          tenantId: tenant.id,
          confirmationStatus: 'AWAITING_REPLY',
          status: { notIn: ['CANCELLED', 'COMPLETED'] },
          scheduledAt: { lte: noReplyCutoff, gte: new Date(now - 2 * 3600 * 1000) }
        },
        take: 10
      });

      for (const appt of stale) {
        await prisma.appointment.update({
          where: { id: appt.id },
          data: { confirmationStatus: 'NO_RESPONSE' }
        });
        await createAgendaBellNotification(tenant.id, {
          title: `Sem resposta na agenda: ${appt.customerName}`,
          message: `${appt.customerName} ainda não respondeu à confirmação de "${appt.title || 'serviço'}" (${formatDateBr(appt.scheduledAt)} às ${formatTimeBr(appt.scheduledAt)}).`,
          category: 'ALERT'
        });
        summary.markedNoResponse += 1;
      }
    }
  } catch (err) {
    logger.warn({ err: err.message }, 'Erro no scheduler de confirmação da agenda');
  } finally {
    schedulerRunning = false;
  }

  return summary;
}

function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    runConfirmationScheduler().catch(() => {});
  }, 60 * 1000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  logger.info('Scheduler automático de confirmação da Agenda NEO iniciado (intervalo 60s).');
}

async function updateConfirmationStatus(tenantId, appointmentId, confirmationStatus, noteText = null) {
  const allowed = ['PENDING', 'AWAITING_REPLY', 'CONFIRMED', 'DECLINED', 'NO_RESPONSE'];
  const next = String(confirmationStatus || '').toUpperCase();
  if (!allowed.includes(next)) {
    throw new Error('Status de confirmação inválido.');
  }

  const owned = await prisma.appointment.findFirst({
    where: { id: String(appointmentId), tenantId },
    include: { service: true, professional: true }
  });
  if (!owned) {
    throw new Error('Compromisso não encontrado neste estabelecimento.');
  }

  const data = {
    confirmationStatus: next,
    ...(next === 'CONFIRMED' || next === 'DECLINED' ? { confirmedAt: new Date() } : {}),
    ...(next === 'DECLINED' ? { status: 'CANCELLED' } : {}),
    ...(next === 'CONFIRMED' && owned.status === 'CANCELLED' ? { status: 'CONFIRMED' } : {}),
    ...(noteText !== null ? { confirmationReplyText: String(noteText).slice(0, 220) } : {})
  };

  const updated = await prisma.appointment.update({
    where: { id: owned.id },
    data,
    include: { service: true, professional: true }
  });
  realtimeBus.emitTenantEvent(tenantId, 'appointments_updated', { appointmentId: updated.id });
  return updated;
}

async function generateAppointmentVoucherPdf(tenant, appointment) {
  if (!appointment) {
    throw new Error('Agendamento não encontrado para gerar comprovante.');
  }

  const fontRegularPath = path.join(__dirname, '..', '..', 'assets', 'fonts', 'IBMPlexSans-Regular.ttf');
  const fontBoldPath = path.join(__dirname, '..', '..', 'assets', 'fonts', 'IBMPlexSans-Bold.ttf');
  const hasCustomFonts = fs.existsSync(fontRegularPath) && fs.existsSync(fontBoldPath);
  const fReg = hasCustomFonts ? fontRegularPath : 'Helvetica';
  const fBold = hasCustomFonts ? fontBoldPath : 'Helvetica-Bold';

  const voucherCode =
    String(appointment.voucherCode || '').trim() ||
    `OS-${String(appointment.id || '0000').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase()}`;

  const timeZone = getTenantTimeZone(tenant);
  const rawDate = appointment.scheduledAt || appointment.startTime || appointment.createdAt;
  const startDt = rawDate ? new Date(rawDate) : null;
  const dateLabel =
    startDt && !Number.isNaN(startDt.getTime())
      ? startDt.toLocaleDateString('pt-BR', { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' })
      : '—';
  const timeLabel =
    startDt && !Number.isNaN(startDt.getTime())
      ? startDt.toLocaleTimeString('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false })
      : '—';

  const durationMin = Number(
    appointment.agreedDuration ?? appointment.durationMin ?? appointment.service?.durationMinutes ?? appointment.service?.durationMin ?? 60
  );
  const priceValue = Number(appointment.agreedPrice ?? appointment.service?.price ?? 0);
  const serviceTitle =
    String(appointment.title || appointment.service?.name || 'Atendimento agendado') +
    (appointment.variantLabel ? ` (${appointment.variantLabel})` : '');

  const statusMap = {
    CONFIRMED: { label: 'Confirmado', bg: '#DCFCE7', fg: '#166534' },
    AWAITING_REPLY: { label: 'Aguardando confirmação', bg: '#FEF3C7', fg: '#92400E' },
    AWAITING_CONFIRMATION: { label: 'Aguardando confirmação', bg: '#FEF3C7', fg: '#92400E' },
    DECLINED: { label: 'Cancelado', bg: '#FEE2E2', fg: '#991B1B' },
    NO_RESPONSE: { label: 'Sem resposta', bg: '#FFEDD5', fg: '#9A3412' },
    PENDING: { label: 'Pendente', bg: '#E4E4E7', fg: '#27272A' }
  };
  const statusInfo = statusMap[String(appointment.confirmationStatus || '').toUpperCase()] || statusMap.PENDING;

  const qrPayload = JSON.stringify({
    code: voucherCode,
    tenant: tenant?.slug || '',
    id: appointment.id,
    date: dateLabel,
    time: timeLabel
  });
  const qrBuffer = await QRCode.toBuffer(qrPayload, {
    type: 'png',
    width: 180,
    margin: 1,
    color: { dark: '#0A0A0B', light: '#FFFFFF' }
  });

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = doc.page.width;
    const contentW = pageW - 80;

    // Cabeçalho Carbono + Volt (Padrão visual NEO)
    doc.rect(40, 40, contentW, 102).fill('#0A0A0B');
    doc.rect(40, 40, 5, 102).fill('#D4FF00');

    doc.fillColor('#D4FF00').font(fBold).fontSize(9)
      .text('NEO · ORDEM DE SERVIÇO & COMPROVANTE DE AGENDA', 58, 56, { width: contentW - 140 });
    doc.fillColor('#FFFFFF').font(fBold).fontSize(17)
      .text(String(tenant?.name || 'Neoxy.ai'), 58, 72, { width: contentW - 140, ellipsis: true });
    doc.fillColor('#A1A1AA').font(fReg).fontSize(10)
      .text(`Código: #${voucherCode}  •  Emitido em ${new Date().toLocaleDateString('pt-BR', { timeZone })}`, 58, 98, {
        width: contentW - 140
      });

    // QR Code no canto direito do cabeçalho
    doc.roundedRect(pageW - 126, 49, 76, 84, 6).fill('#FFFFFF');
    doc.image(qrBuffer, pageW - 121, 53, { width: 66, height: 66 });
    doc.fillColor('#0A0A0B').font(fBold).fontSize(7)
      .text(`#${voucherCode}`, pageW - 126, 121, { width: 76, align: 'center' });

    // Card de Status & Serviço
    let y = 160;
    doc.roundedRect(40, y, contentW, 76, 8).fillAndStroke('#F6F6F4', '#E2E2DE');
    doc.fillColor('#71717A').font(fBold).fontSize(8.5)
      .text('SERVIÇO / ATENDIMENTO', 56, y + 14);
    doc.fillColor('#0A0A0B').font(fBold).fontSize(14)
      .text(serviceTitle, 56, y + 28, { width: contentW - 190, ellipsis: true });
    doc.fillColor('#52525B').font(fReg).fontSize(9.5)
      .text(
        `Canal: ${String(appointment.source || 'PANEL')}${priceValue > 0 ? `  •  Valor: R$ ${priceValue.toFixed(2).replace('.', ',')}` : ''}`,
        56,
        y + 51
      );

    // Pílula de status
    doc.roundedRect(pageW - 190, y + 22, 134, 24, 12).fill(statusInfo.bg);
    doc.fillColor(statusInfo.fg).font(fBold).fontSize(9)
      .text(statusInfo.label.toUpperCase(), pageW - 190, y + 29, { width: 134, align: 'center' });

    // Grid de Dados Principais
    y += 94;
    const rows = [
      ['Cliente', String(appointment.customerName || '—')],
      ['Telefone / WhatsApp', String(appointment.customerPhone || '—')],
      ['Data e Horário', `${dateLabel} às ${timeLabel}h (${durationMin} min)`],
      ['Equipe / Profissional', String(appointment.professional?.name || 'Equipe Técnica')],
      ['Local / Endereço', String(appointment.address || 'A confirmar no atendimento')]
    ];

    doc.roundedRect(40, y, contentW, rows.length * 42 + 16, 8).fillAndStroke('#FFFFFF', '#E2E2DE');
    let rowY = y + 12;
    rows.forEach(([label, value], idx) => {
      doc.fillColor('#71717A').font(fBold).fontSize(8)
        .text(label.toUpperCase(), 56, rowY, { width: contentW - 32 });
      doc.fillColor('#0A0A0B').font(fReg).fontSize(10.5)
        .text(value, 56, rowY + 12, { width: contentW - 32, ellipsis: true });
      rowY += 42;
      if (idx < rows.length - 1) {
        doc.moveTo(56, rowY - 6).lineTo(pageW - 56, rowY - 6).strokeColor('#F0F0EC').lineWidth(0.8).stroke();
      }
    });

    y += rows.length * 42 + 32;

    if (appointment.notes) {
      doc.roundedRect(40, y, contentW, 74, 8).fillAndStroke('#F6F6F4', '#E2E2DE');
      doc.fillColor('#71717A').font(fBold).fontSize(8).text('OBSERVAÇÕES DO ATENDIMENTO', 56, y + 12);
      doc.fillColor('#27272A').font(fReg).fontSize(9.5)
        .text(String(appointment.notes).slice(0, 320), 56, y + 27, { width: contentW - 32, height: 38 });
      y += 92;
    }

    // Rodapé
    doc.moveTo(40, doc.page.height - 72).lineTo(pageW - 40, doc.page.height - 72).strokeColor('#E2E2DE').lineWidth(0.8).stroke();
    doc.fillColor('#71717A').font(fReg).fontSize(8.5)
      .text(
        `Documento gerado automaticamente pelo sistema NEO (${tenant?.name || 'Neoxy.ai'}). Valide este atendimento informando o código #${voucherCode}.`,
        40,
        doc.page.height - 58,
        { width: contentW, align: 'center' }
      );

    doc.end();
  });

  const safeCode = voucherCode.replace(/[^a-zA-Z0-9_-]/g, '-');
  return {
    buffer,
    fileName: `Comprovante-${safeCode}.pdf`,
    voucherCode
  };
}

/**
 * Monta bloco de contexto com os agendamentos reais deste cliente no painel
 * para que a IA consiga cancelar, confirmar, consultar ou remarcar de forma natural e elástica.
 */
async function buildCustomerAppointmentsContext(tenant, customerPhone) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('appointments') && !mods.includes('services')) return '';

  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return '';

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const allRecent = await prisma.appointment.findMany({
    where: {
      tenantId: tenant.id,
      scheduledAt: { gte: since }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 60
  });
  const appts = allRecent.filter((a) => phonesMatchByVariants(a.customerPhone, customerPhone)).slice(0, 6);

  if (appts.length === 0) return '';

  const tz = getTenantTimeZone(tenant);
  const lines = appts.map((a) => {
    const label = a.title || a.service?.name || 'Serviço';
    const dBr = formatDateBr(a.scheduledAt, tz);
    const tBr = formatTimeBr(a.scheduledAt, tz);
    const addr = a.address ? ` | Local: ${a.address}` : '';
    return `- [ID: ${a.id}] ${label} | Dia ${dBr} às ${tBr}h${addr} | Status: ${a.status} | Confirmação: ${a.confirmationStatus}`;
  });

  const features = getAgendaFeatures(tenant);
  const toolGovernanceService = require('../ai/toolGovernanceService');
  const { effective } = toolGovernanceService.resolveEffectiveToolPolicies(tenant);
  const allowManageAppt = effective.manage_appointments !== 'OFF';
  const allowConfirmAppt = effective.send_appointment_confirmation !== 'OFF';

  const actionLines = [];
  if (allowManageAppt) {
    actionLines.push(
      '1. CANCELAR / DESMARCAR: Se o cliente pedir para cancelar ou desmarcar qualquer compromisso acima (mesmo que ele tenha acabado de confirmar antes, ou mesmo que você não tenha perguntado), confirme o cancelamento com empatia, pergunte se deseja remarcar para outro dia e inclua no final:',
      '[CANCEL_APPOINTMENT:{"appointmentId":"ID_EXATO","reason":"Cancelado pelo cliente no WhatsApp"}]',
      '   (NÃO precisa acionar [HANDOFF] só porque o cliente cancelou normalmente — só use [HANDOFF] se ele estiver irritado/reclamando.)'
    );
  }
  if (allowConfirmAppt) {
    actionLines.push(
      '2. CONFIRMAR / RECONFIRMAR: Se o cliente confirmar um compromisso pendente ou mudar de ideia e reconfirmar um compromisso, responda de forma curta ("Perfeito, [Nome]. Qualquer coisa é só chamar por aqui!") e inclua no final:',
      '[CONFIRM_APPOINTMENT:{"appointmentId":"ID_EXATO"}]'
    );
  }
  if (allowManageAppt) {
    actionLines.push(
      effective.manage_appointments === 'DIRECT'
        ? '3. REMARCAR: Se o cliente pedir para mudar o dia/horário e o novo horário estiver livre na disponibilidade acima, confirme a nova data/hora e inclua: [RESCHEDULE_APPOINTMENT:{"appointmentId":"ID_EXATO","newDate":"YYYY-MM-DD","newTime":"HH:mm","reason":"Remarcado pelo cliente"}]'
        : '3. REMARCAR: Se o cliente pedir para remarcar, pergunte primeiro qual dia/turno fica melhor (se ele ainda não disse). Quando já tiver a preferência de dia/horário, informe que vai encaminhar para a equipe analisar (NÃO diga que já está confirmado) e inclua [RESCHEDULE_APPOINTMENT:{"appointmentId":"ID_EXATO","newDate":"YYYY-MM-DD","newTime":"HH:mm","reason":"Solicitação de remarcação"}] + [HANDOFF].'
    );
  }

  if (actionLines.length === 0) {
    return [
      '=== AGENDAMENTOS REAIS DESTE CLIENTE NA AGENDA (SOMENTE CONSULTA) ===',
      ...lines,
      'Obs.: As ações de remarcar/cancelar/confirmar automaticamente estão desligadas. Apenas informe os dados do registro acima e, se o cliente quiser alterar algo, diga que vai encaminhar para a equipe.'
    ].join('\n');
  }

  return [
    '=== AGENDAMENTOS REAIS DESTE CLIENTE NA AGENDA ===',
    ...lines,
    '',
    'AÇÕES ADAPTATIVAS DE AGENDA (TAGS OCULTAS NO FINAL DA RESPOSTA):',
    ...actionLines,
    '4. Se o cliente tiver mais de um compromisso ativo e não deixar claro qual quer alterar, pergunte educadamente qual deles antes de emitir a tag.'
  ].join('\n');
}

async function findCustomerOwnedAppointment(tenantId, customerPhone, appointmentId, { includeCancelled = false } = {}) {
  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;

  const baseWhere = {
    tenantId,
    ...(includeCancelled ? {} : { status: { not: 'CANCELLED' } })
  };

  if (appointmentId) {
    const exact = await prisma.appointment.findFirst({
      where: { ...baseWhere, id: String(appointmentId).trim() },
      include: { service: true, professional: true }
    });
    if (exact && phonesMatchByVariants(exact.customerPhone, customerPhone)) return exact;
  }

  // Fallback seguro: se houver apenas 1 agendamento futuro/recente do próprio cliente neste tenant
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const allRecent = await prisma.appointment.findMany({
    where: { ...baseWhere, scheduledAt: { gte: since } },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 60
  });
  const candidates = allRecent.filter((a) => phonesMatchByVariants(a.customerPhone, customerPhone));
  return candidates.length === 1 ? candidates[0] : null;
}

/**
 * Cancela um agendamento pertencente ao próprio cliente via ação adaptativa da IA (Multi-Tenant + Anti-IDOR).
 */
async function cancelAppointmentByCustomerAi({ tenant, customerPhone, appointmentId = null, reason = '' }) {
  const appt = await findCustomerOwnedAppointment(tenant.id, customerPhone, appointmentId, { includeCancelled: false });
  if (!appt) {
    return { updated: false, reason: 'not_found_or_ambiguous' };
  }

  const tz = getTenantTimeZone(tenant);
  const serviceLabel = appt.title || appt.service?.name || 'Serviço';
  const dateBr = formatDateBr(appt.scheduledAt, tz);
  const timeBr = formatTimeBr(appt.scheduledAt, tz);
  const storedReason = String(reason || 'Cancelado pelo cliente no WhatsApp').trim().slice(0, 220);

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      status: 'CANCELLED',
      confirmationStatus: 'DECLINED',
      confirmedAt: new Date(),
      confirmationReplyText: storedReason
    },
    include: { service: true, professional: true }
  });

  await createAgendaBellNotification(tenant.id, {
    title: `❌ Agendamento cancelado: ${appt.customerName || customerPhone}`,
    message: `${appt.customerName || customerPhone} cancelou ${serviceLabel} (${dateBr} às ${timeBr}h) pelo WhatsApp.${storedReason ? ` Motivo: "${storedReason}"` : ''}`,
    severity: 'ALERT',
    actionTab: 'appointments'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });
  return { updated: true, appointment: updated };
}

/**
 * Confirma ou reconfirma um agendamento pertencente ao próprio cliente via ação adaptativa da IA.
 */
async function confirmAppointmentByCustomerAi({ tenant, customerPhone, appointmentId = null }) {
  const appt = await findCustomerOwnedAppointment(tenant.id, customerPhone, appointmentId, { includeCancelled: true });
  if (!appt) {
    return { updated: false, reason: 'not_found_or_ambiguous' };
  }

  const tz = getTenantTimeZone(tenant);
  const serviceLabel = appt.title || appt.service?.name || 'Serviço';
  const dateBr = formatDateBr(appt.scheduledAt, tz);
  const timeBr = formatTimeBr(appt.scheduledAt, tz);

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      status: 'CONFIRMED',
      confirmationStatus: 'CONFIRMED',
      confirmedAt: new Date(),
      confirmationReplyText: 'Confirmado pelo cliente no WhatsApp'
    },
    include: { service: true, professional: true }
  });

  await createAgendaBellNotification(tenant.id, {
    title: `✅ Agendamento confirmado: ${appt.customerName || customerPhone}`,
    message: `${appt.customerName || customerPhone} confirmou ${serviceLabel} (${dateBr} às ${timeBr}h) pelo WhatsApp.`,
    severity: 'INFO',
    actionTab: 'appointments'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });
  return { updated: true, appointment: updated };
}

/**
 * Processa solicitação de remarcação feita pelo cliente via ação adaptativa da IA.
 */
async function rescheduleAppointmentByCustomerAi({
  tenant,
  customerPhone,
  appointmentId = null,
  newDate = '',
  newTime = '',
  reason = ''
}) {
  const appt = await findCustomerOwnedAppointment(tenant.id, customerPhone, appointmentId, { includeCancelled: true });
  if (!appt) {
    return { updated: false, notified: false, reason: 'not_found_or_ambiguous' };
  }

  const tz = getTenantTimeZone(tenant);
  const serviceLabel = appt.title || appt.service?.name || 'Serviço';
  const oldDateBr = formatDateBr(appt.scheduledAt, tz);
  const oldTimeBr = formatTimeBr(appt.scheduledAt, tz);
  const features = getAgendaFeatures(tenant);

  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(String(newDate || '').trim());
  const cleanTime = /^\d{1,2}:\d{2}$/.test(String(newTime || '').trim())
    ? String(newTime).trim().padStart(5, '0')
    : formatTimeBr(appt.scheduledAt, tz);

  if (features.clientSelfBooking && hasValidDate) {
    const nextScheduledAt = parseIsoDateAndTimeInZone(String(newDate).trim(), cleanTime, tz);
    if (nextScheduledAt && !Number.isNaN(nextScheduledAt.getTime())) {
      const duration = Number(appt.agreedDuration || appt.service?.durationMinutes || 60);
      const lockedRes = await withTenantAgendaLock(tenant.id, async () => {
        const validation = await validateAppointmentSlot(tenant, {
          scheduledAt: nextScheduledAt,
          durationMinutes: duration,
          professionalId: appt.professionalId || null,
          excludeAppointmentId: appt.id
        });
        if (!validation.ok) {
          return {
            updated: false,
            notified: false,
            reason: validation.code,
            message: validation.message,
            availableTimes: validation.dayAvailability?.availableTimes || [],
            nextAvailableDays: validation.nextAvailableDays || []
          };
        }
        const updated = await prisma.appointment.update({
          where: { id: appt.id },
          data: {
            scheduledAt: nextScheduledAt,
            status: 'CONFIRMED',
            confirmationStatus: 'CONFIRMED',
            confirmedAt: new Date(),
            confirmationReplyText: String(reason || `Remarcado pelo cliente para ${newDate} ${cleanTime}`).slice(0, 220)
          },
          include: { service: true, professional: true }
        });
        const newDateBr = formatDateBr(nextScheduledAt, tz);
        await createAgendaBellNotification(tenant.id, {
          title: `📅 Agendamento remarcado: ${appt.customerName || customerPhone}`,
          message: `${appt.customerName || customerPhone} remarcou ${serviceLabel} de ${oldDateBr} às ${oldTimeBr}h para ${newDateBr} às ${cleanTime}h pelo WhatsApp.`,
          severity: 'INFO',
          actionTab: 'appointments'
        });
        realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });
        return {
          updated: true,
          notified: true,
          appointment: updated,
          warningAlmostFull: Boolean(validation.warningAlmostFull),
          dayAvailability: validation.dayAvailability || null
        };
      });
      if (lockedRes.updated || lockedRes.reason === 'DAY_CLOSED' || lockedRes.reason === 'INSUFFICIENT_DURATION') {
        return lockedRes;
      }
    }
  }

  // Agenda gerenciada pela equipe (ou horário ocupado): registra pedido no Sino para a equipe ajustar
  const requestedSlot = hasValidDate ? `${newDate} às ${cleanTime}h` : String(reason || 'nova data a combinar');
  await createAgendaBellNotification(tenant.id, {
    title: `🔄 Pedido de remarcação: ${appt.customerName || customerPhone}`,
    message: `${appt.customerName || customerPhone} pediu para remarcar ${serviceLabel} (${oldDateBr} às ${oldTimeBr}h) para ${requestedSlot}.`,
    severity: 'ALERT',
    actionTab: 'appointments'
  });
  return { updated: false, notified: true, appointment: appt };
}

/**
 * Monta o contexto da agenda atual da empresa EXCLUSIVAMENTE para operadores autorizados (canUseAgendaCommand = true).
 * Permite alterar data, horário, endereço, serviço ou cancelar agendamentos de qualquer cliente por texto ou áudio.
 */
async function buildStaffAgendaContext(tenant) {
  const mods = Array.isArray(tenant?.parsedModules) ? tenant.parsedModules : [];
  if (!mods.includes('appointments') && !mods.includes('services')) return '';

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const appts = await prisma.appointment.findMany({
    where: {
      tenantId: tenant.id,
      status: { not: 'CANCELLED' },
      scheduledAt: { gte: since }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 25
  });

  if (appts.length === 0) {
    return '=== AGENDA ATUAL DA EMPRESA (ACESSO EXCLUSIVO OPERADOR AUTORIZADO) ===\nNenhum agendamento ativo encontrado a partir de ontem.';
  }

  const tz = getTenantTimeZone(tenant);
  const lines = appts.map((a) => {
    const label = a.title || a.service?.name || 'Serviço';
    const iso = formatDateIsoLocal(a.scheduledAt, tz);
    const dBr = formatDateBr(a.scheduledAt, tz);
    const tBr = formatTimeBr(a.scheduledAt, tz);
    const addr = a.address ? ` | Local: ${a.address}` : '';
    const phone = a.customerPhone ? ` | Tel: ${a.customerPhone}` : '';
    return `- [ID: ${a.id}] Cliente: ${a.customerName || 'Cliente'} | Serviço: ${label} | Data: ${iso} (${dBr}) às ${tBr}h${addr}${phone} | Status: ${a.status}/${a.confirmationStatus}`;
  });

  return [
    '=== AGENDA ATUAL DA EMPRESA (ACESSO EXCLUSIVO OPERADOR AUTORIZADO) ===',
    ...lines
  ].join('\n');
}

/**
 * Busca agendamentos ativos da empresa para edição/cancelamento por operador autorizado (Multi-Tenant estrito).
 */
async function findStaffTargetAppointments(
  tenantId,
  { appointmentId = '', customerQuery = '', serviceQuery = '', dateIso = '' } = {},
  timeZone = 'America/Sao_Paulo'
) {
  if (appointmentId) {
    const exact = await prisma.appointment.findFirst({
      where: {
        id: String(appointmentId).trim(),
        tenantId,
        status: { not: 'CANCELLED' }
      },
      include: { service: true, professional: true }
    });
    if (exact) return { match: exact, candidates: [exact] };
  }

  const since = new Date(Date.now() - 48 * 60 * 60 * 1000);
  const allActive = await prisma.appointment.findMany({
    where: {
      tenantId,
      status: { not: 'CANCELLED' },
      scheduledAt: { gte: since }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 60
  });

  if (allActive.length === 0) return { match: null, candidates: [] };

  const normCust = normalizeText(customerQuery);
  const normSvc = normalizeText(serviceQuery);
  const custTokens = normCust.split(/\s+/).filter((t) => t.length >= 2);
  const svcTokens = normSvc.split(/\s+/).filter((t) => t.length >= 3);
  const filterDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateIso || '').trim()) ? String(dateIso).trim() : '';

  const scored = allActive
    .map((appt) => {
      let score = 0;
      const nameNorm = normalizeText(appt.customerName || '');
      const titleNorm = normalizeText(appt.title || appt.service?.name || '');
      const addrNorm = normalizeText(appt.address || '');
      const apptDate = formatDateIsoLocal(appt.scheduledAt, timeZone);

      if (normCust) {
        if (nameNorm === normCust) score += 100;
        else if (nameNorm.includes(normCust) || normCust.includes(nameNorm)) score += 70;
        else if (custTokens.length > 0) {
          const hits = custTokens.filter((t) => nameNorm.includes(t) || addrNorm.includes(t)).length;
          if (hits === custTokens.length) score += 60;
          else if (hits > 0) score += hits * 22;
        }
      }

      if (normSvc) {
        if (titleNorm === normSvc) score += 45;
        else if (titleNorm.includes(normSvc) || normSvc.includes(titleNorm)) score += 30;
        else if (svcTokens.length > 0) {
          const hits = svcTokens.filter((t) => titleNorm.includes(t)).length;
          score += hits * 14;
        }
      }

      if (filterDate && apptDate === filterDate) {
        score += 35;
      }

      return { appt, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { match: null, candidates: [] };
  }

  const topScore = scored[0].score;
  const topCandidates = scored.filter((s) => s.score >= topScore - 15).map((s) => s.appt);
  return {
    match: topCandidates.length === 1 ? topCandidates[0] : null,
    candidates: topCandidates.slice(0, 5)
  };
}

/**
 * Carrega um agendamento existente do banco e monta um rascunho de edição em 2 etapas ("Resumo -> Sim")
 * EXCLUSIVAMENTE para operadores autorizados (canUseAgendaCommand = true).
 */
async function createOrUpdateOperatorEditDraft({
  tenant,
  operatorPhone,
  editPayload = {},
  instanceName = null,
  lastMessageKey = null,
  syncPrefs = {},
  overrideCfg = null,
  typingSession = null
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.whatsappCommand) {
    return { handled: false, reason: 'command_disabled' };
  }

  const contact = await isAuthorizedAgendaOperator(tenant.id, operatorPhone);
  if (!contact) {
    return { handled: false, reason: 'unauthorized' };
  }

  const tz = getTenantTimeZone(tenant);
  const tenantCities = getTenantCityNames(tenant);

  const sendStaffReply = async (msg, actionTag) => {
    if (instanceName) {
      const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
        ? lastMessageKey.remoteJid
        : operatorPhone;
      const typingOn = true;
      const typingMs = typingOn
        ? Math.min(3500, Math.max(2000, antiBanService.computeTypingDelayMs(msg, tenant)))
        : 0;
      if (typingOn && typingSession) {
        await typingSession.finishBeforeFirstBubble(typingMs || 2000);
      }
      await evolutionClient
        .sendTextMessage(
          instanceName,
          targetJid,
          msg,
          lastMessageKey,
          overrideCfg,
          typingOn && typingSession
            ? { delay: 0, skipPresence: true, altJid: lastMessageKey?.remoteJid || null }
            : typingMs > 0
            ? { delay: typingMs, presence: 'composing', altJid: lastMessageKey?.remoteJid || null }
            : {}
        )
        .catch(() => {});
    }
    await chatSessionService.appendMessage({
      tenantId: tenant.id,
      customerPhone: operatorPhone,
      role: 'model',
      content: msg,
      metadata: { action: actionTag }
    });
    return { handled: true, action: actionTag, text: msg };
  };

  const lookup = await findStaffTargetAppointments(
    tenant.id,
    {
      appointmentId: editPayload.appointmentId || '',
      customerQuery: editPayload.customerQuery || editPayload.customerName || '',
      serviceQuery: editPayload.targetService || editPayload.serviceName || '',
      dateIso: editPayload.currentDate || ''
    },
    tz
  );

  if (!lookup.match && lookup.candidates.length === 0) {
    const queryLabel = editPayload.customerQuery || editPayload.customerName || 'esse cliente';
    return sendStaffReply(
      `Não encontrei nenhum agendamento ativo para *${queryLabel}* na agenda. Pode me dizer o nome exato do cliente ou a data atual do serviço?`,
      'agenda_edit_not_found'
    );
  }

  if (!lookup.match && lookup.candidates.length > 1) {
    const listText = lookup.candidates
      .map((a, idx) => {
        const dBr = formatDateBr(a.scheduledAt, tz);
        const tBr = formatTimeBr(a.scheduledAt, tz);
        const label = a.title || a.service?.name || 'Serviço';
        return `${idx + 1}. *${a.customerName}* — ${label} (${dBr} às ${tBr}h)`;
      })
      .join('\n');
    return sendStaffReply(
      `Encontrei mais de um agendamento parecido na agenda:\n\n${listText}\n\nQual deles você quer alterar?`,
      'agenda_edit_ambiguous'
    );
  }

  const existing = lookup.match;
  const existingDateIso = formatDateIsoLocal(existing.scheduledAt, tz);
  const existingDateFull = formatDateFullBr(existing.scheduledAt, tz);
  const existingTimeStr = formatTimeBr(existing.scheduledAt, tz);
  const existingSplit = splitAddressAndCity(existing.address || '', '', tenantCities);
  const existingServiceTitle = existing.title || existing.service?.name || 'Atendimento agendado';

  const existingDuration = Number(existing.agreedDuration || existing.service?.durationMinutes || 60);
  const baseDraft = {
    mode: 'EDIT',
    editAppointmentId: existing.id,
    previousSummary: {
      customerName: existing.customerName || 'Cliente',
      serviceTitle: existingServiceTitle,
      dateIso: existingDateIso,
      dateFull: existingDateFull,
      timeBr: existingTimeStr,
      durationMinutes: existingDuration,
      durationLabel: formatDurationBr(existingDuration),
      localAddress: existingSplit.localAddress || '',
      city: existingSplit.city || '',
      address: existing.address || ''
    },
    customerName: existing.customerName || 'Cliente',
    customerPhone: existing.customerPhone || '',
    contactSource: existing.customerPhone ? 'operator_provided' : 'not_found',
    matchedContactName: existing.customerName || null,
    contactAvatarUrl: null,
    serviceTitle: existingServiceTitle,
    serviceId: existing.serviceId || null,
    agreedPrice: existing.agreedPrice ?? null,
    localAddress: existingSplit.localAddress || '',
    city: existingSplit.city || '',
    address: existing.address || null,
    dateIso: existingDateIso,
    timeStr: existingTimeStr,
    scheduledAt: new Date(existing.scheduledAt).toISOString(),
    durationMinutes: existingDuration
  };

  // Aplica apenas os campos efetivamente alterados pelo operador
  const patchBooking = {};
  if (editPayload.newCustomerName) patchBooking.customerName = editPayload.newCustomerName;
  if (editPayload.customerPhone) patchBooking.customerPhone = editPayload.customerPhone;
  if (editPayload.newServiceName || editPayload.serviceName) {
    patchBooking.serviceName = editPayload.newServiceName || editPayload.serviceName;
  }
  if (editPayload.date || editPayload.newDate) {
    patchBooking.date = editPayload.newDate || editPayload.date;
  }
  if (editPayload.time || editPayload.newTime) {
    patchBooking.time = editPayload.newTime || editPayload.time;
  }
  if (editPayload.localAddress !== undefined && editPayload.localAddress !== '') {
    patchBooking.localAddress = editPayload.localAddress;
  }
  if (editPayload.city !== undefined && editPayload.city !== '') {
    patchBooking.city = editPayload.city;
  }
  if (editPayload.address !== undefined && editPayload.address !== '') {
    patchBooking.address = editPayload.address;
  }
  if (editPayload.durationMinutes) {
    patchBooking.durationMinutes = editPayload.durationMinutes;
  }

  return createOrUpdateOperatorDraft({
    tenant,
    operatorPhone,
    booking: patchBooking,
    existingDraft: baseDraft,
    instanceName,
    lastMessageKey,
    syncPrefs,
    overrideCfg,
    typingSession
  });
}

/**
 * Cancela um agendamento de qualquer cliente da empresa a pedido de um operador autorizado (canUseAgendaCommand = true).
 */
async function cancelAppointmentByStaffAi({
  tenant,
  operatorPhone,
  appointmentId = '',
  customerQuery = '',
  reason = ''
}) {
  const features = getAgendaFeatures(tenant);
  if (!features.whatsappCommand) {
    return { updated: false, reason: 'command_disabled' };
  }

  const contact = await isAuthorizedAgendaOperator(tenant.id, operatorPhone);
  if (!contact) {
    return { updated: false, reason: 'unauthorized' };
  }

  const tz = getTenantTimeZone(tenant);
  const lookup = await findStaffTargetAppointments(
    tenant.id,
    { appointmentId, customerQuery },
    tz
  );

  if (!lookup.match) {
    return { updated: false, reason: lookup.candidates.length > 1 ? 'ambiguous' : 'not_found' };
  }

  const appt = lookup.match;
  const serviceLabel = appt.title || appt.service?.name || 'Serviço';
  const dateBr = formatDateBr(appt.scheduledAt, tz);
  const timeBr = formatTimeBr(appt.scheduledAt, tz);
  const storedReason = String(
    reason || `Cancelado via WhatsApp por ${contact.name || contact.phone || operatorPhone}`
  ).slice(0, 220);

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      status: 'CANCELLED',
      confirmationStatus: 'DECLINED',
      confirmedAt: new Date(),
      confirmationReplyText: storedReason
    },
    include: { service: true, professional: true }
  });

  await createAgendaBellNotification(tenant.id, {
    title: `❌ Agendamento cancelado pela equipe: ${appt.customerName || 'Cliente'}`,
    message: `${contact.name || contact.phone || operatorPhone} cancelou ${serviceLabel} de ${appt.customerName || 'Cliente'} (${dateBr} às ${timeBr}h) pelo WhatsApp.`,
    severity: 'ALERT',
    actionTab: 'appointments'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: updated.id });
  return { updated: true, appointment: updated };
}

module.exports = {
  DEFAULT_AGENDA_FEATURES,
  AGENDA_PRESETS,
  withTenantAgendaLock,
  formatDurationBr,
  phoneVariants,
  phonesMatchByVariants,
  formatClientGreetingName,
  getServiceArticle,
  isAuthorizedAgendaOperator,
  getAgendaFeatures,
  updateTenantAgendaFeatures,
  updateTenantAgendaPreferences,
  getAdminAgendaState,
  updateAdminAgendaHours,
  updateAdminAgendaThreshold,
  updateAdminServiceDuration,
  upsertAdminProfessional,
  deleteAdminProfessional,
  updateConfirmationStatus,
  checkSlotConflict,
  getDayScheduleMeta,
  getDayAvailability,
  getAvailableSlots,
  getMonthAvailabilitySummary,
  findNextAvailableDays,
  validateAppointmentSlot,
  buildAvailabilityPromptContext,
  buildCustomerAppointmentsContext,
  buildStaffAgendaContext,
  findStaffTargetAppointments,
  cancelAppointmentByCustomerAi,
  confirmAppointmentByCustomerAi,
  rescheduleAppointmentByCustomerAi,
  createOrUpdateOperatorEditDraft,
  cancelAppointmentByStaffAi,
  sendAppointmentConfirmation,
  sendAppointmentConfirmationEmail,
  classifyYesNo,
  tryHandleConfirmationReply,
  formatDateIsoLocal,
  formatTimeBr,
  getTenantTimeZone,
  buildDateInTimeZone,
  parseAgendaCommandText,
  mergeLocalAddressPreservingNumber,
  splitAddressAndCity,
  resolveRegionalCity,
  extractRegionalCityFromText,
  getTenantCityNames,
  resolveContactForAgendaDraft,
  formatAgendaConfirmationMessage,
  createOrUpdateOperatorDraft,
  handleOperatorPendingDraftTurn,
  tryHandleWhatsAppAgendaCommand,
  createBotBookedAppointment,
  createAgendaBellNotification,
  runConfirmationScheduler,
  startScheduler,
  generateAppointmentVoucherPdf
};
