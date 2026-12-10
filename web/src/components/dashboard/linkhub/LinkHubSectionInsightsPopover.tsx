import React from 'react';
import { BarChart3, BellRing, Copy, MousePointerClick, MoveHorizontal, Percent, X } from 'lucide-react';

export interface LinkHubSectionStat {
  blockId: string;
  clicks: number;
  swipes: number;
  copies: number;
  reminders: number;
  totalInteractions: number;
  uniqueVisitors: number;
  sectionCtrPct: number;
  itemsBreakdown: Array<{
    id: string;
    label: string;
    count: number;
    type: string;
  }>;
}

interface LinkHubSectionInsightsPopoverProps {
  title: string;
  blockType: string;
  days: number;
  stat?: LinkHubSectionStat | null;
  onClose: () => void;
}

/**
 * Cartão compacto de Insights por sessão exibido dentro do card do editor ao clicar em "Insights".
 */
export const LinkHubSectionInsightsPopover: React.FC<LinkHubSectionInsightsPopoverProps> = ({
  title,
  blockType,
  days,
  stat,
  onClose
}) => {
  const safe: LinkHubSectionStat = stat || {
    blockId: '',
    clicks: 0,
    swipes: 0,
    copies: 0,
    reminders: 0,
    totalInteractions: 0,
    uniqueVisitors: 0,
    sectionCtrPct: 0,
    itemsBreakdown: []
  };

  const isCarousel = blockType === 'hero_carousel' || blockType === 'bento_grid';
  const isCoupon = blockType === 'coupon_ticket';
  const isCountdown = blockType === 'countdown_banner';

  return (
    <div
      data-testid="linkhub-section-insights-panel"
      className="rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] p-3.5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <BarChart3 className="w-3.5 h-3.5 text-[var(--nx-volt-ink)] shrink-0" />
          <span className="text-xs font-bold text-[var(--nx-text)] truncate">
            Insights · {title}
          </span>
          <span className="text-[10px] font-semibold text-[var(--nx-subtle)] shrink-0">
            ({days}d)
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar insights da sessão"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* KPIs específicos do tipo da sessão */}
      <div className="grid grid-cols-3 gap-2">
        <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
            <MousePointerClick className="w-3 h-3" />
            <span>Cliques</span>
          </div>
          <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
            {safe.clicks}
          </div>
        </div>

        {isCarousel ? (
          <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
              <MoveHorizontal className="w-3 h-3" />
              <span>Deslizes</span>
            </div>
            <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
              {safe.swipes}
            </div>
          </div>
        ) : isCoupon ? (
          <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
              <Copy className="w-3 h-3" />
              <span>Cópias</span>
            </div>
            <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
              {safe.copies}
            </div>
          </div>
        ) : isCountdown ? (
          <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
              <BellRing className="w-3 h-3" />
              <span>Lembretes</span>
            </div>
            <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
              {safe.reminders}
            </div>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
            <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
              <span>Únicos</span>
            </div>
            <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
              {safe.uniqueVisitors}
            </div>
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-[var(--nx-muted)]">
            <Percent className="w-3 h-3" />
            <span>CTR</span>
          </div>
          <div className="text-base font-bold text-[var(--nx-text)] tabular-data mt-0.5">
            {safe.sectionCtrPct}%
          </div>
        </div>
      </div>

      {/* Ranking interno por item da sessão */}
      {safe.itemsBreakdown.length > 0 ? (
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-semibold text-[var(--nx-muted)]">
            Desempenho por item desta sessão
          </div>
          <div className="space-y-1">
            {safe.itemsBreakdown.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[11px]"
              >
                <span className="font-medium text-[var(--nx-text)] truncate">{item.label}</span>
                <span className="font-bold text-[var(--nx-text)] tabular-data shrink-0">
                  {item.count}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-[var(--nx-subtle)]">
          Ainda não há interações registradas nesta sessão nos últimos {days} dias.
        </p>
      )}
    </div>
  );
};

export default LinkHubSectionInsightsPopover;
