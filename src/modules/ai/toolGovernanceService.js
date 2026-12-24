/**
 * Governança Central de Ferramentas da IA & Fila de Aprovação — NEO
 *
 * Garante que:
 *  - Ferramenta `OFF` ("Desligada") nunca é enviada ao Gemini e é recusada pelo servidor.
 *  - Módulo desligado bloqueia automaticamente em cascata as ferramentas vinculadas.
 *  - Ferramenta `APPROVAL` ("Com aprovação") nunca executa mutação direta:
 *      cria `PendingAiAction` (deduplicado por payloadHash), notifica o responsável e impede
 *      a IA de confirmar a ação ao cliente antes da aprovação humana.
 *  - `human_handoff` ("Transferir para humano") fica sempre `ON`.
 *  - Todas as alterações administrativas e decisões da IA geram `AuditLog`.
 */
const crypto = require('crypto');
const prisma = require('../../database/prisma');
const tenantService = require('../tenants/tenantService');
const notificationService = require('../notifications/notificationService');
const realtimeBus = require('../realtime/realtimeBus');
const auditService = require('../audit/auditService');
const { logger } = require('../../config');

const AI_TOOL_DEFINITIONS = [
  {
    key: 'manage_appointments',
    label: 'Marcar, remarcar e cancelar',
    description: 'Permite que a IA agende novos serviços, remarque horários ou cancele compromissos na agenda.',
    kind: 'action',
    allowedModes: ['OFF', 'APPROVAL', 'DIRECT'],
    module: 'appointments',
    geminiTools: ['agendar_servico', 'remarcar_agendamento', 'cancelar_agendamento'],
    lockedOn: false
  },
  {
    key: 'send_appointment_confirmation',
    label: 'Enviar confirmação',
    description: 'Permite confirmar compromissos existentes ou disparar pedidos de confirmação no WhatsApp.',
    kind: 'action',
    allowedModes: ['OFF', 'APPROVAL', 'DIRECT'],
    module: 'appointments',
    geminiTools: ['enviar_confirmacao_agendamento', 'confirmar_agendamento'],
    lockedOn: false
  },
  {
    key: 'create_quote',
    label: 'Criar orçamento',
    description: 'Permite criar orçamentos estruturados ou enviar o PDF de orçamento ao cliente.',
    kind: 'action',
    allowedModes: ['OFF', 'APPROVAL', 'DIRECT'],
    module: 'sales',
    geminiTools: ['criar_orcamento', 'enviar_orcamento_pdf'],
    lockedOn: false
  },
  {
    key: 'create_sale',
    label: 'Criar venda',
    description: 'Permite finalizar/registrar vendas a partir de um orçamento ou pedido direto.',
    kind: 'action',
    allowedModes: ['OFF', 'APPROVAL', 'DIRECT'],
    module: 'sales',
    geminiTools: ['criar_venda'],
    lockedOn: false
  },
  {
    key: 'send_billing',
    label: 'Enviar cobrança',
    description: 'Permite disparar cobranças, boletos e notas fiscais ao cliente.',
    kind: 'action',
    allowedModes: ['OFF', 'APPROVAL', 'DIRECT'],
    module: 'documents',
    geminiTools: ['enviar_cobranca', 'enviar_documentos_cobranca'],
    lockedOn: false
  },
  {
    key: 'query_catalog_prices',
    label: 'Consultar serviços, produtos e preços',
    description: 'Consulta valores, estoque, serviços, cobranças e orçamentos do próprio cliente (somente leitura).',
    kind: 'query',
    allowedModes: ['ON', 'OFF'],
    modulesAny: ['services', 'stock', 'sales', 'documents'],
    geminiTools: ['listar_servicos_e_duracoes', 'consultar_catalogo_estoque', 'consultar_cobrancas_e_orcamentos'],
    lockedOn: false
  },
  {
    key: 'query_availability',
    label: 'Consultar horários livres e dias cheios',
    description: 'Verifica horários vagos, ocupação, feriados e agendamentos ativos (somente leitura).',
    kind: 'query',
    allowedModes: ['ON', 'OFF'],
    module: 'appointments',
    geminiTools: ['verificar_disponibilidade_dia', 'buscar_proximos_dias_disponiveis', 'listar_agendamentos_cliente'],
    lockedOn: false
  },
  {
    key: 'human_handoff',
    label: 'Transferir para humano',
    description: 'Permite encaminhar o atendimento para um atendente real sempre que necessário.',
    kind: 'locked',
    allowedModes: ['ON'],
    module: null,
    geminiTools: ['transferir_para_humano'],
    lockedOn: true
  }
];

