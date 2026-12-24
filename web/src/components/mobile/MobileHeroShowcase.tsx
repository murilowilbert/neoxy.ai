import React from 'react';
import type { DriftWallItem } from '../reactbits/DriftWall';

export interface MobileHeroShowcaseProps {
  items: DriftWallItem[];
}

/**
 * Vitrine Hero Mobile-First em Dual-Row Marquee Ribbon (estilo Apple / Linear / Stripe).
 * 100% animada via CSS keyframes (GPU compositor nativo, zero loop JS rAF, consumo mínimo de bateria)
 * com fade lateral suave (mask-image) para nunca exibir bordas cortadas no celular.
 */
export const MobileHeroShowcase: React.FC<MobileHeroShowcaseProps> = ({ items }) => {
  if (!items || items.length === 0) return null;

  const midpoint = Math.ceil(items.length / 2);
  const topRow = items.slice(0, midpoint);
  const bottomRow = items.slice(midpoint).length > 0 ? items.slice(midpoint) : items;

  const renderTile = (item: DriftWallItem, key: string) => (
    <div
      key={key}
      className="relative w-[212px] h-[126px] rounded-[18px] overflow-hidden shrink-0 bg-[#101013] border border-[var(--nx-border-strong)] shadow-[0_8px_22px_rgba(0,0,0,0.12)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.48)]"
    >
      <img
        src={item.image}
        alt={item.title ? `Tela do sistema NEO: ${item.title}` : 'Interface da plataforma NEO'}
        width={212}
        height={126}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(9, 9, 11, 0.14) 0%, rgba(9, 9, 11, 0.08) 38%, rgba(9, 9, 11, 0.88) 100%)'
        }}
      />
      <div className="relative z-10 h-full p-2.5 flex flex-col justify-between">
        <div className="flex items-center">
          {item.badge && (
            <span className="px-2 py-0.5 rounded-full bg-black/48 backdrop-blur-sm border border-white/15 text-[9.5px] font-semibold text-[#D4FF00] tracking-wide">
              {item.badge}
            </span>
          )}
        </div>
        <div className="min-w-0">
          {item.title && (
            <div className="text-[12.5px] font-bold text-white leading-tight truncate drop-shadow-sm">
              {item.title}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-testid="mobile-hero-showcase"
      className="relative -mx-6 w-[calc(100%+3rem)] py-2 space-y-3 overflow-hidden select-none"
      style={{
        WebkitMaskImage:
          'linear-gradient(90deg, transparent 0%, #000 9%, #000 91%, transparent 100%)',
        maskImage:
          'linear-gradient(90deg, transparent 0%, #000 9%, #000 91%, transparent 100%)'
      }}
    >
      {/* Faixa 1 — desliza suavemente para a esquerda */}
      <div className="nx-marquee-track nx-marquee-track--left">
        {[...topRow, ...topRow].map((item, idx) => renderTile(item, `top-${idx}`))}
      </div>

      {/* Faixa 2 — desliza em contra-movimento para a direita */}
      <div className="nx-marquee-track nx-marquee-track--right">
        {[...bottomRow, ...bottomRow].map((item, idx) => renderTile(item, `bot-${idx}`))}
      </div>
    </div>
  );
};

export default MobileHeroShowcase;
