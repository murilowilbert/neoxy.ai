---
title: Design System & Diretrizes de UI/UX — Neoxy.ai
tags: [architecture, design-system, uiux, mobile, neo, icons]
updated: 2026-12-25
---

# 🎨 Design System & Diretrizes de UI/UX — Neoxy.ai (NEO)

Voltar ao índice: [[_START_HERE]] · Módulo Agenda & Clientes: [[Modulo-Agenda-Clientes]]

Todas as interfaces da plataforma **NEO / Neoxy.ai** (Landing Page, Autenticação e Painel Multi-Tenant) seguem a identidade oficial **NEO** com foco em ergonomia operacional, suporte impecável a **Modo Claro e Escuro** e auditoria contínua contra padrões genéricos de IA (*Anti-AI-Slop*).

---

## 1. Paleta Oficial NEO & Tipografia

- **Tipografia**:
  - Fonte oficial: **`IBM Plex Sans`** (pesos 400, 500, 600, 700).
  - Dados numéricos (preços, horários, CPF/CNPJ, telefones, contadores): classe `.tabular-data` (`font-variant-numeric: tabular-nums`).
- **Modo Claro (Alabastro + Carbono + NEO Volt)**:
  - Canvas (`--nx-bg`): `#F6F6F4`
  - Superfície (`--nx-surface`): `#FFFFFF`
  - Superfície Alt (`--nx-surface-alt`): `#EFEFED`
  - Tinta Principal (`--nx-text`): `#0A0A0B`
  - Destaque da Marca (`--nx-volt`): `#D4FF00` (gradiente lima/amarelo neon para CTAs e badges com tinta `#09090B`)
  - Bordas (`--nx-border` / `--nx-border-strong`): `#E4E4E7` / `#D4D4D8`
- **Modo Escuro (Preto Absoluto Carbono — Zero Azul Escuro)**:
  - Canvas (`--nx-bg`): `#050506`
  - Superfície (`--nx-surface`): `#0E0E10`
  - Superfície Alt (`--nx-surface-alt`): `#17171A`
  - Primária (`--nx-primary`): `#D4FF00` com texto `#09090B`

---

## 2. Matriz Oficial de Tamanhos Padronizados

Regra obrigatória em **todas** as páginas do Dashboard (`DashboardPage.tsx`, `AgendaViewTab.tsx`, `ClientsTab.tsx`, `WhatsAppContactsTab.tsx`, `PromotionsTab.tsx`, `CompanyHoursTab.tsx`):

| Componente | Desktop (`md+`) | Mobile (`< md`) | Classe / Curvatura |
| :--- | :--- | :--- | :--- |
| **Caixas de Busca (Toolbar)** | `40px` (`h-10`) | `44px` (`h-11`, `15px` anti-zoom iOS) | `.nx-search-input`, `rounded-xl` |
| **Botões Primários / Secundários (Toolbar)** | `40px` (`h-10`, `px-4`) | `44px` (`h-11`, `px-4`) | `.nx-btn-primary`, `.nx-btn-sort`, `rounded-full` / `rounded-[10px]` |
| **Inputs, Selects, Date/Time em Modais** | `46px` (`h-[46px]`) | `46px` (`h-[46px]`) | `.nx-field`, `.nx-select-trigger`, `rounded-xl` |
| **Botões de Rodapé em Cards** | `40px` (`h-10`) | `44px` (`h-11`) | `text-xs font-semibold`, ícones `14px` |
| **Pílulas de Status & Ações em Tabelas** | Status `h-8`; Ícones `32×32px` (`w-8 h-8`) | Botões `h-10`; Ícones `40×40px` (`w-10 h-10`) | `rounded-lg` (Desktop) / `rounded-xl` (Mobile) |
| **Padding de Cards & Containers** | `p-5` (`20px`) | `p-4` (`16px`) | `rounded-2xl` |

---

## 3. Padrões Estruturais Consolidados

