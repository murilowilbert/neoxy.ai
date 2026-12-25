const prisma = require('../../database/prisma');
const XLSX = require('xlsx');
const axios = require('axios');
const crmExtensions = require('./crmExtensionsService');
const billingService = require('./billingService');
const agendaService = require('./agendaService');
const tenantService = require('../tenants/tenantService');
const realtimeBus = require('../realtime/realtimeBus');
const evolutionClient = require('../whatsapp/evolutionClient');
const whatsappSyncService = require('../whatsapp/whatsappSyncService');
const chatSessionService = require('../chat/chatSessionService');
const { assertSafePublicUrl, validateSafeExternalUrl } = require('../../middleware/security');

const AVATAR_MISS_TTL_MS = 15 * 60 * 1000;
const avatarMissCache = new Map();
const EVO_MSG_SYNC_TTL_MS = 10 * 1000;
const evoMsgSyncCache = new Map();
const evoSyncInFlight = new Map();

function stripChatPrefix(txt) {
  return String(txt || '')
    .replace(/^\*[^*\n]{1,32}:\*\s*\r?\n?/, '')
    .replace(/^IA:\s*/i, '')
    .trim();
}

function normalizeMsgCompareText(txt) {
  return String(txt || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractAllWaIdsFromMeta(meta) {
  const ids = [];
  if (meta?.waMessageKey?.id) ids.push(String(meta.waMessageKey.id));
  if (Array.isArray(meta?.waMessageIds)) {
    for (const id of meta.waMessageIds) {
      if (id && !ids.includes(String(id))) ids.push(String(id));
    }
  }
  return ids;
}

/**
 * Deduplicação defensiva na leitura da conversa para ocultar balões duplicados
 * históricos (ex: balão 1 sincronizado isolado junto do balão 1+2 salvo pelo bot,
 * ou dupla gravação da mensagem do cliente no mesmo minuto).
 */
function deduplicateInboxMessages(messages = []) {
  if (!Array.isArray(messages) || messages.length <= 1) return messages;
  const kept = [];
  const seenWaIds = new Map(); // waId -> index in kept

  for (const m of messages) {
    const meta = parseJsonSafe(m.metadata, {});
    const waIds = extractAllWaIdsFromMeta(meta);
    const isFromMe = m.role !== 'user';
    const rawClean = stripChatPrefix(m.content);
    const normFull = normalizeMsgCompareText(rawClean);
    const ts = new Date(m.createdAt).getTime();

    // 1. Duplicata exata por waId
    let dupIdx = -1;
    for (const id of waIds) {
      if (seenWaIds.has(id)) {
        dupIdx = seenWaIds.get(id);
        break;
      }
    }

    // 2. Duplicata por conteúdo/parágrafo próximo no tempo (mesma direção e mídia)
    if (dupIdx === -1 && normFull && !m.mediaUrl) {
      for (let i = kept.length - 1; i >= 0 && i >= kept.length - 8; i--) {
        const prev = kept[i];
        if ((prev.role !== 'user') !== isFromMe) continue;
        if ((prev.mediaType || null) !== (m.mediaType || null)) continue;
        if (Math.abs(new Date(prev.createdAt).getTime() - ts) > 90 * 1000) continue;

        const prevClean = stripChatPrefix(prev.content);
        const prevNorm = normalizeMsgCompareText(prevClean);
        if (!prevNorm) continue;

        if (prevNorm === normFull) {
          dupIdx = i;
          break;
        }
        // Balão isolado contido dentro de mensagem multi-balão (apenas saídas IA/sistema)
        if (isFromMe) {
          const prevParagraphs = prevClean.split(/\r?\n+/).map(normalizeMsgCompareText).filter(Boolean);
          const curParagraphs = rawClean.split(/\r?\n+/).map(normalizeMsgCompareText).filter(Boolean);
          if (
            (normFull.length >= 12 && (prevParagraphs.includes(normFull) || prevNorm.includes(normFull))) ||
            (prevNorm.length >= 12 && (curParagraphs.includes(prevNorm) || normFull.includes(prevNorm)))
          ) {
            dupIdx = i;
            break;
          }
        }
      }
    }

    if (dupIdx !== -1) {
      const existing = kept[dupIdx];
      const existingLen = String(existing.content || '').trim().length;
      const incomingLen = String(m.content || '').trim().length;
      const existingHasMedia = Boolean(existing.mediaUrl);
      const incomingHasMedia = Boolean(m.mediaUrl);
      if ((incomingHasMedia && !existingHasMedia) || (!existingHasMedia && incomingLen > existingLen)) {
        kept[dupIdx] = m;
      }
      for (const id of waIds) seenWaIds.set(id, dupIdx);
      continue;
    }

    const newIdx = kept.length;
    kept.push(m);
    for (const id of waIds) seenWaIds.set(id, newIdx);
  }

  return kept;
}

function getBrCanonicalGroupKey(rawPhone) {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return String(rawPhone || '').trim();
  const norm = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (norm.length >= 10) {
    return `br:${norm.slice(0, 2)}:${norm.slice(-8)}`;
  }
  return digits;
}

function isWhatsAppAvatarUrlExpired(url) {
  const raw = String(url || '').trim();
  if (!raw || !/^https?:\/\//i.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    const oeHex = parsed.searchParams.get('oe');
    if (oeHex && /^[0-9a-f]+$/i.test(oeHex)) {
      const expiresMs = parseInt(oeHex, 16) * 1000;
      if (Number.isFinite(expiresMs) && expiresMs > 0) {
        return Date.now() >= expiresMs - 60 * 1000;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function formatCatalogItem(item) {
  if (!item) return item;
  return {
    ...item,
    mediaGallery: parseJsonSafe(item.mediaGallery, []),
    availableLocationIds: parseJsonSafe(item.availableLocationIds, [])
  };
}

function toNullableFloat(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function isVideoMediaUrl(url) {
  if (!url) return false;
  return /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(String(url)) || String(url).startsWith('data:video/');
}

function phoneMatchKeys(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return [];
  const keys = new Set([digits]);
  if (digits.startsWith('55') && digits.length >= 12) {
    const local = digits.slice(2);
    keys.add(local);
    if (local.length === 11 && local[2] === '9') {
      keys.add(`${local.slice(0, 2)}${local.slice(3)}`);
      keys.add(`55${local.slice(0, 2)}${local.slice(3)}`);
    } else if (local.length === 10) {
      keys.add(`${local.slice(0, 2)}9${local.slice(2)}`);
      keys.add(`55${local.slice(0, 2)}9${local.slice(2)}`);
    }
  } else if (digits.length === 10 || digits.length === 11) {
    keys.add(`55${digits}`);
    if (digits.length === 11 && digits[2] === '9') {
      keys.add(`${digits.slice(0, 2)}${digits.slice(3)}`);
      keys.add(`55${digits.slice(0, 2)}${digits.slice(3)}`);
    } else if (digits.length === 10) {
      keys.add(`${digits.slice(0, 2)}9${digits.slice(2)}`);
      keys.add(`55${digits.slice(0, 2)}9${digits.slice(2)}`);
    }
  }
  return Array.from(keys);
}

function formatService(s) {
  if (!s) return s;
  const parsedGallery = parseJsonSafe(s.mediaGallery, null);
  const fallbackGallery = [s.imageUrl, s.videoUrl].filter(Boolean);
  const mediaGallery = Array.isArray(parsedGallery)
    ? parsedGallery.filter(Boolean)
    : fallbackGallery;
  return {
    ...s,
    mediaGallery,
    variants: parseJsonSafe(s.variants, []),
    availableLocationIds: parseJsonSafe(s.availableLocationIds, [])
  };
}

function formatAppointment(a) {
  if (!a) return a;
  return {
    ...a,
    service: a.service ? formatService(a.service) : null,
    checkinChecklist: parseJsonSafe(a.checkinChecklist, [])
  };
}

/**
 * Dashboard Metrics & Overview
 */
async function getTenantMetrics(tenantId) {
  const [
    totalCatalog,
    totalServices,
    totalProfessionals,
    totalAppointments,
    pendingDocuments,
    activeSessions,
    totalMessages,
    missedDemands,
    recentSessions,
    allAppointments
  ] = await Promise.all([
    prisma.catalogItem.count({ where: { tenantId } }),
    prisma.serviceItem.count({ where: { tenantId, active: true } }),
    prisma.professional.count({ where: { tenantId, active: true } }),
    prisma.appointment.count({ where: { tenantId, status: { not: 'CANCELLED' } } }),
    prisma.documentSubmission.count({ where: { tenantId, status: 'PENDING' } }),
    prisma.chatSession.count({ where: { tenantId } }),
    prisma.chatMessage.count({ where: { tenantId } }),
    prisma.missedDemand.findMany({
      where: { tenantId },
      orderBy: { searchCount: 'desc' },
      take: 6
    }),
    prisma.chatSession.findMany({
      where: { tenantId },
      orderBy: { lastInteraction: 'desc' },
      take: 5
    }),
    prisma.appointment.findMany({
      where: { tenantId, status: { not: 'CANCELLED' } },
      include: { service: true, professional: true }
    })
  ]);

  const handoffSessions = await prisma.chatSession.count({
    where: { tenantId, state: 'HUMAN_HANDOFF' }
  });

  const readyForPickupCount = allAppointments.filter((a) => a.status === 'READY_FOR_PICKUP').length;
  const inProgressCount = allAppointments.filter((a) => a.status === 'IN_PROGRESS').length;

  const soonThreshold = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const dueReturnsCount = allAppointments.filter(
    (a) => a.returnDueAt && new Date(a.returnDueAt) <= soonThreshold && !a.returnNotified
  ).length;

  return {
    totalCatalog,
    totalServices,
    totalProfessionals,
    totalAppointments,
    readyForPickupCount,
    inProgressCount,
    dueReturnsCount,
    pendingDocuments,
    activeSessions,
    handoffSessions,
    totalMessages,
    missedDemands: missedDemands.map((m) => ({
      ...m,
      term: m.productName
    })),
    recentSessions
  };
}

/**
 * Catalog / Stock CRUD + Importação de Planilha (CSV/XLSX) + Sincronização PDV
 */
async function listCatalogItems(tenantId, search = '', limit = 200) {
  const where = { tenantId };
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { code: { contains: search } },
      { ean: { contains: search } },
      { brand: { contains: search } },
      { category: { contains: search } }
    ];
  }

  const [list, activePromotions] = await Promise.all([
    prisma.catalogItem.findMany({
      where,
      orderBy: { name: 'asc' },
      take: Number(limit)
    }),
    crmExtensions.getActivePromotions(tenantId).catch(() => [])
  ]);
  return crmExtensions.annotateCatalogWithPromotions(
    list.map(formatCatalogItem),
    activePromotions
  );
}

async function upsertCatalogItem(tenantId, data) {
  const code = String(data.code || `ITEM-${Date.now()}`).trim();
  const hasGalleryInput = Array.isArray(data.mediaGallery);
  const safeGallery = hasGalleryInput
    ? Array.from(
        new Set(
          data.mediaGallery
            .map((u) => validateSafeExternalUrl(u, { allowRelative: true }))
            .filter(Boolean)
        )
      )
    : null;
  const imageUrl = hasGalleryInput
    ? safeGallery.find((u) => !isVideoMediaUrl(u)) || null
    : validateSafeExternalUrl(data.imageUrl, { allowRelative: true });
  const videoUrl = hasGalleryInput
    ? safeGallery.find((u) => isVideoMediaUrl(u)) || null
    : validateSafeExternalUrl(data.videoUrl, { allowRelative: true });
  const mediaGalleryJson = hasGalleryInput
    ? JSON.stringify(safeGallery)
    : typeof data.mediaGallery === 'string' && data.mediaGallery.trim()
    ? data.mediaGallery
    : null;

  const availableLocationIdsJson =
    Array.isArray(data.availableLocationIds) && data.availableLocationIds.length > 0
      ? JSON.stringify(data.availableLocationIds)
      : null;

  const payload = {
    code,
    ean: data.ean ? String(data.ean).trim() : null,
    name: String(data.name || '').trim(),
    description: data.description ? String(data.description).trim() : null,
    unit: data.unit ? String(data.unit).trim() : 'un',
    price: Number(String(data.price ?? 0).replace(',', '.')) || 0,
    stockQty: Number(String(data.stockQty ?? 0).replace(',', '.')) || 0,
    category: data.category ? String(data.category).trim() : 'Geral',
    brand: data.brand ? String(data.brand).trim() : null,
    weightKg: toNullableFloat(data.weightKg),
    lengthCm: toNullableFloat(data.lengthCm),
    widthCm: toNullableFloat(data.widthCm),
    heightCm: toNullableFloat(data.heightCm),
    tags: data.tags ? String(data.tags).trim() : null,
    imageUrl,
    videoUrl,
    mediaGallery: mediaGalleryJson,
    availableLocationIds: availableLocationIdsJson,
    hasPhoto: Boolean(imageUrl || videoUrl)
  };

  if (data.id) {
    const owned = await prisma.catalogItem.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Produto não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.catalogItem.update({
      where: { id: owned.id },
      data: payload
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'catalog' });
    return formatCatalogItem(updated);
  }

  const saved = await prisma.catalogItem.upsert({
    where: {
      tenantId_code: {
        tenantId,
        code
      }
    },
    update: payload,
    create: {
      tenantId,
      ...payload
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'catalog' });
  return formatCatalogItem(saved);
}

function normalizeImportedRow(rawRow, idx) {
  const map = Object.create(null);
  for (const [k, v] of Object.entries(rawRow || {})) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    const key = String(k)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
    if (!key || key === 'proto' || key === 'constructor' || key === 'prototype') continue;
    map[key] = v;
  }

  const name =
    map.nome ||
    map.produto ||
    map.descricao ||
    map.item ||
    map.name ||
    map.title ||
    '';
  if (!String(name).trim()) return null;

  const code =
    map.sku ||
    map.codigo ||
    map.cod ||
    map.code ||
    map.codigointerno ||
    map.ref ||
    `IMP-${Date.now()}-${idx}`;

  return {
    code: String(code).trim(),
    ean: map.ean || map.gtin || map.codbarras || map.codigodebarras || null,
    name: String(name).trim(),
    unit: map.unidade || map.un || map.unit || 'un',
    price: map.preco || map.valor || map.precovenda || map.price || 0,
    stockQty: map.estoque || map.qtd || map.quantidade || map.saldo || map.stockqty || 0,
    category: map.categoria || map.grupo || map.departamento || map.category || 'Geral',
    brand: map.marca || map.fabricante || map.brand || null,
    weightKg: map.peso || map.pesokg || map.weightkg || null,
    lengthCm: map.comprimento || map.lengthcm || null,
    widthCm: map.largura || map.widthcm || null,
    heightCm: map.altura || map.heightcm || null,
    imageUrl: map.imagem || map.foto || map.imageurl || map.urlimagem || null,
    videoUrl: map.video || map.videourl || map.urlvideo || null,
    description: map.observacao || map.detalhes || map.description || null
  };
}

async function importCatalogItems(tenantId, { fileName = '', fileBase64 = '', rows = null }) {
  let rawRows = Array.isArray(rows) ? rows : [];

  if (fileBase64) {
    const cleanBase64 = String(fileBase64).includes(',')
      ? String(fileBase64).split(',')[1]
      : String(fileBase64);
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 5 * 1024 * 1024) {
      throw new Error('Planilha excede o limite de segurança de 5 MB.');
    }
    const workbook = XLSX.read(buffer, { type: 'buffer', sheetRows: 5000 });
    const firstSheet = workbook.SheetNames[0];
    if (firstSheet) {
      rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { defval: '' });
    }
  }

  let imported = 0;
  let skipped = 0;
  const savedItems = [];

  for (let i = 0; i < rawRows.length; i++) {
    const normalized = normalizeImportedRow(rawRows[i], i + 1);
    if (!normalized) {
      skipped++;
      continue;
    }
    const item = await upsertCatalogItem(tenantId, normalized);
    savedItems.push(item);
    imported++;
  }

  return {
    fileName,
    totalRows: rawRows.length,
    imported,
    skipped,
    items: savedItems
  };
}

async function syncCatalogPrices(tenantId, { providerUrl, apiKey, items } = {}) {
  let incomingRows = Array.isArray(items) ? items : [];

  // 1. Se foi informada uma URL de provedor externo (ERP / PDV / Planilha CSV ou JSON), busca de lá (com proteção Anti-SSRF)
  if (providerUrl && String(providerUrl).trim()) {
    const safeProviderUrl = await assertSafePublicUrl(String(providerUrl).trim());
    const headers = {};
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
      headers['x-api-key'] = apiKey;
    }
    const resp = await axios.get(safeProviderUrl, {
      headers,
      timeout: 12000,
      maxRedirects: 0,
      maxContentLength: 10 * 1024 * 1024,
      responseType: 'arraybuffer'
    });

    const contentType = String(resp.headers['content-type'] || '').toLowerCase();
    const text = Buffer.from(resp.data).toString('utf8').trim();

    if (contentType.includes('json') || text.startsWith('{') || text.startsWith('[')) {
      const parsed = JSON.parse(text);
      incomingRows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.items)
        ? parsed.items
        : Array.isArray(parsed.products)
        ? parsed.products
        : Array.isArray(parsed.data)
        ? parsed.data
        : [];
    } else {
      const wb = XLSX.read(Buffer.from(resp.data), { type: 'buffer' });
      const firstSheet = wb.SheetNames[0];
      if (firstSheet) {
        incomingRows = XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: '' });
      }
    }
  }

  // 2. Se vieram itens (via PDV externo ou nossa API push), atualiza preços e estoque
  if (incomingRows.length > 0) {
    let updatedCount = 0;
    let createdCount = 0;

    for (let i = 0; i < incomingRows.length; i++) {
      const norm = normalizeImportedRow(incomingRows[i], i + 1);
      if (!norm) continue;

      const existing = await prisma.catalogItem.findFirst({
        where: {
          tenantId,
          OR: [
            { code: norm.code },
            ...(norm.ean ? [{ ean: String(norm.ean) }] : [])
          ]
        }
      });

      if (existing) {
        await prisma.catalogItem.update({
          where: { id: existing.id },
          data: {
            price: Number(String(norm.price).replace(',', '.')) || existing.price,
            stockQty:
              norm.stockQty !== undefined && norm.stockQty !== ''
                ? Number(String(norm.stockQty).replace(',', '.'))
                : existing.stockQty,
            name: norm.name || existing.name,
            ean: norm.ean ? String(norm.ean) : existing.ean,
            brand: norm.brand || existing.brand,
            category: norm.category || existing.category
          }
        });
        updatedCount++;
      } else {
        await upsertCatalogItem(tenantId, norm);
        createdCount++;
      }
    }

    return {
      source: providerUrl || 'api-push',
      updatedCount,
      createdCount,
      syncedAt: new Date().toISOString()
    };
  }

  // 3. Se nenhuma URL externa foi configurada ainda, verifica o catálogo atual e retorna diagnóstico
  const existingCount = await prisma.catalogItem.count({ where: { tenantId } });
  return {
    source: 'local-check',
    updatedCount: 0,
    createdCount: 0,
    existingCount,
    syncedAt: new Date().toISOString(),
    message:
      'Catálogo verificado. Configure a URL do seu provedor PDV/ERP ou envie via API POST /api/v1/tenants/:slug/catalog/sync para atualizar preços automaticamente.'
  };
}

