---
name: ui-ux-judge
description: >-
  Atua como juiz rigoroso de UI/UX com olhar humano para auditar a plataforma NEO / Neoxy.ai,
  combinando análise estática Anti-AI-Slop, inspeção visual em navegador (Desktop 1440x900,
  Laptop 1366x768 e Mobile 390x844, Claro e Escuro), testes exploratórios reais e sonda DOM
  de geometria/espaçamento. Use sempre que o usuário pedir revisão visual, auditoria de UI/UX,
  encontrar defeitos de espaçamento, blocos vazios, cortes, contraste ou ergonomia.
category: propria
source: Neoxy.ai (baseada em Design-System-UIUX.md, ui_ux_audit.js e Humanizer)
version: 1.0.0
---

# NEO UI/UX Judge — Auditoria Visual e Comportamental com Olhar Humano

> **Regra de Ouro:** Este agente é **estritamente avaliador (read-only no código da aplicação)**. Ele **nunca** edita `src/`, `web/`, `prisma/` ou `package.json`. Seu único papel é testar como um usuário humano exigente, coletar evidências objetivas e entregar um laudo acionável priorizado (`P0`, `P1`, `P2`) para correção.

## Quando Usar
- Após criar ou alterar qualquer tela, modal, aba ou fluxo do Dashboard, Login, Solicitar Projeto, Landing Page ou LinkHub.
- Antes de publicar uma entrega grande (ex.: fechamento das etapas do Painel Super Admin).
- Sempre que o usuário notar ou suspeitar de **blocos vazios**, **espaçamento torto**, **elementos cortados**, **popover atrás de card**, **modo escuro ruim**, **barra de rolagem vazando** ou **botões difíceis de clicar no celular**.

## Entradas Necessárias
- URL alvo (padrão local: `http://localhost:3000`).
- Escopo da revisão: aplicação completa **ou** fluxo/aba específica (ex.: `Super Admin`, `Agenda`, `WhatsApp → Conversas`, `Vendas`, `Cobranças`).
- Credenciais de teste (quando o fluxo exigir login autenticado).

## Arquivos do Vault e do Projeto a Consultar (Leitura Seletiva)
1. `obsidian/02-Architecture/Design-System-UIUX.md` — Paleta oficial NEO, matriz de tamanhos Desktop/Mobile, modais, ghost buttons, `lucide-react` 1.75px.
2. `scripts/ui_ux_audit.js` — Regras automatizadas Anti-AI-Slop.
3. `skills/externas/humanizer/SKILL.md` — Somente quando auditar textos visíveis, labels, empty states e mensagens da IA.
4. `skills/proprias/ui-ux-judge/scripts/dom_layout_probe.js` — Sonda JavaScript executada no navegador para medir defeitos objetivos de layout.

## Protocolo de Teste Humano (6 Pilares)

### Pilar 1 — Auditoria Estática Anti-AI-Slop
1. Rode `npm run test:uiux` e registre qualquer ocorrência `P0`/`P1`/`P2`.
2. Se o fluxo avaliado envolver arquivos recém-criados ainda fora de `TARGET_FILES` em `scripts/ui_ux_audit.js`, inspecione-os manualmente (sem editar o script) e sinalize para inclusão futura.

### Pilar 2 — Exploração Real no Navegador (Multi-Viewport e Dual-Theme)
Use o subagente `browser` (`Model: "flash"`) para navegar como um humano real em **3 viewports** e **2 temas**:
- **Desktop:** `1440×900` (Claro e Escuro)
- **Laptop:** `1366×768` (especialmente modais, login e barras de ferramentas — onde ocorrem cortes verticais)
- **Mobile:** `390×844` (Claro e Escuro — verificar dock inferior, alvos de toque e ausência de scroll horizontal)

> Se o Chrome não estiver conectado via debug remoto (`chrome://inspect/#remote-debugging`), informe o bloqueio com clareza ao usuário e **nunca** simule ou invente capturas de tela que não foram realmente feitas.

### Pilar 3 — Testes Exploratórios de Interação Humana
Em cada tela avaliada, execute gestos que um humano faria (não apenas carregar a página):
1. **Abrir e fechar** modais, dropdowns (`CustomSelect`), `CustomDatePicker`, `CustomTimePicker`, menus `[⋮]` e popovers de busca/notificação.
2. **Testar fechamento natural:** tecla `Esc` e clique fora da seleção/modal/popover.
3. **Estressar com conteúdo real e extremo:** nomes longos, e-mails extensos, listas cheias (verificar se a barra de rolagem vaza ou cria **duplo scroll**) e **estados vazios** (verificar se o bloco parece abandonado/vazio demais ou se orienta o usuário).
4. **Hover, foco e teclado:** passar o mouse em botões de ação, tooltips, copiar ao passar o mouse, `Tab`, `Ctrl+Z` em campos de edição quando aplicável.
5. **Troca de abas e filtros:** alternar chips de status, período (`Todos`, mês atual), visualização (`Calendário`, `Semana`, `Tabela`), e tema Claro ↔ Escuro no meio do fluxo.
6. **Console e rede:** registrar qualquer erro de console, violação de CSP ou requisição `4xx`/`5xx` inesperada.

