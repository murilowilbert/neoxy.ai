const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { logger } = require('../config');

// =========================================================================
// 1. SECURITY HEADERS (CSP, Anti-Clickjacking, Anti-Sniffing)
// =========================================================================
function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('X-XSS-Protection', '0');

  // Content Security Policy compatível com React/Vite, Tailwind, Recharts, Three.js Draco (WASM/Worker) e Google Fonts
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https: http:",
    "media-src 'self' data: blob: https: http:",
    "connect-src 'self' data: blob: https: http: ws: wss:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');

  res.setHeader('Content-Security-Policy', csp);
  next();
}

// =========================================================================
// 2. CORS CONFIGURÁVEL E SEGURO
// =========================================================================
function buildCorsOptions() {
  const rawAllowed = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Requisições same-origin, curl/server-to-server ou Webhooks sem Origin
      if (!origin) return callback(null, true);

      if (rawAllowed.includes(origin)) {
        return callback(null, true);
      }

      // Em desenvolvimento local, permite localhost / 127.0.0.1 em qualquer porta
      if (process.env.NODE_ENV !== 'production') {
        try {
          const parsed = new URL(origin);
          if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
            return callback(null, true);
          }
        } catch {
          return callback(new Error('Origem CORS inválida.'));
        }
      }

      // Permite se não houver ALLOWED_ORIGINS explícito apenas para origens HTTP(S) válidas em ambiente não-estrito
      if (rawAllowed.length === 0 && process.env.STRICT_CORS !== 'true') {
        return callback(null, true);
      }

      return callback(new Error('Origem bloqueada pela política CORS.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'x-webhook-secret'],
    maxAge: 600
  };
}

// =========================================================================
// 3. RATE LIMITING EM MEMÓRIA (POR IP + BUCKET)
// =========================================================================
const rateLimitStores = new Map();

function createRateLimiter({
  windowMs = 60 * 1000,
  max = 120,
  keyPrefix = 'api',
  message = 'Muitas requisições em pouco tempo. Aguarde alguns instantes e tente novamente.'
} = {}) {
  const store = new Map();
  rateLimitStores.set(keyPrefix, store);

  // Limpeza periódica para evitar crescimento de memória
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store.entries()) {
      if (now >= entry.resetAt) store.delete(key);
    }
  }, Math.max(30000, windowMs));
  if (cleanupTimer.unref) cleanupTimer.unref();

  return function rateLimitMiddleware(req, res, next) {
    // Permite desabilitar rate limit somente em testes automatizados explícitos se necessário
    if (process.env.DISABLE_RATE_LIMIT === 'true') return next();

    const ip =
      (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    let entry = store.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
    }
    entry.count += 1;
    store.set(key, entry);

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      logger.warn({ ip, keyPrefix, path: req.originalUrl }, 'Rate limit excedido');
      return res.status(429).json({ success: false, error: message });
    }

    next();
  };
}

// =========================================================================
// 4. ANTI-XSS, ANTI-SCRIPT INJECTION & ANTI-PROTOTYPE POLLUTION
// =========================================================================
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Campos binários/base64 ou segredos que não devem ser confundidos com HTML/XSS
const SKIP_XSS_FIELDS = new Set([
  'fileBase64',
  'base64',
  'password',
  'passwordHash',
  'apiKey',
  'token',
  'media',
  'audio',
  'document',
  'signatureDataUrl'
]);

const XSS_PATTERNS = [
  /<\s*script\b[^>]*>/i,
  /<\s*\/\s*script\s*>/i,
  /<\s*(iframe|object|embed|applet|meta|link|base)\b[^>]*>/i,
  /<\s*svg\b[^>]*\bon[a-z]+\s*=/i,
  /<\s*[a-z][^>]*\bon(error|load|click|mouseover|mouseenter|focus|blur|submit|input|change|keydown|keyup)\s*=/i,
  /\b(javascript|vbscript)\s*:/i,
  /\bdata\s*:\s*text\/html/i
];

function containsXssPayload(str) {
  if (typeof str !== 'string' || str.length < 4) return false;
  return XSS_PATTERNS.some((re) => re.test(str));
}

