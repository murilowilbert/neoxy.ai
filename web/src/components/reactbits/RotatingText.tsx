import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export interface RotatingTextProps {
  texts: string[];
  rotationInterval?: number;
  staggerDuration?: number;
  className?: string;
  charClassName?: string;
  pillClassName?: string;
}

export const RotatingText: React.FC<RotatingTextProps> = ({
  texts,
  rotationInterval = 2600,
  staggerDuration = 0.024,
  className = '',
  charClassName = '',
  pillClassName = ''
}) => {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  const measureRef = useRef<HTMLSpanElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);

  useEffect(() => {
    setIndex(0);
  }, [texts]);

  useEffect(() => {
    if (reduced || texts.length <= 1) return undefined;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % texts.length);
    }, rotationInterval);
    return () => window.clearInterval(id);
  }, [texts.length, rotationInterval, reduced]);

  const current = texts[index] ?? texts[0] ?? '';
  const chars = Array.from(current);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const nextW = Math.ceil(el.getBoundingClientRect().width);
    if (nextW > 0) setMeasuredWidth(nextW);
  }, [current, pillClassName, className]);

  useEffect(() => {
    const el = measureRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const nextW = Math.ceil(el.getBoundingClientRect().width);
      if (nextW > 0) setMeasuredWidth(nextW);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <span className="relative inline-flex items-center align-baseline max-w-full">
      {/* Medidor invisível com as mesmas classes de fonte/padding para animar a largura com ease-in-out real */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className={`invisible pointer-events-none select-none fixed top-[-9999px] left-[-9999px] whitespace-nowrap inline-flex items-center ${pillClassName} ${className}`}
      >
        {current}
      </span>

      <motion.span
        animate={measuredWidth !== null ? { width: measuredWidth } : undefined}
        transition={
          reduced
            ? { duration: 0 }
            : {
                duration: 0.44,
                ease: [0.42, 0, 0.58, 1]
              }
        }
        className={`inline-flex items-center justify-center relative overflow-hidden align-baseline will-change-[width] ${pillClassName} ${className}`}
        aria-live="polite"
      >
        <span className="sr-only">{current}</span>
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${current}-${index}`}
            className="inline-flex whitespace-nowrap"
            aria-hidden="true"
          >
            {chars.map((char, i) => (
              <span key={i} className="inline-flex overflow-hidden pb-[0.12em] -mb-[0.12em]">
                <motion.span
                  initial={reduced ? { opacity: 0 } : { y: '105%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  exit={reduced ? { opacity: 0 } : { y: '-110%', opacity: 0 }}
                  transition={{
                    type: 'spring',
                    damping: 26,
                    stiffness: 360,
                    delay: reduced ? 0 : i * staggerDuration
                  }}
                  className={`inline-block will-change-transform ${charClassName}`}
                >
                  {char === ' ' ? '\u00A0' : char}
                </motion.span>
              </span>
            ))}
          </motion.span>
        </AnimatePresence>
      </motion.span>
    </span>
  );
};

export default RotatingText;
