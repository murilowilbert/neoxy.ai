import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  BellOff,
  Check,
  ChevronRight,
  CircleDollarSign,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  FileText,
  FolderArchive,
  Loader2,
  Mail,
  MoreVertical,
  Phone,
  Plus,
  Receipt,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  X
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../../lib/api';
import { openAttachmentUrl } from '../../lib/openAttachment';
import { useConfirmDialog } from '../ConfirmDialogProvider';
import { CustomDatePicker } from '../CustomDatePicker';
import { CustomSelect } from '../CustomSelect';
import { EmailAutocompleteField } from '../EmailAutocompleteField';
import {
  formatCurrencyFromNumberBrl,
  NumberField,
  parseDecimalNumber
} from '../NumberField';
import {
  BILLING_SORT_OPTIONS,
  NeoMonthPickerButton,
  NeoSortButton,
  formatMonthDisplay
} from '../NeoToolbarControls';
import { ClientItem } from './ClientsTab';
import { WhatsAppContactItem } from './WhatsAppContactsTab';
import {
  WhatsAppContactsSidePanel,
  WhatsAppPickerButton
} from '../WhatsAppContactPickerPopover';
import { RegisteredClientsSidePanel } from '../RegisteredClientsSidePanel';
import { CnpjLookupField } from '../CnpjLookupField';

const WhatsAppLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 32 32" className={`${className} shrink-0`} fill="currentColor" aria-hidden="true">
    <path d="M16.002 3C8.832 3 3 8.832 3 16.002c0 2.295.6 4.534 1.74 6.508L3 29l6.68-1.712A12.95 12.95 0 0 0 16.002 29C23.17 29 29 23.17 29 16.002 29 8.832 23.17 3 16.002 3Zm0 23.62c-1.99 0-3.938-.535-5.635-1.547l-.404-.24-3.964 1.016 1.058-3.864-.263-.42a10.56 10.56 0 0 1-1.622-5.563c0-5.862 4.77-10.632 10.63-10.632 2.84 0 5.51 1.106 7.518 3.114a10.563 10.563 0 0 1 3.112 7.518c0 5.86-4.77 10.618-10.43 10.618Zm5.83-7.95c-.32-.16-1.89-.932-2.182-1.04-.293-.106-.506-.16-.72.16-.212.32-.824 1.04-1.01 1.253-.186.214-.373.24-.692.08-.32-.16-1.35-.498-2.572-1.588-.95-.847-1.592-1.894-1.778-2.214-.187-.32-.02-.493.14-.652.144-.143.32-.373.48-.56.16-.186.213-.32.32-.533.106-.214.053-.4-.027-.56-.08-.16-.72-1.733-.986-2.373-.26-.623-.523-.538-.72-.548l-.613-.01c-.213 0-.56.08-.853.4-.293.32-1.12 1.093-1.12 2.666 0 1.572 1.146 3.092 1.306 3.306.16.213 2.256 3.445 5.465 4.83.763.33 1.36.526 1.825.674.766.244 1.464.21 2.015.127.615-.092 1.89-.773 2.156-1.52.266-.746.266-1.386.186-1.52-.08-.133-.293-.213-.613-.373Z" />
  </svg>
);

