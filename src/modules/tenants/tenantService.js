const prisma = require('../../database/prisma');
const { logger } = require('../../config');

// Cache em memória para resolução ultrarrápida do contexto do tenant
const tenantCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos

// Presets de módulos por tipo de negócio
const BUSINESS_TYPE_PRESETS = {
  RETAIL: ['stock', 'sales', 'crm'],
  SERVICES: ['services', 'sales', 'appointments', 'crm'],
  OFFICE: ['appointments', 'documents', 'crm'],
  HYBRID: ['stock', 'services', 'sales', 'appointments', 'documents', 'crm']
};

// Capacidades modulares do WhatsApp & IA controladas pelo Super Admin por estabelecimento
const DEFAULT_WHATSAPP_CAPABILITIES = {
  whatsappEnabled: true,
  audioUnderstanding: true,
  pdfReading: true,
  visionPhotos: true,
  antiBan: true,
  quotedReplies: true,
  reactions: true,
  locationPin: true,
  polls: true,
  postServiceReview: true,
  sentimentAlert: true,
  quickReplies: true,
  catalogMediaSend: true
};

const WHATSAPP_CAPABILITY_PRESETS = {
  guri_services: {
    whatsappEnabled: true,
    audioUnderstanding: true,
    pdfReading: false,
    visionPhotos: true,
    antiBan: true,
    quotedReplies: true,
    reactions: true,
    locationPin: true,
    polls: true,
    postServiceReview: true,
    sentimentAlert: true,
    quickReplies: true,
    catalogMediaSend: true
  },
  retail: {
    whatsappEnabled: true,
    audioUnderstanding: true,
    pdfReading: true,
    visionPhotos: true,
    antiBan: true,
    quotedReplies: true,
    reactions: true,
    locationPin: true,
    polls: true,
    postServiceReview: true,
    sentimentAlert: true,
    quickReplies: true,
    catalogMediaSend: true
  },
  clinic: {
    whatsappEnabled: true,
    audioUnderstanding: true,
    pdfReading: true,
    visionPhotos: true,
    antiBan: true,
    quotedReplies: true,
    reactions: true,
    locationPin: true,
    polls: true,
    postServiceReview: true,
    sentimentAlert: true,
    quickReplies: true,
    catalogMediaSend: true
  },
  full: { ...DEFAULT_WHATSAPP_CAPABILITIES },
  minimal: {
    whatsappEnabled: true,
    audioUnderstanding: false,
    pdfReading: false,
    visionPhotos: false,
    antiBan: true,
    quotedReplies: false,
    reactions: false,
    locationPin: false,
    polls: false,
    postServiceReview: false,
    sentimentAlert: false,
    quickReplies: true,
    catalogMediaSend: false
  }
};

/**
 * Remove chaves numéricas espúrias ("0", "1", ...) causadas por spread acidental de string JSON no frontend legado.
 */
function sanitizeSettingsObject(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return {};
  }
  const clean = {};
  for (const [k, v] of Object.entries(rawObj)) {
    if (/^\d+$/.test(k)) continue;
    clean[k] = v;
  }
  return clean;
}

function getTenantWhatsAppCapabilities(tenant) {
  const raw = tenant?.parsedSettings?.whatsappCapabilities || {};
  const result = {};
  for (const key of Object.keys(DEFAULT_WHATSAPP_CAPABILITIES)) {
    result[key] = raw[key] === undefined ? DEFAULT_WHATSAPP_CAPABILITIES[key] : Boolean(raw[key]);
  }
  return result;
}

