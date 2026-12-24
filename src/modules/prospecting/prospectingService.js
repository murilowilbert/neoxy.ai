/**
 * Serviço Principal de Prospecção Regional Multi-Tenant — NEO
 *
 * Responsabilidades:
 *  - Isolamento estrito por `tenantId` (OWASP Anti-IDOR).
 *  - Configuração por empresa (`tenant.parsedSettings.prospecting`).
 *  - Execução assíncrona de buscas no `gosom/google-maps-scraper` + filtro Haversine
 *    + enriquecimento Anti-SSRF de redes sociais/e-mail/WhatsApp.
 *  - Deduplicação inteligente e respeito permanente ao `ProspectOptOut`.
 *  - Geração de primeira mensagem humanizada por IA (`humanizerFilter`) ou template fixo,
 *    com revisão editável antes de entrar na fila anti-ban.
 *  - Disparo serializado via `outboundQueueService` (2–5 min jitter, limite diário, janela comercial).
 *  - Caixa limpa (`ChatSession.hideFromInbox = true`) até o lead demonstrar interesse,
 *    quando a IA promove automaticamente para `Conversas` + alerta no Sino (`SystemNotification`).
 *  - Conversão em 1 clique para `Client` (sem duplicar).
 */
const { GoogleGenerativeAI } = require('@google/generative-ai');
const prisma = require('../../database/prisma');
const { geminiApiKey, prospecting: prospectingCfg, logger } = require('../../config');
const tenantService = require('../tenants/tenantService');
const realtimeBus = require('../realtime/realtimeBus');
const notificationService = require('../notifications/notificationService');
const evolutionClient = require('../whatsapp/evolutionClient');
const whatsappSyncService = require('../whatsapp/whatsappSyncService');
const outboundQueueService = require('../whatsapp/outboundQueueService');
const emailService = require('../notifications/emailService');
const {
  renderTenantEmailTemplate,
  resolveTenantContactEmail,
  resolveTenantPublicLogoUrl,
  isValidEmail
} = require('../notifications/emailTemplate');
const { humanizeWhatsAppReply } = require('../ai/humanizerFilter');
const { getCalendarDayKey, getBrazilianPhoneVariants } = require('../chat/chatSessionService');
const { validateSafeExternalUrl } = require('../../middleware/security');
const gosomClient = require('./gosomClient');
const websiteEnricher = require('./websiteEnricher');

const VALID_LEAD_STATUSES = new Set([
  'NEW',
  'APPROVED',
  'QUEUED',
  'CONTACTED',
  'INTERESTED',
  'HOT',
  'REJECTED',
  'OPT_OUT',
  'DISCARDED',
  'CONVERTED'
]);

const DEFAULT_FIXED_TEMPLATE =
  'Oi, pessoal da {nome_local}! Tudo bem? Aqui é da {empresa}. Vi vocês em {cidade} e queria saber se posso mandar uma ideia rápida de como ajudamos negócios de {segmento} por aí.';

const DEFAULT_PROSPECTING_CONFIG = {
  offerPitch: '',
  targetAudience: '',
  qualificationCriteria:
    'Demonstrou interesse em saber mais, pediu orçamento, perguntou valores/disponibilidade ou pediu para falar com um atendente.',
  objectionHandling: '',
  messageMode: 'AI_PERSONALIZED', // "AI_PERSONALIZED" | "FIXED_TEMPLATE"
  fixedTemplate: DEFAULT_FIXED_TEMPLATE,
  channels: {
    whatsapp: true,
    email: false
  },
  dailyLimit: 20,
  minDelaySeconds: 120,
  maxDelaySeconds: 300,
  windowStartHour: 8,
  windowEndHour: 19,
  whatsappInstanceOverride: '',
  paused: false
};

function normalizeTextKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function normalizeBrazilianPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

function buildDedupKey(item = {}) {
  if (item.placeId && String(item.placeId).trim()) {
    return `place:${String(item.placeId).trim().slice(0, 120)}`;
  }
  const normName = normalizeTextKey(item.name) || 'local';
  const phoneDigits = String(item.whatsappPhone || item.phone || '').replace(/\D/g, '');
  const tail = phoneDigits.length >= 8 ? phoneDigits.slice(-8) : normalizeTextKey(item.address).slice(0, 24);
  const normCity = normalizeTextKey(item.city).slice(0, 24);
  return `geo:${normName}|${tail}|${normCity}`.slice(0, 180);
}

function clampInt(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function normalizeProspectingConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const minDelaySeconds = clampInt(src.minDelaySeconds, 30, 600, DEFAULT_PROSPECTING_CONFIG.minDelaySeconds);
  const maxDelaySeconds = Math.max(
    minDelaySeconds,
    clampInt(src.maxDelaySeconds, minDelaySeconds, 900, DEFAULT_PROSPECTING_CONFIG.maxDelaySeconds)
  );
  const windowStartHour = clampInt(src.windowStartHour, 6, 21, DEFAULT_PROSPECTING_CONFIG.windowStartHour);
  const windowEndHour = Math.max(
    windowStartHour + 1,
    clampInt(src.windowEndHour, windowStartHour + 1, 23, DEFAULT_PROSPECTING_CONFIG.windowEndHour)
  );

  return {
    offerPitch: String(src.offerPitch ?? '').trim().slice(0, 1500),
    targetAudience: String(src.targetAudience ?? '').trim().slice(0, 800),
    qualificationCriteria:
      String(src.qualificationCriteria ?? '').trim().slice(0, 1000) ||
      DEFAULT_PROSPECTING_CONFIG.qualificationCriteria,
    objectionHandling: String(src.objectionHandling ?? '').trim().slice(0, 1200),
    messageMode: src.messageMode === 'FIXED_TEMPLATE' ? 'FIXED_TEMPLATE' : 'AI_PERSONALIZED',
    fixedTemplate:
      String(src.fixedTemplate ?? '').trim().slice(0, 1000) || DEFAULT_FIXED_TEMPLATE,
    channels: {
      whatsapp: src.channels?.whatsapp !== false,
      email: src.channels?.email === true
    },
    dailyLimit: clampInt(src.dailyLimit, 1, 60, DEFAULT_PROSPECTING_CONFIG.dailyLimit),
    minDelaySeconds,
    maxDelaySeconds,
    windowStartHour,
    windowEndHour,
    whatsappInstanceOverride: String(src.whatsappInstanceOverride || '').trim().slice(0, 80),
    paused: Boolean(src.paused)
  };
}

function getProspectingConfig(tenant) {
  return normalizeProspectingConfig(tenant?.parsedSettings?.prospecting || {});
}

async function updateProspectingConfig(slug, payload = {}) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) throw new Error('Estabelecimento não encontrado.');
  const current = getProspectingConfig(tenant);
  const merged = normalizeProspectingConfig({
    ...current,
    ...payload,
    channels: {
      ...current.channels,
      ...(payload?.channels && typeof payload.channels === 'object' ? payload.channels : {})
    }
  });
  const updated = await tenantService.updateTenantSettings(slug, { prospecting: merged });
  realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { configUpdated: true });
  return { tenant: updated, config: merged };
}

function getStartOfTodayInTimezone(timezone = 'America/Sao_Paulo') {
  const dayKey = getCalendarDayKey(new Date(), timezone);
  // BRT padrão (-03:00); seguro para contagem diária de disparos
  return new Date(`${dayKey}T00:00:00.000-03:00`);
}

