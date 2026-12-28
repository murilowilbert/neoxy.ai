import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, animate } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BellRing,
  BookOpen,
  CalendarPlus,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  Globe,
  Images,
  Instagram,
  MapPin,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  Wrench,
  X
} from 'lucide-react';
import NeoxyLogo from '../components/NeoxyLogo';
import { applyBrowserChromeColor, THEME_CHROME_COLORS } from '../components/ThemeProvider';
import { WhatsAppBrandIcon } from '../components/WhatsAppContactPickerPopover';
import {
  AutoAccordionButtonsBlock,
  ImageCardButtonBlock,
  SlideshowCardButtonBlock
} from '../components/linkhub/LinkHubButtonModules';
import { LinkHubMedia, resolveItemMedia } from '../components/linkhub/LinkHubMedia';
import {
  DiagonalBladesCarousel,
  Stack3DCarousel
} from '../components/linkhub/LinkHubAdvancedCarousels';
import googleMapsLogo from '../assets/apps/google-maps.png';
import wazeLogo from '../assets/apps/waze.png';
import appleMapsLogo from '../assets/apps/apple-maps.png';
import {
  ensureLinkHubFontsLoaded,
  resolveLinkHubFontFamily,
  type ActionIconStyleVariant,
  type BentoLayoutVariant,
  type CountdownBannerVariant,
  type CouponTicketVariant,
  type FooterStyleVariant,
  type HeroLayoutVariant,
  type LinkHubNavbarConfig,
  type LinkHubTypographyConfig
} from '../lib/linkHubPresets';

export interface LinkHubTheme {
  mode?: 'dark' | 'light';
  bg?: string;
  surface?: string;
  surfaceAlt?: string;
  border?: string;
  text?: string;
  muted?: string;
  accent?: string;
  accentFg?: string;
  couponGradient?: string;
  couponBottomGradient?: string;
  couponText?: string;
  heroOverlay?: string;
  navbar?: LinkHubNavbarConfig;
  footerStyle?: FooterStyleVariant;
  typography?: LinkHubTypographyConfig;
}

export interface LinkHubPageData {
  id: string;
  slug: string;
  customDomain?: string | null;
  customDomainStatus?: string;
  title: string;
  subtitle?: string;
  logoText?: string;
  avatarUrl?: string | null;
  theme: LinkHubTheme;
  blocks: any[];
  hideNeoBranding?: boolean;
  active: boolean;
}

function hexToRgbTriplet(hex?: string, fallback = '212, 255, 0'): string {
  const clean = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `${r}, ${g}, ${b}`;
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `${r}, ${g}, ${b}`;
  }
  return fallback;
}

