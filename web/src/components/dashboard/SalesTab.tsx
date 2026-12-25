import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpZA,
  Check,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Copy,
  Download,
  Edit3,
  FileDown,
  FilePen,
  History,
  Loader2,
  Mail,
  MoreVertical,
  Plus,
  Search,
  Send,
  SlidersHorizontal,
  Store,
  Trash2
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../../lib/api';
import { useConfirmDialog } from '../ConfirmDialogProvider';
import {
  NeoMonthPickerButton,
  NeoSortButton,
  formatMonthDisplay
} from '../NeoToolbarControls';
import { ClientItem } from './ClientsTab';
import { WhatsAppContactItem } from './WhatsAppContactsTab';
import { SaleQuoteModal } from './sales/SaleQuoteModal';
import { GenerateBillingModal } from './sales/GenerateBillingModal';
import { SalesFormConfigModal } from './sales/SalesFormConfigModal';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  EquipmentItem,
  QuoteStatusKey,
  SalesQuoteConfig,
  SalesQuoteItem
} from './sales/types';

interface SalesTabProps {
  tenantSlug: string;
  tenantName: string;
  isSuperAdmin: boolean;
  quotes: SalesQuoteItem[];
  salesConfig: SalesQuoteConfig;
  clients: ClientItem[];
  whatsappContacts: WhatsAppContactItem[];
  services: Array<{ id: string; name: string; price?: number; active?: boolean }>;
  professionals: Array<{ id: string; name: string; role?: string; active?: boolean; availableScopes?: string[] }>;
  equipment: EquipmentItem[];
  onRefresh: () => Promise<void>;
  onRefreshBillings?: () => Promise<void>;
  onConfigUpdated: (nextConfig: SalesQuoteConfig) => Promise<void> | void;
  onNotify: (msg: string) => void;
  onOpenClient: (target: {
    clientId?: string | null;
    customerName?: string | null;
    customerDocument?: string | null;
    customerPhone?: string | null;
    initialTab?: 'data' | 'history';
  }) => void;
}

type StatusFilterKey = 'ALL' | QuoteStatusKey;
type SortOptionKey =
  | 'recent'
  | 'oldest'
  | 'amount_desc'
  | 'amount_asc'
  | 'alpha_asc'
  | 'alpha_desc';

const WhatsAppLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 32 32" className={`${className} shrink-0`} fill="currentColor" aria-hidden="true">
    <path d="M16.002 3C8.832 3 3 8.832 3 16.002c0 2.295.6 4.534 1.74 6.508L3 29l6.68-1.712A12.95 12.95 0 0 0 16.002 29C23.17 29 29 23.17 29 16.002 29 8.832 23.17 3 16.002 3Zm0 23.62c-1.99 0-3.938-.535-5.635-1.547l-.404-.24-3.964 1.016 1.058-3.864-.263-.42a10.56 10.56 0 0 1-1.622-5.563c0-5.862 4.77-10.632 10.63-10.632 2.84 0 5.51 1.106 7.518 3.114a10.563 10.563 0 0 1 3.112 7.518c0 5.86-4.77 10.618-10.43 10.618Zm5.83-7.95c-.32-.16-1.89-.932-2.182-1.04-.293-.106-.506-.16-.72.16-.212.32-.824 1.04-1.01 1.253-.186.214-.373.24-.692.08-.32-.16-1.35-.498-2.572-1.588-.95-.847-1.592-1.894-1.778-2.214-.187-.32-.02-.493.14-.652.144-.143.32-.373.48-.56.16-.186.213-.32.32-.533.106-.214.053-.4-.027-.56-.08-.16-.72-1.733-.986-2.373-.26-.623-.523-.538-.72-.548l-.613-.01c-.213 0-.56.08-.853.4-.293.32-1.12 1.093-1.12 2.666 0 1.572 1.146 3.092 1.306 3.306.16.213 2.256 3.445 5.465 4.83.763.33 1.36.526 1.825.674.766.244 1.464.21 2.015.127.615-.092 1.89-.773 2.156-1.52.266-.746.266-1.386.186-1.52-.08-.133-.293-.213-.613-.373Z" />
  </svg>
);

function cleanQuoteCode(raw?: string | null): string {
  return String(raw || '').trim().replace(/^#/, '');
}

const SALES_SORT_OPTIONS = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'oldest', label: 'Mais antigos', icon: History },
  { key: 'amount_desc', label: 'Maior valor', icon: ArrowDownWideNarrow },
  { key: 'amount_asc', label: 'Menor valor', icon: ArrowUpNarrowWide },
  { key: 'alpha_asc', label: 'Cliente (A → Z)', icon: ArrowDownAZ },
  { key: 'alpha_desc', label: 'Cliente (Z → A)', icon: ArrowUpZA }
];

const QUOTE_STATUS_META: Record<
  QuoteStatusKey,
  { label: string; pillClass: string; dotClass: string }
> = {
  IN_PROGRESS: {
    label: 'Em andamento',
    pillClass:
      'bg-sky-100/90 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/35',
    dotClass: 'bg-sky-500'
  },
  FINALIZED: {
    label: 'Finalizados',
    pillClass:
      'bg-emerald-100/90 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35',
    dotClass: 'bg-emerald-500'
  },
  DRAFT: {
    label: 'Rascunho',
    pillClass:
      'bg-zinc-200/80 text-zinc-700 border-zinc-300 dark:bg-zinc-700/40 dark:text-zinc-300 dark:border-zinc-600/40',
    dotClass: 'bg-zinc-400'
  }
};

