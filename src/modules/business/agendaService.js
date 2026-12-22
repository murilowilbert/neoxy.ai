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

const DEFAULT_AGENDA_FEATURES = {
  manualAgenda: true,
  autoConfirmation: true,
  clientSelfBooking: false,
  whatsappCommand: true,
  confirmationLeadHours: 24
};

const AGENDA_PRESETS = {
  team_only: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: false,
    whatsappCommand: true,
    confirmationLeadHours: 24
  },
  clinic_self_booking: {
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: true,
    whatsappCommand: true,
    confirmationLeadHours: 24
  }
};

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
  timeZone = 'America/Sao_Paulo'
) {
  const isEdit = draft?.mode === 'EDIT' && Boolean(draft?.editAppointmentId);
  const prev = draft?.previousSummary || {};
  const dateFull = formatDateFullBr(draft.scheduledAt, timeZone);
  const timeBr = formatTimeBr(draft.scheduledAt, timeZone);
  const phoneDisplay = draft.customerPhone ? `*${formatPhoneBr(draft.customerPhone)}*` : '(A preencher)';
  const localDisplay = draft.localAddress ? `*${draft.localAddress}*` : '(A preencher)';
  const cityDisplay = draft.city ? `*${draft.city}*` : '(A preencher)';
  const serviceDisplay = draft.serviceTitle ? `*${draft.serviceTitle}*` : '(A preencher)';
  const conflictWarning = conflictInfo?.hasConflict
    ? `⚠️ _Atenção: já existe "${conflictInfo.conflicts[0].title}" próximo deste horário._\n`
    : '';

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

function getAgendaFeatures(tenant) {
  const raw = tenant?.parsedSettings?.agendaFeatures || {};
  const lead = Number(raw.confirmationLeadHours);
  return {
    manualAgenda: raw.manualAgenda !== false,
    autoConfirmation: raw.autoConfirmation !== false,
    clientSelfBooking: Boolean(raw.clientSelfBooking),
    whatsappCommand: raw.whatsappCommand !== false,
    confirmationLeadHours: Number.isFinite(lead) && lead >= 1 && lead <= 168 ? lead : 24
  };
}

async function updateTenantAgendaFeatures(slug, payload = {}) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }

  let nextFeatures;
  if (payload.preset && AGENDA_PRESETS[payload.preset]) {
    nextFeatures = { ...AGENDA_PRESETS[payload.preset] };
  } else {
    const current = getAgendaFeatures(tenant);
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
          : current.confirmationLeadHours
    };
  }

  // Garante módulo 'appointments' ativo se qualquer sub-função estiver ativada
  const currentModules = Array.isArray(tenant.parsedModules) ? [...tenant.parsedModules] : [];
  const metaUpdates = {};
  if (payload.enableModule && !currentModules.includes('appointments')) {
    metaUpdates.enabledModules = [...currentModules, 'appointments'];
  }

  const updated = await tenantService.updateTenantSettings(
    slug,
    { agendaFeatures: nextFeatures },
    metaUpdates
  );

  return {
    tenant: updated,
    agendaFeatures: getAgendaFeatures(updated)
  };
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
 * Calcula conflitos de horário na agenda de um tenant considerando duração real do serviço.
 */
async function checkSlotConflict(
  tenantId,
  scheduledAt,
  durationMinutes = 60,
  excludeId = null,
  professionalId = null
) {
  const start = new Date(scheduledAt);
  if (Number.isNaN(start.getTime())) return { hasConflict: false, conflicts: [] };
  const dur = Math.max(15, Number(durationMinutes) || 60);
  const end = new Date(start.getTime() + dur * 60 * 1000);

  const dayStart = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0);
  const dayEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 23, 59, 59, 999);

  const where = {
    tenantId,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (excludeId) {
    where.id = { not: String(excludeId) };
  }
  if (professionalId) {
    where.professionalId = String(professionalId);
  }

  const sameDay = await prisma.appointment.findMany({
    where,
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' }
  });

  const conflicts = sameDay.filter((appt) => {
    const aStart = new Date(appt.scheduledAt).getTime();
    const aDur = Math.max(15, Number(appt.agreedDuration || appt.service?.durationMinutes || 60));
    const aEnd = aStart + aDur * 60 * 1000;
    return start.getTime() < aEnd && end.getTime() > aStart;
  });

  return {
    hasConflict: conflicts.length > 0,
    conflicts: conflicts.map((c) => ({
      id: c.id,
      title: c.title || c.service?.name || 'Compromisso',
      customerName: c.customerName,
      scheduledAt: c.scheduledAt,
      durationMinutes: Number(c.agreedDuration || c.service?.durationMinutes || 60)
    }))
  };
}