async function deleteCatalogItem(tenantId, itemId) {
  const res = await prisma.catalogItem.deleteMany({
    where: { id: itemId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'catalog' });
  return res;
}

/**
 * Escopos de visibilidade de Profissionais / Recursos por aba do sistema
 */
const VALID_PROFESSIONAL_SCOPES = ['inbox', 'sales', 'agenda'];
const DEFAULT_PROFESSIONAL_SCOPES = ['inbox', 'sales', 'agenda'];

function parseProfessionalScopes(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return [...DEFAULT_PROFESSIONAL_SCOPES];
  }
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [...DEFAULT_PROFESSIONAL_SCOPES];
    }
  }
  if (!Array.isArray(list)) return [...DEFAULT_PROFESSIONAL_SCOPES];
  const seen = new Set();
  const cleaned = [];
  for (const item of list) {
    const key = String(item || '').trim().toLowerCase();
    if (VALID_PROFESSIONAL_SCOPES.includes(key) && !seen.has(key)) {
      seen.add(key);
      cleaned.push(key);
    }
  }
  return cleaned;
}

function hasProfessionalScope(prof, scope) {
  if (!scope) return true;
  return parseProfessionalScopes(prof?.availableScopes).includes(scope);
}

/**
 * Professionals / Resources & Commissions CRUD
 */
