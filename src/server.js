const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { port, logger } = require('./config');
const webhookController = require('./modules/whatsapp/webhookController');
const whatsappSyncService = require('./modules/whatsapp/whatsappSyncService');
const tenantService = require('./modules/tenants/tenantService');
const messageQueueService = require('./modules/queue/messageQueueService');
const authService = require('./modules/auth/authService');
const superAdminService = require('./modules/auth/superAdminService');
const auditService = require('./modules/audit/auditService');
const toolGovernanceService = require('./modules/ai/toolGovernanceService');
const aiBehaviorService = require('./modules/ai/aiBehaviorService');
const triageReportService = require('./modules/business/triageReportService');
const {
  requireAuth,
  requireSuperAdmin,
  requireTenantAccess,
  requireModule,
  enforceQuoteOnlyGuard,
  requireTenantOwnerOrAdmin
} = require('./modules/auth/authMiddleware');
const businessModuleService = require('./modules/business/businessModuleService');
const billingService = require('./modules/business/billingService');
const salesService = require('./modules/business/salesService');
const prospectingService = require('./modules/prospecting/prospectingService');
const gosomClient = require('./modules/prospecting/gosomClient');
const { loadTenantLogoBuffer } = require('./modules/business/salesPdfGenerator');
const attachmentPreviewService = require('./modules/business/attachmentPreviewService');
const lookupService = require('./modules/business/lookupService');
const crmExtensionsService = require('./modules/business/crmExtensionsService');
const agendaService = require('./modules/business/agendaService');
const linkHubService = require('./modules/business/linkHubService');
const holidaysService = require('./modules/business/holidaysService');
const notificationService = require('./modules/notifications/notificationService');
const leadNotificationService = require('./modules/notifications/leadNotificationService');
const realtimeBus = require('./modules/realtime/realtimeBus');
const {
  securityHeaders,
  buildCorsOptions,
  createRateLimiter,
  createLoginBruteForceGuard,
  validateLoginPayload,
  sanitizeRequestPayload,
  protectErrorResponses,
  globalErrorHandler,
  validateMediaUpload,
  validateQuoteAttachmentUpload,
  timingSafeEqualStr
} = require('./middleware/security');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(securityHeaders);
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: '25mb' }));
app.use(express.text({ type: 'text/plain', limit: '64kb' }));
app.use(sanitizeRequestPayload);
app.use(protectErrorResponses);

const loginBruteForceGuard = createLoginBruteForceGuard({
  windowMs: 15 * 60 * 1000,
  maxFailedPerAccount: 5,
  maxFailedPerIp: 25,
  message: 'Muitas tentativas incorretas de login. Aguarde 15 minutos e tente novamente.'
});

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Muitas tentativas de autenticação. Aguarde alguns minutos e tente novamente.'
});

const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyPrefix: 'api'
});

const chatSimRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 40,
  keyPrefix: 'test-chat',
  message: 'Limite de testes de chat por minuto atingido. Aguarde instantes.'
});

const publicLeadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'public-leads',
  message: 'Muitas solicitações enviadas em pouco tempo. Aguarde alguns minutos.'
});

const prospectSearchRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyPrefix: 'prospect-search',
  message: 'Limite de buscas de prospecção atingido. Aguarde alguns minutos.'
});

const webhookRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 3000,
  keyPrefix: 'wa-webhook',
  message: 'Muitas requisições de webhook simultâneas.'
});

// Rota de Webhook Evolution API montada ANTES de /api/ rate limiter geral (nunca recebe 429 sob carga multi-tenant)
app.post('/api/webhooks/whatsapp', webhookRateLimiter, (req, res) => {
  webhookController.handleEvolutionWebhook(req, res);
});

