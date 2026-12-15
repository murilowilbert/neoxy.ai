import { useEffect, useState, type RefObject } from 'react';

/**
 * Monitora visibilidade de um container via IntersectionObserver
 * para montar/animar cenas Three.js apenas enquanto estiverem visíveis na viewport.
 */
export function useBentoInView(
  ref: RefObject<HTMLElement | null>,
  rootMargin = '140px 0px'
): boolean {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin, threshold: 0.01 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, rootMargin]);

  return inView;
}

/**
 * Gerencia o ciclo de vida de Canvas Three.js no Bento Grid:
 * - `hasMounted` ativa uma única vez ao se aproximar da tela (sem destruir/recompilar shaders no scroll).
 * - `inView` pausa `frameloop` e timers fora da viewport para zero uso ocioso de GPU/CPU.
 */
export function useBentoCanvasLifecycle(
  ref: RefObject<HTMLElement | null>,
  mountMargin = '280px 0px',
  activeMargin = '120px 0px'
): { hasMounted: boolean; inView: boolean } {
  const [hasMounted, setHasMounted] = useState(false);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setHasMounted(true);
      setInView(true);
      return;
    }

    const mountObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setHasMounted(true);
          mountObserver.disconnect();
        }
      },
      { rootMargin: mountMargin, threshold: 0.01 }
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { rootMargin: activeMargin, threshold: 0.01 }
    );

    mountObserver.observe(el);
    activeObserver.observe(el);

    return () => {
      mountObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [ref, mountMargin, activeMargin]);

  return { hasMounted, inView };
}

/**
 * Detecta viewport mobile (< 768px) para usar fallbacks 3D leves em CSS
 * garantindo 60 FPS e baixo aquecimento em smartphones.
 */
export function useIsBentoMobile(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  return isMobile;
}
