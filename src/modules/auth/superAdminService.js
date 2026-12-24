/**
 * Autenticação Exclusiva do Super Admin da Plataforma — NEO
 *
 * Isolada das contas das empresas (`POST /api/auth/login`):
 *  - Usa segredo JWT distinto (`SUPER_ADMIN_JWT_SECRET` ou derivado isolado de `JWT_SECRET`).
 *  - Valida credenciais contra variáveis do servidor (`SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD_HASH` /
 *    `SUPER_ADMIN_PASSWORD`) com fallback seguro para o usuário `SUPER_ADMIN` ativo no banco somente
 *    quando senha/hash de ambiente não estiverem definidos.
 *  - Emite tokens com `tokenScope: 'super_admin'` e `superAdminVerified: true`.
 *  - Nunca exige associação em `TenantMember` e nunca aceita contas `USER`.
 */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const prisma = require('../../database/prisma');
const { logger } = require('../../config');

const DUMMY_BCRYPT_HASH = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8l4yK1zM8R1Y1mC0vP7hE7tX2K9w2W';
const ADMIN_JWT_EXPIRES_IN = '12h';

function getSuperAdminJwtSecret() {
  const explicit = String(process.env.SUPER_ADMIN_JWT_SECRET || '').trim();
  if (explicit) return explicit;
  const base = String(process.env.JWT_SECRET || 'neoxy-super-secret-jwt-key-2026');
  return `${base}:neo-super-admin-scope-v1`;
}

function getConfiguredAdminEmail() {
  return String(process.env.SUPER_ADMIN_EMAIL || 'admin@neoxy.ai').trim().toLowerCase();
}

function safeStringEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateSuperAdminToken(adminIdentity) {
  return jwt.sign(
    {
      id: adminIdentity.id,
      email: adminIdentity.email,
      name: adminIdentity.name || 'Super Admin NEO',
      role: 'SUPER_ADMIN',
      tokenScope: 'super_admin',
      superAdminVerified: true
    },
    getSuperAdminJwtSecret(),
    { expiresIn: ADMIN_JWT_EXPIRES_IN, algorithm: 'HS256' }
  );
}

function verifySuperAdminToken(token) {
  const decoded = jwt.verify(String(token || ''), getSuperAdminJwtSecret(), { algorithms: ['HS256'] });
  if (
    !decoded ||
    decoded.role !== 'SUPER_ADMIN' ||
    decoded.tokenScope !== 'super_admin' ||
    decoded.superAdminVerified !== true
  ) {
    throw new Error('Token não possui privilégio de Super Admin verificado.');
  }
  return decoded;
}

async function loginSuperAdmin(email, password) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');
  const envEmail = getConfiguredAdminEmail();
  const envHash = String(process.env.SUPER_ADMIN_PASSWORD_HASH || '').trim();
  const envPassword = String(process.env.SUPER_ADMIN_PASSWORD || '');

  // 1. Credencial explícita definida no servidor via .env (prioridade máxima)
  if (envHash || envPassword) {
    if (!safeStringEqual(normalizedEmail, envEmail)) {
      await bcrypt.compare(rawPassword, DUMMY_BCRYPT_HASH).catch(() => {});
      throw new Error('Credenciais administrativas inválidas.');
    }

    let ok = false;
    if (envHash) {
      ok = await bcrypt.compare(rawPassword, envHash).catch(() => false);
    } else if (envPassword) {
      ok = safeStringEqual(rawPassword, envPassword);
    }
    if (!ok) {
      throw new Error('Credenciais administrativas inválidas.');
    }

    const dbAdmin = await prisma.user
      .findFirst({ where: { email: envEmail, role: 'SUPER_ADMIN' }, select: { id: true, name: true, email: true } })
      .catch(() => null);

    const adminIdentity = {
      id: dbAdmin?.id || 'env-super-admin',
      email: envEmail,
      name: dbAdmin?.name || 'Administrador NEO',
      role: 'SUPER_ADMIN'
    };

    const token = generateSuperAdminToken(adminIdentity);
    return { token, admin: adminIdentity };
  }

  // 2. Fallback para conta SUPER_ADMIN cadastrada no banco (somente dev/instalação sem env hash)
  const dbAdmin = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, name: true, email: true, passwordHash: true, role: true }
  });

  if (!dbAdmin || dbAdmin.role !== 'SUPER_ADMIN') {
    await bcrypt.compare(rawPassword, DUMMY_BCRYPT_HASH).catch(() => {});
    throw new Error('Credenciais administrativas inválidas.');
  }

  const valid = await bcrypt.compare(rawPassword, dbAdmin.passwordHash);
  if (!valid) {
    throw new Error('Credenciais administrativas inválidas.');
  }

  if (process.env.NODE_ENV === 'production') {
    logger.warn(
      { email: normalizedEmail },
      'SUPER_ADMIN_PASSWORD_HASH não definido em produção — usando hash do usuário SUPER_ADMIN no banco.'
    );
  }

  const adminIdentity = {
    id: dbAdmin.id,
    email: dbAdmin.email,
    name: dbAdmin.name || 'Administrador NEO',
    role: 'SUPER_ADMIN'
  };
  const token = generateSuperAdminToken(adminIdentity);
  return { token, admin: adminIdentity };
}

module.exports = {
  getSuperAdminJwtSecret,
  getConfiguredAdminEmail,
  generateSuperAdminToken,
  verifySuperAdminToken,
  loginSuperAdmin
};
