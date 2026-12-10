---
title: Arquitetura — Módulo Web → Links (Agregador Mobile-First & Insights)
tags: [architecture, web-links, link-in-bio, bento, analytics, custom-domain]
updated: 2026-12-10
---

# 🌐 Arquitetura — Módulo `Web → Links` (Agregador Mobile-First & Insights)

Voltar ao índice: [[_START_HERE]] · Design System: [[Design-System-UIUX]] · Multi-Tenancy: [[Multi-Tenancy]] · Piloto Hamburgueria: [[Brasa-Burger]] · Piloto Serviços: [[Desentupidora-Guri]]

---

## 1. Visão do Produto (PróLINK / Bento Link-in-Bio Personalizável)

O módulo **`Web → Links`** (`web_links`) entrega um **agregador de links visual mobile-first** pensado para biografias do Instagram, WhatsApp e TikTok — superando o formato genérico de lista de botões. Todas as peças foram modeladas com **variantes preservadas** (`web/src/lib/linkHubPresets.ts`) para alimentar o futuro Editor Visual Self-Service:

1. **Responsividade Universal Mobile (`100% Edge-to-Edge` em qualquer celular):**
   - Abaixo de `640px` (`< sm:`), o container ocupa **`w-full max-w-none`** e desativa `scrollbar-gutter: stable`, garantindo zero bordas laterais em iPhone SE (`375px`), iPhone 16 (`393px`), iPhone 16 Pro Max (`440px`), Android phablets e foldables.
   - Em Desktop/Tablet (`>= 640px`), centraliza com elegância em `sm:max-w-[460px] sm:mx-auto`.
2. **Navbar Flutuante Opcional (`theme.navbar.enabled`):** barra translúcida em vidro fosco (`backdrop-blur-xl`, pílula superior) com `glassBg`, `ctaBg` e `ctaFg` customizáveis por marca (ativável/desativável por empresa).
3. **Hero Story Carrossel (`layout: 'full_bleed' | 'inset_card'`):**
   - `full_bleed` *(padrão)*: imagem encostada nas bordas superior e laterais sem margens (`rounded-b-[26px]`), com slides arrastáveis, barras estilo Stories e pill `NA TELA >`.
   - `inset_card` *(preservado)*: versão com margens e card arredondado nas 4 pontas.
   - `showStatusBadge` *(preservado, `false` por padrão)*: exibe ou oculta a pílula de status no canto do topo.
4. **Ticket de Cupom Interativo (`variant: 'ticket_split' | 'ticket_compact'`):**
   - `ticket_split` *(padrão — ativo na Brasa & Malte)*: formato encorpado com cantos `14px`, linha pontilhada de corte com **recortes côncavos transparentes reais via CSS `mask-image`** + `drop-shadow` contornando o recorte, divisão em 2 tons de degradê com sombra interna, **micro-animação elástica no próprio botão ao copiar** (`COUPON_COPY`, sem barra extra) e faixa inferior alta de 3 diferenciais em colunas.
   - `ticket_compact` *(preservado)*: versão compacta em barra única com recorte transparente real.
5. **Banner de Contagem Regressiva de Campanha (`type: 'countdown_banner'`, `variant: 'black_yellow' | 'brand_dark'`):**
   - Módulo promocional para Black Friday, lançamentos e campanhas sazonais (substitui o cupom na **Desentupidora Guri**).
   - Estética Black Friday em carbono escuro + amarelo vibrante (`#FACC15`), cronômetro vivo em 4 tiles (`DIAS · HORAS · MIN · SEG`), e botão **`Ativar lembrete`** com estado persistido + Bottom Sheet para **Receber aviso no WhatsApp** ou **Salvar no Google Agenda**.
6. **Vitrine de Itens (`layout: 'carousel_deck' | 'carousel_spring' | 'grid_2x2'`):**
   - `carousel_deck` *(ativo na Desentupidora Guri)*: **Deck 3D em profundidade em loop infinito**, exibindo sempre no máximo 3 cards simultâneos (anterior à esquerda, ativo em destaque central, próximo à direita), contexto isolado (`isolate z-0` sempre abaixo da navbar `z-40`), sombra sem cortes, swipe horizontal suave com física spring, botão pill translúcido com seta circular branca e **timer circular minimalista** no canto superior direito que carrega suavemente a 60fps e avança automaticamente em loop.
   - `carousel_spring` *(ativo na Brasa & Malte)*: carrossel horizontal arrastável (touch + mouse) com **física elástica de resistência nas bordas** (`motion/react` `dragElastic: 0.28`), bolinhas indicadoras e controles discretos.
   - `grid_2x2` *(preservado)*: grade fixa 2×2 com 4 itens visíveis simultaneamente (todas as 3 variantes alternáveis em 1 clique no painel `Web → Links`).
7. **Redes Sociais em Bolinhas (`type: 'social_circles'`):**
   - Linha horizontal centralizada de botões circulares `48×48px` com apenas o ícone centralizado (**Instagram, Facebook, TikTok, X, YouTube**), ativa na **Brasa & Malte Burger** e com tracking de cliques nos Insights.
