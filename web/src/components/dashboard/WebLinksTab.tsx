import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Layers,
  Link2,
  MousePointerClick,
  MoveHorizontal,
  Palette,
  Percent,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Tag,
  X
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { LinkHubCanvas, LinkHubPageData, LinkHubTheme } from '../../pages/PublicLinkHubPage';
import { LinkHubBlocksEditor } from './linkhub/LinkHubBlocksEditor';
import { type LinkHubSectionStat } from './linkhub/LinkHubSectionInsightsPopover';
import { LinkHubThemeStudio } from './linkhub/LinkHubThemeStudio';
import { PhoneMockupFrame } from './linkhub/PhoneMockupFrame';

interface DailyPoint {
  date: string;
  label: string;
  views: number;
  clicks: number;
}

interface TopBlockItem {
  blockId: string;
  label: string;
  eventType: string;
  clicks: number;
  sharePct: number;
}

interface BreakdownItem {
  label: string;
  count: number;
  pct: number;
  channel?: string;
  type?: string;
}

interface LinkHubAnalytics {
  days: number;
  totalViews: number;
  uniqueViews: number;
  totalClicks: number;
  uniqueClicks: number;
  ctrPct: number;
  avgTimeSeconds: number;
  couponsCopied: number;
  totalSwipes?: number;
  totalReminders?: number;
  dailySeries: DailyPoint[];
  topBlocks: TopBlockItem[];
  sectionStats?: Record<string, LinkHubSectionStat>;
  sources: BreakdownItem[];
  devices: BreakdownItem[];
}

interface WebLinksTabProps {
  tenantSlug: string;
  onNotify: (msg: string) => void;
}

