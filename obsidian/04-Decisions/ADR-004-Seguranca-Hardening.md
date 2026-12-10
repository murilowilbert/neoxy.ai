---
title: ADR-004 — Blindagem de Segurança OWASP e Auditoria Automatizada
tags: [adr, seguranca, owasp, idor, xss]
updated: 2026-12-05
---

# ADR-004: Blindagem de Segurança OWASP (Anti-IDOR, Anti-XSS, Anti-SSRF)

## Contexto
Durante revisão de segurança da plataforma multi-tenant Neoxy.ai, foram identificadas superfícies críticas típicas de aplicações SaaS em crescimento rápido:
1. Rotas de tenant (`/api/tenants`, `/api/tenants/:slug`, `/api/tenants/:slug/test-chat`) e configuração global (`/api/system/ai-key`) sem controle de acesso adequado.
2. Possibilidade de **IDOR cross-tenant** ao enviar um `id` pertencente a outro tenant em operações de atualização (`catalogItem`, `serviceItem`, `professional`, `appointment`, `documentSubmission`, `promotion`, `quickReply`).
3. Risco de **XSS armazenado** em uploads (`.svg`/`.html` via extensão controlada pelo cliente) e URLs `javascript:` em campos comerciais.
4. Ausência de headers HTTP de segurança, proteção contra Prototype Pollution, rate limiting de login e proteção SSRF em `sync-prices`.

## Decisão
Adotamos defesa em profundidade inspirada nos frameworks `cloudflare/security-audit-skill`, `trailofbits/skills` e `OWASP Top 10`:
- Criação do módulo central `src/middleware/security.js` (headers, sanitização XSS/Prototype Pollution, rate limiter, validação SSRF, validação estrita de slug/UUID/API key).
- Validação obrigatória de propriedade (`tenantId`) em todos os serviços de escrita antes de executar `update`.
- Validação de magic bytes + allowlist estrita de MIME no endpoint de upload de mídia.
- Criação da suíte automatizada `scripts/security_audit.js` (`npm run security:audit`) e da skill `skills/externas/security-audit/SKILL.md`.

## Consequências
- Tentativas de trocar `id` ou `slug` na URL/body são bloqueadas com `401/403/404`.
- Payloads com `<script>` ou `javascript:` são neutralizados/rejeitados automaticamente.
- A segurança pode ser revalidada a qualquer momento com um único comando.
