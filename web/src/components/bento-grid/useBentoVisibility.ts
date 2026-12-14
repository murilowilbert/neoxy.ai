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
