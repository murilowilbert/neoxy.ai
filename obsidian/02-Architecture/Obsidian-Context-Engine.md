---
title: Obsidian Context Engine & Roteamento GEMINI.md
tags: [architecture, obsidian, gemini, segundo-cerebro]
updated: 2026-12-05
---

# 🪨 Obsidian Context Engine & Roteamento via `GEMINI.md`

O cofre isolado `obsidian/` atua como o **Segundo Cérebro** da Neoxy.ai, totalmente separado do código (`src/`, `web/`, `prisma/`).

## Como a IA Consulta o Vault com Eficiência
1. A IA lê primeiro o **`GEMINI.md`** na raiz do repositório.
2. Pelo mapa de **Roteamento Seletivo** do `GEMINI.md`, a IA identifica o tipo de tarefa (backend, segurança, UI, bot WhatsApp, branding/carrossel de um parceiro específico) e abre **apenas 1 a 3 arquivos relevantes**.
3. Para abrir o cofre no aplicativo Obsidian Desktop sem poluição de código, basta apontar o Obsidian diretamente para a pasta:
   `c:\Users\Murilo Wilbert\Desktop\neoxy.ai\obsidian`

## Estrutura do Cofre
```text
obsidian/
├── _START_HERE.md          (MOC Principal)
├── 01-Project/             (Visão, Roadmap, Tech Stack)
├── 02-Architecture/        (Arquitetura, Multi-Tenancy, UI/UX, MCP)
├── 03-Rules/               (Regras Bot/Humanizer, Código, Segurança OWASP)
├── 04-Decisions/           (ADRs 001..005)
├── 05-Tenants/             (Estabelecimentos piloto)
├── conteudo/
│   ├── _INDEX.md
│   └── brandings/<empresa>/{fontes,fotos,design,briefing,carrosseis}
└── assets/
```