const TOOL_DEF_BY_KEY = new Map(AI_TOOL_DEFINITIONS.map((d) => [d.key, d]));
const GEMINI_TOOL_TO_KEY = new Map();
for (const def of AI_TOOL_DEFINITIONS) {
  for (const gTool of def.geminiTools) {
    GEMINI_TOOL_TO_KEY.set(gTool, def.key);
  }
}

const AI_TOOL_PRESETS = {
  owner_controls_agenda: {
    key: 'owner_controls_agenda',
    label: 'Dono controla a agenda',
    description:
      'A IA nunca agenda nem sugere horários. Faz apenas triagem, confirma os dados anotados e encaminha para a equipe.',
    policies: {
      manage_appointments: 'OFF',
      send_appointment_confirmation: 'OFF',
      create_quote: 'APPROVAL',
      create_sale: 'OFF',
      send_billing: 'APPROVAL',
      query_catalog_prices: 'ON',
      query_availability: 'OFF',
      human_handoff: 'ON'
    }
  },
  clinic_direct_booking: {
    key: 'clinic_direct_booking',
    label: 'Clínica com marcação direta',
    description:
      'A IA consulta horários livres, agenda e envia confirmações diretamente, mantendo orçamentos/vendas/cobranças sob aprovação.',
    policies: {
      manage_appointments: 'DIRECT',
      send_appointment_confirmation: 'DIRECT',
      create_quote: 'APPROVAL',
      create_sale: 'APPROVAL',
      send_billing: 'APPROVAL',
      query_catalog_prices: 'ON',
      query_availability: 'ON',
      human_handoff: 'ON'
    }
  }
};

// Matriz canônica de cascata módulo -> ferramentas da IA governadas
const MODULE_TO_TOOL_KEYS = {
  appointments: ['manage_appointments', 'send_appointment_confirmation', 'query_availability'],
  sales: ['create_quote', 'create_sale'],
  documents: ['send_billing'],
  services: ['query_catalog_prices'],
  stock: ['query_catalog_prices'],
  web_links: [],
  crm: [],
  prospecting: []
};

function getToolKeyForGeminiTool(geminiToolName) {
  return GEMINI_TOOL_TO_KEY.get(String(geminiToolName || '')) || null;
}