### 3.1 Sidebar Desktop Sem Layout Shift (`.nx-sidebar-scroll`)
- A sidebar utiliza `scrollbar-gutter: stable` + scrollbar customizada de `5px` com surgimento suave no `:hover`.
- Expandir ou recolher grupos de menu (`WhatsApp`, `Pessoas`, `Configurações`) **nunca** desloca margens, ícones ou contadores.

### 3.2 Pilares Mobile-First
1. **Alcance e Toque:** dock inferior fixo para o polegar, alvos ≥ `44px`, botões de ação de card em 1 linha limpa (ex: `Enviar` na Agenda).
2. **Navegação Simples:** menus enxutos (sem itens ociosos como `Retornos`, `Radar de Follow-up`, `Respostas & Gatilhos` ou dropdown redundante na sidebar). Na Landing Page mobile (`CardNav` em `[data-narrow]`), as descrições dos grupos são ocultadas e o espaçamento é compactado (`--cn-bar: 56px`, `--cn-gap: 7px`) para que **todos os 3 grupos e 9 links caibam em 1 única tela sem scroll**.
3. **Tela de Login e Solicitar Projeto Fluidos (`min-h-[100dvh]`):** em `AuthPage.tsx` e `ServiceInquiryTab.tsx`, o container usa `min-h-[100dvh] overflow-y-auto` com textura sutil geométrica (`radial-gradient` dots + brilho NEO Volt) para nunca cortar elementos em `1366×768` ou `1080p @ 125%/150%`, mantendo enquadramento limpo no mobile. O Login adota 100% identidade **NEO** (slides modernos, labels simples `E-mail`/`Senha`, senha demo `neo123`, formulário centralizado verticalmente e micro-animação suave via `motion/react` no botão de mostrar/ocultar senha). No **Solicitar Projeto (Rodada 2)**, as 4 etapas seguem a ordem de maior conversão (**Nicho → Serviço → Detalhes & Urgência → Contato**), com `select-none` em elementos estáticos/clicáveis, cores harmoniosas por nicho (separando `Saúde & Clínicas` de `Pet & Serviços`, com campo imediato ao escolher `Outro segmento`), `Site Institucional` + `Automação de Processos` na Etapa 2, chips de prazo (`O quanto antes`, `Próximos 30 dias`, `Só pesquisando`) + exemplo prático na Etapa 3, máscara BR de WhatsApp + validação em tempo real de e-mail + dropdown de sugestões via `createPortal` (`z-[9999]`, nunca cortado pelo card) na Etapa 4, e disparo paralelo assíncrono (`leadNotificationService.js` via `Promise.allSettled`) dos 4 avisos (WhatsApp Cliente com delay anti-bloqueio 3–5s, WhatsApp Admin, E-mail Cliente e E-mail Admin via Resend + webhook externo opcional anti-SSRF) após salvar o lead primeiro no banco.
4. **Barras Nativas iOS Safari / Android Chrome (`theme-color` Dinâmico):** `web/index.html` declara `viewport-fit=cover`, `<meta name="theme-color">` e `apple-mobile-web-app-status-bar-style="black-translucent"`. `ThemeProvider.tsx` (`applyBrowserChromeColor`) sincroniza dinamicamente `<meta name="theme-color">`, `html/body background-color` e `color-scheme` (`#050506` no escuro / `#F6F6F4` no claro) em `useLayoutEffect`, e `PublicLinkHubPage.tsx` replica a cor exata `theme.bg` de cada cliente para eliminar barras brancas no topo, rodapé e overscroll do iPhone.
5. **Carrossel Deck 3D em Loop (`DeckLoopCarousel.tsx`):** adotado na seção de Soluções Digitais da Landing Page mobile (`< md`) seguindo o mesmo padrão visual e físico do agregador (`BentoDeckLoopCarousel`): 3 cards visíveis em profundidade (`w-[86%]`, laterais `scale: 0.88`, `x: ±14.2%`, `brightness(0.96)` suave), altura uniforme travada (`h-[396px]`, `overflow-hidden`, textos em `1/3` linhas para nunca empurrar botões), loop infinito, swipe horizontal suave via `motion/react` e timer circular 60fps pausado via `IntersectionObserver` quando fora da tela.
6. **Vitrine Hero Mobile (`MobileHeroShowcase.tsx`) & Nova Seção Bento Grid Interativa de 11 Cards (`web/src/components/bento-grid/`):** no mobile (`< lg`), a vitrine usa Dual-Row Editorial Marquee Ribbon 100% CSS. A seção `#como-funciona` foi reconstruída em arquitetura modular (`web/src/components/bento-grid/`) com **11 cards assimétricos (`rounded-3xl`, `gap-4`, iluminação spotlight `.nx-bento-lit` e gradientes direcionais NEO)**: Card 1 Automação (`#C2DC9A` com `IPhone15ProMesh` em balanço lateral suave, UI WhatsApp iOS Dark fiel com wallpaper doodle, barra inferior completa, iluminação NEO esculpida nos balões planos com cauda **dimensionados exatamente ao texto/mídia via `measureWhatsAppBubble`** e selo **`Atendente NEO`**, rotação automática de **5 conversas humanizadas (`humanizer`)** com **auto-scroll vertical suave** e recorte superior limpo — `Lucas Ferreira` agenda, `Mariana Silva` **print bancário branco de comprovante PIX + reação verde travada à opacidade real do balão**, `Carlos Eduardo` foto de produto, `Fernanda Rocha` áudio com waveform e transcrição compacta, e `Roberto Almeida` PDF — saindo suavemente pela borda direita), Card 2 Agenda (`#F78EB5` com dois cards gêmeos de `244px` inclinados em direções opostas exibindo `Horários` sincronizados ao dia selecionado + `Agenda NEO`), Card 3 Páginas Interativas (`#FA908A`) + Card 5 Customização (`#C6B2EC` com barra de 5 ferramentas + pílula elástica `jelly` + leque de 3 iPhones 3D com **motor True 60 FPS pré-assado em canvases offscreen** em `liveLinkHubRenderer.ts` a `432×936` atualizado simultaneamente nos 3 aparelhos em todo frame), Card 4 Insights (`#FCE078` deck em leque ampliado com foto), Card 6 Lembretes (`#B8C9D9` topo do iPhone com borda esquerda centralizada entre borda do card e notificação spring limpa abaixo da Dynamic Island, sem foto acidental no wallpaper), Card 7 Landing Page (`#A88E96` travado em `232px` split `50/50` com navegador animado `useneo.tech`), Card 8 Assinatura Central NEO (`#C6F826` 3D mouse-reactive), Card 9 Nichos (`#B5F2B8` fotos full-bleed inclinadas com legenda branca), Card 10 Plataforma Modular (`#FCA982` duplo marquee oposto com 16 módulos e toggles vivos) e Card 11 Velocidade `0,9s` (`#6AD9E0`). Para manter 60 FPS estáveis sem engasgos, todos os `<Canvas>` usam `useBentoCanvasLifecycle` (montagem única ao aproximar + pausa de `frameloop` e `setInterval`s fora da tela), texturas `lightFrame` compartilhadas em singleton, `dpr={[1, 1.5]}`, `<Environment resolution={128} frames={1}>`, remoção de `drop-shadow` sobre `<Canvas>` WebGL e de `filter: blur()` em animações, além de fallbacks HTML/CSS leves no mobile (`< 768px`).
11. **Controles Operacionais da IA & Error State Shake (Rodada 3):** em `DashboardPage.tsx` (`Ajustes da IA`), o antigo card de Chave API Gemini foi removido da UI do cliente (gerenciado apenas por `.env` no servidor) e substituído por **Atendimento da IA (Kill Switch `IA Ativa`/`IA Pausada`)** e **Modo de Teste** (input editável para qualquer número + botão WhatsApp ao lado abrindo `WhatsAppContactsSidePanel standalone`). Formulários (`AuthPage` e `ServiceInquiryTab`) exibem cards com fundo sólido `bg-[var(--nx-surface)]` e animação `.nx-shake` (340ms, respeitando `prefers-reduced-motion`) aplicada exclusivamente nos campos com erro.
7. **Novo Módulo LinkHub `offers_carousel` (Carrossel de Ofertas):** bloco personalizável (disponível no Visual Studio e aplicado por padrão na **Brasa & Malte Burger**) com cabeçalho editorial, trilha horizontal com prévia do próximo card, mini selo da marca, foto enquadrável, ícone de ticket, badge recortado no canto inferior direito (`-15%`, `R$ 42`) e prova social (`47 pedidos hoje.`).
8. **Eficiência Térmica & Barras iOS/Safari (Landing, Dashboard e LinkHub):** `<Canvas>` do iPhone 3D usa `frameloop` controlado por `IntersectionObserver` e `<ContactShadows frames={1} />`; no Dashboard mobile, o topo usa `bg-[var(--nx-bg)]/92` + `safe-area-inset-top` + `min-h-[100dvh]` (e o banner global de WhatsApp não sincronizado foi removido das abas operacionais); no `PublicLinkHubPage.tsx`, `useLayoutEffect` + `min-h-[100dvh]` garantem sincronização imediata da barra iOS com `theme.bg`.
9. **Seção de Planos & Contatos/Comunidade (Escala entre Monitores):** em `LandingPage.tsx` (`#planos`), padding e densidade dos cards foram calibrados (`pt-24 sm:pt-28`, `p-5 sm:p-6`, `space-y-2.5`) para caberem sem colisão com o header nem corte nos botões em `1366×768` e `1080p @ 125%`. Em `CommunityContactSection.tsx`, WhatsApp e E-mail compartilham exatamente o mesmo tile NEO (`w-10 h-10 bg-[#0A0A0B] text-[#D4FF00]`) com e-mail oficial centralizado em `contato@useneo.tech`.
10. **Editor Mobile `Web · Links`:** sub-abas e seletor `Sessões | Aparência` em 1 linha (`whitespace-nowrap` com rótulos concisos no `< sm`), cabeçalho de bloco com faixa dedicada de ações no mobile (evitando corte no título `Capa Hero Carrossel`), barra fixa `Editar / Prévia 1:1` posicionada em `bottom-[78px]` acima do `MobileBottomDock` e container com `pb-40 lg:pb-8`.
8. **Leitura e Hierarquia:** bottom sheets nativos (`rounded-t-[28px]`) para filtros, ordenação e Date/Time pickers.
9. **Agilidade e Feedback:** micro-feedback `active:scale-[0.98]`, skeletons dedicados e brilho de spotlight suave (`.nx-spotlight-card`).

