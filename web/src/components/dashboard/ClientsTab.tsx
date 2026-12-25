import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bell,
  BellOff,
  Building2,
  Check,
  ChevronRight,
  CircleDollarSign,
  Copy,
  Download,
  Edit3,
  FilePen,
  FileText,
  Loader2,
  Mail,
  MapPin,
  MoreVertical,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Store,
  Trash2,
  Upload,
  User,
  X
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../../lib/api';
import { useConfirmDialog } from '../ConfirmDialogProvider';
import { EmailAutocompleteField } from '../EmailAutocompleteField';
import { UfSelectField } from '../UfSelectField';
import {
  CLIENT_HISTORY_SORT_OPTIONS,
  CLIENT_SALES_SORT_OPTIONS,
  NeoMonthPickerButton,
  NeoSortButton
} from '../NeoToolbarControls';
import {
  BillingItem,
  BILLING_STATUS_OPTIONS,
  BillingStatusKey,
  extractYearMonthKey,
  formatDateBr,
  formatMoneyBrl,
  getBillingStatusMeta,
  resolveBillingEffectiveStatus
} from './BillingTab';
import { SaleQuoteModal } from './sales/SaleQuoteModal';
import { GenerateBillingModal } from './sales/GenerateBillingModal';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  EquipmentItem,
  QuoteStatusKey,
  SalesQuoteConfig,
  SalesQuoteItem
} from './sales/types';
import { WhatsAppContactItem } from './WhatsAppContactsTab';
import {
  WhatsAppBrandIcon,
  WhatsAppContactsSidePanel,
  WhatsAppPickerButton
} from '../WhatsAppContactPickerPopover';
import { CnpjLookupField } from '../CnpjLookupField';

export interface ClientItem {
  id: string;
  document?: string | null;
  legalName?: string | null;
  tradeName: string;
  representativeName?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  whatsappLinked?: boolean;
  linkedContactPhone?: string | null;
  customAvatar?: boolean;
  isWhatsAppLinked?: boolean;
  whatsappAvatarUrl?: string | null;
  linkedContactName?: string | null;
  notes?: string | null;
  createdAt?: string;
}

export interface ClientOpenRequest {
  clientId?: string | null;
  customerName?: string | null;
  customerDocument?: string | null;
  customerPhone?: string | null;
  initialTab?: 'data' | 'sales' | 'billings' | 'history';
  nonce: number;
}

interface ClientsTabProps {
  tenantSlug: string;
  clients: ClientItem[];
  contacts: WhatsAppContactItem[];
  documents?: BillingItem[];
  salesQuotes?: SalesQuoteItem[];
  salesConfig?: SalesQuoteConfig;
  services?: Array<{ id: string; name: string; price?: number; active?: boolean }>;
  professionals?: Array<{ id: string; name: string; role?: string; active?: boolean }>;
  equipment?: EquipmentItem[];
  externalOpenRequest?: ClientOpenRequest | null;
  onConsumeExternalOpen?: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const CLIENT_QUOTE_STATUS_META: Record<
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

function clampPopoverPos(x: number, y: number, w = 220, h = 250) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    left: Math.max(10, Math.min(x, vw - w - 10)),
    top: Math.max(10, Math.min(y, vh - h - 10))
  };
}

