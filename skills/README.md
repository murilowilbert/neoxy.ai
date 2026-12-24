# ⚡ Skills da Neoxy.ai (`skills/`)

Esta pasta centraliza todas as **Agent Skills** (`SKILL.md`) usadas pelos nossos agentes de IA (Gemini, Antigravity, Cursor, Claude Code) para executar tarefas repetitivas com padrão de qualidade consistente.

---

## 📁 Organização

```text
skills/
├── README.md                          ← Este guia
├── _TEMPLATE-SKILL/
│   └── SKILL.md                       ← Modelo pronto para criar novas skills
├── externas/                          ← Skills inspiradas/trazidas de repositórios open-source
│   ├── humanizer/
│   │   └── SKILL.md                   ← Baseada em blader/humanizer (conversas e textos naturais)
│   └── security-audit/
│       └── SKILL.md                   ← Baseada em cloudflare/security-audit-skill & trailofbits/skills
└── proprias/                          ← Skills autorais criadas para a operação da Neoxy.ai
    ├── prospeccao-clientes-regional/
    │   └── SKILL.md                   ← Encontrar e pontuar melhores candidatos a clientes por região
    ├── story-motion-design/
    │   └── SKILL.md                   ← Criar Stories/Reels (9:16) e Carrosséis com Motion Design
    └── ui-ux-judge/
        ├── SKILL.md                   ← Juiz rigoroso de UI/UX com olhar humano (read-only)
        └── scripts/dom_layout_probe.js ← Sonda DOM de espaçamento, blocos vazios, contraste e cortes
```

---

## 🚀 Como Adicionar uma Nova Skill

### 1. Skill Externa (da Comunidade)
- Salve em `skills/externas/<nome-da-skill>/SKILL.md` (ou instale via `npx skills add <owner/repo>`).
- Registre a origem (repositório GitHub), adaptações feitas para a Neoxy.ai e adicione a entrada no `GEMINI.md` (Tabela de Roteamento).

### 2. Skill Própria (Para Tarefas Repetitivas da NEO)
1. Duplique `skills/_TEMPLATE-SKILL/` para `skills/proprias/<nome-da-skill>/`.
2. Preencha o frontmatter (`name`, `description`, `triggers`) e o passo a passo exato de execução.
3. Defina claramente quais pastas de `obsidian/` a skill deve ler (para manter a leitura seletiva).
4. Liste a nova skill nesta página e na Tabela de Roteamento do `GEMINI.md`.

---

## 📚 Catálogo Atual

| Skill | Tipo | Propósito | Caminho |
| :--- | :--- | :--- | :--- |
| **Humanizer (PT-BR / WhatsApp)** | Externa adaptada | Remover "cara de IA" de conversas do bot e conteúdos | `skills/externas/humanizer/SKILL.md` |
| **Security Audit (OWASP)** | Externa adaptada | Auditar XSS, IDOR, SSRF, Auth, Uploads e Headers | `skills/externas/security-audit/SKILL.md` |
| **Prospecção Regional de Clientes** | Própria | Mapear, pontuar e abordar leads ideais por cidade/região | `skills/proprias/prospeccao-clientes-regional/SKILL.md` |
| **Story & Carrossel Motion Design** | Própria | Gerar roteiros e specs de vídeo 9:16 usando branding do Vault | `skills/proprias/story-motion-design/SKILL.md` |
| **NEO UI/UX Judge (Olhar Humano)** | Própria | Auditar UI/UX como usuário real (espaçamento, blocos vazios, cortes, contraste, Claro/Escuro e Mobile) | `skills/proprias/ui-ux-judge/SKILL.md` |
