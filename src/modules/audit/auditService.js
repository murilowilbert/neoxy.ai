/**
 * Serviço de Auditoria Persistente — NEO
 * Registra:
 *  - Quem alterou configurações no painel de admin (com before/after).
 *  - Todas as ações da IA (executadas, bloqueadas ou enviadas para aprovação).
 *  - Decisões de aprovação/rejeição e conversões da triagem em cliente.
 */
const prisma = require('../../database/prisma');
const { logger } = require('../../config');

const MAX_JSON_LEN = 8000;

function safeSerialize(value) {
  if (value === undefined || value === null) return null;
  try {
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    if (raw.length <= MAX_JSON_LEN) return raw;
    return `${raw.slice(0, MAX_JSON_LEN)}...[truncated]`;
  } catch {
    return null;
  }
}

function safeParse(str) {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return str;
  }
}

async function recordAuditLog({
  tenantId = null,
  actorType = 'SYSTEM',
  actorId = null,
  actorEmail = null,
  action,
  entityType,
  entityId = null,
  before = null,
  after = null,
  metadata = null
}) {
  if (!action || !entityType) return null;
  try {
    return await prisma.auditLog.create({
      data: {
        tenantId: tenantId || null,
        actorType: String(actorType || 'SYSTEM').slice(0, 32),
        actorId: actorId ? String(actorId).slice(0, 120) : null,
        actorEmail: actorEmail ? String(actorEmail).slice(0, 160) : null,
        action: String(action).slice(0, 80),
        entityType: String(entityType).slice(0, 80),
        entityId: entityId ? String(entityId).slice(0, 120) : null,
        beforeJson: safeSerialize(before),
        afterJson: safeSerialize(after),
        metadataJson: safeSerialize(metadata)
      }
    });
  } catch (err) {
    logger.warn({ err: err?.message, action, entityType, tenantId }, 'Falha não-bloqueante ao gravar AuditLog');
    return null;
  }
}

async function listAuditLogs({ tenantId = null, action = null, limit = 80 } = {}) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 80));
  const where = {};
  if (tenantId) where.tenantId = String(tenantId);
  if (action) where.action = String(action);

  const rows = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: safeLimit
  });

  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    actorType: row.actorType,
    actorId: row.actorId,
    actorEmail: row.actorEmail,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    before: safeParse(row.beforeJson),
    after: safeParse(row.afterJson),
    metadata: safeParse(row.metadataJson),
    createdAt: row.createdAt
  }));
}

module.exports = {
  recordAuditLog,
  listAuditLogs
};