async function listProfessionals(tenantId, { scope = null } = {}) {
  const [pros, appointments] = await Promise.all([
    prisma.professional.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' }
    }),
    prisma.appointment.findMany({
      where: { tenantId, status: { not: 'CANCELLED' } },
      include: { service: true }
    })
  ]);

  const normalizedScope = scope ? String(scope).trim().toLowerCase() : null;
  const filteredPros =
    normalizedScope && VALID_PROFESSIONAL_SCOPES.includes(normalizedScope)
      ? pros.filter((p) => parseProfessionalScopes(p.availableScopes).includes(normalizedScope))
      : pros;

  return filteredPros.map((p) => {
    const proAppts = appointments.filter((a) => a.professionalId === p.id);
    const totalRevenue = proAppts.reduce(
      (sum, a) => sum + Number(a.agreedPrice ?? a.service?.price ?? 0),
      0
    );
    const totalCommission = (totalRevenue * Number(p.commissionPct || 0)) / 100;

    return {
      ...p,
      availableScopes: parseProfessionalScopes(p.availableScopes),
      appointmentsCount: proAppts.length,
      totalRevenue,
      totalCommission
    };
  });
}

async function createOrUpdateProfessional(tenantId, data) {
  const payload = {
    name: data.name,
    role: data.role || 'Especialista',
    specialty: data.specialty || null,
    commissionPct: Number(data.commissionPct ?? 30),
    phone: data.phone || null,
    active: typeof data.active === 'boolean' ? data.active : true
  };

  if (data.availableScopes !== undefined) {
    payload.availableScopes = JSON.stringify(parseProfessionalScopes(data.availableScopes));
  } else if (!data.id) {
    payload.availableScopes = JSON.stringify(DEFAULT_PROFESSIONAL_SCOPES);
  }

  if (data.id) {
    const owned = await prisma.professional.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Profissional não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.professional.update({
      where: { id: owned.id },
      data: payload
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'professional' });
    return {
      ...updated,
      availableScopes: parseProfessionalScopes(updated.availableScopes)
    };
  }

  const created = await prisma.professional.create({
    data: {
      tenantId,
      ...payload
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'professional' });
  return {
    ...created,
    availableScopes: parseProfessionalScopes(created.availableScopes)
  };
}

async function deleteProfessional(tenantId, professionalId) {
  const res = await prisma.professional.deleteMany({
    where: { id: professionalId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'professional' });
  return res;
}

/**
 * Equipment CRUD (Equipe -> Equipamentos)
 */
async function listEquipment(tenantId) {
  return prisma.equipment.findMany({
    where: { tenantId },
    orderBy: { name: 'asc' }
  });
}

async function createOrUpdateEquipment(tenantId, data) {
  const name = String(data.name || '').trim();
  if (!name) {
    throw new Error('Informe o nome do equipamento.');
  }
  const payload = {
    name,
    category: data.category ? String(data.category).trim() : null,
    identifier: data.identifier ? String(data.identifier).trim() : null,
    notes: data.notes ? String(data.notes).trim() : null,
    active: typeof data.active === 'boolean' ? data.active : true
  };

  if (data.id) {
    const owned = await prisma.equipment.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Equipamento não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.equipment.update({
      where: { id: owned.id },
      data: payload
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'equipment' });
    return updated;
  }

  const created = await prisma.equipment.create({
    data: {
      tenantId,
      ...payload
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'equipment' });
  return created;
}

async function deleteEquipment(tenantId, equipmentId) {
  const res = await prisma.equipment.deleteMany({
    where: { id: String(equipmentId), tenantId }
  });
  if (!res || res.count === 0) {
    throw new Error('Equipamento não encontrado para esta empresa.');
  }
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'equipment' });
  return res;
}

/**
 * Clients / CRM Cadastro de Clientes (CPF/CNPJ, Razão Social, Nome Fantasia, Representante, Endereço, Telefone, E-mail, Foto)
 */
async function listClients(tenantId, search = '') {
  const where = { tenantId };
  if (search && String(search).trim()) {
    const q = String(search).trim();
    where.OR = [
      { tradeName: { contains: q } },
      { legalName: { contains: q } },
      { representativeName: { contains: q } },
      { document: { contains: q } },
      { phone: { contains: q } },
      { email: { contains: q } },
      { address: { contains: q } }
    ];
  }
  const [clients, waContacts] = await Promise.all([
    prisma.client.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
    }),
    prisma.whatsAppContact.findMany({
      where: { tenantId },
      select: { phone: true, name: true, pushName: true, avatarUrl: true }
    })
  ]);

  const waByKey = new Map();
  for (const c of waContacts) {
    for (const k of phoneMatchKeys(c.phone)) {
      if (!waByKey.has(k)) waByKey.set(k, c);
    }
  }

  return clients.map((client) => {
    const candidatePhone = client.linkedContactPhone || client.phone;
    let matchedContact = null;
    for (const k of phoneMatchKeys(candidatePhone)) {
      if (waByKey.has(k)) {
        matchedContact = waByKey.get(k);
        break;
      }
    }
    const isWhatsAppLinked = Boolean(client.whatsappLinked || matchedContact);
    const liveAvatar =
      !client.customAvatar && matchedContact?.avatarUrl
        ? matchedContact.avatarUrl
        : client.avatarUrl || matchedContact?.avatarUrl || null;

    return {
      ...client,
      avatarUrl: liveAvatar,
      isWhatsAppLinked,
      whatsappAvatarUrl: matchedContact?.avatarUrl || null,
      linkedContactName: matchedContact?.name || matchedContact?.pushName || null
    };
  });
}

