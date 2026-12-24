import React from 'react';
import { motion } from 'motion/react';
import NeoxyLogo from '../NeoxyLogo';
import { BentoAutomationCard } from './BentoAutomationCard';
import { BentoAgendaCard } from './BentoAgendaCard';
import { BentoInsightsCard } from './BentoInsightsCard';
import {
  BentoCustomizationCard,
  BentoInteractivePagesCard
} from './BentoCustomizationBridge';
import { BentoRemindersCard } from './BentoRemindersCard';
import { BentoLandingPageCard } from './BentoLandingPageCard';
import { BentoNeoBrandCard, BentoSpeedCard } from './BentoBrandAndSpeedCards';
import { BentoModularCard, BentoNichesCard } from './BentoNichesAndModularCards';

/**
 * Nova Seção Bento Grid Interativa da NEO (11 cards assimétricos + cenas Three.js + Motion).
 * Renderiza cenas 3D sob demanda via IntersectionObserver e usa fallbacks CSS 60fps no mobile.
 */
export const NeoBentoGridSection: React.FC = () => {
  return (
    <section
      id="como-funciona"
      data-testid="neo-bento-grid-section"
      className="scroll-mt-24 border-t border-[var(--nx-border)] bg-[var(--nx-bg)] overflow-x-clip"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
        {/* Cabeçalho limpo editorial */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-2xl mb-10 sm:mb-14 space-y-2.5"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)]">
            <NeoxyLogo variant="cube" height={14} />
            <span>Tudo o que a NEO entrega</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[var(--nx-text)] leading-[1.1]">
            Design, automação e IA trabalhando juntos para escalar suas vendas.
          </h2>
          <p className="text-sm sm:text-base text-[var(--nx-muted)] leading-relaxed max-w-2xl">
            A NEO reúne atendimento automatizado por IA no WhatsApp, agenda inteligente, vendas com orçamento em PDF e PIX, cobranças e páginas web no mesmo painel.
          </p>
        </motion.div>

        {/* BENTO GRID ASSIMÉTRICO (11 CARDS · 12 COLUNAS DESKTOP · 1 COLUNA MOBILE) */}
        <div className="space-y-4">
          {/* BLOCO SUPERIOR: Cards 1, 2, 3, 4, 5 e 6 (com sobreposição 3D do Card 1 e ponte dos 3 iPhones entre Cards 5 e 3) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch overflow-visible">
            <BentoAutomationCard />
            <BentoAgendaCard />
            <BentoInteractivePagesCard />
            <BentoInsightsCard />
            <BentoCustomizationCard />
            <BentoRemindersCard />
          </div>

          {/* BLOCO INTERMEDIÁRIO: Card 7 (Landing Page 3D), Card 8 (NEO Central #C6F826) e Card 9 (Nichos Marquee) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch overflow-visible">
            <BentoLandingPageCard />
            <BentoNeoBrandCard />
            <BentoNichesCard />
          </div>

          {/* BLOCO BASE: Card 10 (Plataforma Modular Duplo Marquee) e Card 11 (Velocidade 0,9s) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
            <BentoModularCard />
            <BentoSpeedCard />
          </div>
        </div>
      </div>
    </section>
  );
};

export default NeoBentoGridSection;
