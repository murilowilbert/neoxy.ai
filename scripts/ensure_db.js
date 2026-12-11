const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(ROOT, 'prisma', 'schema.prisma');
const CLIENT_DIR = path.join(ROOT, 'node_modules', '.prisma', 'client');
const HASH_MARKER = path.join(ROOT, 'node_modules', '.prisma', '.neoxy-schema-hash');

function isPostgresUrl() {
  const envUrl = String(process.env.DATABASE_URL || '').trim();
  return /^postgres(ql)?:\/\//i.test(envUrl);
}

function syncSchemaProviderIfNeeded() {
  if (!fs.existsSync(SCHEMA_PATH)) return;
  const targetProvider = isPostgresUrl() ? 'postgresql' : 'sqlite';
  const raw = fs.readFileSync(SCHEMA_PATH, 'utf8');
  const next = raw.replace(
    /(datasource\s+db\s*\{[\s\S]*?provider\s*=\s*")[^"]+(")/,
    `$1${targetProvider}$2`
  );
  if (next !== raw) {
    fs.writeFileSync(SCHEMA_PATH, next, 'utf8');
    console.log(`[Neoxy] Provider Prisma ajustado automaticamente para "${targetProvider}".`);
  }
}

function resolveDbPath() {
  const envUrl = process.env.DATABASE_URL || '';
  if (envUrl.startsWith('file:')) {
    const rel = envUrl.slice('file:'.length);
    return path.isAbsolute(rel) ? rel : path.resolve(ROOT, 'prisma', rel);
  }
  return path.join(ROOT, 'prisma', 'neoxy.db');
}

function computeSchemaHash() {
  const content = fs.readFileSync(SCHEMA_PATH, 'utf8');
  return crypto.createHash('sha256').update(content).digest('hex');
}

async function main() {
  if (!fs.existsSync(SCHEMA_PATH)) return;

  syncSchemaProviderIfNeeded();

  const postgres = isPostgresUrl();
  const currentHash = computeSchemaHash();
  const savedHash = fs.existsSync(HASH_MARKER)
    ? fs.readFileSync(HASH_MARKER, 'utf8').trim()
    : '';
  const dbExists = postgres ? true : fs.existsSync(resolveDbPath());
  const clientExists = fs.existsSync(CLIENT_DIR);

  if (!postgres && currentHash === savedHash && dbExists && clientExists) {
    return;
  }

  console.log(
    `[Neoxy] Sincronizando Prisma Client e banco (${postgres ? 'PostgreSQL' : 'SQLite'})...`
  );
  execSync('npx prisma generate', { cwd: ROOT, stdio: 'inherit' });
  execSync('npx prisma db push --skip-generate', { cwd: ROOT, stdio: 'inherit' });

  // Em PostgreSQL de produção recém-criado, popula o seed inicial automaticamente se estiver vazio
  if (postgres && String(process.env.AUTO_SEED_IF_EMPTY || 'true').toLowerCase() !== 'false') {
    let prisma = null;
    try {
      const { PrismaClient } = require('@prisma/client');
      prisma = new PrismaClient();
      const count = await prisma.user.count();
      if (count === 0) {
        console.log('[Neoxy] Banco vazio detectado — aplicando seed inicial de demonstração...');
        execSync('node prisma/seed.js', { cwd: ROOT, stdio: 'inherit' });
      }
    } catch (err) {
      console.warn('[Neoxy] Aviso ao checar seed inicial:', err?.message || err);
    } finally {
      if (prisma) await prisma.$disconnect().catch(() => {});
    }
  }

  try {
    fs.mkdirSync(path.dirname(HASH_MARKER), { recursive: true });
    fs.writeFileSync(HASH_MARKER, currentHash, 'utf8');
  } catch {
    // Ignora caso não consiga gravar marcador
  }

  console.log('[Neoxy] Banco de dados e Prisma Client sincronizados com sucesso!');
}

main().catch((err) => {
  console.error('[Neoxy] Erro em ensure_db.js:', err);
  process.exit(1);
});
