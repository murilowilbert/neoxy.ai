const authService = require('./authService');
const superAdminService = require('./superAdminService');
const tenantService = require('../tenants/tenantService');
const prisma = require('../../database/prisma');
const { isValidSlug } = require('../../middleware/security');

function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, error: 'Autenticação necessária.' });
    }

    const token = authHeader.split(' ')[1];
    let decoded = null;
    try {
      decoded = superAdminService.verifySuperAdminToken(token);
    } catch {
      decoded = authService.verifyToken(token);
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, error: 'Sessão inválida ou expirada.' });
  }
}

function requireSuperAdmin(req, res, next) {
  if (
    !req.user ||
    req.user.role !== 'SUPER_ADMIN' ||
    req.user.tokenScope !== 'super_admin' ||
    req.user.superAdminVerified !== true
  ) {
    return res.status(403).json({
      success: false,
      error: 'Acesso restrito ao administrador global autenticado pelo servidor.'
    });
  }
  next();
}

async function requireTenantAccess(req, res, next) {
  try {
    const slug = req.params.slug || req.body.slug || req.query.slug;
    if (!slug) {
      return res.status(400).json({ success: false, error: 'Identificador do estabelecimento (slug) não informado.' });
    }
    if (!isValidSlug(String(slug))) {
      return res.status(400).json({ success: false, error: 'Identificador do estabelecimento inválido.' });
    }

    const tenant = await tenantService.getTenantBySlug(slug);
    if (!tenant) {
      return res.status(404).json({ success: false, error: 'Estabelecimento não encontrado.' });
    }

    if (req.user.role === 'SUPER_ADMIN') {
      req.tenant = tenant;
      return next();
    }

    const membership = await prisma.tenantMember.findUnique({
      where: {
        userId_tenantId: {
          userId: req.user.id,
          tenantId: tenant.id
        }
      }
    });

    if (!membership) {
      return res.status(403).json({
        success: false,
        error: 'Você não tem permissão para acessar este estabelecimento.'
      });
    }

    req.tenant = tenant;
    req.memberRole = membership.role;
    next();
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

function requireModule(moduleName) {
  return (req, res, next) => {
    if (!req.tenant) {
      return res.status(400).json({ success: false, error: 'Contexto do estabelecimento não carregado.' });
    }

    if (req.user && req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    const enabledModules = req.tenant.parsedModules || [];
    if (!enabledModules.includes(moduleName)) {
      return res.status(403).json({
        success: false,
        error: `O módulo "${moduleName}" não está habilitado para o perfil deste estabelecimento.`
      });
    }
    next();
  };
}

function isQuoteOnlyAllowedRoute(method, subPath) {
  const m = String(method || '').toUpperCase();
  const p = String(subPath || '/').replace(/\/+$/, '') || '/';
  if (m === 'GET') {
    if (
      p === '/' ||
      p === '/sales/config' ||
      p === '/services' ||
      p === '/equipment' ||
      p === '/professionals' ||
      p === '/clients' ||
      p === '/contacts'
    ) {
      return true;
    }
    if (/^\/sales\/[^/]+\/pdf$/i.test(p)) return true;
    return false;
  }
  if (m === 'POST') {
    if (
      p === '/sales' ||
      p === '/sales/pix-qrcode' ||
      p === '/sales/attachments/upload'
    ) {
      return true;
    }
    if (/^\/sales\/[^/]+\/send-whatsapp$/i.test(p)) return true;
    return false;
  }
  return false;
}

function enforceQuoteOnlyGuard(req, res, next) {
  if (!req.user || req.user.role === 'SUPER_ADMIN') return next();
  if (req.memberRole !== 'QUOTE_ONLY') return next();
  if (isQuoteOnlyAllowedRoute(req.method, req.path)) {
    return next();
  }
  return res.status(403).json({
    success: false,
    error: 'Seu acesso é restrito à criação de novos orçamentos.'
  });
}

function requireTenantOwnerOrAdmin(req, res, next) {
  if (req.user && req.user.role === 'SUPER_ADMIN') return next();
  if (req.memberRole === 'OWNER') return next();
  return res.status(403).json({
    success: false,
    error: 'Apenas o proprietário ou administrador pode gerenciar acessos da empresa.'
  });
}

module.exports = {
  requireAuth,
  requireSuperAdmin,
  requireTenantAccess,
  requireModule,
  enforceQuoteOnlyGuard,
  requireTenantOwnerOrAdmin
};
