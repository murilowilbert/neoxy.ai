/**
 * Entrypoint Serverless da Vercel para a API Express da Neoxy.ai.
 *
 * Para ambientes de teste sem banco externo configurado:
 * - Copia o SQLite pré-populado no build (prisma/neoxy.db) para /tmp/neoxy.db
 *   (único diretório gravável em Serverless Functions) e aponta DATABASE_URL para ele.
 */
const fs = require('fs');
const path = require('path');

if (process.env.VERCEL) {
  const currentDbUrl = String(process.env.DATABASE_URL || '').trim();
  const usesLocalSqlite = !currentDbUrl || currentDbUrl.startsWith('file:');

  if (usesLocalSqlite) {
    const tmpDbPath = '/tmp/neoxy.db';
    if (!fs.existsSync(tmpDbPath)) {
      const candidates = [
        path.join(process.cwd(), 'prisma', 'neoxy.db'),
        path.join(__dirname, '..', 'prisma', 'neoxy.db')
      ];
      const bundled = candidates.find((p) => fs.existsSync(p));
      if (bundled) {
        fs.copyFileSync(bundled, tmpDbPath);
      }
    }
    process.env.DATABASE_URL = `file:${tmpDbPath}`;
  }
}

const { app } = require('../src/server');

module.exports = app;
