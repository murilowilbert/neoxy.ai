---
name: security-audit
description: Realiza auditoria de segurança OWASP Top 10 em APIs Node.js/Express, Prisma e frontends React — focada em Anti-IDOR, Anti-XSS, Anti-SSRF, Uploads, Auth/RBAC e Headers HTTP.
category: externa
source: Inspirada em cloudflare/security-audit-skill, trailofbits/skills, SpecterOps/skills (owasp-security-code-review) e lopezrunco/mern-app-security-audit
version: 1.0.0
---

# Security Audit — Auditoria OWASP para Neoxy.ai (Express + Prisma + React)

Skill inspirada nos repositórios open-source **`cloudflare/security-audit-skill`**, **`trailofbits/skills`** e **`SpecterOps/skills`**, adaptada para a arquitetura multi-tenant da Neoxy.ai.

---

## 1. Superfícies de Ataque a Inspecionar (Checklist Obrigatório)

### 1. Controle de Acesso & Anti-IDOR (OWASP A01)
- [ ] Toda rota `/api/tenants/:slug/*` usa `requireAuth` + `requireTenantAccess`?
- [ ] Rotas globais (`/api/tenants`, `/api/system/ai-key`, `/api/admin/*`) exigem `requireSuperAdmin` ou filtram estritamente pelos tenants do usuário autenticado?
- [ ] Toda operação `update` / `delete` no Prisma valida `{ id, tenantId }` antes de alterar? (Trocar um `id` na URL ou no JSON body por um ID de outra empresa DEVE falhar!)
- [ ] Relações cruzadas (`serviceId`, `professionalId`) pertencem ao mesmo `tenantId`?
- [ ] `PUT /settings` impede usuários comuns de alterarem `enabledModules` ou `active` (mass assignment / privilege escalation)?

### 2. Injeção, XSS e Prototype Pollution (OWASP A03)
- [ ] Inputs em `req.body`, `req.query`, `req.params` passam por sanitização contra `<script>`, `<iframe>`, `onload=`, `onerror=`, `javascript:`?
- [ ] Chaves `__proto__`, `constructor`, `prototype` são rejeitadas ou removidas?
- [ ] Links renderizados em `<a href={...}>` no React passam por `safeExternalUrl()` (somente `http:`/`https:`)?
- [ ] Nenhum uso desnecessário de `dangerouslySetInnerHTML`, `innerHTML` ou `eval()`?
- [ ] Escritas em `.env` validam formato estrito sem `\r`/`\n` (impedindo env injection)?

### 3. Uploads Seguros (Stored XSS / Path Traversal)
- [ ] Upload valida allowlist estrita de MIME (`image/jpeg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `video/webm`) — **bloqueando `image/svg+xml` e `.html`**?
- [ ] Magic bytes do buffer são conferidos antes de salvar em disco?
- [ ] Extensão do arquivo salvo deriva exclusivamente do MIME validado (nunca de `req.body.fileName`)?
- [ ] Pasta `/uploads` é servida com `X-Content-Type-Options: nosniff` e `Content-Security-Policy: default-src 'none'; sandbox`?

### 4. Anti-SSRF (OWASP A10)
- [ ] Qualquer URL externa requisitada pelo backend (`syncCatalogPrices(providerUrl)`) bloqueia `localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`, protocolos não-HTTP(S)?

### 5. Autenticação, Segredos, Rate Limiting & Headers (OWASP A02 / A05 / A07)
- [ ] `app.disable('x-powered-by')` ativo?
- [ ] Headers `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` configurados?
- [ ] Rate limiting ativo em `/api/auth/login`, `/api/auth/register`, `/api/tenants/:slug/test-chat`?
- [ ] Comparação de chaves de API usa `crypto.timingSafeEqual`?

---

## 2. Execução Automatizada na Neoxy.ai

Sempre execute a auditoria viva e o scan de dependências:
```bash
npm run security:audit
npm audit --omit=dev
```
Para auditoria estática adicional (SAST), recomenda-se também `semgrep --config p/owasp-top-ten src/ web/src/` ou `gitleaks detect` em CI.