async function createOrUpdateClient(tenantId, data) {
  const tradeName = String(data.tradeName || data.legalName || data.representativeName || '').trim();
  if (!tradeName) {
    throw new Error('Informe o Nome Fantasia, Razão Social ou Nome do Cliente.');
  }

  const safeAvatarUrl =
    data.avatarUrl !== undefined && data.avatarUrl !== null && String(data.avatarUrl).trim() !== ''
      ? validateSafeExternalUrl(data.avatarUrl, { allowRelative: true })
      : null;

  const cleanLinkedPhone = data.linkedContactPhone
    ? String(data.linkedContactPhone).replace(/\D/g, '')
    : data.whatsappLinked && data.phone
    ? String(data.phone).replace(/\D/g, '')
    : null;

  const payload = {
    document: data.document ? String(data.document).trim() : null,
    legalName: data.legalName ? String(data.legalName).trim() : null,
    tradeName,
    representativeName: data.representativeName ? String(data.representativeName).trim() : null,
    address: data.address ? String(data.address).trim() : null,
    phone: data.phone ? String(data.phone).trim() : null,
    email: data.email ? String(data.email).trim() : null,
    avatarUrl: safeAvatarUrl,
    whatsappLinked: Boolean(data.whatsappLinked || cleanLinkedPhone),
    linkedContactPhone: cleanLinkedPhone,
    customAvatar: Boolean(data.customAvatar),
    notes: data.notes ? String(data.notes).trim() : null
  };

  if (data.id) {
    const owned = await prisma.client.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Cliente não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.client.update({
      where: { id: owned.id },
      data: payload
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'client' });
    return updated;
  }

  // Deduplicação automática dentro do tenant por telefone normalizado ou CPF/CNPJ
  const docDigits = String(payload.document || '').replace(/\D/g, '');
  const phoneKeys = new Set([
    ...phoneMatchKeys(payload.phone),
    ...phoneMatchKeys(payload.linkedContactPhone)
  ]);
  if (docDigits.length >= 11 || phoneKeys.size > 0) {
    const existingCandidates = await prisma.client.findMany({ where: { tenantId } });
    const matched = existingCandidates.find((cl) => {
      if (docDigits.length >= 11 && String(cl.document || '').replace(/\D/g, '') === docDigits) {
        return true;
      }
      if (phoneKeys.size > 0) {
        for (const k of [...phoneMatchKeys(cl.phone), ...phoneMatchKeys(cl.linkedContactPhone)]) {
          if (phoneKeys.has(k)) return true;
        }
      }
      return false;
    });
    if (matched) {
      const mergedData = {
        document: matched.document || payload.document,
        legalName: matched.legalName || payload.legalName,
        tradeName: matched.tradeName || payload.tradeName,
        representativeName: matched.representativeName || payload.representativeName,
        address: payload.address || matched.address,
        phone: matched.phone || payload.phone,
        email: payload.email || matched.email,
        avatarUrl: payload.avatarUrl || matched.avatarUrl,
        whatsappLinked: Boolean(matched.whatsappLinked || payload.whatsappLinked),
        linkedContactPhone: matched.linkedContactPhone || payload.linkedContactPhone,
        notes: payload.notes
          ? matched.notes && !matched.notes.includes(payload.notes)
            ? `${matched.notes}\n${payload.notes}`
            : payload.notes
          : matched.notes
      };
      const updated = await prisma.client.update({
        where: { id: matched.id },
        data: mergedData
      });
      realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'client' });
      return { ...updated, deduplicated: true };
    }
  }

  const created = await prisma.client.create({
    data: {
      tenantId,
      ...payload
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'client' });
  return created;
}

