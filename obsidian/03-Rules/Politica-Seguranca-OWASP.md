---
title: Política de Segurança OWASP — Neoxy.ai
tags: [seguranca, owasp, xss, idor, ssrf, rules]
updated: 2026-12-05
---

# 🔐 Política de Segurança OWASP — Neoxy.ai

Diretrizes obrigatórias de segurança aplicadas no backend (`src/middleware/security.js`, `src/server.js`, `src/modules/**`) e frontend (`web/src/lib/safeUrl.ts`).

## 1. Anti-IDOR e Isolamento Multi-Tenant (OWASP A01: Broken Access Control)
- **Toda rota `/api/tenants/:slug/*`** exige `requireAuth` + `requireTenantAccess` (nunca deixar `GET /api/tenants`, `GET /api/tenants/:slug`, `POST /api/tenants` ou `test-chat` sem autenticação).
- **Verificação por `tenantId` em todo UPDATE/DELETE:** Nunca executar `prisma.<model>.update({ where: { id } })` sem antes confirmar `findFirst({ where: { id, tenantId } })`. Se um cliente trocar o `id` na URL ou no body por um ID de outra empresa, a API deve rejeitar com `404/403`.
- **Relacionamentos cruzados bloqueados:** Em agendamentos (`serviceId`, `professionalId`), sempre confirmar que pertencem ao mesmo `tenantId`.
- **Anti-Escalação de Privilégios:** Apenas `SUPER_ADMIN` pode alterar `enabledModules`, `active`, chave global `GEMINI_API_KEY`, ou criar/excluir notificações globais.

## 2. Anti-XSS & Sanitização de Scripts (OWASP A03: Injection)
- Middleware global `sanitizeRequestPayload` bloqueia `<script>`, `<iframe>`, `<object>`, `<embed>`, event handlers inline (`onload=`, `onerror=`, `onclick=`), protocolos `javascript:` / `vbscript:` / `data:text/html` e chaves de Prototype Pollution (`__proto__`, `constructor`, `prototype`).
- Frontend usa `safeExternalUrl()` em links externos (`mapsUrl`, `googleReviewUrl`, etc.) para aceitar apenas `https://` e `http://`.

## 3. Upload Seguro & Anti-SSRF
- `/api/tenants/:slug/media/upload` aceita somente MIME allowlist (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `video/webm`), valida **magic bytes** e gera a extensão a partir do MIME (nunca do nome do arquivo do cliente — bloqueando `.svg` e `.html` Stored XSS).
- `/uploads` é servido com `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'; sandbox`.
- `syncCatalogPrices(providerUrl)` bloqueia SSRF (IPs privados `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `localhost`, `::1`, `file://`).

## 4. Cabeçalhos HTTP, CORS, Anti-Força Bruta & Ocultação de Erros
- `app.disable('x-powered-by')` + `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Content-Security-Policy`.
- **Rate Limit no Login (`createLoginBruteForceGuard`):** limite estrito de **5 tentativas incorretas a cada 15 minutos por IP + e-mail** (e teto global por IP), retornando HTTP `429` + `Retry-After`, resetado ao autenticar com sucesso.
- **Hash de Senhas & Anti-Enumeração:** `bcryptjs` (cost 10 + salt único), comparação dummy em tempo constante quando o usuário não existe e bloqueio absoluto do campo `passwordHash` em qualquer resposta JSON.
- **Validação de Schema & Ocultação de Erros em Produção (`validateLoginPayload`, `protectErrorResponses`, `globalErrorHandler`):** rejeita type confusion (`400`), captura JSON malformado (`400`) e sanitiza automaticamente qualquer erro `5xx` ou padrão técnico (`Prisma`, `SQLite`, `Postgres`, stack traces, caminhos) para mensagem genérica amigável, registrando detalhes somente nos logs Pino do servidor.
- Comparação em tempo constante (`crypto.timingSafeEqual`) para chaves de API PDV e webhook.

## 5. Verificação Contínua & Supply Chain (`npm audit`)
- Rodar `npm run security:audit` (**13 verificações automatizadas OWASP + Controles IA**) após qualquer alteração em rotas, auth ou serviços.
- **Nota `xlsx` (SheetJS):** `npm audit` sinaliza `GHSA-4r6h-8v6p-xvw6` / `GHSA-5pgg-2g8v-p4x9` na biblioteca `xlsx`. Como mitigação imediata, `importCatalogItems` impõe limite máximo de 5 MB, teto de 5.000 linhas (`sheetRows: 5000`) e mapeamento via `Object.create(null)` bloqueando `__proto__`/`constructor`. Em ciclos futuros, considerar migração para `exceljs` ou CSV nativo.
- Referências estudadas: `cloudflare/security-audit-skill`, `trailofbits/skills`, `SpecterOps/skills` e `lopezrunco/mern-app-security-audit` (ver `skills/externas/security-audit/SKILL.md`).