### 3.3 Modais em 2 Colunas com Palco Grande de Mídia (`MediaFieldBox variant="stage"`)
- Aplicado nos modais de **Serviços** e **Produtos** (`.nx-modal-main--2col`, `max-width: 1040px`):
  - **Coluna Esquerda (`lg:col-span-7`):** dados textuais e numéricos com altura uniforme `46px` e grade `sm:grid-cols-12` (`Unidade` `4 cols`, `Marca` `3 cols`, `Categoria` `5 cols`) sem truncamento de rótulos ou valores.
  - **Coluna Direita (`lg:col-span-5`):** palco grande de visualização (`min-h-[235px]`) com estado padrão `"Sem foto"`, setas `< >` para múltiplas mídias (`mediaGallery`), contador `1 / N`, botão de lixeira no canto superior direito e barra compacta inferior contendo: botão de upload **somente ícone** + caixa de URL (`placeholder="URL da foto ou vídeo"`) + botão **`+`**.

### 3.4 Observações com Chips Integrados + Gaveta Lateral Acoplada
- Adotado na **Agenda** e em **Serviços**:
  - Caixa unificada com `<textarea>` no topo e faixa de pílulas/modelos clicáveis **dentro** da base do campo + botão circular de seta (`>`) à direita para abrir o painel lateral acoplado de modelos salvos.