function getTenantEnabledModules(tenant) {
  if (Array.isArray(tenant?.parsedModules)) return tenant.parsedModules;
  if (Array.isArray(tenant?.enabledModules)) return tenant.enabledModules;
  if (typeof tenant?.enabledModules === 'string') {
    try {
      const parsed = JSON.parse(tenant.enabledModules);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function getTenantSettingsObj(tenant) {
  if (tenant?.parsedSettings && typeof tenant.parsedSettings === 'object' && !Array.isArray(tenant.parsedSettings)) {
    return tenant.parsedSettings;
  }
  if (tenant?.settings && typeof tenant.settings === 'object' && !Array.isArray(tenant.settings)) {
    return tenant.settings;
  }
  if (typeof tenant?.settings === 'string') {
    try {
      const parsed = JSON.parse(tenant.settings);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function getModuleDependencyStatus(tenant, def) {
  if (def.lockedOn) {
    return { enabled: true, requiredModule: null, reason: null };
  }
  const mods = getTenantEnabledModules(tenant);
  if (def.module) {
    const enabled = mods.includes(def.module);
    return {
      enabled,
      requiredModule: def.module,
      reason: enabled ? null : `Bloqueado em cascata porque o módulo "${def.module}" está desativado.`
    };
  }
  if (Array.isArray(def.modulesAny) && def.modulesAny.length > 0) {
    const enabled = def.modulesAny.some((m) => mods.includes(m));
    return {
      enabled,
      requiredModule: def.modulesAny.join(' / '),
      reason: enabled
        ? null
        : `Bloqueado em cascata porque nenhum módulo vinculado (${def.modulesAny.join(', ')}) está ativo.`
    };
  }
  return { enabled: true, requiredModule: null, reason: null };
}

function resolveStoredToolPolicies(tenant) {
  const settingsObj = getTenantSettingsObj(tenant);
  const raw = settingsObj?.aiToolPolicies;
  const legacySelfBook = Boolean(settingsObj?.agendaFeatures?.clientSelfBooking);
  const base = legacySelfBook
    ? { ...AI_TOOL_PRESETS.clinic_direct_booking.policies }
    : { ...AI_TOOL_PRESETS.owner_controls_agenda.policies };

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const normalized = { ...base };
  for (const def of AI_TOOL_DEFINITIONS) {
    if (def.lockedOn) {
      normalized[def.key] = 'ON';
      continue;
    }
    const candidate = String(raw[def.key] || '').toUpperCase().trim();
    if (def.allowedModes.includes(candidate)) {
      normalized[def.key] = candidate;
    }
  }
  normalized.human_handoff = 'ON';
  return normalized;
}

function resolveEffectiveToolPolicies(tenant) {
  const stored = resolveStoredToolPolicies(tenant);
  const effective = {};
  const details = {};

  for (const def of AI_TOOL_DEFINITIONS) {
    const dep = getModuleDependencyStatus(tenant, def);
    const storedMode = def.lockedOn ? 'ON' : stored[def.key];
    const blockedByModule = !def.lockedOn && !dep.enabled;
    const effectiveMode = def.lockedOn ? 'ON' : blockedByModule ? 'OFF' : storedMode;
    effective[def.key] = effectiveMode;
    details[def.key] = {
      ...def,
      storedMode,
      effectiveMode,
      blockedByModule,
      blockedReason: blockedByModule ? dep.reason : null,
      requiredModule: dep.requiredModule
    };
  }

  return { stored, effective, details };
}

function getEffectiveModeForToolKey(tenant, toolKey) {
  const { effective } = resolveEffectiveToolPolicies(tenant);
  return effective[toolKey] || 'OFF';
}

function getEffectiveModeForGeminiTool(tenant, geminiToolName) {
  const toolKey = getToolKeyForGeminiTool(geminiToolName);
  if (!toolKey) return 'ON'; // Ferramentas contextuais (ex: classificar_lead_prospeccao) têm guarda própria
  return getEffectiveModeForToolKey(tenant, toolKey);
}

function validateToolPolicyPatch(rawPolicies) {
  if (!rawPolicies || typeof rawPolicies !== 'object' || Array.isArray(rawPolicies)) {
    throw new Error('Políticas de ferramentas inválidas.');
  }
  const clean = {};
  for (const [key, value] of Object.entries(rawPolicies)) {
    const def = TOOL_DEF_BY_KEY.get(key);
    if (!def) continue;
    const mode = String(value || '').toUpperCase().trim();
    if (def.lockedOn && mode !== 'ON') {
      throw new Error('A ferramenta "Transferir para humano" deve permanecer sempre ligada.');
    }
    if (!def.allowedModes.includes(mode)) {
      throw new Error(`Modo "${mode}" inválido para a ferramenta "${def.label}".`);
    }
    clean[key] = mode;
  }
  return clean;
}

async function updateTenantToolPolicies(slug, { preset = null, policies = null } = {}, actor = null) {
  const tenant = await tenantService.getTenantBySlug(slug);
  if (!tenant) {
    throw new Error('Estabelecimento não encontrado.');
  }

  const before = resolveStoredToolPolicies(tenant);
  let nextPolicies = { ...before };
  let appliedPreset = null;

  if (preset) {
    const presetObj = AI_TOOL_PRESETS[String(preset)];
    if (!presetObj) {
      throw new Error(`Modelo "${preset}" não encontrado.`);
    }
    nextPolicies = { ...presetObj.policies };
    appliedPreset = presetObj.key;
  }

  if (policies) {
    const validated = validateToolPolicyPatch(policies);
    nextPolicies = { ...nextPolicies, ...validated };
  }

  nextPolicies.human_handoff = 'ON';

  const currentAgenda = tenant.parsedSettings?.agendaFeatures || {};
  const nextAgenda = {
    ...currentAgenda,
    clientSelfBooking: nextPolicies.manage_appointments === 'DIRECT',
    autoConfirmation:
      nextPolicies.send_appointment_confirmation === 'OFF'
        ? false
        : currentAgenda.autoConfirmation !== false
  };

  const updatedTenant = await tenantService.updateTenantSettings(slug, {
    aiToolPolicies: nextPolicies,
    agendaFeatures: nextAgenda
  });

  await auditService.recordAuditLog({
    tenantId: updatedTenant.id,
    actorType: actor?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
    actorId: actor?.id || null,
    actorEmail: actor?.email || null,
    action: appliedPreset ? 'ADMIN_APPLY_PRESET' : 'ADMIN_UPDATE_AI_TOOLS',
    entityType: 'TenantSettings',
    entityId: updatedTenant.id,
    before,
    after: nextPolicies,
    metadata: appliedPreset ? { preset: appliedPreset, tenantSlug: slug } : { tenantSlug: slug }
  });

  realtimeBus.emitTenantEvent(updatedTenant.id, 'data_updated', { aiToolsUpdated: true });

  const resolved = resolveEffectiveToolPolicies(updatedTenant);
  return {
    tenant: updatedTenant,
    policies: resolved.stored,
    effectivePolicies: resolved.effective,
    details: resolved.details,
    presets: AI_TOOL_PRESETS
  };
}

function computePayloadHash({ tenantId, customerPhone, toolKey, payload }) {
  const canonical = JSON.stringify({
    tenantId: String(tenantId || ''),
    customerPhone: String(customerPhone || '').replace(/\D/g, ''),
    toolKey: String(toolKey || ''),
    payload: payload || {}
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

async function createPendingAiAction(tenant, { customerPhone, customerName = null, toolKey, actionTitle, payload = {} }) {
  if (!tenant?.id || !toolKey) {
    throw new Error('Dados insuficientes para registrar pedido de aprovação.');
  }

  const payloadHash = computePayloadHash({ tenantId: tenant.id, customerPhone, toolKey, payload });
  const windowStart = new Date(Date.now() - 15 * 60 * 1000);

  const existing = await prisma.pendingAiAction.findFirst({
    where: {
      tenantId: tenant.id,
      payloadHash,
      status: 'PENDING',
      createdAt: { gte: windowStart }
    },
    orderBy: { createdAt: 'desc' }
  });

  if (existing) {
    return { action: existing, deduplicated: true };
  }

  const title = String(actionTitle || TOOL_DEF_BY_KEY.get(toolKey)?.label || toolKey).slice(0, 140);
  const created = await prisma.pendingAiAction.create({
    data: {
      tenantId: tenant.id,
      customerPhone: String(customerPhone || '').replace(/\D/g, '') || String(customerPhone || ''),
      customerName: customerName ? String(customerName).slice(0, 120) : null,
      toolKey: String(toolKey),
      actionTitle: title,
      payloadHash,
      payloadJson: JSON.stringify(payload || {}),
      status: 'PENDING'
    }
  });

  await notificationService
    .createTenantNotification({
      tenantId: tenant.id,
      title: `Aprovação pendente: ${title}`,
      message: `${customerName || customerPhone} solicitou uma ação pela IA que aguarda sua aprovação antes de ser confirmada.`,
      category: 'ALERT',
      linkTab: 'inbox',
      createdByName: 'IA NEO'
    })
    .catch(() => {});

  await auditService.recordAuditLog({
    tenantId: tenant.id,
    actorType: 'AI_AGENT',
    action: 'AI_APPROVAL_REQUESTED',
    entityType: 'PendingAiAction',
    entityId: created.id,
    after: { toolKey, customerPhone, customerName, payload },
    metadata: { actionTitle: title }
  });

  realtimeBus.emitTenantEvent(tenant.id, 'ai_approvals_updated', { actionId: created.id, status: 'PENDING' });
  return { action: created, deduplicated: false };
}

async function listPendingAiActions(tenantId, { status = 'PENDING', limit = 50 } = {}) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const where = { tenantId };
  if (status && status !== 'ALL') {
    where.status = String(status).toUpperCase();
  }
  const rows = await prisma.pendingAiAction.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: safeLimit
  });
  return rows.map((r) => {
    let payload = {};
    let result = null;
    try { payload = JSON.parse(r.payloadJson || '{}'); } catch {}
    try { result = r.resultJson ? JSON.parse(r.resultJson) : null; } catch {}
    return { ...r, payload, result };
  });
}

async function executeApprovedPayload(tenant, action, payload) {
  const agendaService = require('../business/agendaService');
  const salesService = require('../business/salesService');
  const billingService = require('../business/billingService');
  const evolutionClient = require('../whatsapp/evolutionClient');
  const whatsappSyncService = require('../whatsapp/whatsappSyncService');

  const connectedWa = await prisma.tenantWhatsAppSession.findFirst({
    where: { tenantId: tenant.id, status: 'CONNECTED' },
    orderBy: { updatedAt: 'desc' }
  });
  const instanceName = connectedWa?.instanceName || null;
  const overrideCfg = whatsappSyncService.getOverrideCfg(tenant);

  let dbResult = null;
  let notifyText = '';

  if (action.toolKey === 'manage_appointments') {
    const subAction = String(payload.subAction || 'book').toLowerCase();
    if (subAction === 'book') {
      const av = await agendaService.getDayAvailability(tenant, payload.date, {
        durationMinutes: Number(payload.durationMinutes) || 60
      });
      if (av?.isClosed || av?.isFull) {
        const err = new Error('O horário solicitado não está mais disponível na agenda.');
        err.code = 'SLOT_UNAVAILABLE';
        err.statusCode = 409;
        throw err;
      }
      const booked = await agendaService.createBotBookedAppointment({
        tenant,
        customerPhone: action.customerPhone,
        customerName: payload.customerName || action.customerName || action.customerPhone,
        booking: {
          customerName: payload.customerName || action.customerName || action.customerPhone,
          serviceName: payload.serviceName || 'Atendimento',
          date: payload.date,
          time: payload.time,
          durationMinutes: payload.durationMinutes,
          address: payload.address || '',
          notes: payload.notes || ''
        },
        source: 'AI_APPROVED',
        allowStaffOverride: true
      });
      if (!booked?.created && booked?.conflict) {
        const err = new Error('O horário solicitado já foi ocupado por outro compromisso.');
        err.code = 'SLOT_UNAVAILABLE';
        err.statusCode = 409;
        throw err;
      }
      dbResult = booked;
      notifyText = `Seu horário foi confirmado pela equipe para ${payload.date} às ${payload.time}.`;
    } else if (subAction === 'cancel') {
      const cancelled = await agendaService.cancelAppointmentByCustomerAi({
        tenant,
        customerPhone: action.customerPhone,
        appointmentId: payload.appointmentId || null,
        reason: payload.reason || 'Cancelamento aprovado pela equipe'
      });
      dbResult = cancelled;
      notifyText = 'Seu pedido de cancelamento foi aprovado e atualizado na agenda.';
    } else if (subAction === 'reschedule') {
      const resch = await agendaService.rescheduleAppointmentByCustomerAi({
        tenant,
        customerPhone: action.customerPhone,
        appointmentId: payload.appointmentId || null,
        newDate: payload.newDate || payload.date,
        newTime: payload.newTime || payload.time,
        reason: payload.reason || 'Remarcação aprovada pela equipe'
      });
      if (resch?.conflict || (!resch?.updated && resch?.reason === 'slot_conflict')) {
        const err = new Error('O novo horário solicitado não está mais disponível.');
        err.code = 'SLOT_UNAVAILABLE';
        err.statusCode = 409;
        throw err;
      }
      dbResult = resch;
      notifyText = `Sua remarcação foi aprovada para ${payload.newDate || payload.date} às ${payload.newTime || payload.time}.`;
    }
  } else if (action.toolKey === 'send_appointment_confirmation') {
    dbResult = await agendaService.sendAppointmentConfirmation(tenant, payload.appointmentId, instanceName);
    notifyText = ''; // já enviado pelo serviço
  } else if (action.toolKey === 'create_quote') {
    dbResult = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
      customerName: payload.customerName || action.customerName || action.customerPhone,
      customerPhone: action.customerPhone,
      customerDocument: payload.customerDocument || '',
      customerEmail: payload.customerEmail || '',
      addressStreet: payload.address || '',
      selectedServices: Array.isArray(payload.services) ? payload.services : [],
      notes: payload.notes || 'Orçamento criado após aprovação da equipe.',
      status: 'IN_PROGRESS',
      customFieldsData: payload.customFieldsData || {}
    });
    notifyText = `A equipe analisou e criou seu orçamento (${dbResult?.code || 'novo'}). Logo enviamos os detalhes!`;
  } else if (action.toolKey === 'create_sale') {
    if (payload.quoteId) {
      dbResult = await salesService.updateSalesQuoteStatus(tenant.id, payload.quoteId, 'FINALIZED');
    } else {
      dbResult = await salesService.createOrUpdateSalesQuote(tenant.id, tenant, {
        customerName: payload.customerName || action.customerName || action.customerPhone,
        customerPhone: action.customerPhone,
        selectedServices: Array.isArray(payload.services) ? payload.services : [],
        totalAmount: payload.amount ?? null,
        paymentMethod: payload.paymentMethod || 'TO_DEFINE',
        notes: payload.notes || 'Venda registrada após aprovação da equipe.',
        status: 'FINALIZED'
      });
    }
    notifyText = `Seu pedido foi aprovado pela equipe (${dbResult?.code || 'venda confirmada'}).`;
  } else if (action.toolKey === 'send_billing') {
    dbResult = await billingService.sendOwnedBillingAttachmentsForCustomer(tenant, action.customerPhone, {
      billingId: payload.billingId || '',
      query: payload.query || '',
      amount: payload.amount ?? null,
      cpfCnpj: payload.cpfCnpj || '',
      channel: payload.channel || 'whatsapp',
      instanceName,
      overrideCfg
    });
    notifyText = ''; // já enviado pelo serviço
  }

  let sendError = null;
  if (notifyText && instanceName && action.customerPhone) {
    try {
      const sent = await evolutionClient.sendTextMessage(instanceName, action.customerPhone, notifyText, null, overrideCfg, {
        delay: 800
      });
      if (!sent) sendError = 'WhatsApp não retornou confirmação de entrega.';
    } catch (err) {
      sendError = err?.message || 'Falha ao enviar aviso no WhatsApp.';
    }
  }

  return { dbResult, sendError };
}

async function approvePendingAiAction(tenant, actionId, reviewer = null) {
  // Transição atômica: evita execução dupla em cliques simultâneos
  const claim = await prisma.pendingAiAction.updateMany({
    where: { id: actionId, tenantId: tenant.id, status: 'PENDING' },
    data: {
      status: 'APPROVED',
      reviewedByUserId: reviewer?.id || null,
      reviewedByEmail: reviewer?.email || null,
      reviewedAt: new Date()
    }
  });
  if (claim.count === 0) {
    const err = new Error('Pedido de aprovação não encontrado ou já processado.');
    err.statusCode = 409;
    throw err;
  }

  const action = await prisma.pendingAiAction.findFirst({ where: { id: actionId, tenantId: tenant.id } });
  let payload = {};
  try { payload = JSON.parse(action.payloadJson || '{}'); } catch {}

  try {
    const { dbResult, sendError } = await executeApprovedPayload(tenant, action, payload);
    const finalStatus = sendError ? 'EXECUTED_WITH_SEND_ERROR' : 'EXECUTED';
    const updated = await prisma.pendingAiAction.update({
      where: { id: action.id },
      data: {
        status: finalStatus,
        resultJson: JSON.stringify({ ok: true, dbResult, sendError })
      }
    });

    await auditService.recordAuditLog({
      tenantId: tenant.id,
      actorType: reviewer?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
      actorId: reviewer?.id || null,
      actorEmail: reviewer?.email || null,
      action: sendError ? 'APPROVAL_EXECUTION_FAILED' : 'APPROVAL_APPROVED',
      entityType: 'PendingAiAction',
      entityId: action.id,
      after: { status: finalStatus, toolKey: action.toolKey, sendError }
    });

    if (sendError) {
      await notificationService
        .createTenantNotification({
          tenantId: tenant.id,
          title: `Aprovado com falha de envio: ${action.actionTitle}`,
          message: `O registro foi salvo, mas falhou ao avisar ${action.customerName || action.customerPhone}: ${sendError}`,
          category: 'ALERT',
          linkTab: 'inbox',
          createdByName: 'NEO'
        })
        .catch(() => {});
    }

    realtimeBus.emitTenantEvent(tenant.id, 'ai_approvals_updated', { actionId: action.id, status: finalStatus });
    realtimeBus.emitTenantEvent(tenant.id, 'data_updated', { actionId: action.id });
    return { action: updated, dbResult, sendError };
  } catch (err) {
    logger.warn({ err: err?.message, actionId: action.id, tenantId: tenant.id }, 'Falha ao executar ação aprovada');
    const updated = await prisma.pendingAiAction.update({
      where: { id: action.id },
      data: {
        status: 'FAILED',
        resultJson: JSON.stringify({
          ok: false,
          reason: err?.code === 'SLOT_UNAVAILABLE' ? 'slot_no_longer_available' : 'execution_error',
          error: err?.message || 'Erro ao executar ação.'
        })
      }
    });

    await auditService.recordAuditLog({
      tenantId: tenant.id,
      actorType: reviewer?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
      actorId: reviewer?.id || null,
      actorEmail: reviewer?.email || null,
      action: 'APPROVAL_EXECUTION_FAILED',
      entityType: 'PendingAiAction',
      entityId: action.id,
      after: { status: 'FAILED', error: err?.message }
    });

    realtimeBus.emitTenantEvent(tenant.id, 'ai_approvals_updated', { actionId: action.id, status: 'FAILED' });
    const outErr = new Error(err?.message || 'Erro ao executar ação aprovada.');
    outErr.statusCode = err?.statusCode || 400;
    outErr.action = updated;
    throw outErr;
  }
}

async function rejectPendingAiAction(tenant, actionId, reviewer = null, reason = '') {
  const claim = await prisma.pendingAiAction.updateMany({
    where: { id: actionId, tenantId: tenant.id, status: 'PENDING' },
    data: {
      status: 'REJECTED',
      reviewedByUserId: reviewer?.id || null,
      reviewedByEmail: reviewer?.email || null,
      reviewedAt: new Date(),
      resultJson: JSON.stringify({ rejected: true, reason: String(reason || 'Recusado pelo responsável.').slice(0, 300) })
    }
  });
  if (claim.count === 0) {
    const err = new Error('Pedido de aprovação não encontrado ou já processado.');
    err.statusCode = 409;
    throw err;
  }
  const updated = await prisma.pendingAiAction.findFirst({ where: { id: actionId, tenantId: tenant.id } });
  await auditService.recordAuditLog({
    tenantId: tenant.id,
    actorType: reviewer?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
    actorId: reviewer?.id || null,
    actorEmail: reviewer?.email || null,
    action: 'APPROVAL_REJECTED',
    entityType: 'PendingAiAction',
    entityId: actionId,
    after: { status: 'REJECTED', reason }
  });
  realtimeBus.emitTenantEvent(tenant.id, 'ai_approvals_updated', { actionId, status: 'REJECTED' });
  return { action: updated };
}

module.exports = {
  AI_TOOL_DEFINITIONS,
  AI_TOOL_PRESETS,
  MODULE_TO_TOOL_KEYS,
  getToolKeyForGeminiTool,
  resolveStoredToolPolicies,
  resolveEffectiveToolPolicies,
  getEffectiveModeForToolKey,
  getEffectiveModeForGeminiTool,
  validateToolPolicyPatch,
  updateTenantToolPolicies,
  createPendingAiAction,
  listPendingAiActions,
  approvePendingAiAction,
  rejectPendingAiAction
};