function getCurrentHourInTimezone(timezone = 'America/Sao_Paulo') {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'America/Sao_Paulo',
      hour: '2-digit',
      hour12: false
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value || '12');
    return h === 24 ? 0 : h;
  } catch {
    return new Date().getHours();
  }
}

function interpolateTemplate(template, vars = {}) {
  return String(template || DEFAULT_FIXED_TEMPLATE)
    .replace(/\{nome_local\}/gi, vars.nome_local || 'vocês')
    .replace(/\{cidade\}/gi, vars.cidade || 'sua região')
    .replace(/\{bairro\}/gi, vars.bairro || vars.cidade || 'sua região')
    .replace(/\{segmento\}/gi, vars.segmento || 'seu segmento')
    .replace(/\{empresa\}/gi, vars.empresa || 'nossa equipe')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function safeUrlOrNull(raw) {
  if (!raw) return null;
  try {
    return validateSafeExternalUrl(String(raw).trim(), { allowRelative: false });
  } catch {
    return null;
  }
}

class ProspectingService {
  constructor() {
    this.gosom = gosomClient;
    this.enricher = websiteEnricher;
    this.activeSearchWorkers = new Set();
  }

  getProspectingConfig(tenant) {
    return getProspectingConfig(tenant);
  }

  async updateProspectingConfig(slug, payload) {
    return updateProspectingConfig(slug, payload);
  }

  async getHealthAndUsage(tenant) {
    const cfg = getProspectingConfig(tenant);
    const tz = tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    const startOfDay = getStartOfTodayInTimezone(tz);

    const [scraper, dailySent, queuedCount] = await Promise.all([
      this.gosom.checkHealth(),
      prisma.prospectLead.count({
        where: {
          tenantId: tenant.id,
          lastMessageSentAt: { gte: startOfDay }
        }
      }),
      prisma.prospectLead.count({
        where: {
          tenantId: tenant.id,
          status: 'QUEUED'
        }
      })
    ]);

    const queueStats = outboundQueueService.getQueueStats(tenant.id);
    const hourNow = getCurrentHourInTimezone(tz);
    const withinWindow = hourNow >= cfg.windowStartHour && hourNow < cfg.windowEndHour;

    return {
      scraper,
      dailyUsed: dailySent,
      dailyLimit: cfg.dailyLimit,
      dailyRemaining: Math.max(0, cfg.dailyLimit - dailySent - queuedCount),
      queuedCount,
      paused: cfg.paused,
      withinWindow,
      currentHour: hourNow,
      windowStartHour: cfg.windowStartHour,
      windowEndHour: cfg.windowEndHour,
      queueStats
    };
  }

  async listSearches(tenantId) {
    return prisma.prospectSearch.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 40,
      include: {
        _count: {
          select: { leads: true }
        }
      }
    });
  }

  async deleteSearch(tenantId, searchId) {
    const existing = await prisma.prospectSearch.findFirst({
      where: { id: searchId, tenantId },
      select: { id: true }
    });
    if (!existing) {
      throw new Error('Busca não encontrada para este estabelecimento.');
    }
    await prisma.prospectSearch.delete({ where: { id: existing.id } });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { deletedSearchId: searchId });
    return { deleted: true, id: searchId };
  }

  async matchOptOutMap(tenantId) {
    const rows = await prisma.prospectOptOut.findMany({
      where: { tenantId },
      select: { phone: true, email: true, placeId: true }
    });
    const phones = new Set();
    const emails = new Set();
    const placeIds = new Set();
    for (const row of rows) {
      if (row.phone) {
        const clean = String(row.phone).replace(/\D/g, '');
        if (clean) {
          phones.add(clean);
          for (const v of getBrazilianPhoneVariants(clean)) phones.add(v);
        }
      }
      if (row.email) emails.add(String(row.email).trim().toLowerCase());
      if (row.placeId) placeIds.add(String(row.placeId).trim());
    }
    return { phones, emails, placeIds };
  }

  isLeadInOptOutSet(lead, optOutSets) {
    if (!optOutSets) return false;
    if (lead.placeId && optOutSets.placeIds.has(String(lead.placeId).trim())) return true;
    if (lead.email && optOutSets.emails.has(String(lead.email).trim().toLowerCase())) return true;
    for (const raw of [lead.whatsappPhone, lead.phone]) {
      const clean = normalizeBrazilianPhone(raw);
      if (!clean) continue;
      if (optOutSets.phones.has(clean)) return true;
      for (const v of getBrazilianPhoneVariants(clean)) {
        if (optOutSets.phones.has(v)) return true;
      }
    }
    return false;
  }

  /**
   * Importa estabelecimentos normalizados com filtro Haversine, enriquecimento SSRF-safe,
   * deduplicação por tenant e verificação automática da lista `ProspectOptOut`.
   */
  async importNormalizedPlaces(
    tenantId,
    searchId,
    rawPlaces = [],
    {
      enrichWebsites = true,
      centerLat = null,
      centerLng = null,
      radiusKm = null,
      fallbackCity = '',
      fallbackState = ''
    } = {}
  ) {
    const filtered = [];
    for (const place of rawPlaces) {
      if (!place || !place.name) continue;
      let distanceKm = null;
      if (
        Number.isFinite(Number(centerLat)) &&
        Number.isFinite(Number(centerLng)) &&
        Number.isFinite(Number(place.latitude)) &&
        Number.isFinite(Number(place.longitude))
      ) {
        distanceKm = gosomClient.haversineKm(centerLat, centerLng, place.latitude, place.longitude);
        if (
          Number.isFinite(Number(radiusKm)) &&
          Number(radiusKm) > 0 &&
          distanceKm !== null &&
          distanceKm > Number(radiusKm) * 1.15
        ) {
          continue; // Descarta resultados fora do raio (+15% de tolerância de geocodificação)
        }
      }
      filtered.push({
        ...place,
        city: place.city || fallbackCity || null,
        state: place.state || fallbackState || null,
        distanceKm
      });
    }

    let enrichResults = new Array(filtered.length).fill(null);
    if (enrichWebsites && filtered.some((p) => Boolean(p.website))) {
      enrichResults = await this.enricher.enrichBatch(filtered, { concurrency: 3 });
    }

    const optOutSets = await this.matchOptOutMap(tenantId);
    let importedCount = 0;
    let skippedDuplicate = 0;

    for (let i = 0; i < filtered.length; i += 1) {
      const p = filtered[i];
      const enriched = enrichResults[i] || {};
      const phone = normalizeBrazilianPhone(p.phone);
      const whatsappPhone = normalizeBrazilianPhone(enriched.whatsappPhone) || phone;
      const email = p.email || enriched.email || null;
      const candidate = {
        placeId: p.placeId || null,
        name: p.name,
        phone,
        whatsappPhone,
        email,
        address: p.address || null,
        city: p.city || null
      };
      const dedupKey = buildDedupKey(candidate);

      const existing = await prisma.prospectLead.findUnique({
        where: { tenantId_dedupKey: { tenantId, dedupKey } },
        select: { id: true, instagramUrl: true, facebookUrl: true, email: true, whatsappPhone: true, photoUrl: true }
      });

      const isBlocked = this.isLeadInOptOutSet(candidate, optOutSets);

      if (existing) {
        skippedDuplicate += 1;
        // Enriquece lacunas do lead já salvo sem sobrescrever status/notas/histórico
        const patch = {};
        if (!existing.instagramUrl && enriched.instagramUrl) patch.instagramUrl = enriched.instagramUrl;
        if (!existing.facebookUrl && enriched.facebookUrl) patch.facebookUrl = enriched.facebookUrl;
        if (!existing.email && email) patch.email = email;
        if (!existing.whatsappPhone && whatsappPhone) patch.whatsappPhone = whatsappPhone;
        if (!existing.photoUrl && p.photoUrl) patch.photoUrl = p.photoUrl;
        if (Object.keys(patch).length > 0) {
          await prisma.prospectLead.update({ where: { id: existing.id }, data: patch });
        }
        continue;
      }

      const socialLinksJson =
        enriched.socialLinks && Object.keys(enriched.socialLinks).length > 0
          ? JSON.stringify(enriched.socialLinks)
          : null;

      await prisma.prospectLead.create({
        data: {
          tenantId,
          searchId: searchId || null,
          placeId: p.placeId || null,
          dedupKey,
          name: String(p.name).slice(0, 180),
          category: p.category ? String(p.category).slice(0, 120) : null,
          address: p.address ? String(p.address).slice(0, 280) : null,
          neighborhood: p.neighborhood ? String(p.neighborhood).slice(0, 120) : null,
          city: p.city ? String(p.city).slice(0, 120) : null,
          state: p.state ? String(p.state).slice(0, 16) : null,
          latitude: Number.isFinite(Number(p.latitude)) ? Number(p.latitude) : null,
          longitude: Number.isFinite(Number(p.longitude)) ? Number(p.longitude) : null,
          distanceKm: Number.isFinite(Number(p.distanceKm)) ? Number(p.distanceKm) : null,
          googleMapsUrl: safeUrlOrNull(p.googleMapsUrl),
          photoUrl: safeUrlOrNull(p.photoUrl),
          rating: Number.isFinite(Number(p.rating)) ? Number(p.rating) : null,
          reviewCount: Math.max(0, Math.round(Number(p.reviewCount) || 0)),
          openingHoursJson: p.openingHoursJson || null,
          phone,
          whatsappPhone,
          email: email ? String(email).trim().toLowerCase().slice(0, 160) : null,
          website: safeUrlOrNull(p.website),
          instagramUrl: safeUrlOrNull(enriched.instagramUrl),
          facebookUrl: safeUrlOrNull(enriched.facebookUrl),
          socialLinksJson,
          enrichedAt: enriched.ok ? new Date() : null,
          status: isBlocked ? 'OPT_OUT' : 'NEW',
          aiClassificationReason: isBlocked ? 'Contato já constava na lista Não Contatar.' : null
        }
      });
      importedCount += 1;
    }

    return { totalFound: rawPlaces.length, filteredCount: filtered.length, importedCount, skippedDuplicate };
  }

  async startSearch(tenant, payload = {}) {
    const niche = String(payload.niche || '').trim();
    const city = String(payload.city || '').trim();
    const state = String(payload.state || '').trim().toUpperCase().slice(0, 4);
    const neighborhood = String(payload.neighborhood || '').trim();

    if (niche.length < 2) {
      throw new Error('Informe o nicho ou tipo de empresa que deseja prospectar.');
    }
    if (city.length < 2 && (!Number.isFinite(Number(payload.latitude)) || !Number.isFinite(Number(payload.longitude)))) {
      throw new Error('Informe a cidade ou marque um ponto no mapa.');
    }

    const health = await this.gosom.checkHealth();
    if (!health.online) {
      const err = new Error(
        health.configured
          ? `O extrator de mapas (gmaps-scraper) está offline no momento. Detalhe: ${health.error}`
          : 'O extrator de mapas ainda não está configurado neste servidor (variável PROSPECTING_SCRAPER_URL).'
      );
      err.statusCode = 503;
      throw err;
    }

    let latitude = Number.isFinite(Number(payload.latitude)) ? Number(payload.latitude) : null;
    let longitude = Number.isFinite(Number(payload.longitude)) ? Number(payload.longitude) : null;
    if (latitude === null || longitude === null) {
      const geo = await this.gosom.geocodeRegion({ city, state, neighborhood });
      if (geo) {
        latitude = geo.latitude;
        longitude = geo.longitude;
      }
    }

    const radiusKm = Math.max(1, Math.min(30, Number(payload.radiusKm) || 5));
    const maxCap = prospectingCfg?.maxResultsPerSearch || 60;
    const maxResults = Math.max(5, Math.min(maxCap, Math.round(Number(payload.maxResults) || 30)));
    const locationLabel = [neighborhood, city, state].filter(Boolean).join(', ');
    const title = String(payload.title || `${niche} · ${locationLabel || 'Mapa'}`).trim().slice(0, 140);

    const searchRecord = await prisma.prospectSearch.create({
      data: {
        tenantId: tenant.id,
        title,
        niche,
        city: city || 'Região do mapa',
        state: state || null,
        neighborhood: neighborhood || null,
        latitude,
        longitude,
        radiusKm,
        maxResults,
        status: 'RUNNING'
      }
    });

    const keyword = [niche, neighborhood, city, state].filter(Boolean).join(' ').trim();
    try {
      const { jobId } = await this.gosom.createJob({
        name: title,
        keywords: [keyword],
        lat: latitude,
        lng: longitude,
        radiusKm,
        maxResults,
        lang: 'pt-BR',
        extractEmail: true
      });
      await prisma.prospectSearch.update({
        where: { id: searchRecord.id },
        data: { scraperJobId: jobId }
      });
      searchRecord.scraperJobId = jobId;
    } catch (err) {
      await prisma.prospectSearch.update({
        where: { id: searchRecord.id },
        data: {
          status: 'FAILED',
          errorMessage: err?.message || 'Falha ao iniciar job no extrator.'
        }
      });
      throw err;
    }

    realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { searchId: searchRecord.id, status: 'RUNNING' });
    void this.pollSearchWorker(tenant, searchRecord);
    return searchRecord;
  }

  async pollSearchWorker(tenant, searchRecord) {
    if (this.activeSearchWorkers.has(searchRecord.id)) return;
    this.activeSearchWorkers.add(searchRecord.id);

    const timeoutMs = Math.max(30_000, Number(prospectingCfg?.scraperTimeoutMs) || 180_000);
    const deadline = Date.now() + timeoutMs;

    try {
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 3500));
        const statusRes = await this.gosom.getJobStatus(searchRecord.scraperJobId);

        if (statusRes.status === 'FAILED') {
          await prisma.prospectSearch.update({
            where: { id: searchRecord.id },
            data: { status: 'FAILED', errorMessage: statusRes.error || 'O extrator encerrou com erro.' }
          });
          realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
            searchId: searchRecord.id,
            status: 'FAILED'
          });
          return;
        }

        if (statusRes.status === 'COMPLETED') {
          await prisma.prospectSearch.update({
            where: { id: searchRecord.id },
            data: { status: 'ENRICHING' }
          });
          realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
            searchId: searchRecord.id,
            status: 'ENRICHING'
          });

          const rawPlaces = await this.gosom.downloadJobResults(searchRecord.scraperJobId, {
            fallbackCity: searchRecord.city,
            fallbackState: searchRecord.state || ''
          });
          const summary = await this.importNormalizedPlaces(
            tenant.id,
            searchRecord.id,
            rawPlaces.slice(0, searchRecord.maxResults * 2),
            {
              enrichWebsites: true,
              centerLat: searchRecord.latitude,
              centerLng: searchRecord.longitude,
              radiusKm: searchRecord.radiusKm,
              fallbackCity: searchRecord.city,
              fallbackState: searchRecord.state || ''
            }
          );

          await prisma.prospectSearch.update({
            where: { id: searchRecord.id },
            data: {
              status: 'COMPLETED',
              totalFound: summary.totalFound,
              importedCount: summary.importedCount
            }
          });
          realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
            searchId: searchRecord.id,
            status: 'COMPLETED',
            importedCount: summary.importedCount
          });
          return;
        }
      }

      await prisma.prospectSearch.update({
        where: { id: searchRecord.id },
        data: {
          status: 'FAILED',
          errorMessage: 'Tempo limite da busca excedido. Tente diminuir o raio ou a quantidade de resultados.'
        }
      });
      realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
        searchId: searchRecord.id,
        status: 'FAILED'
      });
    } catch (err) {
      logger.error({ err: err?.message, searchId: searchRecord.id }, 'Erro no worker de prospecção');
      await prisma.prospectSearch
        .update({
          where: { id: searchRecord.id },
          data: { status: 'FAILED', errorMessage: err?.message || 'Erro inesperado na busca.' }
        })
        .catch(() => {});
      realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
        searchId: searchRecord.id,
        status: 'FAILED'
      });
    } finally {
      this.activeSearchWorkers.delete(searchRecord.id);
    }
  }

  async listLeads(tenant, { searchId = '', status = 'ALL', query = '', sort = 'recent' } = {}) {
    const tenantId = tenant.id;
    const baseWhere = { tenantId };
    if (searchId && searchId !== 'ALL') {
      baseWhere.searchId = String(searchId);
    }

    const allForCounts = await prisma.prospectLead.findMany({
      where: baseWhere,
      select: { status: true }
    });

    const counts = {
      all: allForCounts.length,
      NEW: 0,
      APPROVED: 0,
      QUEUED: 0,
      CONTACTED: 0,
      INTERESTED: 0,
      REJECTED: 0,
      CONVERTED: 0
    };
    for (const row of allForCounts) {
      if (row.status === 'NEW') counts.NEW += 1;
      else if (row.status === 'APPROVED') counts.APPROVED += 1;
      else if (row.status === 'QUEUED') counts.QUEUED += 1;
      else if (row.status === 'CONTACTED') counts.CONTACTED += 1;
      else if (row.status === 'INTERESTED' || row.status === 'HOT') counts.INTERESTED += 1;
      else if (row.status === 'CONVERTED') {
        counts.INTERESTED += 1;
        counts.CONVERTED += 1;
      } else if (row.status === 'REJECTED' || row.status === 'OPT_OUT' || row.status === 'DISCARDED') {
        counts.REJECTED += 1;
      }
    }

    const where = { ...baseWhere };
    const st = String(status || 'ALL').toUpperCase();
    if (st === 'NEW' || st === 'APPROVED' || st === 'QUEUED' || st === 'CONTACTED') {
      where.status = st;
    } else if (st === 'INTERESTED') {
      where.status = { in: ['INTERESTED', 'HOT', 'CONVERTED'] };
    } else if (st === 'REJECTED') {
      where.status = { in: ['REJECTED', 'OPT_OUT', 'DISCARDED'] };
    }

    let orderBy = [{ createdAt: 'desc' }];
    if (sort === 'rating_desc') orderBy = [{ rating: 'desc' }, { reviewCount: 'desc' }];
    else if (sort === 'reviews_desc') orderBy = [{ reviewCount: 'desc' }, { rating: 'desc' }];
    else if (sort === 'alpha_asc') orderBy = [{ name: 'asc' }];
    else if (sort === 'distance_asc') orderBy = [{ distanceKm: 'asc' }];

    let leads = await prisma.prospectLead.findMany({
      where,
      orderBy,
      take: 300,
      include: {
        search: { select: { id: true, title: true, niche: true, city: true } }
      }
    });

    const q = String(query || '').trim().toLowerCase();
    if (q) {
      leads = leads.filter((l) =>
        [l.name, l.category, l.neighborhood, l.city, l.address, l.phone, l.email]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(q))
      );
    }

    const usage = await this.getHealthAndUsage(tenant);
    return {
      leads,
      counts,
      usage
    };
  }

  async getLeadDetail(tenantId, leadId) {
    const lead = await prisma.prospectLead.findFirst({
      where: { id: leadId, tenantId },
      include: {
        search: { select: { id: true, title: true, niche: true, city: true, radiusKm: true } }
      }
    });
    if (!lead) throw new Error('Lead não encontrado para este estabelecimento.');
    const session = await prisma.chatSession.findFirst({
      where: { tenantId, prospectLeadId: lead.id },
      select: { id: true, customerPhone: true, hideFromInbox: true, state: true, lastInteraction: true }
    });
    return { lead, session };
  }

  async getLeadMessages(tenantId, leadId) {
    const lead = await prisma.prospectLead.findFirst({
      where: { id: leadId, tenantId },
      select: { id: true, whatsappPhone: true, phone: true }
    });
    if (!lead) throw new Error('Lead não encontrado.');

    const session = await prisma.chatSession.findFirst({
      where: { tenantId, prospectLeadId: lead.id },
      select: { customerPhone: true, hideFromInbox: true, state: true }
    });

    const targetPhone = session?.customerPhone || normalizeBrazilianPhone(lead.whatsappPhone || lead.phone);
    if (!targetPhone) return { messages: [], session: null };

    const variants = getBrazilianPhoneVariants(targetPhone);
    const messages = await prisma.chatMessage.findMany({
      where: {
        tenantId,
        customerPhone: variants.length > 1 ? { in: variants } : targetPhone
      },
      orderBy: { createdAt: 'asc' },
      take: 80
    });

    return { messages, session };
  }

  async bulkUpdateStatus(tenantId, leadIds = [], status) {
    const targetStatus = String(status || '').toUpperCase();
    if (!VALID_LEAD_STATUSES.has(targetStatus)) {
      throw new Error('Status de prospecção inválido.');
    }
    const ids = Array.isArray(leadIds) ? leadIds.filter(Boolean).map(String) : [];
    if (ids.length === 0) throw new Error('Selecione ao menos um estabelecimento.');

    // Impede reaprovar diretamente quem está em Opt-Out permanente sem remoção explícita da lista
    if (targetStatus === 'APPROVED') {
      const optOutSets = await this.matchOptOutMap(tenantId);
      const candidates = await prisma.prospectLead.findMany({
        where: { id: { in: ids }, tenantId },
        select: { id: true, phone: true, whatsappPhone: true, email: true, placeId: true, status: true }
      });
      const allowedIds = candidates
        .filter((c) => c.status !== 'OPT_OUT' && !this.isLeadInOptOutSet(c, optOutSets))
        .map((c) => c.id);
      if (allowedIds.length === 0) {
        throw new Error('Os contatos selecionados estão bloqueados na lista Não Contatar.');
      }
      const res = await prisma.prospectLead.updateMany({
        where: { id: { in: allowedIds }, tenantId },
        data: { status: 'APPROVED' }
      });
      realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { updatedCount: res.count });
      return { updatedCount: res.count, skippedOptOut: candidates.length - allowedIds.length };
    }

    if (targetStatus === 'OPT_OUT') {
      const leads = await prisma.prospectLead.findMany({
        where: { id: { in: ids }, tenantId }
      });
      for (const lead of leads) {
        await this.addOptOut(tenantId, {
          phone: lead.whatsappPhone || lead.phone,
          email: lead.email,
          placeId: lead.placeId,
          reason: 'Marcado manualmente como Não Contatar'
        });
      }
    }

    const res = await prisma.prospectLead.updateMany({
      where: { id: { in: ids }, tenantId },
      data: { status: targetStatus }
    });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { updatedCount: res.count });
    return { updatedCount: res.count, skippedOptOut: 0 };
  }

  async updateLead(tenantId, leadId, payload = {}) {
    const existing = await prisma.prospectLead.findFirst({ where: { id: leadId, tenantId } });
    if (!existing) throw new Error('Lead não encontrado.');
    const data = {};
    if (payload.notes !== undefined) data.notes = String(payload.notes || '').slice(0, 2000);
    if (payload.email !== undefined) {
      const cleanEmail = String(payload.email || '').trim().toLowerCase();
      data.email = cleanEmail && isValidEmail(cleanEmail) ? cleanEmail : null;
    }
    if (payload.whatsappPhone !== undefined) {
      data.whatsappPhone = normalizeBrazilianPhone(payload.whatsappPhone);
      data.hasWhatsApp = null;
    }
    if (payload.status && VALID_LEAD_STATUSES.has(String(payload.status).toUpperCase())) {
      data.status = String(payload.status).toUpperCase();
    }
    const updated = await prisma.prospectLead.update({
      where: { id: existing.id },
      data
    });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { leadId: existing.id });
    return updated;
  }

  async deleteLeads(tenantId, leadIds = []) {
    const ids = Array.isArray(leadIds) ? leadIds.filter(Boolean).map(String) : [];
    if (ids.length === 0) throw new Error('Selecione ao menos um estabelecimento.');
    const res = await prisma.prospectLead.deleteMany({
      where: { id: { in: ids }, tenantId }
    });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { deletedCount: res.count });
    return { deletedCount: res.count };
  }

  async reEnrichLead(tenantId, leadId) {
    const lead = await prisma.prospectLead.findFirst({ where: { id: leadId, tenantId } });
    if (!lead) throw new Error('Lead não encontrado.');
    if (!lead.website) throw new Error('Este estabelecimento não possui site cadastrado para enriquecimento.');

    const enriched = await this.enricher.enrichWebsite(lead.website);
    const updated = await prisma.prospectLead.update({
      where: { id: lead.id },
      data: {
        instagramUrl: enriched.instagramUrl || lead.instagramUrl,
        facebookUrl: enriched.facebookUrl || lead.facebookUrl,
        whatsappPhone: normalizeBrazilianPhone(enriched.whatsappPhone) || lead.whatsappPhone,
        email: enriched.email || lead.email,
        socialLinksJson:
          enriched.socialLinks && Object.keys(enriched.socialLinks).length > 0
            ? JSON.stringify(enriched.socialLinks)
            : lead.socialLinksJson,
        enrichedAt: new Date()
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { leadId: lead.id });
    return { lead: updated, enriched };
  }

  async addOptOut(tenantId, { phone = null, email = null, placeId = null, reason = '' } = {}) {
    const cleanPhone = normalizeBrazilianPhone(phone);
    const cleanEmail = email && isValidEmail(String(email).trim()) ? String(email).trim().toLowerCase() : null;
    const cleanPlaceId = placeId ? String(placeId).trim() : null;
    if (!cleanPhone && !cleanEmail && !cleanPlaceId) return null;

    const existing = await prisma.prospectOptOut.findFirst({
      where: {
        tenantId,
        OR: [
          ...(cleanPhone ? [{ phone: cleanPhone }] : []),
          ...(cleanEmail ? [{ email: cleanEmail }] : []),
          ...(cleanPlaceId ? [{ placeId: cleanPlaceId }] : [])
        ]
      }
    });
    if (existing) return existing;

    return prisma.prospectOptOut.create({
      data: {
        tenantId,
        phone: cleanPhone,
        email: cleanEmail,
        placeId: cleanPlaceId,
        reason: String(reason || 'Solicitou não receber novas mensagens').slice(0, 300)
      }
    });
  }

  async listOptOuts(tenantId) {
    return prisma.prospectOptOut.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 200
    });
  }

  async removeOptOut(tenantId, optOutId) {
    const existing = await prisma.prospectOptOut.findFirst({
      where: { id: optOutId, tenantId },
      select: { id: true }
    });
    if (!existing) throw new Error('Registro não encontrado.');
    await prisma.prospectOptOut.delete({ where: { id: existing.id } });
    return { deleted: true, id: optOutId };
  }

  async resolveWhatsAppInstance(tenant, cfg = getProspectingConfig(tenant)) {
    const override = String(cfg.whatsappInstanceOverride || '').trim();
    if (override) {
      const account = await prisma.tenantWhatsAppSession.findFirst({
        where: { tenantId: tenant.id, instanceName: override }
      });
      if (account && account.status === 'CONNECTED') return account.instanceName;
    }
    const connected = await prisma.tenantWhatsAppSession.findFirst({
      where: { tenantId: tenant.id, status: 'CONNECTED' },
      orderBy: { updatedAt: 'desc' }
    });
    if (connected?.instanceName) return connected.instanceName;
    return null;
  }

  async verifyWhatsAppNumbersForLeads(tenant, instanceName, leads) {
    const results = new Map();
    if (!instanceName) return results;
    const toCheck = leads
      .map((l) => ({ id: l.id, phone: normalizeBrazilianPhone(l.whatsappPhone || l.phone) }))
      .filter((x) => Boolean(x.phone));
    if (toCheck.length === 0) return results;

    try {
      const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);
      const httpClient = evolutionClient.getHttpClient(overrideCfg);
      const res = await httpClient.post(
        `/chat/whatsappNumbers/${instanceName}`,
        { numbers: toCheck.map((x) => x.phone) },
        { timeout: 10000 }
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      for (let i = 0; i < toCheck.length; i += 1) {
        const entry = toCheck[i];
        const hit = list.find((item) => {
          const itemDigits = String(item?.number || item?.jid || '').replace(/\D/g, '');
          return itemDigits && entry.phone.slice(-8) === itemDigits.split('@')[0].slice(-8);
        });
        if (hit) {
          const jidDigits = String(hit.jid || '').split('@')[0].replace(/\D/g, '');
          results.set(entry.id, {
            exists: Boolean(hit.exists),
            canonicalPhone: jidDigits || entry.phone
          });
        }
      }
    } catch (err) {
      logger.warn({ err: err?.message, tenantId: tenant.id }, 'Não foi possível validar WhatsApp em lote (prosseguindo com fallback)');
    }
    return results;
  }

  async generateSingleFirstMessage(tenant, lead, cfg) {
    const fallback = interpolateTemplate(cfg.fixedTemplate, {
      nome_local: lead.name,
      cidade: lead.city || 'sua região',
      bairro: lead.neighborhood || lead.city || 'sua região',
      segmento: lead.category || 'seu ramo',
      empresa: tenant.name
    });

    if (cfg.messageMode !== 'AI_PERSONALIZED' || !geminiApiKey) {
      return humanizeWhatsAppReply(fallback) || fallback;
    }

    try {
      const genAI = new GoogleGenerativeAI(geminiApiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
      const prompt = [
        'Escreva UMA primeira mensagem curta de prospecção no WhatsApp em português do Brasil, super natural e humana.',
        `Empresa remetente: ${tenant.name} (segmento: ${tenant.segment || 'serviços'}).`,
        cfg.offerPitch ? `O que oferecemos: ${cfg.offerPitch}` : '',
        cfg.targetAudience ? `Público ideal: ${cfg.targetAudience}` : '',
        `Empresa contatada: ${lead.name}`,
        lead.category ? `Categoria: ${lead.category}` : '',
        lead.city ? `Cidade: ${lead.city}${lead.neighborhood ? ` (${lead.neighborhood})` : ''}` : '',
        lead.rating ? `Nota Google: ${lead.rating} (${lead.reviewCount || 0} avaliações)` : '',
        'Regras obrigatórias:',
        '- Máximo 2 ou 3 frases curtas (até 280 caracteres).',
        '- Tom leve, respeitoso e direto, como uma pessoa real mandando mensagem.',
        '- PROIBIDO clichês corporativos, travessões longos (—), listas, emojis em excesso (máx 1), links ou preços inventados.',
        '- Termine com uma pergunta simples de baixa fricção (sim/não).',
        '- Retorne APENAS o texto final da mensagem, sem aspas.'
      ]
        .filter(Boolean)
        .join('\n');

      const result = await model.generateContent(prompt);
      const text = result?.response?.text?.() || '';
      const humanized = humanizeWhatsAppReply(text);
      return humanized && humanized.length >= 16 ? humanized.slice(0, 600) : fallback;
    } catch (err) {
      logger.warn({ err: err?.message, leadId: lead.id }, 'Fallback para template fixo ao gerar rascunho de prospecção');
      return humanizeWhatsAppReply(fallback) || fallback;
    }
  }

  async generateFirstMessageDrafts(tenant, leadIds = [], { regenerate = false } = {}) {
    const ids = Array.isArray(leadIds) ? leadIds.filter(Boolean).map(String) : [];
    const where =
      ids.length > 0
        ? { tenantId: tenant.id, id: { in: ids } }
        : { tenantId: tenant.id, status: 'APPROVED' };

    const leads = await prisma.prospectLead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    if (leads.length === 0) {
      throw new Error('Nenhum lead aprovado selecionado para revisão.');
    }

    const cfg = getProspectingConfig(tenant);
    const optOutSets = await this.matchOptOutMap(tenant.id);
    const instanceName = await this.resolveWhatsAppInstance(tenant, cfg);
    const waCheckMap = cfg.channels.whatsapp
      ? await this.verifyWhatsAppNumbersForLeads(tenant, instanceName, leads)
      : new Map();

    const previewItems = [];
    for (const lead of leads) {
      const isOptedOut = lead.status === 'OPT_OUT' || this.isLeadInOptOutSet(lead, optOutSets);
      let hasWhatsApp = lead.hasWhatsApp;
      let canonicalWaPhone = lead.whatsappPhone || lead.phone;

      const waHit = waCheckMap.get(lead.id);
      if (waHit) {
        hasWhatsApp = waHit.exists;
        canonicalWaPhone = waHit.canonicalPhone || canonicalWaPhone;
        await prisma.prospectLead.update({
          where: { id: lead.id },
          data: { hasWhatsApp, whatsappPhone: canonicalWaPhone }
        });
      }

      const canWa = Boolean(cfg.channels.whatsapp && canonicalWaPhone && hasWhatsApp !== false);
      const canEmail = Boolean(cfg.channels.email && lead.email && isValidEmail(lead.email));

      let resolvedChannel = 'NONE';
      if (canWa && canEmail) resolvedChannel = 'BOTH';
      else if (canWa) resolvedChannel = 'WHATSAPP';
      else if (canEmail) resolvedChannel = 'EMAIL';

      let warning = null;
      if (isOptedOut) warning = 'Bloqueado na lista Não Contatar.';
      else if (resolvedChannel === 'NONE') warning = 'Sem WhatsApp válido ou e-mail ativo para os canais configurados.';
      else if (hasWhatsApp === false && canEmail) warning = 'Sem WhatsApp — será enviado apenas por e-mail.';

      const draft =
        !regenerate && lead.firstMessageDraft
          ? lead.firstMessageDraft
          : await this.generateSingleFirstMessage(tenant, lead, cfg);

      if (draft !== lead.firstMessageDraft) {
        await prisma.prospectLead.update({
          where: { id: lead.id },
          data: { firstMessageDraft: draft }
        });
      }

      previewItems.push({
        lead: {
          ...lead,
          hasWhatsApp,
          whatsappPhone: canonicalWaPhone,
          firstMessageDraft: draft
        },
        draft,
        hasWhatsApp,
        isOptedOut,
        resolvedChannel,
        warning
      });
    }

    const usage = await this.getHealthAndUsage(tenant);
    return {
      items: previewItems,
      usage,
      config: {
        minDelaySeconds: cfg.minDelaySeconds,
        maxDelaySeconds: cfg.maxDelaySeconds,
        dailyLimit: cfg.dailyLimit,
        windowStartHour: cfg.windowStartHour,
        windowEndHour: cfg.windowEndHour,
        channels: cfg.channels
      }
    };
  }

  async sendProspectEmail(tenant, lead, messageText) {
    if (!lead.email || !isValidEmail(lead.email)) return { sent: false, reason: 'Sem e-mail válido.' };
    if (!emailService.isEmailConfigured()) return { sent: false, reason: 'SMTP não configurado.' };
    const companyEmail = await resolveTenantContactEmail(tenant);
    const logoUrl = resolveTenantPublicLogoUrl(tenant);
    const { html, text } = renderTenantEmailTemplate({
      tenant,
      companyLogoUrl: logoUrl,
      companyEmail,
      badgeText: 'Apresentação',
      title: `Uma ideia rápida para ${lead.name}`,
      customerName: `equipe ${lead.name}`,
      introText: messageText,
      rows: [
        { label: 'Empresa', value: tenant.name },
        ...(lead.city ? [{ label: 'Região', value: [lead.neighborhood, lead.city, lead.state].filter(Boolean).join(', ') }] : [])
      ]
    });
    const res = await emailService.sendEmail({
      to: lead.email,
      subject: `${tenant.name} · Contato rápido para ${lead.name}`,
      html,
      text,
      replyTo: companyEmail || undefined
    });
    return { sent: Boolean(res?.ok || res?.sent), res };
  }

  async launchOutreach(tenant, items = [], { ignoreQuietHours = false } = {}) {
    const cfg = getProspectingConfig(tenant);
    const usage = await this.getHealthAndUsage(tenant);

    if (cfg.paused) {
      throw new Error('A fila de prospecção está pausada. Retome antes de iniciar novos disparos.');
    }

    if (!ignoreQuietHours && !usage.withinWindow) {
      const err = new Error(
        `Fora do horário comercial configurado (${cfg.windowStartHour}h–${cfg.windowEndHour}h). Marque a opção para liberar fora do horário ou ajuste nas configurações.`
      );
      err.statusCode = 409;
      throw err;
    }

    const cleanItems = (Array.isArray(items) ? items : [])
      .filter((it) => it && it.leadId && String(it.message || '').trim().length >= 5)
      .slice(0, 60);

    if (cleanItems.length === 0) {
      throw new Error('Nenhum lead válido selecionado para disparo.');
    }

    if (usage.dailyRemaining <= 0) {
      const err = new Error(`Limite diário de ${cfg.dailyLimit} prospecções atingido hoje. Tente novamente amanhã.`);
      err.statusCode = 429;
      throw err;
    }

    const allowedBatch = cleanItems.slice(0, usage.dailyRemaining);
    const optOutSets = await this.matchOptOutMap(tenant.id);
    const instanceName = await this.resolveWhatsAppInstance(tenant, cfg);

    const queued = [];
    const skipped = [];

    for (const item of allowedBatch) {
      const lead = await prisma.prospectLead.findFirst({
        where: { id: String(item.leadId), tenantId: tenant.id }
      });
      if (!lead) {
        skipped.push({ leadId: item.leadId, reason: 'Lead não encontrado.' });
        continue;
      }
      if (lead.status === 'OPT_OUT' || this.isLeadInOptOutSet(lead, optOutSets)) {
        skipped.push({ leadId: lead.id, reason: 'Na lista Não Contatar.' });
        continue;
      }
      if (lead.status === 'QUEUED') {
        skipped.push({ leadId: lead.id, reason: 'Já está na fila.' });
        continue;
      }

      const message = humanizeWhatsAppReply(String(item.message).trim()) || String(item.message).trim();
      const channel = ['WHATSAPP', 'EMAIL', 'BOTH'].includes(String(item.channel || '').toUpperCase())
        ? String(item.channel).toUpperCase()
        : 'WHATSAPP';

      await prisma.prospectLead.update({
        where: { id: lead.id },
        data: {
          status: 'QUEUED',
          firstMessageDraft: message,
          outreachChannel: channel
        }
      });

      const enqueueRes = await outboundQueueService.enqueue(tenant, {
        jobKey: `prospect:${lead.id}`,
        category: 'prospecting',
        isAutomatic: !ignoreQuietHours,
        overrideConfig: {
          minDelayMs: cfg.minDelaySeconds * 1000,
          maxDelayMs: cfg.maxDelaySeconds * 1000,
          quietStartHour: ignoreQuietHours ? 0 : cfg.windowStartHour,
          quietEndHour: ignoreQuietHours ? 24 : cfg.windowEndHour,
          maxPerHour: Math.min(20, cfg.dailyLimit)
        },
        run: async () => {
          const freshTenant = await tenantService.getTenantById(tenant.id);
          const freshCfg = getProspectingConfig(freshTenant || tenant);
          if (freshCfg.paused) {
            await prisma.prospectLead.update({
              where: { id: lead.id },
              data: { status: 'APPROVED' }
            });
            return { skipped: 'paused' };
          }
          const latestOptOuts = await this.matchOptOutMap(tenant.id);
          const freshLead = await prisma.prospectLead.findUnique({ where: { id: lead.id } });
          if (!freshLead || freshLead.status === 'OPT_OUT' || this.isLeadInOptOutSet(freshLead, latestOptOuts)) {
            return { skipped: 'opt_out' };
          }

          let waSent = false;
          let emailSent = false;
          const targetPhone = normalizeBrazilianPhone(freshLead.whatsappPhone || freshLead.phone);

          if ((channel === 'WHATSAPP' || channel === 'BOTH') && targetPhone && instanceName) {
            const overrideCfg = whatsappSyncService.getOverrideCfg(freshTenant || tenant);
            const sendRes = await evolutionClient.sendTextMessage(instanceName, targetPhone, message, null, overrideCfg, {
              delay: 1800
            });
            if (sendRes) {
              waSent = true;
              // Cria/vincula sessão mantida OCULTA da aba Conversas (Caixa Limpa)
              const existingSession = await prisma.chatSession.findFirst({
                where: {
                  tenantId: tenant.id,
                  customerPhone: { in: getBrazilianPhoneVariants(targetPhone) }
                }
              });
              if (existingSession) {
                await prisma.chatSession.update({
                  where: { id: existingSession.id },
                  data: {
                    prospectLeadId: freshLead.id,
                    customerName: existingSession.customerName || freshLead.name,
                    hideFromInbox:
                      freshLead.promotedToInboxAt || ['INTERESTED', 'HOT', 'CONVERTED'].includes(freshLead.status)
                        ? false
                        : true,
                    lastInteraction: new Date()
                  }
                });
              } else {
                await prisma.chatSession.create({
                  data: {
                    tenantId: tenant.id,
                    customerPhone: targetPhone,
                    customerName: freshLead.name,
                    state: 'IDLE',
                    prospectLeadId: freshLead.id,
                    hideFromInbox: true,
                    lastInteraction: new Date()
                  }
                });
              }

              await prisma.chatMessage.create({
                data: {
                  tenantId: tenant.id,
                  customerPhone: existingSession?.customerPhone || targetPhone,
                  role: 'model',
                  content: message,
                  metadata: JSON.stringify({
                    prospecting: true,
                    leadId: freshLead.id,
                    waMessageKey: sendRes?.key || undefined
                  })
                }
              });
            }
          }

          if ((channel === 'EMAIL' || channel === 'BOTH') && freshLead.email) {
            const mailRes = await this.sendProspectEmail(freshTenant || tenant, freshLead, message);
            emailSent = Boolean(mailRes?.sent);
          }

          await prisma.prospectLead.update({
            where: { id: freshLead.id },
            data: {
              status: waSent || emailSent ? 'CONTACTED' : 'APPROVED',
              lastMessageSentAt: waSent || emailSent ? new Date() : freshLead.lastMessageSentAt
            }
          });
          realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', {
            leadId: freshLead.id,
            status: waSent || emailSent ? 'CONTACTED' : 'APPROVED'
          });
          return { waSent, emailSent };
        }
      });

      queued.push({ leadId: lead.id, jobKey: enqueueRes.jobKey, estimatedWaitSeconds: enqueueRes.estimatedWaitSeconds });
    }

    realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { queuedCount: queued.length });
    return {
      queuedCount: queued.length,
      skipped,
      cappedByDailyLimit: cleanItems.length > allowedBatch.length,
      dailyRemainingAfter: Math.max(0, usage.dailyRemaining - queued.length),
      estimatedTotalMinutes: Math.max(
        1,
        Math.round((queued.length * (cfg.minDelaySeconds + cfg.maxDelaySeconds)) / 120)
      )
    };
  }

  /**
   * Classificação acionada pela tool `classificar_lead_prospeccao` na IA (ou manualmente).
   *  - REJECTED / OPT_OUT: mantém conversa oculta da aba Conversas + adiciona à lista Não Contatar.
   *  - INTERESTED / HOT: promove conversa para `Conversas` + cria alerta no Sino (`SystemNotification`).
   */
  async classifyLeadFromAi(tenant, leadId, { stage, summary = '', reason = '' } = {}) {
    const lead = await prisma.prospectLead.findFirst({
      where: { id: leadId, tenantId: tenant.id }
    });
    if (!lead) {
      return { ok: false, error: 'Lead de prospecção não encontrado.' };
    }

    const normStage = String(stage || '').toUpperCase();
    const validStages = new Set(['OPT_OUT', 'REJECTED', 'INTERESTED', 'HOT']);
    if (!validStages.has(normStage)) {
      return { ok: false, error: 'Estágio de classificação inválido.' };
    }

    const safeSummary = String(summary || '').trim().slice(0, 400);
    const safeReason = String(reason || '').trim().slice(0, 400);
    const alreadyPromoted = Boolean(lead.promotedToInboxAt);

    if (normStage === 'REJECTED' || normStage === 'OPT_OUT') {
      await prisma.prospectLead.update({
        where: { id: lead.id },
        data: {
          status: normStage,
          aiSummary: safeSummary || lead.aiSummary,
          aiClassificationReason: safeReason || 'Lead recusou abordagem inicial.',
          lastReplyAt: new Date()
        }
      });

      await this.addOptOut(tenant.id, {
        phone: lead.whatsappPhone || lead.phone,
        email: lead.email,
        placeId: lead.placeId,
        reason: safeReason || (normStage === 'OPT_OUT' ? 'Pediu para não receber contato' : 'Recusou proposta inicial')
      });

      realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { leadId: lead.id, status: normStage });
      return { ok: true, status: normStage, promotedToInbox: false };
    }

    // INTERESTED ou HOT -> promove imediatamente para a aba Conversas (Caixa Limpa)
    await prisma.prospectLead.update({
      where: { id: lead.id },
      data: {
        status: lead.status === 'CONVERTED' ? 'CONVERTED' : normStage,
        aiSummary: safeSummary || lead.aiSummary,
        aiClassificationReason: safeReason || 'Lead demonstrou interesse comercial.',
        promotedToInboxAt: lead.promotedToInboxAt || new Date(),
        lastReplyAt: new Date()
      }
    });

    await prisma.chatSession.updateMany({
      where: { tenantId: tenant.id, prospectLeadId: lead.id },
      data: { hideFromInbox: false }
    });

    if (!alreadyPromoted) {
      await notificationService.createTenantNotification({
        tenantId: tenant.id,
        title: normStage === 'HOT' ? `Lead Quente: ${lead.name}` : `Lead interessado: ${lead.name}`,
        message: safeSummary || `${lead.name} demonstrou interesse na abordagem de prospecção e já está em Conversas.`,
        category: 'ALERT',
        linkTab: 'inbox',
        createdByName: 'Prospecção NEO'
      });
    }

    realtimeBus.emitTenantEvent(tenant.id, 'prospecting_updated', { leadId: lead.id, status: normStage });
    realtimeBus.emitTenantEvent(tenant.id, 'inbox_updated', { promotedLeadId: lead.id });
    return { ok: true, status: normStage, promotedToInbox: true };
  }

  async promoteLeadToInbox(tenantId, leadId) {
    const lead = await prisma.prospectLead.findFirst({ where: { id: leadId, tenantId } });
    if (!lead) throw new Error('Lead não encontrado.');

    await prisma.prospectLead.update({
      where: { id: lead.id },
      data: {
        promotedToInboxAt: lead.promotedToInboxAt || new Date(),
        status: ['NEW', 'APPROVED', 'QUEUED', 'CONTACTED'].includes(lead.status) ? 'INTERESTED' : lead.status
      }
    });

    const targetPhone = normalizeBrazilianPhone(lead.whatsappPhone || lead.phone);
    let session = await prisma.chatSession.findFirst({
      where: { tenantId, prospectLeadId: lead.id }
    });
    if (!session && targetPhone) {
      session = await prisma.chatSession.findFirst({
        where: { tenantId, customerPhone: { in: getBrazilianPhoneVariants(targetPhone) } }
      });
    }
    if (session) {
      session = await prisma.chatSession.update({
        where: { id: session.id },
        data: { hideFromInbox: false, prospectLeadId: lead.id }
      });
    } else if (targetPhone) {
      session = await prisma.chatSession.create({
        data: {
          tenantId,
          customerPhone: targetPhone,
          customerName: lead.name,
          state: 'IDLE',
          prospectLeadId: lead.id,
          hideFromInbox: false,
          lastInteraction: new Date()
        }
      });
    }

    realtimeBus.emitTenantEvent(tenantId, 'inbox_updated', { promotedLeadId: lead.id });
    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { leadId: lead.id });
    return { lead, customerPhone: session?.customerPhone || targetPhone };
  }

  async convertLeadToClient(tenantId, leadId) {
    const lead = await prisma.prospectLead.findFirst({ where: { id: leadId, tenantId } });
    if (!lead) throw new Error('Lead não encontrado.');

    if (lead.convertedClientId) {
      const existing = await prisma.client.findFirst({
        where: { id: lead.convertedClientId, tenantId }
      });
      if (existing) return { client: existing, lead, alreadyExisted: true };
    }

    const phone = normalizeBrazilianPhone(lead.whatsappPhone || lead.phone);
    const orClauses = [];
    if (phone) {
      for (const v of getBrazilianPhoneVariants(phone)) {
        orClauses.push({ phone: v });
        orClauses.push({ linkedContactPhone: v });
      }
    }
    if (lead.email) {
      orClauses.push({ email: lead.email });
    }

    let client =
      orClauses.length > 0
        ? await prisma.client.findFirst({ where: { tenantId, OR: orClauses } })
        : null;

    let alreadyExisted = false;
    if (client) {
      alreadyExisted = true;
    } else {
      client = await prisma.client.create({
        data: {
          tenantId,
          tradeName: lead.name,
          phone: phone || null,
          email: lead.email || null,
          address: [lead.address, lead.city, lead.state].filter(Boolean).join(', ') || null,
          avatarUrl: lead.photoUrl || null,
          linkedContactPhone: phone || null,
          whatsappLinked: Boolean(lead.hasWhatsApp && phone),
          notes: [
            'Originado via Prospecção Regional NEO.',
            lead.category ? `Categoria: ${lead.category}.` : '',
            lead.instagramUrl ? `Instagram: ${lead.instagramUrl}` : '',
            lead.aiSummary ? `Resumo IA: ${lead.aiSummary}` : ''
          ]
            .filter(Boolean)
            .join('\n')
        }
      });
    }

    const updatedLead = await prisma.prospectLead.update({
      where: { id: lead.id },
      data: {
        convertedClientId: client.id,
        status: 'CONVERTED',
        promotedToInboxAt: lead.promotedToInboxAt || new Date()
      }
    });

    await prisma.chatSession.updateMany({
      where: { tenantId, prospectLeadId: lead.id },
      data: { hideFromInbox: false }
    });

    realtimeBus.emitTenantEvent(tenantId, 'prospecting_updated', { leadId: lead.id, converted: true });
    return { client, lead: updatedLead, alreadyExisted };
  }
}

module.exports = new ProspectingService();
module.exports.ProspectingService = ProspectingService;
module.exports.DEFAULT_PROSPECTING_CONFIG = DEFAULT_PROSPECTING_CONFIG;
module.exports.normalizeProspectingConfig = normalizeProspectingConfig;
module.exports.normalizeBrazilianPhone = normalizeBrazilianPhone;
module.exports.buildDedupKey = buildDedupKey;
module.exports.interpolateTemplate = interpolateTemplate;