8. **Tipografia Modular por Seção (`theme.typography` + `LINK_HUB_FONT_CATALOG`):**
   - 6 slots independentes por página: `navbarBrand`, `heroTitle`, `couponDisplay`, `cardTitle`, `buttonLabel` e `body`.
   - Catálogo curado de 10 famílias (allowlist segura Google Fonts carregada sob demanda apenas quando usada pela página — zero peso extra no Dashboard).
   - Seletor ao vivo já disponível em `Web → Links`, preparando o terreno para o editor self-service.
9. **Botões de Ação (`iconStyle: 'bare' | 'boxed'`) + Seletor de Mapas com Logos Oficiais (`actionType: 'map_picker'`):**
   - `bare` *(padrão)*: ícones limpos `20px` (`stroke-width: 1.75`) sem moldura quadrada externa (`boxed` preservado como opção), usando o ícone vetorial oficial do WhatsApp (`WhatsAppBrandIcon`).
   - Ao clicar em **"Como chegar" / "Onde estamos"**, abre um Bottom Sheet nativo exibindo as **logos reais de Google Maps (fundo branco), Waze e Apple Maps** sem legendas extras, além de **Copiar endereço**.
10. **Rodapé Editorial (`footerStyle: 'split_logo_terms' | 'pill_text'`):**
   - `split_logo_terms` *(padrão)*: assinatura clicável `Feito com` + **logo oficial NEO** (`<NeoxyLogo variant="lockup" />`) levando direto à Landing Page (`/?landing=1`) à esquerda e links funcionais **`Termos · Privacidade`** à direita.
   - `pill_text` *(preservado)*: pílula centralizada clicável clássica.
11. **Paleta Própria por Marca:** cada cliente exibe sua própria identidade visual (`themeJson`), independente do tema Claro/Escuro do Dashboard.

---

## 2. Estratégia de Endereçamento & Domínio Próprio

- **Link gratuito dentro da NEO:**
  - Padrão curto: `/<slug>/links` (ex.: `neoxy.ai/brasa-burger/links`, `neoxy.ai/desentupidora-guri/links`).
  - Alias suportado: `/neo/<slug>/links`.
- **Domínio Próprio (`suaempresa.com.br`):**
  - Campo `LinkHubPage.customDomain` + apontamento DNS `CNAME → links.neoxy.ai`.
  - O endpoint público `GET /api/public/links/resolve` resolve tanto por `?slug=` quanto pelo header `Host` (`customDomain`), com opção white-label (`hideNeoBranding`).

---

## 3. Estúdio Visual Self-Service & Insights (`WebLinksTab.tsx` + `linkhub/*`)

- **Navegação em 3 sub-abas limpas:** **`Editor Visual`** · **`Insights`** · **`Domínio & QR`**.
- **Publicação segura sem rascunho quebrado:** todas as edições refletem com `0ms` na prévia ao vivo e só vão ao ar ao clicar em **`Publicar alterações`** (com indicador de pendência e botão **`Descartar`**).
- **Molde de Celular Realista Fixo (`PhoneMockupFrame.tsx`):** bordas ultrafinas (`5px` titânio), ilha dinâmica minimalista e viewport fiel `1:1` escalado (**iPhone 16 · `393×852`** ou **16 Pro Max · `440×956`**) fixo à direita enquanto o cliente edita à esquerda. No mobile, barra inferior alterna **`Editar` ↔ `Prévia 1:1` + `Publicar`**.
- **Construtor Modular de Sessões (`LinkHubBlocksEditor.tsx`):** adicionar qualquer um dos 7 módulos (Hero, Cupom, Timer, Vitrine/Carrosséis, Botões de Ação com seletor de ícones, Redes em Bolinhas, Horários), reordenar (`↑/↓`), ocultar (`Olho`), excluir, personalizar cores exclusivas por sessão (`styleOverride`) e ajustar fotos com **Enquadramento Interativo não-destrutivo** (`ImageFrameEditor.tsx` — arrastar foco X/Y + zoom + upload direto `/api/tenants/:slug/media/upload`).
- **Aparência Curada & Biblioteca Google Fonts (`LinkHubThemeStudio.tsx`):** 9 paletas UI/UX curadas em 1 clique, cores globais, construtor visual de degradê (2–3 cores + ângulo), configuração da Navbar e 18 fontes Google Fonts (com selo **NEO** nas recomendadas) atribuíveis por seção.
- **Insights por Sessão & Painel Linktree (`linkHubService.js` + `LinkHubSectionInsightsPopover.tsx`):**
  - Coleta Privacy-First (LGPD) em `POST /api/public/links/:slug/event` gravando `VIEW`, `CLICK`, `COUPON_COPY`, `SLIDE_SWIPE`, `REMINDER_CLICK` e `DURATION` (via `navigator.sendBeacon`).
  - Cada sessão no editor tem botão **`Insights`** exibindo cliques, deslizes de carrossel (`SLIDE_SWIPE`), cópias/lembretes, CTR da sessão e ranking interno por item, além do painel completo (`7d | 30d | 90d`) com gráfico diário, origens e dispositivos.

---

## 4. Repositórios Open-Source de Referência Arquitetural
- `limegreen-studio/bento.you` — modelo de blocos modulares Bento Grid em React/Tailwind.
- `heristop/linkfolio` — tracking de eventos DOM desacoplado e performance mobile.
- `LinkBreeze` — analytics privacy-first em SQLite + suporte a domínio próprio.
- `LinkStackOrg/linkstack` — gestão multi-tenant de hubs de links para múltiplos clientes.
