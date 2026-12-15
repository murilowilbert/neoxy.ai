import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { BENTO_GRADIENTS } from './bentoCardTheme';
import { useBentoInView } from './useBentoVisibility';

const INSIGHT_SLIDES = [
  {
    id: 'opportunity',
    title: 'Oportunidade',
    body: '14 clientes pediram este serviço esta semana',
    cta: 'Ver mensagens',
    photo:
      'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=240&q=80'
  },
  {
    id: 'top-seller',
    title: 'Mais vendido',
    body: 'Combo destaque cresceu +42% nos últimos 7 dias',
    cta: 'Ver ranking',
    photo:
      'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=240&q=80'
  },
  {
    id: 'peak-clicks',
    title: 'Pico na Bio',
    body: '318 cliques hoje na página de links às 19h',
    cta: 'Ver cliques',
    photo:
      'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=240&q=80'
  }
] as const;

/**
 * Card 4 — Insights (#FCE078)
 * Pilha em leque de 3 papéis reais com foto à esquerda, alternando em deck-loop estilo Desentupidora Guri.
 */
export const BentoInsightsCard: React.FC = () => {
  const cardRef = useRef<HTMLDivElement>(null);
  const inView = useBentoInView(cardRef);
  const [frontIdx, setFrontIdx] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const id = window.setInterval(() => {
      setFrontIdx((prev) => (prev + 1) % INSIGHT_SLIDES.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [inView]);

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.55, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
      style={{ background: BENTO_GRADIENTS.insights }}
      className="nx-bento-lit relative md:col-span-3 rounded-3xl p-5 flex flex-col justify-between gap-4 overflow-hidden min-h-[248px] text-[#0A0A0B]"
    >
      {/* Pilha em leque de papéis (3 camadas empilhadas alternando em deck) */}
      <div
        className="relative h-[132px] mt-1 -mx-1.5 sm:-mx-2 select-none cursor-pointer"
        onClick={() => setFrontIdx((prev) => (prev + 1) % INSIGHT_SLIDES.length)}
        role="button"
        tabIndex={0}
        aria-label="Alternar card de insight"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setFrontIdx((prev) => (prev + 1) % INSIGHT_SLIDES.length);
          }
        }}
      >
        {INSIGHT_SLIDES.map((slide, idx) => {
          const depth = (idx - frontIdx + INSIGHT_SLIDES.length) % INSIGHT_SLIDES.length;
          const isFront = depth === 0;
          const rotate = depth === 0 ? 0 : depth === 1 ? -4.5 : -9;
          const y = depth === 0 ? 0 : depth === 1 ? -8 : -16;
          const x = depth === 0 ? 0 : depth === 1 ? 5 : 10;
          const scale = depth === 0 ? 1 : depth === 1 ? 0.96 : 0.92;
          const zIndex = 30 - depth * 10;
          const opacity = depth === 0 ? 1 : depth === 1 ? 0.92 : 0.78;

          return (
            <motion.div
              key={slide.id}
              animate={{
                rotate,
                y,
                x,
                scale,
                opacity
              }}
              transition={{
                type: 'spring',
                stiffness: 260,
                damping: 24,
                mass: 0.85
              }}
              style={{ zIndex, transformOrigin: 'center bottom' }}
              className={`absolute inset-x-0 bottom-0 h-[116px] rounded-[20px] bg-white border border-black/8 p-3 flex items-stretch gap-3 ${
                isFront
                  ? 'shadow-[0_14px_28px_rgba(10,10,11,0.14)]'
                  : 'shadow-[0_6px_14px_rgba(10,10,11,0.08)]'
              }`}
            >
              {/* Foto real quadrada à esquerda (fiel à referência) */}
              <div className="w-[90px] h-full rounded-[14px] overflow-hidden bg-zinc-100 shrink-0">
                <img
                  src={slide.photo}
                  alt={slide.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>

              {/* Conteúdo + Botão escuro à direita */}
              <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
                <div className="min-w-0">
                  <div className="text-[13px] font-extrabold text-[#0A0A0B] leading-tight truncate">
                    {slide.title}
                  </div>
                  <p className="text-[11px] text-zinc-600 leading-snug line-clamp-2 mt-0.5 font-medium">
                    {slide.body}
                  </p>
                </div>

                <div className="flex justify-end">
                  <span className="px-3 py-1.5 rounded-full bg-[#0A0A0B] text-white text-[10px] font-bold leading-none">
                    {slide.cta}
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Título e subtítulo persuasivos */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.45, delay: 0.2 }}
        className="space-y-1.5"
      >
        <h3 className="text-[24px] sm:text-[26px] font-bold tracking-tight leading-tight">
          Insights
        </h3>
        <p className="text-[12.5px] sm:text-[13px] text-[#0A0A0B]/78 leading-snug font-medium">
          Enxergue demandas ocultas, cliques e vendas em tempo real para lucrar mais.
        </p>
      </motion.div>
    </motion.div>
  );
};

export default BentoInsightsCard;
