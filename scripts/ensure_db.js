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
  // e atualiza somente slides legados v1 / senhas demo legadas ("neoxy123" -> "neo123") sem tocar em dados de clientes
  if (postgres && String(process.env.AUTO_SEED_IF_EMPTY || 'true').toLowerCase() !== 'false') {
    let prisma = null;
    try {
      const { PrismaClient } = require('@prisma/client');
      const bcrypt = require('bcryptjs');
      prisma = new PrismaClient();
      const count = await prisma.user.count();
      if (count === 0) {
        console.log('[NEO] Banco vazio detectado — aplicando seed inicial de demonstração...');
        execSync('node prisma/seed.js', { cwd: ROOT, stdio: 'inherit' });
      } else {
        // 1. Migração segura de senha demo legada (somente se ainda for exatamente "neoxy123")
        const demoEmails = [
          'admin@neoxy.ai',
          'contato@ferragensmarlene.com.br',
          'contato@petshopamigofiel.com.br',
          'contato@primecontabil.com.br',
          'contato@desentupidoraguri.com.br',
          'contato@brasaemalte.com.br'
        ];
        const demoUsers = await prisma.user.findMany({
          where: { email: { in: demoEmails } },
          select: { id: true, email: true, passwordHash: true }
        });
        let neoHash = null;
        for (const u of demoUsers) {
          if (u.passwordHash && (await bcrypt.compare('neoxy123', u.passwordHash))) {
            if (!neoHash) neoHash = await bcrypt.hash('neo123', 10);
            await prisma.user.update({ where: { id: u.id }, data: { passwordHash: neoHash } });
          }
        }

        // 2. Atualização automática dos slides de login caso ainda existam slides legados "Neoxy" / v1
        const slides = await prisma.authSlide.findMany();
        const hasLegacySlide = slides.some(
          (s) =>
            String(s.badge || '').toLowerCase().includes('neoxy') ||
            String(s.title || '').includes('Ordens de Serviço em 4 Etapas')
        );
        if (hasLegacySlide) {
          await prisma.authSlide.deleteMany({});
          await prisma.authSlide.createMany({
            data: [
              {
                title: 'Landing Pages & Agregador de Links',
                subtitle: 'Páginas sob medida e links na bio com cupons, carrosséis interativos e métricas em tempo real.',
                badge: 'Web · NEO',
                imageUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80',
                sortOrder: 1,
                active: true
              },
              {
                title: 'Agentes de IA 24h em Múltiplos Canais',
                subtitle: 'Atendimento humanizado no WhatsApp, Instagram e e-mail com transbordo imediato para a equipe.',
                badge: 'IA Multicanal',
                imageUrl: 'https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=1200&q=80',
                sortOrder: 2,
                active: true
              },
              {
                title: 'Painel Unificado, Agenda & Operação',
                subtitle: 'Catálogo, clientes, agenda e atendimento em um único painel isolado para cada empresa.',
                badge: 'Plataforma NEO',
                imageUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=80',
                sortOrder: 3,
                active: true
              }
            ]
          });
          console.log('[NEO] Slides legados da tela de login atualizados para a identidade NEO.');
        }
      }
    } catch (err) {
      console.warn('[NEO] Aviso ao checar seed/migração inicial:', err?.message || err);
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
