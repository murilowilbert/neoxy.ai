import React, { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import NeoxyLogo from '../NeoxyLogo';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView } from './useBentoVisibility';

/**
 * Card 8 — Card Central NEO (#C6F826 | Altura dos Cards 7 e 9)
 * Logo oficial da NEO centralizada em preto com inclinação e profundidade 3D reagindo ao mouse.
 */
export const BentoNeoBrandCard: React.FC = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);

  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [14, -14]), {
    stiffness: 220,
    damping: 22
  });
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-16, 16]), {
    stiffness: 220,
    damping: 22
  });
  const shadowX = useSpring(useTransform(mx, [-0.5, 0.5], [14, -14]), {
    stiffness: 220,
    damping: 22
  });
  const shadowY = useSpring(useTransform(my, [-0.5, 0.5], [14, -14]), {
    stiffness: 220,
    damping: 22
  });

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleMouseLeave() {
    mx.set(0);
    my.set(0);
  }

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={{ opacity: 0, scale: 0.96, y: 24 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.58, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.neoBrand, perspective: '1000px' }}
      className="nx-bento-lit relative md:col-span-7 md:row-span-2 rounded-3xl p-8 flex flex-col items-center justify-center overflow-hidden min-h-[260px] md:min-h-[480px] text-[#0A0A0B] select-none cursor-default z-10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 28% 20%, rgba(255,255,255,0.44) 0%, transparent 56%), radial-gradient(circle at 82% 86%, rgba(10,10,11,0.08) 0%, transparent 52%)'
        }}
      />

      <motion.div
        style={{
          rotateX,
          rotateY,
          transformStyle: 'preserve-3d'
        }}
        className="relative flex items-center justify-center"
      >
        <motion.div
          aria-hidden="true"
          style={{
            x: shadowX,
            y: shadowY,
            transform: 'translateZ(-24px)'
          }}
          className="absolute opacity-[0.14] blur-[6px] pointer-events-none"
        >
          <NeoxyLogo variant="lockup" height={58} tone="black" gap={20} />
        </motion.div>

        <div style={{ transform: 'translateZ(36px)' }} className="relative">
          <NeoxyLogo
            variant="lockup"
            height={58}
            tone="black"
            gap={20}
            className="scale-[0.78] sm:scale-100"
          />
        </div>
      </motion.div>
    </motion.div>
  );
};

/**
 * Card 11 — Velocidade 0,9s (#6AD9E0)
 * Contador animado até 0,9s ao entrar na viewport + marca d'água de raio + inclinação 3D ao mouse.
 */
export const BentoSpeedCard: React.FC = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(cardRef, '0px');
  const [displayTenths, setDisplayTenths] = useState(0);
  const hasAnimatedRef = useRef(false);

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rotateX = useSpring(useTransform(my, [-0.5, 0.5], [10, -10]), {
    stiffness: 220,
    damping: 22
  });
  const rotateY = useSpring(useTransform(mx, [-0.5, 0.5], [-12, 12]), {
    stiffness: 220,
    damping: 22
  });

  useEffect(() => {
    if (!inView || hasAnimatedRef.current) return;
    hasAnimatedRef.current = true;
    let frame = 0;
    const target = 9;
    const start = performance.now();
    const duration = 850;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayTenths(Math.round(eased * target));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView]);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    mx.set((e.clientX - rect.left) / rect.width - 0.5);
    my.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  function handleMouseLeave() {
    mx.set(0);
    my.set(0);
  }

  const formatted = `0,${displayTenths}s`;

  return (
    <motion.div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.speed, perspective: '900px' }}
      className="nx-bento-lit relative md:col-span-3 rounded-3xl p-6 flex flex-col justify-end overflow-hidden min-h-[248px] text-white select-none"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 180 240"
        fill="currentColor"
        className="pointer-events-none absolute -right-4 -top-4 w-[180px] h-[240px] text-white/[0.17]"
      >
        <path d="M108 6L18 134h66l-18 100L162 98H96L108 6z" />
      </svg>

      <motion.div
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="relative z-10 space-y-2"
      >
        <div
          style={{ transform: 'translateZ(26px)' }}
          className="text-[52px] sm:text-[58px] font-extrabold tracking-tight leading-none tabular-data text-white"
        >
          {formatted}
        </div>
        <div style={{ transform: 'translateZ(14px)' }} className="space-y-0.5">
          <div className="text-[16px] font-bold text-white leading-tight">
            Respostas instantâneas
          </div>
          <p className="text-[12px] text-white/88 leading-snug font-medium">
            Atendimento imediato enquanto o cliente ainda está pronto para comprar.
          </p>
        </div>
      </motion.div>
    </motion.div>
  );
};
