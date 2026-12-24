const prisma = require('../../database/prisma');
const realtimeBus = require('../realtime/realtimeBus');

const VALID_CATEGORIES = new Set(['NEWS', 'ALERT', 'MAINTENANCE', 'TIP']);
const VALID_TABS = new Set([
  'overview',
  'inbox',
  'contacts',
  'quickreplies',
  'radar',
  'catalog',
  'catalog_popular',
  'catalog_opportunities',
  'promotions',
  'services',
  'services_popular',
  'services_opportunities',
  'sales',
  'prospecting',
  'appointments',
  'professionals',
  'returns',
  'documents',
  'whatsapp_sync',
  'ai_settings',
  'settings',
  'profile_hours',
  'superadmin'
]);

async function ensureInitialNotifications() {
  const count = await prisma.systemNotification.count();
  if (count > 0) return;

  await prisma.systemNotification.createMany({
    data: [
      {
        title: 'Busca rápida e Central de Notificações no ar',
        message:
          'Use a lupa no topo do menu lateral (ou Ctrl+K) para encontrar qualquer função, configuração ou item do seu painel em segundos.',
        category: 'NEWS',
        targetTenantId: null,
        linkTab: 'overview',
        createdByName: 'Equipe NEO',
        active: true
      },
      {
        title: 'Atendimento WhatsApp ainda mais humanizado',
        message:
          'Aplicamos o novo motor Humanizer nas respostas da IA para deixar a conversa no WhatsApp mais natural, direta e sem cara de robô.',
        category: 'TIP',
        targetTenantId: null,
        linkTab: 'ai_settings',
        createdByName: 'Equipe NEO',
        active: true
      }
    ]
  });
}

async function getVisibleWhereForUser(user, tenantSlug = null) {
  if (user.role === 'SUPER_ADMIN') {
    if (tenantSlug) {
      const target = await prisma.tenant.findUnique({
        where: { slug: String(tenantSlug) },
        select: { id: true }
      });
      if (target) {
        return {
          active: true,
          OR: [{ targetTenantId: null }, { targetTenantId: target.id }]
        };
      }
    }
    return { active: true };
  }

  const memberships = await prisma.tenantMember.findMany({
    where: { userId: user.id },
    include: { tenant: { select: { id: true, slug: true } } }
  });
  const allowedTenantIds = memberships.map((m) => m.tenantId);

  if (tenantSlug) {
    const matched = memberships.find((m) => m.tenant.slug === String(tenantSlug));
    if (matched) {
      return {
        active: true,
        adminOnly: false,
        OR: [{ targetTenantId: null }, { targetTenantId: matched.tenantId }]
      };
    }
  }

  return {
    active: true,
    adminOnly: false,
    OR: [
      { targetTenantId: null },
      ...(allowedTenantIds.length > 0 ? [{ targetTenantId: { in: allowedTenantIds } }] : [])
    ]
  };
}

async function listForUser(user, tenantSlug = null) {
  const where = await getVisibleWhereForUser(user, tenantSlug);

  const [items, reads, tenants] = await Promise.all([
    prisma.systemNotification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 40
    }),
    prisma.notificationRead.findMany({
      where: { userId: user.id },
      select: { notificationId: true, readAt: true }
    }),
    prisma.tenant.findMany({
      select: { id: true, name: true, slug: true }
    })
  ]);

  const readMap = new Map(reads.map((r) => [r.notificationId, r.readAt]));
  const tenantMap = new Map(tenants.map((t) => [t.id, t]));

  const notifications = items.map((n) => {
    const targetTenant = n.targetTenantId ? tenantMap.get(n.targetTenantId) : null;
    const readAt = readMap.get(n.id) || null;
    return {
      id: n.id,
      title: n.title,
      message: n.message,
      category: n.category,
      targetTenantId: n.targetTenantId,
      targetTenantName: n.adminOnly
        ? 'Apenas Super Admin'
        : targetTenant
        ? targetTenant.name
        : 'Todos os clientes',
      targetTenantSlug: targetTenant ? targetTenant.slug : null,
      adminOnly: Boolean(n.adminOnly),
      linkTab: n.linkTab || null,
      createdByName: n.createdByName || 'Admin NEO',
      createdAt: n.createdAt,
      read: Boolean(readAt),
      readAt
    };
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  return { notifications, unreadCount };
}

async function markRead(user, notificationId) {
  const where = await getVisibleWhereForUser(user);
  const existing = await prisma.systemNotification.findFirst({
    where: {
      AND: [{ id: String(notificationId) }, where]
    },
    select: { id: true }
  });

  if (!existing) {
    throw new Error('Notificação não encontrada ou sem permissão.');
  }

  await prisma.notificationRead.upsert({
    where: {
      notificationId_userId: {
        notificationId: existing.id,
        userId: user.id
      }
    },
    update: { readAt: new Date() },
    create: {
      notificationId: existing.id,
      userId: user.id
    }
  });

  return { id: existing.id, read: true };
}

async function markAllRead(user, tenantSlug = null) {
  const { notifications } = await listForUser(user, tenantSlug);
  const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id);

  for (const id of unreadIds) {
    await prisma.notificationRead.upsert({
      where: { notificationId_userId: { notificationId: id, userId: user.id } },
      update: { readAt: new Date() },
      create: { notificationId: id, userId: user.id }
    });
  }

  return { markedCount: unreadIds.length };
}

