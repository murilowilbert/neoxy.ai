import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowUpRight, Images } from 'lucide-react';
import type { LinkHubCardAspectRatio, SlideshowOrderMode } from '../../lib/linkHubPresets';
import { LinkHubMedia, resolveItemMedia } from './LinkHubMedia';

export interface LinkHubModuleTheme {
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentFg: string;
}

export interface LinkHubModuleFonts {
  cardTitle?: string;
  buttonLabel?: string;
  body?: string;
}

export interface LinkHubButtonModulesSharedProps {
  block: any;
  theme: LinkHubModuleTheme;
  litSurfaceClass: string;
  focusRingClass: string;
  fonts: LinkHubModuleFonts;
  renderIcon: (iconName?: string) => React.ReactNode;
  buildFramedImageStyle: (item: any) => React.CSSProperties;
  onItemClick: (itemId: string, label: string, url?: string) => void;
  onManualSelect?: (blockId: string, label: string) => void;
}

export function resolveCardAspectClass(aspectRatio?: LinkHubCardAspectRatio | string): string {
  switch (aspectRatio) {
    case '16/9':
      return 'aspect-video';
    case '4/3':
      return 'aspect-[4/3]';
    case '16/10':
    default:
      return 'aspect-[16/10]';
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Módulo A: Botões em Sequência com Expansão Automática (Auto-Accordion com Timer Circular 60fps).
 * - Apenas um item fica expandido por vez, revelando a imagem destacada na parte superior.
 * - O anel de progresso circular muta apenas `strokeDashoffset` via `requestAnimationFrame` (zero re-render React).
 * - Clicar em um item recolhido seleciona e reinicia o ciclo a partir dele; clicar no item já expandido abre o link.
 */
export const AutoAccordionButtonsBlock: React.FC<LinkHubButtonModulesSharedProps> = ({
  block,
  theme,
  litSurfaceClass,
  focusRingClass,
  fonts,
  renderIcon,
  buildFramedImageStyle,
  onItemClick,
  onManualSelect
}) => {
  const items: any[] = Array.isArray(block.items) ? block.items : [];
  const count = items.length;
  const intervalMs = Math.max(2000, Math.min(15000, Number(block.intervalMs) || 4800));
  const aspectClass = resolveCardAspectClass(block.aspectRatio);

  const [activeIdx, setActiveIdx] = useState(0);
  const [cycleNonce, setCycleNonce] = useState(0);

  const sectionRef = useRef<HTMLElement | null>(null);
  const ringRefs = useRef<Record<number, SVGCircleElement | null>>({});
  const inViewRef = useRef(true);
  const elapsedRef = useRef(0);

  const ringRadius = 14;
  const ringCircumference = 2 * Math.PI * ringRadius;

  useEffect(() => {
    if (activeIdx >= count && count > 0) setActiveIdx(0);
  }, [count, activeIdx]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => {
        inViewRef.current = Boolean(entry?.isIntersecting);
      },
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (count <= 1) return;
    const reduced = prefersReducedMotion();
    elapsedRef.current = 0;

    // Reseta o anel de todos os itens para evitar corrida durante montagem/desmontagem
    Object.values(ringRefs.current).forEach((el) => {
      if (el) el.style.strokeDashoffset = String(ringCircumference);
    });
    if (reduced) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      if (inViewRef.current) {
        elapsedRef.current += dt;
        const progress = Math.min(1, elapsedRef.current / intervalMs);
        const activeRing = ringRefs.current[activeIdx];
        if (activeRing) {
          activeRing.style.strokeDashoffset = String(ringCircumference * (1 - progress));
        }
        if (elapsedRef.current >= intervalMs) {
          elapsedRef.current = 0;
          setActiveIdx((prev) => (prev + 1) % count);
          return;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeIdx, cycleNonce, count, intervalMs, ringCircumference]);

  if (count === 0) return null;

  function handleSelectOrOpen(item: any, idx: number) {
    if (idx !== activeIdx) {
      elapsedRef.current = 0;
      setActiveIdx(idx);
      setCycleNonce((n) => n + 1);
      onManualSelect?.(block.id, item.label || item.title || 'Auto-Accordion');
      return;
    }
    onItemClick(item.id || `${block.id}-${idx}`, item.label || item.title || '', item.url);
  }

  return (
    <section
      ref={sectionRef}
      data-block-id={block.id}
      data-testid="linkhub-auto-accordion"
      className={`px-3.5 space-y-2 ${focusRingClass}`}
    >
      {block.sectionTitle && (
        <div className="px-0.5 flex items-center justify-between gap-2">
          <h2
            className="text-[11px] font-bold uppercase tracking-wider truncate"
            style={{ color: theme.muted }}
          >
            {block.sectionTitle}
          </h2>
          {count > 1 && (
            <span
              className="text-[10.5px] font-semibold tabular-data shrink-0"
              style={{ color: theme.muted }}
            >
              {activeIdx + 1}/{count}
            </span>
          )}
        </div>
      )}

      <div className="space-y-2">
        {items.map((item, idx) => {
          const isExpanded = idx === activeIdx;
          const label = item.label || item.title || 'Serviço';
          const media = resolveItemMedia(item);
          return (
            <div
              key={item.id || `${block.id}-item-${idx}`}
              data-testid={`linkhub-accordion-item-${idx}`}
              data-expanded={isExpanded ? 'true' : 'false'}
              className={`${litSurfaceClass} rounded-[18px] overflow-hidden transition-colors`}
              style={{
                backgroundColor: theme.surface,
                color: theme.text,
                border: `1px solid ${isExpanded ? theme.accent : theme.border}`
              }}
            >
              {/* Parte superior expansível com imagem em proporção fixa */}
              <motion.div
                initial={false}
                animate={{
                  height: isExpanded ? 'auto' : 0,
                  opacity: isExpanded ? 1 : 0
                }}
                transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
                aria-hidden={!isExpanded}
              >
                <button
                  type="button"
                  tabIndex={isExpanded ? 0 : -1}
                  onClick={() => onItemClick(item.id || `${block.id}-${idx}`, label, item.url)}
                  className={`relative block w-full ${aspectClass} overflow-hidden text-left`}
                  style={{ backgroundColor: theme.surfaceAlt }}
                >
                  {media.src ? (
                    <LinkHubMedia
                      src={media.src}
                      poster={media.poster}
                      isVideo={media.isVideo}
                      active={isExpanded}
                      alt={label}
                      loading="lazy"
                      style={buildFramedImageStyle(item)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider opacity-45"
                      style={{ color: theme.muted }}
                    >
                      Sem foto
                    </div>
                  )}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.0) 45%, rgba(0,0,0,0.58) 100%)'
                    }}
                  />

                  {item.badge && (
                    <span
                      className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide shadow-sm"
                      style={{
                        backgroundColor: theme.accent,
                        color: theme.accentFg
                      }}
                    >
                      {item.badge}
                    </span>
                  )}

                  {item.ctaLabel && (
                    <span
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold backdrop-blur-md"
                      style={{
                        backgroundColor: 'rgba(10,10,12,0.72)',
                        color: '#FFFFFF'
                      }}
                    >
                      <span>{item.ctaLabel}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  )}
                </button>
              </motion.div>

              {/* Cabeçalho clicável do botão + anel de progresso circular no item ativo */}
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => handleSelectOrOpen(item, idx)}
                className="w-full min-h-[60px] px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-transform active:scale-[0.99]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors"
                    style={
                      isExpanded
                        ? { backgroundColor: theme.accent, color: theme.accentFg }
                        : { backgroundColor: theme.surfaceAlt, color: theme.accent }
                    }
                  >
                    {renderIcon(item.icon || 'car')}
                  </span>

                  <div className="min-w-0">
                    <div
                      className="text-[13.5px] font-bold leading-snug truncate"
                      style={{ fontFamily: fonts.buttonLabel }}
                    >
                      {label}
                    </div>
                    {item.sublabel && (
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: theme.muted, fontFamily: fonts.body }}
                      >
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>

                {/* Indicador circular de timer (somente no ativo) */}
                <span className="relative w-8 h-8 flex items-center justify-center shrink-0">
                  {isExpanded && count > 1 && (
                    <svg
                      viewBox="0 0 32 32"
                      className="absolute inset-0 w-8 h-8 -rotate-90 pointer-events-none"
                      aria-hidden="true"
                    >
                      <circle
                        cx="16"
                        cy="16"
                        r={ringRadius}
                        fill="none"
                        stroke={theme.border}
                        strokeWidth="2.4"
                      />
                      <circle
                        ref={(el) => {
                          ringRefs.current[idx] = el;
                        }}
                        cx="16"
                        cy="16"
                        r={ringRadius}
                        fill="none"
                        stroke={theme.accent}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringCircumference}
                      />
                    </svg>
                  )}
                  <ArrowUpRight
                    className="w-4 h-4 transition-opacity"
                    style={{
                      color: isExpanded ? theme.accent : theme.muted,
                      opacity: isExpanded ? 1 : 0.72
                    }}
                  />
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/**
 * Módulo B: Botão com Imagem Fixa.
 * Mesma estética do botão expandido do Módulo A, porém 100% estático (sem timer nem expand/collapse).
 */
export const ImageCardButtonBlock: React.FC<LinkHubButtonModulesSharedProps> = ({
  block,
  theme,
  litSurfaceClass,
  focusRingClass,
  fonts,
  renderIcon,
  buildFramedImageStyle,
  onItemClick
}) => {
  const aspectClass = resolveCardAspectClass(block.aspectRatio);
  const label = block.label || block.title || 'Saiba mais';
  const media = resolveItemMedia(block);

  return (
    <section
      data-block-id={block.id}
      data-testid="linkhub-image-card-button"
      className={`px-3.5 ${focusRingClass}`}
    >
      <button
        type="button"
        onClick={() => onItemClick(block.id, label, block.url)}
        className={`${litSurfaceClass} group w-full rounded-[18px] overflow-hidden text-left transition-transform active:scale-[0.985]`}
        style={{
          backgroundColor: theme.surface,
          color: theme.text,
          border: `1px solid ${theme.border}`
        }}
      >
        <div
          className={`relative w-full ${aspectClass} overflow-hidden`}
          style={{ backgroundColor: theme.surfaceAlt }}
        >
          {media.src ? (
            <LinkHubMedia
              src={media.src}
              poster={media.poster}
              isVideo={media.isVideo}
              active={true}
              alt={label}
              loading="lazy"
              style={buildFramedImageStyle(block)}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider opacity-45"
              style={{ color: theme.muted }}
            >
              Sem foto
            </div>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.0) 45%, rgba(0,0,0,0.58) 100%)'
            }}
          />

          {block.badge && (
            <span
              className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide shadow-sm"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentFg
              }}
            >
              {block.badge}
            </span>
          )}

          {block.ctaLabel && (
            <span
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-bold backdrop-blur-md"
              style={{
                backgroundColor: 'rgba(10,10,12,0.72)',
                color: '#FFFFFF'
              }}
            >
              <span>{block.ctaLabel}</span>
              <ArrowUpRight className="w-3 h-3" />
            </span>
          )}
        </div>

        <div className="px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.accent, color: theme.accentFg }}
            >
              {renderIcon(block.icon || 'external')}
            </span>
            <div className="min-w-0">
              <div
                className="text-[13.5px] font-bold leading-snug truncate"
                style={{ fontFamily: fonts.buttonLabel }}
              >
                {label}
              </div>
              {block.sublabel && (
                <div
                  className="text-[11px] truncate mt-0.5"
                  style={{ color: theme.muted, fontFamily: fonts.body }}
                >
                  {block.sublabel}
                </div>
              )}
            </div>
          </div>

          <span
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
          >
            <ArrowUpRight className="w-4 h-4" />
          </span>
        </div>
      </button>
    </section>
  );
};

