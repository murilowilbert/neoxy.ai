import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Images,
  Layers,
  LayoutGrid,
  Link2,
  Palette,
  Plus,
  Share2,
  Tag,
  Timer,
  Trash2,
  X
} from 'lucide-react';
import {
  buildLinearGradient,
  createDefaultBlock,
  LINK_HUB_BLOCK_CATALOG,
  LINK_HUB_ICON_OPTIONS,
  LINK_HUB_PERK_ICONS,
  LINK_HUB_SOCIAL_OPTIONS,
  parseLinearGradient,
  type BentoLayoutVariant,
  type CountdownBannerVariant,
  type LinkHubBlockType
} from '../../../lib/linkHubPresets';
import { renderActionIcon } from '../../../pages/PublicLinkHubPage';
import { CustomDatePicker } from '../../CustomDatePicker';
import { CustomTimePicker } from '../../CustomTimePicker';
import { ImageFrameEditor } from './ImageFrameEditor';
import {
  LinkHubSectionInsightsPopover,
  type LinkHubSectionStat
} from './LinkHubSectionInsightsPopover';

interface LinkHubBlocksEditorProps {
  tenantSlug: string;
  brandLabel: string;
  blocks: any[];
  activeBlockId: string | null;
  sectionStats: Record<string, LinkHubSectionStat>;
  days: number;
  onSelectBlock: (blockId: string | null) => void;
  onChangeBlocks: (nextBlocks: any[]) => void;
  onNotify: (msg: string) => void;
}

function getBlockMeta(block: any): { icon: React.ReactNode; title: string; subtitle: string } {
  switch (block.type) {
    case 'hero_carousel':
      return {
        icon: <ImageIcon className="w-4 h-4" />,
        title: block.layout === 'minimal_logo' ? 'Topo Logo + Texto' : 'Capa Hero Carrossel',
        subtitle:
          block.layout === 'minimal_logo'
            ? 'Logo limpa + texto simples'
            : `${Array.isArray(block.slides) ? block.slides.length : 0} slides · ${
                block.layout === 'inset_card' ? 'Card com margem' : 'Tela cheia'
              }`
      };
    case 'coupon_ticket':
      return {
        icon: <Tag className="w-4 h-4" />,
        title: `Cupom · ${block.code || block.discountText || 'Oferta'}`,
        subtitle: block.variant === 'ticket_compact' ? 'Compacto' : 'Ticket com corte'
      };
    case 'countdown_banner':
      return {
        icon: <Timer className="w-4 h-4" />,
        title: `Timer · ${block.title || 'Campanha'}`,
        subtitle:
          block.variant === 'flip_clock'
            ? 'Relógio Flip'
            : block.variant === 'brand_dark'
            ? 'Escuro da marca'
            : 'Black Friday'
      };
    case 'offers_carousel':
      return {
        icon: <Tag className="w-4 h-4" />,
        title: block.sectionTitle || 'Carrossel de Ofertas',
        subtitle: `${Array.isArray(block.items) ? block.items.length : 0} ofertas em destaque`
      };
    case 'bento_grid':
      return {
        icon: <LayoutGrid className="w-4 h-4" />,
        title: block.sectionTitle || 'Vitrine / Carrossel',
        subtitle: `${Array.isArray(block.items) ? block.items.length : 0} cards · ${
          block.layout === 'carousel_deck'
            ? 'Deck 3D Loop'
            : block.layout === 'carousel_stack_3d'
            ? 'Stack 3D'
            : block.layout === 'carousel_diagonal_blades'
            ? 'Lâminas Diagonais'
            : block.layout === 'grid_2x2'
            ? 'Grade 2×2'
            : 'Carrossel Elástico'
        }`
      };
    case 'action_links':
      return {
        icon: <Link2 className="w-4 h-4" />,
        title: 'Botões de Ação',
        subtitle: `${Array.isArray(block.items) ? block.items.length : 0} botões`
      };
    case 'auto_accordion_buttons':
      return {
        icon: <Layers className="w-4 h-4" />,
        title: block.sectionTitle || 'Botões Auto-Expansíveis',
        subtitle: `${Array.isArray(block.items) ? block.items.length : 0} itens · Timer ${
          ((Number(block.intervalMs) || 4800) / 1000).toFixed(1)
        }s`
      };
    case 'image_card_button':
      return {
        icon: <ImageIcon className="w-4 h-4" />,
        title: block.label || 'Botão com Imagem Fixa',
        subtitle: `Imagem fixa · ${block.aspectRatio || '16/10'}`
      };
    case 'slideshow_card_button':
      return {
        icon: <Images className="w-4 h-4" />,
        title: block.label || 'Botão com Slideshow',
        subtitle: `${Array.isArray(block.images) ? block.images.length : 0} fotos · ${
          block.order === 'random' ? 'Aleatória' : 'Sequencial'
        }`
      };
    case 'social_circles':
      return {
        icon: <Share2 className="w-4 h-4" />,
        title: 'Redes Sociais (Bolinhas)',
        subtitle: `${Array.isArray(block.items) ? block.items.length : 0} redes`
      };
    case 'hours_accordion':
      return {
        icon: <Clock className="w-4 h-4" />,
        title: block.title || 'Horários',
        subtitle: `${Array.isArray(block.rows) ? block.rows.length : 0} faixas`
      };
    default:
      return {
        icon: <LayoutGrid className="w-4 h-4" />,
        title: block.title || 'Destaque Horizontal',
        subtitle: 'Card de destaque'
      };
  }
}

function splitIsoDateAndTime(iso?: string): { date: string; time: string } {
  const parsed = iso ? new Date(iso) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) {
    const fallback = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    return {
      date: fallback.toISOString().slice(0, 10),
      time: '23:59'
    };
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  const hh = String(parsed.getHours()).padStart(2, '0');
  const mm = String(parsed.getMinutes()).padStart(2, '0');
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

function combineLocalDateAndTime(dateStr: string, timeStr: string): string {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  const [hh, mm] = String(timeStr || '23:59').split(':').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 23, Number.isFinite(mm) ? mm : 59, 0);
  return dt.toISOString();
}

/**
 * Construtor Modular de Sessões do Agregador de Links:
 * adicionar, reordenar (↑/↓), ocultar, ver Insights por sessão, personalizar cores e editar
 * textos, links, ícones e enquadramento interativo de imagens.
 */