function inspectAndSanitizeValue(value, keyName = '', depth = 0) {
  if (depth > 15) {
    return { blocked: true, reason: 'Payload aninhado além do limite seguro.' };
  }

  if (value === null || value === undefined) return { blocked: false, value };

  if (typeof value === 'string') {
    // Remove byte nulo (null-byte injection)
    const clean = value.replace(/\0/g, '');
    if (!SKIP_XSS_FIELDS.has(keyName) && containsXssPayload(clean)) {
      return {
        blocked: true,
        reason: `Conteúdo potencialmente malicioso (script/XSS) bloqueado no campo "${keyName || 'entrada'}".`
      };
    }
    return { blocked: false, value: clean };
  }

  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const res = inspectAndSanitizeValue(value[i], keyName, depth + 1);
      if (res.blocked) return res;
      out.push(res.value);
    }
    return { blocked: false, value: out };
  }

  if (typeof value === 'object') {
    const cleanObj = {};
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) {
        return {
          blocked: true,
          reason: `Chave proibida ("${key}") bloqueada por proteção contra Prototype Pollution.`
        };
      }
      const res = inspectAndSanitizeValue(value[key], key, depth + 1);
      if (res.blocked) return res;
      cleanObj[key] = res.value;
    }
    return { blocked: false, value: cleanObj };
  }

  return { blocked: false, value };
}

function sanitizeRequestPayload(req, res, next) {
  // Webhooks externos da Evolution API carregam payloads crus do WhatsApp (mensagens de clientes finais)
  if (req.path === '/api/webhooks/whatsapp') {
    return next();
  }

  const sections = ['params', 'query', 'body'];
  for (const sec of sections) {
    if (req[sec] && typeof req[sec] === 'object') {
      const check = inspectAndSanitizeValue(req[sec], sec, 0);
      if (check.blocked) {
        logger.warn(
          { path: req.originalUrl, method: req.method, reason: check.reason },
          'Requisição bloqueada por política anti-XSS / Prototype Pollution'
        );
        return res.status(400).json({
          success: false,
          error: check.reason
        });
      }
      req[sec] = check.value;
    }
  }

  next();
}

// =========================================================================
// 5. VALIDAÇÃO DE SLUG, URL SEGURA E ANTI-SSRF
// =========================================================================
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,63}$/;

function isValidSlug(slug) {
  return typeof slug === 'string' && SLUG_REGEX.test(slug);
}

function validateSafeExternalUrl(rawUrl, { allowRelative = false } = {}) {
  if (rawUrl === undefined || rawUrl === null || String(rawUrl).trim() === '') {
    return null;
  }
  const str = String(rawUrl).trim();
  if (allowRelative && str.startsWith('/uploads/') && !str.includes('..') && !str.includes('\\')) {
    return str;
  }
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    throw new Error('URL inválida. Informe um endereço completo começando com https:// ou http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Protocolo de URL não permitido. Use apenas https:// ou http://.');
  }
  return parsed.toString();
}

function isPrivateIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true; // 10.0.0.0/8
    if (parts[0] === 127) return true; // 127.0.0.0/8 loopback
    if (parts[0] === 0) return true; // 0.0.0.0/8
    if (parts[0] === 169 && parts[1] === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true; // 172.16.0.0/12
    if (parts[0] === 192 && parts[1] === 168) return true; // 192.168.0.0/16
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80:')) return true; // link-local
    if (lower.startsWith('::ffff:')) {
      return isPrivateIp(lower.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  const safeUrl = validateSafeExternalUrl(rawUrl, { allowRelative: false });
  if (!safeUrl) {
    throw new Error('URL externa não informada.');
  }
  const parsed = new URL(safeUrl);
  const host = parsed.hostname.toLowerCase();

  if (parsed.username || parsed.password) {
    throw new Error('URLs com credenciais embutidas não são permitidas.');
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error('Endereço interno/local bloqueado por política Anti-SSRF.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('IP privado ou de metadados bloqueado por política Anti-SSRF.');
    }
    return safeUrl;
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    for (const record of resolved) {
      if (isPrivateIp(record.address)) {
        throw new Error('O domínio aponta para um IP interno bloqueado por política Anti-SSRF.');
      }
    }
  } catch (err) {
    if (err.message.includes('Anti-SSRF')) throw err;
    throw new Error('Não foi possível resolver com segurança o domínio informado.');
  }

  return safeUrl;
}

// =========================================================================
// 6. VALIDAÇÃO DE UPLOAD POR ALLOWLIST + MAGIC BYTES (ANTI-STORED-XSS)
// =========================================================================
const ALLOWED_MEDIA_MIMES = {
  'image/jpeg': { ext: '.jpg', mediaType: 'image' },
  'image/jpg': { ext: '.jpg', mediaType: 'image' },
  'image/png': { ext: '.png', mediaType: 'image' },
  'image/webp': { ext: '.webp', mediaType: 'image' },
  'image/gif': { ext: '.gif', mediaType: 'image' },
  'video/mp4': { ext: '.mp4', mediaType: 'video' },
  'video/webm': { ext: '.webm', mediaType: 'video' }
};

function detectMagicMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  // WebP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  // MP4: ....ftyp
  if (buf.toString('ascii', 4, 8) === 'ftyp') return 'video/mp4';
  // WebM / EBML: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'video/webm';

  return null;
}

function validateMediaUpload(buffer, declaredMime = '') {
  const normDeclared = String(declaredMime || '').toLowerCase().split(';')[0].trim();

  if (normDeclared && !ALLOWED_MEDIA_MIMES[normDeclared]) {
    throw new Error(
      'Formato não permitido por segurança. Envie apenas JPG, PNG, WebP, GIF, MP4 ou WebM (SVG e HTML são bloqueados).'
    );
  }

  const detectedMime = detectMagicMime(buffer);
  if (!detectedMime || !ALLOWED_MEDIA_MIMES[detectedMime]) {
    throw new Error(
      'Assinatura do arquivo inválida ou formato não suportado. Envie uma imagem (JPG/PNG/WebP/GIF) ou vídeo (MP4/WebM) autêntico.'
    );
  }

  const spec = ALLOWED_MEDIA_MIMES[detectedMime];
  return {
    mime: detectedMime,
    ext: spec.ext,
    mediaType: spec.mediaType
  };
}

/**
 * Valida anexos do módulo Vendas / Orçamentos (fotos + PDF + Office + TXT) com verificação de Magic Bytes.
 * Bloqueia estritamente SVG, HTML, scripts e executáveis (OWASP Stored XSS / Unrestricted Upload).
 */
function validateQuoteAttachmentUpload(buffer, declaredMime = '', originalFileName = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) {
    throw new Error('Arquivo vazio ou corrompido.');
  }
  const normDeclared = String(declaredMime || '').toLowerCase().split(';')[0].trim();
  const extFromName = String(originalFileName || '').toLowerCase().split('.').pop() || '';

  const blockedMimes = new Set([
    'image/svg+xml',
    'text/html',
    'application/xhtml+xml',
    'application/javascript',
    'text/javascript',
    'application/x-msdownload',
    'application/x-sh'
  ]);
  if (blockedMimes.has(normDeclared) || ['svg', 'html', 'htm', 'js', 'mjs', 'exe', 'bat', 'cmd', 'sh', 'php'].includes(extFromName)) {
    throw new Error('Tipo de arquivo bloqueado por segurança. Envie fotos (JPG, PNG, WebP) ou documentos (PDF, DOCX, XLSX, TXT).');
  }

  // 1. Imagens (JPG, PNG, WebP)
  const imgMime = detectMagicMime(buffer);
  if (imgMime && imgMime.startsWith('image/')) {
    const spec = ALLOWED_MEDIA_MIMES[imgMime];
    return { mime: imgMime, ext: spec.ext, mediaType: 'image' };
  }

  // 2. PDF (%PDF)
  if (buffer.slice(0, 4).toString('ascii') === '%PDF') {
    return { mime: 'application/pdf', ext: '.pdf', mediaType: 'document' };
  }

  // 3. Office OpenXML (DOCX / XLSX -> assinatura ZIP PK\x03\x04)
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05)) {
    if (extFromName === 'xlsx' || normDeclared.includes('spreadsheetml')) {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ext: '.xlsx',
        mediaType: 'document'
      };
    }
    if (extFromName === 'docx' || normDeclared.includes('wordprocessingml')) {
      return {
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ext: '.docx',
        mediaType: 'document'
      };
    }
  }

  // 4. Office legado OLE2 (.doc / .xls -> D0 CF 11 E0)
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    if (extFromName === 'xls' || normDeclared === 'application/vnd.ms-excel') {
      return { mime: 'application/vnd.ms-excel', ext: '.xls', mediaType: 'document' };
    }
    if (extFromName === 'doc' || normDeclared === 'application/msword') {
      return { mime: 'application/msword', ext: '.doc', mediaType: 'document' };
    }
  }

  // 5. Texto simples (.txt) sem tags HTML/script
  if (normDeclared === 'text/plain' || extFromName === 'txt') {
    const snippet = buffer.slice(0, 4096).toString('utf8');
    if (containsXssPayload(snippet) || /<\s*html\b/i.test(snippet)) {
      throw new Error('Conteúdo HTML/script não é permitido em anexos de texto.');
    }
    return { mime: 'text/plain', ext: '.txt', mediaType: 'document' };
  }

  throw new Error('Formato de anexo não suportado. Envie imagens (JPG, PNG, WebP) ou documentos (PDF, DOC, DOCX, XLS, XLSX, TXT).');
}