function parseTenantSettings(tenant) {
  if (!tenant) return null;
  let settings = {};
  if (typeof tenant.settings === 'string') {
    try {
      settings = sanitizeSettingsObject(JSON.parse(tenant.settings));
    } catch (e) {
      logger.error({ err: e, tenantId: tenant.id }, 'Falha ao parsear settings do tenant');
    }
  } else if (tenant.settings && typeof tenant.settings === 'object') {
    settings = sanitizeSettingsObject(tenant.settings);
  }

  let enabledModules = [];
  if (typeof tenant.enabledModules === 'string') {
    try {
      enabledModules = JSON.parse(tenant.enabledModules);
    } catch (e) {
      enabledModules = BUSINESS_TYPE_PRESETS[tenant.businessType] || ['stock'];
    }
  } else if (Array.isArray(tenant.enabledModules)) {
    enabledModules = tenant.enabledModules;
  }

  return {
    ...tenant,
    parsedSettings: settings,
    parsedModules: enabledModules
  };
}

async function getTenantBySlug(slug) {
  const cached = tenantCache.get(`slug:${slug}`);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { slug },
    include: { whatsappAccounts: true }
  });

  const parsed = parseTenantSettings(tenant);
  if (parsed) {
    tenantCache.set(`slug:${slug}`, { data: parsed, timestamp: Date.now() });
    tenantCache.set(`id:${parsed.id}`, { data: parsed, timestamp: Date.now() });
  }
  return parsed;
}

async function getTenantById(id) {
  const cached = tenantCache.get(`id:${id}`);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id },
    include: { whatsappAccounts: true }
  });

  const parsed = parseTenantSettings(tenant);
  if (parsed) {
    tenantCache.set(`slug:${parsed.slug}`, { data: parsed, timestamp: Date.now() });
    tenantCache.set(`id:${parsed.id}`, { data: parsed, timestamp: Date.now() });
  }
  return parsed;
}

async function getTenantByWhatsAppInstance(instanceName) {
  const cached = tenantCache.get(`instance:${instanceName}`);
  if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
    return cached.data;
  }

  const session = await prisma.tenantWhatsAppSession.findUnique({
    where: { instanceName },
    include: {
      tenant: {
        include: { whatsappAccounts: true }
      }
    }
  });

  if (!session || !session.tenant) return null;

  const parsed = parseTenantSettings(session.tenant);
  if (parsed) {
    tenantCache.set(`instance:${instanceName}`, { data: parsed, timestamp: Date.now() });
    tenantCache.set(`slug:${parsed.slug}`, { data: parsed, timestamp: Date.now() });
    tenantCache.set(`id:${parsed.id}`, { data: parsed, timestamp: Date.now() });
  }
  return parsed;
}

async function upsertTenant({
  slug,
  name,
  segment,
  businessType = 'RETAIL',
  enabledModules,
  active = true,
  settings
}) {
  const settingsObj = typeof settings === 'string'
    ? (() => {
        try { return sanitizeSettingsObject(JSON.parse(settings)); } catch { return {}; }
      })()
    : sanitizeSettingsObject(settings || {});
  const settingsStr = JSON.stringify(settingsObj);
  const modulesArray = Array.isArray(enabledModules)
    ? enabledModules
    : (BUSINESS_TYPE_PRESETS[businessType] || ['stock']);
  const modulesStr = JSON.stringify(modulesArray);

  const tenant = await prisma.tenant.upsert({
    where: { slug },
    update: {
      name,
      segment,
      businessType,
      enabledModules: modulesStr,
      active,
      settings: settingsStr
    },
    create: {
      slug,
      name,
      segment,
      businessType,
      enabledModules: modulesStr,
      active,
      settings: settingsStr
    }
  });

  invalidateTenantCache(slug);
  invalidateTenantCache(tenant.id);

  return parseTenantSettings(tenant);
}

