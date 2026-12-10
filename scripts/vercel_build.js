/**
 * Script de build oficial para deploy de teste na Vercel.
 * 1) Gera Prisma Client (incluindo binaryTarget rhel-openssl-3.0.x)
 * 2) Cria e popula o banco SQLite demo em prisma/neoxy.db (empacotado na função api/index.js)
 * 3) Instala e compila o frontend React/Vite em web/dist
 */
const { execSync } = require('child_process');
const path = require('path');

const rootDir = path.join(__dirname, '..');

function run(cmd, extraEnv = {}) {
  console.log(`\n[vercel-build] > ${cmd}`);
  execSync(cmd, {
    cwd: rootDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      ...extraEnv
    }
  });
}

const dbEnv = {
  DATABASE_URL: process.env.DATABASE_URL || 'file:./neoxy.db'
};

run('npx prisma generate', dbEnv);
run('npx prisma db push --skip-generate --accept-data-loss', dbEnv);
run('node prisma/seed.js', dbEnv);
run('npm --prefix web install --no-audit --no-fund');
run('npm --prefix web run build');

console.log('\n[vercel-build] ✅ Build completo para Vercel (API + SQLite demo + web/dist)!\n');