### 3.5 Cards de Serviço & Equipe
- Barra inferior simétrica em 3 colunas: **`Editar` | `Agendar` | `Excluir`** (`grid-cols-3 divide-x`, `h-11 sm:h-10`), sem botões flutuantes redundantes no topo do card e sem selos de retorno obsoletos.

### 3.6 Biblioteca Oficial & Padronização Global de Ícones (`lucide-react`)
- **Biblioteca única:** **`lucide-react`** em toda a aplicação (Landing, Login, Dashboard, Modais, Mobile Dock e Agregador `Web → Links`), garantindo harmonia geométrica.
- **Espessura global unificada (`web/src/index.css`):** regra `svg.lucide { stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }` aplicada globalmente para eliminar diferenças de espessura entre páginas.
- **Escala oficial de tamanhos:**
  - `14px` (`w-3.5 h-3.5`): ações de rodapé de card, chips e tabelas densas.
  - `16px` (`w-4 h-4`): sidebar, botões de toolbar e inputs de formulário.
  - `20px` (`w-5 h-5`): botões principais do agregador mobile (`PublicLinkHubPage`) e barra inferior mobile.
- **Exceções de marca:** ícones oficiais de aplicativos de terceiros (Google Maps, Waze, Apple Mapas no seletor de rotas) usam seus emblemas vetoriais coloridos reais (`32×32px`), e o ícone do WhatsApp nas listas de link usa traço harmonizado de `1.75px` (`WhatsAppStrokeIcon`).