async function updateTenantSettings(slug, partialSettings, metaUpdates = {}) {
  const current = await getTenantBySlug(slug);
  if (!current) throw new Error('Estabelecimento não encontrado');

  const cleanPartial =
    typeof partialSettings === 'string'
      ? (() => {
          try { return sanitizeSettingsObject(JSON.parse(partialSettings)); } catch { return {}; }
        })()
      : sanitizeSettingsObject(partialSettings || {});

  const mergedSettings = sanitizeSettingsObject({
    ...sanitizeSettingsObject(current.parsedSettings),
    ...cleanPartial
  });

  const updateData = {
    settings: JSON.stringify(mergedSettings)
  };

  if (metaUpdates.name) updateData.name = metaUpdates.name;
  if (metaUpdates.segment) updateData.segment = metaUpdates.segment;
  if (metaUpdates.businessType) updateData.businessType = metaUpdates.businessType;
  if (Array.isArray(metaUpdates.enabledModules)) {
    updateData.enabledModules = JSON.stringify(metaUpdates.enabledModules);
  }
  if (typeof metaUpdates.active === 'boolean') {
    updateData.active = metaUpdates.active;
  }

  const updated = await prisma.tenant.update({
    where: { slug },
    data: updateData,
    include: { whatsappAccounts: true }
  });

  invalidateTenantCache(slug);
  invalidateTenantCache(updated.id);

  return parseTenantSettings(updated);
}

async function updateTenantWhatsAppCapabilities(slug, payload = {}) {
  const tenant = await getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }

  let nextCaps;
  if (payload.preset && WHATSAPP_CAPABILITY_PRESETS[payload.preset]) {
    nextCaps = { ...WHATSAPP_CAPABILITY_PRESETS[payload.preset] };
  } else {
    const current = getTenantWhatsAppCapabilities(tenant);
    nextCaps = { ...current };
    for (const key of Object.keys(DEFAULT_WHATSAPP_CAPABILITIES)) {
      if (typeof payload[key] === 'boolean') {
        nextCaps[key] = payload[key];
      }
    }
  }

  const updated = await updateTenantSettings(slug, {
    whatsappCapabilities: nextCaps
  });

  return {
    tenant: updated,
    whatsappCapabilities: getTenantWhatsAppCapabilities(updated)
  };
}

async function updateTenantSalesConfig(slug, payload = {}) {
  const tenant = await getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }
  const salesService = require('../business/salesService');
  const normalized = salesService.normalizeSalesQuoteConfig(payload);
  const updated = await updateTenantSettings(slug, {
    salesQuoteConfig: normalized
  });
  return {
    tenant: updated,
    salesQuoteConfig: normalized
  };
}

async function listTenants() {
  const tenants = await prisma.tenant.findMany({
    include: {
      whatsappAccounts: true,
      _count: {
        select: {
          catalogItems: true,
          serviceItems: true,
          appointments: true,
          documents: true,
          chatSessions: true
        }
      }
    },
    orderBy: { createdAt: 'asc' }
  });
  return tenants.map(parseTenantSettings);
}

function invalidateTenantCache(tenantIdOrSlug) {
  if (!tenantIdOrSlug) return;
  const target = String(tenantIdOrSlug);
  tenantCache.delete(`slug:${target}`);
  tenantCache.delete(`id:${target}`);
  tenantCache.delete(`instance:${target}`);

  // Invalida também entradas por instância associadas a este tenantId/slug
  for (const [key, entry] of tenantCache.entries()) {
    if (
      key.startsWith('instance:') &&
      (entry?.data?.id === target || entry?.data?.slug === target)
    ) {
      tenantCache.delete(key);
    }
  }
}

module.exports = {
  BUSINESS_TYPE_PRESETS,
  DEFAULT_WHATSAPP_CAPABILITIES,
  WHATSAPP_CAPABILITY_PRESETS,
  sanitizeSettingsObject,
  getTenantWhatsAppCapabilities,
  parseTenantSettings,
  getTenantBySlug,
  getTenantById,
  getTenantByWhatsAppInstance,
  upsertTenant,
  updateTenantSettings,
  updateTenantWhatsAppCapabilities,
  updateTenantSalesConfig,
  listTenants,
  invalidateTenantCache
};