function formatMoneyStrict(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatCpfCnpj(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

function formatCep(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

function parseClientAddress(raw?: string | null) {
  let work = String(raw || '').trim();
  if (!work) {
    return { cep: '', street: '', number: '', neighborhood: '', city: '', state: '' };
  }

  let cep = '';
  const cepMatch = work.match(/(?:,|\s*[-–]\s*)?\s*CEP\s*:?\s*(\d{5}-?\d{3})\s*$/i);
  if (cepMatch) {
    cep = formatCep(cepMatch[1]);
    work = work.slice(0, cepMatch.index).trim().replace(/[,\s-]+$/, '');
  }

  let state = '';
  const ufMatch = work.match(/\s*[-/]\s*([A-Za-z]{2})\s*$/);
  if (ufMatch) {
    state = ufMatch[1].toUpperCase();
    work = work.slice(0, ufMatch.index).trim().replace(/[,\s-]+$/, '');
  }

  const parts = work
    .split(/\s*,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let street = '';
  let number = '';
  let neighborhood = '';
  let city = '';

  if (parts.length >= 4) {
    street = parts[0];
    number = parts[1];
    neighborhood = parts.slice(2, -1).join(', ');
    city = parts[parts.length - 1];
  } else if (parts.length === 3) {
    street = parts[0];
    if (/^\d|^s\/n$/i.test(parts[1])) {
      number = parts[1];
      if (!state && /^(?:centro|bairro|vila|loteamento|distrito)\b/i.test(parts[2])) {
        neighborhood = parts[2];
      } else {
        city = parts[2];
      }
    } else {
      neighborhood = parts[1];
      city = parts[2];
    }
  } else if (parts.length === 2) {
    street = parts[0];
    if (/^\d|^s\/n$/i.test(parts[1])) {
      number = parts[1];
    } else if (state) {
      city = parts[1];
    } else {
      neighborhood = parts[1];
    }
  } else if (parts.length === 1) {
    if (state) city = parts[0];
    else street = parts[0];
  }

  return { cep, street, number, neighborhood, city, state };
}

function composeClientAddress(fields: {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  cep: string;
}): string {
  const parts: string[] = [];
  if (fields.street.trim()) parts.push(fields.street.trim());
  if (fields.number.trim()) parts.push(fields.number.trim());
  if (fields.neighborhood.trim()) parts.push(fields.neighborhood.trim());

  const cleanCity = fields.city.trim();
  const cleanState = fields.state.trim().toUpperCase().slice(0, 2);
  if (cleanCity && cleanState) parts.push(`${cleanCity} - ${cleanState}`);
  else if (cleanCity) parts.push(cleanCity);
  else if (cleanState) parts.push(cleanState);

  const cleanCep = formatCep(fields.cep);
  if (cleanCep.length === 9) parts.push(`CEP ${cleanCep}`);

  return parts.join(', ');
}

function phoneKeys(raw?: string | null): string[] {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return [];
  const keys = new Set<string>([digits]);
  if (digits.startsWith('55') && digits.length >= 12) {
    const local = digits.slice(2);
    keys.add(local);
    if (local.length === 11 && local[2] === '9') {
      keys.add(`${local.slice(0, 2)}${local.slice(3)}`);
      keys.add(`55${local.slice(0, 2)}${local.slice(3)}`);
    } else if (local.length === 10) {
      keys.add(`${local.slice(0, 2)}9${local.slice(2)}`);
      keys.add(`55${local.slice(0, 2)}9${local.slice(2)}`);
    }
  } else if (digits.length === 10 || digits.length === 11) {
    keys.add(`55${digits}`);
    if (digits.length === 11 && digits[2] === '9') {
      keys.add(`${digits.slice(0, 2)}${digits.slice(3)}`);
      keys.add(`55${digits.slice(0, 2)}${digits.slice(3)}`);
    } else if (digits.length === 10) {
      keys.add(`${digits.slice(0, 2)}9${digits.slice(2)}`);
      keys.add(`55${digits.slice(0, 2)}9${digits.slice(2)}`);
    }
  }
  return Array.from(keys);
}

function findMatchedContact(
  phone: string | null | undefined,
  contacts: WhatsAppContactItem[]
): WhatsAppContactItem | null {
  const keys = phoneKeys(phone);
  if (keys.length === 0) return null;
  const keySet = new Set(keys);
  for (const c of contacts) {
    for (const ck of phoneKeys(c.phone)) {
      if (keySet.has(ck)) return c;
    }
  }
  return null;
}

function getInitials(name?: string | null): string {
  const clean = String(name || '').trim();
  if (!clean) return 'CL';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

const ClientAvatar: React.FC<{
  name?: string | null;
  avatarUrl?: string | null;
  linked?: boolean;
  size?: 'sm' | 'lg';
}> = ({ name, avatarUrl, linked = false, size = 'sm' }) => {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [avatarUrl]);

  const dim = size === 'lg' ? 'w-14 h-14 text-base' : 'w-10 h-10 text-xs';
  const badgeDim = size === 'lg' ? 'w-5 h-5' : 'w-4 h-4';
  const iconDim = size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5';

  return (
    <div className="relative inline-flex shrink-0">
      {avatarUrl && !imgErr ? (
        <img
          src={avatarUrl}
          alt={name || 'Cliente'}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className={`${dim} rounded-full object-cover border border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)]`}
        />
      ) : (
        <div
          className={`${dim} rounded-full bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] border border-[var(--nx-border)] flex items-center justify-center font-bold`}
        >
          {getInitials(name)}
        </div>
      )}
      {linked && (
        <span
          title="Cliente vinculado ao WhatsApp (foto sincronizada automaticamente)"
          className={`absolute -bottom-0.5 -right-0.5 ${badgeDim} rounded-full bg-[#25D366] text-white ring-2 ring-[var(--nx-surface)] flex items-center justify-center shadow-sm`}
        >
          <WhatsAppBrandIcon className={iconDim} />
        </span>
      )}
    </div>
  );
};

export const ClientsTab: React.FC<ClientsTabProps> = ({
  tenantSlug,
  clients,
  contacts,
  documents = [],
  salesQuotes = [],
  salesConfig = DEFAULT_SALES_QUOTE_CONFIG,
  services = [],
  professionals = [],
  equipment = [],
  externalOpenRequest = null,
  onConsumeExternalOpen,
  onRefresh,
  onNotify
}) => {
  const confirm = useConfirmDialog();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [modalSubTab, setModalSubTab] = useState<'data' | 'sales' | 'billings'>('data');
  // Filtros independentes para Cobranças
  const [billingSearch, setBillingSearch] = useState('');
  const [billingSort, setBillingSort] = useState<'recent' | 'oldest' | 'amount_desc' | 'amount_asc' | 'due_asc'>('recent');
  const [billingMonth, setBillingMonth] = useState<string>('all');
  const [billingStatusFilter, setBillingStatusFilter] = useState<'ALL' | BillingStatusKey>('ALL');
  // Filtros independentes para Vendas
  const [salesSearch, setSalesSearch] = useState('');
  const [salesSort, setSalesSort] = useState<'recent' | 'oldest' | 'amount_desc' | 'amount_asc'>('recent');
  const [salesMonth, setSalesMonth] = useState<string>('all');
  const [salesStatusFilter, setSalesStatusFilter] = useState<'ALL' | QuoteStatusKey>('ALL');
  // Ações & popovers dentro do modal do cliente
  const [editingQuoteModal, setEditingQuoteModal] = useState<SalesQuoteItem | null>(null);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [saleRowMenu, setSaleRowMenu] = useState<{
    quote: SalesQuoteItem;
    left: number;
    top: number;
    showStatusSub: boolean;
    showSendSub: boolean;
  } | null>(null);
  const [billingRowMenu, setBillingRowMenu] = useState<{
    doc: BillingItem;
    left: number;
    top: number;
    showStatusSub: boolean;
    showSendSub?: boolean;
  } | null>(null);
  const [billingDownloadPopover, setBillingDownloadPopover] = useState<{
    doc: BillingItem;
    left: number;
    top: number;
  } | null>(null);
  const [waPanelOpen, setWaPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isAvatarDragging, setIsAvatarDragging] = useState(false);
  const avatarDragDepthRef = useRef(0);
  const [cepLoading, setCepLoading] = useState(false);
  const [billingModalQuote, setBillingModalQuote] = useState<SalesQuoteItem | null>(null);
  const [cepStatus, setCepStatus] = useState<'' | 'ok' | 'not_found'>('');
  const [fieldErrors, setFieldErrors] = useState<{ tradeName?: string; email?: string }>({});
  const [shaking, setShaking] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function triggerShake() {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    setTimeout(() => setShaking(false), 380);
  }
  const lastFetchedCepRef = useRef('');
  const cepAbortRef = useRef<AbortController | null>(null);

  const [form, setForm] = useState({
    document: '',
    legalName: '',
    tradeName: '',
    representativeName: '',
    addressCep: '',
    addressStreet: '',
    addressNumber: '',
    addressNeighborhood: '',
    addressCity: '',
    addressState: '',
    phone: '',
    email: '',
    avatarUrl: '',
    whatsappLinked: false,
    linkedContactPhone: '',
    customAvatar: false,
    notes: ''
  });

  // Enriquece clientes em tempo real com a lista de contatos do WhatsApp carregada no painel
  const resolvedClients = useMemo(() => {
    return clients.map((c) => {
      const matched = findMatchedContact(c.linkedContactPhone || c.phone, contacts);
      const isLinked = Boolean(c.isWhatsAppLinked || c.whatsappLinked || matched);
      const effectiveAvatar =
        !c.customAvatar && matched?.avatarUrl
          ? matched.avatarUrl
          : c.avatarUrl || matched?.avatarUrl || null;
      return {
        ...c,
        avatarUrl: effectiveAvatar,
        isWhatsAppLinked: isLinked,
        whatsappAvatarUrl: matched?.avatarUrl || c.whatsappAvatarUrl || null,
        linkedContactName: matched?.name || matched?.pushName || c.linkedContactName || null
      };
    });
  }, [clients, contacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return resolvedClients;
    return resolvedClients.filter((c) => {
      return (
        String(c.tradeName || '').toLowerCase().includes(q) ||
        String(c.legalName || '').toLowerCase().includes(q) ||
        String(c.representativeName || '').toLowerCase().includes(q) ||
        String(c.document || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        String(c.address || '').toLowerCase().includes(q)
      );
    });
  }, [resolvedClients, search]);

  // Detecção automática CPF (<= 11 dígitos) vs CNPJ (> 11 dígitos)
  const docDigits = form.document.replace(/\D/g, '');
  const isCompanyMode =
    docDigits.length > 11 ||
    (docDigits.length === 0 && Boolean(editingClient?.legalName || editingClient?.representativeName));

  // Contato WhatsApp correspondente em tempo real dentro do modal
  const liveMatchedContact = useMemo(
    () => findMatchedContact(form.linkedContactPhone || form.phone, contacts),
    [form.linkedContactPhone, form.phone, contacts]
  );
  const modalIsLinked = Boolean(form.whatsappLinked || liveMatchedContact);
  const modalEffectiveAvatar =
    !form.customAvatar && liveMatchedContact?.avatarUrl
      ? liveMatchedContact.avatarUrl
      : form.avatarUrl || liveMatchedContact?.avatarUrl || '';

  useEffect(() => {
    const closeMenus = () => {
      setSaleRowMenu(null);
      setBillingRowMenu(null);
      setBillingDownloadPopover(null);
    };
    window.addEventListener('click', closeMenus);
    window.addEventListener('scroll', closeMenus, true);
    return () => {
      window.removeEventListener('click', closeMenus);
      window.removeEventListener('scroll', closeMenus, true);
    };
  }, []);

  function openCreate() {
    setEditingClient(null);
    setModalSubTab('data');
    setBillingSearch('');
    setBillingMonth('all');
    setBillingStatusFilter('ALL');
    setSalesSearch('');
    setSalesMonth('all');
    setSalesStatusFilter('ALL');
    setFieldErrors({});
    lastFetchedCepRef.current = '';
    setCepStatus('');
    setCepLoading(false);
    setForm({
      document: '',
      legalName: '',
      tradeName: '',
      representativeName: '',
      addressCep: '',
      addressStreet: '',
      addressNumber: '',
      addressNeighborhood: '',
      addressCity: '',
      addressState: '',
      phone: '',
      email: '',
      avatarUrl: '',
      whatsappLinked: false,
      linkedContactPhone: '',
      customAvatar: false,
      notes: ''
    });
    setWaPanelOpen(false);
    setModalOpen(true);
  }

  function openEdit(c: ClientItem, tab: 'data' | 'sales' | 'billings' | 'history' = 'data') {
    const resolvedTab: 'data' | 'sales' | 'billings' =
      tab === 'history' ? 'billings' : tab;
    setEditingClient(c);
    setModalSubTab(resolvedTab);
    setBillingSearch('');
    setBillingMonth('all');
    setBillingStatusFilter('ALL');
    setSalesSearch('');
    setSalesMonth('all');
    setSalesStatusFilter('ALL');
    setFieldErrors({});
    const parsedAddr = parseClientAddress(c.address);
    lastFetchedCepRef.current = parsedAddr.cep.replace(/\D/g, '');
    setCepStatus('');
    setCepLoading(false);
    setForm({
      document: c.document || '',
      legalName: c.legalName || '',
      tradeName: c.tradeName || '',
      representativeName: c.representativeName || '',
      addressCep: parsedAddr.cep,
      addressStreet: parsedAddr.street,
      addressNumber: parsedAddr.number,
      addressNeighborhood: parsedAddr.neighborhood,
      addressCity: parsedAddr.city,
      addressState: parsedAddr.state,
      phone: c.phone || '',
      email: c.email || '',
      avatarUrl: c.avatarUrl || '',
      whatsappLinked: Boolean(c.isWhatsAppLinked || c.whatsappLinked),
      linkedContactPhone: c.linkedContactPhone || '',
      customAvatar: Boolean(c.customAvatar),
      notes: c.notes || ''
    });
    setWaPanelOpen(false);
    setModalOpen(true);
  }

  // Responde a cliques no nome do cliente vindos da aba Cobranças
  useEffect(() => {
    if (!externalOpenRequest) return;
    const req = externalOpenRequest;
    const targetDoc = String(req.customerDocument || '').replace(/\D/g, '');
    const targetPhone = String(req.customerPhone || '').replace(/\D/g, '').slice(-8);
    const targetName = String(req.customerName || '').trim().toLowerCase();

    const matched =
      (req.clientId && resolvedClients.find((c) => c.id === req.clientId)) ||
      (targetDoc.length >= 11 &&
        resolvedClients.find((c) => String(c.document || '').replace(/\D/g, '') === targetDoc)) ||
      (targetName &&
        resolvedClients.find((c) => String(c.tradeName || '').trim().toLowerCase() === targetName)) ||
      (targetPhone.length >= 8 &&
        resolvedClients.find((c) =>
          String(c.linkedContactPhone || c.phone || '').replace(/\D/g, '').endsWith(targetPhone)
        )) ||
      null;

    if (matched) {
      openEdit(matched, req.initialTab || 'data');
    } else {
      openCreate();
      setForm((prev) => ({
        ...prev,
        tradeName: req.customerName || '',
        document: req.customerDocument || '',
        phone: req.customerPhone || ''
      }));
    }
    onConsumeExternalOpen?.();
  }, [externalOpenRequest?.nonce]);

  // Cobranças pertencentes ao cliente aberto no modal
  const clientBillingsAll = useMemo(() => {
    if (!editingClient) return [];
    const cId = editingClient.id;
    const cDoc = String(editingClient.document || '').replace(/\D/g, '');
    const cPhone = String(editingClient.linkedContactPhone || editingClient.phone || '')
      .replace(/\D/g, '')
      .slice(-8);
    const cName = String(editingClient.tradeName || '').trim().toLowerCase();

    return documents.filter((d) => {
      if (d.clientId && d.clientId === cId) return true;
      const dDoc = String(d.customerDocument || '').replace(/\D/g, '');
      if (cDoc.length >= 11 && dDoc === cDoc) return true;
      const dPhone = String(d.customerPhone || '').replace(/\D/g, '').slice(-8);
      if (cPhone.length >= 8 && dPhone === cPhone) return true;
      if (cName && String(d.customerName || '').trim().toLowerCase() === cName) return true;
      return false;
    });
  }, [editingClient, documents]);

  // Vendas / Orçamentos pertencentes ao cliente aberto no modal
  const clientSalesAll = useMemo(() => {
    if (!editingClient) return [];
    const cId = editingClient.id;
    const cDoc = String(editingClient.document || '').replace(/\D/g, '');
    const cPhone = String(editingClient.linkedContactPhone || editingClient.phone || '')
      .replace(/\D/g, '')
      .slice(-8);
    const cName = String(editingClient.tradeName || '').trim().toLowerCase();

    return salesQuotes.filter((q) => {
      if (q.clientId && q.clientId === cId) return true;
      const qDoc = String(q.customerDocument || '').replace(/\D/g, '');
      if (cDoc.length >= 11 && qDoc === cDoc) return true;
      const qPhone = String(q.customerPhone || '').replace(/\D/g, '').slice(-8);
      if (cPhone.length >= 8 && qPhone === cPhone) return true;
      if (cName && String(q.customerName || '').trim().toLowerCase() === cName) return true;
      return false;
    });
  }, [editingClient, salesQuotes]);

  const billingMonthAndSearch = useMemo(() => {
    const q = billingSearch.trim().toLowerCase();
    return clientBillingsAll.filter((b) => {
      if (billingMonth !== 'all') {
        const m = extractYearMonthKey(b.dueDate) || extractYearMonthKey(b.createdAt);
        if (m !== billingMonth) return false;
      }
      if (!q) return true;
      return (
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.dueDate || '').toLowerCase().includes(q) ||
        formatDateBr(b.dueDate).toLowerCase().includes(q) ||
        String(b.amount ?? '').replace('.', ',').includes(q) ||
        String(b.amount ?? '').includes(q)
      );
    });
  }, [clientBillingsAll, billingSearch, billingMonth]);

  const filteredClientBillings = useMemo(() => {
    const list =
      billingStatusFilter === 'ALL'
        ? billingMonthAndSearch
        : billingMonthAndSearch.filter((b) => resolveBillingEffectiveStatus(b) === billingStatusFilter);

    const sorted = [...list];
    if (billingSort === 'oldest') {
      sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (billingSort === 'amount_desc') {
      sorted.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
    } else if (billingSort === 'amount_asc') {
      sorted.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
    } else if (billingSort === 'due_asc') {
      sorted.sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
    } else {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return sorted;
  }, [billingMonthAndSearch, billingStatusFilter, billingSort]);

  const clientBillingTotals = useMemo(() => {
    let inProgress = 0;
    let finalized = 0;
    for (const b of billingMonthAndSearch) {
      const v = Number(b.amount) || 0;
      const st = resolveBillingEffectiveStatus(b);
      if (st === 'PAID') finalized += v;
      else if (st !== 'DRAFT') inProgress += v;
    }
    return { inProgress, finalized, total: inProgress + finalized };
  }, [billingMonthAndSearch]);

  const salesMonthAndSearch = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return clientSalesAll.filter((item) => {
      if (salesMonth !== 'all') {
        const m = extractYearMonthKey(item.quoteDate) || extractYearMonthKey(item.createdAt);
        if (m !== salesMonth) return false;
      }
      if (!q) return true;
      const svcText = (item.selectedServices || []).map((s) => s.name).join(' ').toLowerCase();
      return (
        String(item.code || '').toLowerCase().includes(q) ||
        svcText.includes(q) ||
        String(item.quoteDate || '').toLowerCase().includes(q) ||
        formatDateBr(item.quoteDate).toLowerCase().includes(q) ||
        String(item.totalAmount ?? '').replace('.', ',').includes(q) ||
        String(item.totalAmount ?? '').includes(q)
      );
    });
  }, [clientSalesAll, salesSearch, salesMonth]);

  const filteredClientSales = useMemo(() => {
    const list =
      salesStatusFilter === 'ALL'
        ? salesMonthAndSearch
        : salesMonthAndSearch.filter((item) => item.status === salesStatusFilter);

    const sorted = [...list];
    if (salesSort === 'oldest') {
      sorted.sort((a, b) => (a.codeNumber || 0) - (b.codeNumber || 0));
    } else if (salesSort === 'amount_desc') {
      sorted.sort((a, b) => (Number(b.totalAmount) || 0) - (Number(a.totalAmount) || 0));
    } else if (salesSort === 'amount_asc') {
      sorted.sort((a, b) => (Number(a.totalAmount) || 0) - (Number(b.totalAmount) || 0));
    } else {
      sorted.sort((a, b) => (b.codeNumber || 0) - (a.codeNumber || 0));
    }
    return sorted;
  }, [salesMonthAndSearch, salesStatusFilter, salesSort]);

  const clientSalesTotals = useMemo(() => {
    let inProgress = 0;
    let finalized = 0;
    for (const item of salesMonthAndSearch) {
      const v = Number(item.totalAmount) || 0;
      if (item.status === 'FINALIZED') finalized += v;
      else if (item.status !== 'DRAFT') inProgress += v;
    }
    return { inProgress, finalized, total: inProgress + finalized };
  }, [salesMonthAndSearch]);

  // Ações de Vendas dentro do modal do cliente
  async function handleDownloadQuotePdf(quote: SalesQuoteItem) {
    setBusyActionId(quote.id);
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
      setBusyActionId(null);
    }
  }

  async function handleUpdateQuoteStatus(quoteId: string, nextStatus: QuoteStatusKey) {
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quoteId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      await onRefresh();
      onNotify(`Status alterado para "${CLIENT_QUOTE_STATUS_META[nextStatus].label}".`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao alterar status da venda.');
    }
  }

  async function handleDuplicateQuote(quote: SalesQuoteItem) {
    setBusyActionId(quote.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/duplicate`, {
        method: 'POST'
      });
      await onRefresh();
      onNotify(`Orçamento duplicado como ${res?.quote?.code || 'novo registro'}.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao duplicar orçamento.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleSendQuoteWhatsApp(quote: SalesQuoteItem) {
    if (!quote.customerPhone) return;
    setBusyActionId(quote.id);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/send-whatsapp`, {
        method: 'POST',
        timeoutMs: 30000
      });
      await onRefresh();
      onNotify(`Orçamento ${quote.code} enviado no WhatsApp!`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar orçamento no WhatsApp.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleSendQuoteEmail(quote: SalesQuoteItem) {
    if (!quote.customerEmail) return;
    setBusyActionId(quote.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}/send-email`, {
        method: 'POST',
        timeoutMs: 25000
      });
      if (res?.fallbackMailto) {
        await handleDownloadQuotePdf(quote);
        const mailto = `mailto:${encodeURIComponent(res.email)}?subject=${encodeURIComponent(res.subject || '')}&body=${encodeURIComponent(res.body || '')}`;
        window.open(mailto, '_blank', 'noopener,noreferrer');
        onNotify('PDF baixado e rascunho de e-mail aberto.');
      } else {
        await onRefresh();
        onNotify(`Orçamento ${quote.code} enviado para ${quote.customerEmail}!`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar orçamento por e-mail.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleGenerateBillingFromQuote(quote: SalesQuoteItem) {
    setBillingModalQuote(quote);
  }

  async function handleDeleteQuote(quote: SalesQuoteItem) {
    const ok = await confirm({
      title: `Excluir venda ${quote.code}`,
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: `Deseja excluir o orçamento ${quote.code} de "${quote.customerName}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/sales/${quote.id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify(`Orçamento ${quote.code} excluído.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao excluir orçamento.');
    }
  }

  // Ações de Cobranças dentro do modal do cliente
  async function handleUpdateBillingStatus(docId: string, nextStatus: BillingStatusKey) {
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/documents/${docId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      await onRefresh();
      onNotify(`Status atualizado para "${getBillingStatusMeta(nextStatus).label}".`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao atualizar status.');
    }
  }

  async function handleRemindBilling(doc: BillingItem) {
    setBusyActionId(doc.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/${doc.id}/remind`, {
        method: 'POST',
        timeoutMs: 25000
      });
      onNotify(res?.emailNote || `Cobrança enviada no WhatsApp (+${res.phone}).`);
      await onRefresh();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar cobrança no WhatsApp.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleSendBillingEmail(doc: BillingItem) {
    setBusyActionId(doc.id);
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/documents/${doc.id}/send-email`, {
        method: 'POST',
        timeoutMs: 25000
      });
      onNotify(`Cobrança enviada por e-mail para ${res.email}.`);
      await onRefresh();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar cobrança por e-mail.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleToggleBillingPause(doc: BillingItem) {
    const nextPaused = !doc.paused;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/documents/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ paused: nextPaused })
      });
      await onRefresh();
      onNotify(nextPaused ? 'Cobrança automática pausada.' : 'Cobrança automática retomada.');
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao atualizar pausa.');
    }
  }

  async function handleDeleteBilling(doc: BillingItem) {
    const ok = await confirm({
      title: 'Excluir cobrança',
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: `Tem certeza que deseja excluir "${doc.title}"?`,
      confirmLabel: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/documents/${doc.id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify('Cobrança excluída.');
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao excluir cobrança.');
    }
  }

  async function handleDownloadBillingZip(docId: string) {
    try {
      const savedName = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/download-zip`,
        { method: 'POST', body: JSON.stringify({ ids: [docId], kind: 'both' }) },
        'Cobranca.zip'
      );
      onNotify(`ZIP baixado: ${savedName}`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao baixar arquivos.');
    }
  }

  function handleCopyField(val: string, label: string) {
    const txt = String(val || '').trim();
    if (!txt) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(txt).catch(() => {});
    } else {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* ignore */
      }
      document.body.removeChild(ta);
    }
    onNotify(`${label} copiado: ${txt}`);
  }

  async function handleDownloadHistoryFile(docId: string, kind: 'nf' | 'boleto', fallback: string) {
    try {
      const name = await apiDownloadBlob(
        `/api/tenants/${tenantSlug}/documents/${docId}/download/${kind}`,
        { method: 'GET' },
        fallback
      );
      onNotify(`Download concluído: ${name}`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao baixar arquivo.');
    }
  }

  async function lookupCep(digits: string) {
    if (digits.length !== 8 || lastFetchedCepRef.current === digits) return;
    lastFetchedCepRef.current = digits;
    if (cepAbortRef.current) cepAbortRef.current.abort();
    const controller = new AbortController();
    cepAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    setCepLoading(true);
    setCepStatus('');
    try {
      let resolved: { street?: string; neighborhood?: string; city?: string; state?: string } | null = null;
      let notFound = false;

      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`, {
          signal: controller.signal
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.erro) {
            notFound = true;
          } else if (data?.localidade || data?.uf) {
            resolved = {
              street: data.logradouro || '',
              neighborhood: data.bairro || '',
              city: data.localidade || '',
              state: data.uf || ''
            };
          }
        }
      } catch {
        // fallback abaixo
      }

      if (!resolved && !notFound) {
        try {
          const res2 = await fetch(`https://brasilapi.com.br/api/cep/v1/${digits}`, {
            signal: controller.signal
          });
          if (res2.ok) {
            const data2 = await res2.json();
            if (data2?.city || data2?.state) {
              resolved = {
                street: data2.street || '',
                neighborhood: data2.neighborhood || '',
                city: data2.city || '',
                state: data2.state || ''
              };
            }
          } else if (res2.status === 404) {
            notFound = true;
          }
        } catch {
          // ignore
        }
      }

      if (resolved) {
        setForm((prev) => ({
          ...prev,
          addressCity: resolved?.city || prev.addressCity,
          addressState: (resolved?.state || prev.addressState).toUpperCase().slice(0, 2),
          addressStreet: resolved?.street ? resolved.street : prev.addressStreet,
          addressNeighborhood: resolved?.neighborhood ? resolved.neighborhood : prev.addressNeighborhood
        }));
        setCepStatus('ok');
      } else {
        setCepStatus('not_found');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setCepLoading(false);
    }
  }

  async function uploadAvatarFile(file: File) {
    if (!file.type.startsWith('image/')) {
      onNotify('Selecione uma imagem válida (PNG, JPG ou WebP).');
      return;
    }
    setUploadingPhoto(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch(`/api/tenants/${tenantSlug}/media/upload`, {
        method: 'POST',
        body: JSON.stringify({
          mimeType: file.type,
          fileBase64: base64
        })
      });
      if (res.url) {
        setForm((prev) => ({ ...prev, avatarUrl: res.url, customAvatar: true }));
        onNotify('Foto manual atualizada.');
      }
    } catch (err: any) {
      onNotify(err.message || 'Erro ao enviar foto.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handlePhotoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadAvatarFile(file);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const resolvedTradeName = isCompanyMode
      ? form.tradeName.trim() || form.legalName.trim() || form.representativeName.trim()
      : form.tradeName.trim();

    const errs: { tradeName?: string; email?: string } = {};
    if (!resolvedTradeName) {
      errs.tradeName = isCompanyMode
        ? 'Informe o Nome Fantasia, Razão Social ou Representante.'
        : 'Informe o nome completo do cliente.';
    }
    const cleanEmail = form.email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errs.email = 'Informe um e-mail válido.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      triggerShake();
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const linkedPhone =
        form.linkedContactPhone.trim() ||
        (liveMatchedContact?.phone ? liveMatchedContact.phone : '');
      const isLinked = Boolean(form.whatsappLinked || liveMatchedContact);

      await apiFetch(`/api/tenants/${tenantSlug}/clients`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingClient?.id,
          document: form.document.trim() || null,
          legalName: isCompanyMode ? form.legalName.trim() || null : null,
          tradeName: resolvedTradeName,
          representativeName: isCompanyMode ? form.representativeName.trim() || null : null,
          address:
            composeClientAddress({
              street: form.addressStreet,
              number: form.addressNumber,
              neighborhood: form.addressNeighborhood,
              city: form.addressCity,
              state: form.addressState,
              cep: form.addressCep
            }) || null,
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          avatarUrl: modalEffectiveAvatar.trim() || null,
          whatsappLinked: isLinked,
          linkedContactPhone: linkedPhone || null,
          customAvatar: form.customAvatar,
          notes: form.notes.trim() || null
        })
      });
      setModalOpen(false);
      await onRefresh();
      onNotify(editingClient ? 'Cliente atualizado com sucesso.' : 'Cliente cadastrado com sucesso.');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao salvar cliente.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(client: ClientItem) {
    const confirmed = await confirm({
      title: 'Remover cliente',
      subtitle: 'Esta remoção é permanente e não pode ser desfeita.',
      message: 'Tem certeza que deseja remover este cliente do cadastro?',
      highlight: client.tradeName,
      confirmLabel: 'Remover cliente',
      variant: 'danger'
    });
    if (!confirmed) return;
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/clients/${client.id}`, { method: 'DELETE' });
      await onRefresh();
      onNotify('Cliente removido.');
    } catch (err: any) {
      onNotify(err.message || 'Erro ao remover cliente.');
    }
  }

  return (
    <div className="space-y-5 animate-fade-up" data-testid="clients-tab">
      {/* Cabeçalho + Busca ao lado de "+ Novo Cliente" (Desktop) e empilhado (Mobile) */}
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
        <div className="min-w-0 flex items-center gap-2.5">
          <User className="w-5 h-5 text-[var(--nx-text)] shrink-0" />
          <h2 className="text-lg font-bold text-[var(--nx-text)]">Clientes</h2>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
          <div className="relative w-full sm:w-72 lg:w-80">
            <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, CPF/CNPJ, telefone..."
              className="nx-search-input w-full"
            />
          </div>
          <button
            type="button"
            onClick={openCreate}
            data-testid="clients-new-btn"
            className="nx-btn-primary h-11 sm:h-10 pl-3.5 pr-[18px] text-xs leading-none w-full sm:w-auto justify-center shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="leading-none">Novo Cliente</span>
          </button>
        </div>
      </div>

      {/* Cards Mobile (< md) */}
      <div className="md:hidden space-y-3">
        {filtered.length === 0 ? (
          <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-subtle)]">
            Nenhum cliente cadastrado neste filtro.
          </div>
        ) : (
          filtered.map((client) => (
            <div key={`mob-cli-${client.id}`} className="nx-card-interactive !rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-3">
                <ClientAvatar
                  name={client.tradeName}
                  avatarUrl={client.avatarUrl}
                  linked={Boolean(client.isWhatsAppLinked)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-[var(--nx-text)] truncate">
                      {client.tradeName}
                    </span>
                  </div>
                  {client.legalName && client.legalName !== client.tradeName && (
                    <div className="text-[11px] text-[var(--nx-muted)] truncate">
                      {client.legalName}
                    </div>
                  )}
                  {client.document && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopyField(client.document || '', 'CPF / CNPJ');
                      }}
                      title="Toque para copiar CPF / CNPJ"
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--nx-subtle)] hover:text-[var(--nx-primary)] tabular-data"
                    >
                      <span>{client.document}</span>
                      <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(client)}
                    aria-label="Editar cliente"
                    className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center active:scale-95 transition-colors"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(client)}
                    aria-label="Remover cliente"
                    className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-error)] hover:bg-rose-500/10 flex items-center justify-center active:scale-95 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-[var(--nx-muted)] pt-2 border-t border-[var(--nx-border)]">
                {client.representativeName && (
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 text-[var(--nx-subtle)] shrink-0" />
                    <span className="truncate">{client.representativeName}</span>
                  </div>
                )}
                {client.phone && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyField(client.phone || '', 'Celular');
                    }}
                    title="Toque para copiar celular"
                    className="flex items-center gap-2 tabular-data hover:text-[var(--nx-primary)] text-left"
                  >
                    <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{client.phone}</span>
                    <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </button>
                )}
                {client.email && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCopyField(client.email || '', 'E-mail');
                    }}
                    title="Toque para copiar e-mail"
                    className="flex items-center gap-2 hover:text-[var(--nx-text)] text-left max-w-full"
                  >
                    <Mail className="w-3.5 h-3.5 text-[var(--nx-subtle)] shrink-0" />
                    <span className="truncate">{client.email}</span>
                    <Copy className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </button>
                )}
                {client.address && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[var(--nx-subtle)] shrink-0 mt-0.5" />
                    <span className="leading-snug">{client.address}</span>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Tabela Desktop (md+) */}
      <div className="hidden md:block nx-spotlight-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--nx-border)] bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] text-[11px] uppercase tracking-wider">
                <th className="py-3 px-3.5 font-semibold">Cliente / Empresa</th>
                <th className="py-3 px-3 font-semibold">CPF / CNPJ</th>
                <th className="py-3 px-3 font-semibold">Representante</th>
                <th className="py-3 px-3 font-semibold">Contato</th>
                <th className="py-3 px-3 font-semibold">Endereço</th>
                <th className="py-3 px-3.5 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--nx-border)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[var(--nx-subtle)]">
                    Nenhum cliente encontrado. Clique em "+ Novo Cliente" para cadastrar.
                  </td>
                </tr>
              ) : (
                filtered.map((client) => (
                  <tr key={client.id} className="hover:bg-[var(--nx-surface-alt)]/50 transition-colors">
                    <td className="py-3.5 px-3.5">
                      <div className="flex items-center gap-2.5">
                        <ClientAvatar
                          name={client.tradeName}
                          avatarUrl={client.avatarUrl}
                          linked={Boolean(client.isWhatsAppLinked)}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(client, 'data')}
                              className="font-bold text-[var(--nx-text)] hover:underline truncate max-w-[175px] text-left"
                            >
                              {client.tradeName}
                            </button>
                          </div>
                          {client.legalName && client.legalName !== client.tradeName && (
                            <div className="text-[11px] text-[var(--nx-muted)] truncate max-w-[180px]">
                              {client.legalName}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap tabular-data text-[var(--nx-muted)]">
                      {client.document ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyField(client.document || '', 'CPF / CNPJ');
                          }}
                          title="Clique para copiar o CPF / CNPJ"
                          data-testid={`client-copy-doc-${client.id}`}
                          className="inline-flex items-center gap-1.5 text-[var(--nx-muted)] hover:text-[var(--nx-text)] tabular-data group"
                        >
                          <span>{client.document}</span>
                          <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                        </button>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-[var(--nx-text)] max-w-[130px]">
                      <div className="truncate">{client.representativeName || '-'}</div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="space-y-0.5">
                        {client.phone ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyField(client.phone || '', 'Celular');
                            }}
                            title="Clique para copiar o celular"
                            data-testid={`client-copy-phone-${client.id}`}
                            className="inline-flex items-center gap-1.5 font-medium text-[var(--nx-text)] hover:text-[var(--nx-primary)] tabular-data group"
                          >
                            <Phone className="w-3 h-3 text-[var(--nx-subtle)] group-hover:text-[var(--nx-primary)] shrink-0" />
                            <span>{client.phone}</span>
                            <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                          </button>
                        ) : (
                          <span className="text-[var(--nx-subtle)]">-</span>
                        )}
                        {client.email && (
                          <div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyField(client.email || '', 'E-mail');
                              }}
                              title="Clique para copiar o e-mail"
                              data-testid={`client-copy-email-${client.id}`}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-muted)] hover:text-[var(--nx-text)] max-w-[175px] group"
                            >
                              <Mail className="w-3 h-3 text-[var(--nx-subtle)] shrink-0" />
                              <span className="truncate">{client.email}</span>
                              <Copy className="w-2.5 h-2.5 opacity-0 group-hover:opacity-70 transition-opacity shrink-0" />
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 max-w-[155px]">
                      <div className="text-[var(--nx-muted)] truncate">
                        {client.address || '-'}
                      </div>
                    </td>
                    <td className="py-3.5 px-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => openEdit(client)}
                          className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors"
                          title="Editar cliente"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(client)}
                          className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-error)] hover:bg-rose-500/10 inline-flex items-center justify-center transition-colors"
                          title="Remover cliente"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Criar / Editar Cliente + Gaveta Lateral Acoplada de Contatos WhatsApp */}
      {modalOpen &&
        createPortal(
          <div
            className="nx-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) setModalOpen(false);
            }}
          >
            <div className="nx-modal-box" role="dialog" aria-modal="true" aria-label="Cadastro de cliente">
              <div className="nx-modal-main nx-modal-main--wide p-5 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight flex items-center gap-2">
                      {isCompanyMode ? (
                        <Building2 className="w-4 h-4 text-[var(--nx-primary)]" />
                      ) : (
                        <User className="w-4 h-4 text-[var(--nx-primary)]" />
                      )}
                      {editingClient ? editingClient.tradeName : 'Novo Cliente'}
                    </h2>
                    {modalIsLinked && (
                      <span
                        data-testid="client-wa-linked-badge"
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 text-[11px] font-semibold"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Vinculado ao WhatsApp
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    aria-label="Fechar modal"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Chips no topo: Dados | Vendas | Cobranças */}
                {editingClient && (
                  <div className="flex items-center gap-2 mb-5 pb-3 border-b border-[var(--nx-border)] flex-wrap">
                    <button
                      type="button"
                      data-testid="client-chip-data"
                      onClick={() => setModalSubTab('data')}
                      className={`inline-flex items-center gap-2 h-9 pl-[10px] pr-4 rounded-full text-xs font-semibold leading-none border transition-all ${
                        modalSubTab === 'data'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <User className="w-4 h-4 shrink-0" />
                      <span className="leading-none">Dados</span>
                    </button>

                    <button
                      type="button"
                      data-testid="client-chip-sales"
                      onClick={() => setModalSubTab('sales')}
                      className={`inline-flex items-center gap-2 h-9 pl-[10px] pr-[6px] rounded-full text-xs font-semibold leading-none border transition-all ${
                        modalSubTab === 'sales'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <Store className="w-4 h-4 shrink-0" />
                      <span className="leading-none">Vendas</span>
                      <span
                        className={`inline-flex items-center justify-center h-[22px] min-w-[22px] px-1.5 rounded-full text-[10px] leading-none tabular-data ${
                          modalSubTab === 'sales'
                            ? 'bg-white/15 text-current dark:bg-black/15'
                            : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                        }`}
                      >
                        {clientSalesAll.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="client-chip-billings"
                      onClick={() => setModalSubTab('billings')}
                      className={`inline-flex items-center gap-2 h-9 pl-[10px] pr-[6px] rounded-full text-xs font-semibold leading-none border transition-all ${
                        modalSubTab === 'billings'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <CircleDollarSign className="w-4 h-4 shrink-0" />
                      <span className="leading-none">Cobranças</span>
                      <span
                        className={`inline-flex items-center justify-center h-[22px] min-w-[22px] px-1.5 rounded-full text-[10px] leading-none tabular-data ${
                          modalSubTab === 'billings'
                            ? 'bg-white/15 text-current dark:bg-black/15'
                            : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                        }`}
                      >
                        {clientBillingsAll.length}
                      </span>
                    </button>
                  </div>
                )}

                {modalSubTab === 'sales' && editingClient ? (
                  <div className="space-y-4" data-testid="client-sales-panel">
                    {/* Barra de Pesquisa, Ordenação e Mês de Vendas */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={salesSearch}
                          onChange={(e) => setSalesSearch(e.target.value)}
                          data-testid="client-sales-search-input"
                          placeholder="Buscar orçamento, código, serviço, valor ou data..."
                          className="nx-search-input w-full !h-10 !text-xs !bg-[var(--nx-surface)]"
                        />
                      </div>

                      <NeoSortButton
                        value={salesSort}
                        options={CLIENT_SALES_SORT_OPTIONS}
                        onChange={(k) => setSalesSort(k as any)}
                        defaultLabel="Filtrar"
                        testId="client-sales-sort-btn"
                      />

                      <NeoMonthPickerButton
                        value={salesMonth}
                        onChange={setSalesMonth}
                        allLabel="Todos os meses"
                        testId="client-sales-month-btn"
                      />
                    </div>

                    {/* Chips de status rápidos para Vendas */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      {(
                        [
                          { key: 'ALL', label: 'Todos', dot: 'bg-zinc-400' },
                          { key: 'IN_PROGRESS', label: 'Em andamento', dot: 'bg-sky-500' },
                          { key: 'FINALIZED', label: 'Finalizados', dot: 'bg-emerald-500' },
                          { key: 'DRAFT', label: 'Rascunho', dot: 'bg-zinc-400' }
                        ] as const
                      ).map((opt) => {
                        const active = salesStatusFilter === opt.key;
                        return (
                          <button
                            key={`cli-sale-st-${opt.key}`}
                            type="button"
                            onClick={() => setSalesStatusFilter(opt.key)}
                            className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${opt.dot}`} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Resumo Financeiro de Vendas do Cliente (Fundo Branco) */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Em andamento</div>
                        <div className="text-sm font-bold text-sky-600 dark:text-sky-400 tabular-data mt-0.5">
                          {formatMoneyStrict(clientSalesTotals.inProgress)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Finalizados</div>
                        <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-data mt-0.5">
                          {formatMoneyStrict(clientSalesTotals.finalized)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Total</div>
                        <div className="text-sm font-bold text-[var(--nx-text)] tabular-data mt-0.5">
                          {formatMoneyStrict(clientSalesTotals.total)}
                        </div>
                      </div>
                    </div>

                    {/* Lista de Vendas / Orçamentos do Cliente (Fundo Branco + Ações Ghost) */}
                    {filteredClientSales.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-center text-xs text-[var(--nx-subtle)]">
                        Nenhum orçamento encontrado para este cliente no filtro atual.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                        {filteredClientSales.map((q) => {
                          const stMeta = CLIENT_QUOTE_STATUS_META[q.status] || CLIENT_QUOTE_STATUS_META.IN_PROGRESS;
                          const servicesLabel =
                            Array.isArray(q.selectedServices) && q.selectedServices.length > 0
                              ? q.selectedServices.map((s) => s.name).join(', ')
                              : 'Orçamento sem itens';
                          return (
                            <div
                              key={`cli-sale-${q.id}`}
                              className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-[11px] font-bold text-[var(--nx-muted)] tabular-data">
                                    #{String(q.code || '').replace(/^#/, '')}
                                  </span>
                                  <span className="text-sm font-bold text-[var(--nx-text)] tabular-data">
                                    {formatMoneyBrl(q.totalAmount)}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1.5 h-6 pl-[7px] pr-2.5 rounded-full border text-[10.5px] font-semibold leading-none ${stMeta.pillClass}`}
                                  >
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${stMeta.dotClass}`} />
                                    <span className="leading-none">{stMeta.label}</span>
                                  </span>
                                </div>
                                <div className="text-xs text-[var(--nx-muted)] mt-1 flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-[var(--nx-text)] truncate max-w-[260px]" title={servicesLabel}>
                                    {servicesLabel}
                                  </span>
                                  <span>·</span>
                                  <span className="tabular-data">{formatDateBr(q.quoteDate)}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  title="Abrir / editar documento"
                                  aria-label="Abrir documento"
                                  onClick={() => {
                                    setEditingQuoteModal(q);
                                    setQuoteModalOpen(true);
                                  }}
                                  className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors"
                                >
                                  <FilePen className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyActionId === q.id}
                                  title="Baixar PDF"
                                  aria-label="Baixar PDF"
                                  onClick={() => handleDownloadQuotePdf(q)}
                                  className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors disabled:opacity-40"
                                >
                                  <Download className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyActionId === q.id}
                                  title="Mais ações"
                                  aria-label="Mais ações"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const pos = clampPopoverPos(rect.right - 220, rect.bottom + 6, 220, 260);
                                    setBillingRowMenu(null);
                                    setBillingDownloadPopover(null);
                                    setSaleRowMenu({
                                      quote: q,
                                      left: pos.left,
                                      top: pos.top,
                                      showStatusSub: false,
                                      showSendSub: false
                                    });
                                  }}
                                  className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors disabled:opacity-40"
                                >
                                  {busyActionId === q.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <MoreVertical className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : modalSubTab === 'billings' && editingClient ? (
                  <div className="space-y-4" data-testid="client-billings-panel">
                    {/* Barra de Pesquisa, Filtro e Mês de Cobranças */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={billingSearch}
                          onChange={(e) => setBillingSearch(e.target.value)}
                          data-testid="client-billings-search-input"
                          placeholder="Buscar cobrança, título, valor ou vencimento..."
                          className="nx-search-input w-full !h-10 !text-xs !bg-[var(--nx-surface)]"
                        />
                      </div>

                      <NeoSortButton
                        value={billingSort}
                        options={CLIENT_HISTORY_SORT_OPTIONS}
                        onChange={(k) => setBillingSort(k as any)}
                        defaultLabel="Filtrar"
                        testId="client-history-sort-btn"
                      />

                      <NeoMonthPickerButton
                        value={billingMonth}
                        onChange={setBillingMonth}
                        allLabel="Todos os meses"
                        testId="client-history-month-btn"
                      />
                    </div>

                    {/* Chips de status rápidos para Cobranças */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setBillingStatusFilter('ALL')}
                        className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                          billingStatusFilter === 'ALL'
                            ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                            : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                        <span>Todos</span>
                      </button>
                      {BILLING_STATUS_OPTIONS.filter((o) => o.key !== 'DRAFT').map((opt) => {
                        const active = billingStatusFilter === opt.key;
                        return (
                          <button
                            key={`cli-bill-st-${opt.key}`}
                            type="button"
                            onClick={() => setBillingStatusFilter(opt.key)}
                            className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-full text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Resumo Financeiro de Cobranças do Cliente (Fundo Branco) */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Em andamento</div>
                        <div className="text-sm font-bold text-sky-600 dark:text-sky-400 tabular-data mt-0.5">
                          {formatMoneyStrict(clientBillingTotals.inProgress)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Finalizados</div>
                        <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-data mt-0.5">
                          {formatMoneyStrict(clientBillingTotals.finalized)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Total</div>
                        <div className="text-sm font-bold text-[var(--nx-text)] tabular-data mt-0.5">
                          {formatMoneyStrict(clientBillingTotals.total)}
                        </div>
                      </div>
                    </div>

                    {/* Lista de Cobranças do Cliente (Fundo Branco + Ações Ghost) */}
                    {filteredClientBillings.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-center text-xs text-[var(--nx-subtle)]">
                        Nenhuma cobrança registrada para este cliente no filtro atual.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                        {filteredClientBillings.map((b) => {
                          const st = resolveBillingEffectiveStatus(b);
                          const stMeta = getBillingStatusMeta(st);
                          const hasFiles = Boolean(b.nfFileUrl || b.boletoFileUrl);
                          return (
                            <div
                              key={`cli-hist-${b.id}`}
                              className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-bold text-[var(--nx-text)] tabular-data">
                                    {formatMoneyBrl(b.amount)}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1.5 h-6 pl-[7px] pr-2.5 rounded-full border text-[10.5px] font-semibold leading-none ${stMeta.pillClass}`}
                                  >
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${stMeta.dotClass}`} />
                                    <span className="leading-none">{stMeta.label}</span>
                                  </span>
                                  {b.paused && (
                                    <span
                                      title="Cobrança automática pausada"
                                      className="inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-semibold"
                                    >
                                      <BellOff className="w-3 h-3" />
                                      Pausada
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-[var(--nx-muted)] mt-1 flex items-center gap-2 flex-wrap">
                                  <span className="font-medium text-[var(--nx-text)]">{b.title}</span>
                                  <span>·</span>
                                  <span className="tabular-data">Venc.: {formatDateBr(b.dueDate)}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                {hasFiles && (
                                  <button
                                    type="button"
                                    title="Baixar arquivo"
                                    aria-label="Baixar arquivo"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (b.nfFileUrl && !b.boletoFileUrl) {
                                        handleDownloadHistoryFile(b.id, 'nf', b.nfFileName || 'Nota Fiscal.pdf');
                                        return;
                                      }
                                      if (!b.nfFileUrl && b.boletoFileUrl) {
                                        handleDownloadHistoryFile(b.id, 'boleto', b.boletoFileName || 'Boleto.pdf');
                                        return;
                                      }
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const pos = clampPopoverPos(rect.right - 210, rect.bottom + 6, 210, 150);
                                      setSaleRowMenu(null);
                                      setBillingRowMenu(null);
                                      setBillingDownloadPopover({ doc: b, left: pos.left, top: pos.top });
                                    }}
                                    className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busyActionId === b.id}
                                  title="Mais ações"
                                  aria-label="Mais ações"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const pos = clampPopoverPos(rect.right - 220, rect.bottom + 6, 220, 260);
                                    setSaleRowMenu(null);
                                    setBillingDownloadPopover(null);
                                    setBillingRowMenu({
                                      doc: b,
                                      left: pos.left,
                                      top: pos.top,
                                      showStatusSub: false
                                    });
                                  }}
                                  className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors disabled:opacity-40"
                                >
                                  {busyActionId === b.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <MoreVertical className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                <form onSubmit={handleSave} noValidate className="space-y-4">
                  {/* Bloco Superior: Foto quadrada compacta à esquerda + Dados principais à direita */}
                  <div className="grid grid-cols-1 sm:grid-cols-[152px_1fr] gap-3.5 items-stretch">
                    <div
                      onDragEnter={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        avatarDragDepthRef.current += 1;
                        setIsAvatarDragging(true);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!isAvatarDragging) setIsAvatarDragging(true);
                      }}
                      onDragLeave={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        avatarDragDepthRef.current = Math.max(0, avatarDragDepthRef.current - 1);
                        if (avatarDragDepthRef.current === 0) setIsAvatarDragging(false);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        avatarDragDepthRef.current = 0;
                        setIsAvatarDragging(false);
                        const dropped = e.dataTransfer?.files?.[0];
                        if (dropped) uploadAvatarFile(dropped);
                      }}
                      data-testid="client-avatar-dropzone"
                      title="Arraste e solte uma foto aqui ou clique em Enviar foto"
                      className={`relative rounded-2xl border p-3 flex flex-col items-center justify-center gap-2 text-center transition-colors ${
                        isAvatarDragging
                          ? 'border-dashed border-[var(--nx-primary)] bg-[var(--nx-primary-soft)]'
                          : 'border-[var(--nx-border)] bg-[var(--nx-bg)]'
                      }`}
                    >
                      <ClientAvatar
                        name={form.tradeName || form.legalName || form.representativeName}
                        avatarUrl={modalEffectiveAvatar}
                        linked={modalIsLinked}
                        size="lg"
                      />
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handlePhotoFileChange}
                        className="hidden"
                      />
                      <div className="flex flex-col items-center gap-1 w-full">
                        <button
                          type="button"
                          disabled={uploadingPhoto}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] transition-colors"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{uploadingPhoto ? 'Enviando...' : isAvatarDragging ? 'Solte aqui' : 'Enviar foto'}</span>
                        </button>
                        {isAvatarDragging && (
                          <span className="text-[10px] font-semibold text-[var(--nx-primary)] leading-tight">
                            Solte a imagem
                          </span>
                        )}
                        {form.customAvatar && liveMatchedContact?.avatarUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((p) => ({
                                ...p,
                                customAvatar: false,
                                avatarUrl: liveMatchedContact.avatarUrl || ''
                              }))
                            }
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
                            <span>Usar WhatsApp</span>
                          </button>
                        )}
                        {modalEffectiveAvatar && (
                          <button
                            type="button"
                            onClick={() => setForm((p) => ({ ...p, avatarUrl: '', customAvatar: true }))}
                            className="text-[10px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-error)] transition-colors"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col justify-center gap-3.5 min-w-0">
                      {/* Linha 1: CPF/CNPJ (com busca automática Receita) + Telefone WhatsApp */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
                        <CnpjLookupField
                          value={form.document}
                          onChange={(formatted) =>
                            setForm((p) => ({ ...p, document: formatted }))
                          }
                          clients={clients.filter((c) => c.id !== editingClient?.id)}
                          selectedClientId={editingClient?.id || null}
                          testId="client-document-input"
                          onApplyRegisteredClient={(existing) => {
                            onNotify(
                              `Já existe um cliente cadastrado com este documento: "${existing.tradeName}".`
                            );
                          }}
                          onApplyCnpjData={(data, { preserveExisting }) => {
                            setForm((p) => {
                              const keep = preserveExisting;
                              const nextCep =
                                keep && p.addressCep.trim()
                                  ? p.addressCep
                                  : data.cep || p.addressCep;
                              const nextCity =
                                keep && p.addressCity.trim()
                                  ? p.addressCity
                                  : data.city || p.addressCity;
                              const nextState =
                                keep && p.addressState.trim()
                                  ? p.addressState
                                  : data.state || p.addressState;
                              return {
                                ...p,
                                document: data.document || p.document,
                                tradeName:
                                  keep && p.tradeName.trim()
                                    ? p.tradeName
                                    : data.tradeName || data.legalName || p.tradeName,
                                legalName:
                                  keep && p.legalName.trim()
                                    ? p.legalName
                                    : data.legalName || p.legalName,
                                addressCep: nextCep,
                                addressStreet:
                                  keep && p.addressStreet.trim()
                                    ? p.addressStreet
                                    : data.street || p.addressStreet,
                                addressNumber:
                                  keep && p.addressNumber.trim()
                                    ? p.addressNumber
                                    : data.number || p.addressNumber,
                                addressNeighborhood:
                                  keep && p.addressNeighborhood.trim()
                                    ? p.addressNeighborhood
                                    : data.district || p.addressNeighborhood,
                                addressCity: nextCity,
                                addressState: nextState,
                                phone:
                                  keep && p.phone.trim() ? p.phone : data.phone || p.phone,
                                email:
                                  keep && p.email.trim() ? p.email : data.email || p.email
                              };
                            });
                            const cepDigits = String(data.cep || '').replace(/\D/g, '');
                            if (cepDigits.length === 8 && (!data.city || !data.state)) {
                              void lookupCep(cepDigits);
                            }
                            onNotify('Dados do CNPJ aplicados no cadastro do cliente.');
                          }}
                        />

                        <div className="nx-field !mb-0 relative">
                          <input
                            type="tel"
                            inputMode="tel"
                            placeholder=" "
                            value={form.phone}
                            onChange={(e) => {
                              const nextPhone = e.target.value;
                              setForm((p) => ({
                                ...p,
                                phone: nextPhone,
                                linkedContactPhone:
                                  nextPhone.replace(/\D/g, '') === p.linkedContactPhone.replace(/\D/g, '')
                                    ? p.linkedContactPhone
                                    : '',
                                whatsappLinked:
                                  nextPhone.replace(/\D/g, '') === p.linkedContactPhone.replace(/\D/g, '')
                                    ? p.whatsappLinked
                                    : false
                              }));
                            }}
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
                      </div>

                      {/* Linha 2: Nome / Nome Fantasia + Razão Social ou E-mail (PF) */}
                      {isCompanyMode ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className={`nx-field !mb-0 ${shaking && fieldErrors.tradeName ? 'nx-shake' : ''}`}>
                            <input
                              type="text"
                              placeholder=" "
                              value={form.tradeName}
                              data-testid="client-tradename-input"
                              className={fieldErrors.tradeName ? 'has-error' : undefined}
                              onChange={(e) => {
                                setForm((p) => ({ ...p, tradeName: e.target.value }));
                                if (fieldErrors.tradeName) setFieldErrors((p) => ({ ...p, tradeName: undefined }));
                              }}
                            />
                            <label>Nome Fantasia *</label>
                            {fieldErrors.tradeName && (
                              <p className="nx-field-error">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{fieldErrors.tradeName}</span>
                              </p>
                            )}
                          </div>

                          <div className="nx-field !mb-0">
                            <input
                              type="text"
                              placeholder=" "
                              value={form.legalName}
                              onChange={(e) => setForm((p) => ({ ...p, legalName: e.target.value }))}
                            />
                            <label>Razão Social</label>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className={`nx-field !mb-0 ${shaking && fieldErrors.tradeName ? 'nx-shake' : ''}`}>
                            <input
                              type="text"
                              placeholder=" "
                              value={form.tradeName}
                              data-testid="client-tradename-input"
                              className={fieldErrors.tradeName ? 'has-error' : undefined}
                              onChange={(e) => {
                                setForm((p) => ({ ...p, tradeName: e.target.value }));
                                if (fieldErrors.tradeName) setFieldErrors((p) => ({ ...p, tradeName: undefined }));
                              }}
                            />
                            <label>Nome completo *</label>
                            {fieldErrors.tradeName && (
                              <p className="nx-field-error">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{fieldErrors.tradeName}</span>
                              </p>
                            )}
                          </div>

                          <EmailAutocompleteField
                            label="E-mail"
                            value={form.email}
                            onChange={(val) => {
                              setForm((p) => ({ ...p, email: val }));
                              if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                            }}
                            error={fieldErrors.email}
                            shake={shaking}
                            testId="client-email-input"
                            suggestionsTestId="client-email-suggestions"
                            className="!mb-0"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Campos complementares para Empresa / CNPJ (> 11 dígitos) */}
                  {isCompanyMode && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.representativeName}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, representativeName: e.target.value }))
                          }
                        />
                        <label>Nome do Representante</label>
                      </div>

                      <EmailAutocompleteField
                        label="E-mail"
                        value={form.email}
                        onChange={(val) => {
                          setForm((p) => ({ ...p, email: val }));
                          if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                        }}
                        error={fieldErrors.email}
                        shake={shaking}
                        testId="client-email-input"
                        suggestionsTestId="client-email-suggestions"
                        className="!mb-0"
                      />
                    </div>
                  )}

                  {/* Endereço Estruturado + Busca Automática por CEP (2 campos curtos por linha no mobile) */}
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-12 gap-2.5 sm:gap-3.5">
                      <div className="nx-field !mb-0 relative col-span-6 order-1 sm:col-span-4 sm:order-1">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder=" "
                          value={form.addressCep}
                          data-testid="client-cep-input"
                          onChange={(e) => {
                            const formatted = formatCep(e.target.value);
                            const digits = formatted.replace(/\D/g, '');
                            setForm((p) => ({ ...p, addressCep: formatted }));
                            if (digits.length < 8) {
                              lastFetchedCepRef.current = '';
                              setCepStatus('');
                            } else if (digits.length === 8) {
                              lookupCep(digits);
                            }
                          }}
                          style={{ paddingRight: '36px' }}
                        />
                        <label>CEP</label>
                        {cepLoading && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--nx-muted)] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        )}
                        {!cepLoading && cepStatus === 'ok' && (
                          <Check className="w-3.5 h-3.5 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        )}
                      </div>

                      <div className="nx-field !mb-0 col-span-6 order-3 sm:col-span-5 sm:order-2">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.addressCity}
                          data-testid="client-city-input"
                          onChange={(e) => setForm((p) => ({ ...p, addressCity: e.target.value }))}
                        />
                        <label>Cidade</label>
                      </div>

                      <div className="col-span-6 order-2 sm:col-span-3 sm:order-3">
                        <UfSelectField
                          value={form.addressState}
                          onChange={(val) => setForm((p) => ({ ...p, addressState: val }))}
                          testId="client-uf-select"
                          className="!mb-0"
                        />
                      </div>

                      <div className="nx-field !mb-0 col-span-8 order-5 sm:col-span-6 sm:order-4">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.addressStreet}
                          data-testid="client-street-input"
                          onChange={(e) => setForm((p) => ({ ...p, addressStreet: e.target.value }))}
                        />
                        <label>Endereço</label>
                      </div>

                      <div className="nx-field !mb-0 col-span-4 order-6 sm:col-span-2 sm:order-5">
                        <input
                          type="text"
                          inputMode="numeric"
                          placeholder=" "
                          value={form.addressNumber}
                          data-testid="client-number-input"
                          onChange={(e) => setForm((p) => ({ ...p, addressNumber: e.target.value }))}
                        />
                        <label>Nº</label>
                      </div>

                      <div className="nx-field !mb-0 col-span-6 order-4 sm:col-span-4 sm:order-6">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.addressNeighborhood}
                          data-testid="client-neighborhood-input"
                          onChange={(e) =>
                            setForm((p) => ({ ...p, addressNeighborhood: e.target.value }))
                          }
                        />
                        <label>Bairro</label>
                      </div>
                    </div>

                    {cepStatus === 'not_found' && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        CEP não encontrado na base nacional. Preencha Cidade, UF e Endereço manualmente.
                      </p>
                    )}
                  </div>

                  {/* Observações */}
                  <div className="nx-field !mb-0">
                    <textarea
                      rows={2}
                      placeholder=" "
                      value={form.notes}
                      onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                    />
                    <label>Observações (opcional)</label>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-border)]">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="h-10 px-4 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
                    >
                      Cancelar
                    </button>
                    <button type="submit" disabled={saving} className="nx-btn-primary h-10 px-5 text-xs">
                      {saving ? 'Salvando...' : editingClient ? 'Salvar alterações' : 'Cadastrar cliente'}
                    </button>
                  </div>
                </form>
                )}
              </div>

              <WhatsAppContactsSidePanel
                isOpen={waPanelOpen}
                onClose={() => setWaPanelOpen(false)}
                contacts={contacts}
                selectedPhone={form.phone}
                onSelect={(contact) => {
                  const displayName = contact.name || contact.pushName || '';
                  setForm((prev) => ({
                    ...prev,
                    phone: contact.phone,
                    whatsappLinked: true,
                    linkedContactPhone: contact.phone,
                    customAvatar: false,
                    avatarUrl: contact.avatarUrl || prev.avatarUrl,
                    tradeName: prev.tradeName.trim() ? prev.tradeName : displayName,
                    representativeName:
                      isCompanyMode && !prev.representativeName.trim()
                        ? displayName
                        : prev.representativeName
                  }));
                }}
              />
            </div>
          </div>,
          document.body
        )}

      {/* Menu flutuante de Vendas no modal do cliente */}
      {saleRowMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: saleRowMenu.left, top: saleRowMenu.top }}
            className="fixed z-[10065] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              onClick={() => {
                const q = saleRowMenu.quote;
                setSaleRowMenu(null);
                setEditingQuoteModal(q);
                setQuoteModalOpen(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <FilePen className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              <span>Abrir / Editar</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setSaleRowMenu((p) => (p ? { ...p, showStatusSub: !p.showStatusSub, showSendSub: false } : null))
              }
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <span className="inline-flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Alterar status</span>
              </span>
              <ChevronRight className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${saleRowMenu.showStatusSub ? 'rotate-90' : ''}`} />
            </button>
            {saleRowMenu.showStatusSub && (
              <div className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3">
                {(['IN_PROGRESS', 'FINALIZED', 'DRAFT'] as QuoteStatusKey[]).map((key) => {
                  const opt = CLIENT_QUOTE_STATUS_META[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        const qId = saleRowMenu.quote.id;
                        setSaleRowMenu(null);
                        handleUpdateQuoteStatus(qId, key);
                      }}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--nx-surface-alt)]"
                    >
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${opt.pillClass}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                        {opt.label}
                      </span>
                      {saleRowMenu.quote.status === key && <Check className="w-3.5 h-3.5 text-[var(--nx-primary)]" />}
                    </button>
                  );
                })}
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const q = saleRowMenu.quote;
                setSaleRowMenu(null);
                handleDuplicateQuote(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              <span>Duplicar</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setSaleRowMenu((p) => (p ? { ...p, showSendSub: !p.showSendSub, showStatusSub: false } : null))
              }
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <span className="inline-flex items-center gap-2">
                <Send className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Enviar</span>
              </span>
              <ChevronRight className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${saleRowMenu.showSendSub ? 'rotate-90' : ''}`} />
            </button>
            {saleRowMenu.showSendSub && (
              <div className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3">
                <button
                  type="button"
                  disabled={!String(saleRowMenu.quote.customerPhone || '').replace(/\D/g, '')}
                  onClick={() => {
                    const q = saleRowMenu.quote;
                    setSaleRowMenu(null);
                    handleSendQuoteWhatsApp(q);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--nx-surface-alt)] disabled:opacity-40"
                >
                  <WhatsAppBrandIcon className="w-3.5 h-3.5 text-[#25D366]" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  disabled={!saleRowMenu.quote.customerEmail}
                  onClick={() => {
                    const q = saleRowMenu.quote;
                    setSaleRowMenu(null);
                    handleSendQuoteEmail(q);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--nx-surface-alt)] disabled:opacity-40"
                >
                  <Mail className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                  <span>E-mail</span>
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const q = saleRowMenu.quote;
                setSaleRowMenu(null);
                handleGenerateBillingFromQuote(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <CircleDollarSign className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              <span>Gerar cobrança</span>
            </button>
            <div className="my-1 border-t border-[var(--nx-border)]" />
            <button
              type="button"
              onClick={() => {
                const q = saleRowMenu.quote;
                setSaleRowMenu(null);
                handleDeleteQuote(q);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-error)] hover:bg-rose-500/10 text-left"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </div>,
          document.body
        )}

      {/* Popover de download NF/Boleto no modal do cliente */}
      {billingDownloadPopover &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: billingDownloadPopover.left, top: billingDownloadPopover.top }}
            className="fixed z-[10065] w-52 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            {billingDownloadPopover.doc.nfFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const d = billingDownloadPopover.doc;
                  setBillingDownloadPopover(null);
                  handleDownloadHistoryFile(d.id, 'nf', d.nfFileName || 'Nota Fiscal.pdf');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                <span>Baixar Nota Fiscal</span>
              </button>
            )}
            {billingDownloadPopover.doc.boletoFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const d = billingDownloadPopover.doc;
                  setBillingDownloadPopover(null);
                  handleDownloadHistoryFile(d.id, 'boleto', d.boletoFileName || 'Boleto.pdf');
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
              >
                <Receipt className="w-3.5 h-3.5 text-emerald-500" />
                <span>Baixar Boleto</span>
              </button>
            )}
            {billingDownloadPopover.doc.nfFileUrl && billingDownloadPopover.doc.boletoFileUrl && (
              <button
                type="button"
                onClick={() => {
                  const id = billingDownloadPopover.doc.id;
                  setBillingDownloadPopover(null);
                  handleDownloadBillingZip(id);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left border-t border-[var(--nx-border)] mt-1 pt-2"
              >
                <Download className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Baixar ambos (.zip)</span>
              </button>
            )}
          </div>,
          document.body
        )}

      {/* Menu flutuante de Cobranças no modal do cliente */}
      {billingRowMenu &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ left: billingRowMenu.left, top: billingRowMenu.top }}
            className="fixed z-[10065] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            <button
              type="button"
              onClick={() =>
                setBillingRowMenu((p) => (p ? { ...p, showStatusSub: !p.showStatusSub } : null))
              }
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <span className="inline-flex items-center gap-2">
                <Check className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Alterar status</span>
              </span>
              <ChevronRight className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${billingRowMenu.showStatusSub ? 'rotate-90' : ''}`} />
            </button>
            {billingRowMenu.showStatusSub && (
              <div className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3">
                {BILLING_STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      const id = billingRowMenu.doc.id;
                      setBillingRowMenu(null);
                      handleUpdateBillingStatus(id, opt.key);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-[var(--nx-surface-alt)]"
                  >
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10.5px] font-semibold ${opt.pillClass}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                      {opt.label}
                    </span>
                    {resolveBillingEffectiveStatus(billingRowMenu.doc) === opt.key && (
                      <Check className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                setBillingRowMenu((p) => (p ? { ...p, showSendSub: !p.showSendSub, showStatusSub: false } : null))
              }
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              <span className="inline-flex items-center gap-2">
                <Send className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Enviar</span>
              </span>
              <ChevronRight className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${billingRowMenu.showSendSub ? 'rotate-90' : ''}`} />
            </button>
            {billingRowMenu.showSendSub && (() => {
              const target = billingRowMenu.doc;
              const hasPhone = Boolean(String(target.customerPhone || '').replace(/\D/g, '').length >= 10);
              const hasEmail = Boolean(
                target.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.customerEmail)
              );
              return (
                <div className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3">
                  <button
                    type="button"
                    disabled={!hasPhone}
                    onClick={() => {
                      if (!hasPhone) return;
                      setBillingRowMenu(null);
                      handleRemindBilling(target);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                      hasPhone
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                        : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <WhatsAppBrandIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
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
                      setBillingRowMenu(null);
                      handleSendBillingEmail(target);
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
              onClick={() => {
                const d = billingRowMenu.doc;
                setBillingRowMenu(null);
                handleToggleBillingPause(d);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] text-left"
            >
              {billingRowMenu.doc.paused ? (
                <Bell className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>{billingRowMenu.doc.paused ? 'Retomar aviso' : 'Pausar aviso'}</span>
            </button>
            <div className="my-1 border-t border-[var(--nx-border)]" />
            <button
              type="button"
              onClick={() => {
                const d = billingRowMenu.doc;
                setBillingRowMenu(null);
                handleDeleteBilling(d);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--nx-error)] hover:bg-rose-500/10 text-left"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir</span>
            </button>
          </div>,
          document.body
        )}

      {/* Modal de edição/visualização de documento (Orçamento) aberto a partir da aba Vendas do cliente */}
      {quoteModalOpen && (
        <SaleQuoteModal
          open={quoteModalOpen}
          onClose={() => {
            setQuoteModalOpen(false);
            setEditingQuoteModal(null);
          }}
          tenantSlug={tenantSlug}
          editingQuote={editingQuoteModal}
          salesConfig={salesConfig}
          clients={clients}
          whatsappContacts={contacts}
          services={services}
          professionals={professionals}
          equipment={equipment}
          onSaved={async () => {
            await onRefresh();
            setQuoteModalOpen(false);
            setEditingQuoteModal(null);
          }}
          onNotify={onNotify}
        />
      )}

      <GenerateBillingModal
        open={Boolean(billingModalQuote)}
        quote={billingModalQuote}
        tenantSlug={tenantSlug}
        onClose={() => setBillingModalQuote(null)}
        onNotify={onNotify}
        onCreated={async (q) => {
          await onRefresh();
          onNotify(`Cobrança gerada a partir do orçamento ${q.code}!`);
        }}
      />
    </div>
  );
};

export default ClientsTab;
