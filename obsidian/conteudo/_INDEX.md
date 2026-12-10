---
title: Central de Conteúdo & Brandings
tags: [conteudo, brandings, marketing, carrosseis, stories]
updated: 2026-12-05
---

# 🎨 Central de Conteúdo & Brandings (`obsidian/conteudo/`)

Esta área centraliza toda a identidade visual, briefings, acervos de mídia e roteiros de **Carrosséis e Stories** da Neoxy.ai e de cada empresa parceira.

> [!TIP] Como cadastrar uma nova empresa parceira
> 1. Duplique a pasta `obsidian/conteudo/brandings/_TEMPLATE-PARCEIRO/`.
> 2. Renomeie para o slug da empresa em minúsculas com hífens (ex: `clinica-vida-pet`, `casa-das-tintas`).
> 3. Preencha os 5 módulos obrigatórios abaixo e adicione o link na lista de parceiros desta página.

---

## 📁 Padrão Obrigatório por Empresa Parceira

Toda pasta dentro de `conteudo/brandings/<nome-da-empresa>/` segue exatamente esta estrutura:

```text
conteudo/brandings/<nome-da-empresa>/
├── fontes/        # Arquivos .ttf/.otf/.woff2 + guia tipográfico (títulos, corpo, pesos)
├── fotos/         # Banco de imagens (logos, produtos, fachada, equipe, bastidores)
├── design/        # design-system.md (paleta HEX/RGB, estilo visual, proporções, grid)
├── briefing/      # briefing.md (posicionamento, público, tom de voz, diferenciais, CTA)
└── carrosseis/    # Roteiros e especificações de carrosséis e stories (base p/ ferramenta futura)
```

---

## 🏢 Empresas Cadastradas

| Empresa | Segmento | Pasta | Status |
| :--- | :--- | :--- | :--- |
| **NEO / Neoxy.ai** | SaaS & IA Conversacional | `brandings/neoxy-ai/` | ✅ Ativo (Marca Própria) |
| **Ferragens Marlene** | Materiais & Ferragens | `brandings/ferragens-marlene/` | 🟡 Piloto Estruturado |
| **PetShop Parceiro** | Clínica & Estética Pet | `brandings/petshop-parceiro/` | 🟡 Piloto Estruturado |
| **Template Novo Parceiro** | Modelo Base | `brandings/_TEMPLATE-PARCEIRO/` | 📋 Template |

---

## 📐 Proporções Padrão para Ferramenta Futura de Carrosséis & Stories

- **Carrossel Feed (Preferencial Instagram):** `1080 × 1350 px` (`4:5` retrato — máxima área de tela)
- **Post Quadrado Clássico:** `1080 × 1080 px` (`1:1`)
- **Story / Reels / Motion Design:** `1080 × 1920 px` (`9:16` vertical, área segura superior 250px e inferior 320px)
- **Capa / Banner Horizontal:** `1920 × 1080 px` (`16:9`)

---

## 🔗 Relacionados
- Voltar ao [[_START_HERE|Mapa Principal (MOC)]]
- [[Design-System-UIUX]] — Design System oficial da plataforma NEO
- Skill futura: `skills/proprias/story-motion-design/SKILL.md`
