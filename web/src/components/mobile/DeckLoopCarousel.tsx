import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

export interface DeckLoopCarouselRenderContext {
  isCenter: boolean;
  slot: 'center' | 'prev' | 'next' | 'hidden';
  /** Anel circular de progresso 60fps para encaixar no canto superior direito do card ativo */
  timerRing: React.ReactNode;
  /** Verdadeiro enquanto o usuário arrasta — evita disparo acidental de clique */
  isDragging: () => boolean;
}

export interface DeckLoopCarouselProps<T> {
  items: T[];
  getKey: (item: T, index: number) => string | number;
  renderDesktopItem: (item: T, index: number) => React.ReactNode;
  renderMobileItem: (item: T, index: number, ctx: DeckLoopCarouselRenderContext) => React.ReactNode;
  desktopClassName?: string;
  cardHeightClass?: string;
  stageHeightClass?: string;
  autoPlayMs?: number;
  ariaLabel?: string;
  testId?: string;
}

/**
 * Carrossel 3D em Deck com Loop Infinito (mobile < md) + Grid estruturado (desktop md+).
 * Espelha o mesmo sistema de profundidade, física spring e timer circular 60fps do agregador NEO.
 */
export function DeckLoopCarousel<T>({
  items,
  getKey,
  renderDesktopItem,
  renderMobileItem,
  desktopClassName = 'grid-cols-1 md:grid-cols-3 gap-6',
  cardHeightClass = 'h-[416px]',
  stageHeightClass = 'h-[462px]',
  autoPlayMs = 5200,
  ariaLabel = 'Carrossel de destaques',
  testId = 'deck-loop-carousel'
}: DeckLoopCarouselProps<T>) {
  const count = items.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [isVisible, setIsVisible] = useState(false);
  const pausedRef = useRef(false);
  const draggingRef = useRef(false);
  const elapsedRef = useRef(0);
  const ringRef = useRef<SVGCircleElement | null>(null);

  const ringRadius = 13.5;
  const ringCircumference = 2 * Math.PI * ringRadius;

  useEffect(() => {
    if (activeIdx >= count && count > 0) setActiveIdx(0);
  }, [count, activeIdx]);

  // Pausa o loop rAF automaticamente quando o carrossel está fora da tela (economiza bateria no mobile)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setIsVisible(entries.some((e) => e.isIntersecting));
      },
      { threshold: 0.15 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Timer circular contínuo 60fps via rAF mutando apenas o strokeDashoffset (zero re-renders)
  useEffect(() => {
    if (count <= 1 || !isVisible) return;
    elapsedRef.current = 0;
    if (ringRef.current) {
      ringRef.current.style.strokeDashoffset = String(ringCircumference);
    }

    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      if (!pausedRef.current && !document.hidden) {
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
  }, [activeIdx, count, autoPlayMs, ringCircumference, isVisible]);

  if (count === 0) return null;

  const prevIdx = (activeIdx - 1 + count) % count;
  const nextIdx = (activeIdx + 1) % count;

  function goNext() {
    setActiveIdx((prev) => (prev + 1) % count);
  }

  function goPrev() {
    setActiveIdx((prev) => (prev - 1 + count) % count);
  }

  return (
    <div ref={rootRef} className="relative z-0 isolate" data-testid={testId} aria-label={ariaLabel}>
      {/* Desktop (md+): grade original preservada intacta */}
      <div className={`hidden md:grid ${desktopClassName}`}>
        {items.map((item, idx) => (
          <React.Fragment key={getKey(item, idx)}>{renderDesktopItem(item, idx)}</React.Fragment>
        ))}
      </div>

      {/* Mobile (< md): Deck 3D em loop com 3 cards visíveis, arraste fluido e timer circular */}
      <div className="md:hidden space-y-1.5 overflow-visible">
        <div
          className={`relative w-full ${stageHeightClass} py-5 flex items-center justify-center overflow-visible touch-pan-y select-none`}
          onMouseEnter={() => {
            pausedRef.current = true;
          }}
          onMouseLeave={() => {
            pausedRef.current = false;
          }}
        >
          {items.map((item, idx) => {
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

            // Alinhamento exato com a largura do container: w=86%, scale=0.88 -> x=±14.2% encosta em 0% e 100%
            const animateState =
              slot === 'center'
                ? { x: '0%', scale: 1, opacity: 1, filter: 'brightness(1)' }
                : slot === 'prev'
                ? { x: '-14.2%', scale: 0.88, opacity: 0.98, filter: 'brightness(0.96)' }
                : slot === 'next'
                ? { x: '14.2%', scale: 0.88, opacity: 0.98, filter: 'brightness(0.96)' }
                : { x: '0%', scale: 0.78, opacity: 0, filter: 'brightness(0.92)' };

            const timerRing =
              isCenter && count > 1 ? (
                <div
                  aria-label="Tempo restante para o próximo card"
                  data-testid={`${testId}-timer`}
                  className="w-8 h-8 rounded-full bg-black/45 backdrop-blur-md border border-white/15 flex items-center justify-center shrink-0"
                >
                  <svg viewBox="0 0 34 34" className="w-7 h-7 -rotate-90" aria-hidden="true">
                    <circle
                      cx="17"
                      cy="17"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth="1.8"
                    />
                    <circle
                      ref={ringRef}
                      cx="17"
                      cy="17"
                      r={ringRadius}
                      fill="none"
                      stroke="#D4FF00"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringCircumference}
                    />
                  </svg>
                </div>
              ) : null;

            return (
              <motion.div
                key={getKey(item, idx)}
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
                    goNext();
                  } else if (info.offset.x > 42 || info.velocity.x > 280) {
                    goPrev();
                  }
                  window.setTimeout(() => {
                    draggingRef.current = false;
                  }, 90);
                }}
                onClick={() => {
                  if (slot === 'prev') {
                    goPrev();
                  } else if (slot === 'next') {
                    goNext();
                  }
                }}
                style={{
                  zIndex: isCenter ? 30 : isSide ? 20 : 10,
                  pointerEvents: slot === 'hidden' ? 'none' : 'auto'
                }}
                data-deck-slot={slot}
                className={`absolute w-[86%] ${cardHeightClass} ${
                  isCenter ? 'cursor-grab active:cursor-grabbing' : isSide ? 'cursor-pointer' : ''
                }`}
              >
                {renderMobileItem(item, idx, {
                  isCenter,
                  slot,
                  timerRing,
                  isDragging: () => draggingRef.current
                })}
              </motion.div>
            );
          })}
        </div>

        {/* Indicadores discretos NEO */}
        {count > 1 && (
          <div
            className="flex items-center justify-center gap-1.5 pt-2"
            role="tablist"
            aria-label={`Navegação de ${ariaLabel}`}
          >
            {items.map((item, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={getKey(item, idx)}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Ir para card ${idx + 1} de ${count}`}
                  onClick={() => setActiveIdx(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 ease-out ${
                    active
                      ? 'w-5 bg-[var(--nx-text)] dark:bg-[#D4FF00]'
                      : 'w-1.5 bg-[var(--nx-border-strong)] hover:bg-[var(--nx-subtle)]'
                  }`}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default DeckLoopCarousel;
