---
title: Neoxy.ai — Mapa de Contexto e Segundo Cérebro (MOC)
tags: [moc, index, neoxy, segundo-cerebro]
updated: 2026-12-09
---

# 🧭 Neoxy.ai — Segundo Cérebro & Mapa de Contexto (MOC)

Bem-vindo ao **cofre dedicado do Obsidian** da **Neoxy.ai** (`obsidian/`). Esta pasta é isolada do código-fonte (`src/`, `web/`, `prisma/`) e atua como a **memória persistente** de engenharia, produto, marca, conteúdo de parceiros e segurança.

> [!IMPORTANT] Para IAs (Gemini / Antigravity / Claude / Cursor)
> **NÃO leia todos os arquivos do cofre.** Consulte primeiro o arquivo **`GEMINI.md`** na raiz do projeto para usar a **Tabela de Roteamento Seletivo** e abrir apenas as 1–3 notas exatas da tarefa atual.

---

## 🗺️ Estrutura Completa do Vault

### 1. Projeto e Estratégia (`01-Project/`)
- [[Vision]] — Visão de produto, proposta de valor e diferenciais da NEO.
- [[Roadmap]] — Fases entregues, entregas atuais e próximos marcos.
- [[Tech-Stack]] — Stack oficial aprovada (Node, Express, Prisma, React/Vite, Gemini, Evolution API, Redis).

### 2. Arquitetura Técnica (`02-Architecture/`)
- [[Pipeline-Mensageria]] — Fluxo WhatsApp → Debounce → Estoque → Gemini → Anti-Ban → Bolhas.
- [[Multi-Tenancy]] — Isolamento estrito por `tenantId` e verificação anti-IDOR.
- [[Estoque-Hibrido]] — Adaptadores de catálogo (Banco local, Sheets, PDV/ERP, Fuse.js).
- [[Design-System-UIUX]] — Paleta NEO (Alabastro, Carbono, NEO Volt `#D4FF00`), matriz de tamanhos, mobile-first e componentes.
- [[Modulo-Agenda-Clientes]] — Agenda Inteligente Modular (confirmação WhatsApp, `!agenda`, flags por tenant) e Pessoas/Clientes PF-CNPJ reativos.
- [[Modulo-Web-Links]] — Agregador de Links Mobile-First (estilo PróLINK / Bento Grid), Domínio Próprio e Insights estilo Linktree.
- [[Obsidian-Context-Engine]] — Como o cofre interage com o `GEMINI.md` e agentes de IA.
- [[MCP-Servers]] — Servidores MCP configurados para o workspace.
- [[Custos-AWS]] — Estratégia enxuta de infraestrutura e custos em nuvem.

### 3. Regras Invioláveis (`03-Rules/`)
- [[Regras-De-Ouro-Bot]] — Diretrizes "Zero-Robô", padrão **Humanizer**, Title Case, Handoff e `[NO_RESPONSE]`.
- [[Convencoes-Codigo]] — Arquitetura em camadas, logs estruturados e boas práticas.
- [[Politica-Seguranca-OWASP]] — Defesa contra XSS, IDOR, SSRF, upload malicioso, escalação de privilégio e rate limit.

### 4. Decisões de Arquitetura (`04-Decisions/`)
- [[ADR-001-Evolution-API]] — Desacoplamento do WhatsApp via Evolution API v2.
- [[ADR-002-Gemini-Flash]] — Adoção do Gemini Flash para baixa latência e multimodalidade.
- [[ADR-003-Redis-Debounce]] — Janela de debounce de 4,5s para agrupar mensagens picadas.
- [[ADR-004-Seguranca-Hardening]] — Blindagem OWASP Top 10, sanitização XSS, anti-IDOR e auditoria contínua.
- [[ADR-005-Humanizer-WhatsApp]] — Adaptação do repositório `blader/humanizer` para conversas naturais no WhatsApp.

### 5. Estabelecimentos Piloto (`05-Tenants/`)
- [[Brasa-Burger]] — Perfil `RETAIL` (hamburgueria artesanal, showcase mobile-first do módulo `Web → Links`).
- [[Desentupidora-Guri]] — Perfil `SERVICES` (serviços externos, equipes móveis, confirmação automática via WhatsApp e `Web → Links`).
- [[Ferragens-Demo]] — Perfil `RETAIL` (varejo/ferragens).
- [[PetShop-Demo]] — Perfil `SERVICES` (serviços/agendamento/pet).
- [[Escritorio-Demo]] — Perfil `OFFICE` (documentos/boletos/contabilidade).

### 6. Conteúdo & Brandings de Parceiros (`conteudo/`)
- [[_INDEX|Central de Conteúdo & Brandings]] — Mapa completo dos parceiros e templates de produção criativa.
  - `conteudo/brandings/_TEMPLATE-PARCEIRO/` — Modelo pronto com `fontes/`, `fotos/`, `design/`, `briefing/` e `carrosseis/`.
  - `conteudo/brandings/neoxy-ai/` — Identidade oficial, briefing e carrosséis da própria **NEO (Neoxy.ai)**.
  - `conteudo/brandings/ferragens-marlene/` — Pasta estruturada de branding do parceiro piloto de ferragens.
  - `conteudo/brandings/petshop-parceiro/` — Pasta estruturada de branding do parceiro piloto de serviços/pet.

---

## ⚡ Pasta de Skills (Fora do Vault, na Raiz do Projeto)
As automações e instruções reutilizáveis de agentes ficam em `skills/` na raiz do repositório:
- `skills/externas/humanizer/SKILL.md` — Humanização baseada em `blader/humanizer`.
- `skills/externas/security-audit/SKILL.md` — Auditoria OWASP inspirada em `cloudflare/security-audit-skill` e `trailofbits/skills`.
- `skills/proprias/prospeccao-clientes-regional/SKILL.md` — Descoberta e qualificação de leads regionais.
- `skills/proprias/story-motion-design/SKILL.md` — Blueprint para geração de Stories/Carrosséis com Motion Design.