// =========================================================================
// 7. COMPARAÇÃO EM TEMPO CONSTANTE (ANTI-TIMING ATTACK)
// =========================================================================
function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

// =========================================================================
// 8. RATE LIMIT ANTI-FORÇA BRUTA NO LOGIN (IP + E-MAIL · MÁX 5 FALHAS / 15 MIN)
// =========================================================================
function extractClientIp(req) {
  return (
    (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
    req.ip ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

function createLoginBruteForceGuard({
  windowMs = 15 * 60 * 1000,
  maxFailedPerAccount = 5,
  maxFailedPerIp = 25,
  message = 'Muitas tentativas incorretas de login. Aguarde 15 minutos e tente novamente.'
} = {}) {
  const accountStore = new Map();
  const ipStore = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of accountStore.entries()) {
      if (now >= v.resetAt) accountStore.delete(k);
    }
    for (const [k, v] of ipStore.entries()) {
      if (now >= v.resetAt) ipStore.delete(k);
    }
  }, Math.max(60000, windowMs));
  if (cleanup.unref) cleanup.unref();

  function getKeys(req, rawEmail) {
    const ip = extractClientIp(req);
    const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
    return {
      ip,
      email,
      accountKey: email ? `${ip}:${email}` : null
    };
  }

  function middleware(req, res, next) {
    if (process.env.DISABLE_RATE_LIMIT === 'true') return next();

    const { ip, accountKey } = getKeys(req, req.body?.email);
    const now = Date.now();

    const ipEntry = ipStore.get(ip);
    if (ipEntry && now < ipEntry.resetAt && ipEntry.count >= maxFailedPerIp) {
      const retryAfterSec = Math.max(1, Math.ceil((ipEntry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(maxFailedPerIp));
      res.setHeader('X-RateLimit-Remaining', '0');
      logger.warn({ ip, reason: 'ip_cap' }, 'Login bloqueado por proteção anti-força bruta');
      return res.status(429).json({ success: false, error: message });
    }

    if (accountKey) {
      const accEntry = accountStore.get(accountKey);
      if (accEntry && now < accEntry.resetAt && accEntry.count >= maxFailedPerAccount) {
        const retryAfterSec = Math.max(1, Math.ceil((accEntry.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.setHeader('X-RateLimit-Limit', String(maxFailedPerAccount));
        res.setHeader('X-RateLimit-Remaining', '0');
        logger.warn({ ip, accountKey }, 'Login bloqueado após 5 tentativas incorretas');
        return res.status(429).json({ success: false, error: message });
      }
      const remaining = Math.max(
        0,
        maxFailedPerAccount - (accEntry && now < accEntry.resetAt ? accEntry.count : 0)
      );
      res.setHeader('X-RateLimit-Limit', String(maxFailedPerAccount));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
    }

    next();
  }

  function recordFailure(req, rawEmail) {
    if (process.env.DISABLE_RATE_LIMIT === 'true') return;
    const { ip, accountKey } = getKeys(req, rawEmail);
    const now = Date.now();

    let ipEntry = ipStore.get(ip);
    if (!ipEntry || now >= ipEntry.resetAt) {
      ipEntry = { count: 0, resetAt: now + windowMs };
    }
    ipEntry.count += 1;
    ipStore.set(ip, ipEntry);

    if (accountKey) {
      let accEntry = accountStore.get(accountKey);
      if (!accEntry || now >= accEntry.resetAt) {
        accEntry = { count: 0, resetAt: now + windowMs };
      }
      accEntry.count += 1;
      accountStore.set(accountKey, accEntry);
    }
  }

  function recordSuccess(req, rawEmail) {
    const { accountKey } = getKeys(req, rawEmail);
    if (accountKey) {
      accountStore.delete(accountKey);
    }
  }

  return { middleware, recordFailure, recordSuccess };
}

// =========================================================================
// 9. VALIDAÇÃO ESTRITA DE SCHEMA PARA LOGIN (ANTI-TYPE CONFUSION)
// =========================================================================
function validateLoginPayload(req, res, next) {
  const { email, password } = req.body || {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ success: false, error: 'Informe e-mail e senha válidos.' });
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    return res.status(400).json({ success: false, error: 'Informe um endereço de e-mail válido.' });
  }
  if (!password || password.length > 200) {
    return res.status(400).json({ success: false, error: 'Informe sua senha.' });
  }
  req.body.email = cleanEmail;
  next();
}

// =========================================================================
// 10. OCULTAÇÃO DE DETALHES INTERNOS DE ERRO (PRODUÇÃO & VAZAMENTO SQL/STACK)
// =========================================================================
const SENSITIVE_ERROR_PATTERNS = [
  /prisma/i,
  /sqlite_/i,
  /postgres/i,
  /econnrefused/i,
  /enoent/i,
  /select\s+.+\s+from\s+/i,
  /insert\s+into\s+/i,
  /update\s+.+\s+set\s+/i,
  /delete\s+from\s+/i,
  /\bat\s+[a-z0-9_$.]+\s*\(/i,
  /[a-z]:\\users\\/i,
  /\/app\/src\//i
];

const GENERIC_SERVER_ERROR = 'Ocorreu um erro interno. Tente novamente em instantes.';

function looksLikeTechnicalError(msg) {
  if (typeof msg !== 'string' || !msg) return false;
  return SENSITIVE_ERROR_PATTERNS.some((re) => re.test(msg));
}

function protectErrorResponses(req, res, next) {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 500 && body && typeof body === 'object') {
      const rawErr = typeof body.error === 'string' ? body.error : '';
      const isProd = process.env.NODE_ENV === 'production';
      if (rawErr && (isProd || looksLikeTechnicalError(rawErr))) {
        logger.error(
          { path: req.originalUrl, method: req.method, statusCode: res.statusCode, rawError: rawErr },
          'Erro 5xx sanitizado antes de responder ao cliente'
        );
        const safeBody = { ...body, error: GENERIC_SERVER_ERROR };
        delete safeBody.stack;
        delete safeBody.details;
        return originalJson(safeBody);
      }
      if ('stack' in body || 'details' in body) {
        const safeBody = { ...body };
        delete safeBody.stack;
        delete safeBody.details;
        return originalJson(safeBody);
      }
    }
    return originalJson(body);
  };
  next();
}

function globalErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Formato JSON inválido na requisição.'
    });
  }

  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: 'O arquivo ou conteúdo enviado excede o tamanho máximo permitido.'
    });
  }

  logger.error(
    { path: req.originalUrl, method: req.method, err: err?.message, stack: err?.stack },
    'Erro não tratado capturado pelo handler global'
  );
  return res.status(500).json({
    success: false,
    error: GENERIC_SERVER_ERROR
  });
}

module.exports = {
  securityHeaders,
  buildCorsOptions,
  createRateLimiter,
  createLoginBruteForceGuard,
  validateLoginPayload,
  sanitizeRequestPayload,
  protectErrorResponses,
  globalErrorHandler,
  containsXssPayload,
  isValidSlug,
  validateSafeExternalUrl,
  assertSafePublicUrl,
  validateMediaUpload,
  validateQuoteAttachmentUpload,
  timingSafeEqualStr
};