/**
 * Motor de disponibilidade de horários livres (espelhado na lógica do Cal.com).
 * Cruza expediente comercial, feriados/exceções e agendamentos ocupados com suas durações.
 */
async function getAvailableSlots(tenant, dateIso, durationMinutes = 60, professionalId = null) {
  const dur = Math.max(15, Math.min(480, Number(durationMinutes) || 60));
  const m = String(dateIso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const targetDate = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0)
    : new Date();
  const normalizedDateIso = formatDateIsoLocal(targetDate);

  const bh = tenant?.parsedSettings?.businessHours || {};
  const exceptions = Array.isArray(bh.exceptions) ? bh.exceptions : [];
  const customException = exceptions.find((ex) => ex.date === normalizedDateIso);

  if (customException && customException.type === 'fechado') {
    return {
      date: normalizedDateIso,
      isOpen: false,
      reason: customException.reason || 'Feriado / Folga cadastrada',
      durationMinutes: dur,
      slots: [],
      availableTimes: []
    };
  }

  // Checa feriados nacionais se ativado
  if (bh.autoNationalHolidays) {
    const national = holidaysService.buildLocalBrazilHolidays(targetDate.getFullYear()) || [];
    const hit = national.find((h) => h.date === normalizedDateIso);
    if (hit && !customException) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: `Feriado nacional: ${hit.name}`,
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
  }

  // Determina janelas de atendimento do dia da semana (suporta chaves numéricas '0'..'6' e nomes 'segunda'..'sabado')
  const dayKeys = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const dow = targetDate.getDay();
  const dayKey = dayKeys[dow];
  const numericKey = String(dow);
  let periods = [];

  if (customException && customException.type === 'horario_especial') {
    const spOpen = customException.specialHours?.open || customException.open || '08:00';
    const spClose = customException.specialHours?.close || customException.close || '18:00';
    periods = [{ open: spOpen, close: spClose }];
  } else if (bh.schedule && Array.isArray(bh.schedule[numericKey])) {
    const ranges = bh.schedule[numericKey];
    if (ranges.length === 0) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Estabelecimento fechado neste dia da semana',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    periods = ranges
      .map((r) => ({ open: r.start || r.open, close: r.end || r.close }))
      .filter((r) => r.open && r.close);
  } else if (bh.schedule && bh.schedule[dayKey]) {
    const dayCfg = bh.schedule[dayKey];
    if (dayCfg.closed) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Estabelecimento fechado neste dia da semana',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    if (Array.isArray(dayCfg.periods) && dayCfg.periods.length > 0) {
      periods = dayCfg.periods.map((p) => ({ open: p.open || p.start, close: p.close || p.end }));
    } else if (dayCfg.open && dayCfg.close) {
      periods = [{ open: dayCfg.open, close: dayCfg.close }];
    }
  } else {
    // Fallback comercial padrão (Seg-Sáb 08:00-18:00)
    if (dow === 0) {
      return {
        date: normalizedDateIso,
        isOpen: false,
        reason: 'Fechado aos domingos',
        durationMinutes: dur,
        slots: [],
        availableTimes: []
      };
    }
    periods = [{ open: '08:00', close: '18:00' }];
  }

  const dayStart = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    0,
    0,
    0,
    0
  );
  const dayEnd = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate(),
    23,
    59,
    59,
    999
  );

  const where = {
    tenantId: tenant.id,
    scheduledAt: { gte: dayStart, lte: dayEnd },
    status: { not: 'CANCELLED' },
    confirmationStatus: { not: 'DECLINED' }
  };
  if (professionalId) where.professionalId = String(professionalId);

  const existing = await prisma.appointment.findMany({
    where,
    include: { service: true },
    orderBy: { scheduledAt: 'asc' }
  });

  const busyIntervals = existing.map((a) => {
    const s = new Date(a.scheduledAt);
    const startMin = s.getHours() * 60 + s.getMinutes();
    const dMin = Math.max(15, Number(a.agreedDuration || a.service?.durationMinutes || 60));
    return { start: startMin, end: startMin + dMin };
  });

  const now = new Date();
  const isToday = formatDateIsoLocal(now) === normalizedDateIso;
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + 15;

  const stepMinutes = dur >= 60 ? 30 : 30;
  const slots = [];

  for (const period of periods) {
    const pStart = parseTimeToMinutes(period.open);
    const pEnd = parseTimeToMinutes(period.close);
    if (pStart === null || pEnd === null || pEnd <= pStart) continue;

    for (let cursor = pStart; cursor + dur <= pEnd; cursor += stepMinutes) {
      const slotEnd = cursor + dur;
      const isPast = isToday && cursor < nowMinutes;
      const overlaps = busyIntervals.some((b) => cursor < b.end && slotEnd > b.start);
      const timeStr = minutesToTime(cursor);
      const slotDate = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate(),
        Math.floor(cursor / 60),
        cursor % 60,
        0,
        0
      );
      slots.push({
        time: timeStr,
        iso: slotDate.toISOString(),
        available: !isPast && !overlaps
      });
    }
  }

  return {
    date: normalizedDateIso,
    isOpen: true,
    reason: null,
    durationMinutes: dur,
    slots,
    availableTimes: slots.filter((s) => s.available).map((s) => s.time),
    busyCount: existing.length
  };
}

