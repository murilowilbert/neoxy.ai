/**
 * Catálogo oficial de variantes personalizáveis, temas curados UI/UX, biblioteca de fontes
 * e fábricas de blocos do Agregador de Links Self-Service (Web → Links Studio).
 */

export type HeroLayoutVariant = 'full_bleed' | 'inset_card' | 'minimal_logo';
export type CouponTicketVariant = 'ticket_split' | 'ticket_compact';
export type CountdownBannerVariant = 'black_yellow' | 'flip_clock' | 'brand_dark';
export type BentoLayoutVariant =
  | 'carousel_deck'
  | 'carousel_stack_3d'
  | 'carousel_diagonal_blades'
  | 'carousel_spring'
  | 'grid_2x2';
export type ActionIconStyleVariant = 'bare' | 'boxed';
export type SocialLinksVariant = 'circles_row' | 'action_buttons';
export type FooterStyleVariant = 'split_logo_terms' | 'pill_text';

export type LinkHubBlockType =
  | 'hero_carousel'
  | 'coupon_ticket'
  | 'countdown_banner'
  | 'offers_carousel'
  | 'bento_grid'
  | 'featured_card'
  | 'auto_accordion_buttons'
  | 'image_card_button'
  | 'slideshow_card_button'
  | 'action_links'
  | 'social_circles'
  | 'hours_accordion';

export type LinkHubCardAspectRatio = '16/9' | '16/10' | '4/3';
export type SlideshowOrderMode = 'sequential' | 'random';

export interface LinkHubBlockStyleOverride {
  bgColor?: string;
  accentColor?: string;
  textColor?: string;
  gradient?: string;
}

export type LinkHubFontId =
  | 'ibm_plex_sans'
  | 'plus_jakarta_sans'
  | 'outfit'
  | 'sora'
  | 'space_grotesk'
  | 'dm_sans'
  | 'bricolage_grotesque'
  | 'syne'
  | 'montserrat'
  | 'poppins'
  | 'playfair_display'
  | 'fraunces'
  | 'cormorant_garamond'
  | 'oswald'
  | 'bebas_neue'
  | 'anton'
  | 'jetbrains_mono'
  | 'space_mono';

export type LinkHubTypographySlot =
  | 'navbarBrand'
  | 'heroTitle'
  | 'couponDisplay'
  | 'cardTitle'
  | 'buttonLabel'
  | 'body';

export type LinkHubTypographyConfig = Partial<Record<LinkHubTypographySlot, LinkHubFontId>>;

export interface LinkHubFontOption {
  id: LinkHubFontId;
  label: string;
  category: string;
  group: 'Recomendadas NEO' | 'Expressivas' | 'Serifadas & Luxo' | 'Impacto & Promo' | 'Técnicas';
  recommended?: boolean;
  cssFamily: string;
  /** Parâmetro estrito da Google Fonts API v2 (allowlist segura, sem URL arbitrária) */
  googleFamilyParam?: string;
}

export const LINK_HUB_FONT_CATALOG: LinkHubFontOption[] = [
  {
    id: 'ibm_plex_sans',
    label: 'IBM Plex Sans',
    category: 'NEO Padrão',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'IBM Plex Sans', system-ui, -apple-system, sans-serif"
  },
  {
    id: 'plus_jakarta_sans',
    label: 'Plus Jakarta Sans',
    category: 'Corporativa Limpa',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Plus+Jakarta+Sans:wght@400;500;600;700;800'
  },
  {
    id: 'outfit',
    label: 'Outfit',
    category: 'Geométrica Amigável',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'Outfit', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Outfit:wght@400;500;600;700;800'
  },
  {
    id: 'sora',
    label: 'Sora',
    category: 'Moderna & Tech',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'Sora', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Sora:wght@400;600;700;800'
  },
  {
    id: 'space_grotesk',
    label: 'Space Grotesk',
    category: 'Editorial Urbana',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'Space Grotesk', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Space+Grotesk:wght@500;600;700'
  },
  {
    id: 'dm_sans',
    label: 'DM Sans',
    category: 'Minimalista',
    group: 'Recomendadas NEO',
    recommended: true,
    cssFamily: "'DM Sans', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'DM+Sans:wght@400;500;600;700'
  },
  {
    id: 'bricolage_grotesque',
    label: 'Bricolage Grotesque',
    category: 'Expressiva & Autoral',
    group: 'Expressivas',
    cssFamily: "'Bricolage Grotesque', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Bricolage+Grotesque:wght@600;700;800'
  },
  {
    id: 'syne',
    label: 'Syne',
    category: 'Criativa & Ousada',
    group: 'Expressivas',
    cssFamily: "'Syne', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Syne:wght@600;700;800'
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    category: 'Geométrica Clássica',
    group: 'Expressivas',
    cssFamily: "'Montserrat', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Montserrat:wght@400;500;600;700;800'
  },
  {
    id: 'poppins',
    label: 'Poppins',
    category: 'Versátil & Amigável',
    group: 'Expressivas',
    cssFamily: "'Poppins', system-ui, -apple-system, sans-serif",
    googleFamilyParam: 'Poppins:wght@400;500;600;700;800'
  },
  {
    id: 'playfair_display',
    label: 'Playfair Display',
    category: 'Serifada Premium',
    group: 'Serifadas & Luxo',
    cssFamily: "'Playfair Display', Georgia, serif",
    googleFamilyParam: 'Playfair+Display:wght@600;700;800'
  },
  {
    id: 'fraunces',
    label: 'Fraunces',
    category: 'Editorial Boutique',
    group: 'Serifadas & Luxo',
    cssFamily: "'Fraunces', Georgia, serif",
    googleFamilyParam: 'Fraunces:wght@600;700;800'
  },
  {
    id: 'cormorant_garamond',
    label: 'Cormorant Garamond',
    category: 'Alta Sofisticação',
    group: 'Serifadas & Luxo',
    cssFamily: "'Cormorant Garamond', Georgia, serif",
    googleFamilyParam: 'Cormorant+Garamond:wght@600;700'
  },
  {
    id: 'oswald',
    label: 'Oswald',
    category: 'Condensada Impacto',
    group: 'Impacto & Promo',
    cssFamily: "'Oswald', system-ui, sans-serif",
    googleFamilyParam: 'Oswald:wght@500;600;700'
  },
  {
    id: 'bebas_neue',
    label: 'Bebas Neue',
    category: 'Display Caixa Alta',
    group: 'Impacto & Promo',
    cssFamily: "'Bebas Neue', system-ui, sans-serif",
    googleFamilyParam: 'Bebas+Neue:wght@400'
  },
  {
    id: 'anton',
    label: 'Anton',
    category: 'Manchete Forte',
    group: 'Impacto & Promo',
    cssFamily: "'Anton', system-ui, sans-serif",
    googleFamilyParam: 'Anton:wght@400'
  },
  {
    id: 'jetbrains_mono',
    label: 'JetBrains Mono',
    category: 'Monoespaçada / Códigos',
    group: 'Técnicas',
    cssFamily: "'JetBrains Mono', ui-monospace, monospace",
    googleFamilyParam: 'JetBrains+Mono:wght@500;700'
  },
  {
    id: 'space_mono',
    label: 'Space Mono',
    category: 'Editorial Tech',
    group: 'Técnicas',
    cssFamily: "'Space Mono', ui-monospace, monospace",
    googleFamilyParam: 'Space+Mono:wght@400;700'
  }
];