async function deleteClient(tenantId, clientId) {
  const res = await prisma.client.deleteMany({
    where: { id: clientId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'client' });
  return res;
}

/**
 * Services CRUD (with Porte/Complexity Variants & Return Cycle Days)
 */
async function listServices(tenantId) {
  const [list, activePromotions] = await Promise.all([
    prisma.serviceItem.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' }
    }),
    crmExtensions.getActivePromotions(tenantId).catch(() => [])
  ]);
  return crmExtensions.annotateServicesWithPromotions(
    list.map(formatService),
    activePromotions
  );
}

async function createOrUpdateService(tenantId, data) {
  const variantsJson = Array.isArray(data.variants)
    ? JSON.stringify(data.variants)
    : typeof data.variants === 'string'
    ? data.variants
    : null;

  const returnCycleDays =
    data.returnCycleDays !== undefined && data.returnCycleDays !== '' && data.returnCycleDays !== null
      ? Number(data.returnCycleDays)
      : null;

  const availableLocationIdsJson =
    Array.isArray(data.availableLocationIds) && data.availableLocationIds.length > 0
      ? JSON.stringify(data.availableLocationIds)
      : null;

  const hasGalleryInput = Array.isArray(data.mediaGallery);
  const safeGallery = hasGalleryInput
    ? Array.from(
        new Set(
          data.mediaGallery
            .map((u) => validateSafeExternalUrl(u, { allowRelative: true }))
            .filter(Boolean)
        )
      )
    : undefined;

  const safeServiceImageUrl = hasGalleryInput
    ? safeGallery.find((u) => !isVideoMediaUrl(u)) || null
    : data.imageUrl !== undefined
    ? validateSafeExternalUrl(data.imageUrl, { allowRelative: true })
    : undefined;
  const safeServiceVideoUrl = hasGalleryInput
    ? safeGallery.find((u) => isVideoMediaUrl(u)) || null
    : data.videoUrl !== undefined
    ? validateSafeExternalUrl(data.videoUrl, { allowRelative: true })
    : undefined;

  const mediaGalleryJson = hasGalleryInput
    ? JSON.stringify(safeGallery)
    : undefined;

  if (data.id) {
    const owned = await prisma.serviceItem.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Serviço não encontrado ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.serviceItem.update({
      where: { id: owned.id },
      data: {
        sku: data.sku !== undefined ? (data.sku ? String(data.sku).trim() : null) : undefined,
        name: data.name,
        description: data.description || null,
        unit: data.unit ? String(data.unit).trim() : undefined,
        brand: data.brand !== undefined ? (data.brand ? String(data.brand).trim() : null) : undefined,
        durationMinutes: Number(data.durationMinutes || 30),
        price: Number(data.price || 0),
        category: data.category || 'Serviços',
        imageUrl: safeServiceImageUrl,
        videoUrl: safeServiceVideoUrl,
        mediaGallery: mediaGalleryJson,
        variants: variantsJson,
        availableLocationIds: availableLocationIdsJson,
        returnCycleDays,
        active: typeof data.active === 'boolean' ? data.active : true
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'service' });
    return formatService(updated);
  }

  const created = await prisma.serviceItem.create({
    data: {
      tenantId,
      sku: data.sku ? String(data.sku).trim() : null,
      name: data.name,
      description: data.description || null,
      unit: data.unit ? String(data.unit).trim() : 'serviço',
      brand: data.brand ? String(data.brand).trim() : null,
      durationMinutes: Number(data.durationMinutes || 30),
      price: Number(data.price || 0),
      category: data.category || 'Serviços',
      imageUrl: safeServiceImageUrl ?? null,
      videoUrl: safeServiceVideoUrl ?? null,
      mediaGallery: mediaGalleryJson ?? JSON.stringify([safeServiceImageUrl, safeServiceVideoUrl].filter(Boolean)),
      variants: variantsJson,
      availableLocationIds: availableLocationIdsJson,
      returnCycleDays,
      active: true
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'service' });
  return formatService(created);
}

async function deleteService(tenantId, serviceId) {
  const res = await prisma.serviceItem.deleteMany({
    where: { id: serviceId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'data_updated', { entity: 'service' });
  return res;
}

/**
 * Appointments / Service Orders CRUD (with Check-in Checklist, Variants, Professional & Real-time Tracking)
 */
async function listAppointments(tenantId) {
  const [list, clients] = await Promise.all([
    prisma.appointment.findMany({
      where: { tenantId },
      include: { service: true, professional: true },
      orderBy: { scheduledAt: 'asc' }
    }),
    prisma.client.findMany({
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
    })
  ]);

  const cleanDigits = (v) => String(v || '').replace(/\D/g, '');
  const cleanName = (v) =>
    String(v || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const phonesMatch = (a, b) => {
    const da = cleanDigits(a);
    const db = cleanDigits(b);
    if (!da || !db || da.length < 8 || db.length < 8) return false;
    return da === db || da.slice(-9) === db.slice(-9) || da.slice(-8) === db.slice(-8);
  };

  return list.map((item) => {
    const formatted = formatAppointment(item);
    const apptDoc = cleanDigits(item.customerDocument);
    const apptName = cleanName(item.customerName);
    let matchedEmail = '';
    for (const c of clients) {
      const em = String(c.email || '').trim();
      if (!em) continue;
      if (
        (apptDoc && apptDoc.length >= 11 && cleanDigits(c.document) === apptDoc) ||
        phonesMatch(item.customerPhone, c.linkedContactPhone) ||
        phonesMatch(item.customerPhone, c.phone) ||
        (apptName &&
          (cleanName(c.tradeName) === apptName ||
            cleanName(c.legalName) === apptName ||
            cleanName(c.representativeName) === apptName))
      ) {
        matchedEmail = em;
        break;
      }
    }
    return {
      ...formatted,
      customerEmail: matchedEmail
    };
  });
}

async function createOrUpdateAppointment(tenantId, data, tenantObj = null) {
  let serviceObj = null;
  if (data.serviceId) {
    serviceObj = await prisma.serviceItem.findFirst({
      where: { id: String(data.serviceId), tenantId }
    });
    if (!serviceObj) {
      throw new Error('Serviço informado não pertence a este estabelecimento.');
    }
  }
  if (data.professionalId) {
    const profObj = await prisma.professional.findFirst({
      where: { id: String(data.professionalId), tenantId },
      select: { id: true }
    });
    if (!profObj) {
      throw new Error('Profissional informado não pertence a este estabelecimento.');
    }
  }

  const scheduledDate = data.scheduledAt ? new Date(data.scheduledAt) : new Date();
  if (Number.isNaN(scheduledDate.getTime())) {
    throw new Error('Data ou horário do compromisso inválido.');
  }

  // Calcula data de retorno automaticamente caso o serviço tenha ciclo de retorno
  let returnDueAt = data.returnDueAt ? new Date(data.returnDueAt) : null;
  if (!returnDueAt && serviceObj?.returnCycleDays) {
    returnDueAt = new Date(
      scheduledDate.getTime() + Number(serviceObj.returnCycleDays) * 24 * 3600 * 1000
    );
  }

  const checklistJson = Array.isArray(data.checkinChecklist)
    ? JSON.stringify(data.checkinChecklist)
    : typeof data.checkinChecklist === 'string'
    ? data.checkinChecklist
    : JSON.stringify([]);

  const agreedPrice =
    data.agreedPrice !== undefined && data.agreedPrice !== '' && data.agreedPrice !== null
      ? Number(data.agreedPrice)
      : serviceObj
      ? Number(serviceObj.price)
      : null;

  const agreedDuration =
    data.agreedDuration !== undefined && data.agreedDuration !== '' && data.agreedDuration !== null
      ? Math.max(15, Math.min(480, Math.round(Number(data.agreedDuration))))
      : serviceObj
      ? Number(serviceObj.durationMinutes)
      : null;

  const allowedConfStatuses = ['PENDING', 'AWAITING_REPLY', 'CONFIRMED', 'DECLINED', 'NO_RESPONSE'];
  const confirmationStatus =
    data.confirmationStatus && allowedConfStatuses.includes(String(data.confirmationStatus).toUpperCase())
      ? String(data.confirmationStatus).toUpperCase()
      : undefined;

  const allowedSources = ['PANEL', 'WHATSAPP_BOT', 'WHATSAPP_CMD'];
  const source =
    data.source && allowedSources.includes(String(data.source).toUpperCase())
      ? String(data.source).toUpperCase()
      : undefined;

  const nextStatus = data.status || 'CONFIRMED';
  const isCancelling =
    String(nextStatus).toUpperCase() === 'CANCELLED' || confirmationStatus === 'DECLINED';

  let normalizedCustomerPhone = String(data.customerPhone || '').replace(/\D/g, '');
  if (normalizedCustomerPhone.length === 10 || normalizedCustomerPhone.length === 11) {
    normalizedCustomerPhone = `55${normalizedCustomerPhone}`;
  }

  const payload = {
    customerName: String(data.customerName || '').trim() || 'Cliente',
    customerPhone: normalizedCustomerPhone,
    customerDocument: data.customerDocument !== undefined ? (String(data.customerDocument || '').trim() || null) : undefined,
    title: data.title !== undefined ? (String(data.title || '').trim() || null) : undefined,
    address: data.address !== undefined ? (String(data.address || '').trim() || null) : undefined,
    serviceId: data.serviceId || null,
    professionalId: data.professionalId || null,
    scheduledAt: scheduledDate,
    status: nextStatus,
    ...(confirmationStatus ? { confirmationStatus } : {}),
    ...(source ? { source } : {}),
    variantLabel: data.variantLabel || null,
    agreedPrice,
    agreedDuration,
    checkinChecklist: checklistJson,
    returnDueAt,
    returnNotified: typeof data.returnNotified === 'boolean' ? data.returnNotified : false,
    notes: data.notes || null
  };

  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

  const saved = await agendaService.withTenantAgendaLock(tenantId, async () => {
    if (data.id) {
      const owned = await prisma.appointment.findFirst({
        where: { id: String(data.id), tenantId },
        select: { id: true }
      });
      if (!owned) {
        throw new Error('Agendamento não encontrado ou sem permissão para este estabelecimento.');
      }
    }

    if (!isCancelling) {
      const tenant = tenantObj || (await tenantService.getTenantById(tenantId));
      const effectiveDuration = Math.max(
        15,
        Number(agreedDuration || serviceObj?.durationMinutes || 60)
      );
      const validation = await agendaService.validateAppointmentSlot(tenant, {
        scheduledAt: scheduledDate,
        durationMinutes: effectiveDuration,
        professionalId: data.professionalId || null,
        excludeAppointmentId: data.id ? String(data.id) : null
      });
      if (!validation.ok) {
        const conflictErr = new Error(validation.message);
        conflictErr.statusCode = 409;
        conflictErr.code = validation.code;
        conflictErr.details = {
          conflicts: validation.conflicts || [],
          availableTimes: validation.dayAvailability?.availableTimes || [],
          nextAvailableDays: validation.nextAvailableDays || [],
          dayAvailability: validation.dayAvailability || null
        };
        throw conflictErr;
      }
    }

    if (data.id) {
      return prisma.appointment.update({
        where: { id: String(data.id) },
        data: payload,
        include: { service: true, professional: true }
      });
    }
    return prisma.appointment.create({
      data: {
        tenantId,
        confirmationStatus: confirmationStatus || 'PENDING',
        source: source || 'PANEL',
        ...payload
      },
      include: { service: true, professional: true }
    });
  });

  // Se mudou para READY_FOR_PICKUP ou se foi solicitado disparo de notificação no WhatsApp, registra na conversa do cliente
  if (data.notifyWhatsAppMessage && saved.customerPhone) {
    await prisma.chatSession.upsert({
      where: {
        tenantId_customerPhone: {
          tenantId,
          customerPhone: saved.customerPhone
        }
      },
      update: {
        customerName: saved.customerName,
        lastInteraction: new Date()
      },
      create: {
        tenantId,
        customerPhone: saved.customerPhone,
        customerName: saved.customerName,
        state: 'IDLE'
      }
    });

    await prisma.chatMessage.create({
      data: {
        tenantId,
        customerPhone: saved.customerPhone,
        role: 'model',
        content: data.notifyWhatsAppMessage
      }
    });
  }

  realtimeBus.emitTenantEvent(tenantId, 'appointments_updated', { appointmentId: saved.id });
  return formatAppointment(saved);
}

async function deleteAppointment(tenantId, appointmentId) {
  const res = await prisma.appointment.deleteMany({
    where: { id: appointmentId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'appointments_updated', { appointmentId });
  return res;
}

/**
 * Documents / Bills Submission CRUD (Cobranças: NF, Boletos & Guias)
 */
async function listDocuments(tenantId, filters = {}) {
  return billingService.listBillings(tenantId, filters);
}

async function createOrUpdateDocument(tenantId, data) {
  return billingService.createOrUpdateBilling(tenantId, data);
}

async function deleteDocument(tenantId, documentId) {
  return billingService.deleteBilling(tenantId, documentId);
}

/**
 * Live Inbox & Human Handoff Control
 * Unifica variantes 12/13 dígitos BR, busca as 80 mensagens MAIS RECENTES
 * e sincroniza sob demanda (com cooldown leve) mensagens recentes da Evolution API
 * (incluindo contatos @lid) para que mensagens de clientes nunca desapareçam.
 */
async function syncMissingEvolutionMessages({
  tenant,
  instanceName,
  overrideCfg,
  canonicalPhone,
  phoneVariants,
  existingMessages
}) {
  if (!tenant?.id || !instanceName || !canonicalPhone) return false;
  const remoteMsgs = await evolutionClient
    .fetchRecentMessagesForContact(instanceName, canonicalPhone, overrideCfg, 25)
    .catch(() => []);
  if (!Array.isArray(remoteMsgs) || remoteMsgs.length === 0) return false;

  const messageQueueService = require('../queue/messageQueueService');
  const knownWaIds = new Set();
  const existingSignatures = [];
  for (const m of existingMessages || []) {
    const meta = parseJsonSafe(m.metadata, {});
    for (const id of extractAllWaIdsFromMeta(meta)) {
      knownWaIds.add(id);
    }
    const clean = stripChatPrefix(m.content);
    const paragraphs = clean
      .split(/\r?\n+/)
      .map(normalizeMsgCompareText)
      .filter(Boolean);
    existingSignatures.push({
      isFromMe: m.role !== 'user',
      text: normalizeMsgCompareText(clean),
      paragraphs,
      ts: new Date(m.createdAt).getTime()
    });
  }

  let insertedAny = false;
  for (const rm of remoteMsgs) {
    if (!rm?.waId || knownWaIds.has(rm.waId)) continue;
    // Ignora mensagens do cliente que ainda estão no debounce/processamento do bot
    if (!rm.fromMe && messageQueueService.isInboundMessagePending(rm.waId)) {
      continue;
    }
    const cleanRm = stripChatPrefix(rm.text);
    const normText = normalizeMsgCompareText(cleanRm);
    const isDuplicateContent = existingSignatures.some((sig) => {
      if (sig.isFromMe !== Boolean(rm.fromMe)) return false;
      if (Math.abs(sig.ts - rm.timestampMs) > 180 * 1000) return false;
      if (!normText || !sig.text) return false;
      return (
        sig.text === normText ||
        sig.paragraphs.includes(normText) ||
        sig.text.endsWith(normText) ||
        normText.endsWith(sig.text) ||
        (normText.length >= 10 && sig.text.includes(normText)) ||
        (sig.text.length >= 10 && normText.includes(sig.text))
      );
    });
    if (isDuplicateContent) {
      knownWaIds.add(rm.waId);
      continue;
    }

    // Classifica origem: cliente (`user`) vs saída (`human_agent` se assinado `*Nome:*` ou manual)
    let role = 'user';
    if (rm.fromMe) {
      const hasHumanSig = /^\*[^*\n]{1,32}:\*\s*\n/.test(rm.text || '');
      role = hasHumanSig ? 'human_agent' : 'model';
    }

    let persistedUrl = null;
    if (rm.mediaType && rm.messageKey?.id && ['audio', 'image', 'document'].includes(rm.mediaType)) {
      const fetched = await evolutionClient.getMediaBase64(instanceName, rm.messageKey, overrideCfg).catch(() => null);
      if (fetched?.base64) {
        const saved = await chatSessionService
          .persistChatMedia(tenant, fetched.base64, fetched.mimeType || rm.mimeType || 'application/octet-stream')
          .catch(() => null);
        if (saved?.url) persistedUrl = saved.url;
      }
    }

    await chatSessionService
      .appendMessage({
        tenantId: tenant.id,
        customerPhone: canonicalPhone,
        role,
        content: rm.text,
        mediaType: rm.mediaType || null,
        mediaUrl: persistedUrl,
        createdAt: new Date(rm.timestampMs),
        silent: true,
        metadata: {
          waMessageKey: rm.messageKey || { id: rm.waId, fromMe: Boolean(rm.fromMe), remoteJid: rm.remoteJid },
          fileName: rm.fileName || null,
          mimeType: rm.mimeType || null,
          syncedFromEvolution: true
        }
      })
      .catch(() => {});

    knownWaIds.add(rm.waId);
    existingSignatures.push({
      isFromMe: Boolean(rm.fromMe),
      text: normText,
      paragraphs: cleanRm.split(/\r?\n+/).map(normalizeMsgCompareText).filter(Boolean),
      ts: rm.timestampMs
    });
    insertedAny = true;
  }

  return insertedAny;
}

async function listChatSessionsWithLastMessage(tenantId, options = {}) {
  const [rawSessions, contacts, clients, tenant, waSessions] = await Promise.all([
    prisma.chatSession.findMany({
      where: { tenantId, hideFromInbox: false },
      orderBy: { lastInteraction: 'desc' }
    }),
    prisma.whatsAppContact.findMany({
      where: { tenantId },
      select: { id: true, phone: true, name: true, pushName: true, avatarUrl: true, aiBlocked: true }
    }),
    prisma.client.findMany({
      where: { tenantId },
      select: { phone: true, linkedContactPhone: true, tradeName: true, avatarUrl: true }
    }),
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.tenantWhatsAppSession.findMany({
      where: { tenantId },
      orderBy: { updatedAt: 'desc' }
    })
  ]);

  // Agrupa e unifica sessões duplicadas do mesmo contato (12 vs 13 dígitos BR)
  const groupedMap = new Map();
  const nowDate = new Date();
  for (const s of rawSessions) {
    const groupKey = getBrCanonicalGroupKey(s.customerPhone);
    const existing = groupedMap.get(groupKey);
    const sPausedActive = Boolean(s.pausedUntil && new Date(s.pausedUntil) > nowDate);
    if (!existing) {
      groupedMap.set(groupKey, {
        primary: s,
        phones: new Set([s.customerPhone, ...chatSessionService.getBrazilianPhoneVariants(s.customerPhone)]),
        activePausedUntil: sPausedActive ? s.pausedUntil : null,
        mergedStateData: s.stateData
      });
    } else {
      existing.phones.add(s.customerPhone);
      for (const v of chatSessionService.getBrazilianPhoneVariants(s.customerPhone)) {
        existing.phones.add(v);
      }
      if (sPausedActive && (!existing.activePausedUntil || new Date(s.pausedUntil) > new Date(existing.activePausedUntil))) {
        existing.activePausedUntil = s.pausedUntil;
        existing.mergedStateData = s.stateData || existing.mergedStateData;
      }
      if (!existing.primary.customerName && s.customerName) {
        existing.primary = { ...existing.primary, customerName: s.customerName };
      }
    }
  }
  const mergedSessions = Array.from(groupedMap.values());

  const contactByKey = new Map();
  for (const c of contacts) {
    for (const k of phoneMatchKeys(c.phone)) {
      const prev = contactByKey.get(k);
      if (!prev || (!prev.avatarUrl && c.avatarUrl)) {
        contactByKey.set(k, c);
      }
    }
  }

  const clientByKey = new Map();
  for (const cl of clients) {
    for (const rawPhone of [cl.linkedContactPhone, cl.phone]) {
      for (const k of phoneMatchKeys(rawPhone)) {
        const prev = clientByKey.get(k);
        if (!prev || (!prev.avatarUrl && cl.avatarUrl)) {
          clientByKey.set(k, cl);
        }
      }
    }
  }

  // Enriquecimento opcional de leads de prospecção promovidos para a aba Conversas
  const prospectLeadIds = Array.from(
    new Set(rawSessions.map((s) => s.prospectLeadId).filter(Boolean))
  );
  const prospectLeadMap = new Map();
  if (prospectLeadIds.length > 0) {
    const pLeads = await prisma.prospectLead.findMany({
      where: { tenantId, id: { in: prospectLeadIds } },
      select: {
        id: true,
        name: true,
        status: true,
        aiSummary: true,
        category: true,
        city: true,
        convertedClientId: true
      }
    });
    for (const pl of pLeads) {
      prospectLeadMap.set(pl.id, pl);
    }
  }

  const connectedWa = waSessions.find((w) => w.status === 'CONNECTED') || null;
  const instanceName = connectedWa?.instanceName || null;
  const overrideCfg = tenant ? whatsappSyncService.getOverrideCfg(tenant) : null;
  const nowTs = Date.now();
  let liveLookupsBudget = 15;
  const focusGroupKey = options?.focusPhone ? getBrCanonicalGroupKey(options.focusPhone) : null;
  const forceSync = Boolean(options?.forceSync);
  let evoSyncBudget = instanceName ? (focusGroupKey ? 1 : 4) : 0;

  const enriched = await Promise.all(
    mergedSessions.map(async (entry, idx) => {
      const s = entry.primary;
      const phoneVariants = Array.from(entry.phones).filter(Boolean);
      const groupKey = getBrCanonicalGroupKey(s.customerPhone);

      let rawMessages = await prisma.chatMessage.findMany({
        where: {
          tenantId,
          customerPhone: phoneVariants.length > 1 ? { in: phoneVariants } : s.customerPhone
        },
        orderBy: { createdAt: 'desc' },
        take: 80
      });

      // Sincronização leve com Evolution API (garante mensagens recebidas de @lid/WhatsApp mesmo em dev local ou pós-restart)
      const isSyncCandidate =
        instanceName &&
        ((focusGroupKey && focusGroupKey === groupKey) || (!focusGroupKey && idx < 4));
      if (isSyncCandidate && evoSyncBudget > 0) {
        const syncKey = `${tenantId}:${groupKey}`;
        const lastSyncAt = evoMsgSyncCache.get(syncKey) || 0;
        const cooldown = focusGroupKey ? 5000 : EVO_MSG_SYNC_TTL_MS;
        if ((forceSync || nowTs - lastSyncAt >= cooldown) && !evoSyncInFlight.has(syncKey)) {
          evoSyncBudget -= 1;
          evoMsgSyncCache.set(syncKey, nowTs);
          const syncPromise = syncMissingEvolutionMessages({
            tenant,
            instanceName,
            overrideCfg,
            canonicalPhone: s.customerPhone,
            phoneVariants,
            existingMessages: rawMessages
          }).finally(() => {
            evoSyncInFlight.delete(syncKey);
          });
          evoSyncInFlight.set(syncKey, syncPromise);
          const inserted = await syncPromise;
          if (inserted) {
            rawMessages = await prisma.chatMessage.findMany({
              where: {
                tenantId,
                customerPhone: phoneVariants.length > 1 ? { in: phoneVariants } : s.customerPhone
              },
              orderBy: { createdAt: 'desc' },
              take: 80
            });
          }
        }
      }

      const messages = deduplicateInboxMessages(rawMessages.reverse());

      // Auto-cura visual/DB para pausas do dia anterior que já expiraram (retornou para IA Ativa)
      const effectivePausedUntil = entry.activePausedUntil;
      const effectiveState = effectivePausedUntil ? 'HUMAN_HANDOFF' : s.state === 'HUMAN_HANDOFF' ? 'IDLE' : s.state;
      if (!effectivePausedUntil && (s.state === 'HUMAN_HANDOFF' || s.pausedUntil)) {
        prisma.chatSession
          .updateMany({
            where: { tenantId, customerPhone: { in: phoneVariants } },
            data: { state: 'IDLE', pausedUntil: null }
          })
          .catch(() => {});
      }

      const parsedState = parseJsonSafe(entry.mergedStateData || s.stateData, {});
      const cleanPhone = String(s.customerPhone || '').replace(/[^0-9]/g, '');
      const matchKeys = phoneMatchKeys(cleanPhone);

      let contact = null;
      for (const k of matchKeys) {
        if (contactByKey.has(k)) {
          contact = contactByKey.get(k);
          break;
        }
      }

      let linkedClient = null;
      for (const k of matchKeys) {
        if (clientByKey.has(k)) {
          linkedClient = clientByKey.get(k);
          break;
        }
      }

      let avatarUrl = contact?.avatarUrl || linkedClient?.avatarUrl || null;
      const needsRefresh = !avatarUrl || isWhatsAppAvatarUrlExpired(avatarUrl);

      if (needsRefresh && instanceName && cleanPhone.length >= 10 && liveLookupsBudget > 0) {
        const cacheKey = `${tenantId}:${cleanPhone}`;
        const missedAt = avatarMissCache.get(cacheKey);
        if (!missedAt || nowTs - missedAt > AVATAR_MISS_TTL_MS) {
          liveLookupsBudget -= 1;
          const fetchedUrl = await evolutionClient
            .fetchProfilePictureUrl(instanceName, cleanPhone, overrideCfg)
            .catch(() => null);
          if (fetchedUrl) {
            avatarUrl = fetchedUrl;
            avatarMissCache.delete(cacheKey);
            if (contact?.id) {
              prisma.whatsAppContact
                .update({ where: { id: contact.id }, data: { avatarUrl: fetchedUrl } })
                .catch(() => {});
            } else {
              prisma.whatsAppContact
                .upsert({
                  where: { tenantId_phone: { tenantId, phone: cleanPhone } },
                  update: { avatarUrl: fetchedUrl },
                  create: {
                    tenantId,
                    phone: cleanPhone,
                    name: s.customerName || linkedClient?.tradeName || null,
                    avatarUrl: fetchedUrl,
                    source: 'whatsapp'
                  }
                })
                .catch(() => {});
            }
          } else {
            avatarMissCache.set(cacheKey, nowTs);
          }
        }
      }

      const latestMsgDate = messages.length > 0 ? messages[messages.length - 1].createdAt : s.lastInteraction;

      return {
        ...s,
        state: effectiveState,
        pausedUntil: effectivePausedUntil,
        lastInteraction:
          latestMsgDate && new Date(latestMsgDate) > new Date(s.lastInteraction || 0)
            ? latestMsgDate
            : s.lastInteraction,
        handoffReason: effectivePausedUntil ? parsedState?.handoffReason || 'human_handoff' : null,
        contactId: contact?.id || null,
        customerName:
          contact?.name || contact?.pushName || linkedClient?.tradeName || s.customerName || null,
        pushName: contact?.pushName || null,
        avatarUrl,
        aiBlocked: Boolean(contact?.aiBlocked),
        sentiment: parsedState?.sentiment || 'NEUTRAL',
        sentimentReason: parsedState?.sentimentReason || null,
        flaggedAt: parsedState?.flaggedAt || null,
        prospectLead: s.prospectLeadId ? prospectLeadMap.get(s.prospectLeadId) || null : null,
        messages
      };
    })
  );

  // Ordena pelas interações mais recentes após merge/sync
  enriched.sort((a, b) => new Date(b.lastInteraction || 0).getTime() - new Date(a.lastInteraction || 0).getTime());

  return enriched;
}

async function toggleHumanHandoff(tenantId, customerPhone, pauseForHuman = true) {
  if (pauseForHuman) {
    const messageQueueService = require('../queue/messageQueueService');
    messageQueueService.cancelPendingForCustomer(tenantId, customerPhone);
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } }).catch(() => null);
    const parsedSettings = parseJsonSafe(tenant?.settings, {});
    const timezone = parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    return chatSessionService.pauseSessionUntilEndOfDay(tenantId, customerPhone, {
      reason: 'manual_takeover',
      timezone
    });
  }

  return chatSessionService.resumeSession(tenantId, customerPhone);
}

module.exports = {
  getTenantMetrics,
  listCatalogItems,
  upsertCatalogItem,
  importCatalogItems,
  syncCatalogPrices,
  deleteCatalogItem,
  listProfessionals,
  VALID_PROFESSIONAL_SCOPES,
  DEFAULT_PROFESSIONAL_SCOPES,
  parseProfessionalScopes,
  hasProfessionalScope,
  createOrUpdateProfessional,
  deleteProfessional,
  listEquipment,
  createOrUpdateEquipment,
  deleteEquipment,
  listClients,
  createOrUpdateClient,
  deleteClient,
  listServices,
  createOrUpdateService,
  deleteService,
  listAppointments,
  createOrUpdateAppointment,
  deleteAppointment,
  listDocuments,
  createOrUpdateDocument,
  deleteDocument,
  listChatSessionsWithLastMessage,
  toggleHumanHandoff
};
