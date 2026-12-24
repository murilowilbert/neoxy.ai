const prisma = require('../../database/prisma');
const evolutionClient = require('../whatsapp/evolutionClient');
const realtimeBus = require('../realtime/realtimeBus');

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^0-9]/g, '');
}

/**
 * Gera variantes brasileiras de telefone (com/sem DDI 55 e com/sem 9º dígito após DDD),
 * garantindo match entre formatos como +555199106294 e 5551999106294.
 */
function phoneVariantsBr(phoneRaw) {
  const digits = normalizePhone(phoneRaw);
  if (!digits) return [];
  const variants = new Set([digits]);

  const add9thVariants = (localDigits) => {
    if (localDigits.length === 10) {
      const with9 = `${localDigits.slice(0, 2)}9${localDigits.slice(2)}`;
      variants.add(localDigits);
      variants.add(`55${localDigits}`);
      variants.add(with9);
      variants.add(`55${with9}`);
    } else if (localDigits.length === 11 && localDigits[2] === '9') {
      const without9 = `${localDigits.slice(0, 2)}${localDigits.slice(3)}`;
      variants.add(localDigits);
      variants.add(`55${localDigits}`);
      variants.add(without9);
      variants.add(`55${without9}`);
    } else {
      variants.add(localDigits);
      variants.add(`55${localDigits}`);
    }
  };

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    add9thVariants(digits.slice(2));
  } else if (digits.length === 10 || digits.length === 11) {
    add9thVariants(digits);
  }

  return Array.from(variants);
}