export const LINK_HUB_TYPOGRAPHY_SLOTS: Array<{
  slot: LinkHubTypographySlot;
  label: string;
  hint: string;
}> = [
  { slot: 'navbarBrand', label: 'Marca na Navbar', hint: 'Nome/logo no topo flutuante' },
  { slot: 'heroTitle', label: 'Título do Hero', hint: 'Manchetes principais da capa' },
  { slot: 'couponDisplay', label: 'Cupom e Timer', hint: 'Valor da oferta e contagem' },
  { slot: 'cardTitle', label: 'Títulos da Vitrine', hint: 'Nomes nos cards do carrossel' },
  { slot: 'buttonLabel', label: 'Botões e CTAs', hint: 'Rótulos dos links principais' },
  { slot: 'body', label: 'Textos e Subtítulos', hint: 'Descrições, horários e rodapé' }
];

const FONT_MAP = new Map<LinkHubFontId, LinkHubFontOption>(
  LINK_HUB_FONT_CATALOG.map((f) => [f.id, f])
);

export function resolveLinkHubFontFamily(
  fontId?: LinkHubFontId | string | null,
  fallbackId: LinkHubFontId = 'ibm_plex_sans'
): string {
  const found = (fontId && FONT_MAP.get(fontId as LinkHubFontId)) || FONT_MAP.get(fallbackId);
  return found?.cssFamily || "'IBM Plex Sans', system-ui, -apple-system, sans-serif";
}

/**
 * Carrega sob demanda apenas as fontes da allowlist usadas no tema atual (zero peso no Dashboard).
 */
export function ensureLinkHubFontsLoaded(typography?: LinkHubTypographyConfig | null): void {
  if (typeof document === 'undefined' || !typography) return;
  const ids = Object.values(typography).filter(Boolean) as LinkHubFontId[];
  ensureFontIdsLoaded(ids);
}

/**
 * Carrega lista arbitrária (dentro da allowlist) para prévia real no seletor de fontes.
 */
export function ensureFontIdsLoaded(fontIds: LinkHubFontId[]): void {
  if (typeof document === 'undefined' || !Array.isArray(fontIds) || fontIds.length === 0) return;
  const params = new Set<string>();
  fontIds.forEach((fontId) => {
    const entry = FONT_MAP.get(fontId);
    if (entry?.googleFamilyParam) params.add(entry.googleFamilyParam);
  });
  if (params.size === 0) return;

  const sorted = Array.from(params).sort();
  const linkId = `nx-linkhub-fonts-${sorted.join('|').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  if (document.getElementById(linkId)) return;

  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${sorted.map((p) => `family=${p}`).join('&')}&display=swap`;
  document.head.appendChild(link);
}

export interface LinkHubNavbarConfig {
  enabled: boolean;
  style?: 'glass_pill';
  brandLabel?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  glassBg?: string;
  ctaBg?: string;
  ctaFg?: string;
}

export interface LinkHubThemePreset {
  id: string;
  name: string;
  segment: string;
  mode: 'dark' | 'light';
  swatches: [string, string, string];
  theme: {
    mode: 'dark' | 'light';
    bg: string;
    surface: string;
    surfaceAlt: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    accentFg: string;
    couponGradient: string;
    couponBottomGradient: string;
    couponText: string;
    heroOverlay: string;
    navbarGlassBg: string;
    navbarCtaBg: string;
    navbarCtaFg: string;
    typography: LinkHubTypographyConfig;
  };
}

