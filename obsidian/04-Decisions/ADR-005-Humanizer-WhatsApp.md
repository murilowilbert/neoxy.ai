---
title: ADR-005 — Humanização de Conversas do Bot (Padrão blader/humanizer)
tags: [adr, ai, bot, humanizer, whatsapp]
updated: 2026-12-05
---

# ADR-005: Humanização de Conversas do Bot Baseada em `blader/humanizer`

## Contexto
Mesmo com boas regras de "Zero-Robô", LLMs tendem a vazar padrões estatísticos reconhecíveis de escrita artificial (catalogados no projeto open-source **`blader/humanizer`** e no *WikiProject AI Cleanup* da Wikipédia):
- Aberturas bajuladoras ("Com certeza!", "Excelente pergunta!", "Fico muito feliz em ajudar!").
- Travessões longos (`—`) excessivos e listas rígidas com bullet points + rótulos em negrito.
- Tríades forçadas e adjetivos inflados ("rápido, prático e eficiente", "solução definitiva").
- Fechamentos genéricos de call center ("Qualquer dúvida estou à disposição!", "Espero ter ajudado!").

## Decisão
1. Incorporar as regras do `blader/humanizer` adaptadas para o português conversacional do WhatsApp diretamente no `src/modules/ai/promptFactory.js`.
2. Criar o filtro determinístico pós-geração `src/modules/ai/humanizerFilter.js`, executado em `aiService.parseModelResponse()`, que remove vícios residuais sem alterar preços, links, códigos ou fatos.
3. Versionar a skill completa em `skills/externas/humanizer/SKILL.md` para uso também em textos de marketing, carrosséis e stories.

## Consequências
- Respostas do bot ficam mais curtas, naturais, espelham o ritmo do cliente e preservam 100% da precisão comercial.
