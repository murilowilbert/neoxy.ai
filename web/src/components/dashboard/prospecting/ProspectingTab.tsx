import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  Ban,
  Building2,
  Check,
  Clock,
  ExternalLink,
  Eye,
  Globe,
  Instagram,
  LayoutGrid,
  List,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  MoreVertical,
  Pause,
  Play,
  Plus,
  Radar,
  Search,
  Send,
  SlidersHorizontal,
  Star,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { useConfirmDialog } from '../../ConfirmDialogProvider';
import { CustomSelect } from '../../CustomSelect';
import { NeoSortButton } from '../../NeoToolbarControls';
import { ProspectConfigModal } from './ProspectConfigModal';
import { ProspectLeadDetailDrawer } from './ProspectLeadDetailDrawer';
import { ProspectOutreachPreviewModal } from './ProspectOutreachPreviewModal';
import { ProspectSearchModal } from './ProspectSearchModal';
import {
  PROSPECT_STATUS_META,
  ProspectCounts,
  ProspectLead,
  ProspectSearch,
  ProspectingConfig,
  ProspectingUsage
} from './types';

interface ProspectingTabProps {
  tenantSlug: string;
  tenantName: string;
  onNotify: (msg: string) => void;
  onOpenInbox: (phone: string) => void;
  onLeadConverted?: (client: any, action: 'client' | 'quote' | 'appointment') => void;
  realtimeTick?: number;
}

type FunnelFilterKey = 'ALL' | 'NEW' | 'APPROVED' | 'CONTACTED' | 'INTERESTED' | 'REJECTED';

const PROSPECT_SORT_OPTIONS = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'rating_desc', label: 'Melhor nota', icon: Star },
  { key: 'reviews_desc', label: 'Mais avaliações', icon: ArrowDownWideNarrow },
  { key: 'alpha_asc', label: 'Nome (A → Z)', icon: ArrowDownAZ },
  { key: 'distance_asc', label: 'Mais próximos', icon: MapPin }
];

const DEFAULT_CONFIG: ProspectingConfig = {
  offerPitch: '',
  targetAudience: '',
  qualificationCriteria:
    'Demonstrou interesse em saber mais, pediu orçamento, perguntou valores/disponibilidade ou pediu para falar com um atendente.',
  objectionHandling: '',
  messageMode: 'AI_PERSONALIZED',
  fixedTemplate:
    'Oi, pessoal da {nome_local}! Tudo bem? Aqui é da {empresa}. Vi vocês em {cidade} e queria saber se posso mandar uma ideia rápida de como ajudamos negócios de {segmento} por aí.',
  channels: { whatsapp: true, email: false },
  dailyLimit: 20,
  minDelaySeconds: 120,
  maxDelaySeconds: 300,
  windowStartHour: 8,
  windowEndHour: 19,
  whatsappInstanceOverride: '',
  paused: false
};

