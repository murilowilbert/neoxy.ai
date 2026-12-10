---
name: story-motion-design
description: Cria roteiros estruturados, direção de arte e especificações técnicas de animação (Story 9:16 e Carrossel 4:5 com Motion Design) usando os assets da pasta obsidian/conteudo/brandings/<empresa>/.
category: propria
source: Neoxy.ai Creative Automation
version: 1.0.0
---

# 🎬 Story & Carrossel com Motion Design — Neoxy.ai

Skill estruturada para planejar e gerar peças visuais animadas (**Stories / Reels 9:16** e **Carrosséis 4:5**) mantendo 100% de fidelidade ao branding de cada empresa parceira.

---

## 1. Entradas Necessárias
- **Empresa parceira (`slug`):** ex: `neoxy-ai`, `ferragens-marlene`, `petshop-parceiro`
- **Formato:** `Story Motion 9:16 (1080x1920, 12-18s)` ou `Carrossel 4:5 (1080x1350, 5-7 slides)`
- **Tema / Oferta / Objetivo:** Atração, Autoridade ou Conversão para WhatsApp

## 2. Leitura Seletiva Obrigatória (Somente a Empresa Alvo)
Abra APENAS os arquivos da empresa solicitada em `obsidian/conteudo/brandings/<slug>/`:
1. `design/design-system.md` (paleta HEX, estilo, proporções e áreas seguras)
2. `fontes/fontes.md` (família tipográfica e pesos)
3. `briefing/briefing.md` (tom de voz, persona, CTA e palavras proibidas)
4. Liste os arquivos reais disponíveis em `fotos/` (nunca inventar nomes de foto).

## 3. Especificação de Motion Design (Pronta para Remotion / After Effects / FFmpeg)
Para cada cena do Story (duração total 12–18 segundos, 30fps ou 60fps):
- **Timestamp:** ex: `0.0s – 2.8s`
- **Camada de Fundo:** Cor HEX ou foto real de `fotos/` + overlay de contraste
- **Texto Principal (Headline):** Máximo 6 palavras, entrada `Spring Slide-Up (320ms, ease-out)`
- **Elemento Gráfico:** Badge/pill na cor Accent, linha de progresso superior, micro-ícone ou mockup
- **Área Segura 9:16:** Respeitar `250px` livres no topo e `320px` livres na base
- **Transição:** Corte seco com zoom sutil (1.00 → 1.04) ou wipe rápido (180ms)
- **Trilha / SFX sugerido:** Whoosh sutil na troca de cena + batida limpa

## 4. Saída Estruturada (Salvar no Vault)
1. Salvar o roteiro final em `obsidian/conteudo/brandings/<slug>/carrosseis/<YYYY-MM-DD>-<tema>.md`.
2. Incluir bloco JSON estruturado no final da nota com `scenes[]` (texto, cores, duração, animação, asset) para que nossa futura ferramenta automatizada (Remotion / Canvas / FFmpeg) possa renderizar o vídeo `.mp4` ou imagens `.png` diretamente a partir do arquivo do Obsidian.
3. Revisar todo texto com `skills/externas/humanizer/SKILL.md`.