/**
 * Monta resumo de disponibilidade dos próximos dias para o prompt da IA (quando clientSelfBooking=true).
 */
async function buildAvailabilityPromptContext(tenant) {
  const features = getAgendaFeatures(tenant);
  if (!features.clientSelfBooking) return '';

  const services = await prisma.serviceItem.findMany({
    where: { tenantId: tenant.id, active: true },
    orderBy: { name: 'asc' },
    take: 25
  });

  const lines = [];
  const today = new Date();
  for (let offset = 0; offset < 4; offset++) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
    const iso = formatDateIsoLocal(dt);
    const avail = await getAvailableSlots(tenant, iso, 60);
    if (!avail.isOpen) {
      lines.push(`- ${formatDateBr(dt)} (${iso}): FECHADO (${avail.reason})`);
    } else if (avail.availableTimes.length === 0) {
      lines.push(`- ${formatDateBr(dt)} (${iso}): Agenda lotada`);
    } else {
      const sample = avail.availableTimes.slice(0, 10).join(', ');
      lines.push(`- ${formatDateBr(dt)} (${iso}): horários livres -> ${sample}`);
    }
  }

  const servicesBlock =
    services.length > 0
      ? services
          .map(
            (s) =>
              `• ${s.name}: ${s.durationMinutes} min${s.price ? ` (R$ ${Number(s.price).toFixed(2).replace('.', ',')})` : ''}`
          )
          .join('\n')
      : '• Atendimento / Consulta padrão: 60 min';

  return [
    '=== MÓDULO DE AUTOAGENDAMENTO ATIVO ===',
    'O cliente PODE agendar horários diretamente por aqui.',
    'Serviços e durações disponíveis:',
    servicesBlock,
    '',
    'Disponibilidade real dos próximos dias (considerando duração e horários já ocupados):',
    lines.join('\n'),
    '',
    'REGRAS DE AGENDAMENTO:',
    '1. Antes de confirmar qualquer horário, verifique na lista acima se o dia/horário está livre considerando a duração do serviço.',
    '2. Se estiver ocupado ou fora do expediente, sugira 2 ou 3 horários livres próximos.',
    '3. Peça a confirmação explícita do cliente (nome, dia, horário e serviço) antes de gravar.',
    '4. SOMENTE quando o cliente confirmar que quer agendar, inclua no final da resposta a tag oculta:',
    '[BOOK_APPOINTMENT:{"customerName":"Nome","serviceName":"Serviço","date":"YYYY-MM-DD","time":"HH:mm","durationMinutes":60,"address":""}]'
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
        typingEnabled: syncPrefs?.typingIndicator !== false,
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
    /\b(nao vou|nao posso|nao consigo|nao vai dar|nao da|nao confirmo|prefiro remarcar|quero cancelar|preciso desmarcar|mudar o horario|outro dia)\b/
  ];
  for (const rx of negativePatterns) {
    if (rx.test(norm)) return 'NO';
  }

  const positivePatterns = [
    /^(sim|s|ss|sss|ok|okay|beleza|blz|certo|confirmado|confirmo|positivo|fechado|combinado|pode|claro|com certeza|show|top|perfeito|ta certo|tudo certo|tudo ok|estarei)\b/,
    /\b(pode vir|ta confirmado|esta confirmado|esta sim|tudo certo|pode confirmar|confirmo sim|confirmadissimo)\b/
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

  const pendingAppt = await prisma.appointment.findFirst({
    where: {
      tenantId: tenant.id,
      customerPhone: { in: variants },
      confirmationStatus: 'AWAITING_REPLY',
      status: { not: 'CANCELLED' }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' }
  });

  if (!pendingAppt) return null;

  let decision = audioParts.length === 0 ? classifyYesNo(text) : null;
  let replySummary = String(text || '').trim();

  let localTypingSession = typingSession;
  let ownedTypingSession = false;

  if (!decision && (audioParts.length > 0 || replySummary)) {
    if (instanceName && syncPrefs?.typingIndicator !== false) {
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

  const replyText = isConfirmed
    ? `Perfeito, ${displayName}. Qualquer coisa é só chamar por aqui!`
    : `Entendido, ${displayName}! Já deixei ${article} *${serviceLabel}* (${dateBr} às ${timeBr}h) cancelado aqui na agenda. Se quiser remarcar para outro dia ou horário, é só avisar.`;

  if (instanceName) {
    const targetJid = /@s\.whatsapp\.net$/i.test(String(lastMessageKey?.remoteJid || ''))
      ? lastMessageKey.remoteJid
      : customerPhone;
    const typingOn = syncPrefs?.typingIndicator !== false;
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

  if (isEdit) {
    const existing = await prisma.appointment.findFirst({
      where: { id: String(draft.editAppointmentId), tenantId: tenant.id },
      include: { service: true, professional: true }
    });
    if (!existing) {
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

    const nextScheduledAt = new Date(draft.scheduledAt);
    dateOrTimeChanged = Math.abs(nextScheduledAt.getTime() - new Date(existing.scheduledAt).getTime()) >= 60 * 1000;
    const nextPhone = draft.customerPhone || '';
    const shouldResetConfirmation = Boolean(dateOrTimeChanged && nextPhone);

    saved = await prisma.appointment.update({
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
  } else {
    saved = await prisma.appointment.create({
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
  }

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

  const typingOn = syncPrefs?.typingIndicator !== false;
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
  const typingOn = syncPrefs?.typingIndicator !== false;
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
  const confirmMsg = formatAgendaConfirmationMessage(draft, conflictInfo, tz);
  const typingOn = syncPrefs?.typingIndicator !== false;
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

  const conflictInfo = await checkSlotConflict(tenant.id, draft.scheduledAt, draft.durationMinutes, {
    excludeAppointmentId: draft.editAppointmentId || null
  });

  return dispatchAgendaDraftPrompt({
    tenant,
    operatorPhone,
    draft,
    conflictInfo,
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
  if (instanceName && syncPrefs?.typingIndicator !== false) {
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
  if (instanceName && syncPrefs?.typingIndicator !== false) {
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
      const typingOn = syncPrefs?.typingIndicator !== false;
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

  const durationMinutes = Math.max(
    15,
    Number(booking.durationMinutes || matchedService?.durationMinutes || 60)
  );

  const conflict = await checkSlotConflict(tenant.id, scheduledAt, durationMinutes);
  if (conflict.hasConflict && !allowStaffOverride) {
    return { created: false, reason: 'slot_conflict', conflicts: conflict.conflicts };
  }

  const resolvedCustomerPhone = allowStaffOverride
    ? normalizeDigits(booking.customerPhone || '')
    : normalizeDigits(customerPhone);

  const overlapNote =
    allowStaffOverride && conflict.hasConflict
      ? ` (Observação: já havia "${conflict.conflicts[0]?.title || 'compromisso'}" próximo deste horário)`
      : '';

  const saved = await prisma.appointment.create({
    data: {
      tenantId: tenant.id,
      serviceId: matchedService?.id || null,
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
    message: `${saved.customerName} — "${saved.title}" para ${formatDateBr(saved.scheduledAt)} às ${formatTimeBr(saved.scheduledAt)}${saved.address ? ` (${saved.address})` : ''}.`,
    category: 'NEWS'
  });

  realtimeBus.emitTenantEvent(tenant.id, 'appointments_updated', { appointmentId: saved.id });

  return { created: true, appointment: saved };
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
  const appts = await prisma.appointment.findMany({
    where: {
      tenantId: tenant.id,
      customerPhone: { in: variants },
      scheduledAt: { gte: since }
    },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 6
  });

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

  return [
    '=== AGENDAMENTOS REAIS DESTE CLIENTE NA AGENDA ===',
    ...lines,
    '',
    'AÇÕES ADAPTATIVAS DE AGENDA QUE VOCÊ PODE EXECUTAR SOZINHO (TAGS OCULTAS NO FINAL DA RESPOSTA):',
    '1. CANCELAR / DESMARCAR: Se o cliente pedir para cancelar ou desmarcar qualquer compromisso acima (mesmo que ele tenha acabado de confirmar antes, ou mesmo que você não tenha perguntado), confirme o cancelamento com empatia, pergunte se deseja remarcar para outro dia e inclua no final:',
    '[CANCEL_APPOINTMENT:{"appointmentId":"ID_EXATO","reason":"Cancelado pelo cliente no WhatsApp"}]',
    '   (NÃO precisa acionar [HANDOFF] só porque o cliente cancelou normalmente — só use [HANDOFF] se ele estiver irritado/reclamando.)',
    '2. CONFIRMAR / RECONFIRMAR: Se o cliente confirmar um compromisso pendente ou mudar de ideia e reconfirmar um compromisso, responda de forma curta ("Perfeito, [Nome]. Qualquer coisa é só chamar por aqui!") e inclua no final:',
    '[CONFIRM_APPOINTMENT:{"appointmentId":"ID_EXATO"}]',
    features.clientSelfBooking
      ? '3. REMARCAR: Se o cliente pedir para mudar o dia/horário e o novo horário estiver livre na disponibilidade acima, confirme a nova data/hora e inclua: [RESCHEDULE_APPOINTMENT:{"appointmentId":"ID_EXATO","newDate":"YYYY-MM-DD","newTime":"HH:mm","reason":"Remarcado pelo cliente"}]'
      : '3. REMARCAR: Se o cliente pedir para remarcar, pergunte primeiro qual dia/turno fica melhor (se ele ainda não disse). Quando já tiver a preferência de dia/horário, informe que vai encaminhar para a equipe ajustar a rota e inclua [RESCHEDULE_APPOINTMENT:{"appointmentId":"ID_EXATO","newDate":"YYYY-MM-DD","newTime":"HH:mm","reason":"Solicitação de remarcação"}] + [HANDOFF].',
    '4. Se o cliente tiver mais de um compromisso ativo e não deixar claro qual quer cancelar/alterar, pergunte educadamente qual deles antes de emitir a tag.'
  ].join('\n');
}

async function findCustomerOwnedAppointment(tenantId, customerPhone, appointmentId, { includeCancelled = false } = {}) {
  const variants = phoneVariants(customerPhone);
  if (variants.length === 0) return null;

  const baseWhere = {
    tenantId,
    customerPhone: { in: variants },
    ...(includeCancelled ? {} : { status: { not: 'CANCELLED' } })
  };

  if (appointmentId) {
    const exact = await prisma.appointment.findFirst({
      where: { ...baseWhere, id: String(appointmentId).trim() },
      include: { service: true, professional: true }
    });
    if (exact) return exact;
  }

  // Fallback seguro: se houver apenas 1 agendamento futuro/recente do próprio cliente neste tenant
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const candidates = await prisma.appointment.findMany({
    where: { ...baseWhere, scheduledAt: { gte: since } },
    include: { service: true, professional: true },
    orderBy: { scheduledAt: 'asc' },
    take: 2
  });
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
      const conflict = await checkSlotConflict(tenant.id, nextScheduledAt, duration, {
        professionalId: appt.professionalId || null,
        excludeAppointmentId: appt.id
      });
      if (!conflict.hasConflict) {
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
        return { updated: true, notified: true, appointment: updated };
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
      const typingOn = syncPrefs?.typingIndicator !== false;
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

  const baseDraft = {
    mode: 'EDIT',
    editAppointmentId: existing.id,
    previousSummary: {
      customerName: existing.customerName || 'Cliente',
      serviceTitle: existingServiceTitle,
      dateIso: existingDateIso,
      dateFull: existingDateFull,
      timeBr: existingTimeStr,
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
    durationMinutes: existing.agreedDuration || existing.service?.durationMinutes || 60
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
  phoneVariants,
  formatClientGreetingName,
  getServiceArticle,
  isAuthorizedAgendaOperator,
  getAgendaFeatures,
  updateTenantAgendaFeatures,
  updateConfirmationStatus,
  checkSlotConflict,
  getAvailableSlots,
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