export const ProspectingTab: React.FC<ProspectingTabProps> = ({
  tenantSlug,
  onNotify,
  onOpenInbox,
  onLeadConverted,
  realtimeTick = 0
}) => {
  const confirm = useConfirmDialog();
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [statusFilter, setStatusFilter] = useState<FunnelFilterKey>('ALL');
  const [searchFilter, setSearchFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<string>('recent');
  const [query, setQuery] = useState('');

  const [searches, setSearches] = useState<ProspectSearch[]>([]);
  const [leads, setLeads] = useState<ProspectLead[]>([]);
  const [counts, setCounts] = useState<ProspectCounts>({
    all: 0,
    NEW: 0,
    APPROVED: 0,
    QUEUED: 0,
    CONTACTED: 0,
    INTERESTED: 0,
    REJECTED: 0,
    CONVERTED: 0
  });
  const [usage, setUsage] = useState<ProspectingUsage | null>(null);
  const [config, setConfig] = useState<ProspectingConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);

  // Seleção múltipla (Tabela e Cards)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const lastClickedIdxRef = useRef<number | null>(null);
  const contentAreaRef = useRef<HTMLDivElement>(null);

  // Modais e menu de contexto
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [previewLeadIds, setPreviewLeadIds] = useState<string[] | null>(null);
  const [activeLead, setActiveLead] = useState<ProspectLead | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; lead: ProspectLead } | null>(null);
  const [rowMenuLead, setRowMenuLead] = useState<{ x: number; y: number; lead: ProspectLead } | null>(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const params = new URLSearchParams({
          status: statusFilter,
          sort: sortBy
        });
        if (searchFilter && searchFilter !== 'ALL') params.set('searchId', searchFilter);
        if (query.trim()) params.set('q', query.trim());

        const [leadsRes, searchesRes, cfgRes] = await Promise.all([
          apiFetch(
            `/api/tenants/${tenantSlug}/prospecting/leads?${params.toString()}`
          ),
          apiFetch(
            `/api/tenants/${tenantSlug}/prospecting/searches`
          ),
          apiFetch(
            `/api/tenants/${tenantSlug}/prospecting/config`
          )
        ]);
        setLeads(leadsRes.leads || []);
        setCounts(leadsRes.counts || counts);
        setUsage(leadsRes.usage || null);
        setSearches(searchesRes.searches || []);
        if (cfgRes.config) setConfig(cfgRes.config);
      } catch (err: any) {
        if (!silent) onNotify(err?.message || 'Erro ao carregar prospecção.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [tenantSlug, statusFilter, sortBy, searchFilter, query]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  useEffect(() => {
    if (realtimeTick > 0) {
      void loadAll(true);
    }
  }, [realtimeTick]);

  // Limpa seleções ao clicar fora da tabela/cards
  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-prospect-menu]') || target.closest('[data-prospect-keep-selection]')) {
        return;
      }
      if (contentAreaRef.current && !contentAreaRef.current.contains(target)) {
        setSelectedIds([]);
      }
      setContextMenu(null);
      setRowMenuLead(null);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setContextMenu(null);
        setRowMenuLead(null);
        setSelectedIds([]);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  const searchOptions = useMemo(
    () => [
      { value: 'ALL', label: 'Todas as buscas' },
      ...searches.map((s) => ({
        value: s.id,
        label: `${s.title}${s.status === 'RUNNING' || s.status === 'ENRICHING' ? ' (buscando...)' : ''}`
      }))
    ],
    [searches]
  );

  const runningSearch = useMemo(
    () => searches.find((s) => s.status === 'RUNNING' || s.status === 'ENRICHING') || null,
    [searches]
  );

  const approvedSelectedCount = useMemo(() => {
    if (selectedIds.length > 0) return selectedIds.length;
    return counts.APPROVED;
  }, [selectedIds.length, counts.APPROVED]);

  function handleRowClick(lead: ProspectLead, idx: number, e: React.MouseEvent) {
    if (e.shiftKey && lastClickedIdxRef.current !== null) {
      const start = Math.min(lastClickedIdxRef.current, idx);
      const end = Math.max(lastClickedIdxRef.current, idx);
      const sliceIds = leads.slice(start, end + 1).map((l) => l.id);
      setSelectedIds((prev) => Array.from(new Set([...prev, ...sliceIds])));
    } else if (e.ctrlKey || e.metaKey) {
      setSelectedIds((prev) =>
        prev.includes(lead.id) ? prev.filter((id) => id !== lead.id) : [...prev, lead.id]
      );
      lastClickedIdxRef.current = idx;
    } else {
      setSelectedIds([lead.id]);
      lastClickedIdxRef.current = idx;
    }
  }

  function openMenuAt(
    e: React.MouseEvent,
    lead: ProspectLead,
    setter: React.Dispatch<React.SetStateAction<{ x: number; y: number; lead: ProspectLead } | null>>
  ) {
    e.preventDefault();
    e.stopPropagation();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setter({
      x: Math.max(12, Math.min(e.clientX, vw - 228)),
      y: Math.max(12, Math.min(e.clientY, vh - 344)),
      lead
    });
  }

  async function handleBulkStatus(ids: string[], status: string, label: string) {
    if (ids.length === 0) return;
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/leads/bulk-status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ leadIds: ids, status })
        }
      );
      const extra = res.skippedOptOut ? ` (${res.skippedOptOut} bloqueado(s) em Não Contatar)` : '';
      onNotify(`${res.updatedCount} empresa(s) marcada(s) como ${label}.${extra}`);
      setSelectedIds([]);
      await loadAll(true);
    } catch (err: any) {
      onNotify(err?.message || 'Não foi possível atualizar status.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    if (ids.length === 0) return;
    const ok = await confirm({
      title: `Excluir ${ids.length} empresa(s)?`,
      message: 'Os registros selecionados serão removidos da lista de prospecção.',
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/leads`, {
        method: 'DELETE',
        body: JSON.stringify({ leadIds: ids })
      });
      onNotify('Registros excluídos.');
      setSelectedIds([]);
      await loadAll(true);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao excluir.');
    }
  }

  async function handleTogglePause() {
    try {
      const endpoint = usage?.paused ? 'resume' : 'pause';
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/outreach/${endpoint}`, { method: 'POST' });
      onNotify(usage?.paused ? 'Fila de prospecção retomada.' : 'Fila de prospecção pausada.');
      await loadAll(true);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao alternar fila.');
    }
  }

  async function handleConvertAndAction(lead: ProspectLead, action: 'client' | 'quote' | 'appointment') {
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}/convert`,
        { method: 'POST' }
      );
      onNotify(
        res.alreadyExisted
          ? `Vinculado ao cliente existente: ${res.client.tradeName}.`
          : `Cliente criado: ${res.client.tradeName}.`
      );
      await loadAll(true);
      onLeadConverted?.(res.client, action);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao converter lead.');
    }
  }

  async function handlePromote(lead: ProspectLead) {
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}/promote`,
        { method: 'POST' }
      );
      onNotify('Conversa promovida para Conversas.');
      await loadAll(true);
      if (res.customerPhone) onOpenInbox(res.customerPhone);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao mover conversa.');
    }
  }

  const funnelChips: Array<{ key: FunnelFilterKey; label: string; count: number; dot: string }> = [
    { key: 'ALL', label: 'Todos', count: counts.all, dot: 'bg-[var(--nx-text)]' },
    { key: 'NEW', label: 'Novos', count: counts.NEW, dot: 'bg-zinc-500' },
    { key: 'APPROVED', label: 'Aprovados', count: counts.APPROVED, dot: 'bg-sky-500' },
    { key: 'CONTACTED', label: 'Em contato', count: counts.CONTACTED + counts.QUEUED, dot: 'bg-violet-500' },
    { key: 'INTERESTED', label: 'Interessados', count: counts.INTERESTED, dot: 'bg-emerald-500' },
    { key: 'REJECTED', label: 'Negados', count: counts.REJECTED, dot: 'bg-rose-500' }
  ];

  const menuTargetIds = (lead: ProspectLead) =>
    selectedIds.includes(lead.id) && selectedIds.length > 1 ? selectedIds : [lead.id];

  const activeContextMenu = contextMenu || rowMenuLead;

  return (
    <div className="space-y-4">
      {/* Toolbar Unificada NEO (padrão Vendas / Cobranças) */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-3 sm:px-4 sm:py-3 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2.5 mr-auto min-w-0">
          <Radar className="w-5 h-5 text-[var(--nx-text)] shrink-0" />
          <h1 className="text-lg font-bold text-[var(--nx-text)] tracking-tight truncate">
            Prospecção
          </h1>
        </div>

        <div className="relative w-full sm:w-56 lg:w-64">
          <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar empresa, bairro..."
            className="nx-search-input w-full"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searches.length > 0 && (
          <div className="w-full sm:w-44">
            <CustomSelect
              variant="compact"
              value={searchFilter}
              onChange={setSearchFilter}
              options={searchOptions}
              placeholder="Todas as buscas"
              menuMinWidth={240}
            />
          </div>
        )}

        <NeoSortButton
          value={sortBy}
          options={PROSPECT_SORT_OPTIONS}
          onChange={setSortBy}
          defaultLabel="Filtrar"
        />

        {/* Seletor de visualização (altura h-10 alinhada ao padrão da toolbar) */}
        <div
          role="radiogroup"
          aria-label="Alternar visualização"
          className="h-10 p-1 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] inline-flex items-center gap-0.5 shrink-0"
        >
          <button
            type="button"
            role="radio"
            aria-checked={viewMode === 'cards'}
            onClick={() => setViewMode('cards')}
            title="Visualização em cards"
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
              viewMode === 'cards'
                ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] shadow-sm'
                : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            title="Visualização em tabela"
            className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
              viewMode === 'table'
                ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] shadow-sm'
                : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
            }`}
          >
            <List className="w-3.5 h-3.5 shrink-0" />
            <span>Tabela</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setConfigModalOpen(true)}
          aria-label="Configurar IA"
          title="Configurar IA e cadência"
          className="h-10 px-3.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Configurar IA</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchModalOpen(true)}
          className="nx-btn-primary h-10 px-3 sm:pl-3.5 sm:pr-[18px] justify-center text-xs leading-none whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="leading-none">Nova busca</span>
        </button>
      </div>

      {/* Progresso da busca ativa */}
      {runningSearch && (
        <div className="rounded-xl border border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/40 px-4 py-2.5 flex items-center gap-2.5 text-xs text-[var(--nx-text)]">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>
            <strong>{runningSearch.title}</strong>:{' '}
            {runningSearch.status === 'ENRICHING'
              ? 'buscando Instagram, Facebook e e-mail nos sites encontrados...'
              : 'coletando empresas da região selecionada no Google Maps...'}
          </span>
        </div>
      )}

      {/* Container Principal (Funil + Lista/Cards) */}
      <div
        ref={contentAreaRef}
        className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden"
      >
        {/* Barra de Funil & Fila Anti-Ban (chips no padrão exato de Vendas / Cobranças) */}
        <div className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {funnelChips.map((chip) => {
              const active = statusFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setStatusFilter(chip.key)}
                  className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
                    active
                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      chip.key === 'ALL' && active ? 'bg-[#D4FF00] dark:bg-[#0A0A0B]' : chip.dot
                    }`}
                  />
                  <span>{chip.label}</span>
                  <span
                    className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full text-[10px] leading-none tabular-data ${
                      active
                        ? 'bg-white/15 text-current dark:bg-black/15'
                        : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                    }`}
                  >
                    {chip.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {usage && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] text-[11px] text-[var(--nx-muted)] tabular-data">
                <span>
                  Hoje: <strong className="text-[var(--nx-text)]">{usage.dailyUsed}/{usage.dailyLimit}</strong>
                </span>
                {(usage.queuedCount > 0 || usage.paused) && (
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="ml-1 inline-flex items-center gap-1 font-semibold text-[var(--nx-text)] hover:underline"
                    title={usage.paused ? 'Retomar fila' : 'Pausar fila'}
                  >
                    {usage.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    {usage.paused ? 'Retomar' : 'Pausar'}
                  </button>
                )}
              </div>
            )}

            {approvedSelectedCount > 0 && (
              <button
                type="button"
                data-prospect-keep-selection
                onClick={() =>
                  setPreviewLeadIds(selectedIds.length > 0 ? selectedIds : [])
                }
                className="h-9 sm:h-8 px-3.5 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-[11.5px] font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {selectedIds.length > 0
                    ? `Prospectar (${selectedIds.length})`
                    : `Revisar & Prospectar (${counts.APPROVED})`}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Barra de ações em massa quando há seleção */}
        {selectedIds.length > 0 && (
          <div
            data-prospect-keep-selection
            className="px-4 py-2.5 border-b border-[var(--nx-border)] bg-[var(--nx-volt-surface)]/35 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="font-semibold text-[var(--nx-text)] tabular-data">
              {selectedIds.length} {selectedIds.length === 1 ? 'empresa selecionada' : 'empresas selecionadas'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleBulkStatus(selectedIds, 'APPROVED', 'Aprovado')}
                className="h-8 px-2.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5" /> Aprovar
              </button>
              <button
                type="button"
                onClick={() => void handleBulkStatus(selectedIds, 'DISCARDED', 'Descartado')}
                className="h-8 px-2.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Descartar
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="h-8 px-2.5 rounded-lg text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
              >
                Limpar
              </button>
            </div>
          </div>
        )}

        {/* Estado de carregamento ou vazio */}
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Carregando empresas prospectadas...</span>
          </div>
        ) : leads.length === 0 ? (
          <div className="py-16 px-4 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-[var(--nx-subtle)]">
              <Radar className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-[var(--nx-text)]">
                Nenhuma empresa nesta lista
              </div>
              <p className="text-xs text-[var(--nx-muted)] max-w-md mx-auto">
                Clique em <strong>+ Nova busca</strong> para escolher o nicho e a região no mapa.
                Você revisa cada estabelecimento antes de a IA iniciar qualquer contato.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Nova busca</span>
            </button>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4 bg-[var(--nx-bg)]/45">
            {leads.map((lead) => {
              const meta = PROSPECT_STATUS_META[lead.status] || PROSPECT_STATUS_META.NEW;
              const isSelected = selectedIds.includes(lead.id);
              return (
                <div
                  key={lead.id}
                  onContextMenu={(e) => openMenuAt(e, lead, setContextMenu)}
                  className={`rounded-2xl border overflow-hidden bg-[var(--nx-surface)] flex flex-col transition-all ${
                    isSelected
                      ? 'border-[#84CC16] ring-2 ring-[#D4FF00]/45'
                      : 'border-[var(--nx-border)] hover:border-[var(--nx-text)]/30'
                  }`}
                >
                  {/* Foto */}
                  <div
                    onClick={() => setActiveLead(lead)}
                    className="relative h-36 bg-[var(--nx-bg)] overflow-hidden cursor-pointer border-b border-[var(--nx-border)]"
                  >
                    {lead.photoUrl ? (
                      <img
                        src={lead.photoUrl}
                        alt={lead.name}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[var(--nx-subtle)]">
                        <Building2 className="w-8 h-8 opacity-35" />
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          aria-label={`Selecionar ${lead.name}`}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            e.stopPropagation();
                            setSelectedIds((prev) =>
                              prev.includes(lead.id) ? prev.filter((id) => id !== lead.id) : [...prev, lead.id]
                            );
                          }}
                          className="nx-checkbox shrink-0"
                        />
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border backdrop-blur-sm ${meta.pillClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </div>
                      {lead.rating !== null && lead.rating !== undefined && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-black/65 text-white tabular-data">
                          <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                          {lead.rating.toFixed(1)} ({lead.reviewCount || 0})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Conteúdo */}
                  <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setActiveLead(lead)}
                        className="text-left text-[13px] font-bold text-[var(--nx-text)] hover:underline line-clamp-1"
                      >
                        {lead.name}
                      </button>
                      <div className="text-[11px] text-[var(--nx-muted)] truncate mt-0.5">
                        {[lead.category, lead.neighborhood || lead.city].filter(Boolean).join(' · ')}
                        {lead.distanceKm !== null && lead.distanceKm !== undefined
                          ? ` · ${lead.distanceKm.toFixed(1)} km`
                          : ''}
                      </div>
                    </div>

                    {lead.aiSummary && (
                      <div className="px-2.5 py-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] text-[11px] text-[var(--nx-text)] line-clamp-3 leading-snug">
                        {lead.aiSummary}
                      </div>
                    )}

                    {/* Canais detectados */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(lead.whatsappPhone || lead.phone) && (
                        <span className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-emerald-600 dark:text-emerald-400" title={`Tel/WhatsApp: +${lead.whatsappPhone || lead.phone}`}>
                          <MessageSquare className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {lead.instagramUrl && (
                        <a
                          href={lead.instagramUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-pink-600"
                          title="Instagram"
                        >
                          <Instagram className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {lead.facebookUrl && (
                        <a
                          href={lead.facebookUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-blue-600"
                          title="Facebook"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {lead.website && (
                        <a
                          href={lead.website}
                          target="_blank"
                          rel="noreferrer"
                          className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)]"
                          title="Site"
                        >
                          <Globe className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {lead.email && (
                        <span className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-sky-600 dark:text-sky-400" title={lead.email}>
                          <Mail className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>

                    {/* Rodapé */}
                    <div className="mt-auto pt-2.5 border-t border-[var(--nx-border)] flex items-center gap-1.5">
                      {lead.status === 'NEW' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleBulkStatus([lead.id], 'APPROVED', 'Aprovado')}
                            className="flex-1 min-w-0 h-10 sm:h-9 px-2.5 rounded-lg bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:brightness-95 whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                            <span>Aprovar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkStatus([lead.id], 'DISCARDED', 'Descartado')}
                            className="h-10 sm:h-9 px-3 rounded-lg border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-xs sm:text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] whitespace-nowrap shrink-0"
                          >
                            Descartar
                          </button>
                        </>
                      ) : lead.status === 'INTERESTED' || lead.status === 'HOT' || lead.status === 'CONVERTED' ? (
                        <button
                          type="button"
                          onClick={() => handlePromote(lead)}
                          className="flex-1 h-10 sm:h-9 rounded-lg bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] text-xs sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Abrir conversa
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveLead(lead)}
                          className="flex-1 h-10 sm:h-9 rounded-lg border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-xs sm:text-[11px] font-medium text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Ver detalhes
                        </button>
                      )}
                      <button
                        type="button"
                        data-prospect-menu
                        onClick={(e) => openMenuAt(e, lead, setRowMenuLead)}
                        aria-label="Mais ações"
                        className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg border border-transparent hover:bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] shrink-0"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/60 text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                  <th className="py-2.5 px-4">Estabelecimento</th>
                  <th className="py-2.5 px-3">Localização</th>
                  <th className="py-2.5 px-3">Canais</th>
                  <th className="py-2.5 px-3">Nota</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nx-border)] text-xs">
                {leads.map((lead, idx) => {
                  const meta = PROSPECT_STATUS_META[lead.status] || PROSPECT_STATUS_META.NEW;
                  const isSelected = selectedIds.includes(lead.id);
                  return (
                    <tr
                      key={lead.id}
                      onClick={(e) => handleRowClick(lead, idx, e)}
                      onContextMenu={(e) => openMenuAt(e, lead, setContextMenu)}
                      className={`cursor-pointer select-none transition-colors ${
                        isSelected
                          ? 'bg-[var(--nx-volt-surface)]/55'
                          : 'bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)]/55'
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg overflow-hidden border border-[var(--nx-border)] bg-[var(--nx-bg)] shrink-0 flex items-center justify-center">
                            {lead.photoUrl ? (
                              <img src={lead.photoUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <Building2 className="w-4 h-4 text-[var(--nx-subtle)]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--nx-text)] truncate max-w-[220px]">
                              {lead.name}
                            </div>
                            <div className="text-[11px] text-[var(--nx-muted)] truncate max-w-[220px]">
                              {lead.category || 'Sem categoria'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--nx-muted)] whitespace-nowrap">
                        {[lead.neighborhood, lead.city].filter(Boolean).join(', ') || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          {(lead.whatsappPhone || lead.phone) && (
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          )}
                          {lead.instagramUrl && <Instagram className="w-3.5 h-3.5 text-pink-600" />}
                          {lead.facebookUrl && <ExternalLink className="w-3.5 h-3.5 text-blue-600" />}
                          {lead.website && <Globe className="w-3.5 h-3.5 text-[var(--nx-muted)]" />}
                          {lead.email && <Mail className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 tabular-data whitespace-nowrap">
                        {lead.rating !== null && lead.rating !== undefined ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--nx-text)]">
                            <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                            {lead.rating.toFixed(1)}
                            <span className="text-[var(--nx-subtle)] font-normal">({lead.reviewCount || 0})</span>
                          </span>
                        ) : (
                          <span className="text-[var(--nx-subtle)]">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.pillClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveLead(lead);
                            }}
                            title="Ver detalhes"
                            className="w-7 h-7 rounded-lg hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            data-prospect-menu
                            onClick={(e) => openMenuAt(e, lead, setRowMenuLead)}
                            aria-label="Menu de ações"
                            className="w-7 h-7 rounded-lg hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Menu de Contexto / Dropdown de Ações (Portal) */}
      {activeContextMenu &&
        createPortal(
          <div
            data-prospect-menu
            style={{ left: activeContextMenu.x, top: activeContextMenu.y }}
            className="fixed z-[1300] w-52 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-xl p-1.5 text-xs"
          >
            <button
              type="button"
              onClick={() => {
                setActiveLead(activeContextMenu.lead);
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <Eye className="w-3.5 h-3.5" />
              Ver detalhes
            </button>
            <button
              type="button"
              onClick={() => {
                void handleBulkStatus(menuTargetIds(activeContextMenu.lead), 'APPROVED', 'Aprovado');
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-emerald-700 dark:text-emerald-300 hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <Check className="w-3.5 h-3.5" />
              Aprovar{menuTargetIds(activeContextMenu.lead).length > 1 ? ` (${menuTargetIds(activeContextMenu.lead).length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewLeadIds(menuTargetIds(activeContextMenu.lead));
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              Revisar & Prospectar
            </button>
            <button
              type="button"
              onClick={() => {
                void handlePromote(activeContextMenu.lead);
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Mover p/ Conversas
            </button>
            <button
              type="button"
              onClick={() => {
                void handleConvertAndAction(activeContextMenu.lead, 'client');
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Criar Cliente
            </button>
            <div className="my-1 border-t border-[var(--nx-border)]" />
            <button
              type="button"
              onClick={() => {
                void handleBulkStatus(menuTargetIds(activeContextMenu.lead), 'DISCARDED', 'Descartado');
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <X className="w-3.5 h-3.5" />
              Descartar
            </button>
            <button
              type="button"
              onClick={() => {
                void handleBulkStatus(menuTargetIds(activeContextMenu.lead), 'OPT_OUT', 'Não Contatar');
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-amber-700 dark:text-amber-300 hover:bg-[var(--nx-surface-alt)] flex items-center gap-2"
            >
              <Ban className="w-3.5 h-3.5" />
              Não contatar
            </button>
            <button
              type="button"
              onClick={() => {
                void handleBulkDelete(menuTargetIds(activeContextMenu.lead));
                setContextMenu(null);
                setRowMenuLead(null);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-rose-600 hover:bg-rose-500/10 flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          </div>,
          document.body
        )}

      {/* Modais */}
      <ProspectSearchModal
        open={searchModalOpen}
        tenantSlug={tenantSlug}
        usage={usage}
        onClose={() => setSearchModalOpen(false)}
        onCreated={() => void loadAll(true)}
        onNotify={onNotify}
      />

      <ProspectConfigModal
        open={configModalOpen}
        tenantSlug={tenantSlug}
        initialConfig={config}
        onClose={() => setConfigModalOpen(false)}
        onSaved={(next) => {
          setConfig(next);
          void loadAll(true);
        }}
        onNotify={onNotify}
      />

      <ProspectOutreachPreviewModal
        open={previewLeadIds !== null}
        tenantSlug={tenantSlug}
        leadIds={previewLeadIds || []}
        onClose={() => setPreviewLeadIds(null)}
        onLaunched={() => {
          setSelectedIds([]);
          void loadAll(true);
        }}
        onNotify={onNotify}
      />

      <ProspectLeadDetailDrawer
        lead={activeLead}
        tenantSlug={tenantSlug}
        onClose={() => setActiveLead(null)}
        onUpdated={() => loadAll(true)}
        onOpenInbox={onOpenInbox}
        onConvertAndAction={handleConvertAndAction}
        onNotify={onNotify}
      />
    </div>
  );
};