// Stream Server-Sent Events (SSE) em tempo real para o painel (protegido via JWT + Anti-IDOR)
app.get(
  '/api/tenants/:slug/events',
  (req, res, next) => {
    if (!req.headers.authorization && typeof req.query?.token === 'string' && req.query.token.trim()) {
      req.headers.authorization = `Bearer ${req.query.token.trim()}`;
    }
    next();
  },
  requireAuth,
  requireTenantAccess,
  (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, tenantId: req.tenant.id })}\n\n`);

    const unsubscribe = realtimeBus.subscribeTenantEvents(req.tenant.id, (evt) => {
      try {
        res.write(`data: ${JSON.stringify(evt)}\n\n`);
      } catch {
        // Ignora erro de stream já fechado
      }
    });

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        // Ignora
      }
    }, 25000);
    if (typeof heartbeat.unref === 'function') heartbeat.unref();

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  }
);

app.use('/api/', apiRateLimiter);

// =========================================================================
// 1. HEALTH & WEBHOOKS PÚBLICOS
// =========================================================================
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    platform: 'Neoxy.ai SaaS Platform',
    version: '2.0.0',
    redis: redisClient.isRedisReady() ? 'connected' : 'memory-fallback',
    timestamp: new Date().toISOString()
  });
});

// =========================================================================
// 2. AUTENTICAÇÃO & ONBOARDING DE EMPRESAS
// =========================================================================
app.post('/api/auth/login', validateLoginPayload, loginBruteForceGuard.middleware, async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await authService.login(email, password);
    loginBruteForceGuard.recordSuccess(req, email);
    res.json({ success: true, ...result });
  } catch (err) {
    loginBruteForceGuard.recordFailure(req, req.body?.email);
    res.status(401).json({ success: false, error: 'E-mail ou senha inválidos.' });
  }
});

app.post('/api/auth/register', authRateLimiter, async (req, res) => {
  try {
    const { userName, email, password, companyName, slug, segment, businessType } = req.body;
    if (!userName || !email || !password || !companyName) {
      return res.status(400).json({
        success: false,
        error: 'Preencha todos os campos obrigatórios (nome, e-mail, senha e nome da empresa).'
      });
    }
    const result = await authService.registerCompany({
      userName,
      email,
      password,
      companyName,
      slug,
      segment,
      businessType
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/auth/me', requireAuth, async (req, res) => {
  try {
    const session = await authService.getCurrentSession(req.user.id);
    res.json({ success: true, ...session });
  } catch (err) {
    res.status(401).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 3. ROTAS DE ESTABELECIMENTOS (TENANTS) & CONFIGURAÇÕES (PROTEGIDAS ANTI-IDOR)
// =========================================================================
// Portal público leve de branding para /orcamento/:slug (não expõe dados sensíveis)
app.get('/api/public/tenants/:slug/quote-portal', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) {
      return res.status(400).json({ success: false, error: 'Identificador inválido.' });
    }
    const tenant = await tenantService.getTenantBySlug(slug);
    if (!tenant || tenant.active === false) {
      return res.status(404).json({ success: false, error: 'Estabelecimento não encontrado.' });
    }
    const storeLogoUrl = tenant.parsedSettings?.storeInfo?.logoUrl || null;
    const localLogoPath = path.join(__dirname, 'assets', 'tenants', slug, 'logo.png');
    const hasLocalLogo = fs.existsSync(localLogoPath);
    const resolvedLogo = storeLogoUrl || (hasLocalLogo ? `/api/public/tenants/${slug}/logo.png` : null);
    const portalData = {
      slug: tenant.slug,
      name: tenant.name,
      hasLogo: Boolean(resolvedLogo),
      logoUrl: resolvedLogo,
      salesEnabled: Array.isArray(tenant.parsedModules) && tenant.parsedModules.includes('sales')
    };
    res.json({
      success: true,
      tenant: portalData,
      portal: portalData
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/public/tenants/:slug/logo.png', async (req, res) => {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return res.status(400).end();
  try {
    const tenant = await tenantService.getTenantBySlug(slug);
    if (tenant) {
      const storeInfo = tenant.parsedSettings?.storeInfo || {};
      const logoAsset = await loadTenantLogoBuffer(tenant, storeInfo).catch(() => null);
      if (logoAsset?.buffer && logoAsset.buffer.length > 0) {
        const mime = String(logoAsset.mimeType || 'image/png').toLowerCase();
        const safeMime =
          mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/png'
            ? mime
            : 'image/png';
        res.setHeader('Content-Type', safeMime);
        res.setHeader('Cache-Control', 'public, max-age=3600');
        return res.send(logoAsset.buffer);
      }
    }
  } catch {
    // fallback para arquivo local abaixo
  }
  const localLogoPath = path.join(__dirname, 'assets', 'tenants', slug, 'logo.png');
  if (!fs.existsSync(localLogoPath)) return res.status(404).end();
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.sendFile(localLogoPath);
});

// Bloqueio centralizado anti-escalação para usuários com papel QUOTE_ONLY
app.use('/api/tenants/:slug', requireAuth, requireTenantAccess, enforceQuoteOnlyGuard);

app.get('/api/tenants', requireAuth, async (req, res) => {
  try {
    let tenants = [];
    if (req.user.role === 'SUPER_ADMIN') {
      tenants = await tenantService.listTenants();
    } else {
      const session = await authService.getCurrentSession(req.user.id);
      tenants = session.tenants || [];
    }
    res.json({ success: true, count: tenants.length, tenants });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    if (req.memberRole === 'QUOTE_ONLY' && req.user?.role !== 'SUPER_ADMIN') {
      const salesQuoteConfig = salesService.getSalesQuoteConfig(req.tenant);
      return res.json({
        success: true,
        tenant: {
          id: req.tenant.id,
          slug: req.tenant.slug,
          name: req.tenant.name,
          segment: req.tenant.segment,
          businessType: req.tenant.businessType,
          enabledModules: req.tenant.enabledModules,
          parsedModules: req.tenant.parsedModules,
          memberRole: req.memberRole,
          salesQuoteConfig
        }
      });
    }
    res.json({ success: true, tenant: { ...req.tenant, memberRole: req.memberRole || 'OWNER' } });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Gestão administrativa de operadores restritos a orçamento (QUOTE_ONLY)
app.get('/api/tenants/:slug/quote-operators', requireAuth, requireTenantAccess, requireTenantOwnerOrAdmin, async (req, res) => {
  try {
    const members = await prismaClient.tenantMember.findMany({
      where: { tenantId: req.tenant.id, role: 'QUOTE_ONLY' },
      include: {
        user: { select: { id: true, name: true, email: true, createdAt: true } }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json({
      success: true,
      operators: members.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        createdAt: m.createdAt
      }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/quote-operators', requireAuth, requireTenantAccess, requireTenantOwnerOrAdmin, async (req, res) => {
  try {
    const bcrypt = require('bcryptjs');
    const name = String(req.body?.name || '').trim().slice(0, 80);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, error: 'Informe nome e e-mail válidos.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, error: 'A senha deve ter pelo menos 6 caracteres.' });
    }

    let user = await prismaClient.user.findUnique({ where: { email } });
    if (!user) {
      const passwordHash = await bcrypt.hash(password, 10);
      user = await prismaClient.user.create({
        data: { name, email, passwordHash, role: 'USER' }
      });
    } else if (user.role === 'SUPER_ADMIN') {
      return res.status(400).json({ success: false, error: 'Não é possível converter um Super Admin em operador restrito.' });
    }

    await prismaClient.tenantMember.upsert({
      where: { userId_tenantId: { userId: user.id, tenantId: req.tenant.id } },
      update: { role: 'QUOTE_ONLY' },
      create: { userId: user.id, tenantId: req.tenant.id, role: 'QUOTE_ONLY' }
    });

    res.json({
      success: true,
      operator: { userId: user.id, name: user.name, email: user.email, role: 'QUOTE_ONLY' }
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/quote-operators/:userId', requireAuth, requireTenantAccess, requireTenantOwnerOrAdmin, async (req, res) => {
  try {
    const targetUserId = String(req.params.userId || '').trim();
    if (!targetUserId) {
      return res.status(400).json({ success: false, error: 'Usuário inválido.' });
    }
    await prismaClient.tenantMember.deleteMany({
      where: { tenantId: req.tenant.id, userId: targetUserId, role: 'QUOTE_ONLY' }
    });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const tenant = await tenantService.upsertTenant(req.body);
    res.json({ success: true, tenant });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/tenants/:slug/settings', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { settings, name, segment, businessType, enabledModules, active } = req.body;
    // Anti-Escalação de Privilégio: somente SUPER_ADMIN pode alterar módulos ativos, whatsappCapabilities ou desativar o tenant
    const metaUpdates = { name, segment, businessType };
    const safeSettings =
      settings && typeof settings === 'object' && !Array.isArray(settings)
        ? { ...settings }
        : settings || {};

    if (req.user.role === 'SUPER_ADMIN') {
      metaUpdates.enabledModules = enabledModules;
      metaUpdates.active = active;
    } else if (safeSettings && typeof safeSettings === 'object') {
      delete safeSettings.whatsappCapabilities;
      delete safeSettings.adminCapabilities;
      delete safeSettings.agendaFeatures;
      delete safeSettings.salesQuoteConfig;
      delete safeSettings._pilotSeeded;
      delete safeSettings._salesModuleBootstrapped;
    }

    const updated = await tenantService.updateTenantSettings(
      req.params.slug,
      safeSettings,
      metaUpdates
    );
    res.json({ success: true, tenant: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 4. PAINEL SUPER ADMIN (CONTROLE GLOBAL DE FEATURE FLAGS E PERFIS)
// =========================================================================
// Login exclusivo do Administrador da Plataforma (credencial definida no servidor)
app.post('/api/admin/auth/login', validateLoginPayload, loginBruteForceGuard.middleware, async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await superAdminService.loginSuperAdmin(email, password);
    loginBruteForceGuard.recordSuccess(req, email);
    await auditService.recordAuditLog({
      actorType: 'SUPER_ADMIN',
      actorId: result.admin.id,
      actorEmail: result.admin.email,
      action: 'ADMIN_LOGIN',
      entityType: 'SuperAdminSession',
      entityId: result.admin.id
    });
    res.json({ success: true, ...result });
  } catch (err) {
    loginBruteForceGuard.recordFailure(req, req.body?.email);
    res.status(401).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/auth/session', requireAuth, requireSuperAdmin, (req, res) => {
  res.json({
    success: true,
    admin: {
      id: req.user.id,
      email: req.user.email,
      name: req.user.name,
      role: req.user.role
    }
  });
});

// Aba 1: Governança de Ferramentas da IA & Modelos Prontos por Empresa
app.get('/api/admin/tenants/:slug/ai-tools', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const resolved = toolGovernanceService.resolveEffectiveToolPolicies(req.tenant);
    const auditRecent = await auditService.listAuditLogs({ tenantId: req.tenant.id, limit: 30 });
    res.json({
      success: true,
      tenant: {
        id: req.tenant.id,
        slug: req.tenant.slug,
        name: req.tenant.name,
        enabledModules: req.tenant.parsedModules || []
      },
      policies: resolved.stored,
      effectivePolicies: resolved.effective,
      details: resolved.details,
      presets: toolGovernanceService.AI_TOOL_PRESETS,
      definitions: toolGovernanceService.AI_TOOL_DEFINITIONS,
      auditRecent
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/ai-tools', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const result = await toolGovernanceService.updateTenantToolPolicies(
      req.tenant.slug,
      {
        preset: req.body?.preset || null,
        policies: req.body?.policies || null
      },
      req.user
    );
    res.json({
      success: true,
      policies: result.policies,
      effectivePolicies: result.effectivePolicies,
      details: result.details,
      presets: result.presets,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/tenants/:slug/audit-logs', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const logs = await auditService.listAuditLogs({
      tenantId: req.tenant.id,
      action: req.query.action ? String(req.query.action) : null,
      limit: Number(req.query.limit) || 80
    });
    res.json({ success: true, logs });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Aba 2 (Stage 2): Comportamento da IA & Chat de Teste Efêmero (0 gravações, 0 envios)
app.get('/api/admin/tenants/:slug/ai-behavior', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const behavior = aiBehaviorService.getTenantAiBehavior(req.tenant);
    const businessHours = aiBehaviorService.getTenantBusinessHours(req.tenant);
    const auditRecent = await auditService.listAuditLogs({
      tenantId: req.tenant.id,
      action: 'ADMIN_UPDATE_AI_BEHAVIOR',
      limit: 20
    });
    res.json({
      success: true,
      tenant: {
        id: req.tenant.id,
        slug: req.tenant.slug,
        name: req.tenant.name
      },
      behavior,
      businessHours,
      auditRecent
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/ai-behavior', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const result = await aiBehaviorService.updateTenantAiBehavior(req.tenant.slug, req.body || {}, req.user);
    res.json({
      success: true,
      behavior: result.behavior,
      businessHours: result.businessHours,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/tenants/:slug/test-chat', requireAuth, requireSuperAdmin, requireTenantAccess, chatSimRateLimiter, async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
    if (!body) {
      return res.status(400).json({ success: false, error: 'Payload inválido para simulação.' });
    }
    const {
      message,
      media,
      audio,
      document,
      customerPhone = '5551999999999',
      customerName = 'Simulação Admin',
      history = null,
      draftBehavior = null
    } = body;

    if (!message && !media && !audio && !document) {
      return res.status(400).json({ success: false, error: 'Envie uma mensagem, foto, áudio ou documento.' });
    }
    if (history !== null && history !== undefined && !Array.isArray(history)) {
      return res.status(400).json({ success: false, error: 'O histórico da conversa deve ser um array de mensagens.' });
    }

    const effectiveTenant =
      draftBehavior !== null && draftBehavior !== undefined
        ? aiBehaviorService.applyDraftBehaviorOverlay(req.tenant, draftBehavior)
        : req.tenant;

    const result = await messageQueueService.processQueueItemDirect({
      tenant: effectiveTenant,
      customerPhone: String(customerPhone || '5551999999999'),
      customerName: String(customerName || 'Simulação Admin'),
      text: message,
      media,
      audio,
      document,
      ephemeral: true,
      historyOverride: Array.isArray(history) ? history : null
    });

    res.json({
      success: true,
      ephemeral: true,
      tenant: {
        slug: req.tenant.slug,
        name: req.tenant.name
      },
      replyText: result.replyText,
      toolsEvaluated: result.toolsEvaluated || { declared: [], executed: [] },
      blockedTools: result.blockedTools || [],
      simulatedTags: result.simulatedTags || {},
      appliedBehavior: result.appliedBehavior || aiBehaviorService.getTenantAiBehavior(effectiveTenant),
      response: result.response || result
    });
  } catch (err) {
    logger.error({ err: err.message }, 'Erro no endpoint admin de test-chat efêmero');
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

// Fila de Aprovações Pendentes da IA ("Com aprovação")
app.get('/api/tenants/:slug/ai-approvals', requireAuth, requireTenantAccess, enforceQuoteOnlyGuard, async (req, res) => {
  try {
    const approvals = await toolGovernanceService.listPendingAiActions(req.tenant.id, {
      status: req.query.status ? String(req.query.status) : 'PENDING',
      limit: Number(req.query.limit) || 50
    });
    res.json({ success: true, approvals });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/ai-approvals/:actionId/approve', requireAuth, requireTenantAccess, enforceQuoteOnlyGuard, async (req, res) => {
  try {
    const result = await toolGovernanceService.approvePendingAiAction(req.tenant, req.params.actionId, req.user);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message, action: err.action || undefined });
  }
});

app.post('/api/tenants/:slug/ai-approvals/:actionId/reject', requireAuth, requireTenantAccess, enforceQuoteOnlyGuard, async (req, res) => {
  try {
    const result = await toolGovernanceService.rejectPendingAiAction(
      req.tenant,
      req.params.actionId,
      req.user,
      req.body?.reason || ''
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

// Relatório de Dados Coletados na Triagem da Conversa (WhatsApp -> Conversas)
app.get('/api/tenants/:slug/inbox/:phone/triage-report', requireAuth, requireTenantAccess, enforceQuoteOnlyGuard, async (req, res) => {
  try {
    const report = await triageReportService.buildConversationTriageReport(
      req.tenant.id,
      decodeURIComponent(String(req.params.phone || ''))
    );
    res.json({ success: true, report });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Aba 3 (Stage 3): Módulos, Perfil de Negócio & Capacidades WhatsApp
app.get('/api/admin/tenants/:slug/modules', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const resolved = toolGovernanceService.resolveEffectiveToolPolicies(req.tenant);
    const whatsappCapabilities = tenantService.getTenantWhatsAppCapabilities(req.tenant);
    res.json({
      success: true,
      tenant: {
        id: req.tenant.id,
        slug: req.tenant.slug,
        name: req.tenant.name,
        businessType: req.tenant.businessType,
        enabledModules: req.tenant.parsedModules || [],
        active: req.tenant.active !== false
      },
      availableModules: tenantService.AVAILABLE_MODULES,
      validBusinessTypes: tenantService.VALID_BUSINESS_TYPES,
      businessTypePresets: tenantService.BUSINESS_TYPE_PRESETS,
      whatsappCapabilities,
      whatsappCapabilityPresets: tenantService.WHATSAPP_CAPABILITY_PRESETS,
      moduleToToolKeys: toolGovernanceService.MODULE_TO_TOOL_KEYS,
      effectivePolicies: resolved.effective,
      toolDetails: resolved.details
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/modules', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para atualização de módulos.' });
    }
    const before = {
      businessType: req.tenant.businessType,
      enabledModules: req.tenant.parsedModules || [],
      active: req.tenant.active !== false
    };
    const updated = await tenantService.updateTenantModules(req.tenant.slug, req.body);
    const resolved = toolGovernanceService.resolveEffectiveToolPolicies(updated);
    const after = {
      businessType: updated.businessType,
      enabledModules: updated.parsedModules || [],
      active: updated.active !== false
    };

    await auditService.recordAuditLog({
      tenantId: updated.id,
      actorType: 'SUPER_ADMIN',
      actorId: req.user?.id || null,
      actorEmail: req.user?.email || null,
      action: 'ADMIN_UPDATE_MODULES',
      entityType: 'Tenant',
      entityId: updated.id,
      before,
      after,
      metadata: { tenantSlug: req.tenant.slug }
    });

    realtimeBus.emitTenantEvent(updated.id, 'data_updated', { modulesUpdated: true });

    res.json({
      success: true,
      tenant: updated,
      effectivePolicies: resolved.effective,
      details: resolved.details
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/whatsapp-capabilities', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para capacidades do WhatsApp.' });
    }
    if (req.body.preset && !tenantService.WHATSAPP_CAPABILITY_PRESETS[String(req.body.preset)]) {
      return res.status(400).json({ success: false, error: `Preset "${req.body.preset}" inválido.` });
    }
    const before = tenantService.getTenantWhatsAppCapabilities(req.tenant);
    const result = await tenantService.updateTenantWhatsAppCapabilities(req.tenant.slug, req.body);

    await auditService.recordAuditLog({
      tenantId: result.tenant.id,
      actorType: 'SUPER_ADMIN',
      actorId: req.user?.id || null,
      actorEmail: req.user?.email || null,
      action: 'ADMIN_UPDATE_WHATSAPP_CAPABILITIES',
      entityType: 'TenantSettings',
      entityId: result.tenant.id,
      before,
      after: result.whatsappCapabilities,
      metadata: { preset: req.body.preset || null, tenantSlug: req.tenant.slug }
    });

    realtimeBus.emitTenantEvent(result.tenant.id, 'data_updated', { whatsappCapabilitiesUpdated: true });

    res.json({
      success: true,
      whatsappCapabilities: result.whatsappCapabilities,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

// Aba 4 (Stage 4): Personalização Modular do Formulário de Orçamento / Vendas por Empresa (Super Admin)
app.get('/api/admin/tenants/:slug/sales-config', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    res.json({
      success: true,
      salesQuoteConfig: salesService.getSalesQuoteConfig(req.tenant),
      tenant: {
        id: req.tenant.id,
        slug: req.tenant.slug,
        name: req.tenant.name
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/sales-config', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para configuração de campos de vendas.' });
    }
    const before = salesService.getSalesQuoteConfig(req.tenant);
    const result = await tenantService.updateTenantSalesConfig(req.tenant.slug, req.body);

    await auditService.recordAuditLog({
      tenantId: result.tenant.id,
      actorType: 'SUPER_ADMIN',
      actorId: req.user?.id || null,
      actorEmail: req.user?.email || null,
      action: 'ADMIN_UPDATE_SALES_FIELDS',
      entityType: 'TenantSettings',
      entityId: result.tenant.id,
      before,
      after: result.salesQuoteConfig,
      metadata: { tenantSlug: req.tenant.slug }
    });

    realtimeBus.emitTenantEvent(result.tenant.id, 'data_updated', { entity: 'sales_config' });

    res.json({
      success: true,
      salesQuoteConfig: result.salesQuoteConfig,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

// Consultas Públicas Seguras (Anti-SSRF allowlisted): CNPJ e CEP
const lookupLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 40,
  message: 'Muitas consultas de CNPJ/CEP em sequência. Aguarde alguns segundos.'
});

app.get('/api/lookup/cnpj/:cnpj', requireAuth, lookupLimiter, async (req, res) => {
  try {
    const data = await lookupService.lookupCnpj(req.params.cnpj);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/lookup/cep/:cep', requireAuth, lookupLimiter, async (req, res) => {
  try {
    const data = await lookupService.lookupCep(req.params.cep);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Carrossel de Banners da Tela de Login/Cadastro (Público para leitura, Super Admin para edição)

const prismaClient = require('./database/prisma');
const redisClient = require('./database/redis');

app.get('/api/public/auth-slides', async (req, res) => {
  try {
    const slides = await prismaClient.authSlide.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
    });
    res.json({ success: true, slides });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/auth-slides', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const slides = await prismaClient.authSlide.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
    });
    res.json({ success: true, slides });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/auth-slides', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const { id, title, subtitle, badge, imageUrl, sortOrder, active } = req.body;
    if (!title || !imageUrl) {
      return res.status(400).json({ success: false, error: 'Título e URL da imagem são obrigatórios.' });
    }
    const data = {
      title: String(title).trim(),
      subtitle: subtitle ? String(subtitle).trim() : null,
      badge: badge ? String(badge).trim() : null,
      imageUrl: String(imageUrl).trim(),
      sortOrder: Number(sortOrder || 0),
      active: active !== undefined ? Boolean(active) : true
    };
    const slide = id
      ? await prismaClient.authSlide.update({ where: { id }, data })
      : await prismaClient.authSlide.create({ data });
    res.json({ success: true, slide });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/auth-slides/:slideId', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    await prismaClient.authSlide.delete({ where: { id: req.params.slideId } });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 4B. CENTRAL DE NOTIFICAÇÕES (ADMIN PUBLICA -> CLIENTES VISUALIZAM)
// =========================================================================
app.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const tenantSlug = req.query.tenantSlug ? String(req.query.tenantSlug) : null;
    const data = await notificationService.listForUser(req.user, tenantSlug);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    const result = await notificationService.markRead(req.user, req.params.id);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req, res) => {
  try {
    const tenantSlug = req.body?.tenantSlug ? String(req.body.tenantSlug) : null;
    const result = await notificationService.markAllRead(req.user, tenantSlug);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/notifications', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const notification = await notificationService.createNotification(req.user, req.body || {});
    res.status(201).json({ success: true, notification });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/notifications/:id', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    await notificationService.deleteNotification(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 4C. SOLICITAÇÕES DE ORÇAMENTO / OUTROS SERVIÇOS (LANDING PAGE WIZARD)
// =========================================================================
app.post('/api/public/leads', publicLeadRateLimiter, async (req, res) => {
  try {
    const {
      name = '',
      company = '',
      niche = '',
      interests = [],
      otherInterest = '',
      urgency = '',
      phone = '',
      email = '',
      message = ''
    } = req.body || {};

    const cleanName = String(name).trim();
    const cleanCompany = String(company || '').trim() || null;
    const cleanNiche = String(niche).trim();
    const cleanUrgency = String(urgency || '').trim().slice(0, 80) || 'O quanto antes';
    const cleanPhone = String(phone).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanMessage = String(message || '').trim() || null;
    const cleanOther = String(otherInterest || '').trim() || null;

    if (cleanName.length < 2 || cleanName.length > 120) {
      return res.status(400).json({ success: false, error: 'Informe seu nome completo.' });
    }
    if (!cleanNiche || cleanNiche.length > 120) {
      return res.status(400).json({ success: false, error: 'Selecione o nicho da sua empresa.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, error: 'Informe um e-mail válido.' });
    }
    if (cleanPhone.replace(/[^0-9]/g, '').length < 10) {
      return res.status(400).json({ success: false, error: 'Informe um celular / WhatsApp com DDD.' });
    }

    const interestList = Array.isArray(interests)
      ? interests.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
      : [];
    if (interestList.length === 0) {
      return res.status(400).json({ success: false, error: 'Selecione pelo menos um serviço de interesse.' });
    }

    // 1. Salvar PRIMEIRO no banco de dados (nenhum lead se perde se uma API externa falhar)
    const lead = await prismaClient.serviceLead.create({
      data: {
        name: cleanName,
        company: cleanCompany,
        niche: cleanNiche,
        interests: JSON.stringify(interestList),
        otherInterest: cleanOther,
        urgency: cleanUrgency,
        phone: cleanPhone,
        email: cleanEmail,
        message: cleanMessage ? cleanMessage.slice(0, 1500) : null,
        status: 'NEW'
      }
    });

    // 2. Dispara alerta exclusivo no Sino do Super Admin (adminOnly: true — nunca visível a clientes)
    const servicesLabel = interestList.join(', ') + (cleanOther ? ` (${cleanOther})` : '');
    await prismaClient.systemNotification
      .create({
        data: {
          title: `Novo pedido: ${cleanName}${cleanCompany ? ` · ${cleanCompany}` : ''}`,
          message: `Nicho: ${cleanNiche} | Interesse: ${servicesLabel} | Prazo: ${cleanUrgency} | WhatsApp: ${cleanPhone} | E-mail: ${cleanEmail}${
            cleanMessage ? `\n"${cleanMessage.slice(0, 180)}"` : ''
          }`,
          category: 'ALERT',
          targetTenantId: null,
          adminOnly: true,
          linkTab: 'superadmin',
          createdByName: 'Landing NEO',
          active: true
        }
      })
      .catch(() => {});

    // 3. Dispara em paralelo (Promise.allSettled, assíncrono e não-bloqueante) os 4 avisos (WhatsApp + E-mail) e webhook opcional
    void leadNotificationService
      .dispatchLeadNotifications({
        id: lead.id,
        name: lead.name,
        company: lead.company,
        niche: lead.niche,
        interests: interestList,
        otherInterest: lead.otherInterest,
        urgency: lead.urgency,
        phone: lead.phone,
        email: lead.email,
        message: lead.message,
        createdAt: lead.createdAt
      })
      .catch((err) => {
        logger.warn({ err: err?.message || err, leadId: lead.id }, 'Erro inesperado no dispatcher de notificações de lead');
      });

    res.status(201).json({
      success: true,
      lead: {
        id: lead.id,
        name: lead.name,
        company: lead.company,
        niche: lead.niche,
        interests: interestList,
        urgency: lead.urgency,
        createdAt: lead.createdAt
      }
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/leads', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const rows = await prismaClient.serviceLead.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100
    });
    const leads = rows.map((r) => ({
      ...r,
      interests: (() => {
        try {
          return JSON.parse(r.interests || '[]');
        } catch {
          return [];
        }
      })()
    }));
    res.json({ success: true, leads });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 5. DASHBOARD METRICS & INBOX AO VIVO (UNIVERSAIS)
// =========================================================================
app.get('/api/tenants/:slug/metrics', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const metrics = await businessModuleService.getTenantMetrics(req.tenant.id);
    res.json({ success: true, metrics });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/inbox', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const sessions = await businessModuleService.listChatSessionsWithLastMessage(req.tenant.id, {
      focusPhone: req.query.phone ? String(req.query.phone) : null,
      forceSync: req.query.sync === '1' || req.query.sync === 'true'
    });
    res.json({ success: true, sessions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/inbox/handoff', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, pauseForHuman } = req.body;
    const session = await businessModuleService.toggleHumanHandoff(
      req.tenant.id,
      customerPhone,
      Boolean(pauseForHuman)
    );
    res.json({ success: true, session });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Envio de resposta humana / resposta rápida diretamente pela Inbox
app.post('/api/tenants/:slug/inbox/reply', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, text, attendantName } = req.body || {};
    const rawText = String(text || '').trim();
    if (!customerPhone || !rawText) {
      return res.status(400).json({ success: false, error: 'Informe o telefone e o texto da resposta.' });
    }
    const chatSessionService = require('./modules/chat/chatSessionService');
    const evolutionClient = require('./modules/whatsapp/evolutionClient');

    const cleanAttendant = String(attendantName || '').trim();
    const firstName = cleanAttendant ? cleanAttendant.split(/\s+/)[0] : '';
    const prefix = firstName ? `*${firstName}:*\n` : '';
    const finalText =
      firstName && !rawText.startsWith(`*${firstName}:*`) ? `${prefix}${rawText}` : rawText;

    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName;
    const overrideCfg = whatsappSyncService.getOverrideCfg(req.tenant);
    const timezone = req.tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    let waRes = null;
    if (instanceName) {
      waRes = await evolutionClient.sendTextMessage(instanceName, customerPhone, finalText, null, overrideCfg);
    }

    messageQueueService.cancelPendingForCustomer(req.tenant.id, customerPhone);

    const msg = await chatSessionService.appendMessage({
      tenantId: req.tenant.id,
      customerPhone,
      role: 'human_agent',
      content: finalText,
      metadata: {
        attendantName: cleanAttendant || null,
        firstName: firstName || null,
        waMessageKey: waRes?.key || null
      }
    });

    const pausedSession = await chatSessionService
      .pauseSessionUntilEndOfDay(req.tenant.id, customerPhone, {
        reason: 'human_inbox_reply',
        attendantName: cleanAttendant || null,
        timezone
      })
      .catch(() => null);

    res.json({ success: true, message: msg, pausedUntil: pausedSession?.pausedUntil || null });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Envio de mídia (Imagem, Vídeo, Áudio, Documento/PDF) pela Inbox
app.post('/api/tenants/:slug/inbox/send-media', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, fileBase64, mimeType, fileName, caption, attendantName } = req.body || {};
    if (!customerPhone || !fileBase64) {
      return res.status(400).json({ success: false, error: 'Informe o telefone e o arquivo de mídia.' });
    }
    const chatSessionService = require('./modules/chat/chatSessionService');
    const evolutionClient = require('./modules/whatsapp/evolutionClient');

    const persisted = await chatSessionService.persistChatMedia(req.tenant, fileBase64, mimeType);
    const cleanAttendant = String(attendantName || '').trim();
    const firstName = cleanAttendant ? cleanAttendant.split(/\s+/)[0] : '';
    const rawCaption = String(caption || '').trim();
    const finalCaption = rawCaption
      ? firstName && !rawCaption.startsWith(`*${firstName}:*`)
        ? `*${firstName}:*\n${rawCaption}`
        : rawCaption
      : '';

    const cleanB64 = String(fileBase64).replace(/^data:[^;]+;base64,/, '').trim();
    const dataUri = `data:${persisted.mimeType};base64,${cleanB64}`;
    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName;
    const overrideCfg = whatsappSyncService.getOverrideCfg(req.tenant);
    const timezone = req.tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    let waRes = null;

    if (instanceName) {
      if (persisted.mediaType === 'audio' && typeof evolutionClient.sendAudioMessage === 'function') {
        waRes = await evolutionClient.sendAudioMessage(instanceName, customerPhone, dataUri, overrideCfg);
      } else {
        waRes = await evolutionClient.sendMediaMessage(
          instanceName,
          customerPhone,
          dataUri,
          finalCaption,
          persisted.mediaType,
          overrideCfg,
          { isBase64: true, mimetype: persisted.mimeType, fileName: fileName || persisted.filename }
        );
      }
    }

    messageQueueService.cancelPendingForCustomer(req.tenant.id, customerPhone);

    const storedContent = finalCaption || `[${fileName || persisted.mediaType}]`;
    const msg = await chatSessionService.appendMessage({
      tenantId: req.tenant.id,
      customerPhone,
      role: 'human_agent',
      content: storedContent,
      mediaType: persisted.mediaType,
      mediaUrl: persisted.url,
      metadata: {
        attendantName: cleanAttendant || null,
        firstName: firstName || null,
        fileName: fileName || persisted.filename,
        mimeType: persisted.mimeType,
        waMessageKey: waRes?.key || null
      }
    });

    const pausedSession = await chatSessionService
      .pauseSessionUntilEndOfDay(req.tenant.id, customerPhone, {
        reason: 'human_inbox_reply',
        attendantName: cleanAttendant || null,
        timezone
      })
      .catch(() => null);

    res.json({ success: true, message: msg, pausedUntil: pausedSession?.pausedUntil || null });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Transcrição sob demanda de áudio de conversa via Gemini
app.post('/api/tenants/:slug/inbox/messages/:messageId/transcribe', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const msg = await prismaClient.chatMessage.findFirst({
      where: { id: req.params.messageId, tenantId: req.tenant.id }
    });
    if (!msg) {
      return res.status(404).json({ success: false, error: 'Mensagem não encontrada.' });
    }
    let meta = {};
    try {
      meta = msg.metadata ? JSON.parse(msg.metadata) : {};
    } catch {
      meta = {};
    }
    if (meta.transcript) {
      return res.json({ success: true, transcript: meta.transcript, cached: true });
    }

    const mediaUrl = String(msg.mediaUrl || '').trim();
    if (!mediaUrl) {
      return res.status(400).json({ success: false, error: 'Mensagem sem arquivo de áudio.' });
    }

    let audioBuffer = null;
    let mimeType = meta.mimeType || 'audio/ogg';
    const mediaMatch = mediaUrl.match(/\/chat-media\/(chat-[a-zA-Z0-9_-]+\.[a-z0-9]{2,6})$/);
    if (mediaMatch) {
      const asset = await prismaClient.mediaAsset.findFirst({
        where: { filename: mediaMatch[1], tenantId: req.tenant.id }
      });
      if (asset?.data) {
        audioBuffer = Buffer.from(asset.data);
        mimeType = asset.mimeType || mimeType;
      }
    }

    if (!audioBuffer) {
      return res.status(404).json({ success: false, error: 'Áudio não disponível no servidor para transcrição.' });
    }

    const apiKey = process.env.GEMINI_API_KEY || config.geminiApiKey;
    if (!apiKey) {
      return res.status(400).json({ success: false, error: 'Chave Gemini não configurada para transcrição.' });
    }

    const { GoogleGenerativeAI } = require('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const result = await model.generateContent([
      {
        inlineData: {
          mimeType,
          data: audioBuffer.toString('base64')
        }
      },
      'Transcreva exatamente o que foi falado neste áudio em português do Brasil. Retorne apenas a transcrição limpa, sem introduções ou comentários.'
    ]);
    const transcript = String(result?.response?.text?.() || '').trim();
    if (!transcript) {
      return res.status(422).json({ success: false, error: 'Não foi possível identificar fala neste áudio.' });
    }

    meta.transcript = transcript;
    await prismaClient.chatMessage.update({
      where: { id: msg.id },
      data: { metadata: JSON.stringify(meta) }
    });

    res.json({ success: true, transcript });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Reagir com emoji a uma mensagem do chat (sincroniza com WhatsApp quando houver waMessageKey)
app.post('/api/tenants/:slug/inbox/messages/:messageId/react', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const emoji = String(req.body?.emoji || '').trim();
    const msg = await prismaClient.chatMessage.findFirst({
      where: { id: req.params.messageId, tenantId: req.tenant.id }
    });
    if (!msg) {
      return res.status(404).json({ success: false, error: 'Mensagem não encontrada.' });
    }

    let meta = {};
    try {
      meta = msg.metadata ? JSON.parse(msg.metadata) : {};
    } catch {
      meta = {};
    }

    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName;
    if (instanceName && meta.waMessageKey?.id) {
      const evolutionClient = require('./modules/whatsapp/evolutionClient');
      await evolutionClient.sendReaction(instanceName, meta.waMessageKey, emoji);
    }

    const prevReactions = Array.isArray(meta.reactions) ? meta.reactions : [];
    const byName = req.user?.name || req.user?.email || 'Equipe';
    const filtered = prevReactions.filter((r) => r.by !== byName);
    if (emoji) {
      filtered.push({ emoji, by: byName });
    }
    meta.reactions = filtered;

    const updated = await prismaClient.chatMessage.update({
      where: { id: msg.id },
      data: { metadata: JSON.stringify(meta) }
    });
    realtimeBus.emitTenantEvent(req.tenant.id, 'inbox_updated', { customerPhone: msg.customerPhone });
    res.json({ success: true, message: updated });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Enviar cartão de contato (vCard) pela Inbox
app.post('/api/tenants/:slug/inbox/send-contact', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, contactName, contactPhone, organization, attendantName } = req.body || {};
    if (!customerPhone || !contactName || !contactPhone) {
      return res.status(400).json({ success: false, error: 'Informe o cliente, nome e telefone do contato.' });
    }
    const chatSessionService = require('./modules/chat/chatSessionService');
    const evolutionClient = require('./modules/whatsapp/evolutionClient');
    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName;
    const overrideCfg = whatsappSyncService.getOverrideCfg(req.tenant);
    const timezone = req.tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    let waRes = null;
    if (instanceName) {
      waRes = await evolutionClient.sendContactCard(
        instanceName,
        customerPhone,
        {
          fullName: String(contactName).trim(),
          phoneNumber: String(contactPhone).trim(),
          organization: organization ? String(organization).trim() : req.tenant.name
        },
        overrideCfg
      );
    }

    messageQueueService.cancelPendingForCustomer(req.tenant.id, customerPhone);

    const cleanAttendant = String(attendantName || '').trim();
    const firstName = cleanAttendant ? cleanAttendant.split(/\s+/)[0] : '';
    const prefix = firstName ? `*${firstName}:*\n` : '';
    const msg = await chatSessionService.appendMessage({
      tenantId: req.tenant.id,
      customerPhone,
      role: 'human_agent',
      content: `${prefix}[Contato] ${String(contactName).trim()} · ${String(contactPhone).trim()}`,
      metadata: {
        type: 'contact',
        contactName: String(contactName).trim(),
        contactPhone: String(contactPhone).trim(),
        organization: organization || req.tenant.name,
        attendantName: cleanAttendant || null,
        firstName: firstName || null,
        waMessageKey: waRes?.key || null
      }
    });

    const pausedSession = await chatSessionService
      .pauseSessionUntilEndOfDay(req.tenant.id, customerPhone, {
        reason: 'human_inbox_reply',
        attendantName: cleanAttendant || null,
        timezone
      })
      .catch(() => null);

    res.json({ success: true, message: msg, pausedUntil: pausedSession?.pausedUntil || null });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Gerar e enviar chave PIX / QR Code pela Inbox
app.post('/api/tenants/:slug/inbox/send-pix', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, amount, code, attendantName } = req.body || {};
    if (!customerPhone) {
      return res.status(400).json({ success: false, error: 'Informe o telefone do cliente.' });
    }
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const pixData = await salesService.generateTenantPixQr(tenant, {
      amount: amount !== undefined && amount !== '' ? Number(amount) : null,
      code: code || ''
    });
    if (!pixData.configured) {
      return res.status(400).json({
        success: false,
        error: 'Chave PIX não configurada. Configure em Configurações -> Empresa & Pagamentos.'
      });
    }

    const chatSessionService = require('./modules/chat/chatSessionService');
    const evolutionClient = require('./modules/whatsapp/evolutionClient');
    const cleanAttendant = String(attendantName || '').trim();
    const firstName = cleanAttendant ? cleanAttendant.split(/\s+/)[0] : '';
    const prefix = firstName ? `*${firstName}:*\n` : '';
    const amountLabel =
      amount !== undefined && amount !== '' && Number(amount) > 0
        ? ` no valor de *R$ ${Number(amount).toFixed(2).replace('.', ',')}*`
        : '';
    const textMsg =
      amount !== undefined && amount !== '' && Number(amount) > 0
        ? `${prefix}Segue os dados para pagamento via *PIX*${amountLabel}:\n\n*Chave PIX:* ${pixData.pixKey}\n\n*PIX Copia e Cola:*\n${pixData.brCode}`
        : `${prefix}Segue nossa *Chave PIX*:\n\n${pixData.pixKey}`;

    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName;
    const overrideCfg = whatsappSyncService.getOverrideCfg(req.tenant);
    const timezone = tenant?.parsedSettings?.businessHours?.timezone || 'America/Sao_Paulo';
    let waRes = null;
    if (instanceName) {
      waRes = await evolutionClient.sendTextMessage(instanceName, customerPhone, textMsg, null, overrideCfg);
    }

    messageQueueService.cancelPendingForCustomer(req.tenant.id, customerPhone);

    const msg = await chatSessionService.appendMessage({
      tenantId: req.tenant.id,
      customerPhone,
      role: 'human_agent',
      content: textMsg,
      metadata: {
        type: 'pix',
        pixKey: pixData.pixKey,
        brCode: pixData.brCode,
        amount: amount ? Number(amount) : null,
        attendantName: cleanAttendant || null,
        firstName: firstName || null,
        waMessageKey: waRes?.key || null
      }
    });

    const pausedSession = await chatSessionService
      .pauseSessionUntilEndOfDay(req.tenant.id, customerPhone, {
        reason: 'human_inbox_reply',
        attendantName: cleanAttendant || null,
        timezone
      })
      .catch(() => null);

    res.json({ success: true, message: msg, pix: pixData, pausedUntil: pausedSession?.pausedUntil || null });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Disparo rápido de avaliação pós-atendimento (Google Meu Negócio ou Enquete CSAT)
app.post('/api/tenants/:slug/inbox/send-review', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone, mode } = req.body || {};
    if (!customerPhone) {
      return res.status(400).json({ success: false, error: 'Informe o telefone do cliente.' });
    }
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName || null;
    const result = await messageQueueService.dispatchReviewRequest(
      tenant,
      customerPhone,
      instanceName,
      mode || null
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Disparo rápido de Pin de Localização clicável no mapa do WhatsApp
app.post('/api/tenants/:slug/inbox/send-location', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { customerPhone } = req.body || {};
    if (!customerPhone) {
      return res.status(400).json({ success: false, error: 'Informe o telefone do cliente.' });
    }
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const instanceName = req.tenant.whatsappAccounts?.[0]?.instanceName || null;
    const result = await messageQueueService.dispatchLocationPin(tenant, customerPhone, instanceName);
    if (result.type === 'none') {
      return res.status(400).json({
        success: false,
        error: 'Configure o endereço, link do Google Maps ou latitude/longitude em Configurações -> Empresa, Horários & Feriados.'
      });
    }
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// SINCRONIZAÇÃO WHATSAPP (QR Code, Pairing Code, Status, Reset, Preferências)
// =========================================================================
function getRequestOrigin(req) {
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'http').toString().split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.get('host') || '').toString().split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

app.get('/api/tenants/:slug/whatsapp/status', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.getStatus(tenant, getRequestOrigin(req));
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/whatsapp/connect', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { mode = 'qr', phoneNumber = '' } = req.body || {};
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.startSync(tenant, {
      mode: mode === 'pairing' ? 'pairing' : 'qr',
      phoneNumber,
      requestOrigin: getRequestOrigin(req)
    });
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/whatsapp/confirm-demo', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { phoneNumber = '', profileName = '' } = req.body || {};
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.confirmSandboxConnection(tenant, {
      phoneNumber,
      profileName,
      requestOrigin: getRequestOrigin(req)
    });
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/whatsapp/disconnect', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.disconnect(tenant, getRequestOrigin(req));
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/whatsapp/reset', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.resetSync(tenant, getRequestOrigin(req));
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.put('/api/tenants/:slug/whatsapp/config', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const whatsapp = await whatsappSyncService.updateConfig(tenant, req.body || {}, getRequestOrigin(req));
    res.json({ success: true, whatsapp });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/whatsapp/test-message', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { phone = '', text = '' } = req.body || {};
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    const result = await whatsappSyncService.sendTestMessage(tenant, { phone, text });
    res.json({ success: true, result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Analytics Executivo (Gráficos Mensagens/Dia, IA vs Humano, Top Procurados)
app.get('/api/tenants/:slug/analytics', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const analytics = await crmExtensionsService.getTenantAnalytics(req.tenant.id);
    res.json({ success: true, analytics });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Inteligência de Demanda por Escopo (products | services), Período (7, 30, 90, all) e Busca
app.get('/api/tenants/:slug/demand-insights', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { scope = 'products', days = '30', q = '' } = req.query || {};
    const insights = await crmExtensionsService.getDemandInsights(req.tenant.id, {
      scope: String(scope),
      days: String(days),
      q: String(q)
    });
    res.json({ success: true, insights });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Geocodificação automática de endereço comercial (gera Google Maps URL, Review search e lat/lng ocultos)
app.get('/api/utils/geocode', requireAuth, async (req, res) => {
  try {
    const { q = '', companyName = '' } = req.query || {};
    const addressQuery = String(q || '').trim();
    if (!addressQuery || addressQuery.length < 4) {
      return res.status(400).json({ success: false, error: 'Informe rua, cidade ou endereço para localizar.' });
    }

    const fullQuery = companyName ? `${companyName}, ${addressQuery}` : addressQuery;
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullQuery)}`;
    const reviewSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(
      `${companyName || addressQuery} avaliar google`
    )}`;

    let latitude = null;
    let longitude = null;
    let displayName = addressQuery;

    try {
      const axios = require('axios');
      const geoRes = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: {
          q: `${addressQuery}, Brasil`,
          format: 'json',
          limit: 1,
          addressdetails: 1
        },
        headers: {
          'User-Agent': 'NEO-SaaS-Platform/2.0 (https://neoxy.ai)'
        },
        timeout: 4500
      });

      const first = Array.isArray(geoRes.data) ? geoRes.data[0] : null;
      if (first && first.lat && first.lon) {
        latitude = Number(first.lat);
        longitude = Number(first.lon);
        displayName = first.display_name || addressQuery;
      }
    } catch {
      // Offline ou limite Nominatim — mantém mapsUrl exato baseado no endereço estruturado
    }

    const preciseMapsUrl =
      latitude !== null && longitude !== null
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullQuery)}&center=${latitude},${longitude}`
        : mapsUrl;

    res.json({
      success: true,
      result: {
        mapsUrl: preciseMapsUrl,
        reviewSearchUrl,
        latitude,
        longitude,
        displayName
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Contatos WhatsApp & Filtro de Bloqueio de IA
app.get('/api/tenants/:slug/contacts', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const contacts = await crmExtensionsService.listContacts(
      req.tenant.id,
      req.query.q || '',
      req.query.filter || 'all'
    );
    res.json({ success: true, contacts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/contacts', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const contact = await crmExtensionsService.upsertContact(req.tenant.id, req.body || {});
    res.json({ success: true, contact });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/contacts/:phone/ai-block', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const contact = await crmExtensionsService.toggleContactAiBlock(
      req.tenant.id,
      req.params.phone,
      Boolean(req.body?.aiBlocked)
    );
    res.json({ success: true, contact });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/contacts/:contactId/agenda-command', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const contact = await crmExtensionsService.toggleContactAgendaCommand(
      req.tenant.id,
      req.params.contactId,
      Boolean(req.body?.canUseAgendaCommand),
      req.body?.contactRole || null
    );
    res.json({ success: true, contact });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/contacts/:contactId/pin', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const contact = await crmExtensionsService.toggleContactPin(
      req.tenant.id,
      req.params.contactId,
      Boolean(req.body?.pinned)
    );
    res.json({ success: true, contact });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/contacts/sync', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const result = await crmExtensionsService.syncContactsFromWhatsApp(req.tenant);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/contacts/:contactId', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    await crmExtensionsService.deleteContact(req.tenant.id, req.params.contactId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Promoções & Ofertas de Catálogo (Preço Manual ou % Geral / por Categoria)
app.get('/api/tenants/:slug/promotions', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const promotions = await crmExtensionsService.listPromotions(req.tenant.id);
    res.json({ success: true, promotions });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/promotions', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const promotion = await crmExtensionsService.upsertPromotion(req.tenant.id, req.body || {});
    res.json({ success: true, promotion });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/promotions/:promoId/toggle', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const promotion = await crmExtensionsService.togglePromotion(
      req.tenant.id,
      req.params.promoId,
      Boolean(req.body?.active)
    );
    res.json({ success: true, promotion });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/promotions/:promoId', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    await crmExtensionsService.deletePromotion(req.tenant.id, req.params.promoId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Respostas Rápidas (/atalho) & Gatilhos Automáticos (Inspirado em Chatwoot & Whatomate)
app.get('/api/tenants/:slug/quick-replies', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const quickReplies = await crmExtensionsService.listQuickReplies(req.tenant.id);
    res.json({ success: true, quickReplies });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/quick-replies', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const quickReply = await crmExtensionsService.upsertQuickReply(req.tenant.id, req.body || {});
    res.json({ success: true, quickReply });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/quick-replies/:replyId', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    await crmExtensionsService.deleteQuickReply(req.tenant.id, req.params.replyId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Radar de Follow-up & Conversas Esfriadas (Inspirado em DeskcommCRM)
app.get('/api/tenants/:slug/radar', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const radar = await crmExtensionsService.getFollowUpRadar(req.tenant.id);
    res.json({ success: true, radar });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Importador de Feriados Nacionais do Brasil (BrasilAPI + Calculadora Local)
app.get('/api/system/holidays/:year', requireAuth, async (req, res) => {
  try {
    const result = await holidaysService.getBrazilHolidays(req.params.year);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 6. MÓDULOS DINÂMICOS POR TIPO DE ESTABELECIMENTO (FEATURE FLAGS)
// =========================================================================

// A. Módulo de Catálogo & Estoque (stock)
app.get('/api/tenants/:slug/catalog', requireAuth, requireTenantAccess, requireModule('stock'), async (req, res) => {
  try {
    const items = await businessModuleService.listCatalogItems(req.tenant.id, req.query.q, req.query.limit);
    res.json({ success: true, items });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/catalog', requireAuth, requireTenantAccess, requireModule('stock'), async (req, res) => {
  try {
    const item = await businessModuleService.upsertCatalogItem(req.tenant.id, req.body);
    res.json({ success: true, item });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Upload de Planilha de Estoque (CSV / XLSX de outro sistema / PDV)
app.post('/api/tenants/:slug/catalog/import', requireAuth, requireTenantAccess, requireModule('stock'), async (req, res) => {
  try {
    const result = await businessModuleService.importCatalogItems(req.tenant.id, req.body);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Botão "Atualizar Preços" (Puxa de provedor PDV / ERP / Planilha externa configurada)
app.post('/api/tenants/:slug/catalog/sync-prices', requireAuth, requireTenantAccess, requireModule('stock'), async (req, res) => {
  try {
    const currentSettings = req.tenant.parsedSettings || {};
    const savedPdv = currentSettings.pdvSync || {};
    const providerUrl = req.body.providerUrl !== undefined ? req.body.providerUrl : savedPdv.providerUrl;
    const apiKey = req.body.apiKey !== undefined ? req.body.apiKey : savedPdv.apiKey;

    if (req.body.saveConfig) {
      await tenantService.updateTenantSettings(req.params.slug, {
        ...currentSettings,
        pdvSync: {
          ...savedPdv,
          providerUrl: providerUrl || '',
          apiKey: apiKey || '',
          lastSyncedAt: new Date().toISOString()
        }
      });
    }

    const result = await businessModuleService.syncCatalogPrices(req.tenant.id, {
      providerUrl,
      apiKey,
      items: req.body.items
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// API Própria Neoxy v1 para PDVs / ERPs externos empurrarem atualizações de preço e estoque
app.post('/api/v1/tenants/:slug/catalog/sync', async (req, res) => {
  try {
    const tenant = await tenantService.getTenantBySlug(req.params.slug);
    if (!tenant) {
      return res.status(404).json({ success: false, error: 'Estabelecimento não encontrado.' });
    }
    const providedKey = String(req.headers['x-api-key'] || req.query.apiKey || '').trim();
    const expectedKey = String(
      tenant.parsedSettings?.pdvSync?.apiKey ||
        process.env.NEOXY_WEBHOOK_SECRET ||
        ''
    ).trim();

    if (!expectedKey || !timingSafeEqualStr(providedKey, expectedKey)) {
      return res.status(401).json({ success: false, error: 'Chave x-api-key inválida ou não configurada para sincronização PDV.' });
    }

    const result = await businessModuleService.syncCatalogPrices(tenant.id, {
      items: Array.isArray(req.body) ? req.body : req.body.items || []
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/catalog/:itemId', requireAuth, requireTenantAccess, requireModule('stock'), async (req, res) => {
  try {
    await businessModuleService.deleteCatalogItem(req.tenant.id, req.params.itemId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// B. Módulo de Serviços (services)
app.get('/api/tenants/:slug/services', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    const services = await businessModuleService.listServices(req.tenant.id);
    res.json({ success: true, services });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/services', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    const service = await businessModuleService.createOrUpdateService(req.tenant.id, req.body);
    res.json({ success: true, service });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/services/:serviceId', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    await businessModuleService.deleteService(req.tenant.id, req.params.serviceId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// B2. Grade de Profissionais / Recursos e Comissões (services)
app.get('/api/tenants/:slug/professionals', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    const scope = req.query?.scope ? String(req.query.scope).trim().toLowerCase() : null;
    const professionals = await businessModuleService.listProfessionals(req.tenant.id, { scope });
    res.json({ success: true, professionals });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/professionals', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    const professional = await businessModuleService.createOrUpdateProfessional(req.tenant.id, req.body);
    res.json({ success: true, professional });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/professionals/:professionalId', requireAuth, requireTenantAccess, requireModule('services'), async (req, res) => {
  try {
    await businessModuleService.deleteProfessional(req.tenant.id, req.params.professionalId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// B3. Equipamentos (Equipe -> Equipamentos)
app.get('/api/tenants/:slug/equipment', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const equipment = await businessModuleService.listEquipment(req.tenant.id);
    res.json({ success: true, equipment });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/equipment', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const equipment = await businessModuleService.createOrUpdateEquipment(req.tenant.id, req.body || {});
    res.json({ success: true, equipment });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/equipment/:equipmentId', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    await businessModuleService.deleteEquipment(req.tenant.id, req.params.equipmentId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// B4. Módulo Vendas / Orçamentos (sales)
app.get('/api/tenants/:slug/sales/config', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const salesQuoteConfig = salesService.getSalesQuoteConfig(req.tenant);
    res.json({ success: true, salesQuoteConfig });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/sales', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const data = await salesService.listSalesQuotes(req.tenant.id);
    const salesQuoteConfig = salesService.getSalesQuoteConfig(req.tenant);
    res.json({ success: true, ...data, salesQuoteConfig });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const bodyPayload = req.body && typeof req.body === 'object' ? { ...req.body } : {};
    // Operador QUOTE_ONLY só pode criar novos orçamentos (nunca editar/sobrescrever existentes)
    if (req.memberRole === 'QUOTE_ONLY' && req.user?.role !== 'SUPER_ADMIN') {
      delete bodyPayload.id;
    }
    const quote = await salesService.createOrUpdateSalesQuote(req.tenant.id, req.tenant, bodyPayload);
    res.json({ success: true, quote });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/export-pdf', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const { ids = null, monthLabel = 'Todos', statusLabel = 'Todos' } = req.body || {};
    const { quotes } = await salesService.listSalesQuotes(req.tenant.id);
    const idSet = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
    const filtered = idSet ? quotes.filter((q) => idSet.has(q.id)) : quotes;
    const buffer = await salesService.generateSalesSummaryReportPdf({
      tenant: req.tenant,
      quotes: filtered,
      monthLabel,
      statusLabel
    });
    res.setHeader('Content-Type', 'application/pdf');
    setDownloadDisposition(res, `Relatorio_Vendas_${req.tenant.slug}.pdf`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/pix-qrcode', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const result = await salesService.generateTenantPixQr(req.tenant, req.body || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/attachments/upload', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const { fileBase64 = '', mimeType = '', fileName = 'anexo' } = req.body || {};
    if (!fileBase64) {
      return res.status(400).json({ success: false, error: 'Nenhum arquivo enviado.' });
    }
    const match = String(fileBase64).match(/^data:([^;]+);base64,(.+)$/);
    const resolvedMime = (match ? match[1] : mimeType).toLowerCase();
    const rawB64 = match ? match[2] : String(fileBase64);
    const buffer = Buffer.from(rawB64, 'base64');

    const maxBytes = 10 * 1024 * 1024;
    if (buffer.length > maxBytes) {
      return res.status(400).json({ success: false, error: 'Anexo excede o limite máximo de 10 MB.' });
    }

    const validated = validateQuoteAttachmentUpload(buffer, resolvedMime, fileName);
    const safeFileName = `${req.tenant.slug}-qatt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${validated.ext}`;

    await prismaClient.mediaAsset.create({
      data: {
        tenantId: req.tenant.id,
        filename: safeFileName,
        mimeType: validated.mime,
        sizeBytes: buffer.length,
        data: buffer
      }
    });

    try {
      fs.writeFileSync(path.join(uploadsDir, safeFileName), buffer);
    } catch {
      // persistido no banco MediaAsset
    }

    res.json({
      success: true,
      attachment: {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: `/uploads/${safeFileName}`,
        fileName: String(fileName || safeFileName).slice(0, 140),
        mimeType: validated.mime,
        mediaType: validated.mediaType,
        sizeBytes: buffer.length,
        caption: ''
      }
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/sales/attachments/preview', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const rawTarget = String(req.query?.filename || req.query?.url || '').trim();
    const cleanedTarget = rawTarget.replace(/^\/+uploads\/+/i, '').split('?')[0].split('#')[0];
    const filename = path.basename(cleanedTarget);
    if (!filename || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).json({ success: false, error: 'Nome de arquivo inválido.' });
    }

    let buffer = null;
    let resolvedMime = '';

    const asset = await prismaClient.mediaAsset.findFirst({
      where: {
        filename,
        tenantId: req.tenant.id
      }
    });

    if (asset && asset.data) {
      buffer = Buffer.from(asset.data);
      resolvedMime = asset.mimeType || '';
    } else if (filename.startsWith(`${req.tenant.slug}-`)) {
      const primaryPath = path.join(uploadsDir, filename);
      const legacyPath = path.join(legacyUploadsDir, filename);
      if (fs.existsSync(primaryPath)) {
        buffer = fs.readFileSync(primaryPath);
      } else if (fs.existsSync(legacyPath)) {
        buffer = fs.readFileSync(legacyPath);
      }
    }

    if (!buffer) {
      return res.status(404).json({ success: false, error: 'Anexo não encontrado para esta empresa.' });
    }

    const fileName = String(req.query?.fileName || filename).slice(0, 140);
    const preview = attachmentPreviewService.extractAttachmentPreview(buffer, {
      mimeType: resolvedMime || String(req.query?.mimeType || ''),
      fileName
    });

    return res.json({ success: true, preview });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message || 'Erro ao gerar pré-visualização.' });
  }
});

app.patch('/api/tenants/:slug/sales/:quoteId/status', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const quote = await salesService.updateSalesQuoteStatus(req.tenant.id, req.params.quoteId, req.body?.status);
    res.json({ success: true, quote });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/:quoteId/duplicate', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const quote = await salesService.duplicateSalesQuote(req.tenant.id, req.tenant, req.params.quoteId);
    res.json({ success: true, quote });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/sales/:quoteId/pdf', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const { buffer, fileName } = await salesService.buildQuotePdfBuffer(req.tenant, req.params.quoteId);
    res.setHeader('Content-Type', 'application/pdf');
    setDownloadDisposition(res, fileName);
    res.send(buffer);
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/:quoteId/send-whatsapp', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const result = await salesService.sendSalesQuoteViaWhatsApp(req.tenant, req.params.quoteId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/:quoteId/send-email', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const result = await salesService.sendSalesQuoteViaEmail(req.tenant, req.params.quoteId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/sales/:quoteId/generate-billing', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    const result = await salesService.convertQuoteToBilling(req.tenant.id, req.params.quoteId, req.body || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/sales/:quoteId', requireAuth, requireTenantAccess, requireModule('sales'), async (req, res) => {
  try {
    await salesService.deleteSalesQuote(req.tenant.id, req.params.quoteId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 1C-2. PROSPECÇÃO REGIONAL MULTI-TENANT (Vendas -> Prospecção)
// =========================================================================
const prospectGuards = [requireAuth, requireTenantAccess, enforceQuoteOnlyGuard, requireModule('prospecting')];

app.get('/api/tenants/:slug/prospecting/health', ...prospectGuards, async (req, res) => {
  try {
    const usage = await prospectingService.getHealthAndUsage(req.tenant);
    res.json({ success: true, ...usage });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/config', ...prospectGuards, async (req, res) => {
  try {
    const config = prospectingService.getProspectingConfig(req.tenant);
    res.json({ success: true, config });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/tenants/:slug/prospecting/config', ...prospectGuards, async (req, res) => {
  try {
    const { config } = await prospectingService.updateProspectingConfig(req.tenant.slug, req.body || {});
    res.json({ success: true, config });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/geocode', ...prospectGuards, async (req, res) => {
  try {
    const geo = await gosomClient.geocodeRegion({
      city: String(req.query.city || ''),
      state: String(req.query.state || ''),
      neighborhood: String(req.query.neighborhood || '')
    });
    if (!geo) {
      return res.status(404).json({ success: false, error: 'Não foi possível localizar essa cidade no mapa.' });
    }
    res.json({ success: true, ...geo });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/searches', ...prospectGuards, async (req, res) => {
  try {
    const searches = await prospectingService.listSearches(req.tenant.id);
    res.json({ success: true, searches });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/searches', ...prospectGuards, prospectSearchRateLimiter, async (req, res) => {
  try {
    const search = await prospectingService.startSearch(req.tenant, req.body || {});
    res.status(201).json({ success: true, search });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/prospecting/searches/:searchId', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.deleteSearch(req.tenant.id, req.params.searchId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/leads', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.listLeads(req.tenant, {
      searchId: req.query.searchId ? String(req.query.searchId) : '',
      status: req.query.status ? String(req.query.status) : 'ALL',
      query: req.query.q ? String(req.query.q) : '',
      sort: req.query.sort ? String(req.query.sort) : 'recent'
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/leads/:leadId', ...prospectGuards, async (req, res) => {
  try {
    const detail = await prospectingService.getLeadDetail(req.tenant.id, req.params.leadId);
    res.json({ success: true, ...detail });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/leads/:leadId/messages', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.getLeadMessages(req.tenant.id, req.params.leadId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/prospecting/leads/bulk-status', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.bulkUpdateStatus(
      req.tenant.id,
      req.body?.leadIds || [],
      req.body?.status
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/prospecting/leads/:leadId', ...prospectGuards, async (req, res) => {
  try {
    const lead = await prospectingService.updateLead(req.tenant.id, req.params.leadId, req.body || {});
    res.json({ success: true, lead });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/leads/:leadId/enrich', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.reEnrichLead(req.tenant.id, req.params.leadId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/leads/:leadId/promote', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.promoteLeadToInbox(req.tenant.id, req.params.leadId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/leads/:leadId/convert', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.convertLeadToClient(req.tenant.id, req.params.leadId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/prospecting/leads', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.deleteLeads(req.tenant.id, req.body?.leadIds || []);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/outreach/preview', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.generateFirstMessageDrafts(
      req.tenant,
      req.body?.leadIds || [],
      { regenerate: Boolean(req.body?.regenerate) }
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/outreach/launch', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.launchOutreach(
      req.tenant,
      req.body?.items || [],
      { ignoreQuietHours: Boolean(req.body?.ignoreQuietHours) }
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/outreach/pause', ...prospectGuards, async (req, res) => {
  try {
    const { config } = await prospectingService.updateProspectingConfig(req.tenant.slug, { paused: true });
    res.json({ success: true, config });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/outreach/resume', ...prospectGuards, async (req, res) => {
  try {
    const { config } = await prospectingService.updateProspectingConfig(req.tenant.slug, { paused: false });
    res.json({ success: true, config });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/prospecting/opt-outs', ...prospectGuards, async (req, res) => {
  try {
    const optOuts = await prospectingService.listOptOuts(req.tenant.id);
    res.json({ success: true, optOuts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/prospecting/opt-outs', ...prospectGuards, async (req, res) => {
  try {
    const optOut = await prospectingService.addOptOut(req.tenant.id, req.body || {});
    res.status(201).json({ success: true, optOut });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/prospecting/opt-outs/:optOutId', ...prospectGuards, async (req, res) => {
  try {
    const result = await prospectingService.removeOptOut(req.tenant.id, req.params.optOutId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 1D. AGREGADOR DE LINKS PÚBLICO (ROTAS PÚBLICAS + DOMÍNIO PRÓPRIO + BEACON)
// =========================================================================
const linkHubEventLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  keyPrefix: 'linkhub-ev',
  message: 'Limite de eventos atingido.'
});

app.get('/api/public/links/resolve', async (req, res) => {
  try {
    const slug = req.query.slug ? String(req.query.slug) : '';
    const host = req.query.host ? String(req.query.host) : req.hostname || '';
    const resolved = await linkHubService.resolvePublicPage({ slug: slug || undefined, host });
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'Página de links não encontrada.' });
    }
    return res.json({ success: true, ...resolved });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/public/links/:slug/event', linkHubEventLimiter, async (req, res) => {
  try {
    const result = await linkHubService.recordPublicEvent(req.params.slug, req.body, req);
    return res.json({ success: true, ...result });
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

// B3. Cadastro de Clientes (Pessoas -> Clientes, disponível para todos os estabelecimentos)
app.get('/api/tenants/:slug/clients', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const clients = await businessModuleService.listClients(req.tenant.id, req.query.q || '');
    res.json({ success: true, clients });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/clients', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const client = await businessModuleService.createOrUpdateClient(req.tenant.id, req.body || {});
    if (req.body?.source === 'inbox_triage') {
      await auditService.recordAuditLog({
        tenantId: req.tenant.id,
        actorType: req.user?.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'USER',
        actorId: req.user?.id || null,
        actorEmail: req.user?.email || null,
        action: 'INBOX_ADD_CLIENT',
        entityType: 'Client',
        entityId: client.id,
        after: { tradeName: client.tradeName, phone: client.phone, email: client.email, document: client.document },
        metadata: { deduplicated: Boolean(client.deduplicated) }
      });
    }
    res.json({ success: true, client });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/clients/:clientId', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    await businessModuleService.deleteClient(req.tenant.id, req.params.clientId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// B4. Módulo Web -> Links (Agregador de Links + Insights Estilo Linktree + Domínio Próprio)
app.get('/api/tenants/:slug/links', requireAuth, requireTenantAccess, requireModule('web_links'), async (req, res) => {
  try {
    const days = Number(req.query.days || 30);
    const data = await linkHubService.getTenantLinkHubWithAnalytics(req.tenant.id, days);
    res.json({ success: true, ...data });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put('/api/tenants/:slug/links', requireAuth, requireTenantAccess, requireModule('web_links'), async (req, res) => {
  try {
    const page = await linkHubService.updateTenantLinkHub(req.tenant.id, req.body || {});
    res.json({ success: true, page });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// C. Módulo de Agenda & Horários (appointments)
app.get('/api/tenants/:slug/appointments', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const appointments = await businessModuleService.listAppointments(req.tenant.id);
    const agendaFeatures = agendaService.getAgendaFeatures(req.tenant);
    res.json({ success: true, appointments, agendaFeatures });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/appointments', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    let appointment = await businessModuleService.createOrUpdateAppointment(req.tenant.id, req.body, req.tenant);
    let confirmationDispatch = null;
    if (req.body?.sendConfirmationNow && appointment.customerPhone) {
      confirmationDispatch = await agendaService
        .sendAppointmentConfirmation(req.tenant, appointment.id)
        .catch(() => null);
      if (confirmationDispatch?.appointment) {
        appointment = confirmationDispatch.appointment;
      }
    }
    res.json({
      success: true,
      appointment,
      confirmationSent: Boolean(confirmationDispatch)
    });
  } catch (err) {
    if (err.statusCode === 409) {
      return res.status(409).json({
        success: false,
        error: err.message,
        code: err.code,
        ...(err.details || {})
      });
    }
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/appointments/:appointmentId/send-confirmation', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const result = await agendaService.sendAppointmentConfirmation(
      req.tenant,
      req.params.appointmentId
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/appointments/:appointmentId/send-email', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const result = await agendaService.sendAppointmentConfirmationEmail(
      req.tenant,
      req.params.appointmentId
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/appointments/:appointmentId/confirmation-status', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const appointment = await agendaService.updateConfirmationStatus(
      req.tenant.id,
      req.params.appointmentId,
      req.body?.confirmationStatus,
      req.body?.note !== undefined ? req.body.note : null
    );
    res.json({ success: true, appointment });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/agenda/availability', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const dateIso = String(req.query.date || '').trim();
    const rawDuration = req.query.durationMinutes ?? req.query.duration;
    const durationMinutes = rawDuration !== undefined && rawDuration !== '' ? Number(rawDuration) : undefined;
    const serviceId = req.query.serviceId ? String(req.query.serviceId) : null;
    const professionalId = req.query.professionalId ? String(req.query.professionalId) : null;
    const excludeAppointmentId = req.query.excludeId ? String(req.query.excludeId) : null;
    const availability = await agendaService.getDayAvailability(req.tenant, dateIso, {
      durationMinutes,
      serviceId,
      professionalId,
      excludeAppointmentId
    });
    let nextAvailableDays = [];
    if (availability.status === 'full' || availability.status === 'closed') {
      nextAvailableDays = await agendaService.findNextAvailableDays(req.tenant, {
        fromDate: dateIso,
        durationMinutes: availability.durationMinutes,
        serviceId,
        professionalId,
        limit: 3
      });
    }
    res.json({ success: true, ...availability, nextAvailableDays });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/agenda/month-status', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const month = String(req.query.month || '').trim();
    const rawDuration = req.query.durationMinutes ?? req.query.duration;
    const durationMinutes = rawDuration !== undefined && rawDuration !== '' ? Number(rawDuration) : 60;
    const serviceId = req.query.serviceId ? String(req.query.serviceId) : null;
    const professionalId = req.query.professionalId ? String(req.query.professionalId) : null;
    const summary = await agendaService.getMonthAvailabilitySummary(req.tenant, month, {
      durationMinutes,
      serviceId,
      professionalId
    });
    res.json({ success: true, ...summary });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/agenda/next-available', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const fromDate = req.query.fromDate ? String(req.query.fromDate).trim() : null;
    const rawDuration = req.query.durationMinutes ?? req.query.duration;
    const durationMinutes = rawDuration !== undefined && rawDuration !== '' ? Number(rawDuration) : 60;
    const serviceId = req.query.serviceId ? String(req.query.serviceId) : null;
    const professionalId = req.query.professionalId ? String(req.query.professionalId) : null;
    const limit = req.query.limit ? Number(req.query.limit) : 5;
    const days = await agendaService.findNextAvailableDays(req.tenant, {
      fromDate,
      durationMinutes,
      serviceId,
      professionalId,
      limit
    });
    res.json({ success: true, days });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/agenda/preferences', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const threshold = Number(req.body?.almostFullThresholdPct);
    if (!Number.isFinite(threshold) || threshold < 50 || threshold > 99) {
      return res.status(400).json({
        success: false,
        error: 'O limite para "Quase cheio" deve ficar entre 50% e 99%.'
      });
    }
    const result = await agendaService.updateTenantAgendaPreferences(req.tenant.slug, {
      almostFullThresholdPct: Math.round(threshold)
    });
    res.json({
      success: true,
      agendaFeatures: result.agendaFeatures
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Super Admin: Feature Flags granulares & Administração completa da Agenda por estabelecimento (Stage 5)
app.patch('/api/admin/tenants/:slug/agenda-features', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para recursos de agenda.' });
    }
    const before = agendaService.getAgendaFeatures(req.tenant);
    const result = await agendaService.updateTenantAgendaFeatures(req.tenant.slug, req.body);

    await auditService.recordAuditLog({
      tenantId: result.tenant.id,
      actorType: 'SUPER_ADMIN',
      actorId: req.user?.id || null,
      actorEmail: req.user?.email || null,
      action: 'ADMIN_UPDATE_AGENDA_FEATURES',
      entityType: 'TenantSettings',
      entityId: result.tenant.id,
      before,
      after: result.agendaFeatures,
      metadata: { preset: req.body.preset || null, tenantSlug: req.tenant.slug }
    });

    realtimeBus.emitTenantEvent(result.tenant.id, 'data_updated', { agendaFeaturesUpdated: true });

    res.json({
      success: true,
      agendaFeatures: result.agendaFeatures,
      tenant: {
        id: result.tenant.id,
        slug: result.tenant.slug,
        name: result.tenant.name,
        enabledModules: result.tenant.parsedModules,
        settings: result.tenant.parsedSettings
      }
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.get('/api/admin/tenants/:slug/agenda', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const state = await agendaService.getAdminAgendaState(req.tenant);
    res.json({
      success: true,
      tenant: {
        id: req.tenant.id,
        slug: req.tenant.slug,
        name: req.tenant.name
      },
      ...state
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/agenda/hours', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para horários de agenda.' });
    }
    const result = await agendaService.updateAdminAgendaHours(req.tenant.slug, req.body, req.user);
    res.json({
      success: true,
      businessHours: result.businessHours,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/agenda/threshold', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const result = await agendaService.updateAdminAgendaThreshold(
      req.tenant.slug,
      req.body?.almostFullThresholdPct,
      req.user
    );
    res.json({
      success: true,
      agendaFeatures: result.agendaFeatures,
      tenant: result.tenant
    });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.patch('/api/admin/tenants/:slug/agenda/services/:serviceId', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para atualização de serviço.' });
    }
    const service = await agendaService.updateAdminServiceDuration(
      req.tenant,
      req.params.serviceId,
      req.body,
      req.user
    );
    res.json({ success: true, service });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.post('/api/admin/tenants/:slug/agenda/professionals', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Payload inválido para profissional.' });
    }
    const professional = await agendaService.upsertAdminProfessional(req.tenant, req.body, req.user);
    res.json({ success: true, professional });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.delete('/api/admin/tenants/:slug/agenda/professionals/:professionalId', requireAuth, requireSuperAdmin, requireTenantAccess, async (req, res) => {
  try {
    const result = await agendaService.deleteAdminProfessional(
      req.tenant,
      req.params.professionalId,
      req.user
    );
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/appointments/:appointmentId/voucher-pdf', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    const appt = await prisma.appointment.findFirst({
      where: {
        id: String(req.params.appointmentId || ''),
        tenantId: req.tenant.id
      },
      include: {
        service: true,
        professional: true
      }
    });
    if (!appt) {
      return res.status(404).json({ success: false, error: 'Agendamento não encontrado.' });
    }

    const { buffer, fileName } = await agendaService.generateAppointmentVoucherPdf(req.tenant, appt);
    res.setHeader('Content-Type', 'application/pdf');
    setDownloadDisposition(res, fileName);
    return res.send(buffer);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/appointments/:appointmentId', requireAuth, requireTenantAccess, requireModule('appointments'), async (req, res) => {
  try {
    await businessModuleService.deleteAppointment(req.tenant.id, req.params.appointmentId);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// D. Módulo de Cobranças (Notas Fiscais, Boletos & Vencimentos — documents)
function setDownloadDisposition(res, filename) {
  const asciiFallback = String(filename || 'arquivo.bin')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 ._-]/g, '-')
    .trim() || 'arquivo.bin';
  const encoded = encodeURIComponent(String(filename || 'arquivo.bin'));
  res.setHeader('Content-Disposition', `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

app.get('/api/tenants/:slug/documents', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const documents = await billingService.listBillings(req.tenant.id, {
      clientId: req.query.clientId,
      month: req.query.month,
      status: req.query.status,
      search: req.query.search,
      sort: req.query.sort
    });
    res.json({ success: true, documents });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const document = await billingService.createOrUpdateBilling(req.tenant.id, req.body);
    res.json({ success: true, document });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/upload-extract', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const result = await billingService.uploadAndExtractDocument(req.tenant, req.body || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/documents/bulk', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const result = await billingService.bulkBillingAction(req.tenant.id, req.body || {});
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/download-zip', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const zip = await billingService.buildDownloadZip(req.tenant.id, req.body || {});
    res.setHeader('Content-Type', 'application/zip');
    setDownloadDisposition(res, zip.fileName);
    res.send(zip.buffer);
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/export-pdf', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const pdf = await billingService.exportBillingsPdf(req.tenant, req.body || {});
    res.setHeader('Content-Type', 'application/pdf');
    setDownloadDisposition(res, pdf.fileName);
    res.send(pdf.buffer);
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/bulk-remind', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids.map((v) => String(v || '').trim()).filter(Boolean) : [];
    const ids = Array.from(new Set(rawIds));
    if (ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Selecione ao menos uma cobrança para enviar.' });
    }

    // Validação Multi-Tenant (Anti-IDOR): garante que todas as cobranças pertencem ao tenant atual
    const ownedDocs = await prisma.documentSubmission.findMany({
      where: { tenantId: req.tenant.id, id: { in: ids } },
      select: { id: true }
    });
    const ownedIds = ownedDocs.map((d) => d.id);
    if (ownedIds.length === 0) {
      return res.status(404).json({ success: false, error: 'Nenhuma cobrança válida encontrada para este estabelecimento.' });
    }

    // 1 cobrança -> envio imediato síncrono
    if (ownedIds.length === 1) {
      const r = await billingService.dispatchBillingReminder(req.tenant, ownedIds[0], { isAutomatic: false });
      return res.json({
        success: true,
        queued: false,
        sentCount: 1,
        total: 1,
        results: [{ id: ownedIds[0], ok: true, phone: r.phone }]
      });
    }

    // 2+ cobranças -> fila segura anti-spam com espaçamento aleatório (25s–55s entre contatos)
    const outboundQueueService = require('./modules/whatsapp/outboundQueueService');
    const results = [];
    let queuedCount = 0;
    let estimatedSeconds = 0;
    for (const id of ownedIds) {
      const enq = await outboundQueueService.enqueue(req.tenant, {
        jobKey: `billing:${id}`,
        category: 'billing',
        isAutomatic: false,
        run: () => billingService.dispatchBillingReminder(req.tenant, id, { isAutomatic: false })
      });
      if (enq.queued) {
        queuedCount += 1;
        estimatedSeconds = Math.max(estimatedSeconds, enq.estimatedWaitSeconds || 0);
      }
      results.push({ id, ok: Boolean(enq.queued || enq.deduplicated), ...enq });
    }

    return res.status(202).json({
      success: true,
      queued: true,
      queuedCount,
      sentCount: 0,
      total: ownedIds.length,
      estimatedSeconds,
      message: `${queuedCount} cobranças adicionadas à fila segura de envio (intervalo anti-spam ativo).`,
      results
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.patch('/api/tenants/:slug/documents/:documentId', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const document = await billingService.patchBilling(req.tenant.id, req.params.documentId, req.body || {});
    res.json({ success: true, document });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/tenants/:slug/documents/:documentId/download/:kind', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const file = await billingService.downloadSingleFile(req.tenant.id, req.params.documentId, req.params.kind);
    res.setHeader('Content-Type', file.mimeType || 'application/pdf');
    setDownloadDisposition(res, file.fileName);
    res.send(file.buffer);
  } catch (err) {
    res.status(404).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/:documentId/remind', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const result = await billingService.dispatchBillingReminder(req.tenant, req.params.documentId, {
      isAutomatic: false
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/:documentId/send-email', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const result = await billingService.sendBillingReminderEmail(req.tenant, req.params.documentId);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.post('/api/tenants/:slug/documents/bulk-send-email', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids.map((v) => String(v || '').trim()).filter(Boolean) : [];
    const ids = Array.from(new Set(rawIds));
    if (ids.length === 0) {
      return res.status(400).json({ success: false, error: 'Selecione ao menos uma cobrança para enviar por e-mail.' });
    }

    const ownedDocs = await prisma.documentSubmission.findMany({
      where: { tenantId: req.tenant.id, id: { in: ids } },
      select: { id: true }
    });
    const ownedIds = ownedDocs.map((d) => d.id);
    if (ownedIds.length === 0) {
      return res.status(404).json({ success: false, error: 'Nenhuma cobrança válida encontrada para este estabelecimento.' });
    }

    const results = [];
    let sentCount = 0;
    let skippedCount = 0;
    for (const id of ownedIds) {
      try {
        const r = await billingService.sendBillingReminderEmail(req.tenant, id);
        sentCount += 1;
        results.push({ id, ok: true, email: r.email, attachmentsSent: r.attachmentsSent });
      } catch (err) {
        skippedCount += 1;
        results.push({ id, ok: false, error: err.message });
      }
    }

    if (sentCount === 0 && results.length === 1) {
      return res.status(400).json({ success: false, error: results[0].error || 'Não foi possível enviar o e-mail.' });
    }

    res.json({
      success: true,
      sentCount,
      skippedCount,
      total: ownedIds.length,
      results
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

app.delete('/api/tenants/:slug/documents/:documentId', requireAuth, requireTenantAccess, requireModule('documents'), async (req, res) => {
  try {
    const deleted = await billingService.deleteBilling(req.tenant.id, req.params.documentId);
    if (!deleted || deleted.count === 0) {
      return res.status(404).json({ success: false, error: 'Cobrança não encontrada neste estabelecimento.' });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 7. SIMULADOR DE TESTE DE CHAT (HTTP — PROTEGIDO ANTI-IDOR + RATE LIMIT)
// =========================================================================
app.post('/api/tenants/:slug/test-chat', requireAuth, requireTenantAccess, chatSimRateLimiter, async (req, res) => {
  try {
    const {
      message,
      customerPhone = '5551999999999',
      customerName = '',
      media,
      audio,
      document,
      ephemeral = false,
      history = null
    } = req.body || {};
    const tenant = req.tenant;

    if (!message && !media && !audio && !document) {
      return res.status(400).json({ success: false, error: 'Envie uma mensagem, foto, áudio ou documento.' });
    }
    if (history !== null && history !== undefined && !Array.isArray(history)) {
      return res.status(400).json({ success: false, error: 'O histórico da conversa deve ser um array.' });
    }

    const aiResult = await messageQueueService.processQueueItemDirect({
      tenant,
      customerPhone,
      customerName,
      text: message,
      media,
      audio,
      document,
      ephemeral: Boolean(ephemeral),
      historyOverride: Array.isArray(history) ? history : null
    });

    res.json({
      success: true,
      tenant: tenant.name,
      customerPhone,
      ephemeral: Boolean(ephemeral),
      response: aiResult
    });
  } catch (err) {
    logger.error({ err: err.message }, 'Erro no endpoint de test-chat');
    res.status(500).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 7B. UPLOAD DE MÍDIAS (FOTOS ATÉ 5MB EM POSTGRESQL MediaAsset / VÍDEOS ATÉ 15MB)
// =========================================================================
const isVercelRuntime = Boolean(process.env.VERCEL);
const uploadsDir =
  process.env.UPLOADS_DIR ||
  (isVercelRuntime
    ? path.join('/tmp', 'neoxy-uploads')
    : path.join(__dirname, '..', 'uploads'));
const legacyUploadsDir = path.join(__dirname, '..', 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

function setSafeUploadHeaders(res, filenameOrMime = '') {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  const norm = String(filenameOrMime || '').toLowerCase();
  if (norm.endsWith('.pdf') || norm === 'application/pdf') {
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; object-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'"
    );
    return;
  }
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
}

// Serve arquivos do disco ou do banco PostgreSQL (MediaAsset) garantindo 100% de persistência em redeploys
app.get('/uploads/:filename', async (req, res, next) => {
  try {
    const filename = String(req.params.filename || '').trim();
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
      return res.status(400).json({ success: false, error: 'Nome de arquivo inválido.' });
    }
    if (filename.startsWith('chat-audio-') || filename.startsWith('chat-doc-')) {
      return res.status(404).json({ success: false, error: 'Arquivo privado.' });
    }

    setSafeUploadHeaders(res, filename);

    const primaryPath = path.join(uploadsDir, filename);
    if (fs.existsSync(primaryPath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(primaryPath);
    }

    const legacyPath = path.join(legacyUploadsDir, filename);
    if (fs.existsSync(legacyPath)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.sendFile(legacyPath);
    }

    const asset = await prismaClient.mediaAsset.findUnique({ where: { filename } });
    if (asset && asset.data) {
      const etag = `"${asset.id}"`;
      if (req.headers['if-none-match'] === etag) {
        return res.status(304).end();
      }
      res.setHeader('Content-Type', asset.mimeType || 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('ETag', etag);
      return res.send(Buffer.from(asset.data));
    }

    return next();
  } catch (err) {
    return next(err);
  }
});

// Stream autenticado de áudios/mídias privadas de conversas com suporte a HTTP Range e Anti-IDOR
app.get('/api/tenants/:slug/chat-media/:filename', requireAuth, requireTenantAccess, async (req, res, next) => {
  try {
    const filename = String(req.params.filename || '').trim();
    if (!/^chat-(?:audio|doc|media)-[a-zA-Z0-9_-]+\.[a-z0-9]{2,6}$/.test(filename)) {
      return res.status(400).json({ success: false, error: 'Arquivo de mídia inválido.' });
    }

    const asset = await prismaClient.mediaAsset.findFirst({
      where: {
        filename,
        tenantId: req.tenant.id
      }
    });
    if (!asset || !asset.data) {
      return res.status(404).json({ success: false, error: 'Mídia não encontrada.' });
    }

    const buf = Buffer.from(asset.data);
    const total = buf.length;
    res.setHeader('Content-Type', asset.mimeType || 'audio/ogg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = String(rangeHeader).match(/^bytes=(\d*)-(\d*)$/);
      if (!m) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      const start = m[1] ? Math.min(Number(m[1]), Math.max(0, total - 1)) : 0;
      const end = m[2] ? Math.min(Number(m[2]), Math.max(0, total - 1)) : Math.max(0, total - 1);
      if (start > end || start < 0) {
        res.setHeader('Content-Range', `bytes */${total}`);
        return res.status(416).end();
      }
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', end - start + 1);
      return res.status(206).send(buf.subarray(start, end + 1));
    }

    res.setHeader('Content-Length', total);
    return res.status(200).send(buf);
  } catch (err) {
    return next(err);
  }
});

app.use(
  '/uploads',
  express.static(uploadsDir, {
    setHeaders: (res, filePath) => {
      setSafeUploadHeaders(res, filePath);
    }
  })
);

app.post('/api/tenants/:slug/media/upload', requireAuth, requireTenantAccess, async (req, res) => {
  try {
    const { mimeType = '', fileBase64 = '' } = req.body || {};
    if (!fileBase64) {
      return res.status(400).json({ success: false, error: 'Nenhum arquivo enviado.' });
    }

    const match = String(fileBase64).match(/^data:([^;]+);base64,(.+)$/);
    const resolvedMime = (match ? match[1] : mimeType).toLowerCase();
    const rawB64 = match ? match[2] : String(fileBase64);
    const buffer = Buffer.from(rawB64, 'base64');

    // Validação estrita por allowlist de MIME + Magic Bytes (bloqueia SVG/HTML Stored XSS)
    const validated = validateMediaUpload(buffer, resolvedMime);
    const isVideo = validated.mediaType === 'video';

    const maxBytes = isVideo ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (buffer.length > maxBytes) {
      return res.status(400).json({
        success: false,
        error: isVideo
          ? 'Vídeo excede o limite máximo de 15 MB.'
          : 'Imagem excede o limite máximo de 5 MB.'
      });
    }

    // Extensão sempre derivada do MIME validado (nunca de fileName controlado pelo cliente)
    const safeFileName = `${req.tenant.slug}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}${validated.ext}`;

    // Imagens são gravadas diretamente no banco PostgreSQL (MediaAsset) para sobreviver a redeploys sem volume
    if (!isVideo) {
      await prismaClient.mediaAsset.create({
        data: {
          tenantId: req.tenant.id,
          filename: safeFileName,
          mimeType: validated.mime,
          sizeBytes: buffer.length,
          data: buffer
        }
      });
    }

    try {
      fs.writeFileSync(path.join(uploadsDir, safeFileName), buffer);
    } catch {
      // Cache em disco opcional para imagens já persistidas no banco
      if (isVideo) {
        throw new Error('Falha ao gravar arquivo de vídeo no servidor.');
      }
    }

    res.json({
      success: true,
      url: `/uploads/${safeFileName}`,
      mediaType: validated.mediaType,
      sizeBytes: buffer.length,
      persistedInDatabase: !isVideo
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 7B. CONFIGURAÇÃO DA CHAVE API GEMINI (IA & VISÃO DE FOTOS)
// =========================================================================
app.get('/api/system/ai-key/status', requireAuth, (req, res) => {
  const raw = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  const configured = Boolean(raw && raw !== 'sua-chave-gemini-aqui' && raw.length >= 10);
  const masked = configured ? `${raw.slice(0, 6)}...${raw.slice(-4)}` : '';
  res.json({ success: true, configured, masked });
});

app.post('/api/system/ai-key', requireAuth, requireSuperAdmin, (req, res) => {
  try {
    const apiKey = String(req.body?.apiKey || '').trim();
    if (!/^[A-Za-z0-9_-]{20,120}$/.test(apiKey)) {
      return res.status(400).json({
        success: false,
        error: 'Formato de chave Gemini inválido. Informe uma chave autêntica sem espaços ou quebras de linha (AIza...).'
      });
    }

    process.env.GEMINI_API_KEY = apiKey;

    const envPath = path.join(__dirname, '..', '.env');
    let envContent = '';
    if (fs.existsSync(envPath)) {
      envContent = fs.readFileSync(envPath, 'utf8');
    }

    if (/^GEMINI_API_KEY=.*$/m.test(envContent)) {
      envContent = envContent.replace(/^GEMINI_API_KEY=.*$/m, `GEMINI_API_KEY="${apiKey}"`);
    } else {
      const separator = envContent.length > 0 && !envContent.endsWith('\n') ? '\n' : '';
      envContent = `${envContent}${separator}GEMINI_API_KEY="${apiKey}"\n`;
    }

    fs.writeFileSync(envPath, envContent, 'utf8');

    const masked = `${apiKey.slice(0, 6)}...${apiKey.slice(-4)}`;
    logger.info({ masked }, 'GEMINI_API_KEY atualizada via painel');
    res.json({ success: true, configured: true, masked });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// =========================================================================
// 8. SERVIR FRONTEND WEB (LANDING PAGE + LOGIN + DASHBOARD ADAPTATIVO)
// =========================================================================
const webDistPath = path.join(__dirname, '..', 'web', 'dist');
const publicPath = path.join(__dirname, '..', 'public');

if (fs.existsSync(webDistPath)) {
  app.use(
    express.static(webDistPath, {
      redirect: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      }
    })
  );
}
if (fs.existsSync(publicPath)) {
  app.use(express.static(publicPath));
}

// Arquivos de SEO & AEO (Content-Type explícito para crawlers e mecanismos de IA)
app.get('/robots.txt', (req, res, next) => {
  const file = path.join(webDistPath, 'robots.txt');
  if (fs.existsSync(file)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.sendFile(file);
  }
  return next();
});

app.get('/sitemap.xml', (req, res, next) => {
  const file = path.join(webDistPath, 'sitemap.xml');
  if (fs.existsSync(file)) {
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.sendFile(file);
  }
  return next();
});

app.get('/llms.txt', (req, res, next) => {
  const file = path.join(webDistPath, 'llms.txt');
  if (fs.existsSync(file)) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.sendFile(file);
  }
  return next();
});

// Fallback SPA (prioriza HTML pré-renderizado específico da rota se existir em web/dist/<rota>/index.html)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path === '/health') {
    return next();
  }
  const cleanSub = req.path.replace(/^\/+|\/+$/g, '');
  if (cleanSub && /^[a-z0-9/_-]+$/i.test(cleanSub) && !cleanSub.includes('..')) {
    const prerendered = path.join(webDistPath, cleanSub, 'index.html');
    if (fs.existsSync(prerendered)) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      return res.sendFile(prerendered);
    }
  }
  const distIndex = path.join(webDistPath, 'index.html');
  if (fs.existsSync(distIndex)) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.sendFile(distIndex);
  }
  const publicIndex = path.join(publicPath, 'index.html');
  if (fs.existsSync(publicIndex)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return res.sendFile(publicIndex);
  }
  res.status(404).json({ error: 'Frontend não encontrado.' });
});

// Handler global de erros (oculta stack traces, SQL e detalhes internos em produção)
app.use(globalErrorHandler);

const { ensureDatabaseReady } = require('./database/bootstrap');

function startServer() {
  return app.listen(port, () => {
    logger.info(`🚀 Neoxy.ai Platform Server rodando em http://localhost:${port}`);
  });
}

if (require.main === module) {
  let httpServer = null;
  let shuttingDown = false;

  const gracefulShutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Sinal de desligamento recebido — drenando fila WhatsApp antes de encerrar...');
    try {
      if (httpServer) {
        await new Promise((resolve) => httpServer.close(() => resolve()));
      }
      await messageQueueService.drainPendingQueues(12000);
      await prismaClient.$disconnect().catch(() => {});
      await redisClient.disconnect().catch(() => {});
    } catch (err) {
      logger.warn({ err: err?.message || err }, 'Aviso durante graceful shutdown');
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  ensureDatabaseReady()
    .then(() => {
      agendaService.startScheduler();
      billingService.startDueDateScheduler();
      httpServer = startServer();
      // Reconcilia sessões WhatsApp em background mantendo conexões vivas após redeploy
      void whatsappSyncService.reconcileSessionsOnBoot().catch(() => {});
      return httpServer;
    })
    .catch((err) => {
      logger.error({ err }, 'Falha ao inicializar banco de dados');
      process.exit(1);
    });
}

module.exports = { app, startServer };