export const LinkHubBlocksEditor: React.FC<LinkHubBlocksEditorProps> = ({
  tenantSlug,
  brandLabel,
  blocks,
  activeBlockId,
  sectionStats,
  days,
  onSelectBlock,
  onChangeBlocks,
  onNotify
}) => {
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [insightsOpenId, setInsightsOpenId] = useState<string | null>(null);
  const [colorOverrideOpenId, setColorOverrideOpenId] = useState<string | null>(null);

  function updateBlock(blockId: string, updater: (prev: any) => any) {
    onChangeBlocks(blocks.map((b) => (b.id === blockId ? updater(b) : b)));
  }

  function moveBlock(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChangeBlocks(next);
  }

  function removeBlock(blockId: string) {
    onChangeBlocks(blocks.filter((b) => b.id !== blockId));
    if (activeBlockId === blockId) onSelectBlock(null);
    if (insightsOpenId === blockId) setInsightsOpenId(null);
  }

  function handleAddBlock(type: LinkHubBlockType) {
    const created = createDefaultBlock(type, brandLabel);
    const next = type === 'hero_carousel' ? [created, ...blocks] : [...blocks, created];
    onChangeBlocks(next);
    onSelectBlock(created.id);
    setAddModalOpen(false);
  }

  return (
    <div className="space-y-3" data-testid="linkhub-blocks-editor">
      {/* Barra superior: contagem + botão "+ Adicionar sessão" */}
      <div className="flex items-center justify-between gap-3 pt-0.5">
        <div className="text-xs font-semibold text-[var(--nx-muted)]">
          {blocks.length} {blocks.length === 1 ? 'sessão ativa' : 'sessões na página'}
        </div>
        <button
          type="button"
          data-testid="linkhub-add-section-btn"
          onClick={() => setAddModalOpen((v) => !v)}
          className="nx-btn-primary h-10 px-4 text-xs whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Adicionar sessão</span>
        </button>
      </div>

      {/* Catálogo rápido de novas sessões */}
      {addModalOpen && (
        <div
          data-testid="linkhub-add-section-catalog"
          className="nx-spotlight-card p-4 space-y-3 border border-[var(--nx-border-strong)]"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-[var(--nx-text)]">
                Escolha o módulo para adicionar
              </h4>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Você pode reordenar, editar cores e personalizar cada módulo depois.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              aria-label="Fechar catálogo"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:bg-[var(--nx-surface-alt)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {LINK_HUB_BLOCK_CATALOG.map((item) => (
              <button
                key={item.type}
                type="button"
                data-testid={`linkhub-add-type-${item.type}`}
                onClick={() => handleAddBlock(item.type)}
                className="p-3 rounded-xl bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] border border-[var(--nx-border-strong)] text-left transition-colors"
              >
                <div className="text-xs font-bold text-[var(--nx-text)]">{item.label}</div>
                <div className="text-[10.5px] text-[var(--nx-muted)] mt-0.5 leading-snug">
                  {item.description}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Lista de sessões em acordeão */}
      <div className="space-y-2.5">
        {blocks.map((block, index) => {
          const meta = getBlockMeta(block);
          const isOpen = activeBlockId === block.id;
          const isInsightsOpen = insightsOpenId === block.id;
          const isColorOpen = colorOverrideOpenId === block.id;
          const stat = sectionStats[block.id];

          return (
            <div
              key={block.id}
              data-testid={`linkhub-editor-block-${block.type}`}
              className={`nx-spotlight-card overflow-hidden transition-all ${
                block.hidden ? 'opacity-60' : ''
              } ${
                isOpen
                  ? 'ring-1 ring-[#0A0A0B]/25 dark:ring-[#D4FF00]/40'
                  : ''
              }`}
            >
              {/* Cabeçalho responsivo da sessão: título 100% legível no mobile + ações sem espremer */}
              <div className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
                <div className="flex items-center justify-between gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectBlock(isOpen ? null : block.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <span className="w-8 h-8 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
                      {meta.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--nx-text)] flex items-center gap-1.5 leading-snug">
                        <span className="truncate">{meta.title}</span>
                        {block.hidden && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] text-[9.5px] font-semibold text-[var(--nx-muted)] shrink-0">
                            Oculta
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-[var(--nx-subtle)] truncate mt-0.5">
                        {meta.subtitle}
                      </div>
                    </div>
                  </button>

                  {/* Seta de expandir sempre acessível à direita do título no mobile */}
                  <button
                    type="button"
                    onClick={() => onSelectBlock(isOpen ? null : block.id)}
                    aria-label={isOpen ? 'Recolher editor' : 'Abrir editor'}
                    className="sm:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] shrink-0"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                {/* Ações rápidas do cabeçalho: faixa dedicada no mobile / inline no desktop */}
                <div className="flex items-center justify-between sm:justify-end gap-1 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--nx-border)]/70 shrink-0">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveBlock(index, -1)}
                      aria-label="Mover sessão para cima"
                      title="Mover para cima"
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === blocks.length - 1}
                      onClick={() => moveBlock(index, 1)}
                      aria-label="Mover sessão para baixo"
                      title="Mover para baixo"
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid={`linkhub-section-insights-btn-${block.id}`}
                      onClick={() => setInsightsOpenId(isInsightsOpen ? null : block.id)}
                      aria-label="Ver insights desta sessão"
                      title="Insights desta sessão"
                      className={`w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center transition-colors ${
                        isInsightsOpen
                          ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                          : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                      }`}
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBlock(block.id, (b) => ({ ...b, hidden: !b.hidden }))}
                      aria-label={block.hidden ? 'Exibir sessão' : 'Ocultar sessão'}
                      title={block.hidden ? 'Exibir sessão' : 'Ocultar sessão'}
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                    >
                      {block.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBlock(block.id)}
                      aria-label="Excluir sessão"
                      title="Excluir sessão"
                      className="w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-rose-500/80 hover:text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectBlock(isOpen ? null : block.id)}
                      aria-label={isOpen ? 'Recolher editor' : 'Abrir editor'}
                      className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              {/* Popover de Insights desta sessão */}
              {isInsightsOpen && (
                <div className="px-3.5 pb-3.5">
                  <LinkHubSectionInsightsPopover
                    title={meta.title}
                    blockType={block.type}
                    days={days}
                    stat={stat}
                    onClose={() => setInsightsOpenId(null)}
                  />
                </div>
              )}

              {/* Corpo editável da sessão */}
              {isOpen && (
                <div className="px-3.5 pb-4 pt-3 border-t border-[var(--nx-border)] space-y-4">
                  {/* 1. HERO CARROSSEL */}
                  {block.type === 'hero_carousel' && (
                    <div className="space-y-3.5">
                      <div className="grid grid-cols-2 gap-2">
                        {(['full_bleed', 'inset_card'] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            onClick={() => updateBlock(block.id, (b) => ({ ...b, layout: l }))}
                            className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                              (block.layout || 'full_bleed') === l
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                            }`}
                          >
                            {l === 'full_bleed' ? 'Tela cheia no topo' : 'Card com margem'}
                          </button>
                        ))}
                      </div>

                      {(block.slides || []).map((slide: any, sIdx: number) => (
                        <div
                          key={slide.id || sIdx}
                          className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[var(--nx-text)]">
                              Slide {sIdx + 1}
                            </span>
                            {(block.slides || []).length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    slides: (b.slides || []).filter((_: any, i: number) => i !== sIdx)
                                  }))
                                }
                                className="text-[11px] font-semibold text-rose-500 hover:underline inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                Remover
                              </button>
                            )}
                          </div>

                          <ImageFrameEditor
                            tenantSlug={tenantSlug}
                            label="Foto de capa do slide"
                            aspectClass="aspect-[16/12]"
                            imageUrl={slide.imageUrl}
                            imagePosX={slide.imagePosX}
                            imagePosY={slide.imagePosY}
                            imageZoom={slide.imageZoom}
                            onNotify={onNotify}
                            onChange={(patch) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                slides: (b.slides || []).map((s: any, i: number) =>
                                  i === sIdx ? { ...s, ...patch } : s
                                )
                              }))
                            }
                          />

                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={slide.headline || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  slides: (b.slides || []).map((s: any, i: number) =>
                                    i === sIdx ? { ...s, headline: e.target.value } : s
                                  )
                                }))
                              }
                            />
                            <label>Manchete principal</label>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={slide.pillPrefix || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    slides: (b.slides || []).map((s: any, i: number) =>
                                      i === sIdx ? { ...s, pillPrefix: e.target.value } : s
                                    )
                                  }))
                                }
                              />
                              <label>Etiqueta da pílula</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={slide.pillLabel || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    slides: (b.slides || []).map((s: any, i: number) =>
                                      i === sIdx ? { ...s, pillLabel: e.target.value } : s
                                    )
                                  }))
                                }
                              />
                              <label>Texto do botão</label>
                            </div>
                          </div>

                          <div className="nx-field !mb-0">
                            <input
                              type="url"
                              placeholder=" "
                              value={slide.ctaUrl || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  slides: (b.slides || []).map((s: any, i: number) =>
                                    i === sIdx ? { ...s, ctaUrl: e.target.value } : s
                                  )
                                }))
                              }
                            />
                            <label>Link ao clicar no slide</label>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            slides: [
                              ...(b.slides || []),
                              {
                                id: `slide-${Date.now().toString(36)}`,
                                headline: 'Novo destaque da marca.',
                                pillPrefix: 'NOVIDADE',
                                pillLabel: 'Saiba mais',
                                imageUrl: '',
                                imagePosX: 50,
                                imagePosY: 50,
                                imageZoom: 1,
                                ctaUrl: ''
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar slide ao Hero
                      </button>
                    </div>
                  )}

                  {/* 2. TICKET DE CUPOM */}
                  {block.type === 'coupon_ticket' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        {(['ticket_split', 'ticket_compact'] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => updateBlock(block.id, (b) => ({ ...b, variant: v }))}
                            className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                              (block.variant || 'ticket_split') === v
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                            }`}
                          >
                            {v === 'ticket_split' ? 'Ticket com corte' : 'Compacto'}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.discountText || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, discountText: e.target.value }))
                            }
                          />
                          <label>Destaque (ex: 15% OFF)</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.code || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                code: e.target.value.toUpperCase()
                              }))
                            }
                          />
                          <label>Código copiável</label>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.eyebrow || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, eyebrow: e.target.value }))
                            }
                          />
                          <label>Chamada superior</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.brandTag || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, brandTag: e.target.value }))
                            }
                          />
                          <label>Etiqueta da marca</label>
                        </div>
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.subtitle || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, subtitle: e.target.value }))
                          }
                        />
                        <label>Regra curta da oferta</label>
                      </div>

                      {(block.variant || 'ticket_split') === 'ticket_split' && (
                        <div className="space-y-2 pt-1">
                          <div className="text-[11px] font-semibold text-[var(--nx-muted)]">
                            3 diferenciais na base do cupom
                          </div>
                          {[0, 1, 2].map((pIdx) => {
                            const perk = (block.perks || [])[pIdx] || { icon: 'tag', label: '' };
                            return (
                              <div key={pIdx} className="flex items-center gap-2">
                                <select
                                  value={perk.icon || 'tag'}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => {
                                      const nextPerks = [...(b.perks || [])];
                                      while (nextPerks.length <= pIdx) {
                                        nextPerks.push({ icon: 'tag', label: '' });
                                      }
                                      nextPerks[pIdx] = { ...nextPerks[pIdx], icon: e.target.value };
                                      return { ...b, perks: nextPerks };
                                    })
                                  }
                                  className="h-9 px-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)]"
                                >
                                  {LINK_HUB_PERK_ICONS.map((opt) => (
                                    <option key={opt.id} value={opt.id}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={perk.label || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => {
                                      const nextPerks = [...(b.perks || [])];
                                      while (nextPerks.length <= pIdx) {
                                        nextPerks.push({ icon: 'tag', label: '' });
                                      }
                                      nextPerks[pIdx] = { ...nextPerks[pIdx], label: e.target.value };
                                      return { ...b, perks: nextPerks };
                                    })
                                  }
                                  placeholder={`Benefício ${pIdx + 1}`}
                                  className="flex-1 h-9 px-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)]"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. TIMER DE CAMPANHA / BLACK FRIDAY */}
                  {block.type === 'countdown_banner' && (() => {
                    const dt = splitIsoDateAndTime(block.targetDate);
                    return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'black_yellow', label: 'Preto & Amarelo' },
                              { id: 'flip_clock', label: 'Relógio Flip' },
                              { id: 'brand_dark', label: 'Cor da Marca' }
                            ] as Array<{ id: CountdownBannerVariant; label: string }>
                          ).map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => updateBlock(block.id, (b) => ({ ...b, variant: v.id }))}
                              className={`h-9 px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                                (block.variant || 'black_yellow') === v.id
                                  ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                  : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                              }`}
                            >
                              {v.label}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={block.eyebrow || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({ ...b, eyebrow: e.target.value }))
                              }
                            />
                            <label>Selo superior</label>
                          </div>
                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={block.badge || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({ ...b, badge: e.target.value }))
                              }
                            />
                            <label>Etiqueta direita</label>
                          </div>
                        </div>

                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.title || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, title: e.target.value }))
                            }
                          />
                          <label>Título da campanha</label>
                        </div>

                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.subtitle || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, subtitle: e.target.value }))
                            }
                          />
                          <label>Subtítulo</label>
                        </div>

                        {/* Data e hora alvo com pickers oficiais NEO */}
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-[var(--nx-muted)]">
                            Data e horário alvo da contagem
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <CustomDatePicker
                              value={dt.date}
                              ariaLabel="Data da campanha"
                              onChange={(nextDate) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  targetDate: combineLocalDateAndTime(nextDate, dt.time)
                                }))
                              }
                            />
                            <CustomTimePicker
                              value={dt.time}
                              ariaLabel="Horário da campanha"
                              onChange={(nextTime) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  targetDate: combineLocalDateAndTime(dt.date, nextTime)
                                }))
                              }
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={block.ctaLabel || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({ ...b, ctaLabel: e.target.value }))
                              }
                            />
                            <label>Texto do botão</label>
                          </div>
                          <div className="nx-field !mb-0">
                            <input
                              type="url"
                              placeholder=" "
                              value={block.reminderWhatsappUrl || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  reminderWhatsappUrl: e.target.value
                                }))
                              }
                            />
                            <label>Link WhatsApp do lembrete</label>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* 4. VITRINE / CARROSSEL (N CARDS + 3 ESTILOS + ENQUADRAMENTO) */}
                  {block.type === 'bento_grid' && (
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'carousel_deck', label: 'Deck 3D Loop' },
                            { id: 'carousel_stack_3d', label: 'Stack 3D' },
                            { id: 'carousel_diagonal_blades', label: 'Lâminas Diagonais' },
                            { id: 'carousel_spring', label: 'Elástico' },
                            { id: 'grid_2x2', label: 'Grade 2×2' }
                          ] as Array<{ id: BentoLayoutVariant; label: string }>
                        ).map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => updateBlock(block.id, (b) => ({ ...b, layout: l.id }))}
                            className={`h-8 px-2.5 rounded-xl text-[11px] font-semibold border transition-colors ${
                              (block.layout || 'carousel_spring') === l.id
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            {l.label}
                          </button>
                        ))}
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.sectionTitle || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, sectionTitle: e.target.value }))
                          }
                        />
                        <label>Título da vitrine</label>
                      </div>

                      {(block.items || []).map((item: any, cIdx: number) => (
                        <div
                          key={item.id || cIdx}
                          className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[var(--nx-text)]">
                              Card {cIdx + 1} · {item.title || 'Sem título'}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={cIdx === 0}
                                onClick={() =>
                                  updateBlock(block.id, (b) => {
                                    const arr = [...(b.items || [])];
                                    const [m] = arr.splice(cIdx, 1);
                                    arr.splice(cIdx - 1, 0, m);
                                    return { ...b, items: arr };
                                  })
                                }
                                className="w-6 h-6 rounded flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                                title="Mover card para cima"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={cIdx === (block.items || []).length - 1}
                                onClick={() =>
                                  updateBlock(block.id, (b) => {
                                    const arr = [...(b.items || [])];
                                    const [m] = arr.splice(cIdx, 1);
                                    arr.splice(cIdx + 1, 0, m);
                                    return { ...b, items: arr };
                                  })
                                }
                                className="w-6 h-6 rounded flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                                title="Mover card para baixo"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              {(block.items || []).length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      items: (b.items || []).filter((_: any, i: number) => i !== cIdx)
                                    }))
                                  }
                                  className="w-6 h-6 rounded flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                                  title="Excluir card"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <ImageFrameEditor
                            tenantSlug={tenantSlug}
                            label="Imagem do card"
                            aspectClass={
                              block.layout === 'carousel_deck' ? 'aspect-[4/4.4]' : 'aspect-[4/3]'
                            }
                            imageUrl={item.imageUrl}
                            imagePosX={item.imagePosX}
                            imagePosY={item.imagePosY}
                            imageZoom={item.imageZoom}
                            onNotify={onNotify}
                            onChange={(patch) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                items: (b.items || []).map((it: any, i: number) =>
                                  i === cIdx ? { ...it, ...patch } : it
                                )
                              }))
                            }
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.title || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === cIdx ? { ...it, title: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Título</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.subtitle || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === cIdx ? { ...it, subtitle: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Preço ou subtítulo</label>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.badge || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === cIdx ? { ...it, badge: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Selo (opcional)</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.ctaLabel || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === cIdx ? { ...it, ctaLabel: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Botão (Deck 3D)</label>
                            </div>
                          </div>

                          <div className="nx-field !mb-0">
                            <input
                              type="url"
                              placeholder=" "
                              value={item.url || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  items: (b.items || []).map((it: any, i: number) =>
                                    i === cIdx ? { ...it, url: e.target.value } : it
                                  )
                                }))
                              }
                            />
                            <label>Link de destino</label>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            items: [
                              ...(b.items || []),
                              {
                                id: `card-${Date.now().toString(36)}`,
                                title: `Novo item ${(b.items || []).length + 1}`,
                                subtitle: 'Saiba mais',
                                ctaLabel: 'Ver detalhes',
                                imageUrl: '',
                                imagePosX: 50,
                                imagePosY: 50,
                                imageZoom: 1,
                                url: ''
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar card ao carrossel
                      </button>
                    </div>
                  )}

                  {/* 5. BOTÕES DE AÇÃO (SELETOR DE ÍCONES + DESTAQUE + MAPA) */}
                  {block.type === 'action_links' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        {(['bare', 'boxed'] as const).map((style) => (
                          <button
                            key={style}
                            type="button"
                            onClick={() => updateBlock(block.id, (b) => ({ ...b, iconStyle: style }))}
                            className={`h-9 px-3 rounded-xl text-xs font-semibold border transition-colors ${
                              (block.iconStyle || 'bare') === style
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                            }`}
                          >
                            {style === 'bare' ? 'Ícone limpo direto' : 'Ícone com moldura'}
                          </button>
                        ))}
                      </div>

                      {(block.items || []).map((item: any, bIdx: number) => (
                        <div
                          key={item.id || bIdx}
                          className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-[var(--nx-text)] inline-flex items-center gap-1.5">
                              {renderActionIcon(item.icon)}
                              <span>{item.label || `Botão ${bIdx + 1}`}</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={bIdx === 0}
                                onClick={() =>
                                  updateBlock(block.id, (b) => {
                                    const arr = [...(b.items || [])];
                                    const [m] = arr.splice(bIdx, 1);
                                    arr.splice(bIdx - 1, 0, m);
                                    return { ...b, items: arr };
                                  })
                                }
                                className="w-6 h-6 rounded flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={bIdx === (block.items || []).length - 1}
                                onClick={() =>
                                  updateBlock(block.id, (b) => {
                                    const arr = [...(b.items || [])];
                                    const [m] = arr.splice(bIdx, 1);
                                    arr.splice(bIdx + 1, 0, m);
                                    return { ...b, items: arr };
                                  })
                                }
                                className="w-6 h-6 rounded flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] disabled:opacity-30"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).filter((_: any, i: number) => i !== bIdx)
                                  }))
                                }
                                className="w-6 h-6 rounded flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          {/* Seletor visual de ícones */}
                          <div className="flex flex-wrap gap-1.5">
                            {LINK_HUB_ICON_OPTIONS.map((ico) => {
                              const selected = (item.icon || 'external') === ico.id;
                              return (
                                <button
                                  key={ico.id}
                                  type="button"
                                  title={ico.label}
                                  onClick={() =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      items: (b.items || []).map((it: any, i: number) =>
                                        i === bIdx
                                          ? {
                                              ...it,
                                              icon: ico.id,
                                              actionType:
                                                ico.id === 'map' ? 'map_picker' : undefined
                                            }
                                          : it
                                      )
                                    }))
                                  }
                                  className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                                    selected
                                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border)] hover:text-[var(--nx-text)]'
                                  }`}
                                >
                                  {renderActionIcon(ico.id)}
                                </button>
                              );
                            })}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.label || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === bIdx ? { ...it, label: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Texto principal</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.sublabel || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === bIdx ? { ...it, sublabel: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Subtítulo</label>
                            </div>
                          </div>

                          {item.icon === 'map' || item.actionType === 'map_picker' ? (
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.address || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === bIdx
                                        ? {
                                            ...it,
                                            actionType: 'map_picker',
                                            address: e.target.value
                                          }
                                        : it
                                    )
                                  }))
                                }
                              />
                              <label>Endereço completo (abre Google Maps / Waze / Apple Maps)</label>
                            </div>
                          ) : (
                            <div className="nx-field !mb-0">
                              <input
                                type="url"
                                placeholder=" "
                                value={item.url || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === bIdx ? { ...it, url: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>URL / WhatsApp / Telefone (https:// ou tel:)</label>
                            </div>
                          )}

                          <label className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--nx-text)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(item.accent)}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  items: (b.items || []).map((it: any, i: number) =>
                                    i === bIdx ? { ...it, accent: e.target.checked } : it
                                  )
                                }))
                              }
                              className="nx-checkbox"
                            />
                            <span>Botão em destaque (cor principal da marca)</span>
                          </label>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            items: [
                              ...(b.items || []),
                              {
                                id: `btn-${Date.now().toString(36)}`,
                                label: 'Novo botão',
                                sublabel: '',
                                icon: 'external',
                                accent: false,
                                url: ''
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar botão
                      </button>
                    </div>
                  )}

                  {/* 6. REDES SOCIAIS EM BOLINHAS */}
                  {block.type === 'social_circles' && (
                    <div className="space-y-2.5">
                      {(block.items || []).map((item: any, rIdx: number) => (
                        <div
                          key={item.id || rIdx}
                          className="flex items-center gap-2 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)]"
                        >
                          <select
                            value={item.icon || 'instagram'}
                            onChange={(e) => {
                              const found = LINK_HUB_SOCIAL_OPTIONS.find(
                                (o) => o.id === e.target.value
                              );
                              updateBlock(block.id, (b) => ({
                                ...b,
                                items: (b.items || []).map((it: any, i: number) =>
                                  i === rIdx
                                    ? {
                                        ...it,
                                        icon: e.target.value,
                                        label: found?.label || e.target.value
                                      }
                                    : it
                                )
                              }));
                            }}
                            className="h-9 px-2 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)] text-xs font-semibold text-[var(--nx-text)]"
                          >
                            {LINK_HUB_SOCIAL_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          <input
                            type="url"
                            value={item.url || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                items: (b.items || []).map((it: any, i: number) =>
                                  i === rIdx ? { ...it, url: e.target.value } : it
                                )
                              }))
                            }
                            placeholder="https://..."
                            className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)] text-xs text-[var(--nx-text)]"
                          />

                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                items: (b.items || []).filter((_: any, i: number) => i !== rIdx)
                              }))
                            }
                            aria-label="Remover rede social"
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            items: [
                              ...(b.items || []),
                              {
                                id: `soc-${Date.now().toString(36)}`,
                                label: 'Instagram',
                                icon: 'instagram',
                                url: 'https://instagram.com'
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar rede social
                      </button>
                    </div>
                  )}

                  {/* 7. HORÁRIOS DE FUNCIONAMENTO */}
                  {block.type === 'hours_accordion' && (
                    <div className="space-y-2.5">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.title || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, title: e.target.value }))
                          }
                        />
                        <label>Título do acordeão</label>
                      </div>

                      {(block.rows || []).map((row: any, rIdx: number) => (
                        <div key={rIdx} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={row.day || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                rows: (b.rows || []).map((r: any, i: number) =>
                                  i === rIdx ? { ...r, day: e.target.value } : r
                                )
                              }))
                            }
                            placeholder="Dia / Região"
                            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)]"
                          />
                          <input
                            type="text"
                            value={row.hours || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                rows: (b.rows || []).map((r: any, i: number) =>
                                  i === rIdx ? { ...r, hours: e.target.value } : r
                                )
                              }))
                            }
                            placeholder="Horário / Info"
                            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                rows: (b.rows || []).filter((_: any, i: number) => i !== rIdx)
                              }))
                            }
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            rows: [...(b.rows || []), { day: 'Novo dia', hours: '09:00 às 18:00' }]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar linha
                      </button>
                    </div>
                  )}

                  {/* 8. CARROSSEL DE OFERTAS HORIZONTAL */}
                  {block.type === 'offers_carousel' && (
                    <div className="space-y-3">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.sectionTitle || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, sectionTitle: e.target.value }))
                          }
                        />
                        <label>Título da seção (ex: Ofertas na chapa hoje:)</label>
                      </div>

                      {(block.items || []).map((item: any, oIdx: number) => (
                        <div
                          key={item.id || oIdx}
                          className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-muted)]">
                              Oferta {oIdx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  items: (b.items || []).filter((_: any, i: number) => i !== oIdx)
                                }))
                              }
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <ImageFrameEditor
                            tenantSlug={tenantSlug}
                            label="Foto da oferta"
                            aspectClass="aspect-[4/3]"
                            imageUrl={item.imageUrl}
                            imagePosX={item.imagePosX}
                            imagePosY={item.imagePosY}
                            imageZoom={item.imageZoom}
                            onNotify={onNotify}
                            onChange={(patch) =>
                              updateBlock(block.id, (b) => ({
                                ...b,
                                items: (b.items || []).map((it: any, i: number) =>
                                  i === oIdx ? { ...it, ...patch } : it
                                )
                              }))
                            }
                          />

                          <div className="grid grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.brandName || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === oIdx ? { ...it, brandName: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Marca / Categoria</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.badgeValue || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === oIdx ? { ...it, badgeValue: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Selo (ex: -15% / R$ 39)</label>
                            </div>
                          </div>

                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={item.title || ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => ({
                                  ...b,
                                  items: (b.items || []).map((it: any, i: number) =>
                                    i === oIdx ? { ...it, title: e.target.value } : it
                                  )
                                }))
                              }
                            />
                            <label>Descrição da oferta</label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="nx-field !mb-0">
                              <input
                                type="text"
                                placeholder=" "
                                value={item.footerText || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === oIdx ? { ...it, footerText: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Prova social (ex: 47 pedidos hoje.)</label>
                            </div>
                            <div className="nx-field !mb-0">
                              <input
                                type="url"
                                placeholder=" "
                                value={item.url || ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: (b.items || []).map((it: any, i: number) =>
                                      i === oIdx ? { ...it, url: e.target.value } : it
                                    )
                                  }))
                                }
                              />
                              <label>Link de destino</label>
                            </div>
                          </div>
                        </div>
                      ))}

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            items: [
                              ...(b.items || []),
                              {
                                id: `offer_${Date.now().toString(36)}`,
                                brandName: brandLabel || 'Destaque',
                                badgeValue: '-10%',
                                title: 'Nova oferta especial',
                                footerText: 'Disponível hoje.',
                                imageUrl: '',
                                imagePosX: 50,
                                imagePosY: 50,
                                imageZoom: 1,
                                url: ''
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar oferta
                      </button>
                    </div>
                  )}

                  {/* 9. DESTAQUE HORIZONTAL */}
                  {block.type === 'featured_card' && (
                    <div className="space-y-3">
                      <ImageFrameEditor
                        tenantSlug={tenantSlug}
                        label="Foto do destaque"
                        aspectClass="aspect-[4/3]"
                        imageUrl={block.imageUrl}
                        imagePosX={block.imagePosX}
                        imagePosY={block.imagePosY}
                        imageZoom={block.imageZoom}
                        onNotify={onNotify}
                        onChange={(patch) => updateBlock(block.id, (b) => ({ ...b, ...patch }))}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.eyebrow || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, eyebrow: e.target.value }))
                            }
                          />
                          <label>Etiqueta</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.priceLabel || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, priceLabel: e.target.value }))
                            }
                          />
                          <label>Preço</label>
                        </div>
                      </div>
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.title || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, title: e.target.value }))
                          }
                        />
                        <label>Título</label>
                      </div>
                      <div className="nx-field !mb-0">
                        <input
                          type="url"
                          placeholder=" "
                          value={block.url || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, url: e.target.value }))
                          }
                        />
                        <label>Link de destino</label>
                      </div>
                    </div>
                  )}

                  {/* 10. MÓDULO A — BOTÕES AUTO-EXPANSÍVEIS COM TIMER CIRCULAR */}
                  {block.type === 'auto_accordion_buttons' && (
                    <div className="space-y-3">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.sectionTitle || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, sectionTitle: e.target.value }))
                          }
                        />
                        <label>Título da seção (opcional)</label>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-muted)]">
                            Tempo por botão
                          </div>
                          <div className="grid grid-cols-4 gap-1">
                            {[3000, 4800, 6000, 8000].map((ms) => (
                              <button
                                key={ms}
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({ ...b, intervalMs: ms }))
                                }
                                className={`h-7 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                  (Number(block.intervalMs) || 4800) === ms
                                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                                }`}
                              >
                                {ms === 4800 ? '4.8s' : `${ms / 1000}s`}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-muted)]">
                            Proporção da foto
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['16/10', '16/9', '4/3'] as const).map((ratio) => (
                              <button
                                key={ratio}
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({ ...b, aspectRatio: ratio }))
                                }
                                className={`h-7 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                  (block.aspectRatio || '16/10') === ratio
                                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                                }`}
                              >
                                {ratio}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        {(Array.isArray(block.items) ? block.items : []).map(
                          (item: any, idx: number) => (
                            <div
                              key={item.id || idx}
                              className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-[var(--nx-text)]">
                                  Botão {idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      items: (b.items || []).filter((_: any, i: number) => i !== idx)
                                    }))
                                  }
                                  className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-500/10 inline-flex items-center justify-center"
                                  aria-label="Remover botão"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <ImageFrameEditor
                                tenantSlug={tenantSlug}
                                label={`Foto do botão ${idx + 1}`}
                                aspectClass={
                                  block.aspectRatio === '16/9'
                                    ? 'aspect-video'
                                    : block.aspectRatio === '4/3'
                                    ? 'aspect-[4/3]'
                                    : 'aspect-[16/10]'
                                }
                                imageUrl={item.imageUrl}
                                imagePosX={item.imagePosX}
                                imagePosY={item.imagePosY}
                                imageZoom={item.imageZoom}
                                onNotify={onNotify}
                                onChange={(patch) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    items: b.items.map((it: any, i: number) =>
                                      i === idx ? { ...it, ...patch } : it
                                    )
                                  }))
                                }
                              />

                              <div className="grid grid-cols-2 gap-2">
                                <div className="nx-field !mb-0">
                                  <input
                                    type="text"
                                    placeholder=" "
                                    value={item.label || ''}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        items: b.items.map((it: any, i: number) =>
                                          i === idx ? { ...it, label: e.target.value } : it
                                        )
                                      }))
                                    }
                                  />
                                  <label>Título do botão</label>
                                </div>
                                <div className="nx-field !mb-0">
                                  <input
                                    type="text"
                                    placeholder=" "
                                    value={item.badge || ''}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        items: b.items.map((it: any, i: number) =>
                                          i === idx ? { ...it, badge: e.target.value } : it
                                        )
                                      }))
                                    }
                                  />
                                  <label>Selo (opcional)</label>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <div className="nx-field !mb-0">
                                  <input
                                    type="text"
                                    placeholder=" "
                                    value={item.sublabel || ''}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        items: b.items.map((it: any, i: number) =>
                                          i === idx ? { ...it, sublabel: e.target.value } : it
                                        )
                                      }))
                                    }
                                  />
                                  <label>Subtítulo</label>
                                </div>
                                <div className="nx-field !mb-0">
                                  <input
                                    type="text"
                                    placeholder=" "
                                    value={item.ctaLabel || ''}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        items: b.items.map((it: any, i: number) =>
                                          i === idx ? { ...it, ctaLabel: e.target.value } : it
                                        )
                                      }))
                                    }
                                  />
                                  <label>Botão na foto</label>
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-1">
                                {LINK_HUB_ICON_OPTIONS.slice(0, 12).map((ico) => (
                                  <button
                                    key={ico.id}
                                    type="button"
                                    title={ico.label}
                                    onClick={() =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        items: b.items.map((it: any, i: number) =>
                                          i === idx ? { ...it, icon: ico.id } : it
                                        )
                                      }))
                                    }
                                    className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                                      item.icon === ico.id
                                        ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                        : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                                    }`}
                                  >
                                    {renderActionIcon(ico.id)}
                                  </button>
                                ))}
                              </div>

                              <div className="nx-field !mb-0">
                                <input
                                  type="url"
                                  placeholder=" "
                                  value={item.url || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      items: b.items.map((it: any, i: number) =>
                                        i === idx ? { ...it, url: e.target.value } : it
                                      )
                                    }))
                                  }
                                />
                                <label>Link de destino</label>
                              </div>
                            </div>
                          )
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            items: [
                              ...(Array.isArray(b.items) ? b.items : []),
                              {
                                id: `acc-${Date.now().toString(36)}`,
                                label: 'Novo serviço',
                                sublabel: 'Descrição curta',
                                ctaLabel: 'Saiba mais',
                                icon: 'car',
                                imageUrl: '',
                                imagePosX: 50,
                                imagePosY: 50,
                                imageZoom: 1,
                                url: ''
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar botão ao ciclo
                      </button>
                    </div>
                  )}

                  {/* 11. MÓDULO B — BOTÃO COM IMAGEM FIXA */}
                  {block.type === 'image_card_button' && (
                    <div className="space-y-3">
                      <ImageFrameEditor
                        tenantSlug={tenantSlug}
                        label="Foto fixa do botão"
                        aspectClass={
                          block.aspectRatio === '16/9'
                            ? 'aspect-video'
                            : block.aspectRatio === '4/3'
                            ? 'aspect-[4/3]'
                            : 'aspect-[16/10]'
                        }
                        imageUrl={block.imageUrl}
                        imagePosX={block.imagePosX}
                        imagePosY={block.imagePosY}
                        imageZoom={block.imageZoom}
                        onNotify={onNotify}
                        onChange={(patch) => updateBlock(block.id, (b) => ({ ...b, ...patch }))}
                      />

                      <div className="grid grid-cols-3 gap-1.5">
                        {(['16/10', '16/9', '4/3'] as const).map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() =>
                              updateBlock(block.id, (b) => ({ ...b, aspectRatio: ratio }))
                            }
                            className={`h-8 rounded-lg text-[11px] font-bold border transition-colors ${
                              (block.aspectRatio || '16/10') === ratio
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                            }`}
                          >
                            Proporção {ratio}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.label || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, label: e.target.value }))
                            }
                          />
                          <label>Título do botão</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.badge || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, badge: e.target.value }))
                            }
                          />
                          <label>Selo (opcional)</label>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.sublabel || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, sublabel: e.target.value }))
                            }
                          />
                          <label>Subtítulo</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.ctaLabel || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, ctaLabel: e.target.value }))
                            }
                          />
                          <label>Botão na foto</label>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {LINK_HUB_ICON_OPTIONS.slice(0, 12).map((ico) => (
                          <button
                            key={ico.id}
                            type="button"
                            title={ico.label}
                            onClick={() =>
                              updateBlock(block.id, (b) => ({ ...b, icon: ico.id }))
                            }
                            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                              block.icon === ico.id
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                            }`}
                          >
                            {renderActionIcon(ico.id)}
                          </button>
                        ))}
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="url"
                          placeholder=" "
                          value={block.url || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, url: e.target.value }))
                          }
                        />
                        <label>Link de destino</label>
                      </div>
                    </div>
                  )}

                  {/* 12. MÓDULO C — BOTÃO COM GALERIA / SLIDESHOW (PROPORÇÃO FIXA) */}
                  {block.type === 'slideshow_card_button' && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <div className="p-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-muted)]">
                            Ordem das fotos
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                { id: 'sequential', label: 'Sequencial' },
                                { id: 'random', label: 'Aleatória' }
                              ] as const
                            ).map((mode) => (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({ ...b, order: mode.id }))
                                }
                                className={`h-7 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                  (block.order || 'sequential') === mode.id
                                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                                }`}
                              >
                                {mode.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-1.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-muted)]">
                            Proporção fixa
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(['16/10', '16/9', '4/3'] as const).map((ratio) => (
                              <button
                                key={ratio}
                                type="button"
                                onClick={() =>
                                  updateBlock(block.id, (b) => ({ ...b, aspectRatio: ratio }))
                                }
                                className={`h-7 rounded-lg text-[10.5px] font-bold border transition-colors ${
                                  (block.aspectRatio || '16/10') === ratio
                                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                                }`}
                              >
                                {ratio}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.label || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, label: e.target.value }))
                            }
                          />
                          <label>Título do botão</label>
                        </div>
                        <div className="nx-field !mb-0">
                          <input
                            type="text"
                            placeholder=" "
                            value={block.badge || ''}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => ({ ...b, badge: e.target.value }))
                            }
                          />
                          <label>Selo (opcional)</label>
                        </div>
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={block.sublabel || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, sublabel: e.target.value }))
                          }
                        />
                        <label>Subtítulo</label>
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="url"
                          placeholder=" "
                          value={block.url || ''}
                          onChange={(e) =>
                            updateBlock(block.id, (b) => ({ ...b, url: e.target.value }))
                          }
                        />
                        <label>Link de destino (ex.: Google Drive)</label>
                      </div>

                      <div className="space-y-2.5">
                        {(Array.isArray(block.images) ? block.images : []).map(
                          (img: any, idx: number) => (
                            <div
                              key={img.id || idx}
                              className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-[var(--nx-text)]">
                                  Foto {idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      images: (b.images || []).filter(
                                        (_: any, i: number) => i !== idx
                                      )
                                    }))
                                  }
                                  className="w-7 h-7 rounded-lg text-rose-500 hover:bg-rose-500/10 inline-flex items-center justify-center"
                                  aria-label="Remover foto"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <ImageFrameEditor
                                tenantSlug={tenantSlug}
                                label={`Imagem ${idx + 1}`}
                                aspectClass={
                                  block.aspectRatio === '16/9'
                                    ? 'aspect-video'
                                    : block.aspectRatio === '4/3'
                                    ? 'aspect-[4/3]'
                                    : 'aspect-[16/10]'
                                }
                                imageUrl={img.imageUrl}
                                imagePosX={img.imagePosX}
                                imagePosY={img.imagePosY}
                                imageZoom={img.imageZoom}
                                onNotify={onNotify}
                                onChange={(patch) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    images: b.images.map((itemImg: any, i: number) =>
                                      i === idx ? { ...itemImg, ...patch } : itemImg
                                    )
                                  }))
                                }
                              />
                              <div className="nx-field !mb-0">
                                <input
                                  type="text"
                                  placeholder=" "
                                  value={img.caption || ''}
                                  onChange={(e) =>
                                    updateBlock(block.id, (b) => ({
                                      ...b,
                                      images: b.images.map((itemImg: any, i: number) =>
                                        i === idx ? { ...itemImg, caption: e.target.value } : itemImg
                                      )
                                    }))
                                  }
                                />
                                <label>Legenda curta (opcional)</label>
                              </div>
                            </div>
                          )
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(block.id, (b) => ({
                            ...b,
                            images: [
                              ...(Array.isArray(b.images) ? b.images : []),
                              {
                                id: `simg-${Date.now().toString(36)}`,
                                imageUrl: '',
                                caption: '',
                                imagePosX: 50,
                                imagePosY: 50,
                                imageZoom: 1
                              }
                            ]
                          }))
                        }
                        className="w-full h-9 rounded-xl border border-dashed border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Adicionar foto ao slideshow
                      </button>
                    </div>
                  )}

                  {/* PERSONALIZAÇÃO DE CORES EXCLUSIVA DESTA SESSÃO (OVERRIDE OPCIONAL) */}
                  <div className="pt-3 border-t border-[var(--nx-border)]">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setColorOverrideOpenId(isColorOpen ? null : block.id)}
                        className="text-[11px] font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>
                          {block.styleOverride
                            ? 'Cores personalizadas desta sessão (ativo)'
                            : 'Personalizar cor apenas desta sessão'}
                        </span>
                      </button>

                      {block.styleOverride && (
                        <button
                          type="button"
                          onClick={() =>
                            updateBlock(block.id, (b) => {
                              const copy = { ...b };
                              delete copy.styleOverride;
                              return copy;
                            })
                          }
                          className="text-[10.5px] font-semibold text-rose-500 hover:underline"
                        >
                          Usar tema global
                        </button>
                      )}
                    </div>

                    {isColorOpen && (
                      <div className="mt-2.5 grid grid-cols-3 gap-2">
                        {block.type === 'coupon_ticket' ? (
                          (() => {
                            const g = parseLinearGradient(block.styleOverride?.gradient);
                            return (
                              <>
                                <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                                  <span>Degradê 1</span>
                                  <input
                                    type="color"
                                    value={g.stops[0]}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        styleOverride: {
                                          ...(b.styleOverride || {}),
                                          gradient: buildLinearGradient(g.angle, [
                                            e.target.value,
                                            g.stops[1]
                                          ])
                                        }
                                      }))
                                    }
                                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                                  />
                                </label>
                                <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                                  <span>Degradê 2</span>
                                  <input
                                    type="color"
                                    value={g.stops[1]}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        styleOverride: {
                                          ...(b.styleOverride || {}),
                                          gradient: buildLinearGradient(g.angle, [
                                            g.stops[0],
                                            e.target.value
                                          ])
                                        }
                                      }))
                                    }
                                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                                  />
                                </label>
                                <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                                  <span>Texto</span>
                                  <input
                                    type="color"
                                    value={block.styleOverride?.textColor || '#FFFFFF'}
                                    onChange={(e) =>
                                      updateBlock(block.id, (b) => ({
                                        ...b,
                                        styleOverride: {
                                          ...(b.styleOverride || {}),
                                          textColor: e.target.value
                                        }
                                      }))
                                    }
                                    className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                                  />
                                </label>
                              </>
                            );
                          })()
                        ) : (
                          <>
                            <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                              <span>Fundo</span>
                              <input
                                type="color"
                                value={block.styleOverride?.bgColor || '#191513'}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    styleOverride: {
                                      ...(b.styleOverride || {}),
                                      bgColor: e.target.value
                                    }
                                  }))
                                }
                                className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                              <span>Destaque</span>
                              <input
                                type="color"
                                value={block.styleOverride?.accentColor || '#F97316'}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    styleOverride: {
                                      ...(b.styleOverride || {}),
                                      accentColor: e.target.value
                                    }
                                  }))
                                }
                                className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                              />
                            </label>
                            <label className="flex items-center justify-between gap-1.5 p-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-[10.5px] font-semibold cursor-pointer">
                              <span>Texto</span>
                              <input
                                type="color"
                                value={block.styleOverride?.textColor || '#FFFFFF'}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => ({
                                    ...b,
                                    styleOverride: {
                                      ...(b.styleOverride || {}),
                                      textColor: e.target.value
                                    }
                                  }))
                                }
                                className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                              />
                            </label>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default LinkHubBlocksEditor;
