import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BellOff,
  Building2,
  Check,
  Copy,
  Download,
  Edit3,
  FileText,
  History,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  User,
  X
} from 'lucide-react';
import { apiDownloadBlob, apiFetch } from '../../lib/api';
import { useConfirmDialog } from '../ConfirmDialogProvider';
import {
  CLIENT_HISTORY_SORT_OPTIONS,
  NeoMonthPickerButton,
  NeoSortButton
} from '../NeoToolbarControls';
import {
  BillingItem,
  formatDateBr,
  formatMoneyBrl,
  getBillingStatusMeta,
  resolveBillingEffectiveStatus
} from './BillingTab';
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
  initialTab?: 'data' | 'history';
  nonce: number;
}

interface ClientsTabProps {
  tenantSlug: string;
  clients: ClientItem[];
  contacts: WhatsAppContactItem[];
  documents?: BillingItem[];
  externalOpenRequest?: ClientOpenRequest | null;
  onConsumeExternalOpen?: () => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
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
  externalOpenRequest = null,
  onConsumeExternalOpen,
  onRefresh,
  onNotify
}) => {
  const confirm = useConfirmDialog();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientItem | null>(null);
  const [modalSubTab, setModalSubTab] = useState<'data' | 'history'>('data');
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState<'recent' | 'oldest' | 'amount_desc' | 'amount_asc' | 'due_asc'>('recent');
  const [historyMonth, setHistoryMonth] = useState<string>('all');
  const [waPanelOpen, setWaPanelOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [isAvatarDragging, setIsAvatarDragging] = useState(false);
  const avatarDragDepthRef = useRef(0);
  const [cepLoading, setCepLoading] = useState(false);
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

  function openCreate() {
    setEditingClient(null);
    setModalSubTab('data');
    setHistorySearch('');
    setHistoryMonth('all');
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

  function openEdit(c: ClientItem, tab: 'data' | 'history' = 'data') {
    setEditingClient(c);
    setModalSubTab(tab);
    setHistorySearch('');
    setHistoryMonth('all');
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

  // Cobranças pertencentes ao cliente aberto no modal (para o chip "Histórico")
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

  const filteredClientBillings = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = clientBillingsAll.filter((b) => {
      if (historyMonth !== 'all') {
        const m = (b.dueDate || b.createdAt || '').slice(0, 7);
        if (m !== historyMonth) return false;
      }
      if (!q) return true;
      return (
        String(b.title || '').toLowerCase().includes(q) ||
        String(b.dueDate || '').toLowerCase().includes(q) ||
        formatDateBr(b.dueDate).toLowerCase().includes(q) ||
        String(b.amount ?? '').includes(q)
      );
    });

    const sorted = [...list];
    if (historySort === 'oldest') {
      sorted.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (historySort === 'amount_desc') {
      sorted.sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
    } else if (historySort === 'amount_asc') {
      sorted.sort((a, b) => (Number(a.amount) || 0) - (Number(b.amount) || 0));
    } else if (historySort === 'due_asc') {
      sorted.sort((a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
    } else {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return sorted;
  }, [clientBillingsAll, historySearch, historyMonth, historySort]);

  const clientHistoryTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let open = 0;
    for (const b of filteredClientBillings) {
      const v = Number(b.amount) || 0;
      total += v;
      const st = resolveBillingEffectiveStatus(b);
      if (st === 'PAID') paid += v;
      else if (st !== 'DRAFT') open += v;
    }
    return { total, paid, open };
  }, [filteredClientBillings]);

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
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(client)}
                    aria-label="Editar cliente"
                    className="w-10 h-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(client)}
                    aria-label="Remover cliente"
                    className="w-10 h-10 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-error)] flex items-center justify-center active:scale-95"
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
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(client)}
                          className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-colors"
                          title="Editar cliente"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(client)}
                          className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-error)] inline-flex items-center justify-center transition-colors"
                          title="Remover cliente"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

                {/* Chips no topo: Dados | Histórico */}
                {editingClient && (
                  <div className="flex items-center gap-2 mb-5 pb-3 border-b border-[var(--nx-border)]">
                    <button
                      type="button"
                      data-testid="client-chip-data"
                      onClick={() => setModalSubTab('data')}
                      className={`inline-flex items-center gap-2 h-9 pl-[9px] pr-4 rounded-full text-xs font-semibold leading-none border transition-all ${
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
                      data-testid="client-chip-history"
                      onClick={() => setModalSubTab('history')}
                      className={`inline-flex items-center gap-2 h-9 pl-[9px] pr-[6px] rounded-full text-xs font-semibold leading-none border transition-all ${
                        modalSubTab === 'history'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      <History className="w-4 h-4 shrink-0" />
                      <span className="leading-none">Histórico</span>
                      <span
                        className={`inline-flex items-center justify-center h-[22px] min-w-[22px] px-1.5 rounded-full text-[10px] leading-none tabular-data ${
                          modalSubTab === 'history'
                            ? 'bg-white/15 text-current dark:bg-black/15'
                            : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                        }`}
                      >
                        {clientBillingsAll.length}
                      </span>
                    </button>
                  </div>
                )}

                {modalSubTab === 'history' && editingClient ? (
                  <div className="space-y-4" data-testid="client-history-panel">
                    {/* Barra de Pesquisa, Filtro e Mês do Histórico */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={historySearch}
                          onChange={(e) => setHistorySearch(e.target.value)}
                          placeholder="Buscar cobrança, valor ou data..."
                          className="nx-search-input w-full !h-10 !text-xs"
                        />
                      </div>

                      <NeoSortButton
                        value={historySort}
                        options={CLIENT_HISTORY_SORT_OPTIONS}
                        onChange={(k) => setHistorySort(k as any)}
                        defaultLabel="Filtrar"
                        testId="client-history-sort-btn"
                      />

                      <NeoMonthPickerButton
                        value={historyMonth}
                        onChange={setHistoryMonth}
                        allLabel="Todos os meses"
                        testId="client-history-month-btn"
                      />
                    </div>

                    {/* Resumo Financeiro do Cliente */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]">
                        <div className="text-[10px] font-semibold uppercase text-[var(--nx-muted)]">Total</div>
                        <div className="text-sm font-bold text-[var(--nx-text)] tabular-data mt-0.5">
                          {formatMoneyBrl(clientHistoryTotals.total)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]">
                        <div className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400">Pagos</div>
                        <div className="text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-data mt-0.5">
                          {formatMoneyBrl(clientHistoryTotals.paid)}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]">
                        <div className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400">Em aberto</div>
                        <div className="text-sm font-bold text-amber-700 dark:text-amber-300 tabular-data mt-0.5">
                          {formatMoneyBrl(clientHistoryTotals.open)}
                        </div>
                      </div>
                    </div>

                    {/* Lista de Cobranças do Cliente */}
                    {filteredClientBillings.length === 0 ? (
                      <div className="p-8 rounded-2xl border border-dashed border-[var(--nx-border-strong)] text-center text-xs text-[var(--nx-subtle)]">
                        Nenhuma cobrança registrada para este cliente no filtro atual.
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                        {filteredClientBillings.map((b) => {
                          const st = resolveBillingEffectiveStatus(b);
                          const stMeta = getBillingStatusMeta(st);
                          return (
                            <div
                              key={`cli-hist-${b.id}`}
                              className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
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

                              <div className="flex items-center gap-1.5 shrink-0">
                                {b.nfFileUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadHistoryFile(
                                        b.id,
                                        'nf',
                                        b.nfFileName || 'Nota Fiscal.pdf'
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1"
                                  >
                                    <FileText className="w-3 h-3 text-[var(--nx-primary)]" />
                                    NF
                                    <Download className="w-3 h-3 opacity-60" />
                                  </button>
                                )}
                                {b.boletoFileUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDownloadHistoryFile(
                                        b.id,
                                        'boleto',
                                        b.boletoFileName || 'Boleto.pdf'
                                      )
                                    }
                                    className="h-8 px-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1"
                                  >
                                    <Receipt className="w-3 h-3 text-emerald-500" />
                                    Boleto
                                    <Download className="w-3 h-3 opacity-60" />
                                  </button>
                                )}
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
                              const keep = preserveExisting || Boolean(editingClient?.id);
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
                                addressCep:
                                  keep && p.addressCep.trim()
                                    ? p.addressCep
                                    : data.cep || p.addressCep,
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
                                addressCity:
                                  keep && p.addressCity.trim()
                                    ? p.addressCity
                                    : data.city || p.addressCity,
                                addressState:
                                  keep && p.addressState.trim()
                                    ? p.addressState
                                    : data.state || p.addressState,
                                phone:
                                  keep && p.phone.trim() ? p.phone : data.phone || p.phone,
                                email:
                                  keep && p.email.trim() ? p.email : data.email || p.email
                              };
                            });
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

                          <div className={`nx-field !mb-0 ${shaking && fieldErrors.email ? 'nx-shake' : ''}`}>
                            <input
                              type="email"
                              placeholder=" "
                              value={form.email}
                              className={fieldErrors.email ? 'has-error' : undefined}
                              onChange={(e) => {
                                setForm((p) => ({ ...p, email: e.target.value }));
                                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                              }}
                            />
                            <label>E-mail</label>
                            {fieldErrors.email && (
                              <p className="nx-field-error">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{fieldErrors.email}</span>
                              </p>
                            )}
                          </div>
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

                      <div className={`nx-field !mb-0 ${shaking && fieldErrors.email ? 'nx-shake' : ''}`}>
                        <input
                          type="email"
                          placeholder=" "
                          value={form.email}
                          className={fieldErrors.email ? 'has-error' : undefined}
                          onChange={(e) => {
                            setForm((p) => ({ ...p, email: e.target.value }));
                            if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                          }}
                        />
                        <label>E-mail</label>
                        {fieldErrors.email && (
                          <p className="nx-field-error">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{fieldErrors.email}</span>
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Endereço Estruturado + Busca Automática por CEP */}
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                      <div className="nx-field !mb-0 relative sm:col-span-4">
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

                      <div className="nx-field !mb-0 sm:col-span-6">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.addressCity}
                          data-testid="client-city-input"
                          onChange={(e) => setForm((p) => ({ ...p, addressCity: e.target.value }))}
                        />
                        <label>Cidade</label>
                      </div>

                      <div className="nx-field !mb-0 sm:col-span-2">
                        <input
                          type="text"
                          placeholder=" "
                          maxLength={2}
                          value={form.addressState}
                          data-testid="client-uf-input"
                          onChange={(e) =>
                            setForm((p) => ({
                              ...p,
                              addressState: e.target.value.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 2)
                            }))
                          }
                        />
                        <label>UF</label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
                      <div className="nx-field !mb-0 sm:col-span-6">
                        <input
                          type="text"
                          placeholder=" "
                          value={form.addressStreet}
                          data-testid="client-street-input"
                          onChange={(e) => setForm((p) => ({ ...p, addressStreet: e.target.value }))}
                        />
                        <label>Endereço</label>
                      </div>

                      <div className="nx-field !mb-0 sm:col-span-2">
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

                      <div className="nx-field !mb-0 sm:col-span-4">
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
    </div>
  );
};

export default ClientsTab;
