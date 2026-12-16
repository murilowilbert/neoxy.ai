import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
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
import { CustomDatePicker } from '../CustomDatePicker';
import { CustomSelect } from '../CustomSelect';
import { NumberField } from '../NumberField';
import { ClientItem } from './ClientsTab';
import { WhatsAppContactItem } from './WhatsAppContactsTab';
import {
  WhatsAppContactsSidePanel,
  WhatsAppPickerButton
} from '../WhatsAppContactPickerPopover';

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

const MONTH_LABELS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

export const BILLING_STATUS_OPTIONS: Array<{
  key: BillingStatusKey;
  label: string;
  pillClass: string;
  dotClass: string;
}> = [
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

const SORT_OPTIONS: Array<{ key: SortOption; label: string }> = [
  { key: 'recent', label: 'Mais recentes' },
  { key: 'due_asc', label: 'Vencimento próximo' },
  { key: 'amount_desc', label: 'Valor decrescente' },
  { key: 'amount_asc', label: 'Valor crescente' },
  { key: 'oldest', label: 'Mais antigos' },
  { key: 'alpha_asc', label: 'Alfabético (A–Z)' },
  { key: 'alpha_desc', label: 'Alfabético (Z–A)' }
];

function getTodayIsoBrt(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function resolveBillingEffectiveStatus(doc: BillingItem, todayIso = getTodayIsoBrt()): BillingStatusKey {
  const st = String(doc.effectiveStatus || doc.status || 'PENDING').toUpperCase();
  if (st === 'REVIEWED' || st === 'PAID') return 'PAID';
  if (st === 'PAYMENT_REPORTED') return 'PAYMENT_REPORTED';
  if (st === 'DRAFT') return 'DRAFT';
  if (st === 'OVERDUE') return 'OVERDUE';
  if (st === 'PENDING' && doc.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(doc.dueDate) && doc.dueDate < todayIso) {
    return 'OVERDUE';
  }
  return 'PENDING';
}

export function getBillingStatusMeta(statusKey: BillingStatusKey) {
  return BILLING_STATUS_OPTIONS.find((s) => s.key === statusKey) || BILLING_STATUS_OPTIONS[0];
}

export function formatMoneyBrl(val?: number | null): string {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return '-';
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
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
  status: 'PENDING',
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
  const todayIso = useMemo(() => getTodayIsoBrt(), []);
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
  const currentMonthStr = todayIso.slice(0, 7); // YYYY-MM (padrão no mês atual)

  const [search, setSearch] = useState('');
  const [statusTab, setStatusTab] = useState<StatusTabFilter>('ALL');
  const [sortBy, setSortBy] = useState<SortOption>('recent');
  const [monthFilter, setMonthFilter] = useState<string>(currentMonthStr); // 'YYYY-MM' | 'all'
  const [pickerYear, setPickerYear] = useState<number>(currentYear);

  // Popovers globais
  const [sortOpen, setSortOpen] = useState(false);
  const [monthOpen, setMonthOpen] = useState(false);
  const sortBtnRef = useRef<HTMLButtonElement>(null);
  const monthBtnRef = useRef<HTMLButtonElement>(null);
  const [sortPos, setSortPos] = useState({ left: 0, top: 0 });
  const [monthPos, setMonthPos] = useState({ left: 0, top: 0 });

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
  } | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    targetIds: string[];
    left: number;
    top: number;
    showStatusSub: boolean;
  } | null>(null);

  // Modal Criar / Editar + Dropzone + WhatsApp Picker + Sugestão de Cadastro de Cliente
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<BillingFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [extractingFile, setExtractingFile] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [waPanelOpen, setWaPanelOpen] = useState(false);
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fecha todos os menus ao clicar fora / pressionar Escape
  useEffect(() => {
    const closeAll = () => {
      setSortOpen(false);
      setMonthOpen(false);
      setStatusPopover(null);
      setDownloadPopover(null);
      setRowMenu(null);
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAll();
        setSelectedIds([]);
      }
    };
    window.addEventListener('click', closeAll);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeAll);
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
      if (monthFilter !== 'all') {
        const ref = doc.dueDate || (doc.createdAt ? doc.createdAt.slice(0, 10) : '');
        if (!ref.startsWith(monthFilter)) return false;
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

  const activeMonthDisplay = useMemo(() => {
    if (monthFilter === 'all') return 'Todos';
    const [yr, mo] = monthFilter.split('-');
    const idx = Number(mo) - 1;
    const label = MONTH_LABELS[idx] || monthFilter;
    return Number(yr) === currentYear ? label : `${label.slice(0, 3)}/${yr.slice(2)}`;
  }, [monthFilter, currentYear]);

  function openCreateModal() {
    setForm({
      ...EMPTY_FORM,
      dueDate: todayIso
    });
    setSuggestedClientPrompt(null);
    setWaPanelOpen(false);
    setModalOpen(true);
  }

  function openEditModal(doc: BillingItem) {
    setForm({
      id: doc.id,
      clientId: doc.clientId || '',
      title: doc.title || '',
      customerName: doc.customerName || '',
      customerDocument: doc.customerDocument || '',
      customerPhone: doc.customerPhone || '',
      customerEmail: doc.customerEmail || '',
      amount: doc.amount !== undefined && doc.amount !== null ? String(doc.amount) : '',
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
    setSuggestedClientPrompt(null);
    setWaPanelOpen(false);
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
        setForm((prev) => {
          const isNf = res.docRole === 'NF';
          return {
            ...prev,
            clientId: prev.clientId || res.matchedClient?.id || '',
            title: prev.title.trim() ? prev.title : ext.title || prev.title,
            customerName: prev.customerName.trim()
              ? prev.customerName
              : res.matchedClient?.tradeName || ext.customerName || prev.customerName,
            customerDocument: prev.customerDocument.trim()
              ? prev.customerDocument
              : res.matchedClient?.document || ext.customerDocument || prev.customerDocument,
            customerPhone: prev.customerPhone.trim()
              ? prev.customerPhone
              : res.matchedClient?.linkedContactPhone ||
                res.matchedClient?.phone ||
                ext.customerPhone ||
                prev.customerPhone,
            customerEmail: prev.customerEmail.trim()
              ? prev.customerEmail
              : res.matchedClient?.email || ext.customerEmail || prev.customerEmail,
            amount: prev.amount.trim()
              ? prev.amount
              : ext.amount !== null && ext.amount !== undefined
              ? String(ext.amount)
              : prev.amount,
            dueDate: prev.dueDate.trim() ? prev.dueDate : ext.dueDate || prev.dueDate,
            ...(isNf
              ? {
                  nfFileUrl: res.fileUrl,
                  nfFileName: res.fileName,
                  nfMimeType: res.mimeType
                }
              : {
                  boletoFileUrl: res.fileUrl,
                  boletoFileName: res.fileName,
                  boletoMimeType: res.mimeType
                })
          };
        });

        if (res.matchedClient) {
          onNotify(`Arquivo lido e vinculado a "${res.matchedClient.tradeName}".`);
        } else if (res.suggestedNewClient) {
          setSuggestedClientPrompt(res.suggestedNewClient);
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
    if (!form.customerName.trim()) {
      onNotify('Informe o nome do cliente.');
      return;
    }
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
          customerEmail: form.customerEmail.trim() || null,
          amount: form.amount ? Number(String(form.amount).replace(',', '.')) : null,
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
    if (!window.confirm(`Deseja realmente excluir ${label}?`)) return;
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
        onNotify(`${res.sentCount} de ${res.total} cobranças enviadas no WhatsApp.`);
      }
      await onRefresh();
    } catch (err: any) {
      onNotify(err.message || 'Não foi possível enviar a cobrança agora.');
    } finally {
      setBusyActionId(null);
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
      showStatusSub: false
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
      {/* BARRA SUPERIOR: TÍTULO + AÇÕES GLOBAIS */}
      <div className="nx-spotlight-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Receipt className="w-5 h-5 text-[var(--nx-primary)] shrink-0" />
              <h2 className="text-lg font-bold text-[var(--nx-text)]">Cobranças</h2>
            </div>
            <p className="text-xs text-[var(--nx-muted)] mt-0.5">
              Suba Notas Fiscais e Boletos (PDF ou XML). O sistema extrai os dados e envia um aviso informativo no dia do vencimento às 09h.
            </p>
          </div>

          {/* Ações Globais: Pesquisar · + · Filtrar · Mês · Exportar */}
          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative basis-full sm:basis-auto sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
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

            <button
              type="button"
              onClick={openCreateModal}
              data-testid="billing-add-btn"
              title="Nova cobrança ou subir Nota Fiscal / Boleto"
              className="nx-btn-primary h-11 sm:h-10 px-3.5 text-xs shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Nova</span>
            </button>

            {/* Filtrar (Ordenação) */}
            <button
              ref={sortBtnRef}
              type="button"
              data-testid="billing-sort-btn"
              onClick={(e) => {
                e.stopPropagation();
                const rect = sortBtnRef.current?.getBoundingClientRect();
                if (rect) setSortPos(clampMenuPos(rect.left, rect.bottom + 6, 210, 260));
                setMonthOpen(false);
                setSortOpen((o) => !o);
              }}
              className="nx-btn-sort h-11 sm:h-10 px-3.5 text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Filtrar</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>

            {/* Mês */}
            <button
              ref={monthBtnRef}
              type="button"
              data-testid="billing-month-btn"
              onClick={(e) => {
                e.stopPropagation();
                const rect = monthBtnRef.current?.getBoundingClientRect();
                if (rect) setMonthPos(clampMenuPos(rect.right - 260, rect.bottom + 6, 260, 280));
                setSortOpen(false);
                setMonthOpen((o) => !o);
              }}
              className="nx-btn-sort h-11 sm:h-10 px-3.5 text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
              <span>{activeMonthDisplay}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>

            {/* Exportar PDF */}
            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              data-testid="billing-export-btn"
              className="h-11 sm:h-10 px-3.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 shrink-0"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>Exportar</span>
            </button>
          </div>
        </div>

        {/* Abas de Status Rápido em 1 clique */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          {(
            [
              { key: 'ALL', label: 'Todos', count: statusCounts.ALL },
              { key: 'PENDING', label: 'Vencendo', count: statusCounts.PENDING },
              { key: 'OVERDUE', label: 'Atrasados', count: statusCounts.OVERDUE },
              {
                key: 'PAYMENT_REPORTED',
                label: 'Informou pagamento',
                count: statusCounts.PAYMENT_REPORTED
              },
              { key: 'PAID', label: 'Pagos', count: statusCounts.PAID }
            ] as Array<{ key: StatusTabFilter; label: string; count: number }>
          ).map((tab) => {
            const active = statusTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-testid={`billing-status-tab-${tab.key}`}
                onClick={() => setStatusTab(tab.key)}
                className={`inline-flex items-center gap-2 px-3.5 h-9 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
                  active
                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                    : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-data ${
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

      {/* Barra de Multi-Seleção (Ctrl/Shift + Botão Direito) */}
      {selectedIds.length > 0 && (
        <div
          data-testid="billing-selection-bar"
          className="nx-spotlight-card px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-[var(--nx-primary)] bg-[var(--nx-primary-soft)]"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--nx-text)]">
            <span className="px-2 py-0.5 rounded-full bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] tabular-data font-bold">
              {selectedIds.length}
            </span>
            <span>
              {selectedIds.length === 1
                ? 'cobrança selecionada (Ctrl/Shift + clique para selecionar várias · botão direito para ações em lote)'
                : 'cobranças selecionadas · clique com o botão direito para baixar ZIP ou aplicar ações em lote'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadZip(selectedIds, 'both')}
              className="h-8 px-3 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 hover:border-[var(--nx-primary)]"
            >
              <FolderArchive className="w-3.5 h-3.5" />
              Baixar ZIP
            </button>
            <button
              type="button"
              onClick={() => handleRemindIds(selectedIds)}
              className="h-8 px-3 rounded-lg bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              Cobrar agora
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="h-8 px-2.5 rounded-lg text-xs text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
            >
              Limpar
            </button>
          </div>
        </div>
      )}

      {/* CARDS MOBILE (< md) */}
      <div className="md:hidden space-y-3" data-testid="billing-mobile-list">
        {filteredAndSorted.length === 0 ? (
          <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-subtle)]">
            Nenhuma cobrança encontrada para este filtro.
          </div>
        ) : (
          filteredAndSorted.map((doc, idx) => {
            const effStatus = resolveBillingEffectiveStatus(doc, todayIso);
            const stMeta = getBillingStatusMeta(effStatus);
            const isSelected = selectedIds.includes(doc.id);
            const hasFiles = Boolean(doc.nfFileUrl || doc.boletoFileUrl);

            return (
              <div
                key={`mob-bill-${doc.id}`}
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold shrink-0 active:scale-95 transition-transform ${stMeta.pillClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dotClass}`} />
                    <span>{stMeta.label}</span>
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

                <div className="flex items-center justify-end gap-2 pt-1">
                  {hasFiles && (
                    <button
                      type="button"
                      data-interactive="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 160);
                        setDownloadPopover({ doc, left: pos.left, top: pos.top });
                      }}
                      className="w-10 h-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
                      aria-label="Baixar arquivos"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    data-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 260);
                      setRowMenu({ doc, left: pos.left, top: pos.top, showStatusSub: false });
                    }}
                    className="w-10 h-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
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
                  const hasFiles = Boolean(doc.nfFileUrl || doc.boletoFileUrl);

                  return (
                    <tr
                      key={doc.id}
                      data-testid={`billing-row-${doc.id}`}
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
                        {(doc.hasNf || doc.hasBoleto) && (
                          <div className="flex items-center gap-1 mt-1">
                            {doc.hasNf && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[9.5px] font-semibold text-[var(--nx-muted)]">
                                NF
                              </span>
                            )}
                            {doc.hasBoleto && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[9.5px] font-semibold text-[var(--nx-muted)]">
                                Boleto
                              </span>
                            )}
                          </div>
                        )}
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
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11.5px] font-semibold transition-all hover:brightness-95 active:scale-95 ${stMeta.pillClass}`}
                          title="Clique para alterar o status"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dotClass}`} />
                          <span>{stMeta.label}</span>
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

                      {/* Coluna 6: Botões Finais (Download + 3 Pontinhos) */}
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {hasFiles && (
                            <button
                              type="button"
                              data-interactive="true"
                              data-testid={`billing-download-btn-${doc.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                const pos = clampMenuPos(rect.right - 220, rect.bottom + 6, 220, 165);
                                setStatusPopover(null);
                                setRowMenu(null);
                                setContextMenu(null);
                                setDownloadPopover({ doc, left: pos.left, top: pos.top });
                              }}
                              title="Baixar Nota Fiscal ou Boleto"
                              className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)] inline-flex items-center justify-center transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}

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
                                showStatusSub: false
                              });
                            }}
                            title="Ações da cobrança"
                            className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)] inline-flex items-center justify-center transition-colors"
                          >
                            {busyActionId === doc.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <MoreVertical className="w-3.5 h-3.5" />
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

      {/* PORTAL 1: POPOVER DE ORDENAÇÃO (FILTRAR) */}
      {sortOpen &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: sortPos.left, top: sortPos.top }}
            className="fixed z-[9990] w-52 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            {SORT_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setSortBy(opt.key);
                  setSortOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  sortBy === opt.key
                    ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] font-semibold'
                    : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                }`}
              >
                <span>{opt.label}</span>
                {sortBy === opt.key && <Check className="w-3.5 h-3.5" />}
              </button>
            ))}
          </div>,
          document.body
        )}

      {/* PORTAL 2: POPOVER DE SELETOR DE MÊS (+ TODOS) */}
      {monthOpen &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: monthPos.left, top: monthPos.top }}
            className="fixed z-[9990] w-64 rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-3 space-y-3"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPickerYear((y) => y - 1)}
                className="w-7 h-7 rounded-lg border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-[var(--nx-text)] tabular-data">{pickerYear}</span>
              <button
                type="button"
                onClick={() => setPickerYear((y) => y + 1)}
                className="w-7 h-7 rounded-lg border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {MONTH_LABELS.map((mName, idx) => {
                const value = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                const selected = monthFilter === value;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setMonthFilter(value);
                      setMonthOpen(false);
                    }}
                    className={`py-2 px-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      selected
                        ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                        : 'bg-[var(--nx-bg)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] border border-transparent'
                    }`}
                  >
                    {mName.slice(0, 3)}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="billing-month-all-btn"
              onClick={() => {
                setMonthFilter('all');
                setMonthOpen(false);
              }}
              className={`w-full py-2 rounded-lg text-xs font-bold border transition-colors ${
                monthFilter === 'all'
                  ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
              }`}
            >
              Todos
            </button>
          </div>,
          document.body
        )}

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
            onClick={(e) => e.stopPropagation()}
            style={{ left: downloadPopover.left, top: downloadPopover.top }}
            className="fixed z-[9992] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            {downloadPopover.doc.nfFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const d = downloadPopover.doc;
                  setDownloadPopover(null);
                  handleDownloadSingle(d.id, 'nf', d.nfFileName || 'Nota Fiscal.pdf');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)] shrink-0" />
                <span>Baixar Nota Fiscal</span>
              </button>
            )}

            {downloadPopover.doc.boletoFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const d = downloadPopover.doc;
                  setDownloadPopover(null);
                  handleDownloadSingle(d.id, 'boleto', d.boletoFileName || 'Boleto.pdf');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Baixar Boleto</span>
              </button>
            )}

            {downloadPopover.doc.nfFileUrl && downloadPopover.doc.boletoFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const d = downloadPopover.doc;
                  setDownloadPopover(null);
                  handleDownloadZip([d.id], 'both');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] border-t border-[var(--nx-border)] mt-1 pt-2 text-left"
              >
                <FolderArchive className="w-3.5 h-3.5 text-[var(--nx-primary)] shrink-0" />
                <span>Baixar os dois (.zip)</span>
              </button>
            )}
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

            <button
              type="button"
              onClick={() => {
                const d = rowMenu.doc;
                setRowMenu(null);
                handleRemindIds([d.id]);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              title="Envia via WhatsApp (e e-mail quando conectado)"
            >
              <Send className="w-3.5 h-3.5 text-emerald-500" />
              <span>Cobrar agora</span>
            </button>

            {/* Submenu Alterar status */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setRowMenu((prev) => (prev ? { ...prev, showStatusSub: !prev.showStatusSub } : null))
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

            <button
              type="button"
              onClick={() => {
                const ids = contextMenu.targetIds;
                setContextMenu(null);
                handleRemindIds(ids);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              <Send className="w-3.5 h-3.5 text-emerald-500" />
              <span>
                Cobrar agora {contextMenu.targetIds.length > 1 ? `(${contextMenu.targetIds.length})` : ''}
              </span>
            </button>

            <div>
              <button
                type="button"
                onClick={() =>
                  setContextMenu((prev) => (prev ? { ...prev, showStatusSub: !prev.showStatusSub } : null))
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
                    <Receipt className="w-4 h-4 text-[var(--nx-primary)]" />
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
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs">
                          <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                          <span className="font-medium text-[var(--nx-text)] truncate max-w-[220px]">
                            {form.nfFileName || 'Nota Fiscal anexada'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({ ...p, nfFileUrl: '', nfFileName: '', nfMimeType: '' }))
                            }
                            className="text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {form.boletoFileUrl && (
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs">
                          <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                          <span className="font-medium text-[var(--nx-text)] truncate max-w-[220px]">
                            {form.boletoFileName || 'Boleto anexado'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                boletoFileUrl: '',
                                boletoFileName: '',
                                boletoMimeType: ''
                              }))
                            }
                            className="text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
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

                <form onSubmit={handleSaveBilling} className="space-y-3.5">
                  {/* Selecionar Cliente existente (opcional) + Nome */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="nx-field !mb-0">
                      <input
                        type="text"
                        placeholder=" "
                        required
                        list="billing-clients-datalist"
                        value={form.customerName}
                        data-testid="billing-customer-name-input"
                        onChange={(e) => {
                          const val = e.target.value;
                          const matched = clients.find(
                            (c) => normalizeStr(c.tradeName) === normalizeStr(val)
                          );
                          setForm((prev) => ({
                            ...prev,
                            customerName: val,
                            ...(matched
                              ? {
                                  clientId: matched.id,
                                  customerDocument: matched.document || prev.customerDocument,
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
                      <datalist id="billing-clients-datalist">
                        {clients.map((c) => (
                          <option key={c.id} value={c.tradeName} />
                        ))}
                      </datalist>
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        type="text"
                        placeholder=" "
                        value={form.customerDocument}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, customerDocument: e.target.value }))
                        }
                      />
                      <label>CPF / CNPJ</label>
                    </div>
                  </div>

                  {/* Telefone WhatsApp (digitável + ícone seletor de contato) + E-mail */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="nx-field !mb-0 relative">
                      <input
                        type="text"
                        placeholder=" "
                        value={form.customerPhone}
                        data-testid="billing-phone-input"
                        onChange={(e) =>
                          setForm((p) => ({ ...p, customerPhone: e.target.value }))
                        }
                        style={{ paddingRight: '46px' }}
                      />
                      <label>Telefone WhatsApp</label>
                      <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
                        <WhatsAppPickerButton
                          active={waPanelOpen}
                          onClick={() => setWaPanelOpen((o) => !o)}
                        />
                      </div>
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        type="email"
                        placeholder=" "
                        value={form.customerEmail}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, customerEmail: e.target.value }))
                        }
                      />
                      <label>E-mail</label>
                    </div>
                  </div>

                  {/* Valor + Vencimento + Status (Componentes Oficiais NEO 46px) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-stretch">
                    <NumberField
                      label="Valor (R$)"
                      value={form.amount}
                      onChange={(val) => setForm((p) => ({ ...p, amount: val }))}
                      step={1}
                      min={0}
                      className="!mb-0"
                    />

                    <div
                      data-testid="billing-duedate-picker"
                      className="relative h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all"
                    >
                      <span className="absolute left-3 top-[6px] text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
                        Vencimento
                      </span>
                      <CustomDatePicker
                        variant="embedded"
                        value={form.dueDate}
                        onChange={(nextDate) => setForm((p) => ({ ...p, dueDate: nextDate }))}
                        placeholder="Escolher data"
                        ariaLabel="Data de vencimento"
                      />
                    </div>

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

              <WhatsAppContactsSidePanel
                isOpen={waPanelOpen}
                onClose={() => setWaPanelOpen(false)}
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
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default BillingTab;
