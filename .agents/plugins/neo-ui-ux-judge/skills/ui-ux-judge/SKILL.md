---
name: ui-ux-judge
description: >-
  Auditoria de UI/UX com olhar humano para a plataforma NEO / Neoxy.ai usando o Design System
  oficial, Anti-AI-Slop (`npm run test:uiux`), sonda DOM de geometria/espaçamento e navegação
  real no navegador em Claro/Escuro e Desktop/Laptop/Mobile.
---

# NEO UI/UX Judge (Skill do Plugin)

Esta skill ativa o procedimento completo de auditoria visual e comportamental definido no workspace:

1. Leia integralmente [`skills/proprias/ui-ux-judge/SKILL.md`](../../../../skills/proprias/ui-ux-judge/SKILL.md).
2. Consulte [`obsidian/02-Architecture/Design-System-UIUX.md`](../../../../obsidian/02-Architecture/Design-System-UIUX.md) para validar paleta (`#F6F6F4`, `#0A0A0B`, `#050506`, `#D4FF00`), tipografia (`IBM Plex Sans`), tamanhos e ícones (`lucide-react` 1.75px).
3. Use a sonda DOM [`skills/proprias/ui-ux-judge/scripts/dom_layout_probe.js`](../../../../skills/proprias/ui-ux-judge/scripts/dom_layout_probe.js) durante os testes ao vivo no navegador (`browser` subagent, `Model: "flash"`).
4. Nunca altere código da aplicação durante o julgamento — entregue apenas o laudo priorizado (`P0`, `P1`, `P2`).