### 3.7 Padrões Consolidados da Auditoria NEO
Regras recorrentes aprovadas nas revisões reais do produto e verificadas automaticamente:
- **Inputs e botões secundários brancos:** dentro de modais e toolbars brancas (modo claro), usar `bg-[var(--nx-surface)]` + `border-[var(--nx-border-strong)]` (`.nx-search-input` em buscas), nunca fundo cinza `--nx-bg`.
- **Contenção em card e fade lateral:** faixas horizontais de dias, chips e filtros ficam dentro de card NEO (`nx-spotlight-card` / `--nx-surface`), nunca soltas sobre o canvas `--nx-bg`, e usam máscaras laterais `data-fade-edges="true"` + gradiente `pointer-events-none` para evitar corte seco.
- **Ghost icon buttons e transições suaves:** controles utilitários secundários (expandir/recolher mês na Agenda, busca, notificações, sidebar) usam botão ghost quadrado (`w-8 h-8` desktop / `w-9 h-9` mobile) e alternância de abas/painéis usa `SmoothHeightContainer`.
- **Mobile 2 colunas e desktop balanceado:** campos curtos (`CEP`, `UF`, `Nº`, `Cidade`, `Bairro`, `Horário`, `Duração`, `SKU`, `Unidade`, `Metros`) ocupam 2 colunas no mobile (`390px`), e grades de 12 colunas no desktop usam `computeBalancedColClasses` para eliminar espaços vazios à direita.
- **Anexos clicáveis:** chips de documentos anexados (`Nota Fiscal`, `Boleto`, `PDF`, `XML`) abrem ao clicar via `openAttachmentUrl` (com validação OWASP), mantendo o botão `×` de remoção separado.
- **Controles e copy consistentes:** usar `.nx-checkbox`, `CustomSelect`, `UfSelectField`, `NumberField`, `CustomDatePicker` e `CustomTimePicker`; zero jargão técnico interno; mapas minimalistas Esri Light/Dark Gray Canvas; modais com `role="dialog" aria-modal="true"`, `Escape` e `overflow-hidden`.

---

## 4. Auditoria Automatizada Anti-AI-Slop & Juiz de UI/UX
- **Auditoria estática:** `npm run test:uiux` (`scripts/ui_ux_audit.js`) — verifica clichês de IA, jargão técnico interno, tiles com marca d’água, inversão Volt-sobre-Volt no modo escuro, checkboxes com `accent-*`, pickers nativos e `window.open(..., '_blank')` sem `noopener`.
- **Auditoria comportamental e visual:** skill `ui-ux-judge` (`skills/proprias/ui-ux-judge/SKILL.md`) + sonda DOM [`dom_layout_probe.js`](../../skills/proprias/ui-ux-judge/scripts/dom_layout_probe.js) em Desktop (`1440×900`), Laptop (`1366×768`) e Mobile (`390×844`), Claro e Escuro.
- **Meta permanente:** **0 findings** (`P0`, `P1` e `P2`).
