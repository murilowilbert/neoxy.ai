---
title: Roadmap de Desenvolvimento — Neoxy.ai
tags: [project, roadmap, neoxy, entregas]
updated: 2026-12-09
---

# 🗺️ Roadmap de Desenvolvimento — Neoxy.ai

Voltar ao índice: [[_START_HERE]] · Visão: [[Vision]] · Stack: [[Tech-Stack]]

---

## ✅ Fase 1: Arquitetura Core & Multi-Tenant (Concluída)
- [x] Criação do repositório desacoplado (`neoxy.ai`) com isolamento estrito por `tenantId` ([[Multi-Tenancy]]).
- [x] Modelagem do banco multi-tenant com Prisma (`Tenant`, `ChatSession`, `ChatMessage`, `ServiceItem`, `CatalogItem`, `Appointment`, `Professional`, `Client`).
- [x] Fábrica de prompts dinâmicos (`promptFactory.js`) com injeção de horários de funcionamento e regras por empresa.
- [x] Adaptadores de estoque híbrido ([[Estoque-Hibrido]]) com busca difusa Fuse.js.
- [x] Fila de mensagens com debounce de 4,5 segundos e trava de concorrência ([[Pipeline-Mensageria]]).
- [x] Integração com Google Gemini 2.5 Flash e filtro anti-robô **Humanizer** ([[Regras-De-Ouro-Bot]]).
- [x] Blindagem OWASP Top 10 (XSS, anti-IDOR, anti-SSRF, headers, auditoria `npm run security:audit`) ([[Politica-Seguranca-OWASP]]).
- [x] Lojas piloto de validação (`desentupidora-guri`, `ferragens-demo`, `petshop-demo`, `escritorio-demo`).

---

## ✅ Fase 2: Painel Operacional Mobile-First, Agenda Modular & Clientes (Concluída)
- [x] Reformulação completa do Dashboard para **Mobile-First** (dock inferior nativo, bottom sheets de filtro/ordenação, DatePicker/TimePicker adaptativos e alvos de toque ≥ 44px).
- [x] **Módulo de Agenda Inteligente Modular** ([[Modulo-Agenda-Clientes]]):
  - [x] Flags granulares por tenant no Super Admin (`autoConfirmation`, `clientSelfBooking`, `whatsappCommand`, `publicLookup`).
  - [x] Confirmação proativa via WhatsApp com interpretação automática de resposta (`CONFIRMED`, `DECLINED`, `AWAITING_REPLY`, `NO_RESPONSE`) e notificações no painel.
  - [x] Auto-agendamento assistido por IA com verificação de duração e conflitos.
  - [x] Comando operacional `!agenda` no WhatsApp controlado pela coluna genérica `Função` (`Ativado` / `Desativado`, desativado por padrão).
  - [x] Gaveta lateral acoplada de contatos WhatsApp ordenada por recência real (`lastMessageAt DESC`).
- [x] **Módulo Pessoas (`Equipe` & `Clientes`)**:
  - [x] Cadastro adaptativo **PF/CNPJ** detectado automaticamente pela quantidade de dígitos (`<= 11` Pessoa Física / `> 11` Empresa).
  - [x] Vínculo reativo com WhatsApp (selo de cliente vinculado + sincronização automática de foto de perfil respeitando uploads manuais).
- [x] **Padronização Global de UI/UX** ([[Design-System-UIUX]]):
  - [x] Matriz única de tamanhos de botões, buscas, inputs (`46px` em modais), cards e listas.
  - [x] Sidebar Desktop com scroll suave e zero deslocamento lateral (`scrollbar-gutter: stable`).
  - [x] Modais de **Serviços** e **Produtos** em **2 colunas** com palco grande de mídia multi-foto (`MediaFieldBox variant="stage"`, carrossel `< >`, lixeira, upload ícone, URL + `+`) e `Observações` com chips internos.
  - [x] Cards de Serviço com rodapé simétrico `Editar | Agendar | Excluir`.
- [x] Interface visual para conexão do WhatsApp via Evolution API e QR Code.
- [x] **Módulo `Web → Links` (Agregador de Links Mobile-First & Insights)** ([[Modulo-Web-Links]]):
  - [x] Agregador visual estilo PróLINK / Bento Grid (carrossel hero com barras estilo Stories, cupom copiável com recortes, vitrine 2×2 e ações diretas) com paleta própria por marca.
  - [x] Suporte a link curto NEO (`/<slug>/links` e `/neo/<slug>/links`) + arquitetura pronta para Domínio Próprio (`suaempresa.com`) via `CNAME`.
  - [x] Painel `Web → Links` com Insights estilo Linktree (views, únicos, cliques, CTR, tempo médio via `sendBeacon`, cupons copiados, origens e dispositivos), Preview Mobile ao vivo e edição rápida.
  - [x] Novo estabelecimento piloto [[Brasa-Burger]] + página pública para [[Desentupidora-Guri]].

---

## 🚀 Fase 3: Escala, ERPs & Expansão de Canais (Próximos Marcos)
- [ ] Subida em produção da Evolution API em container Docker dedicado com monitoramento de reconexão.
- [ ] Novas funções operacionais de contato na coluna genérica `Função` (ex: `!status`, `!estoque`, alertas financeiros).
- [ ] Conectores diretos para ERPs (Bling, Tiny, Omie) além de planilhas e PDV.
- [ ] Suporte a WhatsApp Cloud API Oficial (Meta) para contas verificadas de alto volume.
- [ ] Deploy automatizado em infraestrutura AWS ARM Graviton ([[Custos-AWS]]).