function getTodayIsoBrt(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatMoneyBrl(val?: number | null): string {
  if (val === undefined || val === null || !Number.isFinite(Number(val))) return '—';
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatMoneyStrict(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBr(raw?: string | null): string {
  const s = String(raw || '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return s || '—';
}

function extractYearMonthKey(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}`;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

function normalizeStr(v?: string | null): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function clampMenuPos(x: number, y: number, w = 225, h = 250) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    left: Math.max(10, Math.min(x, vw - w - 10)),
    top: Math.max(10, Math.min(y, vh - h - 10))
  };
}

export const SalesTab: React.FC<SalesTabProps> = ({
  tenantSlug,
  tenantName,
  isSuperAdmin,
  quotes,
  salesConfig,
  clients,
  whatsappContacts,
  services,
  professionals,
  equipment,
  onRefresh,
  onRefreshBillings,
  onConfigUpdated,
  onNotify,
  onOpenClient
}) => {
  const confirm = useConfirmDialog();
  const todayIso = useMemo(() => getTodayIsoBrt(), []);
  const currentMonthStr = todayIso.slice(0, 7);

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusFilterKey>('ALL');
  const [sortBy, setSortBy] = useState<SortOptionKey>('recent');
  const [monthFilter, setMonthFilter] = useState<string>(currentMonthStr);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modais
  const [modalOpen, setModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState<SalesQuoteItem | null>(null);
  const [billingModalQuote, setBillingModalQuote] = useState<SalesQuoteItem | null>(null);
  const [configModalOpen, setConfigModalOpen] = useState(false);

  // Popovers flutuantes
  const [statusPopover, setStatusPopover] = useState<{
    quoteId: string;
    current: QuoteStatusKey;
    left: number;
    top: number;
  } | null>(null);

  const [rowMenu, setRowMenu] = useState<{
    quote: SalesQuoteItem;
    left: number;
    top: number;
    showSendSub: boolean;
  } | null>(null);

  // Seleção múltipla + menu de contexto (botão direito) — padrão Cobranças
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const lastClickedIndexRef = useRef<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    targetIds: string[];
    left: number;
    top: number;
    showStatusSub: boolean;
    showSendSub: boolean;
  } | null>(null);

  useEffect(() => {
    const existingSet = new Set(quotes.map((q) => q.id));
    setSelectedIds((prev) => prev.filter((id) => existingSet.has(id)));
  }, [quotes]);

  useEffect(() => {
    const closeAll = () => {
      setStatusPopover(null);
      setRowMenu(null);
      setContextMenu(null);
    };
    const onWindowClick = (e: MouseEvent) => {
      closeAll();
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-selectable-row="true"], [data-selection-keep="true"], .nx-modal-backdrop, [role="dialog"]')) {
        setSelectedIds([]);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
        setSelectedIds([]);
      }
    };
    window.addEventListener('click', onWindowClick);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', closeAll, true);
    return () => {
      window.removeEventListener('click', onWindowClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', closeAll, true);
    };
  }, []);

  // Filtro de mês + busca (base para os contadores dos chips e para o resumo financeiro)
  const monthAndSearchFiltered = useMemo(() => {
    const q = normalizeStr(search);
    const qDigits = search.replace(/\D/g, '');

    return quotes.filter((item) => {
      if (monthFilter && monthFilter !== 'all') {
        const refMonth = extractYearMonthKey(item.quoteDate) || extractYearMonthKey(item.createdAt);
        if (refMonth !== monthFilter) return false;
      }

      if (q) {
        const servicesText = (item.selectedServices || []).map((s) => s.name).join(' ');
        const amountStr = item.totalAmount ? String(item.totalAmount).replace('.', ',') : '';
        const haystack = normalizeStr(
          `${item.code} ${item.customerName} ${item.customerDocument || ''} ${item.customerPhone || ''} ${item.customerEmail || ''} ${servicesText} ${amountStr}`
        );
        const docDigits = String(item.customerDocument || '').replace(/\D/g, '');
        if (!haystack.includes(q) && !(qDigits.length >= 3 && docDigits.includes(qDigits))) {
          return false;
        }
      }

      return true;
    });
  }, [quotes, monthFilter, search]);

  // Resumo financeiro: Rascunho NÃO entra no Total (Total = Em andamento + Finalizados)
  const financialSummary = useMemo(() => {
    let inProgress = 0;
    let finalized = 0;
    let countInProgress = 0;
    let countFinalized = 0;
    let countDraft = 0;

    for (const item of monthAndSearchFiltered) {
      const val = Number(item.totalAmount) || 0;
      if (item.status === 'FINALIZED') {
        finalized += val;
        countFinalized += 1;
      } else if (item.status === 'DRAFT') {
        countDraft += 1;
      } else {
        inProgress += val;
        countInProgress += 1;
      }
    }

    return {
      inProgress,
      finalized,
      total: inProgress + finalized,
      counts: {
        all: monthAndSearchFiltered.length,
        inProgress: countInProgress,
        finalized: countFinalized,
        draft: countDraft
      }
    };
  }, [monthAndSearchFiltered]);

  const filteredAndSorted = useMemo(() => {
    const byStatus =
      statusTab === 'ALL'
        ? monthAndSearchFiltered
        : monthAndSearchFiltered.filter((q) => q.status === statusTab);

    return [...byStatus].sort((a, b) => {
      if (sortBy === 'oldest') return (a.codeNumber || 0) - (b.codeNumber || 0);
      if (sortBy === 'amount_desc') return (Number(b.totalAmount) || 0) - (Number(a.totalAmount) || 0);
      if (sortBy === 'amount_asc') return (Number(a.totalAmount) || 0) - (Number(b.totalAmount) || 0);
      if (sortBy === 'alpha_asc') return String(a.customerName || '').localeCompare(String(b.customerName || ''), 'pt-BR');
      if (sortBy === 'alpha_desc') return String(b.customerName || '').localeCompare(String(a.customerName || ''), 'pt-BR');
      return (b.codeNumber || 0) - (a.codeNumber || 0);
    });
  }, [monthAndSearchFiltered, statusTab, sortBy]);

  const statusFilterTabs: Array<{ key: StatusFilterKey; label: string; dot: string; count: number }> = [
    { key: 'ALL', label: 'Todos', dot: 'bg-[var(--nx-primary)]', count: financialSummary.counts.all },
    { key: 'IN_PROGRESS', label: 'Em andamento', dot: 'bg-sky-500', count: financialSummary.counts.inProgress },
    { key: 'FINALIZED', label: 'Finalizados', dot: 'bg-emerald-500', count: financialSummary.counts.finalized },
    { key: 'DRAFT', label: 'Rascunho', dot: 'bg-zinc-400', count: financialSummary.counts.draft }
  ];

  function openCreateModal() {
    setEditingQuote(null);
    setModalOpen(true);
  }

  function openEditModal(quote: SalesQuoteItem) {
    setEditingQuote(quote);
    setModalOpen(true);
  }

  async function handleStatusChange(quoteId: string, nextStatus: QuoteStatusKey) {
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quoteId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      await onRefresh();
      onNotify(`Status alterado para "${QUOTE_STATUS_META[nextStatus].label}".`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao alterar status.');
    }
  }

  async function handleDownloadPdf(quote: SalesQuoteItem) {
    setBusyId(quote.id);
    try {
      const codeClean = String(quote.code || '0000').replace('#', '');
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/sales/${quote.id}/pdf`,
        { method: 'GET' },
        `Orcamento_${codeClean}.pdf`
      );
      onNotify(`PDF baixado: ${savedName}`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao baixar PDF do orçamento.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    try {
      const monthLabel =
        monthFilter === 'all' ? 'Todos os meses' : formatMonthDisplay(monthFilter);
      const statusLabel =
        statusTab === 'ALL' ? 'Todos' : QUOTE_STATUS_META[statusTab].label;
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/sales/export-pdf`,
        {
          method: 'POST',
          body: JSON.stringify({
            ids: filteredAndSorted.map((q) => q.id),
            monthLabel,
            statusLabel
          })
        },
        'Relatorio_Vendas.pdf'
      );
      onNotify(`Relatório exportado: ${savedName}`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao exportar relatório de vendas.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleDuplicate(quote: SalesQuoteItem) {
    setBusyId(quote.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/duplicate`, {
        method: 'POST'
      });
      await onRefresh();
      onNotify(`Orçamento duplicado como ${res?.quote?.code || 'novo registro'}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao duplicar orçamento.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendWhatsApp(quote: SalesQuoteItem) {
    if (!quote.customerPhone) return;
    setBusyId(quote.id);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/send-whatsapp`, {
        method: 'POST',
        timeoutMs: 30000
      });
      await onRefresh();
      onNotify(`Orçamento ${quote.code} enviado no WhatsApp (${quote.customerPhone})!`);
    } catch (err: any) {
      onNotify(err?.message || 'Não foi possível enviar no WhatsApp agora.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendEmail(quote: SalesQuoteItem) {
    if (!quote.customerEmail) return;
    setBusyId(quote.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/send-email`, {
        method: 'POST',
        timeoutMs: 25000
      });
      if (res?.fallbackMailto) {
        // Fallback amigável quando RESEND_API_KEY não está configurada: baixa o PDF + abre e-mail preenchido
        await handleDownloadPdf(quote);
        const mailto = `mailto:${encodeURIComponent(res.email)}?subject=${encodeURIComponent(res.subject || '')}&body=${encodeURIComponent(res.body || '')}`;
        window.open(mailto, '_blank', 'noopener,noreferrer');
        onNotify('PDF baixado e rascunho de e-mail aberto (anexe o PDF no seu provedor).');
      } else {
        await onRefresh();
        onNotify(`Orçamento ${quote.code} enviado para ${quote.customerEmail}!`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar orçamento por e-mail.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateBilling(quote: SalesQuoteItem) {
    setBillingModalQuote(quote);
  }

  async function handleDelete(quote: SalesQuoteItem) {
    const ok = await confirm({
      title: `Excluir venda ${quote.code}`,
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: `Tem certeza que deseja excluir o orçamento ${quote.code} de "${quote.customerName}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}`, {
        method: 'DELETE'
      });
      await onRefresh();
      onNotify(`Orçamento ${quote.code} excluído.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao excluir orçamento.');
    }
  }

  function handleRowSelectClick(e: React.MouseEvent, index: number, id: string) {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, [data-interactive="true"]')) return;

    if (e.shiftKey && lastClickedIndexRef.current !== null) {
      const start = Math.min(lastClickedIndexRef.current, index);
      const end = Math.max(lastClickedIndexRef.current, index);
      const rangeIds = filteredAndSorted.slice(start, end + 1).map((q) => q.id);
      setSelectedIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
    } else if (e.ctrlKey || e.metaKey) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
      lastClickedIndexRef.current = index;
    } else {
      setSelectedIds((prev) => (prev.length === 1 && prev[0] === id ? [] : [id]));
      lastClickedIndexRef.current = index;
    }
  }

  function handleRowContextMenu(e: React.MouseEvent, quote: SalesQuoteItem) {
    e.preventDefault();
    e.stopPropagation();
    const targetIds =
      selectedIds.includes(quote.id) && selectedIds.length > 0 ? selectedIds : [quote.id];
    if (!selectedIds.includes(quote.id)) {
      setSelectedIds([quote.id]);
    }
    const pos = clampMenuPos(e.clientX, e.clientY, 255, 340);
    setStatusPopover(null);
    setRowMenu(null);
    setContextMenu({
      targetIds,
      left: pos.left,
      top: pos.top,
      showStatusSub: false,
      showSendSub: false
    });
  }

  const contextQuotes = useMemo(() => {
    if (!contextMenu) return [];
    const set = new Set(contextMenu.targetIds);
    return quotes.filter((q) => set.has(q.id));
  }, [contextMenu, quotes]);

  async function handleBulkStatusChange(ids: string[], nextStatus: QuoteStatusKey) {
    if (ids.length === 0) return;
    try {
      for (const id of ids) {
        await apiFetch(`/api/tenants/${tenantSlug}/sales/${id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        });
      }
      await onRefresh();
      onNotify(
        ids.length === 1
          ? `Status alterado para "${QUOTE_STATUS_META[nextStatus].label}".`
          : `Status de ${ids.length} vendas alterado para "${QUOTE_STATUS_META[nextStatus].label}".`
      );
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao alterar status.');
    }
  }

  async function handleBulkDelete(ids: string[]) {
    if (ids.length === 0) return;
    const targetQuotes = quotes.filter((q) => ids.includes(q.id));
    if (ids.length === 1 && targetQuotes[0]) {
      await handleDelete(targetQuotes[0]);
      setSelectedIds((prev) => prev.filter((id) => id !== ids[0]));
      return;
    }
    const ok = await confirm({
      title: `Excluir ${ids.length} vendas selecionadas`,
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: `Tem certeza que deseja excluir os ${ids.length} orçamentos selecionados?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      for (const id of ids) {
        await apiFetch(`/api/tenants/${tenantSlug}/sales/${id}`, {
          method: 'DELETE'
        });
      }
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
      await onRefresh();
      onNotify(`${ids.length} orçamentos excluídos.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao excluir orçamentos.');
    }
  }

  async function handleBulkExportPdf(ids: string[]) {
    if (ids.length === 0) return;
    if (ids.length === 1) {
      const q = quotes.find((item) => item.id === ids[0]);
      if (q) await handleDownloadPdf(q);
      return;
    }
    setExportingPdf(true);
    try {
      const monthLabel =
        monthFilter === 'all' ? 'Todos os meses' : formatMonthDisplay(monthFilter);
      const statusLabel =
        statusTab === 'ALL' ? 'Todos' : QUOTE_STATUS_META[statusTab].label;
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/sales/export-pdf`,
        {
          method: 'POST',
          body: JSON.stringify({
            ids,
            monthLabel,
            statusLabel
          })
        },
        'Vendas_Selecionadas.pdf'
      );
      onNotify(`Relatório exportado: ${savedName}`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao exportar vendas selecionadas.');
    } finally {
      setExportingPdf(false);
    }
  }

  function renderServiceSummary(quote: SalesQuoteItem) {
    const list = Array.isArray(quote.selectedServices) ? quote.selectedServices : [];
    if (list.length === 0) return <span className="text-[var(--nx-subtle)]">—</span>;
    const first = list[0]?.name || '';
    const extra = list.length - 1;
    return (
      <span
        className="inline-flex items-center gap-1.5 max-w-full"
        title={list.map((s) => s.name).join(', ')}
      >
        <span className="truncate text-[var(--nx-text)]">{first}</span>
        {extra > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] tabular-data shrink-0">
            +{extra}
          </span>
        )}
      </span>
    );
  }

  return (
    <div className="space-y-5 animate-fade-up" data-testid="sales-tab">
      {/* ================================================================= */}
      {/* TOPO / TOOLBAR EM CARD GLOBAL (Padrão Cobranças & Agenda) */}
      {/* ================================================================= */}
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5" data-testid="sales-header-card">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5">
              <Store className="w-5 h-5 text-[var(--nx-text)] shrink-0" />
              <h1 className="text-lg font-bold text-[var(--nx-text)] tracking-tight">Vendas</h1>
            </div>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setConfigModalOpen(true)}
                data-testid="sales-admin-config-mobile-btn"
                title="Personalizar campos do orçamento desta empresa (Admin)"
                aria-label="Personalizar orçamento"
                className="sm:hidden h-9 w-9 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-[var(--nx-text)] inline-flex items-center justify-center shrink-0"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-2 flex-1 xl:justify-end">
            {/* Linha 1 mobile: Busca + Mês ocupando 100% */}
            <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 xl:flex-initial">
              <div className="relative flex-1 min-w-0 sm:min-w-[200px] xl:w-[270px]">
                <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  inputMode="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  data-testid="sales-search-input"
                  placeholder="Pesquisar código, cliente, valor, CNPJ..."
                  className="nx-search-input w-full"
                />
              </div>

              <NeoMonthPickerButton
                value={monthFilter}
                onChange={setMonthFilter}
                allLabel="Todos"
                testId="sales-month-btn"
              />
            </div>

            {/* Linha 2 mobile: Filtrar + Exportar + Nova preenchendo toda a largura sem espaços vazios */}
            <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
              <NeoSortButton
                value={sortBy}
                options={SALES_SORT_OPTIONS}
                onChange={(k) => setSortBy(k as SortOptionKey)}
                defaultLabel="Filtrar"
                testId="sales-sort-btn"
                className="w-full sm:w-auto justify-center"
              />

              {/* Exportar PDF */}
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdf}
                data-testid="sales-export-btn"
                className="h-10 px-3 sm:pl-3.5 sm:pr-[18px] w-full sm:w-auto rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-xs font-semibold leading-none text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {exportingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-4 h-4 shrink-0" />
                )}
                <span className="leading-none">Exportar</span>
              </button>

              {/* Botão Personalizar Formulário (Somente Admin / Super Admin - Desktop) */}
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(true)}
                  data-testid="sales-admin-config-btn"
                  title="Personalizar campos do orçamento desta empresa (Admin)"
                  className="hidden sm:inline-flex h-10 px-3.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Personalizar</span>
                </button>
              )}

              {/* CTA Primário + Nova */}
              <button
                type="button"
                onClick={openCreateModal}
                data-testid="sales-add-btn"
                className="nx-btn-primary h-10 px-3 sm:pl-3.5 sm:pr-[18px] w-full sm:w-auto justify-center text-xs leading-none whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="leading-none">Nova</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* CARDS MOBILE (< md) */}
      {/* ================================================================= */}
      <div className="md:hidden space-y-3" data-testid="sales-mobile-list">
        {/* Resumo Financeiro Mobile refinado (sem + e =, tipografia leve) */}
        <div
          data-testid="sales-mobile-financial-summary"
          className="nx-spotlight-card px-3 py-3 grid grid-cols-3 divide-x divide-[var(--nx-border)] text-center"
        >
          <div className="px-1.5 min-w-0">
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Em andamento
            </div>
            <div className="text-[13px] font-semibold text-sky-600 dark:text-sky-400 tabular-data truncate">
              {formatMoneyStrict(financialSummary.inProgress)}
            </div>
          </div>
          <div className="px-1.5 min-w-0">
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Finalizados
            </div>
            <div className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-data truncate">
              {formatMoneyStrict(financialSummary.finalized)}
            </div>
          </div>
          <div className="px-1.5 min-w-0">
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Total
            </div>
            <div className="text-[13px] font-bold text-[var(--nx-text)] tabular-data truncate">
              {formatMoneyStrict(financialSummary.total)}
            </div>
          </div>
        </div>

        {/* Chips de status mobile com degradê suave nas laterais */}
        <div className="relative -mx-1">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-5 z-10 bg-gradient-to-r from-[var(--nx-bg)] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-bg)] to-transparent"
          />
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-2 py-0.5">
            {statusFilterTabs.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={`mob-${tab.key}`}
                  type="button"
                  onClick={() => setStatusTab(tab.key)}
                  className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
                    active
                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${tab.dot}`} />
                  <span className="leading-none">{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full text-[10px] leading-none tabular-data ${
                      active ? 'bg-white/15 text-current dark:bg-black/15' : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredAndSorted.length === 0 ? (
          <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-subtle)]">
            Nenhum orçamento encontrado para este filtro. Toque em "+ Nova" para criar.
          </div>
        ) : (
          filteredAndSorted.map((quote, idx) => {
            const stMeta = QUOTE_STATUS_META[quote.status] || QUOTE_STATUS_META.IN_PROGRESS;
            const isSelected = selectedIds.includes(quote.id);
            return (
              <div
                key={`mob-sale-${quote.id}`}
                data-selectable-row="true"
                onMouseDown={(e) => {
                  if (e.shiftKey) e.preventDefault();
                }}
                onClick={(e) => handleRowSelectClick(e, idx, quote.id)}
                onContextMenu={(e) => handleRowContextMenu(e, quote)}
                className={`nx-card-interactive p-4 !rounded-2xl space-y-2.5 cursor-pointer transition-colors ${
                  isSelected ? 'ring-2 ring-[var(--nx-primary)] bg-[var(--nx-primary-soft)]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--nx-muted)] tabular-data tracking-wide">
                        {cleanQuoteCode(quote.code)}
                      </span>
                      <span className="text-base font-bold text-[var(--nx-text)] tabular-data">
                        {formatMoneyBrl(quote.totalAmount)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenClient({
                          clientId: quote.clientId,
                          customerName: quote.customerName,
                          customerDocument: quote.customerDocument,
                          customerPhone: quote.customerPhone,
                          initialTab: 'data'
                        })
                      }
                      className="text-xs font-semibold text-[var(--nx-text)] hover:underline text-left truncate block max-w-full mt-0.5"
                    >
                      {quote.customerName}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 185, rect.bottom + 6, 185, 145);
                      setRowMenu(null);
                      setContextMenu(null);
                      setStatusPopover({
                        quoteId: quote.id,
                        current: quote.status,
                        left: pos.left,
                        top: pos.top
                      });
                    }}
                    className={`inline-flex items-center gap-2 h-7 pl-[9px] pr-3 rounded-full border text-[11px] font-semibold leading-none shrink-0 ${stMeta.pillClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${stMeta.dotClass}`} />
                    <span>{stMeta.label}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--nx-muted)] gap-2">
                  <span className="tabular-data">{formatDateBr(quote.quoteDate)}</span>
                  <div className="truncate max-w-[190px]">{renderServiceSummary(quote)}</div>
                </div>

                <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--nx-border)]">
                  <button
                    type="button"
                    onClick={() => openEditModal(quote)}
                    className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center"
                    aria-label="Editar orçamento"
                  >
                    <FilePen className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === quote.id}
                    onClick={() => handleDownloadPdf(quote)}
                    className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center"
                    aria-label="Baixar PDF"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busyId === quote.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 235);
                      setStatusPopover(null);
                      setContextMenu(null);
                      setRowMenu({ quote, left: pos.left, top: pos.top, showSendSub: false });
                    }}
                    className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center"
                    aria-label="Mais ações"
                  >
                    {busyId === quote.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <MoreVertical className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ================================================================= */}
      {/* TABELA DESKTOP (md+) */}
      {/* ================================================================= */}
      <div className="hidden md:block nx-spotlight-card overflow-hidden">
        {/* Barra de Status + Resumo Financeiro NA MESMA LINHA */}
        <div
          data-testid="sales-status-and-summary-bar"
          className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-4 flex-wrap"
        >
          {/* Esquerda: Chips de Status */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {statusFilterTabs.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`sales-status-tab-${tab.key}`}
                  onClick={() => setStatusTab(tab.key)}
                  className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
                    active
                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${tab.dot}`} />
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full text-[10px] leading-none tabular-data ${
                      active
                        ? 'bg-white/15 text-current dark:bg-black/15'
                        : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Direita (na mesma linha): Resumo financeiro limpo no padrão tipográfico NEO (sem + e =) */}
          <div
            data-testid="sales-financial-summary"
            className="flex items-center gap-4 shrink-0"
          >
            <div className="text-right">
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Em andamento
              </div>
              <div
                data-testid="sales-sum-in-progress"
                className="text-[13px] font-semibold text-sky-600 dark:text-sky-400 tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.inProgress)}
              </div>
            </div>

            <div className="w-px h-7 bg-[var(--nx-border)] shrink-0" aria-hidden="true" />

            <div className="text-right">
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Finalizados
              </div>
              <div
                data-testid="sales-sum-finalized"
                className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.finalized)}
              </div>
            </div>

            <div className="w-px h-7 bg-[var(--nx-border)] shrink-0" aria-hidden="true" />

            <div className="text-right">
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Total
              </div>
              <div
                data-testid="sales-sum-total"
                className="text-sm font-bold text-[var(--nx-text)] tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.total)}
              </div>
            </div>
          </div>
        </div>

        {/* Tabela de 7 Colunas: Código | Valor | Status | Data | Cliente | Serviço | Ações */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-muted)]">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Valor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Data</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Serviço</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-border)]">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[var(--nx-subtle)]">
                    Nenhum orçamento encontrado neste filtro. Clique em "+ Nova" para criar o primeiro orçamento.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((quote, idx) => {
                  const stMeta = QUOTE_STATUS_META[quote.status] || QUOTE_STATUS_META.IN_PROGRESS;
                  const isSelected = selectedIds.includes(quote.id);
                  return (
                    <tr
                      key={quote.id}
                      data-testid={`sales-row-${quote.id}`}
                      data-selectable-row="true"
                      onMouseDown={(e) => {
                        if (e.shiftKey) e.preventDefault();
                      }}
                      onClick={(e) => handleRowSelectClick(e, idx, quote.id)}
                      onContextMenu={(e) => handleRowContextMenu(e, quote)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--nx-primary-soft)]'
                          : 'hover:bg-[var(--nx-bg)]'
                      }`}
                    >
                      {/* 1. Código */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-bold text-[var(--nx-muted)] tabular-data tracking-wide">
                          {cleanQuoteCode(quote.code)}
                        </span>
                      </td>

                      {/* 2. Valor */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="font-bold text-[var(--nx-text)] tabular-data text-[13px]">
                          {formatMoneyBrl(quote.totalAmount)}
                        </span>
                      </td>

                      {/* 3. Status (pílula clicável) */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          data-testid={`sales-status-pill-${quote.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos = clampMenuPos(rect.left, rect.bottom + 6, 185, 145);
                            setRowMenu(null);
                            setContextMenu(null);
                            setStatusPopover({
                              quoteId: quote.id,
                              current: quote.status,
                              left: pos.left,
                              top: pos.top
                            });
                          }}
                          className={`inline-flex items-center gap-2 h-7 pl-[9px] pr-3 rounded-full border text-[11.5px] font-semibold leading-none transition-all hover:brightness-95 active:scale-95 ${stMeta.pillClass}`}
                          title="Clique para alterar o status"
                        >
                          <span className={`w-2 h-2 rounded-full shrink-0 ${stMeta.dotClass}`} />
                          <span className="leading-none">{stMeta.label}</span>
                        </button>
                      </td>

                      {/* 4. Data */}
                      <td className="py-3.5 px-4 whitespace-nowrap tabular-data text-[var(--nx-text)] font-medium">
                        {formatDateBr(quote.quoteDate)}
                      </td>

                      {/* 5. Cliente */}
                      <td className="py-3.5 px-4 max-w-[210px]">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenClient({
                              clientId: quote.clientId,
                              customerName: quote.customerName,
                              customerDocument: quote.customerDocument,
                              customerPhone: quote.customerPhone,
                              initialTab: 'data'
                            })
                          }
                          className="font-semibold text-[var(--nx-text)] hover:underline text-left truncate block max-w-full"
                          title="Abrir ficha do cliente"
                        >
                          {quote.customerName}
                        </button>
                      </td>

                      {/* 6. Serviço */}
                      <td className="py-3.5 px-4 max-w-[230px]">
                        {renderServiceSummary(quote)}
                      </td>

                      {/* 7. Ações: Editar (file-pen à esquerda) | Baixar PDF | Menu ⋮ */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            data-testid={`sales-edit-btn-${quote.id}`}
                            onClick={() => openEditModal(quote)}
                            title="Editar / Abrir venda"
                            aria-label="Editar orçamento"
                            className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0"
                          >
                            <FilePen className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            data-testid={`sales-download-btn-${quote.id}`}
                            disabled={busyId === quote.id}
                            onClick={() => handleDownloadPdf(quote)}
                            title="Baixar PDF do orçamento"
                            aria-label="Baixar PDF do orçamento"
                            className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            data-testid={`sales-more-btn-${quote.id}`}
                            disabled={busyId === quote.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 235);
                              setStatusPopover(null);
                              setContextMenu(null);
                              setRowMenu({
                                quote,
                                left: pos.left,
                                top: pos.top,
                                showSendSub: false
                              });
                            }}
                            title="Mais ações"
                            aria-label="Mais ações"
                            className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
                          >
                            {busyId === quote.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <MoreVertical className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* PORTAL: POPOVER DE TROCA RÁPIDA DE STATUS */}
      {statusPopover &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: statusPopover.left, top: statusPopover.top }}
            className="fixed z-[9992] w-48 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-1"
          >
            {(['IN_PROGRESS', 'FINALIZED', 'DRAFT'] as QuoteStatusKey[]).map((key) => {
              const opt = QUOTE_STATUS_META[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    const id = statusPopover.quoteId;
                    setStatusPopover(null);
                    handleStatusChange(id, key);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--nx-surface-alt)] text-xs transition-colors"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${opt.pillClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                    {opt.label}
                  </span>
                  {statusPopover.current === key && (
                    <Check className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                  )}
                </button>
              );
            })}
          </div>,
          document.body
        )}

      {/* PORTAL: MENU ⋮ (Duplicar | Enviar -> WhatsApp / E-mail | Gerar cobrança | Excluir) */}
      {rowMenu &&
        createPortal(
          <div
            data-testid="sales-row-menu"
            onClick={(e) => e.stopPropagation()}
            style={{ left: rowMenu.left, top: rowMenu.top }}
            className="fixed z-[9992] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              data-testid="sales-menu-duplicate"
              onClick={() => {
                const q = rowMenu.quote;
                setRowMenu(null);
                handleDuplicate(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left transition-colors"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
              <span>Duplicar</span>
            </button>

            {/* Enviar -> expande WhatsApp e E-mail com bloqueio idêntico ao Download de Cobranças */}
            <button
              type="button"
              data-testid="sales-menu-send-toggle"
              onClick={() =>
                setRowMenu((prev) => (prev ? { ...prev, showSendSub: !prev.showSendSub } : null))
              }
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Send className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                <span>Enviar</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${
                  rowMenu.showSendSub ? 'rotate-90' : ''
                }`}
              />
            </button>

            {rowMenu.showSendSub && (() => {
              const hasPhone = Boolean(String(rowMenu.quote.customerPhone || '').replace(/\D/g, '').length >= 10);
              const hasEmail = Boolean(
                rowMenu.quote.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rowMenu.quote.customerEmail)
              );
              return (
                <div
                  data-testid="sales-menu-send-submenu"
                  className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3"
                >
                  <button
                    type="button"
                    disabled={!hasPhone}
                    data-testid="sales-send-whatsapp-btn"
                    onClick={() => {
                      if (!hasPhone) return;
                      const q = rowMenu.quote;
                      setRowMenu(null);
                      handleSendWhatsApp(q);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                      hasPhone
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                        : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <WhatsAppLogoIcon
                        className={`w-4 h-4 shrink-0 ${
                          hasPhone ? 'text-[#25D366]' : 'text-[var(--nx-muted)]'
                        }`}
                      />
                      <span>WhatsApp</span>
                    </span>
                    {!hasPhone && <span className="text-[10px]">Sem fone</span>}
                  </button>

                  <button
                    type="button"
                    disabled={!hasEmail}
                    data-testid="sales-send-email-btn"
                    onClick={() => {
                      if (!hasEmail) return;
                      const q = rowMenu.quote;
                      setRowMenu(null);
                      handleSendEmail(q);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                      hasEmail
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                        : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mail
                        className={`w-3.5 h-3.5 shrink-0 ${
                          hasEmail ? 'text-[var(--nx-primary)]' : 'text-[var(--nx-muted)]'
                        }`}
                      />
                      <span>E-mail</span>
                    </span>
                    {!hasEmail && <span className="text-[10px]">Sem e-mail</span>}
                  </button>
                </div>
              );
            })()}

            <button
              type="button"
              data-testid="sales-menu-generate-billing"
              onClick={() => {
                const q = rowMenu.quote;
                setRowMenu(null);
                handleGenerateBilling(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left transition-colors"
            >
              <CircleDollarSign className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
              <span>Gerar cobrança</span>
            </button>

            <div className="my-1 border-t border-[var(--nx-border)]" />

            <button
              type="button"
              data-testid="sales-menu-delete"
              onClick={() => {
                const q = rowMenu.quote;
                setRowMenu(null);
                handleDelete(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-left transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span>Excluir</span>
            </button>
          </div>,
          document.body
        )}

      {/* PORTAL: MENU DE CONTEXTO UNIFICADO (BOTÃO DIREITO COM SELEÇÃO MÚLTIPLA) */}
      {contextMenu &&
        createPortal(
          <div
            data-testid="sales-context-menu"
            data-selection-keep="true"
            onClick={(e) => e.stopPropagation()}
            style={{ left: contextMenu.left, top: contextMenu.top }}
            className="fixed z-[9994] w-64 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl p-1.5 space-y-0.5"
          >
            <div className="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
              {contextMenu.targetIds.length === 1
                ? '1 venda selecionada'
                : `${contextMenu.targetIds.length} vendas selecionadas`}
            </div>

            {contextMenu.targetIds.length === 1 && contextQuotes[0] && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const q = contextQuotes[0];
                    setContextMenu(null);
                    openEditModal(q);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const q = contextQuotes[0];
                    setContextMenu(null);
                    handleDuplicate(q);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                >
                  <Copy className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                  <span>Duplicar</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                const ids = contextMenu.targetIds;
                setContextMenu(null);
                handleBulkExportPdf(ids);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              {contextMenu.targetIds.length === 1 ? (
                <>
                  <Download className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                  <span>Baixar PDF</span>
                </>
              ) : (
                <>
                  <FileDown className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                  <span>Exportar selecionadas (.pdf)</span>
                </>
              )}
            </button>

            {contextMenu.targetIds.length === 1 && contextQuotes[0] && (
              <div>
                <button
                  type="button"
                  onClick={() =>
                    setContextMenu((prev) =>
                      prev ? { ...prev, showSendSub: !prev.showSendSub } : null
                    )
                  }
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <Send className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                    <span>Enviar</span>
                  </span>
                  <ChevronRight
                    className={`w-3.5 h-3.5 opacity-60 transition-transform ${
                      contextMenu.showSendSub ? 'rotate-90' : ''
                    }`}
                  />
                </button>
                {contextMenu.showSendSub && (() => {
                  const target = contextQuotes[0];
                  const hasPhone = Boolean(
                    String(target.customerPhone || '').replace(/\D/g, '').length >= 10
                  );
                  const hasEmail = Boolean(
                    target.customerEmail &&
                      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.customerEmail)
                  );
                  return (
                    <div className="ml-3 pl-2 border-l border-[var(--nx-border)] space-y-1 py-1">
                      <button
                        type="button"
                        disabled={!hasPhone}
                        onClick={() => {
                          if (!hasPhone) return;
                          setContextMenu(null);
                          handleSendWhatsApp(target);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                          hasPhone
                            ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                            : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <WhatsAppLogoIcon
                            className={`w-4 h-4 shrink-0 ${
                              hasPhone ? 'text-[#25D366]' : 'text-[var(--nx-muted)]'
                            }`}
                          />
                          <span>WhatsApp</span>
                        </span>
                        {!hasPhone && <span className="text-[10px]">Sem fone</span>}
                      </button>

                      <button
                        type="button"
                        disabled={!hasEmail}
                        onClick={() => {
                          if (!hasEmail) return;
                          setContextMenu(null);
                          handleSendEmail(target);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                          hasEmail
                            ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                            : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Mail
                            className={`w-3.5 h-3.5 shrink-0 ${
                              hasEmail ? 'text-[var(--nx-primary)]' : 'text-[var(--nx-muted)]'
                            }`}
                          />
                          <span>E-mail</span>
                        </span>
                        {!hasEmail && <span className="text-[10px]">Sem e-mail</span>}
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            <div>
              <button
                type="button"
                onClick={() =>
                  setContextMenu((prev) =>
                    prev ? { ...prev, showStatusSub: !prev.showStatusSub } : null
                  )
                }
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Check className="w-3.5 h-3.5" />
                  <span>Alterar status</span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 opacity-60 transition-transform ${
                    contextMenu.showStatusSub ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {contextMenu.showStatusSub && (
                <div className="ml-3 pl-2 border-l border-[var(--nx-border)] space-y-1 py-1">
                  {(['IN_PROGRESS', 'FINALIZED', 'DRAFT'] as QuoteStatusKey[]).map((key) => {
                    const opt = QUOTE_STATUS_META[key];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          const ids = contextMenu.targetIds;
                          setContextMenu(null);
                          handleBulkStatusChange(ids, key);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                      >
                        <span className={`w-2 h-2 rounded-full ${opt.dotClass}`} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {contextMenu.targetIds.length === 1 && contextQuotes[0] && (
              <button
                type="button"
                onClick={() => {
                  const q = contextQuotes[0];
                  setContextMenu(null);
                  handleGenerateBilling(q);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <CircleDollarSign className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Gerar cobrança</span>
              </button>
            )}

            <div className="border-t border-[var(--nx-border)] my-1" />

            <button
              type="button"
              onClick={() => {
                const ids = contextMenu.targetIds;
                setContextMenu(null);
                handleBulkDelete(ids);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-error)] hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                Excluir {contextMenu.targetIds.length > 1 ? `(${contextMenu.targetIds.length})` : ''}
              </span>
            </button>
          </div>,
          document.body
        )}

      {/* MODAL FORMULÁRIO DE ORÇAMENTO (DESKTOP 4 CHIPS / MOBILE FULLSCREEN) */}
      <SaleQuoteModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        tenantSlug={tenantSlug}
        editingQuote={editingQuote}
        salesConfig={salesConfig || DEFAULT_SALES_QUOTE_CONFIG}
        clients={clients}
        whatsappContacts={whatsappContacts}
        services={services}
        professionals={professionals}
        equipment={equipment}
        onSaved={async () => {
          await onRefresh();
        }}
        onNotify={onNotify}
      />

      <GenerateBillingModal
        open={Boolean(billingModalQuote)}
        quote={billingModalQuote}
        tenantSlug={tenantSlug}
        onClose={() => setBillingModalQuote(null)}
        onNotify={onNotify}
        onCreated={async (q) => {
          await onRefresh();
          if (onRefreshBillings) await onRefreshBillings();
          onNotify(`Cobrança gerada a partir do orçamento ${q.code}!`);
        }}
      />

      {/* MODAL PERSONALIZAÇÃO ADMIN DO ORÇAMENTO */}
      {isSuperAdmin && (
        <SalesFormConfigModal
          open={configModalOpen}
          onClose={() => setConfigModalOpen(false)}
          tenantSlug={tenantSlug}
          tenantName={tenantName}
          initialConfig={salesConfig || DEFAULT_SALES_QUOTE_CONFIG}
          onSaved={onConfigUpdated}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