// =========================================================================
// 1. ANALYTICS EXECUTIVO (MENSAGENS/DIA, IA VS HUMANO, DEMANDAS)
// =========================================================================
async function getTenantAnalytics(tenantId) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const sevenDaysAgo = new Date(startOfToday.getTime() - 6 * 86400000);

  const [
    recentMessages,
    allSessions,
    allMessagesSummary,
    existingDemands,
    missedDemands,
    activePromotionsCount,
    blockedContactsCount,
    totalContactsCount,
    catalogItems,
    serviceItems
  ] = await Promise.all([
    prisma.chatMessage.findMany({
      where: { tenantId, createdAt: { gte: sevenDaysAgo } },
      select: { role: true, createdAt: true, customerPhone: true, metadata: true },
      orderBy: { createdAt: 'asc' }
    }),
    prisma.chatSession.findMany({
      where: { tenantId },
      select: { customerPhone: true, state: true, pausedUntil: true, lastInteraction: true }
    }),
    prisma.chatMessage.findMany({
      where: { tenantId },
      select: { role: true, customerPhone: true, metadata: true }
    }),
    prisma.demandTracker.findMany({
      where: { tenantId },
      orderBy: { searchCount: 'desc' },
      take: 8
    }),
    prisma.missedDemand.findMany({
      where: { tenantId },
      orderBy: { searchCount: 'desc' },
      take: 8
    }),
    prisma.promotion.count({ where: { tenantId, active: true } }),
    prisma.whatsAppContact.count({ where: { tenantId, aiBlocked: true } }),
    prisma.whatsAppContact.count({ where: { tenantId } }),
    prisma.catalogItem.findMany({
      where: { tenantId },
      select: { id: true, name: true, imageUrl: true, category: true, price: true }
    }),
    prisma.serviceItem.findMany({
      where: { tenantId },
      select: { id: true, name: true, imageUrl: true, category: true, price: true }
    })
  ]);

  // Buckets por hora hoje (00h..23h)
  const hourlyMap = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}h`,
    received: 0,
    aiReplies: 0,
    humanReplies: 0
  }));

  // Buckets dos últimos 7 dias
  const dayNamesShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const dailyBuckets = [];
  const dailyIndex = new Map();
  for (let i = 0; i < 7; i++) {
    const dt = new Date(sevenDaysAgo.getTime() + i * 86400000);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const entry = {
      date: iso,
      label: `${dayNamesShort[dt.getDay()]} ${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`,
      shortLabel: dayNamesShort[dt.getDay()],
      received: 0,
      aiReplies: 0,
      humanReplies: 0
    };
    dailyIndex.set(iso, entry);
    dailyBuckets.push(entry);
  }

  let messagesTodayReceived = 0;
  let messagesTodayAi = 0;
  let messagesTodayHuman = 0;

  for (const msg of recentMessages) {
    const dt = new Date(msg.createdAt);
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const dBucket = dailyIndex.get(iso);
    if (dBucket) {
      if (msg.role === 'user') dBucket.received += 1;
      else if (msg.role === 'model') dBucket.aiReplies += 1;
      else if (msg.role === 'human_agent') dBucket.humanReplies += 1;
    }

    if (dt >= startOfToday) {
      const h = dt.getHours();
      if (msg.role === 'user') {
        hourlyMap[h].received += 1;
        messagesTodayReceived += 1;
      } else if (msg.role === 'model') {
        hourlyMap[h].aiReplies += 1;
        messagesTodayAi += 1;
      } else if (msg.role === 'human_agent') {
        hourlyMap[h].humanReplies += 1;
        messagesTodayHuman += 1;
      }
    }
  }

  // Cálculo IA 100% vs Intervenção Humana por atendimento (sessão)
  const humanIntervenedPhones = new Set();
  let aiMessagesTotal = 0;
  let humanMessagesTotal = 0;
  let userMessagesTotal = 0;

  for (const s of allSessions) {
    if (s.state === 'HUMAN_HANDOFF' || s.pausedUntil) {
      humanIntervenedPhones.add(s.customerPhone);
    }
  }

  for (const m of allMessagesSummary) {
    if (m.role === 'user') userMessagesTotal += 1;
    if (m.role === 'model') {
      aiMessagesTotal += 1;
      const meta = parseJsonSafe(m.metadata, {});
      if (meta && meta.isHandoff) {
        humanIntervenedPhones.add(m.customerPhone);
      }
    }
    if (m.role === 'human_agent') {
      humanMessagesTotal += 1;
      humanIntervenedPhones.add(m.customerPhone);
    }
  }

  const allPhones = new Set([
    ...allSessions.map((s) => s.customerPhone),
    ...allMessagesSummary.map((m) => m.customerPhone)
  ]);

  const totalConversations = allPhones.size;
  const humanIntervenedSessions = Array.from(allPhones).filter((p) =>
    humanIntervenedPhones.has(p)
  ).length;
  const aiOnlySessions = Math.max(0, totalConversations - humanIntervenedSessions);
  const automationRatePct =
    totalConversations > 0
      ? Math.round((aiOnlySessions / totalConversations) * 100)
      : 100;

  // Radar de conversas frias / aguardando humano
  const coldThresholdMs = 2 * 60 * 60 * 1000;
  let coldConversationsCount = 0;
  for (const s of allSessions) {
    const isHandoff = s.state === 'HUMAN_HANDOFF';
    const isOld = now.getTime() - new Date(s.lastInteraction).getTime() > coldThresholdMs;
    if (isHandoff || isOld) coldConversationsCount += 1;
  }

  const catalogById = new Map(catalogItems.map((c) => [c.id, c]));
  const catalogByName = new Map(catalogItems.map((c) => [c.name.toLowerCase().trim(), c]));
  const serviceById = new Map(serviceItems.map((s) => [s.id, s]));
  const serviceByName = new Map(serviceItems.map((s) => [s.name.toLowerCase().trim(), s]));

  return {
    messagesToday: {
      received: messagesTodayReceived,
      aiReplies: messagesTodayAi,
      humanReplies: messagesTodayHuman,
      total: messagesTodayReceived + messagesTodayAi + messagesTodayHuman
    },
    messagesByHourToday: hourlyMap,
    messagesLast7Days: dailyBuckets,
    aiVsHuman: {
      totalConversations,
      aiOnlySessions,
      humanIntervenedSessions,
      automationRatePct,
      aiMessagesTotal,
      humanMessagesTotal,
      userMessagesTotal
    },
    topExistingDemands: existingDemands.map((d) => {
      const key = String(d.itemName || '').toLowerCase().trim();
      const matched =
        (d.catalogItemId && catalogById.get(d.catalogItemId)) ||
        (d.serviceItemId && serviceById.get(d.serviceItemId)) ||
        catalogByName.get(key) ||
        serviceByName.get(key) ||
        catalogItems.find((c) => c.name.toLowerCase().includes(key) || key.includes(c.name.toLowerCase())) ||
        serviceItems.find((s) => s.name.toLowerCase().includes(key) || key.includes(s.name.toLowerCase())) ||
        null;

      return {
        id: d.id,
        itemType: d.itemType,
        name: d.itemName,
        searchCount: d.searchCount,
        lastRequested: d.lastRequested,
        imageUrl: matched?.imageUrl || null,
        category: matched?.category || null,
        price: matched?.price ?? null,
        inCatalog: true
      };
    }),
    topMissedDemands: missedDemands.map((m) => ({
      id: m.id,
      itemType: 'MISSING',
      name: m.productName,
      searchCount: m.searchCount,
      occurrences: parseJsonSafe(m.occurrences, []),
      lastRequested: m.lastRequested,
      inCatalog: false
    })),
    activePromotionsCount,
    blockedContactsCount,
    totalContactsCount,
    coldConversationsCount
  };
}

// =========================================================================
// 2. CONTATOS WHATSAPP & BLOQUEIO SELETIVO DE IA
// =========================================================================
function formatContact(c) {
  if (!c) return c;
  return {
    ...c,
    tags: parseJsonSafe(c.tags, [])
  };
}

async function listContacts(tenantId, search = '', filter = 'all') {
  // Sincroniza apenas sessões novas ou com interação mais recente (evita N upserts em 2.000+ contatos)
  const [sessions, existingMeta] = await Promise.all([
    prisma.chatSession.findMany({
      where: { tenantId },
      select: { customerPhone: true, customerName: true, lastInteraction: true }
    }),
    prisma.whatsAppContact.findMany({
      where: { tenantId },
      select: { phone: true, lastMessageAt: true, name: true }
    })
  ]);

  const existingByPhone = new Map(existingMeta.map((c) => [c.phone, c]));

  for (const s of sessions) {
    const phone = normalizePhone(s.customerPhone);
    if (!phone) continue;
    const prev = existingByPhone.get(phone);
    const sessionTs = s.lastInteraction ? new Date(s.lastInteraction).getTime() : 0;
    const prevTs = prev?.lastMessageAt ? new Date(prev.lastMessageAt).getTime() : 0;
    const needsNameUpdate = Boolean(s.customerName && !prev?.name);

    if (!prev || sessionTs > prevTs || needsNameUpdate) {
      await prisma.whatsAppContact.upsert({
        where: { tenantId_phone: { tenantId, phone } },
        update: {
          lastMessageAt: s.lastInteraction,
          ...(s.customerName ? { name: s.customerName } : {})
        },
        create: {
          tenantId,
          phone,
          name: s.customerName || null,
          source: 'whatsapp',
          lastMessageAt: s.lastInteraction
        }
      });
    }
  }

  const where = { tenantId };
  if (filter === 'blocked') where.aiBlocked = true;
  if (filter === 'allowed') where.aiBlocked = false;
  if (filter === 'agenda') where.canUseAgendaCommand = true;

  if (search && search.trim()) {
    const q = search.trim();
    where.OR = [
      { phone: { contains: q } },
      { name: { contains: q } },
      { pushName: { contains: q } },
      { tags: { contains: q } },
      { notes: { contains: q } }
    ];
  }

  const contacts = await prisma.whatsAppContact.findMany({
    where,
    orderBy: [
      { pinned: 'desc' },
      { pinnedAt: 'desc' },
      { lastMessageAt: 'desc' },
      { updatedAt: 'desc' },
      { createdAt: 'desc' }
    ]
  });

  return contacts.map(formatContact);
}

async function toggleContactPin(tenantId, contactId, pinned) {
  const existing = await prisma.whatsAppContact.findFirst({
    where: { id: String(contactId), tenantId }
  });
  if (!existing) {
    throw new Error('Contato não encontrado neste estabelecimento.');
  }
  const nextPinned = Boolean(pinned);
  const updated = await prisma.whatsAppContact.update({
    where: { id: existing.id },
    data: {
      pinned: nextPinned,
      pinnedAt: nextPinned ? new Date() : null
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId: updated.id, pinned: nextPinned });
  return formatContact(updated);
}

async function upsertContact(tenantId, data) {
  const phone = normalizePhone(data.phone);
  if (!phone || phone.length < 8) {
    throw new Error('Informe um número de telefone válido com DDD (ex: 5551999998888).');
  }

  const tagsArr = Array.isArray(data.tags)
    ? data.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof data.tags === 'string' && data.tags.trim()
    ? data.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    : [];

  const payload = {
    name: data.name ? String(data.name).trim() : null,
    pushName: data.pushName ? String(data.pushName).trim() : undefined,
    avatarUrl: data.avatarUrl ? String(data.avatarUrl).trim() : undefined,
    aiBlocked: data.aiBlocked !== undefined ? Boolean(data.aiBlocked) : undefined,
    canUseAgendaCommand:
      data.canUseAgendaCommand !== undefined ? Boolean(data.canUseAgendaCommand) : undefined,
    contactRole:
      data.contactRole && ['CUSTOMER', 'STAFF', 'ADMIN'].includes(String(data.contactRole).toUpperCase())
        ? String(data.contactRole).toUpperCase()
        : undefined,
    tags: JSON.stringify(tagsArr),
    notes: data.notes !== undefined ? (data.notes ? String(data.notes).trim() : null) : undefined,
    source: data.source || 'manual'
  };

  Object.keys(payload).forEach((k) => payload[k] === undefined && delete payload[k]);

  const saved = await prisma.whatsAppContact.upsert({
    where: { tenantId_phone: { tenantId, phone } },
    update: payload,
    create: {
      tenantId,
      phone,
      name: payload.name || null,
      pushName: payload.pushName || null,
      avatarUrl: payload.avatarUrl || null,
      aiBlocked: Boolean(data.aiBlocked),
      canUseAgendaCommand: Boolean(data.canUseAgendaCommand),
      contactRole: payload.contactRole || (data.canUseAgendaCommand ? 'STAFF' : 'CUSTOMER'),
      tags: payload.tags || '[]',
      notes: payload.notes || null,
      source: data.source || 'manual'
    }
  });

  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId: saved.id });
  return formatContact(saved);
}

async function toggleContactAiBlock(tenantId, phoneRaw, aiBlocked) {
  const phone = normalizePhone(phoneRaw);
  if (!phone) throw new Error('Número de telefone inválido.');

  const updated = await prisma.whatsAppContact.upsert({
    where: { tenantId_phone: { tenantId, phone } },
    update: { aiBlocked: Boolean(aiBlocked) },
    create: {
      tenantId,
      phone,
      aiBlocked: Boolean(aiBlocked),
      source: 'whatsapp'
    }
  });

  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId: updated.id });
  return formatContact(updated);
}

async function toggleContactAgendaCommand(tenantId, idOrPhone, canUseAgendaCommand, contactRole = null) {
  const enabled = Boolean(canUseAgendaCommand);
  const existingById = await prisma.whatsAppContact.findFirst({
    where: { id: String(idOrPhone), tenantId }
  });

  if (existingById) {
    const updated = await prisma.whatsAppContact.update({
      where: { id: existingById.id },
      data: {
        canUseAgendaCommand: enabled,
        contactRole: contactRole || (enabled ? 'STAFF' : 'CUSTOMER')
      }
    });
    realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId: updated.id });
    return formatContact(updated);
  }

  const phone = normalizePhone(idOrPhone);
  if (!phone) throw new Error('Contato não encontrado neste estabelecimento.');

  const updated = await prisma.whatsAppContact.upsert({
    where: { tenantId_phone: { tenantId, phone } },
    update: {
      canUseAgendaCommand: enabled,
      contactRole: contactRole || (enabled ? 'STAFF' : 'CUSTOMER')
    },
    create: {
      tenantId,
      phone,
      canUseAgendaCommand: enabled,
      contactRole: contactRole || (enabled ? 'STAFF' : 'CUSTOMER'),
      source: 'whatsapp'
    }
  });

  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId: updated.id });
  return formatContact(updated);
}

async function deleteContact(tenantId, contactId) {
  const res = await prisma.whatsAppContact.deleteMany({
    where: { id: contactId, tenantId }
  });
  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { contactId });
  return res;
}

async function enrichMissingAvatarsInBackground(tenantId, instanceName, overrideCfg, candidatePhones = []) {
  if (!instanceName || !Array.isArray(candidatePhones) || candidatePhones.length === 0) return;
  try {
    const queue = candidatePhones.slice(0, 50);
    let updatedCount = 0;
    const CONCURRENCY = 6;
    for (let i = 0; i < queue.length; i += CONCURRENCY) {
      const batch = queue.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (phone) => {
          const avatarUrl = await evolutionClient
            .fetchProfilePictureUrl(instanceName, phone, overrideCfg)
            .catch(() => null);
          if (avatarUrl) {
            await prisma.whatsAppContact
              .updateMany({ where: { tenantId, phone }, data: { avatarUrl } })
              .catch(() => {});
            updatedCount += 1;
          }
        })
      );
    }
    if (updatedCount > 0) {
      realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { avatarsUpdated: updatedCount });
    }
  } catch {
    // Falha silenciosa em enriquecimento de fundo
  }
}

async function syncContactsFromWhatsApp(tenant) {
  const tenantId = tenant.id;
  const whatsappSyncService = require('../whatsapp/whatsappSyncService');
  const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);

  const accounts = await prisma.tenantWhatsAppSession.findMany({
    where: { tenantId },
    orderBy: { updatedAt: 'desc' }
  });
  const connectedAcc = accounts.find((a) => a.status === 'CONNECTED') || accounts[0] || null;
  const instanceName = connectedAcc?.instanceName || null;

  // Remove registros @lid fantasma sincronizados anteriormente (14+ dígitos sem nome nem flags)
  const existingContacts = await prisma.whatsAppContact.findMany({
    where: { tenantId },
    select: {
      id: true,
      phone: true,
      name: true,
      pushName: true,
      avatarUrl: true,
      pinned: true,
      aiBlocked: true,
      canUseAgendaCommand: true,
      source: true,
      lastMessageAt: true
    }
  });

  const staleLidIds = existingContacts
    .filter(
      (c) =>
        c.source === 'evolution_sync' &&
        !c.name &&
        !c.pushName &&
        !c.pinned &&
        !c.aiBlocked &&
        !c.canUseAgendaCommand &&
        String(c.phone || '').length >= 14
    )
    .map((c) => c.id);

  if (staleLidIds.length > 0) {
    await prisma.whatsAppContact.deleteMany({ where: { id: { in: staleLidIds } } }).catch(() => {});
  }

  const staleIdSet = new Set(staleLidIds);
  const byPhone = new Map();
  for (const c of existingContacts) {
    if (!staleIdSet.has(c.id)) byPhone.set(c.phone, c);
  }

  const toCreate = [];
  const toUpdate = [];
  const missingAvatarPriority = [];

  let syncedFromEvolution = 0;
  if (instanceName) {
    const evoContacts = await evolutionClient.fetchContacts(instanceName, overrideCfg);
    for (const c of evoContacts) {
      syncedFromEvolution += 1;
      const prev = byPhone.get(c.phone);
      const nextAvatar = c.avatarUrl || prev?.avatarUrl || null;
      if (!prev) {
        const createdRow = {
          tenantId,
          phone: c.phone,
          name: c.name || null,
          pushName: c.pushName || null,
          avatarUrl: c.avatarUrl || null,
          source: 'evolution_sync'
        };
        toCreate.push(createdRow);
        byPhone.set(c.phone, createdRow);
      } else {
        const patch = {};
        if (c.pushName && c.pushName !== prev.pushName) patch.pushName = c.pushName;
        if (c.name && c.name !== prev.name) patch.name = c.name;
        if (c.avatarUrl && c.avatarUrl !== prev.avatarUrl) patch.avatarUrl = c.avatarUrl;
        if (Object.keys(patch).length > 0) {
          toUpdate.push({ phone: c.phone, patch });
          Object.assign(prev, patch);
        }
      }
      if (!nextAvatar) {
        missingAvatarPriority.push({
          phone: c.phone,
          score: (prev?.pinned ? 3 : 0) + (c.name || prev?.name ? 2 : 0) + (c.pushName || prev?.pushName ? 1 : 0)
        });
      }
    }
  }

  // Também puxa telefones de Agendamentos e Sessões de Chat em memória
  const [sessions, appointments] = await Promise.all([
    prisma.chatSession.findMany({ where: { tenantId } }),
    prisma.appointment.findMany({ where: { tenantId } })
  ]);

  let syncedLocal = 0;
  for (const s of sessions) {
    const phone = normalizePhone(s.customerPhone);
    if (!phone) continue;
    const prev = byPhone.get(phone);
    if (!prev) {
      const row = {
        tenantId,
        phone,
        name: s.customerName || null,
        source: 'whatsapp',
        lastMessageAt: s.lastInteraction
      };
      toCreate.push(row);
      byPhone.set(phone, row);
    } else if (
      s.lastInteraction &&
      (!prev.lastMessageAt || new Date(s.lastInteraction).getTime() > new Date(prev.lastMessageAt).getTime())
    ) {
      toUpdate.push({ phone, patch: { lastMessageAt: s.lastInteraction } });
      prev.lastMessageAt = s.lastInteraction;
    }
    if (!prev?.avatarUrl) {
      missingAvatarPriority.push({ phone, score: 5 });
    }
    syncedLocal += 1;
  }

  for (const a of appointments) {
    const phone = normalizePhone(a.customerPhone);
    if (!phone) continue;
    const prev = byPhone.get(phone);
    if (!prev) {
      const row = {
        tenantId,
        phone,
        name: a.customerName || null,
        source: 'whatsapp'
      };
      toCreate.push(row);
      byPhone.set(phone, row);
    } else if (a.customerName && !prev.name) {
      toUpdate.push({ phone, patch: { name: a.customerName } });
      prev.name = a.customerName;
    }
    syncedLocal += 1;
  }

  // Execução em lote (rápida — evita milhares de queries sequenciais e timeouts)
  if (toCreate.length > 0) {
    for (let i = 0; i < toCreate.length; i += 200) {
      const chunk = toCreate.slice(i, i + 200);
      await prisma.whatsAppContact.createMany({ data: chunk }).catch(async () => {
        for (const row of chunk) {
          await prisma.whatsAppContact
            .upsert({
              where: { tenantId_phone: { tenantId, phone: row.phone } },
              update: {},
              create: row
            })
            .catch(() => {});
        }
      });
    }
  }

  if (toUpdate.length > 0) {
    const UPDATE_BATCH = 40;
    for (let i = 0; i < toUpdate.length; i += UPDATE_BATCH) {
      const batch = toUpdate.slice(i, i + UPDATE_BATCH);
      await Promise.all(
        batch.map((item) =>
          prisma.whatsAppContact
            .updateMany({ where: { tenantId, phone: item.phone }, data: item.patch })
            .catch(() => {})
        )
      );
    }
  }

  const all = await listContacts(tenantId);
  realtimeBus.emitTenantEvent(tenantId, 'contacts_updated', { total: all.length });

  // Enriquece fotos de perfil em segundo plano (sem bloquear nem estourar timeout da UI)
  if (instanceName && missingAvatarPriority.length > 0) {
    const seenPhones = new Set();
    const sortedCandidates = missingAvatarPriority
      .sort((a, b) => b.score - a.score)
      .map((x) => x.phone)
      .filter((ph) => {
        if (seenPhones.has(ph)) return false;
        seenPhones.add(ph);
        return true;
      });
    setImmediate(() => {
      enrichMissingAvatarsInBackground(tenantId, instanceName, overrideCfg, sortedCandidates);
    });
  }

  return {
    syncedFromEvolution,
    syncedLocal,
    total: all.length,
    contacts: all
  };
}

async function isPhoneAiBlocked(tenantId, phoneRaw) {
  const variants = phoneVariantsBr(phoneRaw);
  if (variants.length === 0) return false;
  const contact = await prisma.whatsAppContact.findFirst({
    where: { tenantId, phone: { in: variants }, aiBlocked: true },
    select: { id: true }
  });
  return Boolean(contact);
}

async function touchContact(tenantId, phoneRaw, pushName = null) {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return null;
  const cleanPushName = pushName ? String(pushName).trim() : null;
  // Atualiza somente pushName ao receber mensagem para nunca sobrescrever o nome salvo na agenda (name)
  return prisma.whatsAppContact.upsert({
    where: { tenantId_phone: { tenantId, phone } },
    update: {
      lastMessageAt: new Date(),
      ...(cleanPushName ? { pushName: cleanPushName } : {})
    },
    create: {
      tenantId,
      phone,
      pushName: cleanPushName,
      source: 'whatsapp',
      lastMessageAt: new Date()
    }
  });
}

// =========================================================================
// 3. PROMOÇÕES & PRECIFICAÇÃO DINÂMICA (PRODUTOS & SERVIÇOS — MANUAL OU %)
// =========================================================================
function formatPromotion(p) {
  if (!p) return p;
  return {
    ...p,
    appliesTo: p.appliesTo || 'PRODUCTS',
    targetItemIds: parseJsonSafe(p.targetItemIds, []),
    targetServiceIds: parseJsonSafe(p.targetServiceIds, [])
  };
}

function isPromotionCurrentlyValid(promo, now = new Date()) {
  if (!promo || !promo.active) return false;
  if (promo.startsAt && new Date(promo.startsAt) > now) return false;
  if (promo.endsAt && new Date(promo.endsAt) < now) return false;
  return true;
}

function computePromotionalPrice(basePrice, promo) {
  const base = Number(basePrice) || 0;
  if (base <= 0 || !promo) return base;
  if (promo.discountType === 'FIXED_PRICE') {
    const fixed = Number(promo.discountValue);
    return fixed > 0 && fixed < base ? Number(fixed.toFixed(2)) : base;
  }
  const pct = Math.min(95, Math.max(0, Number(promo.discountValue) || 0));
  return Number((base * (1 - pct / 100)).toFixed(2));
}

function doesPromotionApplyToProduct(promo, item) {
  if (!promo || !item) return false;
  const appliesTo = promo.appliesTo || 'PRODUCTS';
  if (appliesTo !== 'PRODUCTS' && appliesTo !== 'BOTH') return false;
  if (promo.scope === 'ALL') return true;
  if (promo.scope === 'CATEGORY') {
    return (
      promo.targetCategory &&
      String(item.category || '').toLowerCase() === String(promo.targetCategory).toLowerCase()
    );
  }
  if (promo.scope === 'PRODUCTS') {
    const ids = Array.isArray(promo.targetItemIds)
      ? promo.targetItemIds
      : parseJsonSafe(promo.targetItemIds, []);
    return ids.includes(item.id) || ids.includes(item.code);
  }
  return false;
}

function doesPromotionApplyToService(promo, srv) {
  if (!promo || !srv) return false;
  const appliesTo = promo.appliesTo || 'PRODUCTS';
  if (appliesTo !== 'SERVICES' && appliesTo !== 'BOTH') return false;
  if (promo.scope === 'ALL') return true;
  if (promo.scope === 'CATEGORY') {
    return (
      promo.targetCategory &&
      String(srv.category || '').toLowerCase() === String(promo.targetCategory).toLowerCase()
    );
  }
  if (promo.scope === 'PRODUCTS') {
    const ids = Array.isArray(promo.targetServiceIds)
      ? promo.targetServiceIds
      : parseJsonSafe(promo.targetServiceIds, []);
    return ids.includes(srv.id) || (srv.sku && ids.includes(srv.sku));
  }
  return false;
}

async function listPromotions(tenantId) {
  const [promos, items, services] = await Promise.all([
    prisma.promotion.findMany({
      where: { tenantId },
      orderBy: [{ active: 'desc' }, { createdAt: 'desc' }]
    }),
    prisma.catalogItem.findMany({
      where: { tenantId },
      select: { id: true, code: true, name: true, price: true, category: true }
    }),
    prisma.serviceItem.findMany({
      where: { tenantId, active: true },
      select: { id: true, sku: true, name: true, price: true, category: true }
    })
  ]);

  return promos.map((raw) => {
    const p = formatPromotion(raw);
    const affectedProducts = items.filter((it) => doesPromotionApplyToProduct(p, it));
    const affectedServices = services.filter((sv) => doesPromotionApplyToService(p, sv));
    const combined = [
      ...affectedProducts.map((it) => ({
        id: it.id,
        kind: 'PRODUCT',
        name: it.name,
        originalPrice: it.price,
        promoPrice: computePromotionalPrice(it.price, p)
      })),
      ...affectedServices.map((sv) => ({
        id: sv.id,
        kind: 'SERVICE',
        name: sv.name,
        originalPrice: sv.price,
        promoPrice: computePromotionalPrice(sv.price, p)
      }))
    ];
    return {
      ...p,
      affectedCount: combined.length,
      sampleItems: combined.slice(0, 5)
    };
  });
}

async function upsertPromotion(tenantId, data) {
  const name = String(data.name || '').trim();
  if (!name) throw new Error('Informe o nome da promoção.');

  const appliesTo = ['PRODUCTS', 'SERVICES', 'BOTH'].includes(data.appliesTo)
    ? data.appliesTo
    : 'PRODUCTS';
  const discountType = data.discountType === 'FIXED_PRICE' ? 'FIXED_PRICE' : 'PERCENT';
  const discountValue = Number(String(data.discountValue ?? 0).replace(',', '.'));
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error(
      discountType === 'PERCENT'
        ? 'Informe uma porcentagem de desconto válida (ex: 15).'
        : 'Informe o preço promocional fixo válido.'
    );
  }

  const scope = ['ALL', 'CATEGORY', 'PRODUCTS'].includes(data.scope) ? data.scope : 'PRODUCTS';
  const targetIds = Array.isArray(data.targetItemIds) ? data.targetItemIds.filter(Boolean) : [];
  const targetSvcIds = Array.isArray(data.targetServiceIds)
    ? data.targetServiceIds.filter(Boolean)
    : [];

  const payload = {
    name,
    description: data.description ? String(data.description).trim() : null,
    appliesTo,
    discountType,
    discountValue,
    scope,
    targetCategory: scope === 'CATEGORY' && data.targetCategory ? String(data.targetCategory).trim() : null,
    targetItemIds: scope === 'PRODUCTS' ? JSON.stringify(targetIds) : null,
    targetServiceIds: scope === 'PRODUCTS' ? JSON.stringify(targetSvcIds) : null,
    startsAt: data.startsAt ? new Date(data.startsAt) : null,
    endsAt: data.endsAt ? new Date(data.endsAt) : null,
    active: data.active !== undefined ? Boolean(data.active) : true
  };

  if (data.id) {
    const owned = await prisma.promotion.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Promoção não encontrada ou sem permissão para este estabelecimento.');
    }
    const updated = await prisma.promotion.update({
      where: { id: owned.id },
      data: payload
    });
    return formatPromotion(updated);
  }

  const created = await prisma.promotion.create({
    data: { tenantId, ...payload }
  });
  return formatPromotion(created);
}

async function togglePromotion(tenantId, promoId, active) {
  const existing = await prisma.promotion.findFirst({ where: { id: promoId, tenantId } });
  if (!existing) throw new Error('Promoção não encontrada.');
  const updated = await prisma.promotion.update({
    where: { id: promoId },
    data: { active: Boolean(active) }
  });
  return formatPromotion(updated);
}

async function deletePromotion(tenantId, promoId) {
  return prisma.promotion.deleteMany({
    where: { id: promoId, tenantId }
  });
}

function isCrmDisabledForContext(tenantOrContext) {
  const t = tenantOrContext?.tenant || tenantOrContext;
  if (!t || typeof t !== 'object') return false;
  if (Array.isArray(t.parsedModules)) {
    return !t.parsedModules.includes('crm');
  }
  if (Array.isArray(t.enabledModules)) {
    return !t.enabledModules.includes('crm');
  }
  if (typeof t.enabledModules === 'string') {
    try {
      const mods = JSON.parse(t.enabledModules);
      if (Array.isArray(mods)) return !mods.includes('crm');
    } catch {
      return false;
    }
  }
  return false;
}

async function getActivePromotions(tenantIdOrTenant, options = {}) {
  const contextTenant =
    typeof tenantIdOrTenant === 'object' && tenantIdOrTenant !== null
      ? tenantIdOrTenant
      : options?.tenant;
  if (isCrmDisabledForContext(contextTenant)) return [];
  const tenantId =
    typeof tenantIdOrTenant === 'object' && tenantIdOrTenant !== null
      ? tenantIdOrTenant.id
      : tenantIdOrTenant;
  if (!tenantId) return [];

  const promos = await prisma.promotion.findMany({
    where: { tenantId, active: true },
    orderBy: { createdAt: 'desc' }
  });
  const now = new Date();
  return promos.map(formatPromotion).filter((p) => isPromotionCurrentlyValid(p, now));
}

function annotateListWithPromotions(list, activePromotions, matchFn) {
  if (!Array.isArray(list) || !activePromotions || activePromotions.length === 0) {
    return (list || []).map((item) => ({
      ...item,
      effectivePrice: item.price,
      discountPct: 0,
      activePromotion: null
    }));
  }

  return list.map((item) => {
    let bestPrice = Number(item.price) || 0;
    let bestPromo = null;

    for (const promo of activePromotions) {
      if (!matchFn(promo, item)) continue;
      const candidate = computePromotionalPrice(item.price, promo);
      if (candidate < bestPrice) {
        bestPrice = candidate;
        bestPromo = promo;
      }
    }

    const base = Number(item.price) || 0;
    const discountPct =
      bestPromo && base > 0 ? Math.round(((base - bestPrice) / base) * 100) : 0;

    return {
      ...item,
      effectivePrice: bestPrice,
      discountPct,
      activePromotion: bestPromo
        ? {
            id: bestPromo.id,
            name: bestPromo.name,
            discountType: bestPromo.discountType,
            discountValue: bestPromo.discountValue,
            endsAt: bestPromo.endsAt
          }
        : null
    };
  });
}

function annotateCatalogWithPromotions(items, activePromotions) {
  return annotateListWithPromotions(items, activePromotions, doesPromotionApplyToProduct);
}

function annotateServicesWithPromotions(services, activePromotions) {
  return annotateListWithPromotions(services, activePromotions, doesPromotionApplyToService);
}

// =========================================================================
// 4. RESPOSTAS RÁPIDAS & GATILHOS AUTOMÁTICOS (CHATWOOT / WHATOMATE PATTERN)
// =========================================================================
async function listQuickReplies(tenantId) {
  return prisma.quickReply.findMany({
    where: { tenantId },
    orderBy: [{ autoTrigger: 'desc' }, { usageCount: 'desc' }, { shortcut: 'asc' }]
  });
}

async function upsertQuickReply(tenantId, data) {
  let shortcut = String(data.shortcut || '').trim().toLowerCase().replace(/\s+/g, '-');
  if (!shortcut) throw new Error('Informe o atalho (ex: /pix ou /endereco).');
  if (!shortcut.startsWith('/')) shortcut = `/${shortcut}`;

  const title = String(data.title || shortcut).trim();
  const content = String(data.content || '').trim();
  if (!content) throw new Error('Informe o texto da resposta rápida.');

  const payload = {
    shortcut,
    title,
    content,
    category: data.category || 'ATENDIMENTO',
    triggerKeywords: data.triggerKeywords ? String(data.triggerKeywords).trim() : null,
    autoTrigger: Boolean(data.autoTrigger),
    triggerHandoff: Boolean(data.triggerHandoff),
    active: data.active !== undefined ? Boolean(data.active) : true
  };

  if (data.id) {
    const owned = await prisma.quickReply.findFirst({
      where: { id: String(data.id), tenantId },
      select: { id: true }
    });
    if (!owned) {
      throw new Error('Resposta rápida não encontrada ou sem permissão para este estabelecimento.');
    }
    return prisma.quickReply.update({
      where: { id: owned.id },
      data: payload
    });
  }

  return prisma.quickReply.upsert({
    where: { tenantId_shortcut: { tenantId, shortcut } },
    update: payload,
    create: { tenantId, ...payload }
  });
}

async function deleteQuickReply(tenantId, id) {
  return prisma.quickReply.deleteMany({
    where: { id, tenantId }
  });
}

function renderQuickReplyVariables(content, tenant, customerName = '') {
  const settings = tenant?.parsedSettings || {};
  const storeInfo = settings.storeInfo || {};
  const address = storeInfo.address || 'Consulte nosso endereço no atendimento';

  return String(content || '')
    .replace(/\{\{cliente\}\}/gi, customerName || 'cliente')
    .replace(/\{\{empresa\}\}/gi, tenant?.name || '')
    .replace(/\{\{endereco\}\}/gi, address)
    .replace(/\{\{site\}\}/gi, storeInfo.website || '')
    .replace(/\{\{instagram\}\}/gi, storeInfo.socialLinks?.instagram || '');
}

async function matchAutoQuickReply(tenant, incomingText, customerName = '', options = {}) {
  if (!tenant?.id || isCrmDisabledForContext(tenant)) return null;
  if (!incomingText || !incomingText.trim()) return null;
  const dryRun = Boolean(options?.dryRun);
  const normalized = incomingText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const replies = await prisma.quickReply.findMany({
    where: { tenantId: tenant.id, active: true, autoTrigger: true }
  });

  for (const qr of replies) {
    if (!qr.triggerKeywords) continue;
    const keywords = qr.triggerKeywords
      .split(',')
      .map((k) =>
        k
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
      )
      .filter((k) => k.length >= 2);

    if (keywords.some((kw) => normalized.includes(kw))) {
      if (!dryRun) {
        await prisma.quickReply
          .update({
            where: { id: qr.id },
            data: { usageCount: { increment: 1 } }
          })
          .catch(() => {});
      }

      return {
        quickReply: qr,
        renderedText: renderQuickReplyVariables(qr.content, tenant, customerName),
        triggerHandoff: Boolean(qr.triggerHandoff),
        ...(dryRun ? { dryRun: true } : {})
      };
    }
  }

  return null;
}

// =========================================================================
// 5. RADAR DE FOLLOW-UP (DESKCOMMCRM PATTERN)
// =========================================================================
async function getFollowUpRadar(tenantId) {
  const sessions = await prisma.chatSession.findMany({
    where: { tenantId },
    orderBy: { lastInteraction: 'desc' },
    take: 50
  });

  const now = Date.now();
  const items = [];

  for (const s of sessions) {
    const lastMsg = await prisma.chatMessage.findFirst({
      where: { tenantId, customerPhone: s.customerPhone },
      orderBy: { createdAt: 'desc' }
    });
    const waitMinutes = Math.max(
      1,
      Math.round((now - new Date(s.lastInteraction).getTime()) / 60000)
    );
    const parsedState = parseJsonSafe(s.stateData, {});
    const sentiment = parsedState?.sentiment || 'NEUTRAL';
    const isSentimentAlert = sentiment === 'URGENT' || sentiment === 'FRUSTRATED';
    const isHandoff = s.state === 'HUMAN_HANDOFF';
    const awaitingReply = lastMsg?.role === 'user';

    if (isSentimentAlert || isHandoff || awaitingReply || waitMinutes >= 60) {
      items.push({
        id: s.id,
        customerPhone: s.customerPhone,
        customerName: s.customerName || s.customerPhone,
        state: s.state,
        sentiment,
        sentimentReason: parsedState?.sentimentReason || null,
        waitMinutes,
        lastMessageRole: lastMsg?.role || null,
        lastMessageText: lastMsg?.content || '',
        lastInteraction: s.lastInteraction,
        priority: isSentimentAlert || isHandoff ? 'URGENT' : awaitingReply ? 'HIGH' : 'FOLLOW_UP',
        reason: isSentimentAlert
          ? parsedState?.sentimentReason ||
            (sentiment === 'URGENT'
              ? 'Alerta Urgente detectado pela IA — atenção imediata'
              : 'Cliente insatisfeito / frustrado — prioridade humana')
          : isHandoff
          ? 'Aguardando atendente humano (IA pausada)'
          : awaitingReply
          ? 'Última mensagem foi do cliente sem retorno'
          : 'Conversa parada — oportunidade de follow-up'
      });
    }
  }

  // Prioriza alertas vermelhos de sentimento primeiro
  items.sort((a, b) => {
    const score = (x) =>
      x.sentiment === 'URGENT'
        ? 4
        : x.sentiment === 'FRUSTRATED'
        ? 3
        : x.priority === 'URGENT'
        ? 2
        : x.priority === 'HIGH'
        ? 1
        : 0;
    return score(b) - score(a);
  });

  return items;
}

// =========================================================================
// 6. RASTREAMENTO DE DEMANDAS (EM CATÁLOGO + SEM CADASTRO)
// =========================================================================
async function recordExistingDemand(tenantId, { itemType = 'PRODUCT', itemName, catalogItemId = null, serviceItemId = null }) {
  const cleanName = String(itemName || '').trim();
  if (!cleanName) return null;

  return prisma.demandTracker.upsert({
    where: {
      tenantId_itemType_itemName: {
        tenantId,
        itemType,
        itemName: cleanName
      }
    },
    update: {
      searchCount: { increment: 1 },
      lastRequested: new Date(),
      ...(catalogItemId ? { catalogItemId } : {}),
      ...(serviceItemId ? { serviceItemId } : {})
    },
    create: {
      tenantId,
      itemType,
      itemName: cleanName,
      catalogItemId,
      serviceItemId,
      searchCount: 1
    }
  });
}

async function recordMissedDemand(tenantId, productName, occurrence = null) {
  const cleanName = String(productName || '').trim();
  if (!cleanName || cleanName.length < 2) return null;

  const existing = await prisma.missedDemand.findUnique({
    where: { tenantId_productName: { tenantId, productName: cleanName } }
  });

  const prevList = existing ? parseJsonSafe(existing.occurrences, []) : [];
  const nextList = Array.isArray(prevList) ? [...prevList] : [];

  if (occurrence && occurrence.customerPhone) {
    nextList.unshift({
      customerPhone: normalizePhone(occurrence.customerPhone),
      customerName: occurrence.customerName || occurrence.customerPhone,
      messageSnippet: String(occurrence.messageSnippet || '').trim() || cleanName,
      requestedAt: new Date().toISOString()
    });
  }

  const trimmed = nextList.slice(0, 15);

  return prisma.missedDemand.upsert({
    where: { tenantId_productName: { tenantId, productName: cleanName } },
    update: {
      searchCount: { increment: 1 },
      lastRequested: new Date(),
      occurrences: JSON.stringify(trimmed)
    },
    create: {
      tenantId,
      itemType: occurrence?.itemType === 'SERVICE' ? 'SERVICE' : 'PRODUCT',
      productName: cleanName,
      searchCount: 1,
      occurrences: JSON.stringify(trimmed)
    }
  });
}

/**
 * Inteligência de Demanda filtrável por escopo (products | services), período (7, 30, 90, all) e busca.
 */
async function getDemandInsights(tenantId, { scope = 'products', days = '30', q = '' } = {}) {
  const normalizedScope = scope === 'services' ? 'services' : 'products';
  const targetItemType = normalizedScope === 'services' ? 'SERVICE' : 'PRODUCT';
  const daysNum = days === 'all' ? null : Math.max(1, Number(days) || 30);
  const cutoffDate = daysNum ? new Date(Date.now() - daysNum * 24 * 60 * 60 * 1000) : null;
  const searchNorm = String(q || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const matchesSearch = (text) => {
    if (!searchNorm) return true;
    const hay = String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return hay.includes(searchNorm);
  };

  const [tenant, existingDemands, missedDemands, catalogItems, serviceItems] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { enabledModules: true } }),
    prisma.demandTracker.findMany({
      where: {
        tenantId,
        ...(cutoffDate ? { lastRequested: { gte: cutoffDate } } : {})
      },
      orderBy: [{ searchCount: 'desc' }, { lastRequested: 'desc' }],
      take: 100
    }),
    prisma.missedDemand.findMany({
      where: {
        tenantId,
        ...(cutoffDate ? { lastRequested: { gte: cutoffDate } } : {})
      },
      orderBy: [{ searchCount: 'desc' }, { lastRequested: 'desc' }],
      take: 100
    }),
    prisma.catalogItem.findMany({ where: { tenantId } }),
    prisma.serviceItem.findMany({ where: { tenantId } })
  ]);

  let enabledModules = [];
  try {
    enabledModules = JSON.parse(tenant?.enabledModules || '[]');
  } catch {
    enabledModules = [];
  }
  const hasStock = enabledModules.includes('stock');
  const hasServices = enabledModules.includes('services');

  const catalogById = new Map(catalogItems.map((c) => [c.id, c]));
  const catalogByName = new Map(catalogItems.map((c) => [c.name.toLowerCase().trim(), c]));
  const serviceById = new Map(serviceItems.map((s) => [s.id, s]));
  const serviceByName = new Map(serviceItems.map((s) => [s.name.toLowerCase().trim(), s]));

  const SERVICE_HINTS = /\b(banho|tosa|consulta|vacina|desentup|limpeza|manutencao|instalacao|revisao|corte|massagem|exame|cirurgia|atendimento|orcamento|visita|hidraulica|eletrica|conserto|reparo)\b/i;

  const popular = existingDemands
    .map((d) => {
      const key = String(d.itemName || '').toLowerCase().trim();
      const matchedCatalog =
        (d.catalogItemId && catalogById.get(d.catalogItemId)) ||
        catalogByName.get(key) ||
        catalogItems.find((c) => c.name.toLowerCase().includes(key) || key.includes(c.name.toLowerCase())) ||
        null;
      const matchedService =
        (d.serviceItemId && serviceById.get(d.serviceItemId)) ||
        serviceByName.get(key) ||
        serviceItems.find((s) => s.name.toLowerCase().includes(key) || key.includes(s.name.toLowerCase())) ||
        null;

      const resolvedType =
        d.itemType === 'SERVICE' || (matchedService && !matchedCatalog)
          ? 'SERVICE'
          : 'PRODUCT';

      if (resolvedType !== targetItemType) return null;

      const matched = resolvedType === 'SERVICE' ? matchedService : matchedCatalog;
      if (!matchesSearch(`${d.itemName} ${matched?.category || ''} ${matched?.code || matched?.sku || ''}`)) {
        return null;
      }

      return {
        id: d.id,
        itemType: resolvedType,
        name: d.itemName,
        searchCount: d.searchCount,
        lastRequested: d.lastRequested,
        imageUrl: matched?.imageUrl || null,
        category: matched?.category || null,
        sku: matched?.code || matched?.sku || null,
        price: matched?.price ?? null,
        inCatalog: true
      };
    })
    .filter(Boolean);

  const opportunities = missedDemands
    .map((m) => {
      let resolvedType = m.itemType || 'PRODUCT';
      if (hasServices && !hasStock) {
        resolvedType = 'SERVICE';
      } else if (hasStock && hasServices && resolvedType === 'PRODUCT') {
        const normName = String(m.productName || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (SERVICE_HINTS.test(normName)) resolvedType = 'SERVICE';
      }

      if (resolvedType !== targetItemType) return null;
      if (!matchesSearch(m.productName)) return null;

      const allOcc = parseJsonSafe(m.occurrences, []);
      const filteredOcc = cutoffDate
        ? allOcc.filter((o) => !o.requestedAt || new Date(o.requestedAt) >= cutoffDate)
        : allOcc;

      return {
        id: m.id,
        itemType: resolvedType,
        name: m.productName,
        searchCount: cutoffDate && filteredOcc.length > 0 ? Math.min(m.searchCount, Math.max(filteredOcc.length, 1)) : m.searchCount,
        totalSearchCount: m.searchCount,
        occurrences: filteredOcc.length > 0 ? filteredOcc : allOcc,
        lastRequested: m.lastRequested,
        inCatalog: false
      };
    })
    .filter(Boolean);

  return {
    scope: normalizedScope,
    days: daysNum || 'all',
    query: q || '',
    popular,
    opportunities,
    summary: {
      popularCount: popular.length,
      popularTotalSearches: popular.reduce((acc, i) => acc + (i.searchCount || 0), 0),
      opportunitiesCount: opportunities.length,
      opportunitiesTotalSearches: opportunities.reduce((acc, i) => acc + (i.searchCount || 0), 0)
    }
  };
}

/**
 * Monta contexto enxuto do cliente cadastrado no CRM (Client / WhatsAppContact)
 * para que a IA reconheça clientes recorrentes, nome e endereço salvo automaticamente.
 */
async function buildCustomerProfileContext(tenantIdOrTenant, customerPhone, options = {}) {
  const contextTenant =
    typeof tenantIdOrTenant === 'object' && tenantIdOrTenant !== null
      ? tenantIdOrTenant
      : options?.tenant;
  if (isCrmDisabledForContext(contextTenant)) return '';
  const tenantId =
    typeof tenantIdOrTenant === 'object' && tenantIdOrTenant !== null
      ? tenantIdOrTenant.id
      : tenantIdOrTenant;
  if (!tenantId || !customerPhone) return '';
  const variants = phoneVariantsBr(customerPhone);
  if (variants.length === 0) return '';

  const [clients, contact] = await Promise.all([
    prisma.client.findMany({
      where: {
        tenantId,
        OR: [{ linkedContactPhone: { in: variants } }, { phone: { in: variants } }]
      },
      select: {
        id: true,
        tradeName: true,
        legalName: true,
        representativeName: true,
        address: true,
        email: true,
        notes: true
      },
      take: 1
    }),
    prisma.whatsAppContact.findFirst({
      where: { tenantId, phone: { in: variants } },
      select: { name: true, pushName: true, tags: true, notes: true }
    })
  ]);

  const client = clients[0] || null;
  if (!client && !contact?.name && !contact?.notes) return '';

  const lines = [];
  const displayName = client?.tradeName || client?.legalName || contact?.name || contact?.pushName || '';
  if (displayName) lines.push(`- Nome cadastrado: ${displayName}`);
  if (client?.representativeName) lines.push(`- Responsável / Contato: ${client.representativeName}`);
  if (client?.address) lines.push(`- Endereço salvo no cadastro: ${client.address}`);
  if (client?.email) lines.push(`- E-mail salvo: ${client.email}`);
  const parsedTags = parseJsonSafe(contact?.tags, []);
  if (Array.isArray(parsedTags) && parsedTags.length > 0) {
    lines.push(`- Etiquetas: ${parsedTags.join(', ')}`);
  }
  const combinedNotes = [client?.notes, contact?.notes].filter(Boolean).join(' | ').trim();
  if (combinedNotes) {
    lines.push(`- Observações internas: ${combinedNotes.slice(0, 220)}`);
  }

  if (lines.length === 0) return '';
  return [
    '=== PERFIL DO CLIENTE RECONHECIDO NO CADASTRO ===',
    ...lines,
    'Use essas informações com naturalidade (ex: cumprimente pelo nome e confirme se o atendimento será no endereço já salvo, sem nunca mencionar "cadastro" ou "banco de dados").'
  ].join('\n');
}

module.exports = {
  getTenantAnalytics,
  getDemandInsights,
  phoneVariantsBr,
  buildCustomerProfileContext,
  listContacts,
  upsertContact,
  toggleContactAiBlock,
  toggleContactAgendaCommand,
  toggleContactPin,
  deleteContact,
  syncContactsFromWhatsApp,
  isPhoneAiBlocked,
  touchContact,
  listPromotions,
  upsertPromotion,
  togglePromotion,
  deletePromotion,
  getActivePromotions,
  annotateCatalogWithPromotions,
  annotateServicesWithPromotions,
  listQuickReplies,
  upsertQuickReply,
  deleteQuickReply,
  matchAutoQuickReply,
  renderQuickReplyVariables,
  getFollowUpRadar,
  recordExistingDemand,
  recordMissedDemand
};