export interface BillingItem {
  id: string;
  tenantId?: string;
  clientId?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  customerDocument?: string | null;
  docType: string;
  title: string;
  amount?: number | null;
  dueDate?: string | null;
  fileUrl?: string | null;
  nfFileUrl?: string | null;
  nfFileName?: string | null;
  nfMimeType?: string | null;
  boletoFileUrl?: string | null;
  boletoFileName?: string | null;
  boletoMimeType?: string | null;
  hasNf?: boolean;
  hasBoleto?: boolean;
  aiSummary?: string | null;
  notes?: string | null;
  status: string;
  effectiveStatus?: string;
  effectiveStatusLabel?: string;
  paused?: boolean;
  notifiedOnDueAt?: string | null;
  lastRemindedAt?: string | null;
  reminderCount?: number;
  createdAt: string;
  client?: {
    id: string;
    tradeName: string;
    legalName?: string | null;
    document?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
}

interface BillingTabProps {
  tenantSlug: string;
  documents: BillingItem[];
  clients: ClientItem[];
  whatsappContacts: WhatsAppContactItem[];
  onRefresh: () => Promise<void>;
  onRefreshClients: () => Promise<void>;
  onNotify: (msg: string) => void;
  onOpenClient: (target: {
    clientId?: string | null;
    customerName?: string | null;
    customerDocument?: string | null;
    customerPhone?: string | null;
    initialTab?: 'data' | 'history';
  }) => void;
}

export type BillingStatusKey =
  | 'OPEN'
  | 'PENDING'
  | 'OVERDUE'
  | 'PAYMENT_REPORTED'
  | 'PAID'
  | 'DRAFT';

type StatusTabFilter = 'ALL' | BillingStatusKey;
type SortOption =
  | 'recent'
  | 'oldest'
  | 'due_asc'
  | 'amount_asc'
  | 'amount_desc'
  | 'alpha_asc'
  | 'alpha_desc';

export const BILLING_STATUS_OPTIONS: Array<{
  key: BillingStatusKey;
  label: string;
  pillClass: string;
  dotClass: string;
}> = [
  {
    key: 'OPEN',
    label: 'Em aberto',
    pillClass:
      'bg-violet-100/90 text-violet-800 border-violet-200 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-500/35',
    dotClass: 'bg-violet-500'
  },
  {
    key: 'PENDING',
    label: 'Vencendo',
    pillClass:
      'bg-amber-100/90 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35',
    dotClass: 'bg-amber-500'
  },
  {
    key: 'OVERDUE',
    label: 'Atrasado',
    pillClass:
      'bg-rose-100/90 text-rose-800 border-rose-200 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/35',
    dotClass: 'bg-rose-500'
  },
  {
    key: 'PAYMENT_REPORTED',
    label: 'Informou pagamento',
    pillClass:
      'bg-sky-100/90 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/35',
    dotClass: 'bg-sky-500'
  },
  {
    key: 'PAID',
    label: 'Pago',
    pillClass:
      'bg-emerald-100/90 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35',
    dotClass: 'bg-emerald-500'
  },
  {
    key: 'DRAFT',
    label: 'Rascunho',
    pillClass:
      'bg-zinc-200/80 text-zinc-700 border-zinc-300 dark:bg-zinc-700/40 dark:text-zinc-300 dark:border-zinc-600/40',
    dotClass: 'bg-zinc-400'
  }
];

function getTodayIsoBrt(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function resolveBillingEffectiveStatus(doc: BillingItem, todayIso = getTodayIsoBrt()): BillingStatusKey {
  const st = String(doc.effectiveStatus || doc.status || 'OPEN').toUpperCase();
  if (st === 'REVIEWED' || st === 'PAID') return 'PAID';
  if (st === 'PAYMENT_REPORTED') return 'PAYMENT_REPORTED';
  if (st === 'DRAFT') return 'DRAFT';
  if (st === 'OVERDUE') return 'OVERDUE';
  if ((st === 'OPEN' || st === 'PENDING') && doc.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.dueDate)) {
    const [dy, dm, dd] = doc.dueDate.split('-').map(Number);
    const [ty, tm, td] = todayIso.split('-').map(Number);
    const diffDays = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
    if (diffDays < 0) return 'OVERDUE';
    if (diffDays <= 3) return 'PENDING';
    return 'OPEN';
  }
  return st === 'PENDING' ? 'PENDING' : 'OPEN';
}

export function getBillingStatusMeta(statusKey: BillingStatusKey) {
  return BILLING_STATUS_OPTIONS.find((s) => s.key === statusKey) || BILLING_STATUS_OPTIONS[0];
}

export function formatMoneyBrl(val?: number | null): string {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return '-';
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatMoneyStrict(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function extractYearMonthKey(raw?: string | null): string {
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

export function formatDateBr(raw?: string | null): string {
  const s = String(raw || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s || '-';
}

function normalizeStr(v?: string | null): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function normalizeDigits(v?: string | null): string {
  return String(v || '').replace(/\D/g, '');
}

function formatCpfCnpj(raw: string): string {
  const d = normalizeDigits(raw).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

function clampMenuPos(x: number, y: number, w = 230, h = 280) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    left: Math.max(10, Math.min(x, vw - w - 10)),
    top: Math.max(10, Math.min(y, vh - h - 10))
  };
}

interface BillingFormState {
  id?: string;
  clientId: string;
  title: string;
  customerName: string;
  customerDocument: string;
  customerPhone: string;
  customerEmail: string;
  amount: string;
  dueDate: string;
  status: BillingStatusKey;
  paused: boolean;
  notes: string;
  nfFileUrl: string;
  nfFileName: string;
  nfMimeType: string;
  boletoFileUrl: string;
  boletoFileName: string;
  boletoMimeType: string;
}

const EMPTY_FORM: BillingFormState = {
  clientId: '',
  title: '',
  customerName: '',
  customerDocument: '',
  customerPhone: '',
  customerEmail: '',
  amount: '',
  dueDate: '',
  status: 'OPEN',
  paused: false,
  notes: '',
  nfFileUrl: '',
  nfFileName: '',
  nfMimeType: '',
  boletoFileUrl: '',
  boletoFileName: '',
  boletoMimeType: ''
};

export const BillingTab: React.FC<BillingTabProps> = ({
  tenantSlug,
  documents,
  clients,
  whatsappContacts,
  onRefresh,
  onRefreshClients,
  onNotify,
  onOpenClient
}) => {
  const confirm = useConfirmDialog();
  const todayIso = useMemo(() => getTodayIsoBrt(), []);
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
  const currentMonthStr = todayIso.slice(0, 7); // YYYY-MM (padrão no mês atual)

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTabFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [monthFilter, setMonthFilter] = useState<string>(currentMonthStr); // 'YYYY-MM' | 'all'

  // Seleção múltipla (Ctrl / Shift)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const lastClickedIndexRef = useRef<number | null>(null);

  // Menus flutuantes (Status pill, Download, 3-dots, Botão Direito Contexto)
  const [statusPopover, setStatusPopover] = useState<{
    docId: string;
    current: BillingStatusKey;
    left: number;
    top: number;
  } | null>(null);

  const [downloadPopover, setDownloadPopover] = useState<{
    doc: BillingItem;
    left: number;
    top: number;
  } | null>(null);

  const [rowMenu, setRowMenu] = useState<{
    doc: BillingItem;
    left: number;
    top: number;
    showStatusSub: boolean;
    showSendSub?: boolean;
  } | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    targetIds: string[];
    left: number;
    top: number;
    showStatusSub: boolean;
    showSendSub?: boolean;
  } | null>(null);

  // Modal Criar / Editar + Dropzone + WhatsApp Picker + Sugestão de Cadastro de Cliente
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<BillingFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [extractingFile, setExtractingFile] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [sidePanelMode, setSidePanelMode] = useState<'none' | 'whatsapp' | 'clients'>('none');
  const [renderedSidePanel, setRenderedSidePanel] = useState<'whatsapp' | 'clients'>('clients');
  const waPanelOpen = sidePanelMode === 'whatsapp';
  const clientPanelOpen = sidePanelMode === 'clients';
  function openSidePanel(next: 'none' | 'whatsapp' | 'clients') {
    if (next !== 'none') setRenderedSidePanel(next);
    setSidePanelMode(next);
  }
  const [suggestedClientPrompt, setSuggestedClientPrompt] = useState<{
    document: string;
    tradeName: string;
    legalName: string;
    email: string;
    phone: string;
    address: string;
  } | null>(null);
  const [creatingSuggestedClient, setCreatingSuggestedClient] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    customerName?: string;
    customerEmail?: string;
    amount?: string;
  }>({});
  const [shaking, setShaking] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dueDateManualRef = useRef(false);
  const manualClientLockRef = useRef(false);

  function triggerShake() {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setTimeout(() => setShaking(false), 380);
  }

  // Fecha todos os menus ao clicar fora / pressionar Escape (e limpa seleções ao clicar fora das linhas)
  useEffect(() => {
    const closeAll = () => {
      setStatusPopover(null);
      setDownloadPopover(null);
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
        setSelectedIds([]);
      }
    };
    window.addEventListener('click', onWindowClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onWindowClick);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Limpa seleção de IDs que deixaram de existir
  useEffect(() => {
    const existingSet = new Set(documents.map((d) => d.id));
    setSelectedIds((prev) => prev.filter((id) => existingSet.has(id)));
  }, [documents]);

  // Filtro por mês e pesquisa (para contar badges de status com precisão)
  const monthAndSearchDocs = useMemo(() => {
    const q = normalizeStr(search);
    const qDigits = normalizeDigits(search);

    return documents.filter((doc) => {
      if (monthFilter && monthFilter !== 'all') {
        const refMonth = extractYearMonthKey(doc.dueDate) || extractYearMonthKey(doc.createdAt);
        if (refMonth !== monthFilter) return false;
      }

      if (!q) return true;
      const haystack = normalizeStr(
        `${doc.customerName} ${doc.title} ${doc.customerEmail || ''} ${doc.customerDocument || ''} ${
          doc.dueDate || ''
        } ${formatDateBr(doc.dueDate)} ${doc.amount ?? ''} ${doc.nfFileName || ''} ${doc.boletoFileName || ''}`
      );
      if (haystack.includes(q)) return true;
      if (qDigits.length >= 3) {
        if (
          normalizeDigits(doc.customerDocument).includes(qDigits) ||
          normalizeDigits(doc.customerPhone).includes(qDigits)
        ) {
          return true;
        }
      }
      return false;
    });
  }, [documents, monthFilter, search]);

  const statusCounts = useMemo(() => {
    const counts = {
      ALL: monthAndSearchDocs.length,
      OPEN: 0,
      PENDING: 0,
      OVERDUE: 0,
      PAYMENT_REPORTED: 0,
      PAID: 0,
      DRAFT: 0
    };
    for (const d of monthAndSearchDocs) {
      const eff = resolveBillingEffectiveStatus(d, todayIso);
      counts[eff] = (counts[eff] || 0) + 1;
    }
    return counts;
  }, [monthAndSearchDocs, todayIso]);

  // Resumo financeiro no mesmo modelo de Vendas (reativo ao filtro de mês e busca):
  // Em andamento = Em aberto + Vencendo + Atrasado + Informou pagamento
  // Finalizados  = Pago
  // Total        = Em andamento + Finalizados
  const financialSummary = useMemo(() => {
    let inProgress = 0;
    let finalized = 0;
    for (const d of monthAndSearchDocs) {
      const val = Number(d.amount) || 0;
      const eff = resolveBillingEffectiveStatus(d, todayIso);
      if (eff === 'PAID') {
        finalized += val;
      } else if (
        eff === 'OPEN' ||
        eff === 'PENDING' ||
        eff === 'OVERDUE' ||
        eff === 'PAYMENT_REPORTED'
      ) {
        inProgress += val;
      }
    }
    return {
      inProgress,
      finalized,
      total: inProgress + finalized
    };
  }, [monthAndSearchDocs, todayIso]);

  const statusFilterTabs: Array<{
    key: StatusTabFilter;
    label: string;
    count: number;
    dot: string;
    tooltip: string;
  }> = useMemo(
    () => [
      {
        key: 'ALL',
        label: 'Todos',
        count: statusCounts.ALL,
        dot: 'bg-zinc-400',
        tooltip: 'Total de cobranças no mês e pesquisa selecionados.'
      },
      {
        key: 'OPEN',
        label: 'Em aberto',
        count: statusCounts.OPEN,
        dot: 'bg-violet-500',
        tooltip: 'Cobranças ativas com vencimento acima de 3 dias ou sem data definida.'
      },
      {
        key: 'PENDING',
        label: 'Vencendo',
        count: statusCounts.PENDING,
        dot: 'bg-amber-500',
        tooltip: 'Cobranças em aberto com vencimento hoje ou nos próximos 3 dias.'
      },
      {
        key: 'OVERDUE',
        label: 'Atrasados',
        count: statusCounts.OVERDUE,
        dot: 'bg-rose-500',
        tooltip: 'Cobranças em aberto cuja data de vencimento já passou.'
      },
      {
        key: 'PAYMENT_REPORTED',
        label: 'Informou pagamento',
        count: statusCounts.PAYMENT_REPORTED,
        dot: 'bg-sky-500',
        tooltip: 'Cliente enviou comprovante ou informou pagamento; aguarda conferência e baixa.'
      },
      {
        key: 'PAID',
        label: 'Pagos',
        count: statusCounts.PAID,
        dot: 'bg-emerald-500',
        tooltip: 'Cobranças já quitadas e baixadas no período selecionado.'
      }
    ],
    [statusCounts]
  );

  function applyClientToForm(client: ClientItem, notifyLabel?: string) {
    manualClientLockRef.current = true;
    setForm((prev) => ({
      ...prev,
      clientId: client.id,
      customerName: client.tradeName || client.legalName || prev.customerName,
      customerDocument: client.document ? formatCpfCnpj(client.document) : prev.customerDocument,
      customerPhone: client.linkedContactPhone || client.phone || prev.customerPhone,
      customerEmail: client.email || prev.customerEmail
    }));
    setSuggestedClientPrompt(null);
    if (notifyLabel) onNotify(notifyLabel);
  }

  const filteredAndSorted = useMemo(() => {
    const list = monthAndSearchDocs.filter((d) => {
      if (statusTab === 'ALL') return true;
      return resolveBillingEffectiveStatus(d, todayIso) === statusTab;
    });

    const sorted = [...list];
    switch (sortBy) {
      case 'oldest':
        sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        break;
      case 'due_asc':
        sorted.sort((a, b) =>
          String(a.dueDate || '9999-12-31').localeCompare(String(b.dueDate || '9999-12-31'))
        );
        break;
      case 'amount_asc':
        sorted.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
        break;
      case 'amount_desc':
        sorted.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
        break;
      case 'alpha_asc':
        sorted.sort((a, b) =>
          String(a.customerName || '').localeCompare(String(b.customerName || ''), 'pt-BR')
        );
        break;
      case 'alpha_desc':
        sorted.sort((a, b) =>
          String(b.customerName || '').localeCompare(String(a.customerName || ''), 'pt-BR')
        );
        break;
      case 'recent':
      default:
        sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        break;
    }
    return sorted;
  }, [monthAndSearchDocs, statusTab, sortBy, todayIso]);

  const activeMonthDisplay = useMemo(
    () => formatMonthDisplay(monthFilter, 'Todos', currentYear),
    [monthFilter, currentYear]
  );

  function openCreateModal() {
    dueDateManualRef.current = false;
    manualClientLockRef.current = false;
    setForm({
      ...EMPTY_FORM,
      dueDate: ''
    });
    setFieldErrors({});
    setSuggestedClientPrompt(null);
    openSidePanel('none');
    setModalOpen(true);
  }

  function openEditModal(doc: BillingItem) {
    dueDateManualRef.current = Boolean(doc.dueDate);
    manualClientLockRef.current = Boolean(doc.clientId || doc.customerName);
    setForm({
      id: doc.id,
      clientId: doc.clientId || '',
      title: doc.title || '',
      customerName: doc.customerName || '',
      customerDocument: doc.customerDocument ? formatCpfCnpj(doc.customerDocument) : '',
      customerPhone: doc.customerPhone || '',
      customerEmail: doc.customerEmail || '',
      amount: formatCurrencyFromNumberBrl(doc.amount),
      dueDate: doc.dueDate || '',
      status: resolveBillingEffectiveStatus(doc, todayIso),
      paused: Boolean(doc.paused),
      notes: doc.notes || '',
      nfFileUrl: doc.nfFileUrl || '',
      nfFileName: doc.nfFileName || '',
      nfMimeType: doc.nfMimeType || '',
      boletoFileUrl: doc.boletoFileUrl || '',
      boletoFileName: doc.boletoFileName || '',
      boletoMimeType: doc.boletoMimeType || ''
    });
    setFieldErrors({});
    setSuggestedClientPrompt(null);
    openSidePanel('none');
    setModalOpen(true);
  }

  async function processUploadedFiles(files: FileList | File[]) {
    const arr = Array.from(files || []);
    if (arr.length === 0) return;

    setExtractingFile(true);
    try {
      for (const file of arr) {
        const lower = file.name.toLowerCase();
        if (!lower.endsWith('.pdf') && !lower.endsWith('.xml') && file.type !== 'application/pdf' && !file.type.includes('xml')) {
          onNotify(`Arquivo "${file.name}" ignorado. Envie apenas PDF ou XML.`);
          continue;
        }
        const fileBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
          reader.readAsDataURL(file);
        });

        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/upload-extract`, {
          method: 'POST',
          timeoutMs: 30000,
          body: JSON.stringify({
            fileBase64,
            mimeType: file.type,
            originalName: file.name
          })
        });

        const ext = res.extracted || {};
        const matched = res.matchedClient || null;
        const lockedBeforeUpload = manualClientLockRef.current || Boolean(form.clientId);

        setForm((prev) => {
          const isNf = res.docRole === 'NF';
          const isClientLocked = manualClientLockRef.current || Boolean(prev.clientId);
          const formattedExtractedAmount = formatCurrencyFromNumberBrl(ext.amount);
          // Quando sobe NF + Boleto, o vencimento do Boleto deve prevalecer caso o usuário não tenha digitado manualmente
          const nextDueDate =
            ext.dueDate && (!prev.dueDate.trim() || (!isNf && !dueDateManualRef.current))
              ? ext.dueDate
              : prev.dueDate;

          const fileFields = isNf
            ? {
                nfFileUrl: res.fileUrl,
                nfFileName: res.fileName,
                nfMimeType: res.mimeType
              }
            : {
                boletoFileUrl: res.fileUrl,
                boletoFileName: res.fileName,
                boletoMimeType: res.mimeType
              };

          // Regra 1: Se o usuário já selecionou um cliente cadastrado (ou já travou cliente no formulário),
          // NUNCA sobrescreve nenhum dado de cliente com dados crus do documento anexado.
          if (isClientLocked) {
            return {
              ...prev,
              title: prev.title.trim() ? prev.title : ext.title || prev.title,
              amount: prev.amount.trim() ? prev.amount : formattedExtractedAmount || prev.amount,
              dueDate: nextDueDate,
              ...fileFields
            };
          }

          // Regra 2: Se o documento corresponde a um cliente CADASTRADO no sistema,
          // prioriza os dados do cadastro verificado (mesmo se um arquivo anterior preencheu dados crus da nota).
          if (matched) {
            const regDoc = matched.document ? formatCpfCnpj(matched.document) : '';
            const regPhone = matched.linkedContactPhone || matched.phone || '';
            return {
              ...prev,
              clientId: matched.id,
              title: prev.title.trim() ? prev.title : ext.title || prev.title,
              customerName: matched.tradeName || matched.legalName || ext.customerName || prev.customerName,
              customerDocument: regDoc || prev.customerDocument || ext.customerDocument || '',
              customerPhone: regPhone || prev.customerPhone || ext.customerPhone || '',
              customerEmail: matched.email || prev.customerEmail || ext.customerEmail || '',
              amount: prev.amount.trim() ? prev.amount : formattedExtractedAmount || prev.amount,
              dueDate: nextDueDate,
              ...fileFields
            };
          }

          // Regra 3: Cliente ainda não cadastrado — preenche apenas campos vazios a partir do documento
          return {
            ...prev,
            title: prev.title.trim() ? prev.title : ext.title || prev.title,
            customerName: prev.customerName.trim() ? prev.customerName : ext.customerName || prev.customerName,
            customerDocument: prev.customerDocument.trim()
              ? prev.customerDocument
              : ext.customerDocument
              ? formatCpfCnpj(ext.customerDocument)
              : prev.customerDocument,
            customerPhone: prev.customerPhone.trim() ? prev.customerPhone : ext.customerPhone || prev.customerPhone,
            customerEmail: prev.customerEmail.trim() ? prev.customerEmail : ext.customerEmail || prev.customerEmail,
            amount: prev.amount.trim() ? prev.amount : formattedExtractedAmount || prev.amount,
            dueDate: nextDueDate,
            ...fileFields
          };
        });

        if (lockedBeforeUpload) {
          setSuggestedClientPrompt(null);
          onNotify('Documento anexado mantendo os dados do cliente selecionado.');
        } else if (matched) {
          manualClientLockRef.current = true;
          setSuggestedClientPrompt(null);
          onNotify(`Arquivo lido e dados priorizados do cadastro de "${matched.tradeName || matched.legalName}".`);
        } else if (res.suggestedNewClient) {
          setSuggestedClientPrompt((prev) => ({
            document: res.suggestedNewClient.document || prev?.document || '',
            tradeName: res.suggestedNewClient.tradeName || prev?.tradeName || '',
            legalName: res.suggestedNewClient.legalName || prev?.legalName || '',
            email: res.suggestedNewClient.email || prev?.email || '',
            phone: res.suggestedNewClient.phone || prev?.phone || '',
            address:
              res.suggestedNewClient.address &&
              (!prev?.address || res.suggestedNewClient.address.length >= prev.address.length)
                ? res.suggestedNewClient.address
                : prev?.address || res.suggestedNewClient.address || ''
          }));
          onNotify('Dados extraídos! Cliente não encontrado no cadastro.');
        } else {
          onNotify('Dados extraídos do documento com sucesso.');
        }
      }
    } catch (err: any) {
      onNotify(err.message || 'Erro ao processar arquivo.');
    } finally {
      setExtractingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleConfirmRegisterSuggestedClient() {
    if (!suggestedClientPrompt) return;
    setCreatingSuggestedClient(true);
    try {
      const tradeName =
        suggestedClientPrompt.tradeName.trim() ||
        form.customerName.trim() ||
        'Novo Cliente';
      const created = await apiFetch(`/api/tenants/${tenantSlug}/clients`, {
        method: 'POST',
        body: JSON.stringify({
          document: suggestedClientPrompt.document || form.customerDocument || null,
          tradeName,
          legalName: suggestedClientPrompt.legalName || null,
          email: suggestedClientPrompt.email || form.customerEmail || null,
          phone: suggestedClientPrompt.phone || form.customerPhone || null,
          address: suggestedClientPrompt.address || null
        })
      });
      if (created?.client?.id) {
        setForm((prev) => ({
          ...prev,
          clientId: created.client.id,
          customerName: prev.customerName || created.client.tradeName,
          customerDocument: prev.customerDocument || created.client.document || '',
          customerPhone: prev.customerPhone || created.client.phone || '',
          customerEmail: prev.customerEmail || created.client.email || ''
        }));
      }
      setSuggestedClientPrompt(null);
      await onRefreshClients();
      onNotify(`Cliente "${tradeName}" cadastrado automaticamente.`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao cadastrar cliente.');
    } finally {
      setCreatingSuggestedClient(false);
    }
  }

  async function handleSaveBilling(e: React.FormEvent) {
    e.preventDefault();
    const errs: { customerName?: string; customerEmail?: string; amount?: string } = {};

    if (!form.customerName.trim()) {
      errs.customerName = 'Informe o nome do cliente ou empresa.';
    }
    const trimmedEmail = form.customerEmail.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errs.customerEmail = 'Informe um e-mail válido (ex: contato@empresa.com).';
    }
    const trimmedAmount = String(form.amount || '').trim();
    const parsedAmount = trimmedAmount ? parseDecimalNumber(trimmedAmount) : null;
    if (trimmedAmount && (!Number.isFinite(parsedAmount) || (parsedAmount as number) < 0)) {
      errs.amount = 'Informe um valor válido (ex: 78,30).';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      triggerShake();
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/documents`, {
        method: 'POST',
        body: JSON.stringify({
          id: form.id,
          clientId: form.clientId || null,
          title: form.title.trim() || (form.nfFileUrl ? 'Nota Fiscal' : 'Cobrança'),
          customerName: form.customerName.trim(),
          customerDocument: form.customerDocument.trim() || null,
          customerPhone: form.customerPhone.trim(),
          customerEmail: trimmedEmail || null,
          amount: parsedAmount,
          dueDate: form.dueDate || null,
          status: form.status,
          paused: form.paused,
          notes: form.notes.trim() || null,
          nfFileUrl: form.nfFileUrl || null,
          nfFileName: form.nfFileName || null,
          nfMimeType: form.nfMimeType || null,
          boletoFileUrl: form.boletoFileUrl || null,
          boletoFileName: form.boletoFileName || null,
          boletoMimeType: form.boletoMimeType || null
        })
      });
      setModalOpen(false);
      await onRefresh();
      onNotify(form.id ? 'Cobrança atualizada!' : 'Cobrança adicionada!');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao salvar cobrança.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStatusChange(docIds: string[], nextStatus: BillingStatusKey) {
    try {
      if (docIds.length === 1) {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/${docIds[0]}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus })
        });
      } else {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/bulk`, {
          method: 'PATCH',
          body: JSON.stringify({ ids: docIds, action: 'status', status: nextStatus })
        });
      }
      await onRefresh();
      onNotify(
        docIds.length === 1
          ? `Status alterado para "${getBillingStatusMeta(nextStatus).label}".`
          : `${docIds.length} cobranças atualizadas para "${getBillingStatusMeta(nextStatus).label}".`
      );
    } catch (err: any) {
      onNotify(err.message || 'Erro ao alterar status.');
    }
  }

  async function handleTogglePause(docIds: string[], pause: boolean) {
    try {
      if (docIds.length === 1) {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/${docIds[0]}`, {
          method: 'PATCH',
          body: JSON.stringify({ paused: pause })
        });
      } else {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/bulk`, {
          method: 'PATCH',
          body: JSON.stringify({ ids: docIds, action: pause ? 'pause' : 'resume' })
        });
      }
      await onRefresh();
      onNotify(pause ? 'Cobrança automática pausada.' : 'Cobrança automática retomada.');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao atualizar pausa.');
    }
  }

  async function handleDeleteIds(docIds: string[]) {
    const label = docIds.length === 1 ? 'esta cobrança' : `as ${docIds.length} cobranças selecionadas`;
    const confirmed = await confirm({
      title: docIds.length === 1 ? 'Excluir cobrança' : 'Excluir cobranças',
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: `Tem certeza que deseja excluir ${label}?`,
      confirmLabel: docIds.length === 1 ? 'Excluir cobrança' : `Excluir (${docIds.length})`,
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      if (docIds.length === 1) {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/${docIds[0]}`, {
          method: 'DELETE'
        });
      } else {
        await apiFetch(`/api/tenants/${tenantSlug}/documents/bulk`, {
          method: 'PATCH',
          body: JSON.stringify({ ids: docIds, action: 'delete' })
        });
      }
      setSelectedIds((prev) => prev.filter((id) => !docIds.includes(id)));
      await onRefresh();
      onNotify(docIds.length === 1 ? 'Cobrança excluída.' : `${docIds.length} cobranças excluídas.`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao excluir.');
    }
  }

  async function handleRemindIds(docIds: string[]) {
    if (docIds.length === 0) return;
    setBusyActionId(docIds[0]);
    try {
      if (docIds.length === 1) {
        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/${docIds[0]}/remind`, {
          method: 'POST',
          timeoutMs: 25000
        });
        onNotify(res.emailNote || `Cobrança enviada no WhatsApp (+${res.phone}).`);
      } else {
        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/bulk-remind`, {
          method: 'POST',
          timeoutMs: 45000,
          body: JSON.stringify({ ids: docIds })
        });
        if (res?.queued) {
          onNotify(
            res.message ||
              `${res.queuedCount} cobranças adicionadas à fila segura de envio (intervalo anti-spam ativo).`
          );
        } else {
          onNotify(`${res.sentCount} de ${res.total} cobranças enviadas no WhatsApp.`);
        }
      }
      await onRefresh();
    } catch (err: any) {
      onNotify(err.message || 'Não foi possível enviar a cobrança agora.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleSendEmailIds(docIds: string[]) {
    if (docIds.length === 0) return;
    setBusyActionId(docIds[0]);
    try {
      if (docIds.length === 1) {
        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/${docIds[0]}/send-email`, {
          method: 'POST',
          timeoutMs: 25000
        });
        onNotify(`Cobrança enviada por e-mail para ${res.email}.`);
      } else {
        const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/bulk-send-email`, {
          method: 'POST',
          timeoutMs: 45000,
          body: JSON.stringify({ ids: docIds })
        });
        const skippedMsg = res.skippedCount > 0 ? ` (${res.skippedCount} sem e-mail válido)` : '';
        onNotify(`${res.sentCount} de ${res.total} cobranças enviadas por e-mail${skippedMsg}.`);
      }
      await onRefresh();
    } catch (err: any) {
      onNotify(err.message || 'Não foi possível enviar a cobrança por e-mail.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleOpenAttachedFile(url: string, fileName?: string, mimeType?: string) {
    try {
      await openAttachmentUrl(url, fileName, mimeType);
    } catch (err: any) {
      onNotify(err?.message || 'Não foi possível abrir o documento.');
    }
  }

  async function handleDownloadSingle(docId: string, kind: 'nf' | 'boleto', fallbackName: string) {
    try {
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/${docId}/download/${kind}`,
        { method: 'GET' },
        fallbackName
      );
      onNotify(`Download concluído: ${savedName}`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao baixar arquivo.');
    }
  }

  async function handleDownloadZip(ids: string[], kind: 'nf' | 'boleto' | 'both') {
    try {
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/download-zip`,
        {
          method: 'POST',
          body: JSON.stringify({ ids, kind })
        },
        'Cobrancas.zip'
      );
      onNotify(`ZIP gerado: ${savedName}`);
    } catch (err: any) {
      onNotify(err.message || 'Nenhum arquivo disponível nas cobranças selecionadas.');
    }
  }

  async function handleExportPdf() {
    setExportingPdf(true);
    try {
      const statusLabel =
        statusTab === 'ALL' ? 'Todos' : getBillingStatusMeta(statusTab).label;
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/export-pdf`,
        {
          method: 'POST',
          body: JSON.stringify({
            ids: filteredAndSorted.map((d) => d.id),
            monthLabel: activeMonthDisplay,
            statusLabel
          })
        },
        'Relatorio de Cobrancas.pdf'
      );
      onNotify(`Relatório PDF exportado: ${savedName}`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao gerar PDF.');
    } finally {
      setExportingPdf(false);
    }
  }

  function handleCopyContact(text: string, label: string) {
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => onNotify(`${label} copiado para a área de transferência!`))
      .catch(() => onNotify('Não foi possível copiar automaticamente.'));
  }

  function handleRowSelectClick(e: React.MouseEvent, index: number, id: string) {
    // Ignora cliques em elementos interativos internos
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, [data-interactive="true"]')) return;

    if (e.shiftKey && lastClickedIndexRef.current !== null) {
      const start = Math.min(lastClickedIndexRef.current, index);
      const end = Math.max(lastClickedIndexRef.current, index);
      const rangeIds = filteredAndSorted.slice(start, end + 1).map((d) => d.id);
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

  function handleRowContextMenu(e: React.MouseEvent, doc: BillingItem) {
    e.preventDefault();
    e.stopPropagation();
    const targetIds = selectedIds.includes(doc.id) && selectedIds.length > 0 ? selectedIds : [doc.id];
    if (!selectedIds.includes(doc.id)) {
      setSelectedIds([doc.id]);
    }
    const pos = clampMenuPos(e.clientX, e.clientY, 255, 340);
    setStatusPopover(null);
    setDownloadPopover(null);
    setRowMenu(null);
    setContextMenu({
      targetIds,
      left: pos.left,
      top: pos.top,
      showStatusSub: false,
      showSendSub: false
    });
  }

  const contextDocs = useMemo(() => {
    if (!contextMenu) return [];
    const set = new Set(contextMenu.targetIds);
    return documents.filter((d) => set.has(d.id));
  }, [contextMenu, documents]);

  const contextNfCount = contextDocs.filter((d) => Boolean(d.nfFileUrl)).length;
  const contextBoletoCount = contextDocs.filter((d) => Boolean(d.boletoFileUrl)).length;
  const contextAllPaused =
    contextDocs.length > 0 && contextDocs.every((d) => Boolean(d.paused));

  return (
    <div className="space-y-5 animate-fade-up" data-testid="billing-tab">
      {/* BARRA SUPERIOR: TÍTULO + AÇÕES GLOBAIS (compacta, sem subtítulo) */}
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2">
            <CircleDollarSign className="w-5 h-5 text-[var(--nx-primary)] shrink-0" />
            <h2 className="text-lg font-bold text-[var(--nx-text)]">Cobranças</h2>
          </div>

          {/* Barra Global Compacta (2 linhas simétricas no mobile, linha única no desktop) */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-2 flex-1 xl:justify-end">
            {/* Linha 1 mobile: Busca + Mês ocupando 100% */}
            <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 xl:flex-initial">
              <div className="relative flex-1 min-w-0 sm:min-w-[200px] xl:w-56">
                <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  inputMode="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  data-testid="billing-search-input"
                  placeholder="Pesquisar cliente, valor, CNPJ..."
                  className="nx-search-input w-full"
                />
              </div>

              <NeoMonthPickerButton
                value={monthFilter}
                onChange={setMonthFilter}
                allLabel="Todos"
                testId="billing-month-btn"
              />
            </div>

            {/* Linha 2 mobile: Filtrar + Exportar + Nova preenchendo toda a largura sem espaços vazios */}
            <div className="grid grid-cols-3 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
              <NeoSortButton
                value={sortBy}
                options={BILLING_SORT_OPTIONS}
                onChange={(key) => setSortBy(key as SortOption)}
                defaultLabel="Filtrar"
                testId="billing-sort-btn"
                className="w-full sm:w-auto justify-center"
              />

              {/* Exportar PDF */}
              <button
                type="button"
                disabled={exportingPdf}
                onClick={handleExportPdf}
                data-testid="billing-export-btn"
                className="h-10 px-3 sm:pl-3.5 sm:pr-[18px] w-full sm:w-auto rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-xs font-semibold leading-none text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {exportingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-4 h-4 shrink-0" />
                )}
                <span className="leading-none">Exportar</span>
              </button>

              {/* CTA Primário (+) */}
              <button
                type="button"
                onClick={openCreateModal}
                data-testid="billing-add-btn"
                title="Nova cobrança ou subir Nota Fiscal / Boleto"
                className="nx-btn-primary h-10 px-3 sm:pl-3.5 sm:pr-[18px] w-full sm:w-auto justify-center text-xs leading-none whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="leading-none">Nova</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* CARDS MOBILE (< md) */}
      <div className="md:hidden space-y-3" data-testid="billing-mobile-list">
        {/* Resumo Financeiro Mobile (mesmo padrão de Vendas) */}
        <div
          data-testid="billing-mobile-financial-summary"
          className="nx-spotlight-card px-3 py-3 grid grid-cols-3 divide-x divide-[var(--nx-border)] text-center"
        >
          <div
            className="px-1.5 min-w-0 cursor-default"
            data-tooltip="Soma dos valores de Em aberto + Vencendo + Atrasados + Informou pagamento no período filtrado."
          >
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Em andamento
            </div>
            <div className="text-[13px] font-semibold text-sky-600 dark:text-sky-400 tabular-data truncate">
              {formatMoneyStrict(financialSummary.inProgress)}
            </div>
          </div>
          <div
            className="px-1.5 min-w-0 cursor-default"
            data-tooltip="Soma dos valores de todas as cobranças marcadas como Pagas no período filtrado."
          >
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Finalizados
            </div>
            <div className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-data truncate">
              {formatMoneyStrict(financialSummary.finalized)}
            </div>
          </div>
          <div
            className="px-1.5 min-w-0 cursor-default"
            data-tooltip="Soma geral de Em andamento + Finalizados no período filtrado (exclui rascunhos)."
          >
            <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight truncate mb-0.5">
              Total
            </div>
            <div className="text-[13px] font-bold text-[var(--nx-text)] tabular-data truncate">
              {formatMoneyStrict(financialSummary.total)}
            </div>
          </div>
        </div>

        {/* Chips de Status Rápido acima dos cards (Mobile) com degradê suave nas laterais */}
        <div className="relative -mx-1" data-testid="billing-mobile-status-strip">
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
                  data-tooltip={tab.tooltip}
                  onClick={() => setStatusTab(tab.key)}
                  className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
                    active
                      ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full shrink-0 ${tab.dot}`} />
                  <span className="leading-none">{tab.label}</span>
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
        </div>
        {filteredAndSorted.length === 0 ? (
          <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-subtle)]">
            Nenhuma cobrança encontrada para este filtro.
          </div>
        ) : (
          filteredAndSorted.map((doc, idx) => {
            const effStatus = resolveBillingEffectiveStatus(doc, todayIso);
            const stMeta = getBillingStatusMeta(effStatus);
            const isSelected = selectedIds.includes(doc.id);

            return (
              <div
                key={`mob-bill-${doc.id}`}
                data-selectable-row="true"
                onMouseDown={(e) => {
                  if (e.shiftKey) e.preventDefault();
                }}
                onClick={(e) => handleRowSelectClick(e, idx, doc.id)}
                onContextMenu={(e) => handleRowContextMenu(e, doc)}
                className={`nx-card-interactive p-4 !rounded-2xl space-y-3 transition-colors ${
                  isSelected ? 'ring-2 ring-[var(--nx-primary)] bg-[var(--nx-primary-soft)]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[var(--nx-text)] tabular-data">
                      {formatMoneyBrl(doc.amount)}
                    </div>
                    <button
                      type="button"
                      data-interactive="true"
                      onClick={() =>
                        onOpenClient({
                          clientId: doc.clientId || doc.client?.id,
                          customerName: doc.customerName,
                          customerDocument: doc.customerDocument,
                          customerPhone: doc.customerPhone,
                          initialTab: 'data'
                        })
                      }
                      className="text-xs font-semibold text-[var(--nx-text)] hover:underline text-left truncate block max-w-full mt-0.5"
                    >
                      {doc.customerName}
                    </button>
                  </div>

                  {/* Pílula clicável de Status */}
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 190, rect.bottom + 6, 190, 210);
                      setStatusPopover({
                        docId: doc.id,
                        current: effStatus,
                        left: pos.left,
                        top: pos.top
                      });
                    }}
                    className={`inline-flex items-center gap-2 h-7 pl-[9px] pr-3 rounded-full border text-[11px] font-semibold leading-none shrink-0 active:scale-95 transition-transform ${stMeta.pillClass}`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${stMeta.dotClass}`} />
                    <span className="leading-none">{stMeta.label}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs text-[var(--nx-muted)] tabular-data">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Venc.: {formatDateBr(doc.dueDate)}</span>
                    {doc.paused && (
                      <span
                        title="Cobrança automática pausada"
                        className="inline-flex items-center text-amber-600 dark:text-amber-400"
                      >
                        <BellOff className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] truncate max-w-[160px]">{doc.title}</span>
                </div>

                {(doc.customerPhone || doc.customerEmail) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--nx-muted)] pt-1 border-t border-[var(--nx-border)]">
                    {doc.customerPhone && (
                      <button
                        type="button"
                        data-interactive="true"
                        onClick={() => handleCopyContact(doc.customerPhone || '', 'Celular')}
                        className="inline-flex items-center gap-1 hover:text-[var(--nx-text)] tabular-data"
                      >
                        <Phone className="w-3 h-3" />
                        <span>{doc.customerPhone}</span>
                      </button>
                    )}
                    {doc.customerEmail && (
                      <button
                        type="button"
                        data-interactive="true"
                        onClick={() => handleCopyContact(doc.customerEmail || '', 'E-mail')}
                        className="inline-flex items-center gap-1 hover:text-[var(--nx-text)] truncate max-w-full"
                      >
                        <Mail className="w-3 h-3 shrink-0" />
                        <span className="truncate">{doc.customerEmail}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-1 pt-1">
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 224, rect.bottom + 6, 224, 165);
                      setDownloadPopover({ doc, left: pos.left, top: pos.top });
                    }}
                    className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors flex items-center justify-center active:scale-95 shrink-0"
                    aria-label="Baixar arquivos"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 260);
                      setRowMenu({ doc, left: pos.left, top: pos.top, showStatusSub: false, showSendSub: false });
                    }}
                    className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors flex items-center justify-center active:scale-95 shrink-0"
                    aria-label="Mais ações"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* TABELA DESKTOP (md+) */}
      <div className="hidden md:block nx-spotlight-card overflow-hidden">
        {/* Chips de Status Rápido diretamente no topo da tabela */}
        <div
          data-testid="billing-table-status-strip"
          className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-3 flex-wrap"
        >
          <div className="relative -mx-2 min-w-0 flex-1 max-w-full">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-2.5 z-10 bg-gradient-to-r from-[var(--nx-surface)] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-surface)] to-transparent"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pl-2.5 pr-6 py-0.5">
              {statusFilterTabs.map((tab) => {
                const active = statusTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    data-testid={`billing-status-tab-${tab.key}`}
                    data-tooltip={tab.tooltip}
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
          </div>
          {/* Direita (na mesma linha): Resumo financeiro no mesmo modelo de Vendas */}
          <div
            data-testid="billing-financial-summary"
            className="flex items-center gap-4 shrink-0"
          >
            <div
              className="text-right cursor-default"
              data-tooltip="Soma dos valores de Em aberto + Vencendo + Atrasados + Informou pagamento no período filtrado."
            >
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Em andamento
              </div>
              <div
                data-testid="billing-sum-in-progress"
                className="text-[13px] font-semibold text-sky-600 dark:text-sky-400 tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.inProgress)}
              </div>
            </div>

            <div className="w-px h-7 bg-[var(--nx-border)] shrink-0" aria-hidden="true" />

            <div
              className="text-right cursor-default"
              data-tooltip="Soma dos valores de todas as cobranças marcadas como Pagas no período filtrado."
            >
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Finalizados
              </div>
              <div
                data-testid="billing-sum-finalized"
                className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400 tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.finalized)}
              </div>
            </div>

            <div className="w-px h-7 bg-[var(--nx-border)] shrink-0" aria-hidden="true" />

            <div
              className="text-right cursor-default"
              data-tooltip="Soma geral de Em andamento + Finalizados no período filtrado (exclui rascunhos)."
            >
              <div className="text-[11px] font-medium text-[var(--nx-muted)] leading-tight mb-0.5">
                Total
              </div>
              <div
                data-testid="billing-sum-total"
                className="text-sm font-bold text-[var(--nx-text)] tabular-data leading-tight"
              >
                {formatMoneyStrict(financialSummary.total)}
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-muted)]">
                <th className="py-3 px-4">Valor</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Vencimento</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Contato</th>
                <th className="py-3 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-border)] select-none">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-[var(--nx-subtle)]">
                    Nenhuma cobrança encontrada neste filtro. Clique em "+" para adicionar manualmente ou subir Nota Fiscal / Boleto.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((doc, idx) => {
                  const effStatus = resolveBillingEffectiveStatus(doc, todayIso);
                  const stMeta = getBillingStatusMeta(effStatus);
                  const isSelected = selectedIds.includes(doc.id);

                  return (
                    <tr
                      key={doc.id}
                      data-testid={`billing-row-${doc.id}`}
                      data-selectable-row="true"
                      onMouseDown={(e) => {
                        if (e.shiftKey) e.preventDefault();
                      }}
                      onClick={(e) => handleRowSelectClick(e, idx, doc.id)}
                      onContextMenu={(e) => handleRowContextMenu(e, doc)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-[var(--nx-primary-soft)]'
                          : 'hover:bg-[var(--nx-bg)]'
                      }`}
                    >
                      {/* Coluna 1: Valor */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-[var(--nx-text)] tabular-data text-[13px]">
                          {formatMoneyBrl(doc.amount)}
                        </div>
                      </td>

                      {/* Coluna 2: Status (Botão Pílula Pastel Clicável) */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          data-interactive="true"
                          data-testid={`billing-status-pill-${doc.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos = clampMenuPos(rect.left, rect.bottom + 6, 195, 215);
                            setDownloadPopover(null);
                            setRowMenu(null);
                            setContextMenu(null);
                            setStatusPopover({
                              docId: doc.id,
                              current: effStatus,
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

                      {/* Coluna 3: Vencimento (+ sino riscado quando pausado) */}
                      <td className="py-3.5 px-4 whitespace-nowrap tabular-data">
                        <div className="inline-flex items-center gap-1.5 text-[var(--nx-text)] font-medium">
                          <span>{formatDateBr(doc.dueDate)}</span>
                          {doc.paused && (
                            <span
                              data-testid={`billing-paused-bell-${doc.id}`}
                              title="Cobrança automática pausada"
                              className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400"
                            >
                              <BellOff className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Coluna 4: Cliente (apenas nome, clicável para abrir Dados/Histórico do cliente) */}
                      <td className="py-3.5 px-4 max-w-[220px]">
                        <button
                          type="button"
                          data-interactive="true"
                          data-testid={`billing-client-link-${doc.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenClient({
                              clientId: doc.clientId || doc.client?.id,
                              customerName: doc.customerName,
                              customerDocument: doc.customerDocument,
                              customerPhone: doc.customerPhone,
                              initialTab: 'data'
                            });
                          }}
                          className="font-semibold text-[var(--nx-text)] hover:underline text-left truncate block max-w-full"
                          title="Abrir ficha e histórico do cliente"
                        >
                          {doc.customerName}
                        </button>
                      </td>

                      {/* Coluna 5: Contato (celular e e-mail clicáveis para copiar) */}
                      <td className="py-3.5 px-4 max-w-[230px]">
                        <div className="space-y-0.5">
                          {doc.customerPhone ? (
                            <button
                              type="button"
                              data-interactive="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyContact(doc.customerPhone || '', 'Celular');
                              }}
                              title="Clique para copiar o celular"
                              className="inline-flex items-center gap-1.5 text-[var(--nx-text)] hover:text-[var(--nx-primary)] tabular-data font-medium group"
                            >
                              <Phone className="w-3 h-3 text-[var(--nx-subtle)] group-hover:text-[var(--nx-primary)] shrink-0" />
                              <span>{doc.customerPhone}</span>
                              <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity" />
                            </button>
                          ) : (
                            <span className="text-[var(--nx-subtle)] text-[11px]">Sem celular</span>
                          )}

                          {doc.customerEmail && (
                            <div>
                              <button
                                type="button"
                                data-interactive="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyContact(doc.customerEmail || '', 'E-mail');
                                }}
                                title="Clique para copiar o e-mail"
                                className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-muted)] hover:text-[var(--nx-text)] max-w-[210px] group"
                              >
                                <Mail className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                                <span className="truncate">{doc.customerEmail}</span>
                                <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 shrink-0 transition-opacity" />
                              </button>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Coluna 6: Botões Finais (Download + 3 Pontinhos em estilo ghost) */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            data-interactive="true"
                            data-testid={`billing-download-btn-${doc.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = clampMenuPos(rect.right - 224, rect.bottom + 6, 224, 165);
                              setStatusPopover(null);
                              setRowMenu(null);
                              setContextMenu(null);
                              setDownloadPopover({ doc, left: pos.left, top: pos.top });
                            }}
                            title="Baixar Nota Fiscal ou Boleto"
                            aria-label="Baixar Nota Fiscal ou Boleto"
                            className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            data-interactive="true"
                            data-testid={`billing-more-btn-${doc.id}`}
                            disabled={busyActionId === doc.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = clampMenuPos(rect.right - 215, rect.bottom + 6, 215, 255);
                              setStatusPopover(null);
                              setDownloadPopover(null);
                              setContextMenu(null);
                              setRowMenu({
                                doc,
                                left: pos.left,
                                top: pos.top,
                                showStatusSub: false,
                                showSendSub: false
                              });
                            }}
                            title="Ações da cobrança"
                            className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
                          >
                            {busyActionId === doc.id ? (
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

      {/* PORTAL 3: POPOVER DE TROCA RÁPIDA NA COLUNA STATUS */}
      {statusPopover &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: statusPopover.left, top: statusPopover.top }}
            className="fixed z-[9992] w-48 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-1"
          >
            {BILLING_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  const id = statusPopover.docId;
                  setStatusPopover(null);
                  handleQuickStatusChange([id], opt.key);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--nx-surface-alt)] text-xs transition-colors"
              >
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${opt.pillClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                  {opt.label}
                </span>
                {statusPopover.current === opt.key && (
                  <Check className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                )}
              </button>
            ))}
          </div>,
          document.body
        )}

      {/* PORTAL 4: POPOVER DO ÍCONE DE DOWNLOAD */}
      {downloadPopover &&
        createPortal(
          <div
            data-testid="billing-download-popover"
            onClick={(e) => e.stopPropagation()}
            style={{ left: downloadPopover.left, top: downloadPopover.top }}
            className="fixed z-[9992] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              disabled={!downloadPopover.doc.nfFileUrl}
              onClick={() => {
                const d = downloadPopover.doc;
                if (!d.nfFileUrl) return;
                setDownloadPopover(null);
                handleDownloadSingle(d.id, 'nf', d.nfFileName || 'Nota Fiscal.pdf');
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                downloadPopover.doc.nfFileUrl
                  ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                  : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
              }`}
            >
              <FileText
                className={`w-3.5 h-3.5 shrink-0 ${
                  downloadPopover.doc.nfFileUrl ? 'text-[var(--nx-primary)]' : 'text-[var(--nx-muted)]'
                }`}
              />
              <span>Baixar Nota Fiscal</span>
            </button>

            <button
              type="button"
              disabled={!downloadPopover.doc.boletoFileUrl}
              onClick={() => {
                const d = downloadPopover.doc;
                if (!d.boletoFileUrl) return;
                setDownloadPopover(null);
                handleDownloadSingle(d.id, 'boleto', d.boletoFileName || 'Boleto.pdf');
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                downloadPopover.doc.boletoFileUrl
                  ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                  : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
              }`}
            >
              <Receipt
                className={`w-3.5 h-3.5 shrink-0 ${
                  downloadPopover.doc.boletoFileUrl ? 'text-emerald-500' : 'text-[var(--nx-muted)]'
                }`}
              />
              <span>Baixar Boleto</span>
            </button>

            <button
              type="button"
              disabled={!(downloadPopover.doc.nfFileUrl && downloadPopover.doc.boletoFileUrl)}
              onClick={() => {
                const d = downloadPopover.doc;
                if (!(d.nfFileUrl && d.boletoFileUrl)) return;
                setDownloadPopover(null);
                handleDownloadZip([d.id], 'both');
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border-t border-[var(--nx-border)] mt-1 pt-2 text-left transition-colors ${
                downloadPopover.doc.nfFileUrl && downloadPopover.doc.boletoFileUrl
                  ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                  : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
              }`}
            >
              <FolderArchive
                className={`w-3.5 h-3.5 shrink-0 ${
                  downloadPopover.doc.nfFileUrl && downloadPopover.doc.boletoFileUrl
                    ? 'text-[var(--nx-primary)]'
                    : 'text-[var(--nx-muted)]'
                }`}
              />
              <span>Baixar os dois (.zip)</span>
            </button>
          </div>,
          document.body
        )}

      {/* PORTAL 5: MENU DOS 3 PONTINHOS DA LINHA */}
      {rowMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: rowMenu.left, top: rowMenu.top }}
            className="fixed z-[9993] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              onClick={() => {
                const d = rowMenu.doc;
                setRowMenu(null);
                openEditModal(d);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>

            {/* Enviar -> expande WhatsApp e E-mail (padrão Vendas) */}
            <button
              type="button"
              data-testid="billing-menu-send-toggle"
              onClick={() =>
                setRowMenu((prev) =>
                  prev ? { ...prev, showSendSub: !prev.showSendSub, showStatusSub: false } : null
                )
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
              const target = rowMenu.doc;
              const hasPhone = Boolean(
                String(target.customerPhone || '').replace(/\D/g, '').length >= 10
              );
              const hasEmail = Boolean(
                target.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.customerEmail)
              );
              return (
                <div
                  data-testid="billing-menu-send-submenu"
                  className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3"
                >
                  <button
                    type="button"
                    disabled={!hasPhone}
                    data-testid="billing-send-whatsapp-btn"
                    onClick={() => {
                      if (!hasPhone) return;
                      setRowMenu(null);
                      handleRemindIds([target.id]);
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
                    data-testid="billing-send-email-btn"
                    onClick={() => {
                      if (!hasEmail) return;
                      setRowMenu(null);
                      handleSendEmailIds([target.id]);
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

            {/* Submenu Alterar status */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setRowMenu((prev) =>
                    prev ? { ...prev, showStatusSub: !prev.showStatusSub, showSendSub: false } : null
                  )
                }
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Check className="w-3.5 h-3.5" />
                  Alterar status
                </span>
                <ChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>

              {rowMenu.showStatusSub && (
                <div className="mt-1 ml-2 pl-2 border-l border-[var(--nx-border)] space-y-1 py-1">
                  {BILLING_STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        const id = rowMenu.doc.id;
                        setRowMenu(null);
                        handleQuickStatusChange([id], opt.key);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                    >
                      <span className={`w-2 h-2 rounded-full ${opt.dotClass}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const d = rowMenu.doc;
                setRowMenu(null);
                handleTogglePause([d.id], !d.paused);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              {rowMenu.doc.paused ? (
                <>
                  <Bell className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Retomar cobrança</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Pausar cobrança</span>
                </>
              )}
            </button>

            <div className="border-t border-[var(--nx-border)] my-1" />

            <button
              type="button"
              onClick={() => {
                const d = rowMenu.doc;
                setRowMenu(null);
                handleDeleteIds([d.id]);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-error)] hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </div>,
          document.body
        )}

      {/* PORTAL 6: MENU DE CONTEXTO UNIFICADO (BOTÃO DIREITO COM SELEÇÃO MÚLTIPLA) */}
      {contextMenu &&
        createPortal(
          <div
            data-testid="billing-context-menu"
            data-selection-keep="true"
            onClick={(e) => e.stopPropagation()}
            style={{ left: contextMenu.left, top: contextMenu.top }}
            className="fixed z-[9994] w-64 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl p-1.5 space-y-0.5"
          >
            <div className="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
              {contextMenu.targetIds.length === 1
                ? '1 cobrança selecionada'
                : `${contextMenu.targetIds.length} cobranças selecionadas`}
            </div>

            {(contextNfCount > 0 || contextBoletoCount > 0) && (
              <>
                {contextNfCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = contextMenu.targetIds;
                      setContextMenu(null);
                      handleDownloadZip(ids, 'nf');
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                      Baixar Notas Fiscais (.zip)
                    </span>
                    <span className="text-[10px] tabular-data text-[var(--nx-muted)]">{contextNfCount}</span>
                  </button>
                )}

                {contextBoletoCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = contextMenu.targetIds;
                      setContextMenu(null);
                      handleDownloadZip(ids, 'boleto');
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                      Baixar Boletos (.zip)
                    </span>
                    <span className="text-[10px] tabular-data text-[var(--nx-muted)]">{contextBoletoCount}</span>
                  </button>
                )}

                {contextNfCount > 0 && contextBoletoCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const ids = contextMenu.targetIds;
                      setContextMenu(null);
                      handleDownloadZip(ids, 'both');
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                  >
                    <FolderArchive className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                    <span>Baixar Todos os Anexos (.zip)</span>
                  </button>
                )}
                <div className="border-t border-[var(--nx-border)] my-1" />
              </>
            )}

            {contextMenu.targetIds.length === 1 && contextDocs[0] && (
              <button
                type="button"
                onClick={() => {
                  const d = contextDocs[0];
                  setContextMenu(null);
                  openEditModal(d);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            )}

            <div>
              <button
                type="button"
                onClick={() =>
                  setContextMenu((prev) =>
                    prev ? { ...prev, showSendSub: !prev.showSendSub, showStatusSub: false } : null
                  )
                }
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Send className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                  <span>
                    Enviar {contextMenu.targetIds.length > 1 ? `(${contextMenu.targetIds.length})` : ''}
                  </span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 opacity-60 transition-transform ${
                    contextMenu.showSendSub ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {contextMenu.showSendSub && (() => {
                const ids = contextMenu.targetIds;
                const phoneCount = contextDocs.filter(
                  (d) => String(d.customerPhone || '').replace(/\D/g, '').length >= 10
                ).length;
                const emailCount = contextDocs.filter(
                  (d) => d.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.customerEmail)
                ).length;
                const hasAnyPhone = phoneCount > 0;
                const hasAnyEmail = emailCount > 0;
                return (
                  <div className="ml-3 pl-2 border-l border-[var(--nx-border)] space-y-1 py-1">
                    <button
                      type="button"
                      disabled={!hasAnyPhone}
                      onClick={() => {
                        if (!hasAnyPhone) return;
                        setContextMenu(null);
                        handleRemindIds(ids);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                        hasAnyPhone
                          ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                          : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <WhatsAppLogoIcon
                          className={`w-4 h-4 shrink-0 ${
                            hasAnyPhone ? 'text-[#25D366]' : 'text-[var(--nx-muted)]'
                          }`}
                        />
                        <span>
                          WhatsApp {ids.length > 1 && hasAnyPhone ? `(${phoneCount})` : ''}
                        </span>
                      </span>
                      {!hasAnyPhone && <span className="text-[10px]">Sem fone</span>}
                    </button>

                    <button
                      type="button"
                      disabled={!hasAnyEmail}
                      onClick={() => {
                        if (!hasAnyEmail) return;
                        setContextMenu(null);
                        handleSendEmailIds(ids);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                        hasAnyEmail
                          ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                          : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Mail
                          className={`w-3.5 h-3.5 shrink-0 ${
                            hasAnyEmail ? 'text-[var(--nx-primary)]' : 'text-[var(--nx-muted)]'
                          }`}
                        />
                        <span>
                          E-mail {ids.length > 1 && hasAnyEmail ? `(${emailCount})` : ''}
                        </span>
                      </span>
                      {!hasAnyEmail && <span className="text-[10px]">Sem e-mail</span>}
                    </button>
                  </div>
                );
              })()}
            </div>

            <div>
              <button
                type="button"
                onClick={() =>
                  setContextMenu((prev) =>
                    prev ? { ...prev, showStatusSub: !prev.showStatusSub, showSendSub: false } : null
                  )
                }
                className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Check className="w-3.5 h-3.5" />
                  Alterar status
                </span>
                <ChevronRight className="w-3.5 h-3.5 opacity-60" />
              </button>
              {contextMenu.showStatusSub && (
                <div className="ml-3 pl-2 border-l border-[var(--nx-border)] space-y-1 py-1">
                  {BILLING_STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        const ids = contextMenu.targetIds;
                        setContextMenu(null);
                        handleQuickStatusChange(ids, opt.key);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                    >
                      <span className={`w-2 h-2 rounded-full ${opt.dotClass}`} />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const ids = contextMenu.targetIds;
                setContextMenu(null);
                handleTogglePause(ids, !contextAllPaused);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              {contextAllPaused ? (
                <>
                  <Bell className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Retomar cobrança</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3.5 h-3.5 text-amber-500" />
                  <span>Pausar cobrança</span>
                </>
              )}
            </button>

            <div className="border-t border-[var(--nx-border)] my-1" />

            <button
              type="button"
              onClick={() => {
                const ids = contextMenu.targetIds;
                setContextMenu(null);
                handleDeleteIds(ids);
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

      {/* MODAL + CRIAR / EDITAR COBRANÇA (COM DROPZONE NO TOPO + PICKER WHATSAPP + AUTO-CADASTRO CLIENTE) */}
      {modalOpen &&
        createPortal(
          <div
            className="nx-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div className="nx-modal-box" role="dialog" aria-modal="true" aria-label="Cobrança">
              <div className="nx-modal-main nx-modal-main--wide p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <CircleDollarSign className="w-4 h-4 text-[var(--nx-primary)]" />
                    <h2 className="text-lg font-bold text-[var(--nx-text)]">
                      {form.id ? 'Editar Cobrança' : 'Nova Cobrança'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    aria-label="Fechar modal"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* CAIXA NO TOPO: ARRASTAR E SOLTAR OU SUBIR NOTA FISCAL / BOLETO (PDF / XML) */}
                <div
                  data-testid="billing-upload-dropzone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (e.dataTransfer.files?.length) {
                      processUploadedFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`mb-4 rounded-2xl border-2 border-dashed p-4 transition-colors ${
                    dragOver
                      ? 'border-[var(--nx-primary)] bg-[var(--nx-primary-soft)]'
                      : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)]'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.xml,application/pdf,application/xml,text/xml"
                    onChange={(e) => {
                      if (e.target.files?.length) processUploadedFiles(e.target.files);
                    }}
                    className="hidden"
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] flex items-center justify-center shrink-0">
                        {extractingFile ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[var(--nx-primary)]" />
                        ) : (
                          <Upload className="w-4 h-4 text-[var(--nx-primary)]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--nx-text)]">
                          {extractingFile
                            ? 'Extraindo dados da nota / boleto...'
                            : 'Arraste Nota Fiscal (PDF/XML) ou Boleto (PDF) aqui'}
                        </div>
                        <div className="text-[11px] text-[var(--nx-muted)]">
                          Os campos abaixo são preenchidos automaticamente. Você também pode preencher manualmente sem enviar arquivos.
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={extractingFile}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-9 px-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] shrink-0"
                    >
                      Selecionar arquivos
                    </button>
                  </div>

                  {(form.nfFileUrl || form.boletoFileUrl) && (
                    <div className="mt-3 pt-3 border-t border-[var(--nx-border)] flex flex-wrap gap-2">
                      {form.nfFileUrl && (
                        <div className="inline-flex items-center rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] transition-colors text-xs overflow-hidden max-w-full">
                          <button
                            type="button"
                            data-testid="billing-attached-nf-open-btn"
                            title="Clique para abrir o documento"
                            onClick={() =>
                              handleOpenAttachedFile(
                                form.nfFileUrl,
                                form.nfFileName || 'Nota Fiscal',
                                form.nfMimeType || undefined
                              )
                            }
                            className="inline-flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--nx-surface-alt)] transition-colors cursor-pointer min-w-0"
                          >
                            <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)] shrink-0" />
                            <span className="font-medium text-[var(--nx-text)] truncate max-w-[220px]">
                              {form.nfFileName || 'Nota Fiscal anexada'}
                            </span>
                            <ExternalLink className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                          </button>
                          <button
                            type="button"
                            aria-label="Remover Nota Fiscal"
                            title="Remover Nota Fiscal"
                            onClick={() =>
                              setForm((p) => ({ ...p, nfFileUrl: '', nfFileName: '', nfMimeType: '' }))
                            }
                            className="border-l border-[var(--nx-border)] px-2 py-1.5 text-[var(--nx-subtle)] hover:text-[var(--nx-error)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {form.boletoFileUrl && (
                        <div className="inline-flex items-center rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] transition-colors text-xs overflow-hidden max-w-full">
                          <button
                            type="button"
                            data-testid="billing-attached-boleto-open-btn"
                            title="Clique para abrir o documento"
                            onClick={() =>
                              handleOpenAttachedFile(
                                form.boletoFileUrl,
                                form.boletoFileName || 'Boleto',
                                form.boletoMimeType || undefined
                              )
                            }
                            className="inline-flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--nx-surface-alt)] transition-colors cursor-pointer min-w-0"
                          >
                            <Receipt className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="font-medium text-[var(--nx-text)] truncate max-w-[220px]">
                              {form.boletoFileName || 'Boleto anexado'}
                            </span>
                            <ExternalLink className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                          </button>
                          <button
                            type="button"
                            aria-label="Remover Boleto"
                            title="Remover Boleto"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                boletoFileUrl: '',
                                boletoFileName: '',
                                boletoMimeType: ''
                              }))
                            }
                            className="border-l border-[var(--nx-border)] px-2 py-1.5 text-[var(--nx-subtle)] hover:text-[var(--nx-error)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* AVISO PARA CADASTRAR CLIENTE AUTOMATICAMENTE QUANDO NÃO ENCONTRADO NA NOTA */}
                {suggestedClientPrompt && (
                  <div
                    data-testid="billing-register-client-prompt"
                    className="mb-4 p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <UserPlus className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 text-xs">
                        <div className="font-bold text-[var(--nx-text)]">
                          Cliente não encontrado no cadastro. Deseja cadastrar agora?
                        </div>
                        <div className="text-[var(--nx-muted)] mt-0.5 truncate">
                          {suggestedClientPrompt.tradeName || 'Sem nome'}{' '}
                          {suggestedClientPrompt.document ? `· ${suggestedClientPrompt.document}` : ''}{' '}
                          {suggestedClientPrompt.email ? `· ${suggestedClientPrompt.email}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSuggestedClientPrompt(null)}
                        className="h-8 px-3 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs font-medium text-[var(--nx-muted)]"
                      >
                        Agora não
                      </button>
                      <button
                        type="button"
                        disabled={creatingSuggestedClient}
                        onClick={handleConfirmRegisterSuggestedClient}
                        data-testid="billing-confirm-register-client-btn"
                        className="h-8 px-3.5 rounded-lg bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        {creatingSuggestedClient ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        Cadastrar cliente
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSaveBilling} noValidate className="space-y-3.5">
                  {/* Selecionar Cliente existente (botão lupa -> painel lateral) + CPF / CNPJ (auto-preenchimento) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div
                      className={`nx-field !mb-0 relative ${
                        shaking && fieldErrors.customerName ? 'nx-shake' : ''
                      }`}
                    >
                      <input
                        type="text"
                        placeholder=" "
                        autoComplete="off"
                        value={form.customerName}
                        data-testid="billing-customer-name-input"
                        className={fieldErrors.customerName ? 'has-error' : undefined}
                        aria-invalid={Boolean(fieldErrors.customerName) || undefined}
                        style={{ paddingRight: '46px' }}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (fieldErrors.customerName) {
                            setFieldErrors((p) => ({ ...p, customerName: undefined }));
                          }
                          const matched = clients.find(
                            (c) => normalizeStr(c.tradeName) === normalizeStr(val)
                          );
                          setForm((prev) => ({
                            ...prev,
                            customerName: val,
                            ...(matched
                              ? {
                                  clientId: matched.id,
                                  customerDocument: matched.document
                                    ? formatCpfCnpj(matched.document)
                                    : prev.customerDocument,
                                  customerPhone:
                                    matched.linkedContactPhone ||
                                    matched.phone ||
                                    prev.customerPhone,
                                  customerEmail: matched.email || prev.customerEmail
                                }
                              : {})
                          }));
                        }}
                      />
                      <label>Cliente / Empresa *</label>
                      <div className="absolute right-[8px] top-[7px] z-10 flex items-center">
                        <button
                          type="button"
                          onClick={() => openSidePanel(clientPanelOpen ? 'none' : 'clients')}
                          aria-label="Pesquisar clientes cadastrados"
                          title="Pesquisar clientes cadastrados"
                          data-testid="billing-client-picker-trigger"
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors shrink-0 ${
                            clientPanelOpen
                              ? 'border-[#0A0A0B] bg-[#0A0A0B] text-[#D4FF00] dark:border-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                              : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] hover:text-[var(--nx-primary)]'
                          }`}
                        >
                          <Search className="w-4 h-4" />
                        </button>
                      </div>
                      {fieldErrors.customerName && (
                        <p className="nx-field-error" data-testid="billing-error-customerName">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{fieldErrors.customerName}</span>
                        </p>
                      )}
                    </div>

                    <CnpjLookupField
                      value={form.customerDocument}
                      onChange={(formatted) => setForm((p) => ({ ...p, customerDocument: formatted }))}
                      clients={clients}
                      selectedClientId={form.clientId || null}
                      testId="billing-document-input"
                      onApplyRegisteredClient={(client) => {
                        applyClientToForm(
                          client,
                          `Cliente cadastrado "${client.tradeName}" aplicado pelo CPF/CNPJ.`
                        );
                      }}
                      onApplyCnpjData={(data, { preserveExisting }) => {
                        setForm((prev) => {
                          const keep = preserveExisting || Boolean(prev.clientId);
                          return {
                            ...prev,
                            customerDocument: data.document || prev.customerDocument,
                            customerName:
                              keep && prev.customerName.trim()
                                ? prev.customerName
                                : data.tradeName || data.legalName || prev.customerName,
                            customerPhone:
                              keep && prev.customerPhone.trim()
                                ? prev.customerPhone
                                : data.phone || prev.customerPhone,
                            customerEmail:
                              keep && prev.customerEmail.trim()
                                ? prev.customerEmail
                                : data.email || prev.customerEmail
                          };
                        });
                        onNotify('Dados do CNPJ aplicados na cobrança.');
                      }}
                    />
                  </div>

                  {/* Telefone WhatsApp (digitável + ícone seletor de contato) + E-mail (auto-preenchimento NEO) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="nx-field !mb-0 relative">
                      <input
                        type="tel"
                        inputMode="tel"
                        placeholder=" "
                        value={form.customerPhone}
                        data-testid="billing-phone-input"
                        onChange={(e) =>
                          setForm((p) => ({ ...p, customerPhone: e.target.value }))
                        }
                        style={{ paddingRight: '46px' }}
                      />
                      <label>Telefone WhatsApp</label>
                      <div className="absolute right-[8px] top-[7px] z-10 flex items-center">
                        <WhatsAppPickerButton
                          active={waPanelOpen}
                          onClick={() => openSidePanel(waPanelOpen ? 'none' : 'whatsapp')}
                        />
                      </div>
                    </div>

                    <EmailAutocompleteField
                      label="E-mail"
                      value={form.customerEmail}
                      onChange={(val) => {
                        setForm((p) => ({ ...p, customerEmail: val }));
                        if (fieldErrors.customerEmail) {
                          setFieldErrors((p) => ({ ...p, customerEmail: undefined }));
                        }
                      }}
                      error={fieldErrors.customerEmail}
                      errorTestId="billing-error-customerEmail"
                      shake={shaking}
                      testId="billing-email-input"
                      suggestionsTestId="billing-email-suggestions"
                      className="!mb-0"
                    />
                  </div>

                  {/* Valor + Vencimento + Status (Componentes Oficiais NEO 46px · 2 por linha no mobile) */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 items-start">
                    <div className="col-span-1 order-1 sm:order-1">
                      <NumberField
                        label="Valor (R$)"
                        value={form.amount}
                        onChange={(val) => {
                          setForm((p) => ({ ...p, amount: val }));
                          if (fieldErrors.amount) {
                            setFieldErrors((p) => ({ ...p, amount: undefined }));
                          }
                        }}
                        currency
                        step={1}
                        min={0}
                        error={fieldErrors.amount}
                        shake={shaking}
                        testId="billing-amount-input"
                        className="!mb-0"
                      />
                    </div>

                    <div
                      data-testid="billing-duedate-picker"
                      className="col-span-2 order-3 sm:col-span-1 sm:order-2 relative h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all"
                    >
                      <span className="absolute left-3 top-[6px] text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
                        Vencimento
                      </span>
                      <CustomDatePicker
                        variant="embedded"
                        value={form.dueDate}
                        onChange={(nextDate) => {
                          dueDateManualRef.current = Boolean(nextDate);
                          setForm((p) => ({ ...p, dueDate: nextDate }));
                        }}
                        placeholder="Escolher data"
                        ariaLabel="Data de vencimento"
                      />
                    </div>

                    <div className="col-span-1 order-2 sm:order-3">
                      <CustomSelect
                        label="Status"
                        className="!mb-0"
                        value={form.status}
                        onChange={(val) => setForm((p) => ({ ...p, status: val as BillingStatusKey }))}
                        options={BILLING_STATUS_OPTIONS.map((opt) => ({
                          value: opt.key,
                          label: opt.label
                        }))}
                      />
                    </div>
                  </div>

                  <div className="nx-field !mb-0">
                    <input
                      type="text"
                      placeholder=" "
                      value={form.title}
                      data-testid="billing-title-input"
                      onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    />
                    <label>Título / Descrição (ex: NF-e 1245 · Mensalidade)</label>
                  </div>

                  {/* Checkbox NEO customizado para Pausa Automática */}
                  <div className="pt-1">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={form.paused}
                      data-testid="billing-pause-checkbox"
                      onClick={() => setForm((p) => ({ ...p, paused: !p.paused }))}
                      className={`w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-all active:scale-[0.99] ${
                        form.paused
                          ? 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)]'
                          : 'border-[var(--nx-border)] bg-[var(--nx-surface)] hover:border-[var(--nx-border-strong)]'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center shrink-0 transition-colors ${
                          form.paused
                            ? 'bg-[#0A0A0B] border-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:border-[#D4FF00] dark:text-[#0A0A0B]'
                            : 'bg-[var(--nx-surface)] border-[var(--nx-border-strong)] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2.75} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--nx-text)]">
                          <BellOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Pausar aviso automático no vencimento</span>
                        </div>
                        <div className="text-[11px] text-[var(--nx-muted)] mt-0.5">
                          Quando ativado, o sistema não envia o lembrete automático às 09h pelo WhatsApp.
                        </div>
                      </div>
                    </button>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-border)]">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="h-10 px-4 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      data-testid="billing-save-btn"
                      className="nx-btn-primary h-10 px-5 text-xs"
                    >
                      {saving ? 'Salvando...' : form.id ? 'Salvar alterações' : 'Adicionar cobrança'}
                    </button>
                  </div>
                </form>
              </div>

              {sidePanelMode !== 'none' && (
                <div
                  className="fixed inset-0 z-[10015] bg-black/50 backdrop-blur-[2px] min-[901px]:hidden"
                  onClick={() => openSidePanel('none')}
                />
              )}
              <div
                className={`nx-modal-side-panel ${sidePanelMode !== 'none' ? 'open' : ''}`}
                role={sidePanelMode !== 'none' ? 'dialog' : undefined}
                aria-label={
                  renderedSidePanel === 'clients'
                    ? 'Selecionar Cliente Cadastrado'
                    : 'Contatos do WhatsApp'
                }
                data-testid={
                  renderedSidePanel === 'clients'
                    ? 'billing-client-side-panel'
                    : 'whatsapp-contacts-side-panel'
                }
              >
                {renderedSidePanel === 'whatsapp' ? (
                  <WhatsAppContactsSidePanel
                    bare
                    isOpen={waPanelOpen}
                    onClose={() => openSidePanel('none')}
                    contacts={whatsappContacts}
                    selectedPhone={form.customerPhone}
                    onSelect={(contact) => {
                      const displayName = contact.name || contact.pushName || '';
                      setForm((prev) => ({
                        ...prev,
                        customerPhone: contact.phone,
                        customerName: prev.customerName.trim() ? prev.customerName : displayName
                      }));
                    }}
                  />
                ) : (
                  <RegisteredClientsSidePanel
                    bare
                    isOpen={clientPanelOpen}
                    onClose={() => openSidePanel('none')}
                    clients={clients}
                    whatsappContacts={whatsappContacts}
                    selectedClientId={form.clientId}
                    selectedClientName={form.customerName}
                    testIdPrefix="billing"
                    onSelect={(client) => {
                      applyClientToForm(client, `Cliente "${client.tradeName}" selecionado.`);
                      openSidePanel('none');
                    }}
                  />
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

    </div>
  );
};

export default BillingTab;
