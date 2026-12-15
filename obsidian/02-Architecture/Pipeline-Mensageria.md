---
title: Pipeline de Mensageria — Neoxy.ai
tags: [arquitetura, whatsapp, evolution, redis, ia, pipeline]
updated: 2026-12-15
---

# ⚡ Pipeline de Mensageria — Neoxy.ai

O pipeline foi projetado para operar com **alta concorrência multi-tenant**, resiliência contra quedas/redeploys e humanização real no WhatsApp via **Evolution API v2 (Baileys)** + **Redis** + **Gemini 2.5 Flash**.

```mermaid
sequenceDiagram
    autonumber
    actor Cliente as Cliente (WhatsApp)
    participant Gateway as Evolution API v2
    participant Webhook as WebhookController (isento de 429)
    participant Queue as MessageQueue (Debounce 4.5s + Locks)
    participant Gemini as Gemini 2.5 Flash (Semáforo)

    Cliente->>Gateway: "Olá" / Áudio / Foto / PDF (@lid ou @s.whatsapp.net)
    Gateway->>Webhook: POST /api/webhooks/whatsapp (x-webhook-secret / ?secret=)
    Webhook->>Webhook: Resolve @lid (remoteJidAlt) + Deduplica key.id no Redis (300s)
    Webhook->>Queue: Enfileira com debounce 4.5s por tenantId:customerPhone
    Note over Queue: Janela encerra sem novas mensagens
    Queue->>Queue: Checa Super Admin whatsappCapabilities + Kill Switch + Modo Teste + Bloqueio
    Queue->>Gemini: System Prompt + Estoque/Serviços + Contexto Agenda
    Gemini-->>Queue: Resposta Humanizada (Humanizer) + Tags Ocultas
    Queue->>Gateway: Anti-Ban Redis (readReceipts/typingIndicator + jitters) -> Bolhas
    Gateway-->>Cliente: Mensagens entregues no WhatsApp
```

### Garantias de Produção e Escalabilidade
- **Isenção do Rate Limiter Geral:** `POST /api/webhooks/whatsapp` é montado antes do `apiRateLimiter` (300 req/min) com limite dedicado de **3.000 req/min**, evitando HTTP `429` quando múltiplos tenants recebem mensagens pelo mesmo IP da Evolution API.
- **Deduplicação e `@lid`:** `webhookController.js` resolve contatos modernos `@lid` via `remoteJidAlt`/`senderPn` e deduplica `instance:key.id` no Redis (`acquireDedup`, TTL 300s).
- **QR Code & Webhook Evolution v2:** `evolutionClient.js` usa HTTP keep-alive, `setWebhook` envia `x-webhook-secret` + `?secret=`, e `whatsappSyncService.js` faz retry curto em `connectInstance`, **bloqueando geração de QR fake sandbox em produção** e executando `reconcileSessionsOnBoot()` após redeploys sem desconectar sessões ativas.
- **Triagem de Serviços sem Autoagendamento (ex: [[Desentupidora Guri]]):** Quando `businessType === 'SERVICES'` e `clientSelfBooking === false`, o prompt e `messageQueueService.js` coletam **problema + endereço + preferência de horário** antes de pausar com `[HANDOFF]`, mantendo o alerta `URGENT` na Inbox.
- **Modo Operador de Agenda (`!agenda` / `Agenda:` / Áudio):** Contatos autorizados (`canUseAgendaCommand: true`, com matching flexível para 9º dígito BR) podem registrar compromissos por texto estruturado (`!agenda` / `Agenda:`) ou áudio de voz mesmo com `clientSelfBooking: false`.
- **Atualização ao Vivo (SSE):** `realtimeBus.js` + `GET /api/tenants/:slug/events` atualizam Conversas ao Vivo, Agenda, Contatos (com fixação `pinned`), Status WhatsApp e Sino de Notificações em tempo real sem F5.
- **Graceful Shutdown (`SIGTERM` / `SIGINT`):** `server.js` chama `messageQueueService.drainPendingQueues()` para drenar mensagens no buffer de 4,5s antes de encerrar em redeploys no Coolify.
