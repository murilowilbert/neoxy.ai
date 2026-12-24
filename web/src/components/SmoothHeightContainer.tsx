import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface SmoothHeightContainerProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  durationMs?: number;
}

/**
 * Container reutilizável que anima suavemente mudanças de altura ao alternar abas/chips
 * em modais e painéis (evitando "saltos" bruscos de tamanho).
 *
 * - Não anima no primeiro paint (sem efeito de crescer do zero ao abrir).
 * - Ativa `overflow: hidden` apenas durante a transição para nunca cortar dropdowns/popovers.
 * - Respeita `prefers-reduced-motion`.
 */
export const SmoothHeightContainer: React.FC<SmoothHeightContainerProps> = ({
  children,
  className = '',
  innerClassName = '',
  durationMs = 240
}) => {
  const innerRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | 'auto'>('auto');
  const [animating, setAnimating] = useState(false);
  const hasInitializedRef = useRef(false);
  const lastHeightRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const initial = Math.ceil(el.getBoundingClientRect().height);
    if (initial > 0) {
      lastHeightRef.current = initial;
      setHeight(initial);
    }
    const raf = window.requestAnimationFrame(() => {
      hasInitializedRef.current = true;
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    const el = innerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const next = Math.ceil(entry.contentRect.height);
      if (next <= 0) return;

      const prev = lastHeightRef.current;
      lastHeightRef.current = next;

      if (!hasInitializedRef.current || prev === null || Math.abs(next - prev) < 2) {
        setHeight(next);
        return;
      }

      if (!reducedMotion) {
        setAnimating(true);
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          setAnimating(false);
        }, durationMs + 30);
      }
      setHeight(next);
    });

    ro.observe(el);
    return () => {
      ro.disconnect();
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [durationMs, reducedMotion]);

  return (
    <div
      className={className}
      style={{
        height: height === 'auto' ? 'auto' : `${height}px`,
        overflow: animating ? 'hidden' : 'visible',
        transition:
          hasInitializedRef.current && !reducedMotion
            ? `height ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
            : undefined
      }}
      onTransitionEnd={(e) => {
        if (e.propertyName === 'height') {
          setAnimating(false);
        }
      }}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </div>
  );
};

export default SmoothHeightContainer;
