const crypto = require('crypto');
const prisma = require('../../database/prisma');
const { validateSafeExternalUrl } = require('../../middleware/security');

const VALID_EVENT_TYPES = new Set([
  'VIEW',
  'CLICK',
  'COUPON_COPY',
  'DURATION',
  'SLIDE_SWIPE',
  'REMINDER_CLICK'
]);
const DOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const SAFE_COLOR_REGEX = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i;
const SAFE_GRADIENT_REGEX = /^linear-gradient\(\s*\d{1,3}deg(?:\s*,\s*(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))(?:\s+\d{1,3}%)?){2,4}\s*\)$/i;

function clampNumber(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeSafeColor(raw) {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return SAFE_COLOR_REGEX.test(trimmed) ? trimmed : undefined;
}

function sanitizeSafeGradient(raw) {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (SAFE_COLOR_REGEX.test(trimmed) || SAFE_GRADIENT_REGEX.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

function sanitizeFrameFields(obj) {
  const out = {};
  if (obj && obj.imagePosX !== undefined) {
    out.imagePosX = Math.round(clampNumber(obj.imagePosX, 0, 100, 50));
  }
  if (obj && obj.imagePosY !== undefined) {
    out.imagePosY = Math.round(clampNumber(obj.imagePosY, 0, 100, 50));
  }
  if (obj && obj.imageZoom !== undefined) {
    out.imageZoom = Number(clampNumber(obj.imageZoom, 1, 2.5, 1).toFixed(2));
  }
  return out;
}

function sanitizeStyleOverride(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const cleaned = {};
  const bgColor = sanitizeSafeColor(raw.bgColor);
  const accentColor = sanitizeSafeColor(raw.accentColor);
  const textColor = sanitizeSafeColor(raw.textColor);
  const gradient = sanitizeSafeGradient(raw.gradient);
  if (bgColor) cleaned.bgColor = bgColor;
  if (accentColor) cleaned.accentColor = accentColor;
  if (textColor) cleaned.textColor = textColor;
  if (gradient) cleaned.gradient = gradient;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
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

function normalizeCustomDomain(raw) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw)
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split(':')[0]
    .trim();

  if (!cleaned) return null;
  if (
    cleaned === 'localhost' ||
    cleaned.endsWith('.local') ||
    cleaned.endsWith('.internal') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(cleaned) ||
    !DOMAIN_REGEX.test(cleaned)
  ) {
    throw new Error('Informe um domínio válido (ex: suaempresa.com.br).');
  }
  return cleaned;
}

function sanitizeSafeHref(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  if (!str) return null;
  if (/^(tel:|mailto:)/i.test(str)) {
    if (/[<>"'`]/.test(str)) return null;
    return str;
  }
  return validateSafeExternalUrl(str, { allowRelative: true });
}

function sanitizeBlocks(blocks) {
  if (!Array.isArray(blocks)) return [];
  return blocks.map((b) => {
    if (!b || typeof b !== 'object') return b;
    const copy = { ...b, ...sanitizeFrameFields(b) };
    if (copy.hidden !== undefined) copy.hidden = Boolean(copy.hidden);
    if (copy.styleOverride !== undefined) {
      const ov = sanitizeStyleOverride(copy.styleOverride);
      if (ov) copy.styleOverride = ov;
      else delete copy.styleOverride;
    }
    if (copy.url !== undefined) copy.url = sanitizeSafeHref(copy.url) || '';
    if (copy.ctaUrl !== undefined) copy.ctaUrl = sanitizeSafeHref(copy.ctaUrl) || '';
    if (copy.reminderWhatsappUrl !== undefined) {
      copy.reminderWhatsappUrl = sanitizeSafeHref(copy.reminderWhatsappUrl) || '';
    }
    if (copy.imageUrl !== undefined) {
      copy.imageUrl = validateSafeExternalUrl(copy.imageUrl, { allowRelative: true }) || '';
    }
    if (copy.videoUrl !== undefined) {
      copy.videoUrl = validateSafeExternalUrl(copy.videoUrl, { allowRelative: true }) || '';
    }
    if (copy.mediaType !== undefined) {
      copy.mediaType = copy.mediaType === 'video' ? 'video' : 'image';
    }
    if (Array.isArray(copy.slides)) {
      copy.slides = copy.slides.map((s) => ({
        ...s,
        ...sanitizeFrameFields(s),
        imageUrl: s?.imageUrl
          ? validateSafeExternalUrl(s.imageUrl, { allowRelative: true }) || ''
          : '',
        videoUrl: s?.videoUrl
          ? validateSafeExternalUrl(s.videoUrl, { allowRelative: true }) || ''
          : '',
        mediaType: s?.mediaType === 'video' ? 'video' : s?.mediaType === 'image' ? 'image' : undefined,
        imageFit: s?.imageFit === 'contain' ? 'contain' : 'cover',
        ctaUrl: s?.ctaUrl ? sanitizeSafeHref(s.ctaUrl) || '' : ''
      }));
    }
    if (Array.isArray(copy.items)) {
      copy.items = copy.items.map((it) => ({
        ...it,
        ...sanitizeFrameFields(it),
        imageUrl: it?.imageUrl
          ? validateSafeExternalUrl(it.imageUrl, { allowRelative: true }) || ''
          : '',
        videoUrl: it?.videoUrl
          ? validateSafeExternalUrl(it.videoUrl, { allowRelative: true }) || ''
          : '',
        mediaType: it?.mediaType === 'video' ? 'video' : it?.mediaType === 'image' ? 'image' : undefined,
        url: it?.url ? sanitizeSafeHref(it.url) || '' : ''
      }));
    }
    if (Array.isArray(copy.images)) {
      copy.images = copy.images.map((img) => ({
        ...img,
        ...sanitizeFrameFields(img),
        imageUrl: img?.imageUrl
          ? validateSafeExternalUrl(img.imageUrl, { allowRelative: true }) || ''
          : '',
        videoUrl: img?.videoUrl
          ? validateSafeExternalUrl(img.videoUrl, { allowRelative: true }) || ''
          : '',
        mediaType: img?.mediaType === 'video' ? 'video' : img?.mediaType === 'image' ? 'image' : undefined,
        caption: img?.caption ? String(img.caption).slice(0, 140) : ''
      }));
    }
    if (copy.intervalMs !== undefined) {
      copy.intervalMs = Math.round(clampNumber(copy.intervalMs, 1500, 15000, 4800));
    }
    if (copy.aspectRatio !== undefined) {
      const allowedRatios = new Set(['16/9', '16/10', '4/3']);
      copy.aspectRatio = allowedRatios.has(String(copy.aspectRatio)) ? String(copy.aspectRatio) : '16/10';
    }
    if (copy.order !== undefined) {
      copy.order = copy.order === 'random' ? 'random' : 'sequential';
    }
    return copy;
  });
}

function formatLinkHubPage(page) {
  if (!page) return null;
  return {
    id: page.id,
    tenantId: page.tenantId,
    slug: page.slug,
    customDomain: page.customDomain || null,
    customDomainStatus: page.customDomainStatus || 'NONE',
    title: page.title,
    subtitle: page.subtitle || '',
    logoText: page.logoText || page.title,
    avatarUrl: page.avatarUrl || null,
    theme: parseJsonSafe(page.themeJson, {}),
    blocks: parseJsonSafe(page.blocksJson, []),
    hideNeoBranding: Boolean(page.hideNeoBranding),
    active: Boolean(page.active),
    createdAt: page.createdAt,
    updatedAt: page.updatedAt
  };
}

function classifyDevice(userAgent = '') {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod|ios/.test(ua)) return 'MOBILE_IOS';
  if (/android|mobile/.test(ua)) return 'MOBILE_ANDROID';
  return 'DESKTOP';
}

function classifySource(utmSource = '', referrer = '') {
  const u = String(utmSource || '').toLowerCase().trim();
  const r = String(referrer || '').toLowerCase().trim();
  const combined = `${u} ${r}`;
  if (/instagram|l\.instagram|ig\b/.test(combined)) return 'instagram';
  if (/whatsapp|wa\.me|api\.whatsapp/.test(combined)) return 'whatsapp';
  if (/tiktok/.test(combined)) return 'tiktok';
  if (/google|bing|duckduckgo|yahoo/.test(combined)) return 'google';
  if (!r && !u) return 'direct';
  return 'other';
}

function buildVisitorHash(ip = '', userAgent = '') {
  const daySalt = new Date().toISOString().slice(0, 10);
  return crypto
    .createHash('sha256')
    .update(`${ip}|${userAgent}|${daySalt}`)
    .digest('hex')
    .slice(0, 24);
}

/**
 * Resolve página pública por slug (/brasa-burger/links ou /neo/brasa-burger/links)
 * ou por domínio próprio (Host: suaempresa.com.br).
 */
async function resolvePublicPage({ slug, host }) {
  let page = null;

  if (slug) {
    const cleanSlug = String(slug).trim().toLowerCase();
    page = await prisma.linkHubPage.findFirst({
      where: { slug: cleanSlug, active: true },
      include: {
        tenant: {
          select: { id: true, slug: true, name: true, segment: true, active: true }
        }
      }
    });
  } else if (host) {
    const cleanHost = String(host)
      .trim()
      .toLowerCase()
      .replace(/^www\./, '')
      .split(':')[0];
    if (cleanHost && cleanHost !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(cleanHost)) {
      page = await prisma.linkHubPage.findFirst({
        where: { customDomain: cleanHost, active: true },
        include: {
          tenant: {
            select: { id: true, slug: true, name: true, segment: true, active: true }
          }
        }
      });
    }
  }

  if (!page || !page.tenant?.active) return null;
  return {
    page: formatLinkHubPage(page),
    tenant: {
      slug: page.tenant.slug,
      name: page.tenant.name,
      segment: page.tenant.segment
    }
  };
}

/**
 * Grava evento público (VIEW, CLICK, COUPON_COPY, DURATION via sendBeacon).
 */
async function recordPublicEvent(slug, rawPayload, req) {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  if (!cleanSlug) throw new Error('Slug inválido.');

  let payload = rawPayload;
  if (typeof rawPayload === 'string') {
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      payload = {};
    }
  }
  payload = payload && typeof payload === 'object' ? payload : {};

  const eventType = String(payload.eventType || 'VIEW').toUpperCase();
  if (!VALID_EVENT_TYPES.has(eventType)) {
    throw new Error('Tipo de evento inválido.');
  }

  const page = await prisma.linkHubPage.findFirst({
    where: { slug: cleanSlug, active: true },
    select: { id: true, tenantId: true }
  });
  if (!page) {
    throw new Error('Página de links não encontrada.');
  }

  const ua = req?.headers?.['user-agent'] || '';
  const ip =
    (req?.headers?.['x-forwarded-for'] &&
      String(req.headers['x-forwarded-for']).split(',')[0].trim()) ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    '';

  const visitorHash = payload.visitorId
    ? crypto
        .createHash('sha256')
        .update(`${String(payload.visitorId)}|${page.id}`)
        .digest('hex')
        .slice(0, 24)
    : buildVisitorHash(ip, ua);

  const referrer = payload.referrer
    ? String(payload.referrer).slice(0, 300)
    : req?.headers?.referer
    ? String(req.headers.referer).slice(0, 300)
    : null;

  const sourceChannel = classifySource(payload.utmSource, referrer);
  const deviceType = classifyDevice(ua);
  const durationMs =
    eventType === 'DURATION' && Number.isFinite(Number(payload.durationMs))
      ? Math.max(500, Math.min(1800000, Math.round(Number(payload.durationMs))))
      : null;

  const created = await prisma.linkHubEvent.create({
    data: {
      pageId: page.id,
      tenantId: page.tenantId,
      eventType,
      blockId: payload.blockId ? String(payload.blockId).slice(0, 80) : null,
      blockLabel: payload.blockLabel ? String(payload.blockLabel).slice(0, 140) : null,
      targetUrl: payload.targetUrl ? String(payload.targetUrl).slice(0, 300) : null,
      visitorHash,
      referrer,
      sourceChannel,
      deviceType,
      durationMs
    }
  });

  return { id: created.id, eventType: created.eventType };
}

/**
 * Calcula insights completos estilo Linktree para o tenant autenticado.
 */
async function getTenantLinkHubWithAnalytics(tenantId, daysRaw = 30) {
  const days = [7, 30, 90].includes(Number(daysRaw)) ? Number(daysRaw) : 30;
  const page = await prisma.linkHubPage.findUnique({
    where: { tenantId }
  });

  const formattedPage = formatLinkHubPage(page);
  if (!page) {
    return {
      page: null,
      analytics: {
        days,
        totalViews: 0,
        uniqueViews: 0,
        totalClicks: 0,
        uniqueClicks: 0,
        ctrPct: 0,
        avgTimeSeconds: 0,
        couponsCopied: 0,
        totalSwipes: 0,
        totalReminders: 0,
        dailySeries: [],
        topBlocks: [],
        sectionStats: {},
        sources: [],
        devices: []
      }
    };
  }

  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);
  startDate.setDate(startDate.getDate() - (days - 1));

  const events = await prisma.linkHubEvent.findMany({
    where: {
      tenantId,
      pageId: page.id,
      createdAt: { gte: startDate }
    },
    orderBy: { createdAt: 'asc' }
  });

  const uniqueViewVisitors = new Set();
  const uniqueClickVisitors = new Set();
  let totalViews = 0;
  let totalClicks = 0;
  let couponsCopied = 0;
  let totalSwipes = 0;
  let totalReminders = 0;
  let durationSumMs = 0;
  let durationCount = 0;

  // Mapeia cada item/slide/bloco filho para a sessão pai (para Insights individuais por sessão)
  const childToSectionId = new Map();
  const sectionBuckets = new Map();
  const formattedBlocks = Array.isArray(formattedPage?.blocks) ? formattedPage.blocks : [];

  function ensureSectionBucket(sectionId) {
    if (!sectionBuckets.has(sectionId)) {
      sectionBuckets.set(sectionId, {
        blockId: sectionId,
        clicks: 0,
        swipes: 0,
        copies: 0,
        reminders: 0,
        visitors: new Set(),
        itemsMap: new Map()
      });
    }
    return sectionBuckets.get(sectionId);
  }

  for (const blk of formattedBlocks) {
    if (!blk || !blk.id) continue;
    ensureSectionBucket(blk.id);
    childToSectionId.set(blk.id, blk.id);
    if (Array.isArray(blk.slides)) {
      for (const s of blk.slides) {
        if (s?.id) childToSectionId.set(s.id, blk.id);
      }
    }
    if (Array.isArray(blk.items)) {
      for (const it of blk.items) {
        if (it?.id) childToSectionId.set(it.id, blk.id);
      }
    }
  }

  function resolveParentSectionId(rawBlockId) {
    if (!rawBlockId) return null;
    if (childToSectionId.has(rawBlockId)) return childToSectionId.get(rawBlockId);
    // Suporta sufixos derivados (ex: btn-maps-google-maps, countdown-guri-wpp, countdown-guri-gcal)
    for (const [knownId, parentId] of childToSectionId.entries()) {
      if (rawBlockId.startsWith(`${knownId}-`)) return parentId;
    }
    return null;
  }

  // Inicializa série diária completa para o gráfico
  const dayMap = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    dayMap.set(key, { date: key, label, views: 0, clicks: 0 });
  }

  const blockClicksMap = new Map();
  const sourceMap = new Map();
  const deviceMap = new Map();

  for (const ev of events) {
    const dayKey = new Date(ev.createdAt).toISOString().slice(0, 10);
    const bucket = dayMap.get(dayKey);
    const parentSectionId = resolveParentSectionId(ev.blockId);

    if (ev.eventType === 'VIEW') {
      totalViews += 1;
      uniqueViewVisitors.add(ev.visitorHash);
      if (bucket) bucket.views += 1;
      sourceMap.set(ev.sourceChannel, (sourceMap.get(ev.sourceChannel) || 0) + 1);
      deviceMap.set(ev.deviceType, (deviceMap.get(ev.deviceType) || 0) + 1);
    } else if (
      ev.eventType === 'CLICK' ||
      ev.eventType === 'COUPON_COPY' ||
      ev.eventType === 'REMINDER_CLICK'
    ) {
      totalClicks += 1;
      uniqueClickVisitors.add(ev.visitorHash);
      if (bucket) bucket.clicks += 1;
      if (ev.eventType === 'COUPON_COPY') {
        couponsCopied += 1;
      }
      if (ev.eventType === 'REMINDER_CLICK') {
        totalReminders += 1;
      }
      const key = ev.blockId || ev.blockLabel || 'link-geral';
      const prev = blockClicksMap.get(key) || {
        blockId: key,
        label: ev.blockLabel || ev.blockId || 'Link',
        eventType: ev.eventType,
        clicks: 0
      };
      prev.clicks += 1;
      if (ev.blockLabel) prev.label = ev.blockLabel;
      blockClicksMap.set(key, prev);

      if (parentSectionId) {
        const sec = ensureSectionBucket(parentSectionId);
        sec.visitors.add(ev.visitorHash);
        if (ev.eventType === 'COUPON_COPY') sec.copies += 1;
        else if (ev.eventType === 'REMINDER_CLICK') sec.reminders += 1;
        else sec.clicks += 1;

        const itemKey = ev.blockId || ev.blockLabel || parentSectionId;
        const itemEntry = sec.itemsMap.get(itemKey) || {
          id: itemKey,
          label: ev.blockLabel || itemKey,
          count: 0,
          type: ev.eventType
        };
        itemEntry.count += 1;
        if (ev.blockLabel) itemEntry.label = ev.blockLabel;
        sec.itemsMap.set(itemKey, itemEntry);
      }
    } else if (ev.eventType === 'SLIDE_SWIPE') {
      totalSwipes += 1;
      if (parentSectionId) {
        const sec = ensureSectionBucket(parentSectionId);
        sec.swipes += 1;
        sec.visitors.add(ev.visitorHash);
      }
    } else if (ev.eventType === 'DURATION' && ev.durationMs && ev.durationMs >= 1000) {
      durationSumMs += ev.durationMs;
      durationCount += 1;
    }
  }

  const sectionStats = {};
  for (const [sectionId, sec] of sectionBuckets.entries()) {
    const totalInteractions = sec.clicks + sec.copies + sec.reminders;
    const sectionCtrPct =
      totalViews > 0
        ? Math.min(100, Number(((totalInteractions / totalViews) * 100).toFixed(1)))
        : 0;
    sectionStats[sectionId] = {
      blockId: sectionId,
      clicks: sec.clicks,
      swipes: sec.swipes,
      copies: sec.copies,
      reminders: sec.reminders,
      totalInteractions,
      uniqueVisitors: sec.visitors.size,
      sectionCtrPct,
      itemsBreakdown: Array.from(sec.itemsMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
    };
  }

  const ctrPct =
    totalViews > 0 ? Math.min(100, Number(((totalClicks / totalViews) * 100).toFixed(1))) : 0;
  const avgTimeSeconds =
    durationCount > 0 ? Math.round(durationSumMs / durationCount / 1000) : 0;

  const topBlocks = Array.from(blockClicksMap.values())
    .sort((a, b) => b.clicks - a.clicks)
    .slice(0, 10)
    .map((b) => ({
      ...b,
      sharePct: totalClicks > 0 ? Math.round((b.clicks / totalClicks) * 100) : 0
    }));

  const SOURCE_LABELS = {
    instagram: 'Instagram Bio',
    whatsapp: 'WhatsApp',
    google: 'Google / Busca',
    tiktok: 'TikTok',
    direct: 'Acesso Direto',
    other: 'Outros'
  };

  const sources = Array.from(sourceMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([channel, count]) => ({
      channel,
      label: SOURCE_LABELS[channel] || channel,
      count,
      pct: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0
    }));

  const DEVICE_LABELS = {
    MOBILE_IOS: 'iPhone / iOS',
    MOBILE_ANDROID: 'Android',
    DESKTOP: 'Computador'
  };

  const devices = Array.from(deviceMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([type, count]) => ({
      type,
      label: DEVICE_LABELS[type] || type,
      count,
      pct: totalViews > 0 ? Math.round((count / totalViews) * 100) : 0
    }));

  return {
    page: formattedPage,
    analytics: {
      days,
      totalViews,
      uniqueViews: uniqueViewVisitors.size,
      totalClicks,
      uniqueClicks: uniqueClickVisitors.size,
      ctrPct,
      avgTimeSeconds,
      couponsCopied,
      totalSwipes,
      totalReminders,
      dailySeries: Array.from(dayMap.values()),
      topBlocks,
      sectionStats,
      sources,
      devices
    }
  };
}

/**
 * Atualiza configurações rápidas da página de links do tenant (status, domínio próprio, cupom, blocos).
 */
async function updateTenantLinkHub(tenantId, data = {}) {
  const existing = await prisma.linkHubPage.findUnique({ where: { tenantId } });
  if (!existing) {
    throw new Error('Página de Links ainda não configurada para este estabelecimento.');
  }

  const updateData = {};

  if (typeof data.active === 'boolean') {
    updateData.active = data.active;
  }
  if (typeof data.hideNeoBranding === 'boolean') {
    updateData.hideNeoBranding = data.hideNeoBranding;
  }
  if (data.title !== undefined && String(data.title).trim()) {
    updateData.title = String(data.title).trim().slice(0, 120);
  }
  if (data.subtitle !== undefined) {
    updateData.subtitle = String(data.subtitle || '').trim().slice(0, 220);
  }
  if (data.logoText !== undefined) {
    updateData.logoText = String(data.logoText || '').trim().slice(0, 80);
  }
  if (data.avatarUrl !== undefined) {
    updateData.avatarUrl = data.avatarUrl
      ? validateSafeExternalUrl(String(data.avatarUrl), { allowRelative: true }) || null
      : null;
  }
  if (data.customDomain !== undefined) {
    const normalized = normalizeCustomDomain(data.customDomain);
    if (normalized) {
      const conflict = await prisma.linkHubPage.findFirst({
        where: { customDomain: normalized, NOT: { id: existing.id } },
        select: { id: true }
      });
      if (conflict) {
        throw new Error('Este domínio já está vinculado a outro estabelecimento.');
      }
      updateData.customDomain = normalized;
      updateData.customDomainStatus = 'PENDING_DNS';
    } else {
      updateData.customDomain = null;
      updateData.customDomainStatus = 'NONE';
    }
  }

  if (data.theme && typeof data.theme === 'object') {
    updateData.themeJson = JSON.stringify(data.theme);
  }

  if (Array.isArray(data.blocks)) {
    updateData.blocksJson = JSON.stringify(sanitizeBlocks(data.blocks));
  } else if (data.couponPatch && typeof data.couponPatch === 'object') {
    const currentBlocks = parseJsonSafe(existing.blocksJson, []);
    const nextBlocks = currentBlocks.map((b) => {
      if (b.type !== 'coupon_ticket') return b;
      return {
        ...b,
        eyebrow:
          data.couponPatch.eyebrow !== undefined
            ? String(data.couponPatch.eyebrow).trim().slice(0, 60)
            : b.eyebrow,
        discountText:
          data.couponPatch.discountText !== undefined
            ? String(data.couponPatch.discountText).trim().slice(0, 40)
            : b.discountText,
        subtitle:
          data.couponPatch.subtitle !== undefined
            ? String(data.couponPatch.subtitle).trim().slice(0, 120)
            : b.subtitle,
        code:
          data.couponPatch.code !== undefined
            ? String(data.couponPatch.code).trim().toUpperCase().slice(0, 32)
            : b.code,
        ctaLabel:
          data.couponPatch.ctaLabel !== undefined
            ? String(data.couponPatch.ctaLabel).trim().slice(0, 32)
            : b.ctaLabel
      };
    });
    updateData.blocksJson = JSON.stringify(nextBlocks);
  }

  const updated = await prisma.linkHubPage.update({
    where: { id: existing.id },
    data: updateData
  });

  return formatLinkHubPage(updated);
}

module.exports = {
  resolvePublicPage,
  recordPublicEvent,
  getTenantLinkHubWithAnalytics,
  updateTenantLinkHub,
  normalizeCustomDomain
};
