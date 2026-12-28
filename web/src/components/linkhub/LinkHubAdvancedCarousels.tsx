import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { LinkHubMedia, resolveItemMedia } from './LinkHubMedia';

export interface AdvancedCarouselTheme {
  mode?: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentFg: string;
}

export interface AdvancedCarouselProps {
  items: any[];
  theme: AdvancedCarouselTheme;
  cardTitleFont?: string;
  buttonLabelFont?: string;
  autoPlayMs?: number;
  buildFramedImageStyle: (item: any) => React.CSSProperties;
  onItemClick: (item: any) => void;
  onManualSwipe?: () => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function deriveShortBladeLabel(item: any): string {
  if (item?.shortLabel && String(item.shortLabel).trim()) {
    return String(item.shortLabel).trim();
  }
  const raw = String(item?.title || 'Serviço').trim();
  // Remove sufixos após '&', '/', '—', '-' para manter o rótulo vertical limpo nas lâminas
  const head = raw.split(/\s*(?:&|\/|—|-|:)\s*/)[0].trim();
  const words = head.split(/\s+/).filter(Boolean);
  if (words.length >= 2 && head.length > 12) {
    // Ex.: "Lavagem Premium" -> "Lavagem", "Bancos de Couro" -> "Couro"
    if (words.length === 3 && words[1].toLowerCase() === 'de') {
      return words[2];
    }
    return words[0];
  }
  return head.slice(0, 14);
}

/**
 * Calcula a distância circular mínima (-floor(n/2) .. +floor(n/2)) entre dois índices.
 */
function signedCircularOffset(idx: number, activeIdx: number, count: number): number {
  let diff = idx - activeIdx;
  const half = count / 2;
  if (diff > half) diff -= count;
  if (diff < -half) diff += count;
  return diff;
}

/**
 * 01 | STACK 3D — Efeito Deck Tridimensional (Profundidade Z-Axis & Tilt 3D Dinâmico)
 * Pensado para mobile 390px–460px: exibe até 5 cards em perspectiva sem overflow horizontal.
 */
export const Stack3DCarousel: React.FC<AdvancedCarouselProps> = ({
  items,
  theme,
  cardTitleFont,
  buttonLabelFont,
  autoPlayMs = 4600,
  buildFramedImageStyle,
  onItemClick,
  onManualSwipe
}) => {
  const count = items.length;
  const [activeIdx, setActiveIdx] = useState(0);
  const [cycleNonce, setCycleNonce] = useState(0);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const inViewRef = useRef(true);
  const draggingRef = useRef(false);
  const elapsedRef = useRef(0);

  const ringRadius = 12;
  const ringCircumference = 2 * Math.PI * ringRadius;

  useEffect(() => {
    if (activeIdx >= count && count > 0) setActiveIdx(0);
  }, [count, activeIdx]);

  useEffect(() => {
    const el = stageRef.current;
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
    elapsedRef.current = 0;
    if (ringRef.current) {
      ringRef.current.style.strokeDashoffset = String(ringCircumference);
    }
    if (prefersReducedMotion()) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      if (inViewRef.current && !draggingRef.current) {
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
  }, [activeIdx, cycleNonce, count, autoPlayMs, ringCircumference]);

  if (count === 0) return null;

  const isLight = theme.mode === 'light';

  function goTo(targetIdx: number, manual = false) {
    if (manual) onManualSwipe?.();
    elapsedRef.current = 0;
    setActiveIdx(((targetIdx % count) + count) % count);
    setCycleNonce((n) => n + 1);
  }

  return (
    <div
      ref={stageRef}
      className="relative w-full space-y-2.5 overflow-x-clip"
      data-testid="linkhub-stack-3d"
    >
      {/* Palco 3D com perspectiva e recorte lateral seguro */}
      <div
        className="relative w-full h-[326px] flex items-center justify-center overflow-hidden touch-pan-y select-none"
        style={{
          perspective: '1100px',
          perspectiveOrigin: '50% 50%'
        }}
      >
        {/* Brilho ambiente discreto atrás do card central */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-[58%] h-[230px] rounded-full blur-3xl opacity-35"
          style={{
            background: `radial-gradient(circle, ${theme.accent} 0%, transparent 72%)`
          }}
        />

        <div
          className="relative w-full h-full flex items-center justify-center"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {items.map((item, idx) => {
            const offset = signedCircularOffset(idx, activeIdx, count);
            const absOffset = Math.abs(offset);
            const isCenter = offset === 0;
            const isVisible = absOffset <= 2;
            const media = resolveItemMedia(item);

            // Geometria calibrada para 390px–460px: 5 cards visíveis em profundidade Z-Axis sem cortar o principal
            const animateState = isCenter
              ? { x: '0%', rotateY: 0, scale: 1, z: 40, opacity: 1, filter: 'brightness(1)' }
              : absOffset === 1
              ? {
                  x: offset < 0 ? '-43%' : '43%',
                  rotateY: offset < 0 ? 22 : -22,
                  scale: 0.84,
                  z: -20,
                  opacity: 0.94,
                  filter: 'brightness(0.72)'
                }
              : absOffset === 2
              ? {
                  x: offset < 0 ? '-74%' : '74%',
                  rotateY: offset < 0 ? 34 : -34,
                  scale: 0.7,
                  z: -75,
                  opacity: 0.78,
                  filter: 'brightness(0.46)'
                }
              : {
                  x: offset < 0 ? '-95%' : '95%',
                  rotateY: offset < 0 ? 40 : -40,
                  scale: 0.6,
                  z: -120,
                  opacity: 0,
                  filter: 'brightness(0.35)'
                };

            const zIndex = isCenter ? 40 : absOffset === 1 ? 30 : absOffset === 2 ? 20 : 10;

            return (
              <motion.div
                key={item.id || idx}
                initial={false}
                animate={animateState}
                transition={{
                  type: 'spring',
                  stiffness: 240,
                  damping: 26,
                  mass: 0.95
                }}
                drag={isCenter && count > 1 ? 'x' : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.22}
                onDragStart={() => {
                  draggingRef.current = true;
                }}
                onDragEnd={(_, info) => {
                  draggingRef.current = false;
                  if (info.offset.x < -38 || info.velocity.x < -260) {
                    goTo(activeIdx + 1, true);
                  } else if (info.offset.x > 38 || info.velocity.x > 260) {
                    goTo(activeIdx - 1, true);
                  }
                }}
                onClick={() => {
                  if (!isCenter && isVisible) {
                    goTo(idx, true);
                  }
                }}
                data-stack-offset={offset}
                style={{
                  zIndex,
                  pointerEvents: isVisible ? 'auto' : 'none',
                  transformStyle: 'preserve-3d',
                  boxShadow: isCenter
                    ? `0 18px 38px rgba(0,0,0,0.48), 0 0 0 1px rgba(255,255,255,0.22), 0 0 28px -8px ${theme.accent}`
                    : '0 12px 24px rgba(0,0,0,0.34), 0 0 0 1px rgba(255,255,255,0.12)'
                }}
                className={`absolute w-[64%] max-w-[268px] h-[296px] rounded-[22px] overflow-hidden ${
                  isCenter ? 'cursor-grab active:cursor-grabbing' : isVisible ? 'cursor-pointer' : ''
                }`}
              >
                {media.src ? (
                  <LinkHubMedia
                    src={media.src}
                    poster={media.poster}
                    isVideo={media.isVideo}
                    active={isCenter}
                    alt={item.title || ''}
                    draggable={false}
                    style={buildFramedImageStyle(item)}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div
                    className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold uppercase tracking-wider text-white/40"
                    style={{ backgroundColor: '#18181B' }}
                  >
                    Sem foto
                  </div>
                )}

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(10,10,14,0.20) 0%, rgba(10,10,14,0.06) 38%, rgba(10,10,14,0.90) 100%)'
                  }}
                />

                {/* Topo: Badge + Timer Circular */}
                <div className="relative z-10 px-3.5 pt-3.5 flex items-center justify-between gap-2">
                  {item.badge ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-black/42 backdrop-blur-md border border-white/20 text-[9.5px] font-bold uppercase tracking-wider text-white truncate">
                      {item.badge}
                    </span>
                  ) : (
                    <span />
                  )}

                  {isCenter && count > 1 && (
                    <div
                      aria-label="Tempo restante para o próximo card"
                      className="w-7 h-7 rounded-full bg-black/38 backdrop-blur-md flex items-center justify-center shrink-0"
                    >
                      <svg viewBox="0 0 30 30" className="w-6 h-6 -rotate-90" aria-hidden="true">
                        <circle
                          cx="15"
                          cy="15"
                          r={ringRadius}
                          fill="none"
                          stroke="rgba(255,255,255,0.24)"
                          strokeWidth="2.2"
                        />
                        <circle
                          ref={ringRef}
                          cx="15"
                          cy="15"
                          r={ringRadius}
                          fill="none"
                          stroke={theme.accent}
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringCircumference}
                        />
                      </svg>
                    </div>
                  )}
                </div>

                {/* Base: Título, Subtítulo e Botão CTA */}
                <div className="absolute inset-x-0 bottom-0 z-10 p-3.5 space-y-2.5">
                  <div className="space-y-0.5">
                    <h3
                      className="text-[16px] font-bold text-white leading-tight line-clamp-2 drop-shadow-sm"
                      style={{ fontFamily: cardTitleFont }}
                    >
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-[11px] text-white/75 line-clamp-1">{item.subtitle}</p>
                    )}
                  </div>

                  {isCenter && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onItemClick(item);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full bg-white/14 hover:bg-white/24 backdrop-blur-md border border-white/28 text-white text-[11px] font-semibold transition-all active:scale-95"
                      style={{ fontFamily: buttonLabelFont }}
                    >
                      <span>{item.ctaLabel || 'Agendar agora'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Setas laterais flutuantes compactas */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(activeIdx - 1, true)}
              aria-label="Card anterior"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-50 w-8 h-8 rounded-full bg-black/50 hover:bg-black/72 backdrop-blur-md border border-white/18 text-white flex items-center justify-center transition-colors active:scale-95"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIdx + 1, true)}
              aria-label="Próximo card"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-50 w-8 h-8 rounded-full bg-black/50 hover:bg-black/72 backdrop-blur-md border border-white/18 text-white flex items-center justify-center transition-colors active:scale-95"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Indicadores discretos (bolinhas) */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5 px-4">
          {items.map((item, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={`stack-dot-${item.id || idx}`}
                type="button"
                aria-label={`Ver item ${idx + 1}`}
                onClick={() => goTo(idx, true)}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: active ? 18 : 6,
                  backgroundColor: active
                    ? theme.accent
                    : isLight
                    ? 'rgba(15,23,42,0.22)'
                    : 'rgba(255,255,255,0.24)'
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

/**
 * 04 | LÂMINAS DIAGONAIS — Kinetic Accordion (Lâminas Anguladas · Expansão Cinética)
 * Adaptado com precisão para mobile 390px–460px: até 5 lâminas paralelas com skew compensado
 * (fotos, vídeos e textos sempre retos e nítidos, expansão suave e zero overflow horizontal).
 */
export const DiagonalBladesCarousel: React.FC<AdvancedCarouselProps> = ({
  items,
  theme,
  cardTitleFont,
  buttonLabelFont,
  autoPlayMs = 5200,
  buildFramedImageStyle,
  onItemClick,
  onManualSwipe
}) => {
  const count = items.length;
  const [activeIdx, setActiveIdx] = useState(0);
  const [cycleNonce, setCycleNonce] = useState(0);

  const sectionRef = useRef<HTMLDivElement | null>(null);
  const ringRef = useRef<SVGCircleElement | null>(null);
  const inViewRef = useRef(true);
  const elapsedRef = useRef(0);
  const touchStartXRef = useRef<number | null>(null);

  const ringRadius = 11;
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
    elapsedRef.current = 0;
    if (ringRef.current) {
      ringRef.current.style.strokeDashoffset = String(ringCircumference);
    }
    if (prefersReducedMotion()) return;

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      if (inViewRef.current) {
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
  }, [activeIdx, cycleNonce, count, autoPlayMs, ringCircumference]);

  // Exibe até 5 lâminas por vez mantendo a legibilidade impecável no mobile 390px
  const visibleItems = useMemo(() => {
    if (count <= 5) {
      return items.map((item, origIdx) => ({ item, origIdx }));
    }
    const start = Math.floor(activeIdx / 5) * 5;
    const slice: Array<{ item: any; origIdx: number }> = [];
    for (let i = 0; i < 5; i += 1) {
      const idx = (start + i) % count;
      slice.push({ item: items[idx], origIdx: idx });
    }
    return slice;
  }, [items, count, activeIdx]);

  if (count === 0) return null;

  const isLight = theme.mode === 'light';

  function goTo(targetIdx: number, manual = false) {
    if (manual) onManualSwipe?.();
    elapsedRef.current = 0;
    setActiveIdx(((targetIdx % count) + count) % count);
    setCycleNonce((n) => n + 1);
  }

  return (
    <div
      ref={sectionRef}
      className="relative w-full space-y-2.5 overflow-x-clip"
      data-testid="linkhub-diagonal-blades"
    >
      <div
        className="relative px-4"
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null) return;
          const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(delta) > 36) {
            goTo(delta < 0 ? activeIdx + 1 : activeIdx - 1, true);
          }
        }}
      >
        {/* Faixa de lâminas inclinadas com respiro lateral para não cortar pontas anguladas */}
        <div className="flex items-stretch gap-1.5 h-[304px] w-full px-1.5">
          {visibleItems.map(({ item, origIdx }) => {
            const isActive = origIdx === activeIdx;
            const media = resolveItemMedia(item);
            const shortLabel = deriveShortBladeLabel(item);

            return (
              <button
                key={item.id || origIdx}
                type="button"
                aria-expanded={isActive}
                data-blade-index={origIdx}
                data-blade-active={isActive ? 'true' : 'false'}
                onClick={() => {
                  if (!isActive) {
                    goTo(origIdx, true);
                    return;
                  }
                  onItemClick(item);
                }}
                style={{
                  flex: isActive ? '6.2 1 0%' : '1 1 0%',
                  minWidth: isActive ? '196px' : '30px',
                  transform: 'skewX(-5.5deg)',
                  transition:
                    'flex 500ms cubic-bezier(0.22, 1, 0.36, 1), border-color 300ms ease, box-shadow 300ms ease',
                  borderColor: isActive ? theme.accent : 'rgba(255,255,255,0.16)',
                  boxShadow: isActive ? `0 12px 26px -8px ${theme.accent}` : 'none'
                }}
                className="relative h-full rounded-[14px] overflow-hidden border text-left select-none focus:outline-none"
              >
                {/* Wrapper interno com contra-skew para manter fotos/vídeos 100% retos */}
                <div
                  className="absolute inset-y-0 -inset-x-[18%]"
                  style={{ transform: 'skewX(5.5deg)' }}
                >
                  {media.src ? (
                    <LinkHubMedia
                      src={media.src}
                      poster={media.poster}
                      isVideo={media.isVideo}
                      active={isActive}
                      alt={item.title || shortLabel}
                      draggable={false}
                      style={{
                        ...buildFramedImageStyle(item),
                        filter: isActive ? 'brightness(0.95)' : 'brightness(0.46) saturate(0.75)',
                        transition: 'filter 420ms ease'
                      }}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div
                      className="w-full h-full"
                      style={{ backgroundColor: '#18181B' }}
                    />
                  )}
                </div>

                {/* Scrim gradiente para contraste alto de leitura */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: isActive
                      ? 'linear-gradient(180deg, rgba(8,8,12,0.18) 0%, rgba(8,8,12,0.08) 38%, rgba(8,8,12,0.92) 100%)'
                      : 'linear-gradient(180deg, rgba(8,8,12,0.35) 0%, rgba(8,8,12,0.72) 100%)'
                  }}
                />

                {/* CONTEÚDO DO ESTADO EXPANDIDO */}
                <div
                  className="absolute inset-0 py-3.5 px-4 flex flex-col justify-between transition-opacity duration-300"
                  style={{
                    transform: 'skewX(5.5deg)',
                    opacity: isActive ? 1 : 0,
                    pointerEvents: isActive ? 'auto' : 'none'
                  }}
                >
                  <div className="flex items-center justify-between gap-2 pl-1.5">
                    {item.badge ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-md border border-white/22 text-[9px] font-bold uppercase tracking-wider text-white whitespace-nowrap shrink-0">
                        {item.badge}
                      </span>
                    ) : (
                      <span />
                    )}

                    {count > 1 && (
                      <div className="w-6 h-6 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 28 28" className="w-5 h-5 -rotate-90" aria-hidden="true">
                          <circle
                            cx="14"
                            cy="14"
                            r={ringRadius}
                            fill="none"
                            stroke="rgba(255,255,255,0.25)"
                            strokeWidth="2.2"
                          />
                          <circle
                            ref={ringRef}
                            cx="14"
                            cy="14"
                            r={ringRadius}
                            fill="none"
                            stroke={theme.accent}
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringCircumference}
                          />
                        </svg>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pr-1">
                    <div className="space-y-0.5">
                      <h3
                        className="text-[15.5px] font-bold text-white leading-tight line-clamp-2 drop-shadow-sm"
                        style={{ fontFamily: cardTitleFont }}
                      >
                        {item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="text-[10.5px] text-white/75 line-clamp-1">{item.subtitle}</p>
                      )}
                    </div>

                    <span
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-white text-[#0A0A0B] text-[10.5px] font-bold shadow-md"
                      style={{ fontFamily: buttonLabelFont }}
                    >
                      <span>{item.ctaLabel || 'Agendar agora'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* CONTEÚDO DO ESTADO RECOLHIDO (acompanha o eixo da lâmina inclinada — sem corte nos pontos!) */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-end pb-4 gap-2 transition-opacity duration-200"
                  style={{
                    opacity: isActive ? 0 : 1,
                    pointerEvents: 'none'
                  }}
                >
                  <span
                    className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/95 drop-shadow-sm whitespace-nowrap"
                    style={{
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                      fontFamily: cardTitleFont
                    }}
                  >
                    {shortLabel}
                  </span>
                  <span className="flex flex-col gap-[3px]" aria-hidden="true">
                    <span className="w-1 h-1 rounded-full bg-white/80" />
                    <span className="w-1 h-1 rounded-full bg-white/50" />
                    <span
                      className="w-1 h-1 rounded-full"
                      style={{ backgroundColor: theme.accent }}
                    />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Botões laterais discretos */}
        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(activeIdx - 1, true)}
              aria-label="Lâmina anterior"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/58 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-95 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIdx + 1, true)}
              aria-label="Próxima lâmina"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/58 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-95 transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Indicadores */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5 px-4">
          {items.map((item, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={`blade-dot-${item.id || idx}`}
                type="button"
                aria-label={`Ver lâmina ${idx + 1}`}
                onClick={() => goTo(idx, true)}
                className="h-1.5 rounded-full transition-all duration-300"
                style={{
                  width: active ? 18 : 6,
                  backgroundColor: active
                    ? theme.accent
                    : isLight
                    ? 'rgba(15,23,42,0.22)'
                    : 'rgba(255,255,255,0.24)'
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};
