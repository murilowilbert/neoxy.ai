---
title: Arquitetura Multi-Tenant & Persistência — Neoxy.ai
tags: [arquitetura, multi-tenant, superadmin, persistencia, seguranca]
updated: 2026-12-15
---

# 🏢 Arquitetura Multi-Tenant & Persistência — Neoxy.ai

O Neoxy.ai garante **isolamento absoluto por `tenantId`**, governança granular pelo **Console Super Admin** e **persistência completa entre redeploys** no Coolify (`useneo.tech`).

## 1. Modelo de Dados & Persistência Pós-Redeploy (`prisma/schema.prisma`)
- **`Tenant`**: configuração isolada (`enabledModules`, `settings` JSON sanitizado contra chaves numéricas).
- **`TenantWhatsAppSession`**: instância vinculada na Evolution API v2 (`neo-<slug>`). Como a Evolution roda em container dedicado com PostgreSQL + Redis, sessões conectadas permanecem ativas após redeploys da plataforma NEO.
- **`MediaAsset`**: imagens enviadas via `/api/tenants/:slug/media/upload` são persistidas como `Bytes` diretamente no PostgreSQL e servidas em `/uploads/:filename` (com fallback em `/app/uploads`), garantindo que fotos de catálogo, serviços, avatares e LinkHub nunca se percam em redeploys efêmeros.
- **`ChatSession` / `ChatMessage` / `CatalogItem` / `ServiceItem` / `Appointment` / `Client` / `LinkHubPage`**: todos indexados por `tenantId` no PostgreSQL externo.
- **Bootstrap Idempotente (`src/database/bootstrap.js`):** usa a flag `_pilotSeeded` por tenant para nunca sobrescrever módulos desativados pelo Super Admin nem ressuscitar registros demo excluídos em redeploys futuros.

## 2. Governança Granular do Super Admin (`whatsappCapabilities`)
Além de `enabledModules` e `agendaFeatures`, o Super Admin controla por empresa (`PATCH /api/admin/tenants/:slug/whatsapp-capabilities`) cada recurso do WhatsApp & IA:
- `whatsappEnabled`, `audioUnderstanding`, `visionPhotos`, `pdfReading`, `antiBan`, `quotedReplies`, `reactions`, `locationPin`, `polls`, `postServiceReview`, `sentimentAlert`, `quickReplies`, `catalogMediaSend`.
- Presets rápidos disponíveis: `guri_services` (foco inicial da Desentupidora Guri, sem leitura de PDF/contas até liberação), `retail`, `clinic`, `full`, `minimal`.
- **Enforcement em 3 camadas (Anti-Escalação OWASP):** `PUT /api/tenants/:slug/settings` bloqueia alterações em `whatsappCapabilities` por usuários não-admin; `promptFactory.js` e `messageQueueService.js` aplicam `adminAllowed && tenantEnabled`; o painel `Ajustes da IA` exibe cadeado nos itens bloqueados.

## 3. Cache & Invalidação em Tempo Real
`tenantService.invalidateTenantCache()` limpa entradas por `slug:<slug>`, `id:<id>` e todas as chaves `instance:<instanceName>` associadas, garantindo que alterações em Kill Switch (`aiMasterEnabled`), Modo de Teste ou prompts tenham efeito imediato no webhook real.

Ver também: [[Pipeline-Mensageria]] e [[Politica-Seguranca-OWASP]].
