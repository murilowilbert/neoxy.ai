---
title: Arquitetura Modular — Agenda Inteligente & Pessoas (Clientes/Equipe)
tags: [architecture, agenda, clientes, whatsapp, multi-tenant]
updated: 2026-12-08
---

# 📅 Arquitetura Modular — Agenda Inteligente & Pessoas (Clientes / Equipe)

Voltar ao índice: [[_START_HERE]] · Multi-Tenancy: [[Multi-Tenancy]] · Design System: [[Design-System-UIUX]] · Piloto: [[Desentupidora-Guri]]

---

## 1. Módulo de Agenda Inteligente (`AgendaViewTab` + `agendaService.js`)

O módulo de Agenda foi projetado para ser **100% modular por empresa (tenant)**. No painel Super Admin, cada tenant possui flags granulares em `Tenant.moduleConfig` (`agendaFeatures`):

| Flag Modular | O que habilita | Exemplo de uso |
| :--- | :--- | :--- |
| `autoConfirmation` | Envio de confirmação proativa no WhatsApp antes do serviço e leitura automática de resposta (`Sim` / `Não`) | Desentupidora Guri, oficinas, visitas técnicas |
| `clientSelfBooking` | Bot consulta disponibilidade, calcula duração do serviço/variação e agenda direto pelo WhatsApp | Clínicas, barbearias, pet shops |
| `whatsappCommand` | Operadores autorizados criam compromissos enviando `!agenda ...` no próprio WhatsApp | Equipes de campo e sócios na rua |
| `publicLookup` | Cliente consulta seus próprios agendamentos futuros pelo WhatsApp | Clínicas e prestadores recorrentes |

### 1.1 Fluxo de Confirmação Proativa via WhatsApp
1. Equipe cria compromisso no painel (ou via `!agenda`) com cliente, telefone, endereço, equipe responsável, data, horário, duração e observações.
2. O botão **Enviar** (ou rotina automática antes do serviço) dispara mensagem natural humanizada perguntando se o cliente confirma o serviço/horário/endereço.
3. O status passa para `AWAITING_REPLY` (*Aguardando*).
4. Quando o cliente responde no WhatsApp, `messageQueueService.js` + `agendaService.js` interpretam a resposta e atualizam `confirmationStatus` para `CONFIRMED` ou `DECLINED`, salvam `confirmationReplyText` e disparam notificação no painel (`SystemNotification`).

### 1.2 Coluna Genérica `Função` em Contatos & Filtro IA
- Em **WhatsApp → Contatos & Filtro IA** (`WhatsAppContactsTab.tsx`), a coluna de permissões operacionais é chamada apenas **`Função`** com estado **`Desativado`** por padrão (alternando para **`Ativado`**).
- Essa generalização permite acoplar novas funções de operador no WhatsApp futuramente sem quebrar o layout da tabela.

### 1.3 Gaveta Lateral de Contatos WhatsApp (Ordem Recente)
- No campo **Telefone WhatsApp** (em *Agenda* e *Clientes*), o botão minimalista com o ícone oficial do WhatsApp abre uma gaveta lateral acoplada (`WhatsAppContactsSidePanel`) no mesmo padrão visual da gaveta de *Modelos Salvos*.
- Os contatos são ordenados pela ordem real de conversas recentes do WhatsApp (`lastMessageAt DESC`, fallback `updatedAt DESC`), exibindo foto de perfil, nome e número.

---

## 2. Módulo Pessoas (`Equipe` & `Clientes`)

O menu lateral agrupa **Pessoas** em duas subabas:
1. **Equipe (`professionals`):** cadastro de técnicos, veículos ou especialistas (sem comissões exibidas), com ações padronizadas `Editar | Agendar | Excluir`.
2. **Clientes (`clients` — `ClientsTab.tsx` + modelo `Client` no Prisma):**
   - **Formulário Adaptativo PF/CNPJ por Contagem de Dígitos:**
     - Inicia no modo **Pessoa Física** (`<= 11` dígitos no campo `CPF / CNPJ`): exibe `Nome completo *` e `E-mail`, ocultando campos empresariais.
     - Ao ultrapassar 11 dígitos (`> 11` dígitos = **CNPJ**): alterna instantaneamente para o modo **Empresa**, exibindo `Nome Fantasia *`, `Razão Social`, `Nome do Representante` e `E-mail` (com micro-badge `CPF` / `CNPJ` dentro do campo).
   - **Vínculo Reativo com WhatsApp (`whatsappLinked`, `linkedContactPhone`, `customAvatar`):**
     - Ao selecionar um contato pela gaveta do WhatsApp (ou quando o telefone cadastrado corresponde a um `WhatsAppContact` do mesmo `tenantId`), o cliente recebe um indicador discreto de **Vinculado ao WhatsApp** (no avatar e no badge).
     - **Foto de Perfil Reativa:** em `businessModuleService.listClients(tenantId)` e no frontend, o avatar é resolvido dinamicamente a partir do `WhatsAppContact.avatarUrl` mais recente. Se o cliente trocar a foto no WhatsApp, o cadastro reflete a nova foto automaticamente — preservando uploads manuais (`customAvatar = true`), com botão de 1 clique *"Usar foto do WhatsApp"* caso deseje voltar à sincronização automática.

---

## 3. Segurança Multi-Tenant (OWASP)
- Todas as queries de `Client`, `Appointment`, `ServiceItem` e `WhatsAppContact` exigem `where: { tenantId }`.
- Todas as URLs de avatar e galeria (`mediaGallery`) passam obrigatoriamente por `validateSafeExternalUrl` para bloquear SSRF e XSS (`javascript:`, IPs privados/loopback).