function getOrCreateVisitorId(): string {
  try {
    const key = 'nx_linkhub_vid';
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const next = `v_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
    localStorage.setItem(key, next);
    return next;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

function sendLinkHubEvent(
  slug: string,
  payload: Record<string, any>,
  useBeacon = false
): void {
  const url = `/api/public/links/${encodeURIComponent(slug)}/event`;
  const params = new URLSearchParams(window.location.search);
  const body = JSON.stringify({
    ...payload,
    visitorId: getOrCreateVisitorId(),
    referrer: document.referrer || '',
    utmSource: params.get('utm_source') || ''
  });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }));
      return;
    } catch {
      // Fallback para fetch
    }
  }

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true
  }).catch(() => {});
}

/**
 * Ícones oficiais dos aplicativos de navegação para o seletor "Abrir localização com".
 */
const GoogleMapsAppIcon: React.FC = () => (
  <span className="w-8 h-8 rounded-[9px] bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
    <img src={googleMapsLogo} alt="" aria-hidden="true" className="w-full h-full object-contain" />
  </span>
);

const WazeAppIcon: React.FC = () => (
  <img
    src={wazeLogo}
    alt=""
    aria-hidden="true"
    className="w-8 h-8 rounded-[9px] object-cover shrink-0"
  />
);

const AppleMapsAppIcon: React.FC = () => (
  <img
    src={appleMapsLogo}
    alt=""
    aria-hidden="true"
    className="w-8 h-8 rounded-[9px] object-cover shrink-0"
  />
);

function renderPerkIcon(iconName?: string) {
  switch (iconName) {
    case 'truck':
      return <Truck className="w-4 h-4 shrink-0" />;
    case 'bag':
      return <ShoppingBag className="w-4 h-4 shrink-0" />;
    case 'clock':
      return <Clock className="w-4 h-4 shrink-0" />;
    case 'shield':
      return <ShieldCheck className="w-4 h-4 shrink-0" />;
    default:
      return <Tag className="w-4 h-4 shrink-0" />;
  }
}

export function buildFramedImageStyle(item: any): React.CSSProperties {
  const x = Number.isFinite(Number(item?.imagePosX)) ? Math.max(0, Math.min(100, Number(item.imagePosX))) : 50;
  const y = Number.isFinite(Number(item?.imagePosY)) ? Math.max(0, Math.min(100, Number(item.imagePosY))) : 50;
  const zoom = Number.isFinite(Number(item?.imageZoom)) ? Math.max(1, Math.min(2.5, Number(item.imageZoom))) : 1;
  return {
    objectPosition: `${x}% ${y}%`,
    transformOrigin: `${x}% ${y}%`,
    ...(zoom > 1.005 ? { transform: `scale(${zoom})` } : {})
  };
}

export function renderActionIcon(iconName?: string) {
  switch (iconName) {
    case 'menu':
      return <BookOpen className="w-5 h-5 shrink-0" />;
    case 'whatsapp':
      return <WhatsAppBrandIcon className="w-5 h-5 shrink-0" />;
    case 'map':
      return <MapPin className="w-5 h-5 shrink-0" />;
    case 'instagram':
      return <Instagram className="w-5 h-5 shrink-0" />;
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-5 h-5 shrink-0">
          <path d="M13.5 21v-8.2h2.75l.42-3.2H13.5V7.55c0-.93.26-1.56 1.6-1.56h1.7V3.13A22.7 22.7 0 0 0 14.33 3c-2.45 0-4.13 1.5-4.13 4.24v2.36H7.4v3.2h2.8V21h3.3Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-[18px] h-[18px] shrink-0">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z" />
        </svg>
      );
    case 'x':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-[17px] h-[17px] shrink-0">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="w-5 h-5 shrink-0">
          <path d="M21.58 7.19a2.51 2.51 0 0 0-1.77-1.77C18.25 5 12 5 12 5s-6.25 0-7.81.42a2.51 2.51 0 0 0-1.77 1.77C2 8.75 2 12 2 12s0 3.25.42 4.81a2.51 2.51 0 0 0 1.77 1.77C5.75 19 12 19 12 19s6.25 0 7.81-.42a2.51 2.51 0 0 0 1.77-1.77C22 15.25 22 12 22 12s0-3.25-.42-4.81ZM10 15V9l5.2 3-5.2 3Z" />
        </svg>
      );
    case 'globe':
      return <Globe className="w-5 h-5 shrink-0" />;
    case 'phone':
      return <Phone className="w-5 h-5 shrink-0" />;
    case 'car':
      return <Car className="w-5 h-5 shrink-0" />;
    case 'shield':
      return <ShieldCheck className="w-5 h-5 shrink-0" />;
    case 'file':
      return <FileCheck2 className="w-5 h-5 shrink-0" />;
    case 'images':
      return <Images className="w-5 h-5 shrink-0" />;
    case 'folder':
      return <FolderOpen className="w-5 h-5 shrink-0" />;
    case 'wrench':
      return <Wrench className="w-5 h-5 shrink-0" />;
    default:
      return <ExternalLink className="w-5 h-5 shrink-0" />;
  }
}

function formatDiscountParts(raw: string): { main: string; suffix: string } {
  const clean = String(raw || '').trim();
  const match = clean.match(/^(\d+%)\s+(OFF)$/i);
  if (match) {
    return { main: match[1], suffix: match[2].toUpperCase() };
  }
  return { main: clean, suffix: '' };
}

/**
 * Carrossel horizontal com física elástica (resistência nas bordas + momentum suave) via motion/react.
 */
const BentoSpringCarousel: React.FC<{
  items: any[];
  theme: {
    mode?: string;
    surface: string;
    surfaceAlt: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    accentFg: string;
  };
  cardTitleFont?: string;
  onItemClick: (item: any) => void;
  onManualSwipe?: () => void;
}> = ({ items, theme, cardTitleFont, onItemClick, onManualSwipe }) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const [maxDrag, setMaxDrag] = useState(0);
  const [activeDot, setActiveDot] = useState(0);
  const draggingRef = useRef(false);

  useEffect(() => {
    function measure() {
      const vp = viewportRef.current?.clientWidth || 0;
      const tr = trackRef.current?.scrollWidth || 0;
      setMaxDrag(Math.max(0, tr - vp));
    }
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && viewportRef.current) ro.observe(viewportRef.current);
    if (ro && trackRef.current) ro.observe(trackRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [items.length]);

  useEffect(() => {
    const unsub = x.on('change', (latest) => {
      if (maxDrag <= 0 || items.length <= 1) {
        setActiveDot(0);
        return;
      }
      const progress = Math.max(0, Math.min(1, -latest / maxDrag));
      setActiveDot(Math.round(progress * (items.length - 1)));
    });
    return () => unsub();
  }, [x, maxDrag, items.length]);

  function nudge(direction: -1 | 1) {
    if (maxDrag <= 0) return;
    const step = 192;
    const next = Math.max(-maxDrag, Math.min(0, x.get() - direction * step));
    animate(x, next, { type: 'spring', stiffness: 320, damping: 28 });
  }

  return (
    <div className="space-y-2.5" data-testid="linkhub-bento-carousel">
      <div
        ref={viewportRef}
        className="relative overflow-hidden px-3.5 cursor-grab active:cursor-grabbing touch-pan-y"
      >
        <motion.div
          ref={trackRef}
          drag="x"
          style={{ x }}
          dragConstraints={{ left: -maxDrag, right: 0 }}
          dragElastic={0.28}
          dragMomentum={true}
          dragTransition={{
            bounceStiffness: 320,
            bounceDamping: 26,
            power: 0.24,
            timeConstant: 190
          }}
          onDragStart={() => {
            draggingRef.current = true;
          }}
          onDragEnd={() => {
            onManualSwipe?.();
            window.setTimeout(() => {
              draggingRef.current = false;
            }, 80);
          }}
          className="flex items-stretch gap-2.5 w-max pr-3.5"
        >
          {items.map((item: any) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (draggingRef.current) return;
                onItemClick(item);
              }}
              className={`nx-linkhub-lit ${
                theme.mode === 'light' ? 'nx-linkhub-lit--light' : 'nx-linkhub-lit--dark'
              } group relative w-[176px] shrink-0 rounded-[18px] overflow-hidden text-left transition-transform active:scale-[0.98] select-none`}
              style={{
                backgroundColor: theme.surface,
                border: `1px solid ${theme.border}`
              }}
            >
              <div className="relative h-[132px] w-full overflow-hidden">
                {(() => {
                  const media = resolveItemMedia(item);
                  return media.src ? (
                    <LinkHubMedia
                      src={media.src}
                      poster={media.poster}
                      isVideo={media.isVideo}
                      active={true}
                      alt={item.title}
                      draggable={false}
                      style={buildFramedImageStyle(item)}
                      className="w-full h-full object-cover pointer-events-none transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider opacity-45"
                      style={{ backgroundColor: theme.surfaceAlt, color: theme.muted }}
                    >
                      Sem foto
                    </div>
                  );
                })()}
                {item.badge && (
                  <span
                    className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9.5px] font-bold"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentFg
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <div className="p-2.5 flex items-center justify-between gap-1.5">
                <div className="min-w-0">
                  <div
                    className="text-xs font-bold truncate"
                    style={cardTitleFont ? { fontFamily: cardTitleFont } : undefined}
                  >
                    {item.title}
                  </div>
                  {item.subtitle && (
                    <div
                      className="text-[11px] font-medium tabular-data truncate mt-0.5"
                      style={{ color: theme.muted }}
                    >
                      {item.subtitle}
                    </div>
                  )}
                </div>
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          ))}
        </motion.div>
      </div>

      {/* Controles discretos + bolinhas indicadoras de progresso */}
      {items.length > 2 && maxDrag > 10 && (
        <div className="px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {items.map((it: any, idx: number) => (
              <span
                key={it.id || idx}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: idx === activeDot ? '18px' : '6px',
                  backgroundColor: idx === activeDot ? theme.accent : theme.border
                }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => nudge(-1)}
              aria-label="Voltar carrossel"
              className="w-7 h-7 rounded-full flex items-center justify-center transition-colors"
              style={{
                backgroundColor: theme.surface,
                border: `1px solid ${theme.border}`,
                color: theme.text
              }}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => nudge(1)}
              aria-label="Avançar carrossel"
              className="w-7 h-7 rounded-full flex items-center justify-center transition-colors"
              style={{
                backgroundColor: theme.surface,
                border: `1px solid ${theme.border}`,
                color: theme.text
              }}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Carrossel Horizontal de Ofertas com Física Elástica (resistência spring nas bordas)
 * e cards rompendo as laterais do container base com raios concêntricos (24px / 12px).
 */
const OffersSpringCarousel: React.FC<{
  items: any[];
  blockId: string;
  isLightTheme: boolean;
  cardBg: string;
  blockText: string;
  blockAccent: string;
  borderColor: string;
  surfaceAlt: string;
  mutedColor: string;
  cardTitleFont?: string;
  onItemClick: (id: string, title: string, url?: string) => void;
  onManualSwipe?: () => void;
}> = ({
  items,
  blockId,
  isLightTheme,
  cardBg,
  blockText,
  blockAccent,
  borderColor,
  surfaceAlt,
  mutedColor,
  cardTitleFont,
  onItemClick,
  onManualSwipe
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const x = useMotionValue(0);
  const [maxDrag, setMaxDrag] = useState(0);

  useEffect(() => {
    function measure() {
      if (!viewportRef.current || !trackRef.current) return;
      const overflow = Math.max(
        0,
        trackRef.current.scrollWidth - viewportRef.current.clientWidth
      );
      setMaxDrag(overflow);
      if (x.get() < -overflow) {
        x.set(-overflow);
      }
    }
    measure();
    const ro = new ResizeObserver(measure);
    if (viewportRef.current) ro.observe(viewportRef.current);
    if (trackRef.current) ro.observe(trackRef.current);
    return () => ro.disconnect();
  }, [items.length, x]);

  return (
    <div
      ref={viewportRef}
      className="-mx-3.5 py-3 overflow-x-clip overflow-y-visible cursor-grab active:cursor-grabbing touch-pan-y"
    >
      <motion.div
        ref={trackRef}
        drag="x"
        style={{ x }}
        dragConstraints={{ left: -maxDrag, right: 0 }}
        dragElastic={0.28}
        dragMomentum={true}
        dragTransition={{
          bounceStiffness: 320,
          bounceDamping: 26,
          power: 0.24,
          timeConstant: 190
        }}
        onDragStart={() => {
          draggingRef.current = true;
        }}
        onDragEnd={() => {
          onManualSwipe?.();
          window.setTimeout(() => {
            draggingRef.current = false;
          }, 80);
        }}
        className="flex items-stretch gap-2.5 w-max pl-[26px] pr-6 select-none"
      >
        {items.map((item: any, idx: number) => (
          <button
            key={item.id || idx}
            type="button"
            onClick={() => {
              if (draggingRef.current) return;
              onItemClick(item.id || `${blockId}-${idx}`, item.title, item.url);
            }}
            className="w-[152px] sm:w-[162px] shrink-0 rounded-[12px] overflow-hidden flex flex-col text-left transition-transform duration-150 active:scale-[0.98] select-none"
            style={{
              backgroundColor: cardBg,
              color: blockText,
              border: `1px solid ${borderColor}`,
              boxShadow: isLightTheme
                ? '0 8px 20px rgba(15, 36, 71, 0.08)'
                : '0 10px 24px rgba(0, 0, 0, 0.36)'
            }}
          >
            {/* Foto ampla ocupando todo o topo do card + selo recortado no canto inferior direito */}
            <div className="relative h-[132px] w-full overflow-hidden">
              {(() => {
                const media = resolveItemMedia(item);
                return media.src ? (
                  <LinkHubMedia
                    src={media.src}
                    poster={media.poster}
                    isVideo={media.isVideo}
                    active={true}
                    alt={item.title || ''}
                    loading="lazy"
                    draggable={false}
                    style={buildFramedImageStyle(item)}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider opacity-45"
                    style={{ backgroundColor: surfaceAlt, color: mutedColor }}
                  >
                    Sem foto
                  </div>
                );
              })()}

              {/* Selo esculpido com curva no canto inferior direito */}
              {item.badgeValue && (
                <div
                  className="absolute bottom-0 right-0 pl-2.5 pr-2.5 py-1 rounded-tl-[14px] flex items-center gap-1.5 shadow-sm"
                  style={{
                    backgroundColor: isLightTheme ? '#0F172A' : '#0B0908',
                    color: '#FFFFFF'
                  }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: blockAccent }}
                  />
                  <span className="text-[11.5px] font-extrabold tracking-tight tabular-data leading-none">
                    {item.badgeValue}
                  </span>
                </div>
              )}
            </div>

            {/* Título da oferta + prova social discreta */}
            <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
              <div
                className="text-[12.5px] font-bold leading-snug line-clamp-2"
                style={cardTitleFont ? { fontFamily: cardTitleFont } : undefined}
              >
                {item.title}
              </div>
              {item.footerText && (
                <div
                  className="text-[10.5px] font-medium truncate"
                  style={{ color: mutedColor }}
                >
                  {item.footerText}
                </div>
              )}
            </div>
          </button>
        ))}
      </motion.div>
    </div>
  );
};

/**
 * Carrossel 3D em Profundidade (Deck em Loop Infinito) — exibe sempre no máximo 3 cards
 * (anterior à esquerda, ativo no centro em destaque, próximo à direita), com swipe suave
 * e timer circular minimalista no canto superior direito que avança automaticamente ao completar.
 */
const BentoDeckLoopCarousel: React.FC<{
  items: any[];
  theme: {
    surface: string;
    surfaceAlt: string;
    border: string;
    text: string;
    muted: string;
    accent: string;
    accentFg: string;
  };
  cardTitleFont?: string;
  buttonLabelFont?: string;
  autoPlayMs?: number;
  onItemClick: (item: any) => void;
  onManualSwipe?: () => void;
}> = ({ items, theme, cardTitleFont, buttonLabelFont, autoPlayMs = 4800, onItemClick, onManualSwipe }) => {
  const count = items.length;
  const [activeIdx, setActiveIdx] = useState(0);
  const pausedRef = useRef(false);
  const draggingRef = useRef(false);
  const elapsedRef = useRef(0);
  const ringRef = useRef<SVGCircleElement | null>(null);

  const ringRadius = 14.5;
  const ringCircumference = 2 * Math.PI * ringRadius;

  useEffect(() => {
    if (activeIdx >= count && count > 0) setActiveIdx(0);
  }, [count, activeIdx]);

  // Timer circular contínuo a 60fps sem re-renders React (mutando apenas o strokeDashoffset do SVG)
  useEffect(() => {
    if (count <= 1) return;
    elapsedRef.current = 0;
    if (ringRef.current) {
      ringRef.current.style.strokeDashoffset = String(ringCircumference);
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      if (!pausedRef.current) {
        elapsedRef.current += dt;
        const progress = Math.min(1, elapsedRef.current / autoPlayMs);
        if (ringRef.current) {
          ringRef.current.style.strokeDashoffset = String(ringCircumference * (1 - progress));
        }
        if (elapsedRef.current >= autoPlayMs) {
          elapsedRef.current = 0;
          setActiveIdx((prev) => (prev + 1) % count);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeIdx, count, autoPlayMs, ringCircumference]);

  if (count === 0) return null;

  const prevIdx = (activeIdx - 1 + count) % count;
  const nextIdx = (activeIdx + 1) % count;

  function goNext(manual = false) {
    if (manual) onManualSwipe?.();
    setActiveIdx((prev) => (prev + 1) % count);
  }

  function goPrev(manual = false) {
    if (manual) onManualSwipe?.();
    setActiveIdx((prev) => (prev - 1 + count) % count);
  }

  return (
    <div className="relative z-0 isolate space-y-1.5" data-testid="linkhub-bento-deck">
      <div className="px-3.5">
        <div
          className="relative w-full h-[386px] -my-3 py-4 flex items-center justify-center overflow-visible touch-pan-y select-none"
          onMouseEnter={() => {
            pausedRef.current = true;
          }}
          onMouseLeave={() => {
            pausedRef.current = false;
          }}
        >
        {items.map((item: any, idx: number) => {
          const slot: 'center' | 'prev' | 'next' | 'hidden' =
            idx === activeIdx
              ? 'center'
              : count >= 2 && idx === nextIdx
              ? 'next'
              : count >= 3 && idx === prevIdx
              ? 'prev'
              : 'hidden';

          const isCenter = slot === 'center';
          const isSide = slot === 'prev' || slot === 'next';

          // Matemática exata de alinhamento (w=80%, scale=0.86 -> x=±19.5% encosta em 0% e 100% da grade px-3.5)
          const animateState =
            slot === 'center'
              ? { x: '0%', scale: 1, opacity: 1, filter: 'brightness(1)' }
              : slot === 'prev'
              ? { x: '-19.5%', scale: 0.86, opacity: 0.96, filter: 'brightness(0.76)' }
              : slot === 'next'
              ? { x: '19.5%', scale: 0.86, opacity: 0.96, filter: 'brightness(0.76)' }
              : { x: '0%', scale: 0.74, opacity: 0, filter: 'brightness(0.6)' };

          return (
            <motion.div
              key={item.id || idx}
              initial={false}
              animate={animateState}
              transition={{
                type: 'spring',
                stiffness: 250,
                damping: 27,
                mass: 0.92
              }}
              drag={isCenter && count > 1 ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.22}
              onDragStart={() => {
                draggingRef.current = true;
                pausedRef.current = true;
              }}
              onDragEnd={(_, info) => {
                pausedRef.current = false;
                if (info.offset.x < -42 || info.velocity.x < -280) {
                  goNext(true);
                } else if (info.offset.x > 42 || info.velocity.x > 280) {
                  goPrev(true);
                }
                window.setTimeout(() => {
                  draggingRef.current = false;
                }, 90);
              }}
              onClick={() => {
                if (slot === 'prev') {
                  goPrev(true);
                } else if (slot === 'next') {
                  goNext(true);
                }
              }}
              style={{
                zIndex: isCenter ? 30 : isSide ? 20 : 10,
                pointerEvents: slot === 'hidden' ? 'none' : 'auto'
              }}
              data-deck-slot={slot}
              className={`absolute w-[80%] h-[346px] rounded-[26px] overflow-hidden shadow-[0_14px_28px_rgba(8,18,38,0.22)] ${
                isCenter ? 'cursor-grab active:cursor-grabbing' : isSide ? 'cursor-pointer' : ''
              }`}
            >
              {(() => {
                const media = resolveItemMedia(item);
                return media.src ? (
                  <LinkHubMedia
                    src={media.src}
                    poster={media.poster}
                    isVideo={media.isVideo}
                    active={isCenter}
                    alt={item.title}
                    draggable={false}
                    style={buildFramedImageStyle(item)}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div
                    className="absolute inset-0 flex items-center justify-center text-xs font-semibold uppercase tracking-wider text-white/40"
                    style={{ backgroundColor: '#18181B' }}
                  >
                    Sem foto
                  </div>
                );
              })()}

              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(8, 18, 38, 0.16) 0%, rgba(8, 18, 38, 0.06) 40%, rgba(8, 18, 38, 0.88) 100%)'
                }}
              />

              {/* Topo: selo discreto à esquerda + timer circular minimalista à direita */}
              <div className="relative z-10 px-4 pt-4 flex items-center justify-between gap-2">
                {item.badge ? (
                  <span className="px-2.5 py-1 rounded-full bg-black/32 backdrop-blur-md border border-white/20 text-[10px] font-semibold tracking-wide text-white">
                    {item.badge}
                  </span>
                ) : (
                  <span />
                )}

                {isCenter && count > 1 && (
                  <div
                    aria-label="Tempo restante para o próximo card"
                    data-testid="linkhub-deck-timer"
                    className="w-9 h-9 rounded-full bg-black/28 backdrop-blur-md flex items-center justify-center shrink-0"
                  >
                    <svg viewBox="0 0 36 36" className="w-8 h-8 -rotate-90" aria-hidden="true">
                      <circle
                        cx="18"
                        cy="18"
                        r={ringRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.22)"
                        strokeWidth="1.9"
                      />
                      <circle
                        ref={ringRef}
                        cx="18"
                        cy="18"
                        r={ringRadius}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringCircumference}
                      />
                    </svg>
                  </div>
                )}
              </div>

              {/* Base: título editorial + botão pill translúcido com seta circular branca */}
              <div className="absolute inset-x-0 bottom-0 z-10 p-4 space-y-3">
                <div className="space-y-0.5 text-left">
                  {item.subtitle && (
                    <div className="text-[11.5px] font-medium text-white/80 truncate">
                      {item.subtitle}
                    </div>
                  )}
                  <div
                    className="text-[21px] font-bold text-white leading-[1.15] tracking-tight drop-shadow-sm"
                    style={cardTitleFont ? { fontFamily: cardTitleFont } : undefined}
                  >
                    {item.title}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (draggingRef.current || !isCenter) return;
                    onItemClick(item);
                  }}
                  className="w-full h-[46px] rounded-full bg-white/16 hover:bg-white/24 backdrop-blur-md border border-white/22 pl-5 pr-1.5 flex items-center justify-between gap-2 text-white transition-transform active:scale-[0.98]"
                >
                  <span className="w-7 shrink-0" aria-hidden="true" />
                  <span
                    className="text-[12.5px] font-semibold tracking-wide truncate"
                    style={buttonLabelFont ? { fontFamily: buttonLabelFont } : undefined}
                  >
                    {item.ctaLabel || 'Saiba mais'}
                  </span>
                  <span className="w-9 h-9 rounded-full bg-white text-[#0F2447] flex items-center justify-center shadow-sm shrink-0">
                    <ChevronRight className="w-4 h-4" />
                  </span>
                </button>
              </div>
            </motion.div>
          );
        })}
        </div>
      </div>

      {/* Indicadores discretos de progresso do loop */}
      {count > 1 && (
        <div className="px-4 flex items-center justify-center gap-1.5">
          {items.map((it: any, idx: number) => (
            <button
              key={it.id || idx}
              type="button"
              onClick={() => setActiveIdx(idx)}
              aria-label={`Ver item ${idx + 1}`}
              className="h-1.5 rounded-full transition-all duration-300"
              style={{
                width: idx === activeIdx ? '20px' : '6px',
                backgroundColor: idx === activeIdx ? theme.accent : theme.border
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Banner de Contagem Regressiva de Campanha (ex: Black Friday Preto & Amarelo)
 * com cronômetro real em tempo real (Dias, Horas, Min, Seg) e ação "Ativar lembrete".
 */
function resolveCountdownTargetMs(block: any): number {
  const explicitMs = block?.targetDate ? Date.parse(String(block.targetDate)) : NaN;
  if (Number.isFinite(explicitMs) && explicitMs > Date.now() + 60_000) {
    return explicitMs;
  }
  const offsetSec = Number(block?.fallbackOffsetSeconds) > 0 ? Number(block.fallbackOffsetSeconds) : 457191;
  const storageKey = `nx_linkhub_cd_target_${String(block?.id || 'default')}`;
  try {
    const saved = Number(localStorage.getItem(storageKey));
    if (Number.isFinite(saved) && saved > Date.now() + 60_000) {
      return saved;
    }
    const next = Date.now() + offsetSec * 1000;
    localStorage.setItem(storageKey, String(next));
    return next;
  } catch {
    return Date.now() + offsetSec * 1000;
  }
}

function splitRemainingTime(remainingMs: number) {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return {
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0')
  };
}

/**
 * Placa mecânica individual Split-Flap (1 dígito) com vinco central, pinos laterais e flip suave ao trocar.
 */
const SplitFlapDigitTile: React.FC<{
  digit: string;
  fontFamily: string;
  accentDigit?: boolean;
  darkSurface?: boolean;
}> = ({ digit, fontFamily, accentDigit = false, darkSurface = false }) => (
  <div
    className="relative flex-1 min-w-0 h-[52px] rounded-[6px] overflow-hidden select-none"
    style={{
      background: darkSurface
        ? 'linear-gradient(180deg, #2B2B31 0%, #1C1C21 49%, #0E0E11 50%, #17171B 100%)'
        : 'linear-gradient(180deg, #27272B 0%, #17171A 49%, #09090B 50%, #161619 100%)',
      border: accentDigit
        ? '1px solid rgba(250, 204, 21, 0.36)'
        : darkSurface
        ? '1px solid rgba(255, 255, 255, 0.11)'
        : '1px solid rgba(255, 255, 255, 0.06)',
      boxShadow: darkSurface
        ? '0 5px 12px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
        : '0 4px 10px rgba(0, 0, 0, 0.26)'
    }}
  >
    {/* Brilho sutil na metade superior */}
    <div
      aria-hidden="true"
      className="absolute inset-x-0 top-0 h-1/2 pointer-events-none"
      style={{
        background: 'linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.01) 100%)'
      }}
    />

    {/* Dígito condensado centralizado com micro-flip quando muda */}
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={digit}
        initial={{ rotateX: -55, opacity: 0.45, y: -2 }}
        animate={{ rotateX: 0, opacity: 1, y: 0 }}
        exit={{ rotateX: 45, opacity: 0, y: 2 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 flex items-center justify-center text-[30px] font-bold leading-none tabular-data"
        style={{
          fontFamily,
          color: accentDigit ? '#FACC15' : '#FAFAFA'
        }}
      >
        {digit}
      </motion.span>
    </AnimatePresence>

    {/* Vinco horizontal central do split-flap */}
    <div
      aria-hidden="true"
      className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-black/90 shadow-[0_1px_0_rgba(255,255,255,0.09)] pointer-events-none"
    />
    {/* Pinos metálicos laterais das dobradiças */}
    <span
      aria-hidden="true"
      className="absolute left-[1.5px] top-1/2 -translate-y-1/2 w-[3px] h-[5px] rounded-[1px] pointer-events-none"
      style={{ backgroundColor: accentDigit ? 'rgba(250, 204, 21, 0.7)' : 'rgba(161, 161, 170, 0.7)' }}
    />
    <span
      aria-hidden="true"
      className="absolute right-[1.5px] top-1/2 -translate-y-1/2 w-[3px] h-[5px] rounded-[1px] pointer-events-none"
      style={{ backgroundColor: accentDigit ? 'rgba(250, 204, 21, 0.7)' : 'rgba(161, 161, 170, 0.7)' }}
    />
  </div>
);

const CountdownBannerCard: React.FC<{
  block: any;
  isLightTheme: boolean;
  displayFont: string;
  buttonFont: string;
  brandAccent: string;
  reminded: boolean;
  onActivateReminder: (targetMs: number) => void;
}> = ({
  block,
  isLightTheme,
  displayFont,
  buttonFont,
  brandAccent,
  reminded,
  onActivateReminder
}) => {
  const variant: CountdownBannerVariant = block.variant || 'flip_clock';
  const isFlipClock = variant === 'flip_clock';
  const isBlackYellow = variant === 'black_yellow';
  const accentColor = isBlackYellow ? '#FACC15' : brandAccent;

  useEffect(() => {
    if (isFlipClock) {
      ensureLinkHubFontsLoaded({ couponDisplay: 'oswald' });
    }
  }, [isFlipClock]);

  const targetMs = useMemo(
    () => resolveCountdownTargetMs(block),
    [block?.id, block?.targetDate, block?.fallbackOffsetSeconds]
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const parts = splitRemainingTime(targetMs - nowMs);
  const flipFont = resolveLinkHubFontFamily('oswald');

  // ESTILO 1: RELÓGIO FLIP MECÂNICO SPLIT-FLAP (Preto & Amarelo Black Friday por padrão, ou studio_light)
  if (isFlipClock) {
    const isLightFlip = block.flipTone === 'studio_light';
    const flipAccent = isLightFlip ? '#DC2626' : '#FACC15';
    const groups = [
      { key: 'days', value: parts.days, label: 'DIAS', highlight: false },
      { key: 'hours', value: parts.hours, label: 'HORAS', highlight: false },
      { key: 'minutes', value: parts.minutes, label: 'MINUTOS', highlight: false },
      { key: 'seconds', value: parts.seconds, label: 'SEGUNDOS', highlight: !isLightFlip }
    ];

    return (
      <div className="px-3.5">
        <section
          data-testid="linkhub-countdown-banner"
          data-countdown-variant="flip_clock"
          className={`nx-linkhub-lit relative rounded-[20px] overflow-hidden px-4 pt-5 pb-4 ${
            isLightFlip ? 'text-[#111113]' : 'text-white'
          } ${
            isLightTheme
              ? 'shadow-[0_14px_30px_rgba(9,9,11,0.20)]'
              : 'shadow-[0_14px_32px_rgba(0,0,0,0.42)]'
          }`}
          style={
            (isLightFlip
              ? {
                  background:
                    'radial-gradient(circle at 50% 35%, #FCFBFA 0%, #F1EFEA 72%, #E8E5DE 100%)',
                  border: '1px solid rgba(17, 17, 19, 0.08)',
                  boxShadow:
                    'inset 0 1px 0 rgba(255,255,255,0.98), 0 12px 28px rgba(15,36,71,0.10)',
                  '--lh-accent-rgb': '220, 38, 38'
                }
              : {
                  background:
                    'linear-gradient(155deg, #09090B 0%, #131317 58%, #1C1806 100%)',
                  border: '1px solid rgba(250, 204, 21, 0.28)',
                  boxShadow:
                    'inset 0 1px 0 rgba(250, 204, 21, 0.24), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 14px 30px rgba(9, 9, 11, 0.24)',
                  '--lh-accent-rgb': '250, 204, 21'
                }) as unknown as React.CSSProperties
          }
        >
          {!isLightFlip && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none"
              style={{
                background:
                  'radial-gradient(circle at 50% 0%, rgba(250, 204, 21, 0.16) 0%, transparent 56%)'
              }}
            />
          )}

          <div className="relative z-10 space-y-3.5">
            {/* Cabeçalho editorial: BLACK FRIDAY + traço amarelo + COMEÇA EM */}
            <div className="text-center space-y-2">
              <h2
                className={`text-[28px] font-bold uppercase tracking-[0.06em] leading-none ${
                  isLightFlip ? 'text-[#141416]' : 'text-white'
                }`}
                style={{ fontFamily: flipFont }}
              >
                {block.title || 'BLACK FRIDAY'}
              </h2>
              <div
                className="w-8 h-[2.5px] rounded-full mx-auto"
                style={{ backgroundColor: flipAccent }}
              />
              <div
                className={`text-[9.5px] font-semibold uppercase tracking-[0.26em] ${
                  isLightFlip ? 'text-[#52525B]' : 'text-zinc-400'
                }`}
              >
                {block.eyebrow || 'COMEÇA EM'}
              </div>
            </div>

            {/* 8 placas mecânicas split-flap (DD : HH : MM : SS) com pontos amarelos */}
            <div
              className="flex items-start justify-between gap-1 pt-0.5"
              data-testid="linkhub-countdown-digits"
            >
              {groups.map((g, idx) => (
                <React.Fragment key={g.key}>
                  <div className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                    <div className="w-full flex items-center gap-[3px]">
                      <SplitFlapDigitTile
                        digit={g.value[0]}
                        fontFamily={flipFont}
                        accentDigit={g.highlight}
                        darkSurface={!isLightFlip}
                      />
                      <SplitFlapDigitTile
                        digit={g.value[1]}
                        fontFamily={flipFont}
                        accentDigit={g.highlight}
                        darkSurface={!isLightFlip}
                      />
                    </div>
                    <span
                      className={`text-[8px] font-semibold uppercase tracking-[0.14em] ${
                        isLightFlip ? 'text-[#71717A]' : 'text-zinc-400'
                      }`}
                    >
                      {g.label}
                    </span>
                  </div>

                  {idx < groups.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="h-[52px] px-[2px] flex flex-col items-center justify-center gap-2 shrink-0"
                    >
                      <span
                        className="w-[4.5px] h-[4.5px] rounded-full"
                        style={{ backgroundColor: flipAccent }}
                      />
                      <span
                        className="w-[4.5px] h-[4.5px] rounded-full"
                        style={{ backgroundColor: flipAccent }}
                      />
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>

            {/* Linha de oferta em amarelo Black Friday */}
            {(block.promoTag || block.subtitle) && (
              <p
                className="text-center text-[10px] font-bold uppercase tracking-[0.14em] pt-0.5"
                style={{ color: isLightFlip ? '#C82323' : '#FACC15' }}
              >
                {block.promoTag || block.subtitle}
              </p>
            )}

            {/* Botão "Ativar lembrete" em amarelo vibrante Black Friday */}
            <motion.button
              type="button"
              data-testid="linkhub-countdown-reminder-btn"
              whileTap={{ scale: 0.97 }}
              animate={reminded ? { scale: [1, 0.97, 1.02, 1] } : { scale: 1 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              onClick={() => onActivateReminder(targetMs)}
              className="w-full h-11 rounded-[11px] font-extrabold text-[12.5px] tracking-wide inline-flex items-center justify-center gap-2 transition-colors"
              style={
                reminded
                  ? isLightFlip
                    ? {
                        backgroundColor: 'rgba(220, 38, 38, 0.10)',
                        color: '#B91C1C',
                        border: '1px solid rgba(220, 38, 38, 0.30)',
                        fontFamily: buttonFont
                      }
                    : {
                        backgroundColor: 'rgba(250, 204, 21, 0.14)',
                        color: '#FDE047',
                        border: '1px solid rgba(250, 204, 21, 0.38)',
                        fontFamily: buttonFont
                      }
                  : isLightFlip
                  ? {
                      backgroundColor: '#141416',
                      color: '#FFFFFF',
                      boxShadow: '0 6px 16px rgba(17, 17, 19, 0.22)',
                      fontFamily: buttonFont
                    }
                  : {
                      backgroundColor: '#FACC15',
                      color: '#09090B',
                      boxShadow: '0 8px 20px rgba(250, 204, 21, 0.28)',
                      fontFamily: buttonFont
                    }
              }
            >
              {reminded ? (
                <>
                  <BellRing className="w-4 h-4 shrink-0" />
                  <span>{block.ctaActiveLabel || 'Lembrete ativado'}</span>
                </>
              ) : (
                <>
                  <Bell className="w-4 h-4 shrink-0" />
                  <span>{block.ctaLabel || 'Ativar lembrete'}</span>
                </>
              )}
            </motion.button>
          </div>
        </section>
      </div>
    );
  }

  const units = [
    { key: 'days', value: parts.days, label: 'Dias', highlight: false },
    { key: 'hours', value: parts.hours, label: 'Horas', highlight: false },
    { key: 'minutes', value: parts.minutes, label: 'Min', highlight: false },
    { key: 'seconds', value: parts.seconds, label: 'Seg', highlight: true }
  ];

  return (
    <div className="px-3.5">
      <section
        data-testid="linkhub-countdown-banner"
        data-countdown-variant={variant}
        className={`nx-linkhub-lit relative rounded-[20px] overflow-hidden p-4 sm:p-5 text-white ${
          isLightTheme
            ? 'shadow-[0_16px_34px_rgba(9,9,11,0.24)]'
            : 'shadow-[0_16px_36px_rgba(0,0,0,0.48)]'
        }`}
        style={
          {
            background: isBlackYellow
              ? 'linear-gradient(150deg, #070709 0%, #121216 52%, #241D04 100%)'
              : 'linear-gradient(150deg, #090D16 0%, #121A2B 100%)',
            border: isBlackYellow
              ? '1.5px solid rgba(250, 204, 21, 0.44)'
              : '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: isBlackYellow
              ? 'inset 0 1px 0 rgba(250, 204, 21, 0.42), inset 0 -1px 0 rgba(0, 0, 0, 0.45), 0 16px 34px rgba(9, 9, 11, 0.28), 0 0 28px rgba(250, 204, 21, 0.14)'
              : 'inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 14px 30px rgba(0, 0, 0, 0.36)',
            '--lh-accent-rgb': isBlackYellow ? '250, 204, 21' : '255, 255, 255'
          } as unknown as React.CSSProperties
        }
      >
        {/* Iluminação ambiente dupla em amarelo Black Friday */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: isBlackYellow
              ? 'radial-gradient(circle at 88% 0%, rgba(250, 204, 21, 0.30) 0%, transparent 52%), radial-gradient(circle at 12% 100%, rgba(250, 204, 21, 0.15) 0%, transparent 48%)'
              : 'radial-gradient(circle at 88% 0%, rgba(255, 255, 255, 0.14) 0%, transparent 56%)'
          }}
        />

        <div className="relative z-10 space-y-4">
          {/* Topo editorial de alto contraste: pílula amarela sólida + selo oferta */}
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9.5px] font-black uppercase tracking-[0.09em]"
              style={
                isBlackYellow
                  ? {
                      backgroundColor: '#FACC15',
                      color: '#09090B',
                      boxShadow: '0 4px 12px rgba(250, 204, 21, 0.30)'
                    }
                  : {
                      backgroundColor: 'rgba(255,255,255,0.12)',
                      color: '#FFFFFF'
                    }
              }
            >
              <span
                className="w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ backgroundColor: isBlackYellow ? '#09090B' : accentColor }}
              />
              {block.eyebrow || 'BLACK FRIDAY'}
            </span>

            {block.badge && (
              <span
                className="px-2.5 py-0.5 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider"
                style={{
                  backgroundColor: isBlackYellow ? 'rgba(250, 204, 21, 0.16)' : 'rgba(255,255,255,0.10)',
                  color: isBlackYellow ? '#FDE047' : '#FFFFFF',
                  border: isBlackYellow
                    ? '1px solid rgba(250, 204, 21, 0.36)'
                    : '1px solid rgba(255,255,255,0.16)'
                }}
              >
                {block.badge}
              </span>
            )}
          </div>

          {/* Título central chamativo */}
          <div className="text-center space-y-1">
            <h2
              className="text-[22px] font-black tracking-tight leading-tight text-white drop-shadow-sm"
              style={{ fontFamily: displayFont }}
            >
              {block.title || 'Começo da Black Friday'}
            </h2>
            {block.subtitle && (
              <p className="text-[12px] text-zinc-200/90 leading-snug max-w-[310px] mx-auto">
                {block.subtitle}
              </p>
            )}
          </div>

          {/* Cronômetro 4 unidades grandes em tiles esculpidos com destaque vibrante nos segundos */}
          <div className="grid grid-cols-4 gap-2" data-testid="linkhub-countdown-digits">
            {units.map((u) => (
              <div
                key={u.key}
                className="rounded-[13px] py-3 px-1 text-center"
                style={{
                  background: u.highlight
                    ? isBlackYellow
                      ? 'linear-gradient(180deg, rgba(250, 204, 21, 0.22) 0%, rgba(250, 204, 21, 0.08) 100%)'
                      : 'rgba(255, 255, 255, 0.12)'
                    : 'linear-gradient(180deg, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.03) 100%)',
                  border: u.highlight
                    ? isBlackYellow
                      ? '1px solid rgba(250, 204, 21, 0.56)'
                      : '1px solid rgba(255, 255, 255, 0.28)'
                    : '1px solid rgba(255, 255, 255, 0.12)',
                  boxShadow: u.highlight && isBlackYellow
                    ? 'inset 0 1px 0 rgba(250, 204, 21, 0.45), 0 0 18px rgba(250, 204, 21, 0.16)'
                    : 'inset 0 1px 0 rgba(255, 255, 255, 0.14)'
                }}
              >
                <div
                  className="text-[30px] font-black leading-none tracking-tight tabular-data"
                  style={{
                    fontFamily: displayFont,
                    color: u.highlight ? accentColor : '#FFFFFF',
                    textShadow:
                      u.highlight && isBlackYellow
                        ? '0 0 14px rgba(250, 204, 21, 0.45)'
                        : undefined
                  }}
                >
                  {u.value}
                </div>
                <div
                  className="text-[9.5px] font-bold uppercase tracking-[0.09em] mt-1.5"
                  style={{
                    color: u.highlight && isBlackYellow ? '#FDE047' : '#A1A1AA'
                  }}
                >
                  {u.label}
                </div>
              </div>
            ))}
          </div>

          {/* Botão principal "Ativar lembrete" em amarelo elétrico de alto impacto */}
          <motion.button
            type="button"
            data-testid="linkhub-countdown-reminder-btn"
            whileTap={{ scale: 0.96 }}
            animate={reminded ? { scale: [1, 0.96, 1.03, 1] } : { scale: 1 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
            onClick={() => onActivateReminder(targetMs)}
            className="w-full h-12 rounded-[13px] font-black text-[13px] uppercase tracking-[0.04em] inline-flex items-center justify-center gap-2 transition-colors"
            style={
              reminded
                ? {
                    background:
                      'linear-gradient(180deg, rgba(250, 204, 21, 0.22) 0%, rgba(250, 204, 21, 0.11) 100%)',
                    color: '#FDE047',
                    border: '1px solid rgba(250, 204, 21, 0.52)',
                    boxShadow:
                      'inset 0 1px 0 rgba(250, 204, 21, 0.35), 0 6px 18px rgba(250, 204, 21, 0.14)',
                    fontFamily: buttonFont
                  }
                : {
                    background: isBlackYellow
                      ? 'linear-gradient(180deg, #FDE047 0%, #FACC15 100%)'
                      : accentColor,
                    color: '#09090B',
                    boxShadow: isBlackYellow
                      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.58), 0 10px 26px rgba(250, 204, 21, 0.38)'
                      : 'inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 8px 20px rgba(0, 0, 0, 0.26)',
                    fontFamily: buttonFont
                  }
            }
          >
            {reminded ? (
              <>
                <BellRing className="w-4 h-4 shrink-0" />
                <span>{block.ctaActiveLabel || 'Lembrete ativado'}</span>
              </>
            ) : (
              <>
                <Bell className="w-4 h-4 shrink-0" />
                <span>{block.ctaLabel || 'Ativar lembrete'}</span>
              </>
            )}
          </motion.button>
        </div>
      </section>
    </div>
  );
};

/**
 * Renderizador interativo reutilizável do Agregador de Links Mobile-First.
 */
export const LinkHubCanvas: React.FC<{
  page: LinkHubPageData;
  previewMode?: boolean;
  activeBlockId?: string | null;
  onTrackEvent?: (payload: Record<string, any>) => void;
}> = ({ page, previewMode = false, activeBlockId = null, onTrackEvent }) => {
  const theme = useMemo(
    () => ({
      mode: page.theme?.mode || 'dark',
      bg: page.theme?.bg || '#0E0C0B',
      surface: page.theme?.surface || '#191513',
      surfaceAlt: page.theme?.surfaceAlt || '#241E1B',
      border: page.theme?.border || 'rgba(255, 255, 255, 0.10)',
      text: page.theme?.text || '#FAF8F5',
      muted: page.theme?.muted || '#B5ABA2',
      accent: page.theme?.accent || '#F97316',
      accentFg: page.theme?.accentFg || '#09090B',
      couponGradient:
        page.theme?.couponGradient || 'linear-gradient(135deg, #431407 0%, #C2410C 48%, #F97316 100%)',
      couponBottomGradient:
        page.theme?.couponBottomGradient ||
        'linear-gradient(180deg, rgba(12, 6, 3, 0.62) 0%, rgba(12, 6, 3, 0.34) 100%)',
      couponText: page.theme?.couponText || '#FFFFFF',
      heroOverlay:
        page.theme?.heroOverlay ||
        'linear-gradient(180deg, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.08) 38%, rgba(0,0,0,0.84) 100%)',
      navbar: page.theme?.navbar || null,
      footerStyle: (page.theme?.footerStyle || 'split_logo_terms') as FooterStyleVariant,
      typography: page.theme?.typography || {}
    }),
    [page.theme]
  );

  useEffect(() => {
    ensureLinkHubFontsLoaded(theme.typography);
  }, [theme.typography]);

  // Sincroniza a cor da barra superior/inferior do Safari iOS e Chrome Android com o fundo do LinkHub público
  useLayoutEffect(() => {
    if (previewMode) return;
    const chromeMode = theme.mode === 'light' ? 'light' : 'dark';
    applyBrowserChromeColor(theme.bg, chromeMode);
    return () => {
      const isGlobalDark = document.documentElement.classList.contains('dark');
      applyBrowserChromeColor(
        isGlobalDark ? THEME_CHROME_COLORS.dark : THEME_CHROME_COLORS.light,
        isGlobalDark ? 'dark' : 'light'
      );
    };
  }, [previewMode, theme.bg, theme.mode]);

  const fonts = useMemo(() => {
    const baseBody = resolveLinkHubFontFamily(theme.typography?.body, 'ibm_plex_sans');
    return {
      body: baseBody,
      navbarBrand: resolveLinkHubFontFamily(theme.typography?.navbarBrand, theme.typography?.body || 'ibm_plex_sans'),
      heroTitle: resolveLinkHubFontFamily(theme.typography?.heroTitle, theme.typography?.body || 'ibm_plex_sans'),
      couponDisplay: resolveLinkHubFontFamily(theme.typography?.couponDisplay, theme.typography?.heroTitle || theme.typography?.body || 'ibm_plex_sans'),
      cardTitle: resolveLinkHubFontFamily(theme.typography?.cardTitle, theme.typography?.body || 'ibm_plex_sans'),
      buttonLabel: resolveLinkHubFontFamily(theme.typography?.buttonLabel, theme.typography?.body || 'ibm_plex_sans')
    };
  }, [theme.typography]);

  const [heroIdx, setHeroIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openHoursId, setOpenHoursId] = useState<string | null>(null);
  const [mapModalTarget, setMapModalTarget] = useState<{
    blockId: string;
    label: string;
    address: string;
    fallbackUrl?: string;
  } | null>(null);
  const [addressCopied, setAddressCopied] = useState(false);
  const [remindedIds, setRemindedIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('nx_linkhub_reminded_blocks');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [reminderModal, setReminderModal] = useState<{
    blockId: string;
    title: string;
    subtitle?: string;
    targetMs: number;
    whatsappUrl?: string;
  } | null>(null);
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const containerTopRef = useRef<HTMLDivElement>(null);

  const visibleBlocks = useMemo(
    () => (page.blocks || []).filter((b) => b && !b.hidden),
    [page.blocks]
  );

  const heroBlock = useMemo(
    () => visibleBlocks.find((b) => b.type === 'hero_carousel'),
    [visibleBlocks]
  );
  const slideCount = Array.isArray(heroBlock?.slides) ? heroBlock.slides.length : 0;

  useEffect(() => {
    if (!previewMode || !activeBlockId || !containerTopRef.current) return;
    const target = containerTopRef.current.querySelector<HTMLElement>(
      `[data-block-id="${CSS.escape(activeBlockId)}"]`
    );
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [previewMode, activeBlockId]);

  useEffect(() => {
    if (slideCount <= 1) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev + 1) % slideCount);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [slideCount]);

  function handleSlideSwipe(blockId: string, blockLabel: string) {
    if (!previewMode) {
      onTrackEvent?.({
        eventType: 'SLIDE_SWIPE',
        blockId,
        blockLabel
      });
    }
  }

  function handleBlockClick(blockId: string, blockLabel: string, url?: string) {
    if (!previewMode) {
      onTrackEvent?.({
        eventType: 'CLICK',
        blockId,
        blockLabel,
        targetUrl: url || ''
      });
    }
    if (url && !previewMode) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  function handleActionItemClick(item: any) {
    if (item.actionType === 'map_picker' || (item.icon === 'map' && (item.address || item.sublabel))) {
      setAddressCopied(false);
      setMapModalTarget({
        blockId: item.id,
        label: item.label,
        address: item.address || item.sublabel || page.title,
        fallbackUrl: item.url
      });
      return;
    }
    handleBlockClick(item.id, item.label, item.url);
  }

  async function handleCopyCoupon(block: any) {
    const code = String(block.code || '').trim();
    if (code && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        // Fallback silencioso
      }
    }
    setCopiedId(block.id);
    window.setTimeout(() => setCopiedId((curr) => (curr === block.id ? null : curr)), 2200);

    if (!previewMode) {
      onTrackEvent?.({
        eventType: 'COUPON_COPY',
        blockId: block.id,
        blockLabel: `Cupom ${block.discountText || ''} (${code})`.trim(),
        targetUrl: block.ctaUrl || ''
      });
    }
  }

  const firstBlockIsFullBleedHero =
    heroBlock &&
    visibleBlocks[0]?.id === heroBlock.id &&
    ((heroBlock.layout || 'full_bleed') as HeroLayoutVariant) === 'full_bleed';

  const navbarCfg: LinkHubNavbarConfig | null =
    theme.navbar && theme.navbar.enabled ? theme.navbar : null;

  const isLightTheme = theme.mode === 'light';
  const litSurfaceClass = isLightTheme
    ? 'nx-linkhub-lit nx-linkhub-lit--light'
    : 'nx-linkhub-lit nx-linkhub-lit--dark';
  const accentRgb = useMemo(() => hexToRgbTriplet(theme.accent), [theme.accent]);

  const neoLandingUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/?landing=1';
    const host = window.location.hostname.toLowerCase();
    const isInternalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === 'useneo.tech' ||
      host === 'www.useneo.tech' ||
      host.endsWith('.useneo.tech') ||
      host === 'neoxy.ai' ||
      host === 'www.neoxy.ai' ||
      host.endsWith('.neoxy.ai') ||
      host.endsWith('.vercel.app') ||
      host.endsWith('.railway.app') ||
      host.endsWith('.onrender.com');
    return isInternalHost ? '/?landing=1' : 'https://useneo.tech/?landing=1';
  }, []);

  return (
    <div
      ref={containerTopRef}
      className="relative w-full min-h-full overflow-x-clip select-none"
      style={
        {
          backgroundColor: theme.bg,
          color: theme.text,
          fontFamily: fonts.body,
          '--lh-accent-rgb': accentRgb
        } as React.CSSProperties
      }
      data-testid="linkhub-canvas"
    >
      <div
        className={`relative w-full ${
          previewMode ? 'max-w-none' : 'max-w-none sm:max-w-[460px] sm:mx-auto'
        } pb-[max(2rem,env(safe-area-inset-bottom))] ${
          firstBlockIsFullBleedHero ? 'pt-0' : 'pt-3.5'
        }`}
      >
        {/* NAVBAR FLUTUANTE COM FUNDO BORRADO (OPCIONAL) */}
        {navbarCfg && (
          <header
            data-testid="linkhub-glass-navbar"
            className={`sticky top-[max(0.75rem,env(safe-area-inset-top))] z-40 px-3 ${firstBlockIsFullBleedHero ? '-mb-[46px]' : 'mb-3'}`}
          >
            <div
              className={`h-[46px] rounded-full ${
                page.avatarUrl ? 'pl-2' : 'pl-4'
              } pr-1.5 backdrop-blur-xl border border-white/25 shadow-[0_8px_28px_rgba(0,0,0,0.22)] flex items-center justify-between gap-2`}
              style={{
                backgroundColor:
                  navbarCfg.glassBg ||
                  (isLightTheme ? 'rgba(15, 36, 71, 0.76)' : 'rgba(255, 255, 255, 0.18)')
              }}
            >
              <button
                type="button"
                onClick={() => {
                  containerTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="flex items-center gap-2 font-extrabold tracking-[0.06em] text-[12px] uppercase text-white drop-shadow-sm truncate text-left min-w-0"
                style={{ fontFamily: fonts.navbarBrand }}
              >
                {page.avatarUrl && (
                  <img
                    src={page.avatarUrl}
                    alt={page.title}
                    className="w-7 h-7 rounded-full object-cover ring-1 ring-white/25 shrink-0"
                  />
                )}
                <span className="truncate">{navbarCfg.brandLabel || page.logoText || page.title}</span>
              </button>

              {navbarCfg.ctaLabel && (
                <button
                  type="button"
                  onClick={() =>
                    handleBlockClick(
                      'navbar-cta',
                      `Navbar · ${navbarCfg.ctaLabel}`,
                      navbarCfg.ctaUrl
                    )
                  }
                  className="h-[34px] px-3.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 shadow-sm transition-transform active:scale-95 shrink-0 hover:opacity-95"
                  style={{
                    backgroundColor: navbarCfg.ctaBg || '#0A0A0B',
                    color: navbarCfg.ctaFg || '#FFFFFF',
                    fontFamily: fonts.buttonLabel
                  }}
                >
                  <span>{navbarCfg.ctaLabel}</span>
                  <ChevronRight className="w-3.5 h-3.5 opacity-85" />
                </button>
              )}
            </div>
          </header>
        )}

        <div className="space-y-3.5">
          {visibleBlocks.map((block, blockIndex) => {
            const ov = block.styleOverride || {};
            const isFocusedBlock = previewMode && Boolean(activeBlockId && activeBlockId === block.id);
            const focusRingClass = isFocusedBlock
              ? 'ring-2 ring-[#D4FF00] ring-offset-2 ring-offset-transparent rounded-[22px] transition-shadow'
              : '';
            const blockSurface = ov.bgColor || theme.surface;
            const blockAccent = ov.accentColor || theme.accent;
            const blockText = ov.textColor || theme.text;

            // 1. HERO STORY CARROSSEL (full_bleed OU inset_card preservado)
            if (
              block.type === 'hero_carousel' &&
              Array.isArray(block.slides) &&
              block.slides.length > 0
            ) {
              const safeIdx = heroIdx % block.slides.length;
              const activeSlide = block.slides[safeIdx];
              const layout: HeroLayoutVariant = block.layout || 'full_bleed';
              const isFullBleed = layout === 'full_bleed';
              const showStatusBadge = Boolean(block.showStatusBadge && block.statusBadge);

              // Variante minimalista: somente a logo centralizada no topo + um texto simples abaixo
              if (layout === 'minimal_logo') {
                const slide0 = block.slides[0] || {};
                const media0 = resolveItemMedia(slide0);
                const tagline = slide0.headline || page.subtitle || '';
                return (
                  <section
                    key={block.id}
                    data-block-id={block.id}
                    data-testid="linkhub-hero-minimal-logo"
                    data-hero-layout="minimal_logo"
                    className={`px-4 pt-5 pb-2 flex flex-col items-center text-center ${focusRingClass}`}
                  >
                    {media0.src && (
                      <div
                        className="relative w-full max-w-[300px] h-[156px] flex items-center justify-center overflow-hidden"
                        style={{
                          WebkitMaskImage:
                            'radial-gradient(ellipse 84% 80% at 50% 50%, #000 58%, transparent 100%)',
                          maskImage:
                            'radial-gradient(ellipse 84% 80% at 50% 50%, #000 58%, transparent 100%)'
                        }}
                      >
                        <LinkHubMedia
                          src={media0.src}
                          poster={media0.poster}
                          isVideo={media0.isVideo}
                          active={true}
                          alt={page.title}
                          style={buildFramedImageStyle(slide0)}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    {tagline && (
                      <p
                        className="mt-1 text-[13.5px] font-medium leading-snug max-w-[300px]"
                        style={{ color: theme.muted, fontFamily: fonts.body }}
                      >
                        {tagline}
                      </p>
                    )}
                  </section>
                );
              }

              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  data-testid="linkhub-hero-carousel"
                  data-hero-layout={layout}
                  className={`${isFullBleed ? 'w-full' : 'px-3.5'} ${focusRingClass}`}
                >
                  <div
                    className={`relative w-full overflow-hidden shadow-lg ${
                      isFullBleed
                        ? 'h-[350px] rounded-t-none rounded-b-[26px]'
                        : 'h-[310px] rounded-[26px]'
                    }`}
                    style={{
                      border: isFullBleed ? 'none' : `1px solid ${theme.border}`,
                      borderBottom: isFullBleed ? `1px solid ${theme.border}` : undefined,
                      backgroundColor: blockSurface
                    }}
                    onTouchStart={(e) => {
                      touchStartXRef.current = e.touches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartXRef.current === null) return;
                      const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartXRef.current;
                      touchStartXRef.current = null;
                      if (Math.abs(delta) > 36) {
                        handleSlideSwipe(block.id, 'Hero Carrossel');
                        setHeroIdx((prev) =>
                          delta < 0
                            ? (prev + 1) % block.slides.length
                            : (prev - 1 + block.slides.length) % block.slides.length
                        );
                      }
                    }}
                  >
                    {block.slides.map((slide: any, idx: number) => {
                      const media = resolveItemMedia(slide);
                      const isSlideActive = idx === safeIdx;
                      return media.src ? (
                        slide.imageFit === 'contain' ? (
                          <div
                            key={slide.id || idx}
                            className={`absolute inset-0 flex items-center justify-center px-6 pt-12 pb-24 transition-opacity duration-500 ${
                              isSlideActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                            }`}
                            style={{ backgroundColor: '#0B0B0D' }}
                          >
                            <LinkHubMedia
                              src={media.src}
                              poster={media.poster}
                              isVideo={media.isVideo}
                              active={isSlideActive}
                              alt={slide.pillLabel || page.title}
                              className="max-w-full max-h-full object-contain drop-shadow-[0_12px_32px_rgba(220,38,38,0.28)]"
                            />
                          </div>
                        ) : (
                          <LinkHubMedia
                            key={slide.id || idx}
                            src={media.src}
                            poster={media.poster}
                            isVideo={media.isVideo}
                            active={isSlideActive}
                            alt={slide.pillLabel || page.title}
                            style={buildFramedImageStyle(slide)}
                            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                              isSlideActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                            }`}
                          />
                        )
                      ) : (
                        <div
                          key={slide.id || idx}
                          className={`absolute inset-0 transition-opacity duration-500 ${
                            isSlideActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                          }`}
                          style={{ background: theme.couponGradient }}
                        />
                      );
                    })}

                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: theme.heroOverlay
                      }}
                    />

                    {!navbarCfg && (
                      <div className="relative z-10 px-4 pt-4 flex items-center justify-between gap-2">
                        <div className="font-bold tracking-[0.05em] text-[11.5px] uppercase text-white drop-shadow-sm truncate">
                          {block.logoText || page.logoText || page.title}
                        </div>
                        {showStatusBadge && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-[10px] font-semibold text-white shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            {block.statusBadge}
                          </span>
                        )}
                      </div>
                    )}

                    {block.slides.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            handleSlideSwipe(block.id, 'Hero Carrossel');
                            setHeroIdx(
                              (prev) => (prev - 1 + block.slides.length) % block.slides.length
                            );
                          }}
                          aria-label="Slide anterior"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/30 hover:bg-black/55 backdrop-blur-sm text-white flex items-center justify-center transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleSlideSwipe(block.id, 'Hero Carrossel');
                            setHeroIdx((prev) => (prev + 1) % block.slides.length);
                          }}
                          aria-label="Próximo slide"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/30 hover:bg-black/55 backdrop-blur-sm text-white flex items-center justify-center transition-colors"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <div className="absolute inset-x-0 bottom-0 z-10 px-4 pb-4 space-y-3">
                      <div className="text-center space-y-2.5">
                        <h1
                          className="text-[24px] font-bold tracking-tight leading-[1.15] text-white drop-shadow-sm"
                          style={{ fontFamily: fonts.heroTitle }}
                        >
                          {activeSlide.headline}
                        </h1>
                        {(activeSlide.pillLabel || activeSlide.pillPrefix) && (
                          <button
                            type="button"
                            onClick={() =>
                              handleBlockClick(
                                activeSlide.id || block.id,
                                `Hero · ${activeSlide.pillLabel}`,
                                activeSlide.ctaUrl
                              )
                            }
                            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/16 hover:bg-white/24 backdrop-blur-md border border-white/20 text-white text-[11px] font-semibold transition-all active:scale-95"
                          >
                            {activeSlide.pillPrefix && (
                              <span className="opacity-70 text-[10px] tracking-wider uppercase">
                                {activeSlide.pillPrefix}
                              </span>
                            )}
                            <span>{activeSlide.pillLabel}</span>
                            <span className="w-4 h-4 rounded-full bg-white text-black flex items-center justify-center">
                              <ChevronRight className="w-3 h-3" />
                            </span>
                          </button>
                        )}
                      </div>

                      {block.slides.length > 1 && (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          {block.slides.map((s: any, idx: number) => (
                            <button
                              key={s.id || idx}
                              type="button"
                              onClick={() => setHeroIdx(idx)}
                              aria-label={`Ir para slide ${idx + 1}`}
                              className="flex-1 h-[3px] rounded-full overflow-hidden bg-white/30"
                            >
                              <span
                                className="block h-full rounded-full transition-all duration-300"
                                style={{
                                  width: idx === safeIdx ? '100%' : '0%',
                                  backgroundColor: '#FFFFFF'
                                }}
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            // 2. TICKET DE CUPOM (sem caixa extra ao copiar — apenas micro-animação elegante no botão!)
            if (block.type === 'coupon_ticket') {
              const isCopied = copiedId === block.id;
              const variant: CouponTicketVariant = block.variant || 'ticket_split';
              const discountParts = formatDiscountParts(block.discountText || '');
              const effectiveCouponGradient = ov.gradient || ov.bgColor || theme.couponGradient;
              const effectiveCouponText = ov.textColor || theme.couponText;

              if (variant === 'ticket_compact') {
                const compactMask =
                  'radial-gradient(circle 9px at 0 58%, transparent 8.8px, #000 9.3px), radial-gradient(circle 9px at 100% 58%, transparent 8.8px, #000 9.3px)';
                return (
                  <div key={block.id} data-block-id={block.id} className={`px-3.5 ${focusRingClass}`}>
                    <section
                      data-testid="linkhub-coupon-ticket"
                      className="relative"
                      style={{
                        filter: isLightTheme
                          ? 'drop-shadow(0 8px 18px rgba(15, 36, 71, 0.14))'
                          : 'drop-shadow(0 10px 22px rgba(0, 0, 0, 0.30))'
                      }}
                    >
                      <div
                        className="rounded-[20px] overflow-hidden"
                        style={{
                          background: effectiveCouponGradient,
                          color: effectiveCouponText,
                          WebkitMaskImage: compactMask,
                          maskImage: compactMask,
                          WebkitMaskComposite: 'source-in',
                          maskComposite: 'intersect'
                        }}
                      >
                        <div className="px-4 py-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider opacity-85">
                            <span>{block.eyebrow || 'OFERTA EXCLUSIVA'}</span>
                            <span>{block.brandTag || page.logoText}</span>
                          </div>
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div
                                className="text-[28px] font-extrabold leading-none tracking-tight tabular-data"
                                style={{ fontFamily: fonts.couponDisplay }}
                              >
                                {block.discountText}
                              </div>
                              {block.subtitle && (
                                <p className="text-[11px] opacity-85 mt-1 leading-snug">{block.subtitle}</p>
                              )}
                            </div>
                            <motion.button
                              type="button"
                              onClick={() => handleCopyCoupon(block)}
                              data-testid="linkhub-coupon-copy-btn"
                              animate={isCopied ? { scale: [1, 0.92, 1.06, 1] } : { scale: 1 }}
                              transition={{ duration: 0.36, ease: 'easeOut' }}
                              className={`h-10 px-3.5 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 shadow-sm shrink-0 transition-colors ${
                                isCopied
                                  ? 'bg-emerald-500 text-white ring-4 ring-emerald-400/35'
                                  : 'bg-white text-black'
                              }`}
                            >
                              {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              <span>{isCopied ? 'COPIADO!' : block.code || 'COPIAR'}</span>
                            </motion.button>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                );
              }

              const hasPerks = Array.isArray(block.perks) && block.perks.length > 0;
              const topCutoutMask =
                'radial-gradient(circle 10px at 0 100%, transparent 9.7px, #000 10.3px), radial-gradient(circle 10px at 100% 100%, transparent 9.7px, #000 10.3px)';
              const bottomCutoutMask =
                'radial-gradient(circle 10px at 0 0, transparent 9.7px, #000 10.3px), radial-gradient(circle 10px at 100% 0, transparent 9.7px, #000 10.3px)';

              return (
                <div key={block.id} data-block-id={block.id} className={`px-3.5 ${focusRingClass}`}>
                  <section
                    data-testid="linkhub-coupon-ticket"
                    data-coupon-variant="ticket_split"
                    className="relative"
                    style={{
                      color: effectiveCouponText,
                      filter: isLightTheme
                        ? 'drop-shadow(0 12px 24px rgba(15, 36, 71, 0.16))'
                        : 'drop-shadow(0 12px 26px rgba(0, 0, 0, 0.34))'
                    }}
                  >
                    {/* Metade superior do ticket com recorte transparente real nos cantos inferiores */}
                    <div
                      className={`relative overflow-hidden ${hasPerks ? 'rounded-t-[14px]' : 'rounded-[14px]'}`}
                      style={{
                        background: effectiveCouponGradient,
                        ...(hasPerks
                          ? {
                              WebkitMaskImage: topCutoutMask,
                              maskImage: topCutoutMask,
                              WebkitMaskComposite: 'source-in',
                              maskComposite: 'intersect'
                            }
                          : {})
                      }}
                    >
                      <div className="px-4 pt-4 pb-5 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.08em] opacity-85">
                          <span>{block.eyebrow || 'OFERTA EXCLUSIVA'}</span>
                          <span>{block.brandTag || page.logoText}</span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div
                              className="flex items-baseline gap-1.5 leading-none tracking-tight tabular-data"
                              style={{ fontFamily: fonts.couponDisplay }}
                            >
                              <span
                                className={
                                  discountParts.suffix
                                    ? 'text-[36px] font-black'
                                    : 'text-[27px] font-black'
                                }
                              >
                                {discountParts.main}
                              </span>
                              {discountParts.suffix && (
                                <span className="text-[15px] font-extrabold tracking-wide opacity-95">
                                  {discountParts.suffix}
                                </span>
                              )}
                            </div>
                            {block.subtitle && (
                              <p className="text-[11.5px] opacity-85 mt-1.5 leading-snug">
                                {block.subtitle}
                              </p>
                            )}
                          </div>

                          <motion.button
                            type="button"
                            onClick={() => handleCopyCoupon(block)}
                            data-testid="linkhub-coupon-copy-btn"
                            whileTap={{ scale: 0.93 }}
                            animate={
                              isCopied
                                ? { scale: [1, 0.93, 1.07, 1] }
                                : { scale: 1 }
                            }
                            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
                            className={`h-11 min-w-[114px] px-4 rounded-[10px] font-extrabold text-[11.5px] tracking-wide inline-flex items-center justify-center gap-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.22)] transition-colors duration-200 shrink-0 overflow-hidden ${
                              isCopied
                                ? 'bg-emerald-500 text-white ring-4 ring-emerald-300/35'
                                : 'bg-white text-[#0A0A0B] hover:opacity-95'
                            }`}
                          >
                            <AnimatePresence mode="wait" initial={false}>
                              {isCopied ? (
                                <motion.span
                                  key="copied"
                                  initial={{ opacity: 0, y: 8, scale: 0.85 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  exit={{ opacity: 0, y: -8, scale: 0.85 }}
                                  transition={{ duration: 0.18 }}
                                  className="inline-flex items-center gap-1.5"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>COPIADO!</span>
                                </motion.span>
                              ) : (
                                <motion.span
                                  key="idle"
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -8 }}
                                  transition={{ duration: 0.18 }}
                                  className="inline-flex items-center gap-1.5"
                                >
                                  <span>{block.code || block.ctaLabel || 'ATIVAR'}</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </motion.span>
                              )}
                            </AnimatePresence>
                          </motion.button>
                        </div>
                      </div>

                      {hasPerks && (
                        <div className="mx-3.5 border-b-2 border-dashed border-white/30" />
                      )}
                    </div>

                    {/* Metade inferior do ticket com recorte transparente real nos cantos superiores */}
                    {hasPerks && (
                      <div
                        className="relative -mt-[0.5px] rounded-b-[14px] overflow-hidden px-2 py-4 grid grid-cols-3 divide-x divide-white/15 shadow-[inset_0_8px_16px_rgba(0,0,0,0.22)]"
                        style={{
                          background: `${theme.couponBottomGradient}, ${effectiveCouponGradient}`,
                          WebkitMaskImage: bottomCutoutMask,
                          maskImage: bottomCutoutMask,
                          WebkitMaskComposite: 'source-in',
                          maskComposite: 'intersect'
                        }}
                      >
                        {block.perks.slice(0, 3).map((perk: any, i: number) => (
                          <div
                            key={i}
                            className="px-2 flex flex-col items-start justify-center gap-1.5 text-left"
                          >
                            <span className="opacity-90">{renderPerkIcon(perk.icon)}</span>
                            <span className="text-[9.5px] font-bold uppercase tracking-[0.04em] leading-tight text-white/95">
                              {perk.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              );
            }

            // 2B. BANNER DE CONTAGEM REGRESSIVA (EX: BLACK FRIDAY PRETO & AMARELO + ATIVAR LEMBRETE)
            if (block.type === 'countdown_banner') {
              return (
                <div key={block.id} data-block-id={block.id} className={focusRingClass}>
                  <CountdownBannerCard
                    block={block}
                    isLightTheme={isLightTheme}
                    displayFont={fonts.couponDisplay}
                    buttonFont={fonts.buttonLabel}
                    brandAccent={blockAccent}
                    reminded={Boolean(remindedIds[block.id])}
                    onActivateReminder={(targetMs) => {
                      const nextMap = { ...remindedIds, [block.id]: true };
                      setRemindedIds(nextMap);
                      try {
                        localStorage.setItem('nx_linkhub_reminded_blocks', JSON.stringify(nextMap));
                      } catch {
                        // noop
                      }
                      if (!previewMode) {
                        onTrackEvent?.({
                          eventType: 'REMINDER_CLICK',
                          blockId: block.id,
                          blockLabel: `Lembrete · ${block.title || 'Campanha'}`
                        });
                      }
                      setReminderModal({
                        blockId: block.id,
                        title: block.title || 'Começo da Black Friday',
                        subtitle: block.subtitle,
                        targetMs,
                        whatsappUrl: block.reminderWhatsappUrl || ''
                      });
                    }}
                  />
                </div>
              );
            }

            // 3. CARD DESTAQUE HORIZONTAL
            if (block.type === 'featured_card') {
              return (
                <div key={block.id} className="px-3.5">
                  <button
                    type="button"
                    onClick={() => handleBlockClick(block.id, block.title, block.url)}
                    className={`${litSurfaceClass} w-full text-left rounded-[20px] overflow-hidden grid grid-cols-12 items-stretch transition-transform active:scale-[0.99]`}
                    style={{
                      backgroundColor: theme.surface,
                      border: `1px solid ${theme.border}`
                    }}
                  >
                    <div className="col-span-5 relative min-h-[124px]">
                      {(() => {
                        const media = resolveItemMedia(block);
                        return (
                          <LinkHubMedia
                            src={media.src}
                            poster={media.poster}
                            isVideo={media.isVideo}
                            active={true}
                            alt={block.title}
                            className="w-full h-full object-cover"
                          />
                        );
                      })()}
                    </div>
                    <div className="col-span-7 p-3.5 flex flex-col justify-between gap-2">
                      <div>
                        {block.eyebrow && (
                          <div
                            className="text-[9.5px] font-bold uppercase tracking-wider mb-1"
                            style={{ color: theme.accent }}
                          >
                            {block.eyebrow}
                          </div>
                        )}
                        <div className="text-sm font-bold leading-snug">{block.title}</div>
                        {Array.isArray(block.tags) && block.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {block.tags.map((t: string) => (
                              <span
                                key={t}
                                className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold"
                                style={{
                                  backgroundColor: theme.surfaceAlt,
                                  color: theme.muted
                                }}
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        {block.priceLabel && (
                          <span
                            className="text-xs font-bold tabular-data"
                            style={{ color: theme.accent }}
                          >
                            {block.priceLabel}
                          </span>
                        )}
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-semibold"
                          style={{ color: theme.text }}
                        >
                          {block.ctaLabel || 'Ver'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                </div>
              );
            }

            // 3B. CARROSSEL HORIZONTAL DE OFERTAS / DESTAQUES (cards saindo para fora do card base, foto ampla e selo recortado)
            if (
              block.type === 'offers_carousel' &&
              Array.isArray(block.items) &&
              block.items.length > 0
            ) {
              const cardBg = isLightTheme ? '#FFFFFF' : theme.surfaceAlt;
              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  data-testid="linkhub-offers-carousel"
                  className={`relative px-3.5 ${focusRingClass}`}
                >
                  <div
                    className={`${litSurfaceClass} relative rounded-[24px] overflow-visible`}
                    style={{
                      backgroundColor: blockSurface,
                      color: blockText,
                      border: `1px solid ${theme.border}`
                    }}
                  >
                    {/* Cabeçalho da seção com ícone e divisor fino */}
                    <div
                      className="px-4 py-3 flex items-center justify-between gap-2"
                      style={{ borderBottom: `1px solid ${theme.border}` }}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Tag className="w-4 h-4 shrink-0" style={{ color: blockAccent }} />
                        <h2
                          className="text-[14px] font-bold tracking-tight truncate"
                          style={{ fontFamily: fonts.cardTitle }}
                        >
                          {block.sectionTitle || 'Ofertas em destaque:'}
                        </h2>
                      </div>
                      <span className="text-[10.5px] font-medium shrink-0" style={{ color: theme.muted }}>
                        Arraste →
                      </span>
                    </div>

                    {/* Trilha horizontal com física elástica (resistência spring nas bordas) e 3º card visível */}
                    <OffersSpringCarousel
                      items={block.items}
                      blockId={block.id}
                      isLightTheme={isLightTheme}
                      cardBg={cardBg}
                      blockText={blockText}
                      blockAccent={blockAccent}
                      borderColor={theme.border}
                      surfaceAlt={theme.surfaceAlt}
                      mutedColor={theme.muted}
                      cardTitleFont={fonts.cardTitle}
                      onItemClick={handleBlockClick}
                      onManualSwipe={() =>
                        handleSlideSwipe(block.id, block.sectionTitle || 'Carrossel de Ofertas')
                      }
                    />
                  </div>
                </section>
              );
            }

            // 4. VITRINE VISUAL: CARROSSEL COM RESISTÊNCIA ELÁSTICA (carousel_spring) OU GRADE 2×2 PRESERVADA (grid_2x2)
            if (block.type === 'bento_grid' && Array.isArray(block.items) && block.items.length > 0) {
              const allowedPreviewLayouts = new Set<BentoLayoutVariant>([
                'carousel_deck',
                'carousel_stack_3d',
                'carousel_diagonal_blades',
                'carousel_spring',
                'grid_2x2'
              ]);
              const queryPreviewLayout =
                typeof window !== 'undefined'
                  ? (new URLSearchParams(window.location.search).get('bentoLayout') as BentoLayoutVariant | null)
                  : null;
              const bentoLayout: BentoLayoutVariant =
                queryPreviewLayout && allowedPreviewLayouts.has(queryPreviewLayout)
                  ? queryPreviewLayout
                  : block.layout || 'carousel_spring';
              const bentoTheme = {
                ...theme,
                surface: blockSurface,
                accent: blockAccent,
                text: blockText
              };
              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  className={`space-y-2.5 ${focusRingClass}`}
                  data-bento-layout={bentoLayout}
                >
                  {block.sectionTitle && (
                    <div className="px-4 flex items-center justify-between">
                      <h2
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: theme.muted }}
                      >
                        {block.sectionTitle}
                      </h2>
                    </div>
                  )}

                  {bentoLayout === 'carousel_stack_3d' ? (
                    <Stack3DCarousel
                      items={block.items}
                      theme={bentoTheme}
                      cardTitleFont={fonts.cardTitle}
                      buttonLabelFont={fonts.buttonLabel}
                      buildFramedImageStyle={buildFramedImageStyle}
                      onItemClick={(item) => handleBlockClick(item.id, item.title, item.url)}
                      onManualSwipe={() =>
                        handleSlideSwipe(block.id, block.sectionTitle || 'Vitrine Stack 3D')
                      }
                    />
                  ) : bentoLayout === 'carousel_diagonal_blades' ? (
                    <DiagonalBladesCarousel
                      items={block.items}
                      theme={bentoTheme}
                      cardTitleFont={fonts.cardTitle}
                      buttonLabelFont={fonts.buttonLabel}
                      buildFramedImageStyle={buildFramedImageStyle}
                      onItemClick={(item) => handleBlockClick(item.id, item.title, item.url)}
                      onManualSwipe={() =>
                        handleSlideSwipe(block.id, block.sectionTitle || 'Lâminas Diagonais')
                      }
                    />
                  ) : bentoLayout === 'carousel_deck' ? (
                    <BentoDeckLoopCarousel
                      items={block.items}
                      theme={bentoTheme}
                      cardTitleFont={fonts.cardTitle}
                      buttonLabelFont={fonts.buttonLabel}
                      onItemClick={(item) => handleBlockClick(item.id, item.title, item.url)}
                      onManualSwipe={() =>
                        handleSlideSwipe(block.id, block.sectionTitle || 'Vitrine Deck 3D')
                      }
                    />
                  ) : bentoLayout === 'carousel_spring' ? (
                    <BentoSpringCarousel
                      items={block.items}
                      theme={bentoTheme}
                      cardTitleFont={fonts.cardTitle}
                      onItemClick={(item) => handleBlockClick(item.id, item.title, item.url)}
                      onManualSwipe={() =>
                        handleSlideSwipe(block.id, block.sectionTitle || 'Vitrine Carrossel')
                      }
                    />
                  ) : (
                    <div className="px-3.5 grid grid-cols-2 gap-2.5" data-testid="linkhub-bento-grid">
                      {block.items.map((item: any) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleBlockClick(item.id, item.title, item.url)}
                          className={`${litSurfaceClass} group relative rounded-[18px] overflow-hidden text-left transition-transform active:scale-[0.98]`}
                          style={{
                            backgroundColor: blockSurface,
                            color: blockText,
                            border: `1px solid ${theme.border}`
                          }}
                        >
                          <div className="relative h-[126px] w-full overflow-hidden">
                            {(() => {
                              const media = resolveItemMedia(item);
                              return media.src ? (
                                <LinkHubMedia
                                  src={media.src}
                                  poster={media.poster}
                                  isVideo={media.isVideo}
                                  active={true}
                                  alt={item.title}
                                  style={buildFramedImageStyle(item)}
                                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div
                                  className="w-full h-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider opacity-45"
                                  style={{ backgroundColor: theme.surfaceAlt, color: theme.muted }}
                                >
                                  Sem foto
                                </div>
                              );
                            })()}
                            {item.badge && (
                              <span
                                className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[9.5px] font-bold"
                                style={{
                                  backgroundColor: blockAccent,
                                  color: theme.accentFg
                                }}
                              >
                                {item.badge}
                              </span>
                            )}
                          </div>
                          <div className="p-2.5 flex items-center justify-between gap-1.5">
                            <div className="min-w-0">
                              <div
                                className="text-xs font-bold truncate"
                                style={{ fontFamily: fonts.cardTitle }}
                              >
                                {item.title}
                              </div>
                              {item.subtitle && (
                                <div
                                  className="text-[11px] font-medium tabular-data truncate mt-0.5"
                                  style={{ color: theme.muted }}
                                >
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                            <span
                              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                              style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            // 4B. MÓDULO A — BOTÕES EM SEQUÊNCIA COM EXPANSÃO AUTOMÁTICA (AUTO-ACCORDION COM TIMER CIRCULAR)
            if (block.type === 'auto_accordion_buttons') {
              return (
                <AutoAccordionButtonsBlock
                  key={block.id}
                  block={block}
                  theme={{
                    surface: blockSurface,
                    surfaceAlt: theme.surfaceAlt,
                    border: theme.border,
                    text: blockText,
                    muted: theme.muted,
                    accent: blockAccent,
                    accentFg: theme.accentFg
                  }}
                  litSurfaceClass={litSurfaceClass}
                  focusRingClass={focusRingClass}
                  fonts={{
                    cardTitle: fonts.cardTitle,
                    buttonLabel: fonts.buttonLabel,
                    body: fonts.body
                  }}
                  renderIcon={renderActionIcon}
                  buildFramedImageStyle={buildFramedImageStyle}
                  onItemClick={handleBlockClick}
                  onManualSelect={(bId, label) => handleSlideSwipe(bId, label)}
                />
              );
            }

            // 4C. MÓDULO B — BOTÃO COM IMAGEM FIXA
            if (block.type === 'image_card_button') {
              return (
                <ImageCardButtonBlock
                  key={block.id}
                  block={block}
                  theme={{
                    surface: blockSurface,
                    surfaceAlt: theme.surfaceAlt,
                    border: theme.border,
                    text: blockText,
                    muted: theme.muted,
                    accent: blockAccent,
                    accentFg: theme.accentFg
                  }}
                  litSurfaceClass={litSurfaceClass}
                  focusRingClass={focusRingClass}
                  fonts={{
                    cardTitle: fonts.cardTitle,
                    buttonLabel: fonts.buttonLabel,
                    body: fonts.body
                  }}
                  renderIcon={renderActionIcon}
                  buildFramedImageStyle={buildFramedImageStyle}
                  onItemClick={handleBlockClick}
                />
              );
            }

            // 4D. MÓDULO C — BOTÃO COM GALERIA/SLIDESHOW DINÂMICO (PROPORÇÃO FIXA)
            if (block.type === 'slideshow_card_button') {
              return (
                <SlideshowCardButtonBlock
                  key={block.id}
                  block={block}
                  theme={{
                    surface: blockSurface,
                    surfaceAlt: theme.surfaceAlt,
                    border: theme.border,
                    text: blockText,
                    muted: theme.muted,
                    accent: blockAccent,
                    accentFg: theme.accentFg
                  }}
                  litSurfaceClass={litSurfaceClass}
                  focusRingClass={focusRingClass}
                  fonts={{
                    cardTitle: fonts.cardTitle,
                    buttonLabel: fonts.buttonLabel,
                    body: fonts.body
                  }}
                  renderIcon={renderActionIcon}
                  buildFramedImageStyle={buildFramedImageStyle}
                  onItemClick={handleBlockClick}
                />
              );
            }

            // 5. BOTÕES DE AÇÃO DIRETA (todos os ícones uniformemente em 20px / stroke 1.75px!)
            if (
              block.type === 'action_links' &&
              Array.isArray(block.items) &&
              block.items.length > 0
            ) {
              const iconStyle: ActionIconStyleVariant = block.iconStyle || 'bare';
              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  className={`px-3.5 space-y-2.5 ${focusRingClass}`}
                >
                  {block.items.map((item: any) => {
                    const isAccent = Boolean(item.accent);
                    const isMap =
                      item.actionType === 'map_picker' ||
                      (item.icon === 'map' && Boolean(item.address || item.sublabel));

                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={isMap ? 'linkhub-map-picker-trigger' : undefined}
                        onClick={() => handleActionItemClick(item)}
                        className={`${
                          isAccent ? 'nx-linkhub-lit nx-linkhub-lit--accent' : litSurfaceClass
                        } w-full min-h-[66px] px-4 py-3.5 rounded-[16px] flex items-center justify-between gap-3.5 text-left transition-transform active:scale-[0.985]`}
                        style={
                          isAccent
                            ? {
                                backgroundColor: blockAccent,
                                color: theme.accentFg
                              }
                            : {
                                backgroundColor: blockSurface,
                                color: blockText,
                                border: `1px solid ${theme.border}`
                              }
                        }
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          {iconStyle === 'boxed' ? (
                            <span
                              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                              style={
                                isAccent
                                  ? { backgroundColor: 'rgba(0,0,0,0.12)' }
                                  : { backgroundColor: theme.surfaceAlt }
                              }
                            >
                              {renderActionIcon(item.icon)}
                            </span>
                          ) : (
                            <span
                              className="w-5 h-5 flex items-center justify-center shrink-0"
                              style={{ color: isAccent ? theme.accentFg : blockAccent }}
                            >
                              {renderActionIcon(item.icon)}
                            </span>
                          )}

                          <div className="min-w-0">
                            <div
                              className="text-[13.5px] font-bold leading-snug truncate"
                              style={{ fontFamily: fonts.buttonLabel }}
                            >
                              {item.label}
                            </div>
                            {item.sublabel && (
                              <div
                                className="text-[11px] truncate mt-0.5"
                                style={{
                                  color: isAccent ? 'inherit' : theme.muted,
                                  opacity: isAccent ? 0.8 : 1
                                }}
                              >
                                {item.sublabel}
                              </div>
                            )}
                          </div>
                        </div>
                        <ArrowUpRight className="w-4 h-4 shrink-0 opacity-75" />
                      </button>
                    );
                  })}
                </section>
              );
            }

            // 6. ACORDEÃO DE HORÁRIOS DE FUNCIONAMENTO (mesma altura, padding, margem e fonte dos botões de ação!)
            if (block.type === 'hours_accordion' && Array.isArray(block.rows)) {
              const isOpen = openHoursId === block.id;
              const prevBlock = blockIndex > 0 ? visibleBlocks[blockIndex - 1] : null;
              const tightTopMargin = prevBlock?.type === 'action_links' ? '!mt-2.5' : '';
              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  className={`px-3.5 ${tightTopMargin} ${focusRingClass}`}
                >
                  <div
                    className={`${litSurfaceClass} rounded-[16px] overflow-hidden`}
                    style={{
                      backgroundColor: blockSurface,
                      color: blockText,
                      border: `1px solid ${theme.border}`
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenHoursId(isOpen ? null : block.id)}
                      className="w-full min-h-[66px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-left text-[13.5px] font-bold leading-snug transition-transform active:scale-[0.985]"
                    >
                      <span className="inline-flex items-center gap-3.5 min-w-0">
                        <span className="w-5 h-5 flex items-center justify-center shrink-0">
                          <Clock className="w-5 h-5" style={{ color: blockAccent }} />
                        </span>
                        <span className="truncate" style={{ fontFamily: fonts.buttonLabel }}>
                          {block.title || 'Horários de funcionamento'}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 opacity-75 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {isOpen && (
                      <div
                        className="px-4 pb-3.5 pt-2.5 space-y-1.5 text-xs"
                        style={{ borderTop: `1px solid ${theme.border}` }}
                      >
                        {block.rows.map((r: any, idx: number) => (
                          <div key={idx} className="flex items-center justify-between gap-2">
                            <span style={{ color: theme.muted }}>{r.day}</span>
                            <span className="font-semibold tabular-data">{r.hours}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            }

            // 7. REDES SOCIAIS EM BOLINHAS CIRCULARES (somente ícone centralizado)
            if (
              block.type === 'social_circles' &&
              Array.isArray(block.items) &&
              block.items.length > 0
            ) {
              return (
                <section
                  key={block.id}
                  data-block-id={block.id}
                  data-testid="linkhub-social-circles"
                  className={`px-3.5 pt-1.5 ${focusRingClass}`}
                >
                  <div className="flex items-center justify-center flex-wrap gap-3">
                    {block.items.map((item: any) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-label={item.label || item.icon}
                        title={item.label || item.icon}
                        onClick={() =>
                          handleBlockClick(item.id, item.label || item.icon, item.url)
                        }
                        className={`${litSurfaceClass} w-12 h-12 rounded-full flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-95`}
                        style={{
                          backgroundColor: blockSurface,
                          border: `1px solid ${theme.border}`,
                          color: blockText
                        }}
                      >
                        {renderActionIcon(item.icon)}
                      </button>
                    ))}
                  </div>
                </section>
              );
            }

            return null;
          })}
        </div>

        {/* RODAPÉ EDITORIAL COM LOGO OFICIAL NEO + TERMOS & PRIVACIDADE */}
        <footer className="px-4 pt-6">
          {theme.footerStyle === 'pill_text' ? (
            !page.hideNeoBranding && (
              <div className="text-center">
                <a
                  href={neoLandingUrl}
                  target={previewMode ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  data-testid="linkhub-neo-landing-link"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10.5px] font-medium hover:opacity-100 transition-opacity"
                  style={{
                    backgroundColor: theme.surface,
                    color: theme.muted,
                    border: `1px solid ${theme.border}`
                  }}
                >
                  Feito com <strong style={{ color: theme.text }}>NEO</strong>
                </a>
              </div>
            )
          ) : (
            <div
              data-testid="linkhub-footer"
              className="pt-4 flex items-center justify-between gap-3 flex-wrap"
              style={{ borderTop: `1px solid ${theme.border}` }}
            >
              {!page.hideNeoBranding ? (
                <a
                  href={neoLandingUrl}
                  target={previewMode ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  data-testid="linkhub-neo-landing-link"
                  aria-label="Conhecer a NEO"
                  className="inline-flex items-center gap-1.5 text-[10.5px] font-medium opacity-75 hover:opacity-100 transition-opacity"
                  style={{ color: theme.muted }}
                >
                  <span>Feito com</span>
                  <NeoxyLogo
                    variant="lockup"
                    height={10}
                    gap={5}
                    tone={isLightTheme ? 'black' : 'white'}
                  />
                </a>
              ) : (
                <span className="text-[10.5px] opacity-60" style={{ color: theme.muted }}>
                  © {new Date().getFullYear()} {page.title}
                </span>
              )}

              <div
                className="flex items-center gap-2.5 text-[10.5px] font-medium"
                style={{ color: theme.muted }}
              >
                <button
                  type="button"
                  onClick={() => setLegalModal('terms')}
                  className="hover:opacity-100 opacity-75 transition-opacity"
                >
                  Termos
                </button>
                <span className="opacity-35">·</span>
                <button
                  type="button"
                  onClick={() => setLegalModal('privacy')}
                  className="hover:opacity-100 opacity-75 transition-opacity"
                >
                  Privacidade
                </button>
              </div>
            </div>
          )}
        </footer>
      </div>

      {/* SHEET / SELETOR DE APLICATIVO DE MAPAS COM ÍCONES REAIS (Google Maps, Waze, Apple Mapas) */}
      {mapModalTarget && (
        <div
          className={`${
            previewMode ? 'sticky bottom-0 inset-x-0' : 'fixed inset-0'
          } z-50 bg-black/65 backdrop-blur-[3px] flex items-end justify-center`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMapModalTarget(null);
          }}
          data-testid="linkhub-map-picker-sheet"
        >
          <div
            className={`w-full ${
              previewMode ? 'max-w-none' : 'sm:max-w-[460px]'
            } rounded-t-[26px] p-4 pb-6 space-y-3 shadow-2xl`}
            style={{
              backgroundColor: theme.surface,
              color: theme.text,
              borderTop: `1px solid ${theme.border}`
            }}
          >
            <div
              className={`w-10 h-1 rounded-full mx-auto mb-1 ${
                isLightTheme ? 'bg-slate-900/15' : 'bg-white/20'
              }`}
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold">Abrir localização com</div>
                <div className="text-[11.5px] mt-0.5 truncate" style={{ color: theme.muted }}>
                  {mapModalTarget.address}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMapModalTarget(null)}
                aria-label="Fechar opções de mapa"
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 pt-1">
              {[
                {
                  id: 'google-maps',
                  name: 'Google Maps',
                  icon: <GoogleMapsAppIcon />,
                  url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    mapModalTarget.address
                  )}`
                },
                {
                  id: 'waze',
                  name: 'Waze',
                  icon: <WazeAppIcon />,
                  url: `https://waze.com/ul?q=${encodeURIComponent(
                    mapModalTarget.address
                  )}&navigate=yes`
                },
                {
                  id: 'apple-maps',
                  name: 'Apple Maps',
                  icon: <AppleMapsAppIcon />,
                  url: `https://maps.apple.com/?q=${encodeURIComponent(mapModalTarget.address)}`
                }
              ].map((appOpt) => (
                <button
                  key={appOpt.id}
                  type="button"
                  onClick={() => {
                    handleBlockClick(
                      `${mapModalTarget.blockId}-${appOpt.id}`,
                      `${mapModalTarget.label} (${appOpt.name})`,
                      appOpt.url
                    );
                    setMapModalTarget(null);
                  }}
                  className="w-full h-[52px] px-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.985]"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    border: `1px solid ${theme.border}`
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {appOpt.icon}
                    <span className="text-[13.5px] font-semibold truncate">{appOpt.name}</span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 opacity-70 shrink-0" />
                </button>
              ))}

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(mapModalTarget.address);
                  } catch {
                    // noop
                  }
                  setAddressCopied(true);
                  if (!previewMode) {
                    onTrackEvent?.({
                      eventType: 'CLICK',
                      blockId: `${mapModalTarget.blockId}-copy`,
                      blockLabel: `${mapModalTarget.label} (Endereço copiado)`
                    });
                  }
                  window.setTimeout(() => setMapModalTarget(null), 900);
                }}
                className="w-full h-11 px-3.5 rounded-2xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
                style={{
                  border: `1px dashed ${theme.border}`,
                  color: theme.text
                }}
              >
                {addressCopied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span>Endereço copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 opacity-80" />
                    <span>Copiar endereço</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHEET DE LEMBRETE DA CAMPANHA (WhatsApp + Google Agenda) */}
      {reminderModal && (
        <div
          className={`${
            previewMode ? 'sticky bottom-0 inset-x-0' : 'fixed inset-0'
          } z-50 bg-black/65 backdrop-blur-[3px] flex items-end justify-center`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setReminderModal(null);
          }}
          data-testid="linkhub-reminder-sheet"
        >
          <div
            className={`w-full ${
              previewMode ? 'max-w-none' : 'sm:max-w-[460px]'
            } rounded-t-[26px] p-4 pb-6 space-y-3 shadow-2xl`}
            style={{
              backgroundColor: theme.surface,
              color: theme.text,
              borderTop: `1px solid ${theme.border}`
            }}
          >
            <div
              className={`w-10 h-1 rounded-full mx-auto mb-1 ${
                isLightTheme ? 'bg-slate-900/15' : 'bg-white/20'
              }`}
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-bold flex items-center gap-1.5">
                  <BellRing className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Lembrete ativado</span>
                </div>
                <div className="text-[11.5px] mt-0.5 truncate" style={{ color: theme.muted }}>
                  {reminderModal.title} · Escolha como prefere ser avisado
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReminderModal(null)}
                aria-label="Fechar opções de lembrete"
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 pt-1">
              {reminderModal.whatsappUrl && (
                <button
                  type="button"
                  onClick={() => {
                    handleBlockClick(
                      `${reminderModal.blockId}-wpp`,
                      `Lembrete WhatsApp · ${reminderModal.title}`,
                      reminderModal.whatsappUrl
                    );
                    setReminderModal(null);
                  }}
                  className="w-full h-[52px] px-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.985]"
                  style={{
                    backgroundColor: '#09090B',
                    color: '#FACC15',
                    border: '1px solid rgba(250, 204, 21, 0.35)'
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <WhatsAppBrandIcon className="w-5 h-5 shrink-0" />
                    <span className="text-[13.5px] font-semibold truncate">
                      Receber aviso no WhatsApp
                    </span>
                  </div>
                  <ArrowUpRight className="w-4 h-4 opacity-80 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const start = new Date(reminderModal.targetMs);
                  const end = new Date(reminderModal.targetMs + 60 * 60 * 1000);
                  const fmt = (d: Date) =>
                    d
                      .toISOString()
                      .replace(/[-:]/g, '')
                      .replace(/\.\d{3}Z$/, 'Z');
                  const gcalUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
                    `${reminderModal.title} — ${page.title}`
                  )}&dates=${fmt(start)}/${fmt(end)}&details=${encodeURIComponent(
                    reminderModal.subtitle || `Campanha especial de ${page.title}`
                  )}`;
                  handleBlockClick(
                    `${reminderModal.blockId}-gcal`,
                    `Lembrete Agenda · ${reminderModal.title}`,
                    gcalUrl
                  );
                  setReminderModal(null);
                }}
                className="w-full h-[52px] px-3.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.985]"
                style={{
                  backgroundColor: theme.surfaceAlt,
                  border: `1px solid ${theme.border}`
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CalendarPlus className="w-5 h-5 shrink-0" style={{ color: theme.accent }} />
                  <span className="text-[13.5px] font-semibold truncate">
                    Salvar no Google Agenda
                  </span>
                </div>
                <ArrowUpRight className="w-4 h-4 opacity-70 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MINI-MODAL DISCRETO DE TERMOS & PRIVACIDADE */}
      {legalModal && (
        <div
          className={`${
            previewMode ? 'sticky bottom-0 inset-x-0' : 'fixed inset-0'
          } z-50 bg-black/65 backdrop-blur-[3px] flex items-end justify-center`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLegalModal(null);
          }}
        >
          <div
            className={`w-full ${
              previewMode ? 'max-w-none' : 'sm:max-w-[460px]'
            } rounded-t-[26px] p-5 pb-6 space-y-3 shadow-2xl`}
            style={{
              backgroundColor: theme.surface,
              color: theme.text,
              borderTop: `1px solid ${theme.border}`
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {legalModal === 'terms' ? 'Termos de Uso' : 'Política de Privacidade'}
              </h3>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full flex items-center justify-center"
                style={{ backgroundColor: theme.surfaceAlt }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: theme.muted }}>
              {legalModal === 'terms'
                ? `Esta página oficial de links pertence a ${page.title} e reúne canais diretos de atendimento, promoções e localização. Ofertas e cupons estão sujeitos às regras vigentes do estabelecimento.`
                : `Respeitamos sua privacidade (LGPD). Esta página não utiliza cookies de rastreamento publicitário de terceiros; registramos apenas métricas agregadas e anônimas de acessos e cliques para melhorar o atendimento de ${page.title}.`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

interface PublicLinkHubPageProps {
  slug?: string;
}

export const PublicLinkHubPage: React.FC<PublicLinkHubPageProps> = ({ slug }) => {
  const [page, setPage] = useState<LinkHubPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const enteredAtRef = useRef<number>(Date.now());
  const durationSentRef = useRef<boolean>(false);

  useEffect(() => {
    let active = true;
    const query = slug
      ? `/api/public/links/resolve?slug=${encodeURIComponent(slug)}`
      : `/api/public/links/resolve?host=${encodeURIComponent(window.location.hostname)}`;

    fetch(query)
      .then(async (res) => {
        if (!res.ok) throw new Error('not_found');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        if (data.success && data.page) {
          setPage(data.page);
          document.title = `${data.page.title} · Links`;
          enteredAtRef.current = Date.now();
          durationSentRef.current = false;
          sendLinkHubEvent(data.page.slug, { eventType: 'VIEW' });
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!page?.slug) return;

    function flushDuration() {
      if (durationSentRef.current) return;
      const elapsed = Date.now() - enteredAtRef.current;
      if (elapsed >= 1200) {
        durationSentRef.current = true;
        sendLinkHubEvent(
          page!.slug,
          { eventType: 'DURATION', durationMs: elapsed },
          true
        );
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushDuration();
    };

    window.addEventListener('pagehide', flushDuration);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      flushDuration();
      window.removeEventListener('pagehide', flushDuration);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [page?.slug]);

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0B0D] flex items-center justify-center p-6">
        <div className="w-full max-w-[400px] space-y-3.5 animate-pulse">
          <div className="h-[340px] rounded-b-[26px] bg-white/10" />
          <div className="h-[170px] rounded-[14px] bg-white/10" />
          <div className="grid grid-cols-2 gap-2.5">
            <div className="h-[160px] rounded-[18px] bg-white/10" />
            <div className="h-[160px] rounded-[18px] bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !page) {
    return (
      <div className="min-h-[100dvh] bg-[#0B0B0D] text-white flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center space-y-3 p-6 rounded-2xl bg-[#141418] border border-white/10">
          <h1 className="text-lg font-bold">Página de links não encontrada</h1>
          <p className="text-xs text-zinc-400">
            Este endereço pode estar temporariamente pausado ou o link foi alterado pelo estabelecimento.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] w-full"
      style={{ backgroundColor: page.theme?.bg || '#0E0C0B' }}
    >
      <LinkHubCanvas
        page={page}
        onTrackEvent={(payload) => sendLinkHubEvent(page.slug, payload)}
      />
    </div>
  );
};

export default PublicLinkHubPage;