/**
 * 9 Paletas Curadas de UI/UX (contraste WCAG AA+ validado, prontas em 1 clique).
 */
export const LINK_HUB_THEME_PRESETS: LinkHubThemePreset[] = [
  {
    id: 'brasa_artesanal',
    name: 'Brasa Artesanal',
    segment: 'Gastronomia & Burger',
    mode: 'dark',
    swatches: ['#0E0C0B', '#F97316', '#C2410C'],
    theme: {
      mode: 'dark',
      bg: '#0E0C0B',
      surface: '#191513',
      surfaceAlt: '#241E1B',
      border: 'rgba(255, 255, 255, 0.10)',
      text: '#FAF8F5',
      muted: '#B5ABA2',
      accent: '#F97316',
      accentFg: '#0B0908',
      couponGradient: 'linear-gradient(135deg, #431407 0%, #C2410C 48%, #F97316 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(12, 6, 3, 0.62) 0%, rgba(12, 6, 3, 0.34) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.08) 38%, rgba(0,0,0,0.84) 100%)',
      navbarGlassBg: 'rgba(255, 255, 255, 0.18)',
      navbarCtaBg: '#0A0A0B',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'space_grotesk',
        heroTitle: 'bricolage_grotesque',
        couponDisplay: 'oswald',
        cardTitle: 'space_grotesk',
        buttonLabel: 'dm_sans',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'corporativo_agua',
    name: 'Água & Ambiental',
    segment: 'Serviços & Engenharia',
    mode: 'light',
    swatches: ['#F2F6FA', '#0B7AC8', '#259A5A'],
    theme: {
      mode: 'light',
      bg: '#F2F6FA',
      surface: '#FFFFFF',
      surfaceAlt: '#E7F0F8',
      border: 'rgba(18, 49, 97, 0.10)',
      text: '#0F2447',
      muted: '#516582',
      accent: '#0B7AC8',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #132F5E 0%, #0B7AC8 58%, #259A5A 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(10, 26, 54, 0.72) 0%, rgba(12, 34, 68, 0.44) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(11, 29, 59, 0.50) 0%, rgba(11, 29, 59, 0.12) 38%, rgba(11, 29, 59, 0.88) 100%)',
      navbarGlassBg: 'rgba(15, 36, 71, 0.76)',
      navbarCtaBg: '#259A5A',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'outfit',
        heroTitle: 'outfit',
        couponDisplay: 'sora',
        cardTitle: 'plus_jakarta_sans',
        buttonLabel: 'plus_jakarta_sans',
        body: 'plus_jakarta_sans'
      }
    }
  },
  {
    id: 'neo_carbono_volt',
    name: 'NEO Carbono & Volt',
    segment: 'Tech & Performance',
    mode: 'dark',
    swatches: ['#09090B', '#D4FF00', '#18181B'],
    theme: {
      mode: 'dark',
      bg: '#09090B',
      surface: '#121215',
      surfaceAlt: '#1B1B20',
      border: 'rgba(255, 255, 255, 0.10)',
      text: '#FAFAFA',
      muted: '#A1A1AA',
      accent: '#D4FF00',
      accentFg: '#09090B',
      couponGradient: 'linear-gradient(135deg, #111214 0%, #273208 55%, #4D6600 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(9, 9, 11, 0.72) 0%, rgba(9, 9, 11, 0.45) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(9,9,11,0.48) 0%, rgba(9,9,11,0.08) 38%, rgba(9,9,11,0.88) 100%)',
      navbarGlassBg: 'rgba(255, 255, 255, 0.16)',
      navbarCtaBg: '#D4FF00',
      navbarCtaFg: '#09090B',
      typography: {
        navbarBrand: 'sora',
        heroTitle: 'space_grotesk',
        couponDisplay: 'sora',
        cardTitle: 'ibm_plex_sans',
        buttonLabel: 'ibm_plex_sans',
        body: 'ibm_plex_sans'
      }
    }
  },
  {
    id: 'clinica_salvia',
    name: 'Clínica & Sálvia',
    segment: 'Saúde & Bem-estar',
    mode: 'light',
    swatches: ['#F6F5F1', '#2A6F5E', '#DCE8E3'],
    theme: {
      mode: 'light',
      bg: '#F6F5F1',
      surface: '#FFFFFF',
      surfaceAlt: '#EAF0ED',
      border: 'rgba(28, 56, 48, 0.10)',
      text: '#162C26',
      muted: '#556B65',
      accent: '#2A6F5E',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #163A32 0%, #2A6F5E 58%, #479480 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(16, 44, 37, 0.70) 0%, rgba(16, 44, 37, 0.42) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(18, 42, 36, 0.46) 0%, rgba(18, 42, 36, 0.08) 40%, rgba(18, 42, 36, 0.84) 100%)',
      navbarGlassBg: 'rgba(22, 44, 38, 0.76)',
      navbarCtaBg: '#2A6F5E',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'plus_jakarta_sans',
        heroTitle: 'fraunces',
        couponDisplay: 'plus_jakarta_sans',
        cardTitle: 'plus_jakarta_sans',
        buttonLabel: 'dm_sans',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'editorial_terracota',
    name: 'Marfim & Terracota',
    segment: 'Estética & Moda',
    mode: 'light',
    swatches: ['#FAF6F1', '#B85038', '#EFE5DA'],
    theme: {
      mode: 'light',
      bg: '#FAF6F1',
      surface: '#FFFFFF',
      surfaceAlt: '#F2E9DF',
      border: 'rgba(72, 40, 28, 0.10)',
      text: '#261813',
      muted: '#735D54',
      accent: '#B85038',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #5C2217 0%, #9E3E29 55%, #C9644A 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(46, 17, 11, 0.68) 0%, rgba(46, 17, 11, 0.40) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(38, 20, 14, 0.45) 0%, rgba(38, 20, 14, 0.10) 40%, rgba(38, 20, 14, 0.84) 100%)',
      navbarGlassBg: 'rgba(38, 24, 19, 0.76)',
      navbarCtaBg: '#B85038',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'playfair_display',
        heroTitle: 'playfair_display',
        couponDisplay: 'playfair_display',
        cardTitle: 'dm_sans',
        buttonLabel: 'dm_sans',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'grafite_ouro',
    name: 'Grafite & Ouro',
    segment: 'Barbearia & Advocacia',
    mode: 'dark',
    swatches: ['#101114', '#D4A13A', '#1C1E24'],
    theme: {
      mode: 'dark',
      bg: '#101114',
      surface: '#17191E',
      surfaceAlt: '#21242B',
      border: 'rgba(212, 161, 58, 0.16)',
      text: '#F7F5F0',
      muted: '#A3A19A',
      accent: '#D4A13A',
      accentFg: '#0B0B0D',
      couponGradient: 'linear-gradient(135deg, #1E180B 0%, #7C5B18 52%, #C9962E 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(14, 11, 5, 0.72) 0%, rgba(14, 11, 5, 0.46) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(10,11,14,0.48) 0%, rgba(10,11,14,0.08) 38%, rgba(10,11,14,0.88) 100%)',
      navbarGlassBg: 'rgba(16, 17, 20, 0.72)',
      navbarCtaBg: '#D4A13A',
      navbarCtaFg: '#0B0B0D',
      typography: {
        navbarBrand: 'oswald',
        heroTitle: 'playfair_display',
        couponDisplay: 'oswald',
        cardTitle: 'montserrat',
        buttonLabel: 'montserrat',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'espresso_caramelo',
    name: 'Espresso & Caramelo',
    segment: 'Cafeteria & Padaria',
    mode: 'dark',
    swatches: ['#16110E', '#D97724', '#291E18'],
    theme: {
      mode: 'dark',
      bg: '#16110E',
      surface: '#211914',
      surfaceAlt: '#2E231C',
      border: 'rgba(255, 240, 224, 0.10)',
      text: '#FBF5EE',
      muted: '#BEB0A3',
      accent: '#D97724',
      accentFg: '#120C08',
      couponGradient: 'linear-gradient(135deg, #3B1E0D 0%, #9A4A16 54%, #D97724 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(22, 12, 6, 0.70) 0%, rgba(22, 12, 6, 0.42) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(22,14,9,0.46) 0%, rgba(22,14,9,0.08) 38%, rgba(22,14,9,0.86) 100%)',
      navbarGlassBg: 'rgba(22, 17, 14, 0.68)',
      navbarCtaBg: '#D97724',
      navbarCtaFg: '#120C08',
      typography: {
        navbarBrand: 'fraunces',
        heroTitle: 'fraunces',
        couponDisplay: 'bricolage_grotesque',
        cardTitle: 'outfit',
        buttonLabel: 'dm_sans',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'minimalista_pb',
    name: 'Alabastro P&B',
    segment: 'Arquitetura & Studio',
    mode: 'light',
    swatches: ['#F6F6F4', '#0A0A0B', '#E4E4E7'],
    theme: {
      mode: 'light',
      bg: '#F6F6F4',
      surface: '#FFFFFF',
      surfaceAlt: '#EFEFED',
      border: 'rgba(10, 10, 11, 0.10)',
      text: '#0A0A0B',
      muted: '#63636B',
      accent: '#0A0A0B',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #09090B 0%, #27272A 58%, #3F3F46 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(9, 9, 11, 0.75) 0%, rgba(9, 9, 11, 0.46) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.08) 38%, rgba(0,0,0,0.84) 100%)',
      navbarGlassBg: 'rgba(10, 10, 11, 0.78)',
      navbarCtaBg: '#FFFFFF',
      navbarCtaFg: '#0A0A0B',
      typography: {
        navbarBrand: 'space_grotesk',
        heroTitle: 'space_grotesk',
        couponDisplay: 'space_grotesk',
        cardTitle: 'ibm_plex_sans',
        buttonLabel: 'ibm_plex_sans',
        body: 'ibm_plex_sans'
      }
    }
  },
  {
    id: 'garagem_carmesim',
    name: 'Garagem & Carmesim',
    segment: 'Estética Automotiva',
    mode: 'dark',
    swatches: ['#0B0B0D', '#DC2626', '#1E1E24'],
    theme: {
      mode: 'dark',
      bg: '#0B0B0D',
      surface: '#141418',
      surfaceAlt: '#1E1E24',
      border: 'rgba(255, 255, 255, 0.10)',
      text: '#F5F5F7',
      muted: '#A1A1AA',
      accent: '#DC2626',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #18181B 0%, #7F1D1D 52%, #DC2626 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(11, 11, 13, 0.72) 0%, rgba(11, 11, 13, 0.44) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(11,11,13,0.52) 0%, rgba(11,11,13,0.12) 40%, rgba(11,11,13,0.88) 100%)',
      navbarGlassBg: 'rgba(11, 11, 13, 0.72)',
      navbarCtaBg: '#DC2626',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'oswald',
        heroTitle: 'space_grotesk',
        couponDisplay: 'oswald',
        cardTitle: 'space_grotesk',
        buttonLabel: 'dm_sans',
        body: 'dm_sans'
      }
    }
  },
  {
    id: 'laranja_editorial',
    name: 'Laranja & Grafite',
    segment: 'Despachante & Serviços',
    mode: 'light',
    swatches: ['#F7F7F5', '#EA580C', '#111827'],
    theme: {
      mode: 'light',
      bg: '#F7F7F5',
      surface: '#FFFFFF',
      surfaceAlt: '#EFEFEA',
      border: 'rgba(17, 24, 39, 0.10)',
      text: '#111827',
      muted: '#52525B',
      accent: '#EA580C',
      accentFg: '#FFFFFF',
      couponGradient: 'linear-gradient(135deg, #111827 0%, #9A3412 56%, #EA580C 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(17, 24, 39, 0.74) 0%, rgba(17, 24, 39, 0.46) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(17,24,39,0.50) 0%, rgba(17,24,39,0.12) 40%, rgba(17,24,39,0.86) 100%)',
      navbarGlassBg: 'rgba(17, 24, 39, 0.80)',
      navbarCtaBg: '#EA580C',
      navbarCtaFg: '#FFFFFF',
      typography: {
        navbarBrand: 'oswald',
        heroTitle: 'sora',
        couponDisplay: 'oswald',
        cardTitle: 'plus_jakarta_sans',
        buttonLabel: 'plus_jakarta_sans',
        body: 'plus_jakarta_sans'
      }
    }
  },
  {
    id: 'marinho_ciano',
    name: 'Marinho & Ciano',
    segment: 'B2B & Consultoria',
    mode: 'dark',
    swatches: ['#081426', '#22A7E0', '#122440'],
    theme: {
      mode: 'dark',
      bg: '#081426',
      surface: '#0F203A',
      surfaceAlt: '#172E52',
      border: 'rgba(148, 197, 255, 0.14)',
      text: '#F1F6FC',
      muted: '#93ACC9',
      accent: '#22A7E0',
      accentFg: '#061324',
      couponGradient: 'linear-gradient(135deg, #0A1E3D 0%, #0E5A9E 55%, #22A7E0 100%)',
      couponBottomGradient:
        'linear-gradient(180deg, rgba(6, 18, 38, 0.72) 0%, rgba(6, 18, 38, 0.45) 100%)',
      couponText: '#FFFFFF',
      heroOverlay:
        'linear-gradient(180deg, rgba(8,20,38,0.48) 0%, rgba(8,20,38,0.10) 38%, rgba(8,20,38,0.88) 100%)',
      navbarGlassBg: 'rgba(8, 20, 38, 0.74)',
      navbarCtaBg: '#22A7E0',
      navbarCtaFg: '#061324',
      typography: {
        navbarBrand: 'sora',
        heroTitle: 'plus_jakarta_sans',
        couponDisplay: 'sora',
        cardTitle: 'plus_jakarta_sans',
        buttonLabel: 'plus_jakarta_sans',
        body: 'plus_jakarta_sans'
      }
    }
  }
];

export const LINK_HUB_ICON_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'menu', label: 'Cardápio' },
  { id: 'phone', label: 'Telefone' },
  { id: 'map', label: 'Localização' },
  { id: 'globe', label: 'Site' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'x', label: 'X' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'car', label: 'Carro / Veículo' },
  { id: 'shield', label: 'Garantia / Defesa' },
  { id: 'file', label: 'Documentos' },
  { id: 'images', label: 'Galeria / Fotos' },
  { id: 'folder', label: 'Drive / Arquivos' },
  { id: 'wrench', label: 'Serviço Técnico' },
  { id: 'external', label: 'Link Externo' }
];

export const LINK_HUB_SOCIAL_OPTIONS: Array<{ id: string; label: string; placeholderUrl: string }> = [
  { id: 'instagram', label: 'Instagram', placeholderUrl: 'https://instagram.com/suaempresa' },
  { id: 'facebook', label: 'Facebook', placeholderUrl: 'https://facebook.com/suaempresa' },
  { id: 'tiktok', label: 'TikTok', placeholderUrl: 'https://tiktok.com/@suaempresa' },
  { id: 'x', label: 'X (Twitter)', placeholderUrl: 'https://x.com/suaempresa' },
  { id: 'youtube', label: 'YouTube', placeholderUrl: 'https://youtube.com/@suaempresa' },
  { id: 'whatsapp', label: 'WhatsApp', placeholderUrl: 'https://wa.me/5551999999999' },
  { id: 'globe', label: 'Site Oficial', placeholderUrl: 'https://suaempresa.com.br' }
];

export const LINK_HUB_PERK_ICONS: Array<{ id: string; label: string }> = [
  { id: 'truck', label: 'Entrega / Frota' },
  { id: 'bag', label: 'Retirada / Pedido' },
  { id: 'clock', label: 'Rapidez / Horário' },
  { id: 'shield', label: 'Garantia / Qualidade' },
  { id: 'tag', label: 'Oferta / Cupom' }
];

export interface ParsedGradient {
  angle: number;
  stops: string[];
}

export function parseLinearGradient(raw?: string, fallback: ParsedGradient = { angle: 135, stops: ['#132F5E', '#0B7AC8', '#259A5A'] }): ParsedGradient {
  if (!raw || typeof raw !== 'string') return fallback;
  const angleMatch = raw.match(/(\d{1,3})deg/i);
  const hexes = raw.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi);
  if (!hexes || hexes.length < 2) return fallback;
  const normalized = hexes.slice(0, 3).map((h) =>
    h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h.toUpperCase()
  );
  return {
    angle: angleMatch ? Math.min(360, Math.max(0, Number(angleMatch[1]))) : 135,
    stops: normalized
  };
}

export function buildLinearGradient(angle: number, stops: string[]): string {
  const safeAngle = Math.min(360, Math.max(0, Math.round(angle || 135)));
  const cleanStops = stops.filter((s) => /^#[0-9a-f]{6}$/i.test(s));
  if (cleanStops.length < 2) return 'linear-gradient(135deg, #111214 0%, #27272A 100%)';
  if (cleanStops.length === 2) {
    return `linear-gradient(${safeAngle}deg, ${cleanStops[0]} 0%, ${cleanStops[1]} 100%)`;
  }
  return `linear-gradient(${safeAngle}deg, ${cleanStops[0]} 0%, ${cleanStops[1]} 52%, ${cleanStops[2]} 100%)`;
}

export const LINK_HUB_BLOCK_CATALOG: Array<{
  type: LinkHubBlockType;
  label: string;
  description: string;
}> = [
  {
    type: 'hero_carousel',
    label: 'Capa Hero Carrossel',
    description: 'Slides em tela cheia no topo com manchete, botão pílula e barras estilo Stories.'
  },
  {
    type: 'coupon_ticket',
    label: 'Ticket de Cupom',
    description: 'Cupom copiável em 1 toque com degradê, linha de corte e 3 benefícios.'
  },
  {
    type: 'countdown_banner',
    label: 'Timer de Campanha',
    description: 'Contagem regressiva Black Friday / Lançamento com botão Ativar lembrete.'
  },
  {
    type: 'offers_carousel',
    label: 'Carrossel de Ofertas',
    description: 'Cards horizontais com marca, foto, selo recortado de preço/desconto e prova social.'
  },
  {
    type: 'bento_grid',
    label: 'Vitrine / Carrossel',
    description: 'Cards visuais em Deck 3D Loop, Carrossel Elástico ou Grade 2×2.'
  },
  {
    type: 'auto_accordion_buttons',
    label: 'Botões Auto-Expansíveis (Timer)',
    description: 'Lista de botões onde um expande por vez em loop revelando a imagem com timer circular.'
  },
  {
    type: 'image_card_button',
    label: 'Botão com Imagem Fixa',
    description: 'Card/botão estático com foto sempre visível em proporção fixa no topo.'
  },
  {
    type: 'slideshow_card_button',
    label: 'Botão com Slideshow de Fotos',
    description: 'Card com galeria alternando fotos automaticamente sem mudar a altura (aspect-ratio fixo).'
  },
  {
    type: 'action_links',
    label: 'Botões de Ação',
    description: 'Links diretos com ícone personalizado, destaque principal ou seletor de mapas.'
  },
  {
    type: 'social_circles',
    label: 'Redes Sociais (Bolinhas)',
    description: 'Linha horizontal de ícones circulares para Instagram, TikTok, Facebook, X e mais.'
  },
  {
    type: 'hours_accordion',
    label: 'Horários de Atendimento',
    description: 'Acordeão compacto com dias e horários ou área de cobertura.'
  }
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDefaultBlock(type: LinkHubBlockType, brandLabel = 'SUA EMPRESA'): any {
  switch (type) {
    case 'hero_carousel':
      return {
        id: uid('hero'),
        type: 'hero_carousel',
        layout: 'full_bleed',
        showStatusBadge: false,
        logoText: brandLabel,
        slides: [
          {
            id: uid('slide'),
            headline: 'Destaque principal da sua marca.',
            pillPrefix: 'NOVIDADE',
            pillLabel: 'Conhecer agora',
            imageUrl:
              'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            ctaUrl: ''
          }
        ]
      };
    case 'coupon_ticket':
      return {
        id: uid('coupon'),
        type: 'coupon_ticket',
        variant: 'ticket_split',
        eyebrow: 'OFERTA EXCLUSIVA',
        brandTag: brandLabel.slice(0, 18),
        discountText: '15% OFF',
        subtitle: 'Válido para pedidos diretos pelo link da bio',
        code: 'BEMVINDO15',
        ctaLabel: 'COPIAR',
        perks: [
          { icon: 'truck', label: 'Entrega rápida' },
          { icon: 'shield', label: 'Qualidade garantida' },
          { icon: 'clock', label: 'Atendimento ágil' }
        ]
      };
    case 'countdown_banner':
      return {
        id: uid('countdown'),
        type: 'countdown_banner',
        variant: 'black_yellow',
        eyebrow: 'CAMPANHA ESPECIAL',
        badge: 'OFERTA LIMITADA',
        title: 'Começo da Black Friday',
        subtitle: 'Ative o lembrete para receber as condições em primeira mão.',
        ctaLabel: 'Ativar lembrete',
        ctaActiveLabel: 'Lembrete ativado',
        fallbackOffsetSeconds: 259200,
        reminderWhatsappUrl: ''
      };
    case 'offers_carousel':
      return {
        id: uid('offers'),
        type: 'offers_carousel',
        sectionTitle: 'Ofertas em destaque:',
        items: [
          {
            id: uid('offer'),
            brandName: 'Oferta da Casa',
            badgeValue: '-15%',
            title: '15% OFF no seu primeiro pedido pelo WhatsApp!',
            footerText: '47 pedidos hoje.',
            imageUrl:
              'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('offer'),
            brandName: 'Combo Especial',
            badgeValue: 'R$ 49',
            title: 'Combo completo com acompanhamento e bebida',
            footerText: '28 pedidos hoje.',
            imageUrl:
              'https://images.unsplash.com/photo-1594212699903-ec8a3eca50f5?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('offer'),
            brandName: 'Edição Limitada',
            badgeValue: 'Novo',
            title: 'Lançamento exclusivo desta semana na chapa',
            footerText: '19 pedidos hoje.',
            imageUrl:
              'https://images.unsplash.com/photo-1553979459-d2229ba7433b?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          }
        ]
      };
    case 'bento_grid':
      return {
        id: uid('bento'),
        type: 'bento_grid',
        layout: 'carousel_deck',
        sectionTitle: 'Nossos destaques',
        items: [
          {
            id: uid('card'),
            title: 'Serviço ou Produto 1',
            subtitle: 'Descrição curta',
            badge: 'Destaque',
            ctaLabel: 'Saiba mais',
            imageUrl:
              'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('card'),
            title: 'Serviço ou Produto 2',
            subtitle: 'Sob consulta',
            ctaLabel: 'Ver detalhes',
            imageUrl:
              'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('card'),
            title: 'Serviço ou Produto 3',
            subtitle: 'Atendimento exclusivo',
            ctaLabel: 'Solicitar agora',
            imageUrl:
              'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=600&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          }
        ]
      };
    case 'auto_accordion_buttons':
      return {
        id: uid('accordion'),
        type: 'auto_accordion_buttons',
        sectionTitle: 'Nossos serviços',
        intervalMs: 4800,
        aspectRatio: '16/10',
        items: [
          {
            id: uid('acc'),
            label: 'Lavagem Premium & Detalhada',
            sublabel: 'Limpeza técnica interna e externa',
            badge: 'Destaque',
            ctaLabel: 'Agendar',
            icon: 'car',
            imageUrl:
              'https://images.unsplash.com/photo-1607860108855-64acf2078ed9?auto=format&fit=crop&w=900&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('acc'),
            label: 'Polimento Técnico',
            sublabel: 'Remoção de riscos e brilho profundo',
            ctaLabel: 'Orçamento',
            icon: 'wrench',
            imageUrl:
              'https://images.unsplash.com/photo-1520340356584-f9917d1eea6f?auto=format&fit=crop&w=900&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          },
          {
            id: uid('acc'),
            label: 'Proteção & Vitrificação',
            sublabel: 'Acabamento duradouro contra sol e chuva',
            ctaLabel: 'Saber mais',
            icon: 'shield',
            imageUrl:
              'https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&w=900&q=80',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1,
            url: ''
          }
        ]
      };
    case 'image_card_button':
      return {
        id: uid('imgbtn'),
        type: 'image_card_button',
        aspectRatio: '16/10',
        label: 'Atendimento Especializado',
        sublabel: 'Fale com nossa equipe pelo WhatsApp',
        badge: 'Destaque',
        ctaLabel: 'Chamar agora',
        icon: 'whatsapp',
        imageUrl:
          'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=80',
        imagePosX: 50,
        imagePosY: 50,
        imageZoom: 1,
        url: ''
      };
    case 'slideshow_card_button':
      return {
        id: uid('slideshow'),
        type: 'slideshow_card_button',
        aspectRatio: '16/10',
        intervalMs: 3400,
        order: 'sequential',
        label: 'Ver galeria completa',
        sublabel: 'Acesse todas as fotos em alta qualidade',
        badge: 'Galeria',
        icon: 'folder',
        url: '',
        images: [
          {
            id: uid('simg'),
            imageUrl:
              'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80',
            caption: '',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1
          },
          {
            id: uid('simg'),
            imageUrl:
              'https://images.unsplash.com/photo-1542362567-b07e54358753?auto=format&fit=crop&w=900&q=80',
            caption: '',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1
          },
          {
            id: uid('simg'),
            imageUrl:
              'https://images.unsplash.com/photo-1563720223185-11003d516935?auto=format&fit=crop&w=900&q=80',
            caption: '',
            imagePosX: 50,
            imagePosY: 50,
            imageZoom: 1
          }
        ]
      };
    case 'action_links':
      return {
        id: uid('links'),
        type: 'action_links',
        iconStyle: 'bare',
        items: [
          {
            id: uid('btn'),
            label: 'Falar no WhatsApp',
            sublabel: 'Atendimento rápido pela nossa equipe',
            icon: 'whatsapp',
            accent: true,
            url: ''
          },
          {
            id: uid('btn'),
            label: 'Como chegar',
            sublabel: 'Abrir no Google Maps, Waze ou Apple Maps',
            address: 'Endereço do seu estabelecimento',
            actionType: 'map_picker',
            icon: 'map',
            accent: false,
            url: ''
          }
        ]
      };
    case 'social_circles':
      return {
        id: uid('socials'),
        type: 'social_circles',
        items: [
          { id: uid('soc'), label: 'Instagram', icon: 'instagram', url: 'https://instagram.com' },
          { id: uid('soc'), label: 'Facebook', icon: 'facebook', url: 'https://facebook.com' },
          { id: uid('soc'), label: 'TikTok', icon: 'tiktok', url: 'https://tiktok.com' },
          { id: uid('soc'), label: 'X', icon: 'x', url: 'https://x.com' }
        ]
      };
    case 'hours_accordion':
      return {
        id: uid('hours'),
        type: 'hours_accordion',
        title: 'Horários de funcionamento',
        rows: [
          { day: 'Segunda a Sexta', hours: '09:00 às 18:00' },
          { day: 'Sábado', hours: '09:00 às 13:00' }
        ]
      };
    default:
      return {
        id: uid('featured'),
        type: 'featured_card',
        eyebrow: 'DESTAQUE',
        title: 'Título do destaque',
        priceLabel: 'R$ 0,00',
        ctaLabel: 'Ver',
        imageUrl: '',
        imagePosX: 50,
        imagePosY: 50,
        imageZoom: 1,
        url: ''
      };
  }
}

export const LINK_HUB_STYLE_CATALOG = {
  heroLayouts: [
    {
      id: 'full_bleed' as HeroLayoutVariant,
      label: 'Tela Cheia no Topo (Sem Margens)',
      description: 'Imagem encostada nas bordas laterais e superior, estilo app editorial.'
    },
    {
      id: 'inset_card' as HeroLayoutVariant,
      label: 'Card Flutuante com Margem (Clássico)',
      description: 'Card arredondado com respiro nas 4 bordas (estilo v1 preservado).'
    },
    {
      id: 'minimal_logo' as HeroLayoutVariant,
      label: 'Logo Limpa + Texto Simples',
      description: 'Apenas a logo centralizada no topo com um texto simples abaixo, sem carrossel nem moldura.'
    }
  ],
  couponVariants: [
    {
      id: 'ticket_split' as CouponTicketVariant,
      label: 'Cupom Ticket Robusto com Corte Pontilhado',
      description: 'Ticket em 2 tons de degradê, linha de corte tracejada, recortes laterais e benefícios em colunas.'
    },
    {
      id: 'ticket_compact' as CouponTicketVariant,
      label: 'Cupom Compacto (Clássico)',
      description: 'Formato mais fino com faixa horizontal compacta (estilo v1 preservado).'
    }
  ],
  countdownVariants: [
    {
      id: 'black_yellow' as CountdownBannerVariant,
      label: 'Black Friday (Preto & Amarelo)',
      description: 'Card escuro de alto impacto com contagem regressiva ao vivo (Dias, Horas, Min, Seg) e botão Ativar lembrete.'
    },
    {
      id: 'flip_clock' as CountdownBannerVariant,
      label: 'Relógio Flip Mecânico (Split-Flap)',
      description: 'Placas mecânicas split-flap individuais (DD:HH:MM:SS) com detalhes em amarelo ou vermelho.'
    },
    {
      id: 'brand_dark' as CountdownBannerVariant,
      label: 'Campanha da Marca (Escuro)',
      description: 'Versão escura usando a cor principal de destaque configurada no tema do estabelecimento.'
    }
  ],
  bentoLayouts: [
    {
      id: 'carousel_deck' as BentoLayoutVariant,
      label: 'Deck 3D em Loop (Timer Circular)',
      description: '3 cards em profundidade com destaque central, loop infinito, swipe suave e anel de timer circular.'
    },
    {
      id: 'carousel_stack_3d' as BentoLayoutVariant,
      label: 'Stack 3D (Profundidade Z-Axis)',
      description: '5 cards em leque com inclinação 3D em perspectiva, brilho sutil, setas e swipe suave.'
    },
    {
      id: 'carousel_diagonal_blades' as BentoLayoutVariant,
      label: 'Lâminas Diagonais (Expansão Cinética)',
      description: 'Lâminas inclinadas com expansão suave ao toque/loop e títulos verticais nos itens recolhidos.'
    },
    {
      id: 'carousel_spring' as BentoLayoutVariant,
      label: 'Carrossel Horizontal com Resistência Elástica',
      description: 'Cards arrastáveis lateralmente com física elástica (spring drag) e prévia do próximo item.'
    },
    {
      id: 'grid_2x2' as BentoLayoutVariant,
      label: 'Grade Bento 2×2 (4 Itens)',
      description: 'Vitrine clássica em grade fixa de 2 colunas com 4 itens visíveis simultaneamente.'
    }
  ],
  actionIconStyles: [
    {
      id: 'bare' as ActionIconStyleVariant,
      label: 'Ícone Limpo Direto',
      description: 'Ícone minimalista sem moldura externa.'
    },
    {
      id: 'boxed' as ActionIconStyleVariant,
      label: 'Ícone com Moldura Quadrada (Clássico)',
      description: 'Ícone dentro de tile arredondado (estilo v1 preservado).'
    }
  ],
  footerStyles: [
    {
      id: 'split_logo_terms' as FooterStyleVariant,
      label: 'Logo NEO + Termos & Privacidade',
      description: 'Rodapé editorial com assinatura visual NEO à esquerda e links legais à direita.'
    },
    {
      id: 'pill_text' as FooterStyleVariant,
      label: 'Pílula Centralizada (Clássico)',
      description: 'Pílula discreta centralizada (estilo v1 preservado).'
    }
  ]
};
