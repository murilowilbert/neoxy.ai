import React, { useCallback, useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, type PanInfo } from 'motion/react';

interface ElasticCarouselProps {
  children: React.ReactNode;
  /** Classes do grid no desktop (ex: "grid grid-cols-1 md:grid-cols-3 gap-6") */
  desktopClassName?: string;
  /** Largura de cada item no carrossel mobile (padrão: "w-[84%] sm:w-[70%]") */
  itemClassName?: string;
  /** Espaço em pixels entre os cards no carrossel mobile */
  gap?: number;
  /** Exibir bolinhas indicadoras abaixo no mobile */
  showDots?: boolean;
  /** Tema das bolinhas (para fundos escuros como #planos) */
  darkSurface?: boolean;
  /** Se true (padrão), vira carrossel no mobile (< md) e grid no desktop (md+) */
  mobileOnly?: boolean;
  /** Identificador opcional para testes */
  testId?: string;
  /** Rótulo acessível da lista */
  ariaLabel?: string;
}

/**
 * Carrossel horizontal touch-first com física real de resistência elástica estilo Apple iOS
 * (rubber-band overscroll nos extremos + snap suave por velocidade + indicador visual de limite).
 */
export const ElasticCarousel: React.FC<ElasticCarouselProps> = ({
  children,
  desktopClassName = 'grid grid-cols-1 md:grid-cols-3 gap-6',
  itemClassName = 'w-[84%] sm:w-[68%]',
  gap = 14,
  showDots = true,
  darkSurface = false,
  mobileOnly = true,
  testId,
  ariaLabel = 'Carrossel deslizável'
}) => {
  const items = React.Children.toArray(children).filter(Boolean);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const x = useMotionValue(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [bounds, setBounds] = useState({ minX: 0, itemStep: 280 });
  const [edgePull, setEdgePull] = useState<{ side: 'start' | 'end' | null; strength: number }>({
    side: null,
    strength: 0
  });

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const tr = trackRef.current;
    if (!vp || !tr) return;

    const vpWidth = vp.clientWidth;
    const trWidth = tr.scrollWidth;
    const firstChild = tr.children[0] as HTMLElement | undefined;
    const step = firstChild ? firstChild.offsetWidth + gap : Math.max(240, vpWidth * 0.84);
    const minX = Math.min(0, vpWidth - trWidth);

    setBounds({ minX, itemStep: step });

    const currentX = x.get();
    if (currentX < minX) {
      x.set(minX);
    } else if (currentX > 0) {
      x.set(0);
    }
  }, [gap, x]);

  useEffect(() => {
    measure();
    const ro = new ResizeObserver(measure);
    if (viewportRef.current) ro.observe(viewportRef.current);
    if (trackRef.current) ro.observe(trackRef.current);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, items.length]);

  const snapTo = useCallback(
    (index: number) => {
      const clampedIdx = Math.max(0, Math.min(items.length - 1, index));
      const rawTarget = -(clampedIdx * bounds.itemStep);
      const target = Math.max(bounds.minX, Math.min(0, rawTarget));
      setActiveIndex(clampedIdx);
      animate(x, target, {
        type: 'spring',
        stiffness: 340,
        damping: 34,
        mass: 0.75
      });
    },
    [bounds.itemStep, bounds.minX, items.length, x]
  );

  const handleDrag = useCallback(() => {
    const current = x.get();
    if (current > 6) {
      setEdgePull({ side: 'start', strength: Math.min(1, current / 72) });
    } else if (current < bounds.minX - 6) {
      setEdgePull({ side: 'end', strength: Math.min(1, (bounds.minX - current) / 72) });
    } else if (edgePull.side !== null) {
      setEdgePull({ side: null, strength: 0 });
    }
  }, [bounds.minX, edgePull.side, x]);

  const handleDragEnd = useCallback(
    (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      setEdgePull({ side: null, strength: 0 });
      const current = x.get();

      // Se puxou além dos extremos, rebote iOS elástico direto para o limite
      if (current > 0) {
        snapTo(0);
        return;
      }
      if (current < bounds.minX) {
        snapTo(items.length - 1);
        return;
      }

      // Projeção por velocidade estilo UIScrollView iOS
      const projected = current + info.velocity.x * 0.16;
      const clampedProjected = Math.max(bounds.minX, Math.min(0, projected));
      const nearest = Math.round(-clampedProjected / Math.max(1, bounds.itemStep));
      snapTo(nearest);
    },
    [bounds.itemStep, bounds.minX, items.length, snapTo, x]
  );

  if (items.length === 0) return null;

  const carouselNode = (
    <div
      data-testid={testId}
      aria-label={ariaLabel}
      className={mobileOnly ? 'md:hidden relative select-none' : 'relative select-none'}
    >
      {/* Feedback visual elástico estilo Apple quando o usuário atinge o início/fim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-2 left-0 w-7 z-20 rounded-r-full transition-opacity duration-150"
        style={{
          opacity: edgePull.side === 'start' ? edgePull.strength * 0.85 : 0,
          background:
            'radial-gradient(ellipse at 0% 50%, rgba(212, 255, 0, 0.55) 0%, rgba(212, 255, 0, 0.12) 55%, transparent 100%)'
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-2 right-0 w-7 z-20 rounded-l-full transition-opacity duration-150"
        style={{
          opacity: edgePull.side === 'end' ? edgePull.strength * 0.85 : 0,
          background:
            'radial-gradient(ellipse at 100% 50%, rgba(212, 255, 0, 0.55) 0%, rgba(212, 255, 0, 0.12) 55%, transparent 100%)'
        }}
      />

      <div ref={viewportRef} className="overflow-hidden touch-pan-y -mx-1 px-1 py-1">
        <motion.div
          ref={trackRef}
          drag="x"
          dragConstraints={{ left: bounds.minX, right: 0 }}
          dragElastic={0.24}
          dragMomentum={false}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          style={{ x, gap: `${gap}px` }}
          className="flex items-stretch cursor-grab active:cursor-grabbing will-change-transform"
        >
          {items.map((child, idx) => (
            <div key={idx} className={`${itemClassName} shrink-0 flex flex-col [&>*]:flex-1`}>
              {child}
            </div>
          ))}
        </motion.div>
      </div>

      {/* Indicadores de progresso minimalistas com toque direto */}
      {showDots && items.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-3.5" role="tablist">
          {items.map((_, idx) => {
            const isActive = idx === activeIndex;
            return (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Ir para cartão ${idx + 1}`}
                onClick={() => snapTo(idx)}
                className="p-1.5 -m-1 focus:outline-none"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${
                    isActive
                      ? darkSurface
                        ? 'w-6 bg-[#D4FF00]'
                        : 'w-6 bg-[#0E0E10] dark:bg-[#D4FF00]'
                      : darkSurface
                      ? 'w-1.5 bg-white/25'
                      : 'w-1.5 bg-[var(--nx-border-strong)]'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (!mobileOnly) return carouselNode;

  return (
    <>
      {carouselNode}
      <div className={`hidden md:grid ${desktopClassName}`}>{children}</div>
    </>
  );
};

export default ElasticCarousel;