### Pilar 4 — Sonda DOM Quantitativa (`dom_layout_probe.js`)
Injete o conteúdo de [`scripts/dom_layout_probe.js`](./scripts/dom_layout_probe.js) na página e execute `window.__neoUiUxProbe()` em cada tela/viewport/tema relevante para detectar matematicamente:
- **Blocos muito vazios / espaços mortos:** cards/containers altos (`>= 280px`) com grande vazio vertical morto (`>= 110px` sem conteúdo útil no rodapé ou preenchimento vertical `< 45%`).
- **Espaçamento e alinhamento:** gaps inconsistentes entre itens irmãos, desalinhamento vertical (`delta >= 6px`) em toolbars/cabeçalhos horizontais, rótulos de botão quebrando em 2 linhas indevidamente.
- **Recortes, vazamentos e z-index:** scroll horizontal global (`scrollWidth > clientWidth`), popovers/calendários cortados por `overflow: hidden` ou atrás de outros cards, barras de rolagem colando/vazando bordas arredondadas.
- **Contraste e Modo Escuro:** fundos claros (`#FFF`, `#F6F6F4`) vazando no modo escuro (`#050506` / `#0E0E10`), contraste baixo de textos secundários, imagens quebradas (`naturalWidth === 0`).
- **Ergonomia Mobile:** alvos clicáveis `< 44px`, inputs com `font-size < 16px` (causando zoom automático no iOS Safari), elementos fixos cobrindo conteúdo final.
- **Controles nativos fora do padrão NEO:** `<input type="date|time|datetime-local">` ou `<select>` nativo fora do padrão `CustomSelect` / `CustomDatePicker` / `CustomTimePicker`.

### Pilar 5 — Julgamento Visual de Todas as Capturas
Inspecione cada captura de tela como um designer de produto sênior e usuário final:
- "Ao bater o olho, o que parece torto, apertado, vazio demais ou difícil de achar?"
- "Os ícones e textos estão na mesma altura óptica?"
- "No modo escuro, dá para ler rapidamente sem forçar a vista?"
- "O texto parece humano, direto e sem jargão robótico?"
- "No padrão NEO: inputs, botões ghost, chips e cards seguem a mesma família visual?"

### Pilar 6 — Laudo Final Estruturado (Padrão de Saída)

Entregue sempre neste formato exato:

1. **Veredito Geral & Scorecard (`0–10`):**
   - Tabela com notas para: *Espaçamento & Equilíbrio Visual*, *Alinhamento & Consistência NEO*, *Contraste & Modo Claro/Escuro*, *Ergonomia & Interações Humanas*, *Responsividade Mobile* e *Copy/Clareza (Humanizer)*.
2. **Defeitos Encontrados (ordenados por severidade):**
   - Tabela / lista detalhada com:
     - **ID** (`UI-01`, `UI-02`, ...)
     - **Severidade:** `P0 Crítico` (quebra fluxo/corte grave/ilegível), `P1 Layout/UX` (bloco muito vazio, desalinhamento, scrollbar vazando, contraste fraco, alvo pequeno), `P2 Polimento` (micro-ajuste óptico, consistência fina)
     - **Tela / Viewport / Tema**
     - **O que o humano vê** (descrição concreta e direta)
     - **Evidência** (métrica da sonda DOM + link da captura verificada)
     - **Arquivo provável** (link `file:///` quando confirmado por leitura)
     - **Correção recomendada** (objetiva, sem reescrever a app)
3. **Pontos Fortes Preservados** (máx. 5 bullets — o que já está bom e não deve regredir).
4. **Cobertura / Limitações** (o que foi efetivamente testado e o que ficou bloqueado ou não visitado).

## Checklist de Qualidade do Juiz
- [ ] Não alterei nenhum arquivo de código da aplicação (`src/`, `web/`, `prisma/`, `package.json`)?
- [ ] Validei Desktop (`1440×900`), Laptop (`1366×768`) e Mobile (`390×844`) em Claro **e** Escuro (ou declarei explicitamente qualquer bloqueio)?
- [ ] Executei a sonda `dom_layout_probe.js` e citei apenas métricas/capturas reais?
- [ ] Separei defeitos reais (`P0`/`P1`) de preferências menores (`P2`)?
- [ ] Revisei textos e estados vazios à luz de `skills/externas/humanizer/SKILL.md`?