async function createNotification(adminUser, payload = {}) {
  const title = String(payload.title || '').trim();
  const message = String(payload.message || '').trim();

  if (title.length < 3 || title.length > 120) {
    throw new Error('Informe um título entre 3 e 120 caracteres.');
  }
  if (message.length < 3 || message.length > 1000) {
    throw new Error('Informe a mensagem entre 3 e 1000 caracteres.');
  }

  const rawCategory = String(payload.category || 'NEWS').toUpperCase();
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'NEWS';

  let targetTenantId = null;
  let targetTenantName = 'Todos os clientes';
  let targetTenantSlug = null;

  if (payload.targetTenantSlug && String(payload.targetTenantSlug).trim() !== '' && payload.targetTenantSlug !== 'ALL') {
    const tenant = await prisma.tenant.findUnique({
      where: { slug: String(payload.targetTenantSlug).trim() },
      select: { id: true, name: true, slug: true }
    });
    if (!tenant) {
      throw new Error('Estabelecimento de destino não encontrado.');
    }
    targetTenantId = tenant.id;
    targetTenantName = tenant.name;
    targetTenantSlug = tenant.slug;
  }

  const rawLinkTab = payload.linkTab ? String(payload.linkTab).trim() : '';
  const linkTab = rawLinkTab && VALID_TABS.has(rawLinkTab) ? rawLinkTab : null;

  const created = await prisma.systemNotification.create({
    data: {
      title,
      message,
      category,
      targetTenantId,
      linkTab,
      createdById: adminUser.id,
      createdByName: adminUser.name || 'Admin NEO',
      active: true
    }
  });

  if (targetTenantId) {
    realtimeBus.emitTenantEvent(targetTenantId, 'notifications_updated', { notificationId: created.id });
  } else {
    const allTenants = await prisma.tenant.findMany({ select: { id: true } });
    for (const t of allTenants) {
      realtimeBus.emitTenantEvent(t.id, 'notifications_updated', { notificationId: created.id });
    }
  }

  return {
    id: created.id,
    title: created.title,
    message: created.message,
    category: created.category,
    targetTenantId: created.targetTenantId,
    targetTenantName,
    targetTenantSlug,
    linkTab: created.linkTab,
    createdByName: created.createdByName,
    createdAt: created.createdAt,
    read: false,
    readAt: null
  };
}

async function deleteNotification(notificationId) {
  const deleted = await prisma.systemNotification.deleteMany({
    where: { id: String(notificationId) }
  });
  if (deleted.count === 0) {
    throw new Error('Notificação não encontrada.');
  }
  return { deleted: true };
}

async function createTenantNotification({
  tenantId,
  title,
  message,
  category = 'ALERT',
  linkTab = 'inbox',
  createdByName = 'NEO'
}) {
  if (!tenantId || !title || !message) return null;
  const safeCategory = VALID_CATEGORIES.has(String(category || '').toUpperCase())
    ? String(category).toUpperCase()
    : 'ALERT';
  const safeLinkTab = linkTab && VALID_TABS.has(String(linkTab)) ? String(linkTab) : null;
  const created = await prisma.systemNotification.create({
    data: {
      title: String(title).trim().slice(0, 140),
      message: String(message).trim().slice(0, 600),
      category: safeCategory,
      targetTenantId: tenantId,
      adminOnly: false,
      linkTab: safeLinkTab,
      createdByName: String(createdByName || 'NEO').slice(0, 60),
      active: true
    }
  });
  realtimeBus.emitTenantEvent(tenantId, 'notifications_updated', { notificationId: created.id });
  return created;
}

module.exports = {
  ensureInitialNotifications,
  listForUser,
  markRead,
  markAllRead,
  createNotification,
  createTenantNotification,
  deleteNotification
};