type StudioSubTab = 'editor' | 'insights' | 'domain';
type EditorPane = 'sections' | 'appearance';
type MobileEditorView = 'edit' | 'preview';

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${String(rem).padStart(2, '0')}s`;
}

export const WebLinksTab: React.FC<WebLinksTabProps> = ({ tenantSlug, onNotify }) => {
  const [subTab, setSubTab] = useState<StudioSubTab>('editor');
  const [editorPane, setEditorPane] = useState<EditorPane>('sections');
  const [mobileView, setMobileView] = useState<MobileEditorView>('edit');
  const [days, setDays] = useState<7 | 30 | 90>(30);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState<LinkHubPageData | null>(null);
  const [analytics, setAnalytics] = useState<LinkHubAnalytics | null>(null);

  // Estado rascunho em memória (prévia 0ms -> só publica ao clicar "Publicar alterações")
  const [draftBlocks, setDraftBlocks] = useState<any[]>([]);
  const [draftTheme, setDraftTheme] = useState<LinkHubTheme>({});
  const [draftHideBranding, setDraftHideBranding] = useState(false);
  const [draftLogoText, setDraftLogoText] = useState('');
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);

  // Domínio & compartilhamento
  const [customDomainInput, setCustomDomainInput] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  function hydrateDraftFromPage(src: LinkHubPageData) {
    setDraftBlocks(JSON.parse(JSON.stringify(src.blocks || [])));
    setDraftTheme(JSON.parse(JSON.stringify(src.theme || {})));
    setDraftHideBranding(Boolean(src.hideNeoBranding));
    setDraftLogoText(src.logoText || src.title || '');
    setCustomDomainInput(src.customDomain || '');
  }

  async function loadData(selectedDays = days) {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/links?days=${selectedDays}`);
      const nextPage: LinkHubPageData | null = res.page || null;
      setPage(nextPage);
      setAnalytics(res.analytics || null);
      if (nextPage) {
        hydrateDraftFromPage(nextPage);
        if (!activeBlockId && Array.isArray(nextPage.blocks) && nextPage.blocks[0]?.id) {
          setActiveBlockId(nextPage.blocks[0].id);
        }
      }
    } catch (err: any) {
      onNotify(err.message || 'Não foi possível carregar os dados de Web → Links.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData(days);
  }, [tenantSlug, days]);

  // Detecta se existem alterações locais ainda não publicadas
  const hasUnsavedChanges = useMemo(() => {
    if (!page) return false;
    try {
      return (
        JSON.stringify(draftBlocks) !== JSON.stringify(page.blocks || []) ||
        JSON.stringify(draftTheme) !== JSON.stringify(page.theme || {}) ||
        draftHideBranding !== Boolean(page.hideNeoBranding) ||
        draftLogoText !== (page.logoText || page.title || '')
      );
    } catch {
      return false;
    }
  }, [page, draftBlocks, draftTheme, draftHideBranding, draftLogoText]);

  const liveDraftPage = useMemo<LinkHubPageData | null>(() => {
    if (!page) return null;
    return {
      ...page,
      logoText: draftLogoText || page.logoText || page.title,
      hideNeoBranding: draftHideBranding,
      theme: draftTheme,
      blocks: draftBlocks
    };
  }, [page, draftBlocks, draftTheme, draftHideBranding, draftLogoText]);

  const publicRelativePath = page ? `/${page.slug}/links` : `/${tenantSlug}/links`;
  const publicFullUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${publicRelativePath}`
      : `https://neoxy.ai${publicRelativePath}`;

  async function handleCopyPublicUrl() {
    try {
      await navigator.clipboard.writeText(publicFullUrl);
      setCopiedUrl(true);
      onNotify('Link da página copiado para a área de transferência.');
      window.setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      onNotify('Copie o endereço exibido no campo.');
    }
  }

  async function handlePublishVisualChanges() {
    if (!page) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/links`, {
        method: 'PUT',
        body: JSON.stringify({
          logoText: draftLogoText.trim() || page.title,
          hideNeoBranding: draftHideBranding,
          theme: draftTheme,
          blocks: draftBlocks
        })
      });
      if (res.page) {
        setPage(res.page);
        hydrateDraftFromPage(res.page);
      }
      onNotify('Alterações publicadas ao vivo na página de links!');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao publicar alterações.');
    } finally {
      setSaving(false);
    }
  }

  function handleDiscardChanges() {
    if (!page) return;
    hydrateDraftFromPage(page);
    onNotify('Alterações descartadas.');
  }

  async function handleToggleActive() {
    if (!page) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/links`, {
        method: 'PUT',
        body: JSON.stringify({ active: !page.active })
      });
      if (res.page) setPage(res.page);
      onNotify(res.page?.active ? 'Página de links publicada.' : 'Página de links pausada.');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao atualizar status.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveDomain(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/links`, {
        method: 'PUT',
        body: JSON.stringify({
          customDomain: customDomainInput.trim() || null
        })
      });
      if (res.page) {
        setPage(res.page);
        setCustomDomainInput(res.page.customDomain || '');
      }
      onNotify('Domínio próprio atualizado com sucesso.');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao salvar domínio.');
    } finally {
      setSaving(false);
    }
  }

  const chartSeries = useMemo(() => {
    const raw = analytics?.dailySeries || [];
    return raw.length <= 14 ? raw : raw.slice(-14);
  }, [analytics]);

  const maxChartVal = useMemo(
    () => Math.max(1, ...chartSeries.map((d) => Math.max(d.views, d.clicks))),
    [chartSeries]
  );

  if (loading && !page) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-24 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border)]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 h-[520px] rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border)]" />
          <div className="lg:col-span-5 h-[520px] rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border)]" />
        </div>
      </div>
    );
  }

  if (!page || !liveDraftPage) {
    return (
      <div className="nx-spotlight-card p-8 text-center space-y-3" data-testid="web-links-empty">
        <div className="w-12 h-12 rounded-2xl bg-[var(--nx-volt-surface)] border border-[var(--nx-volt-border)] text-[var(--nx-volt-ink)] mx-auto flex items-center justify-center">
          <Globe className="w-6 h-6" />
        </div>
        <h2 className="text-base font-bold text-[var(--nx-text)]">
          Página de Links ainda não criada para este estabelecimento
        </h2>
        <p className="text-xs text-[var(--nx-muted)] max-w-md mx-auto">
          Este módulo permite criar um agregador mobile-first personalizável com carrossel, cupom, timer e insights por sessão.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-fade-up pb-36 lg:pb-8" data-testid="web-links-tab">
      {/* CABEÇALHO UNIFICADO + 3 SUB-ABAS + AÇÕES RÁPIDAS */}
      <div className="nx-spotlight-card p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-[var(--nx-text)]">Web · Links</h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                  page.active
                    ? 'bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] border-[var(--nx-accent-border)]'
                    : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    page.active ? 'bg-emerald-500' : 'bg-zinc-400'
                  }`}
                />
                {page.active ? 'No ar' : 'Pausado'}
              </span>
              {hasUnsavedChanges && (
                <span
                  data-testid="linkhub-unsaved-badge"
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Alterações não publicadas
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--nx-muted)] mt-0.5">
              Personalize sessões, fotos, cores, fontes e acompanhe os cliques da bio em tempo real.
            </p>
          </div>

          {/* Ações globais do cabeçalho */}
          <div className="flex flex-wrap items-center gap-2">
            {hasUnsavedChanges && (
              <>
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Descartar</span>
                </button>
                <button
                  type="button"
                  data-testid="linkhub-publish-btn"
                  disabled={saving}
                  onClick={handlePublishVisualChanges}
                  className="nx-btn-primary h-10 px-4 text-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Publicando...' : 'Publicar alterações'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCopyPublicUrl}
              className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUrl ? 'Copiado' : 'Copiar link'}</span>
            </button>

            <a
              href={publicRelativePath}
              target="_blank"
              rel="noopener noreferrer"
              className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Abrir página</span>
            </a>
          </div>
        </div>

        {/* 3 SUB-ABAS LIMPAS: EDITOR VISUAL | INSIGHTS | DOMÍNIO & QR (1 linha sem quebra no mobile) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2.5 border-t border-[var(--nx-border)]">
          <div
            className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex items-center p-1 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)]"
            role="tablist"
            aria-label="Seções de Web Links"
          >
            {(
              [
                { id: 'editor', label: 'Editor Visual', mobileLabel: 'Editor', icon: <Layers className="w-3.5 h-3.5 shrink-0" /> },
                { id: 'insights', label: 'Insights', mobileLabel: 'Insights', icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" /> },
                { id: 'domain', label: 'Domínio & QR', mobileLabel: 'Domínio', icon: <Globe className="w-3.5 h-3.5 shrink-0" /> }
              ] as Array<{ id: StudioSubTab; label: string; mobileLabel: string; icon: React.ReactNode }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={subTab === t.id}
                data-testid={`linkhub-subtab-${t.id}`}
                onClick={() => setSubTab(t.id)}
                className={`h-9 px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                  subTab === t.id
                    ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                    : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                }`}
              >
                {t.icon}
                <span className="sm:hidden">{t.mobileLabel}</span>
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            ))}
          </div>

          {/* Filtro de período disponível no Editor (para Insights por sessão) e em Insights */}
          {subTab !== 'domain' && (
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)]">
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDays(d)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-semibold tabular-data transition-colors ${
                      days === d
                        ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                        : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {d}d
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => loadData(days)}
                aria-label="Atualizar dados"
                title="Atualizar dados"
                className="w-9 h-9 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[var(--nx-text)] flex items-center justify-center"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================
          SUB-ABA 1: EDITOR VISUAL SELF-SERVICE (ESQUERDA: EDITOR | DIREITA: CELULAR FIXO)
          ======================================================================== */}
      {subTab === 'editor' && (
        <div className="relative space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* COLUNA ESQUERDA: EDITOR DE SESSÕES & APARÊNCIA */}
            <div
              className={`lg:col-span-7 space-y-4 ${
                mobileView === 'preview' ? 'hidden lg:block' : 'block'
              }`}
            >
              {/* Seletor Sessões | Aparência (1 linha limpa no mobile e desktop) */}
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)]">
                <button
                  type="button"
                  data-testid="linkhub-pane-sections"
                  onClick={() => setEditorPane('sections')}
                  className={`h-10 px-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    editorPane === 'sections'
                      ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                      : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <Layers className="w-4 h-4 shrink-0" />
                  <span>Sessões ({draftBlocks.length})</span>
                </button>
                <button
                  type="button"
                  data-testid="linkhub-pane-appearance"
                  onClick={() => setEditorPane('appearance')}
                  className={`h-10 px-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                    editorPane === 'appearance'
                      ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                      : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <Palette className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">Aparência</span>
                  <span className="hidden sm:inline">Aparência (Cores & Fontes)</span>
                </button>
              </div>

              {editorPane === 'sections' ? (
                <LinkHubBlocksEditor
                  tenantSlug={tenantSlug}
                  brandLabel={draftLogoText || page.title}
                  blocks={draftBlocks}
                  activeBlockId={activeBlockId}
                  sectionStats={analytics?.sectionStats || {}}
                  days={days}
                  onSelectBlock={setActiveBlockId}
                  onChangeBlocks={setDraftBlocks}
                  onNotify={onNotify}
                />
              ) : (
                <LinkHubThemeStudio
                  theme={draftTheme}
                  hideNeoBranding={draftHideBranding}
                  logoText={draftLogoText}
                  onChangeTheme={setDraftTheme}
                  onChangeHideBranding={setDraftHideBranding}
                  onChangeLogoText={setDraftLogoText}
                />
              )}
            </div>

            {/* COLUNA DIREITA (DESKTOP lg+): MOLDE DE CELULAR REALISTA FIXO NA TELA */}
            <div className="hidden lg:flex lg:col-span-5 flex-col items-center sticky top-5 self-start">
              <PhoneMockupFrame
                page={liveDraftPage}
                publicUrl={publicRelativePath}
                activeBlockId={activeBlockId}
              />
            </div>

            {/* PRÉVIA MOBILE 1:1 QUANDO O CLIENTE ALTERNAR NO CELULAR */}
            {mobileView === 'preview' && (
              <div className="lg:hidden flex justify-center">
                <div className="w-full max-w-[400px] rounded-[28px] overflow-hidden border border-[var(--nx-border-strong)] shadow-xl">
                  <LinkHubCanvas page={liveDraftPage} previewMode activeBlockId={activeBlockId} />
                </div>
              </div>
            )}
          </div>

          {/* BARRA INFERIOR FIXA NO MOBILE (< lg) VIA PORTAL: SEMPRE ACIMA DO MOBILE BOTTOM DOCK */}
          {typeof document !== 'undefined' &&
            createPortal(
              <div className="lg:hidden fixed bottom-[88px] inset-x-4 z-40 flex justify-center pointer-events-none">
                <div className="pointer-events-auto w-full max-w-[400px] p-1.5 rounded-2xl bg-[var(--nx-surface)]/95 backdrop-blur-xl border border-[var(--nx-border-strong)] shadow-[0_12px_32px_rgba(0,0,0,0.22)] flex items-center gap-1.5">
                  <div className="flex-1 grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[var(--nx-bg)]">
                    <button
                      type="button"
                      onClick={() => setMobileView('edit')}
                      className={`h-10 rounded-[10px] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        mobileView === 'edit'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                          : 'text-[var(--nx-muted)]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileView('preview')}
                      className={`h-10 rounded-[10px] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        mobileView === 'preview'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                          : 'text-[var(--nx-muted)]'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Prévia 1:1</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!hasUnsavedChanges || saving}
                    onClick={handlePublishVisualChanges}
                    className="nx-btn-primary h-10 px-4 text-xs shrink-0 disabled:opacity-45"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? '...' : 'Publicar'}</span>
                  </button>
                </div>
              </div>,
              document.body
            )}
        </div>
      )}

      {/* ========================================================================
          SUB-ABA 2: INSIGHTS COMPLETOS ESTILO LINKTREE
          ======================================================================== */}
      {subTab === 'insights' && (
        <div className="space-y-4" data-testid="linkhub-insights-view">
          {/* 6 KPIs Principais (incluindo Deslizes de Carrossel) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: 'Visualizações',
                value: String(analytics?.totalViews || 0),
                sub: `${analytics?.uniqueViews || 0} únicos`,
                icon: <Eye className="w-4 h-4" />
              },
              {
                label: 'Cliques',
                value: String(analytics?.totalClicks || 0),
                sub: `${analytics?.uniqueClicks || 0} únicos`,
                icon: <MousePointerClick className="w-4 h-4" />
              },
              {
                label: 'Taxa (CTR)',
                value: `${analytics?.ctrPct || 0}%`,
                sub: 'Cliques / Visitas',
                icon: <Percent className="w-4 h-4" />
              },
              {
                label: 'Tempo Médio',
                value: formatDuration(analytics?.avgTimeSeconds || 0),
                sub: 'Na página',
                icon: <Clock className="w-4 h-4" />
              },
              {
                label: 'Cupons Copiados',
                value: String(analytics?.couponsCopied || 0),
                sub: `Últimos ${days}d`,
                icon: <Tag className="w-4 h-4" />
              },
              {
                label: 'Deslizes',
                value: String(analytics?.totalSwipes || 0),
                sub: 'Hero e Carrossel',
                icon: <MoveHorizontal className="w-4 h-4" />
              }
            ].map((kpi) => (
              <div key={kpi.label} className="nx-spotlight-card p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[var(--nx-muted)] truncate">
                    {kpi.label}
                  </span>
                  <span className="text-[var(--nx-subtle)]">{kpi.icon}</span>
                </div>
                <div className="text-2xl font-bold text-[var(--nx-text)] tabular-data leading-none">
                  {kpi.value}
                </div>
                <div className="text-[11px] text-[var(--nx-subtle)]">{kpi.sub}</div>
              </div>
            ))}
          </div>

          {/* Gráfico Diário Visualizações x Cliques */}
          <div className="nx-spotlight-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--nx-text)]">
                  Visualizações × Cliques por dia
                </h3>
                <p className="text-[11px] text-[var(--nx-muted)]">
                  Últimos {chartSeries.length} dias no período selecionado ({days}d).
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] font-medium text-[var(--nx-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[var(--nx-text)]/25" />
                  Visualizações
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0A0A0B] dark:bg-[#D4FF00]" />
                  Cliques
                </span>
              </div>
            </div>

            <div className="h-[180px] flex items-end gap-1.5 sm:gap-2 pt-4">
              {chartSeries.map((pt, idx) => {
                const viewH = Math.max(4, Math.round((pt.views / maxChartVal) * 100));
                const clickH = Math.max(4, Math.round((pt.clicks / maxChartVal) * 100));
                const isHovered = hoveredDayIdx === idx;
                return (
                  <div
                    key={pt.date}
                    onMouseEnter={() => setHoveredDayIdx(idx)}
                    onMouseLeave={() => setHoveredDayIdx(null)}
                    className="relative flex-1 h-full flex flex-col items-center justify-end gap-1.5"
                  >
                    {isHovered && (
                      <div className="absolute -top-2 left-1/2 -translate-x-1/2 z-20 px-2 py-1 rounded-lg bg-[#0A0A0B] text-white text-[10px] font-semibold whitespace-nowrap shadow-lg pointer-events-none tabular-data">
                        {pt.label}: {pt.views} vis · {pt.clicks} cliq
                      </div>
                    )}
                    <div className="w-full h-[135px] flex items-end justify-center gap-0.5">
                      <div
                        className="flex-1 max-w-[14px] rounded-t-md bg-[var(--nx-text)]/20 transition-all"
                        style={{ height: `${viewH}%` }}
                      />
                      <div
                        className="flex-1 max-w-[14px] rounded-t-md bg-[#0A0A0B] dark:bg-[#D4FF00] transition-all"
                        style={{ height: `${clickH}%` }}
                      />
                    </div>
                    <span className="text-[9.5px] font-medium text-[var(--nx-subtle)] tabular-data">
                      {pt.label.slice(0, 5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ranking de Links + Origens & Dispositivos */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 nx-spotlight-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                Links e blocos mais clicados
              </h3>
              {(analytics?.topBlocks || []).length === 0 ? (
                <p className="text-xs text-[var(--nx-muted)] py-4">
                  Nenhum clique registrado neste período.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {(analytics?.topBlocks || []).map((item) => (
                    <div key={item.blockId} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[var(--nx-text)] truncate">
                          {item.label}
                        </span>
                        <span className="font-bold text-[var(--nx-text)] tabular-data shrink-0">
                          {item.clicks} <span className="text-[var(--nx-subtle)] font-medium">({item.sharePct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--nx-bg)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0A0A0B] dark:bg-[#D4FF00]"
                          style={{ width: `${Math.max(4, item.sharePct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="nx-spotlight-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">Origem dos acessos</h3>
                <div className="space-y-2">
                  {(analytics?.sources || []).map((src) => (
                    <div key={src.channel || src.label} className="flex items-center justify-between text-xs">
                      <span className="text-[var(--nx-muted)] font-medium">{src.label}</span>
                      <span className="font-bold text-[var(--nx-text)] tabular-data">
                        {src.count} ({src.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="nx-spotlight-card p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--nx-text)]">Dispositivos</h3>
                <div className="space-y-2">
                  {(analytics?.devices || []).map((dev) => (
                    <div key={dev.type || dev.label} className="flex items-center justify-between text-xs">
                      <span className="text-[var(--nx-muted)] font-medium">{dev.label}</span>
                      <span className="font-bold text-[var(--nx-text)] tabular-data">
                        {dev.count} ({dev.pct}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          SUB-ABA 3: DOMÍNIO PRÓPRIO, LINK CURTO & QR CODE
          ======================================================================== */}
      {subTab === 'domain' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5" data-testid="linkhub-domain-view">
          <div className="lg:col-span-6 nx-spotlight-card p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-[var(--nx-volt-ink)]" />
                Link Público NEO & Compartilhamento
              </h3>
              <p className="text-xs text-[var(--nx-muted)] mt-0.5">
                Pronto para colocar na bio do Instagram, perfil do WhatsApp Business ou cartões com QR Code.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-[var(--nx-text)] truncate">
                {publicFullUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyPublicUrl}
                className="h-8 px-3 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] shrink-0"
              >
                {copiedUrl ? 'Copiado!' : 'Copiar'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="nx-btn-primary h-10 px-4 text-xs"
              >
                <QrCode className="w-4 h-4" />
                <span>Gerar QR Code</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleToggleActive}
                className="h-10 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)]"
              >
                {page.active ? 'Pausar página' : 'Publicar página'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveDomain} className="lg:col-span-6 nx-spotlight-card p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[var(--nx-volt-ink)]" />
                Domínio Próprio (`suaempresa.com.br`)
              </h3>
              <p className="text-xs text-[var(--nx-muted)] mt-0.5">
                Conecte o domínio da sua empresa para abrir esta página diretamente no seu endereço exclusivo.
              </p>
            </div>

            <div className="nx-field !mb-0">
              <input
                type="text"
                placeholder=" "
                value={customDomainInput}
                onChange={(e) => setCustomDomainInput(e.target.value)}
              />
              <label>Domínio próprio (ex: links.suaempresa.com.br)</label>
            </div>

            <div className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[11px] text-[var(--nx-muted)] space-y-1">
              <div className="font-semibold text-[var(--nx-text)]">Apontamento DNS (CNAME)</div>
              <div>
                Crie um registro <code className="font-bold text-[var(--nx-text)]">CNAME</code> apontando{' '}
                <code className="font-bold text-[var(--nx-text)]">@</code> ou{' '}
                <code className="font-bold text-[var(--nx-text)]">links</code> para{' '}
                <code className="font-bold text-[var(--nx-text)]">links.neoxy.ai</code>.
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="nx-btn-primary w-full h-10 text-xs justify-center"
            >
              {saving ? 'Salvando...' : 'Salvar domínio próprio'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL QR CODE */}
      {qrModalOpen &&
        createPortal(
          <div
            className="nx-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setQrModalOpen(false);
            }}
          >
            <div className="nx-modal-main max-w-sm p-6 text-center space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[var(--nx-text)]">QR Code dos Links</h3>
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  aria-label="Fechar QR Code"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 rounded-2xl bg-white inline-block border border-zinc-200">
                <img
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                    publicFullUrl
                  )}`}
                  alt="QR Code da página de links"
                  className="w-52 h-52"
                />
              </div>
              <p className="text-xs text-[var(--nx-muted)] break-all">{publicFullUrl}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default WebLinksTab;