/**
 * Módulo C: Botão com Galeria/Slideshow Dinâmico (Proporção Fixa — zero layout shift).
 * - Todas as imagens ocupam `absolute inset-0 w-full h-full object-cover` dentro do container com `aspect-ratio` constante.
 * - Suporta ordem `'sequential'` ou `'random'` (sem repetir a foto atual quando há 2+ fotos).
 */
export const SlideshowCardButtonBlock: React.FC<LinkHubButtonModulesSharedProps> = ({
  block,
  theme,
  litSurfaceClass,
  focusRingClass,
  fonts,
  renderIcon,
  buildFramedImageStyle,
  onItemClick
}) => {
  const images: any[] = Array.isArray(block.images)
    ? block.images.filter((img) => Boolean(img?.videoUrl || img?.imageUrl))
    : [];
  const count = images.length;
  const intervalMs = Math.max(1500, Math.min(15000, Number(block.intervalMs) || 3400));
  const order: SlideshowOrderMode = block.order === 'random' ? 'random' : 'sequential';
  const aspectClass = resolveCardAspectClass(block.aspectRatio);
  const label = block.label || block.title || 'Abrir galeria';

  const [activeIdx, setActiveIdx] = useState(0);
  const [inView, setInView] = useState(true);
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (activeIdx >= count && count > 0) setActiveIdx(0);
  }, [count, activeIdx]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (count <= 1 || !inView || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => {
        if (order === 'random') {
          let next = Math.floor(Math.random() * count);
          if (next === prev) next = (prev + 1) % count;
          return next;
        }
        return (prev + 1) % count;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [count, inView, intervalMs, order]);

  const activeImage = images[activeIdx] || null;

  return (
    <section
      ref={sectionRef}
      data-block-id={block.id}
      data-testid="linkhub-slideshow-card-button"
      className={`px-3.5 ${focusRingClass}`}
    >
      <button
        type="button"
        onClick={() => onItemClick(block.id, label, block.url)}
        className={`${litSurfaceClass} group w-full rounded-[18px] overflow-hidden text-left transition-transform active:scale-[0.985]`}
        style={{
          backgroundColor: theme.surface,
          color: theme.text,
          border: `1px solid ${theme.border}`
        }}
      >
        {/* Container com proporção travada (zero layout shift entre resoluções diferentes) */}
        <div
          className={`relative w-full ${aspectClass} overflow-hidden`}
          style={{ backgroundColor: theme.surfaceAlt }}
        >
          {count > 0 ? (
            images.map((img, idx) => {
              const media = resolveItemMedia(img);
              const isSlideActive = idx === activeIdx;
              return (
                <motion.div
                  key={img.id || `${block.id}-img-${idx}`}
                  initial={false}
                  animate={{
                    opacity: isSlideActive ? 1 : 0,
                    scale: isSlideActive ? 1 : 1.03
                  }}
                  transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                  style={{ willChange: 'opacity, transform' }}
                  className="absolute inset-0 w-full h-full"
                >
                  <LinkHubMedia
                    src={media.src}
                    poster={media.poster}
                    isVideo={media.isVideo}
                    active={isSlideActive}
                    alt={img.caption || label}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    style={buildFramedImageStyle(img)}
                    className="w-full h-full object-cover"
                  />
                </motion.div>
              );
            })
          ) : (
            <div
              className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-45"
              style={{ color: theme.muted }}
            >
              <Images className="w-5 h-5" />
              <span>Sem fotos</span>
            </div>
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(0,0,0,0.08) 0%, rgba(0,0,0,0.0) 45%, rgba(0,0,0,0.62) 100%)'
            }}
          />

          {block.badge && (
            <span
              className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide shadow-sm"
              style={{
                backgroundColor: theme.accent,
                color: theme.accentFg
              }}
            >
              {block.badge}
            </span>
          )}

          {count > 1 && (
            <>
              <div
                aria-hidden="true"
                className="absolute bottom-2.5 left-3 flex items-center gap-1.5"
              >
                {images.map((img, idx) => (
                  <span
                    key={`dot-${img.id || idx}`}
                    className="h-1.5 rounded-full transition-all duration-300"
                    style={{
                      width: idx === activeIdx ? 16 : 6,
                      backgroundColor: idx === activeIdx ? theme.accent : 'rgba(255,255,255,0.55)'
                    }}
                  />
                ))}
              </div>
              <span
                data-testid="linkhub-slideshow-counter"
                className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold tabular-data backdrop-blur-md"
                style={{
                  backgroundColor: 'rgba(10,10,12,0.68)',
                  color: '#FFFFFF'
                }}
              >
                {activeIdx + 1}/{count}
              </span>
            </>
          )}

          {activeImage?.caption && (
            <span
              className="absolute top-2.5 right-2.5 max-w-[55%] truncate px-2 py-0.5 rounded-full text-[10px] font-semibold backdrop-blur-md"
              style={{
                backgroundColor: 'rgba(10,10,12,0.62)',
                color: '#FFFFFF'
              }}
            >
              {activeImage.caption}
            </span>
          )}
        </div>

        <div className="px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.accent, color: theme.accentFg }}
            >
              {renderIcon(block.icon || 'images')}
            </span>
            <div className="min-w-0">
              <div
                className="text-[13.5px] font-bold leading-snug truncate"
                style={{ fontFamily: fonts.buttonLabel }}
              >
                {label}
              </div>
              {block.sublabel && (
                <div
                  className="text-[11px] truncate mt-0.5"
                  style={{ color: theme.muted, fontFamily: fonts.body }}
                >
                  {block.sublabel}
                </div>
              )}
            </div>
          </div>

          <span
            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
            style={{ backgroundColor: theme.surfaceAlt, color: theme.text }}
          >
            <ArrowUpRight className="w-4 h-4" />
          </span>
        </div>
      </button>
    </section>
  );
};
