import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useDragControls, type PanInfo } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  FileBadge,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  PenTool,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  User,
  Users,
  WalletCards,
  Wrench,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { hasProfessionalScope } from '../../../lib/professionalScopes';
import {
  CnpjGhostPreview,
  CnpjLookupField,
  CnpjLookupResult,
  formatCepValue,
  parseStructuredAddress
} from '../../CnpjLookupField';
import { useConfirmDialog } from '../../ConfirmDialogProvider';
import { CustomDatePicker } from '../../CustomDatePicker';
import { CustomSelect } from '../../CustomSelect';
import { SmoothHeightContainer } from '../../SmoothHeightContainer';
import { MultiSelectDropdown } from '../../MultiSelectDropdown';
import {
  formatCurrencyFromNumberBrl,
  formatCurrencyMaskBrl,
  NumberField,
  parseDecimalNumber
} from '../../NumberField';
import { RegisteredClientsSidePanel } from '../../RegisteredClientsSidePanel';
import { EmailAutocompleteField } from '../../EmailAutocompleteField';
import { UfSelectField } from '../../UfSelectField';
import {
  WhatsAppContactsSidePanel,
  WhatsAppPickerButton
} from '../../WhatsAppContactPickerPopover';
import { ClientItem } from '../ClientsTab';
import { WhatsAppContactItem } from '../WhatsAppContactsTab';
import { PixQrCodeModal } from './PixQrCodeModal';
import { SignaturePadModal } from './SignaturePadModal';
import {
  AttachmentPreviewData,
  SalesAttachmentCard,
  SalesAttachmentLightboxModal
} from './AttachmentCardAndViewer';
import {
  CANONICAL_PAYMENT_KEY_TO_LABEL,
  DEFAULT_PAYMENT_METHOD_OPTIONS,
  DEFAULT_REFERRAL_SOURCE_OPTIONS,
  DEFAULT_SALES_QUOTE_CONFIG,
  EquipmentItem,
  normalizePaymentMethodValue,
  normalizeSalesQuoteConfigClient,
  PaymentMethodKey,
  QuoteStatusKey,
  resolveCanonicalPaymentKey,
  SalesAttachment,
  SalesCustomField,
  SalesFieldWidth,
  SalesQuoteConfig,
  SalesQuoteItem,
  SalesSelectedEquipment,
  SalesSelectedService,
  StandardSalesFieldKey,
  computeBalancedColClasses,
  widthToColSpanClass
} from './types';

interface SaleQuoteModalProps {
  open: boolean;
  onClose: () => void;
  tenantSlug: string;
  editingQuote: SalesQuoteItem | null;
  salesConfig: SalesQuoteConfig;
  clients: ClientItem[];
  whatsappContacts: WhatsAppContactItem[];
  services: Array<{ id: string; name: string; price?: number; active?: boolean }>;
  professionals: Array<{ id: string; name: string; role?: string; active?: boolean; availableScopes?: string[] }>;
  equipment: EquipmentItem[];
  onSaved: (saved: SalesQuoteItem) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

type WizardStepKey = 'client' | 'service' | 'payment' | 'attachments';

const PAYMENT_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  TO_DEFINE: Clock,
  CASH: Banknote,
  PIX: QrCode,
  CREDIT_CARD: CreditCard,
  DEBIT_CARD: WalletCards,
  BOLETO: Barcode
};

const FacebookBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0 text-current`} fill="currentColor" aria-hidden="true">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const InstagramBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0 text-current`} fill="currentColor" aria-hidden="true">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324zM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881z" />
  </svg>
);

const GoogleBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={`${className} shrink-0 text-current`} fill="currentColor" aria-hidden="true">
    <path d="M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z" />
  </svg>
);

function renderReferralIcon(src: string) {
  const lower = src.toLowerCase();
  if (lower.includes('facebook')) return <FacebookBrandIcon className="w-4 h-4" />;
  if (lower.includes('instagram')) return <InstagramBrandIcon className="w-4 h-4" />;
  if (lower.includes('google')) return <GoogleBrandIcon className="w-4 h-4" />;
  if (lower.includes('cart')) return <FileBadge className="w-4 h-4 text-current" />;
  return <Users className="w-4 h-4 text-current" />;
}

function shortenServiceChipLabel(raw: string): string {
  const trimmed = String(raw || '').trim();
  const stripped = trimmed.replace(/^limpeza\s+de\s+/i, '');
  if (stripped && stripped !== trimmed) {
    return stripped.charAt(0).toUpperCase() + stripped.slice(1);
  }
  return trimmed;
}

function getTodayIsoBrt(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatCep(raw: string): string {
  return formatCepValue(raw);
}

function parseAddressString(raw?: string | null) {
  return parseStructuredAddress(raw);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

export const SaleQuoteModal: React.FC<SaleQuoteModalProps> = ({
  open,
  onClose,
  tenantSlug,
  editingQuote,
  salesConfig,
  clients,
  whatsappContacts,
  services,
  professionals,
  equipment,
  onSaved,
  onNotify
}) => {
  const cfg = useMemo(() => normalizeSalesQuoteConfigClient(salesConfig), [salesConfig]);
  const fieldsCfg = cfg.fields;
  const isEnabled = (key: StandardSalesFieldKey) => fieldsCfg[key]?.enabled !== false;
  const isRequired = (key: StandardSalesFieldKey) =>
    fieldsCfg[key]?.enabled !== false && Boolean(fieldsCfg[key]?.required);
  const labelFor = (key: StandardSalesFieldKey, fallback: string) =>
    fieldsCfg[key]?.label || fallback;

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [step, setStep] = useState<WizardStepKey>('client');
  const [sidePanel, setSidePanel] = useState<'none' | 'clients' | 'contacts'>('none');
  const [saving, setSaving] = useState(false);
  const [cepLoading, setCepLoading] = useState(false);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [mobileAttachMenuOpen, setMobileAttachMenuOpen] = useState(false);
  const [pixModalOpen, setPixModalOpen] = useState(false);
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [paymentConfirmOpen, setPaymentConfirmOpen] = useState(false);
  const [cnpjPreview, setCnpjPreview] = useState<CnpjGhostPreview | null>(null);
  const sideSheetDragControls = useDragControls();
  const paySheetDragControls = useDragControls();

  // Inputs de arquivo ocultos (Desktop + Mobile Câmera/Galeria/Documentos)
  const desktopFileRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraRef = useRef<HTMLInputElement | null>(null);
  const mobileGalleryRef = useRef<HTMLInputElement | null>(null);
  const mobileDocsRef = useRef<HTMLInputElement | null>(null);
  const lastCepRef = useRef<string>('');

  // Estado do formulário
  const [status, setStatus] = useState<QuoteStatusKey>('IN_PROGRESS');
  const [quoteDate, setQuoteDate] = useState<string>(getTodayIsoBrt());
  const [clientId, setClientId] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerDocument, setCustomerDocument] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [customerEmail, setCustomerEmail] = useState<string>('');
  const [addressCep, setAddressCep] = useState<string>('');
  const [addressCity, setAddressCity] = useState<string>('');
  const [addressState, setAddressState] = useState<string>('');
  const [addressStreet, setAddressStreet] = useState<string>('');
  const [addressNumber, setAddressNumber] = useState<string>('');
  const [addressDistrict, setAddressDistrict] = useState<string>('');

  const [selectedServices, setSelectedServices] = useState<SalesSelectedService[]>([]);
  const [linearMeters, setLinearMeters] = useState<string>('');
  const [cubicMeters, setCubicMeters] = useState<string>('');
  const [selectedEquipment, setSelectedEquipment] = useState<SalesSelectedEquipment[]>([]);
  const [notes, setNotes] = useState<string>('');

  const [totalAmount, setTotalAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>('TO_DEFINE');
  const [professionalId, setProfessionalId] = useState<string>('');
  const [professionalName, setProfessionalName] = useState<string>('');
  const [signatureUrl, setSignatureUrl] = useState<string>('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const [referralSource, setReferralSource] = useState<string>('');

  const confirm = useConfirmDialog();
  const [attachments, setAttachments] = useState<SalesAttachment[]>([]);
  const [attachmentPreviews, setAttachmentPreviews] = useState<Record<string, AttachmentPreviewData>>({});
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [customFieldsData, setCustomFieldsData] = useState<Record<string, any>>({});

  // Fecha automaticamente painéis laterais (Clientes / WhatsApp) ao trocar de etapa/aba
  useEffect(() => {
    setSidePanel('none');
  }, [step]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    setStep('client');
    setSidePanel('none');
    setMobileAttachMenuOpen(false);
    setPaymentConfirmOpen(false);
    setLightboxIndex(null);
    setAttachmentPreviews({});
    setCepLoading(false);
    setCnpjPreview(null);
    lastCepRef.current = editingQuote
      ? String(editingQuote.addressCep || '').replace(/\D/g, '')
      : '';

    if (editingQuote) {
      setStatus(editingQuote.status || 'IN_PROGRESS');
      setQuoteDate(editingQuote.quoteDate || getTodayIsoBrt());
      setClientId(editingQuote.clientId || '');
      setCustomerName(editingQuote.customerName || '');
      setCustomerDocument(editingQuote.customerDocument || '');
      setCustomerPhone(editingQuote.customerPhone || '');
      setCustomerEmail(editingQuote.customerEmail || '');
      setAddressCep(editingQuote.addressCep || '');
      setAddressCity(editingQuote.addressCity || '');
      setAddressState(editingQuote.addressState || '');
      setAddressStreet(editingQuote.addressStreet || '');
      setAddressNumber(editingQuote.addressNumber || '');
      setAddressDistrict(editingQuote.addressDistrict || '');
      setSelectedServices(Array.isArray(editingQuote.selectedServices) ? editingQuote.selectedServices : []);
      setLinearMeters(
        editingQuote.linearMeters !== null && editingQuote.linearMeters !== undefined
          ? String(editingQuote.linearMeters).replace('.', ',')
          : ''
      );
      setCubicMeters(
        editingQuote.cubicMeters !== null && editingQuote.cubicMeters !== undefined
          ? String(editingQuote.cubicMeters).replace('.', ',')
          : ''
      );
      setSelectedEquipment(Array.isArray(editingQuote.selectedEquipment) ? editingQuote.selectedEquipment : []);
      setNotes(editingQuote.notes || '');
      setTotalAmount(formatCurrencyFromNumberBrl(editingQuote.totalAmount));
      setPaymentMethod(normalizePaymentMethodValue(editingQuote.paymentMethod));
      setProfessionalId(editingQuote.professionalId || '');
      setProfessionalName(editingQuote.professionalName || '');
      setSignatureUrl(editingQuote.signatureUrl || '');
      setSignatureDataUrl('');
      setReferralSource(editingQuote.referralSource || '');
      setAttachments(Array.isArray(editingQuote.attachments) ? editingQuote.attachments : []);
      setCustomFieldsData(
        editingQuote.customFieldsData && typeof editingQuote.customFieldsData === 'object'
          ? { ...editingQuote.customFieldsData }
          : {}
      );
    } else {
      setStatus('IN_PROGRESS');
      setQuoteDate(getTodayIsoBrt());
      setClientId('');
      setCustomerName('');
      setCustomerDocument('');
      setCustomerPhone('');
      setCustomerEmail('');
      setAddressCep('');
      setAddressCity('');
      setAddressState('');
      setAddressStreet('');
      setAddressNumber('');
      setAddressDistrict('');
      setSelectedServices([]);
      setLinearMeters('');
      setCubicMeters('');
      setSelectedEquipment([]);
      setNotes('');
      setTotalAmount('');
      setPaymentMethod('TO_DEFINE');
      setProfessionalId('');
      setProfessionalName('');
      setSignatureUrl('');
      setSignatureDataUrl('');
      setReferralSource('');
      setAttachments([]);
      setCustomFieldsData({});
    }
  }, [open, editingQuote]);

  // Autopreenchimento de CEP (Cidade, UF, Endereço e Bairro) com timeout e abort seguro
  useEffect(() => {
    if (!open) {
      setCepLoading(false);
      return;
    }
    const digits = String(addressCep || '').replace(/\D/g, '');
    if (digits.length !== 8) {
      lastCepRef.current = '';
      setCepLoading(false);
      return;
    }
    if (lastCepRef.current === digits) return;
    lastCepRef.current = digits;

    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 6000);
    setCepLoading(true);

    apiFetch(`/api/lookup/cep/${digits}`, { signal: controller.signal })
      .then((res) => {
        if (cancelled || !res?.data) return;
        const d = res.data;
        if (d.city) setAddressCity(d.city);
        if (d.state) setAddressState(String(d.state).toUpperCase().slice(0, 2));
        if (d.street) setAddressStreet((prev) => (prev.trim() ? prev : d.street));
        if (d.district) setAddressDistrict((prev) => (prev.trim() ? prev : d.district));
      })
      .catch(() => {
        // silencioso se CEP não encontrado ou timeout
      })
      .finally(() => {
        window.clearTimeout(timeoutId);
        if (!cancelled) setCepLoading(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      controller.abort();
      setCepLoading(false);
    };
  }, [addressCep, open]);

  const visibleSteps = useMemo(() => {
    const list: Array<{ key: WizardStepKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { key: 'client', label: 'Cliente', icon: User },
      { key: 'service', label: 'Serviço', icon: Wrench },
      { key: 'payment', label: 'Pagamento', icon: CreditCard }
    ];
    if (isEnabled('attachments')) {
      list.push({ key: 'attachments', label: 'Anexos', icon: Paperclip });
    }
    return list;
  }, [cfg]);

  useEffect(() => {
    if (step === 'attachments' && !isEnabled('attachments')) {
      setStep('client');
    }
  }, [step, cfg]);

  if (!open) return null;

  const currentStepIdx = Math.max(0, visibleSteps.findIndex((s) => s.key === step));
  const progressPct = Math.round(((currentStepIdx + 1) / visibleSteps.length) * 100);
  const parsedAmountNum = totalAmount.trim() ? parseDecimalNumber(totalAmount) : null;
  const parsedLinearMetersNum = linearMeters.trim() ? parseDecimalNumber(linearMeters) : null;
  const parsedCubicMetersNum = cubicMeters.trim() ? parseDecimalNumber(cubicMeters) : null;
  const activeServices = services.filter((s) => s.active !== false);
  const activeProfessionals = professionals.filter(
    (p) => p.active !== false && (hasProfessionalScope(p, 'sales') || (Boolean(professionalId) && p.id === professionalId))
  );
  const activeEquipment = equipment.filter((e) => e.active !== false);

  // Mesma validação de dados essenciais aplicada no backend (salesService.js -> resolveQuoteStatus)
  const missingEssentialItems: Array<{ label: string; step: WizardStepKey }> = [];
  if (!customerName.trim()) {
    missingEssentialItems.push({ label: 'Nome do cliente', step: 'client' });
  }
  if (parsedAmountNum === null || !Number.isFinite(parsedAmountNum) || parsedAmountNum <= 0) {
    missingEssentialItems.push({ label: 'Valor total', step: 'payment' });
  }
  if (isRequired('cpfCnpj') && !customerDocument.trim()) {
    missingEssentialItems.push({ label: labelFor('cpfCnpj', 'CPF/CNPJ'), step: 'client' });
  }
  if (isRequired('email') && !customerEmail.trim()) {
    missingEssentialItems.push({ label: labelFor('email', 'E-mail'), step: 'client' });
  }
  if (isRequired('address') && !addressStreet.trim()) {
    missingEssentialItems.push({ label: labelFor('address', 'Endereço'), step: 'client' });
  }
  if (isRequired('servicesChecklist') && selectedServices.length === 0) {
    missingEssentialItems.push({ label: labelFor('servicesChecklist', 'Serviços'), step: 'service' });
  }
  if (
    isRequired('linearMeters') &&
    (parsedLinearMetersNum === null || !Number.isFinite(parsedLinearMetersNum) || parsedLinearMetersNum <= 0)
  ) {
    missingEssentialItems.push({ label: labelFor('linearMeters', 'Total de metros lineares'), step: 'service' });
  }
  if (
    isRequired('cubicMeters') &&
    (parsedCubicMetersNum === null || !Number.isFinite(parsedCubicMetersNum) || parsedCubicMetersNum <= 0)
  ) {
    missingEssentialItems.push({ label: labelFor('cubicMeters', 'Total de metros cúbicos'), step: 'service' });
  }
  if (isRequired('equipment') && selectedEquipment.length === 0) {
    missingEssentialItems.push({ label: labelFor('equipment', 'Equipamentos utilizados'), step: 'service' });
  }
  if (isRequired('notes') && !notes.trim()) {
    missingEssentialItems.push({ label: labelFor('notes', 'Observações'), step: 'service' });
  }
  if (isRequired('professional') && !professionalName.trim()) {
    missingEssentialItems.push({ label: labelFor('professional', 'Profissional'), step: 'payment' });
  }
  if (isRequired('paymentMethod') && (!paymentMethod || paymentMethod === 'TO_DEFINE')) {
    missingEssentialItems.push({ label: labelFor('paymentMethod', 'Forma de pagamento'), step: 'payment' });
  }
  if (isRequired('clientSignature') && !signatureUrl && !signatureDataUrl) {
    missingEssentialItems.push({ label: labelFor('clientSignature', 'Assinatura do contratante'), step: 'payment' });
  }
  if (isRequired('referralSource') && !referralSource.trim()) {
    missingEssentialItems.push({ label: labelFor('referralSource', 'Como você nos encontrou?'), step: 'payment' });
  }
  if (isRequired('attachments') && attachments.length === 0) {
    missingEssentialItems.push({ label: labelFor('attachments', 'Anexos'), step: 'attachments' });
  }
  for (const cf of cfg.customFields || []) {
    if (cf.enabled !== false && cf.required) {
      const val = customFieldsData[cf.id];
      if (val === undefined || val === null || String(val).trim() === '' || val === false) {
        missingEssentialItems.push({ label: cf.label, step: cf.tab });
      }
    }
  }
  const hasEssentialData = missingEssentialItems.length === 0;
  const formattedTotalSummary =
    parsedAmountNum !== null && Number.isFinite(parsedAmountNum) && parsedAmountNum > 0
      ? parsedAmountNum.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
      : null;

  function applyRegisteredClient(client: ClientItem, receitaFallback?: CnpjLookupResult | null) {
    setClientId(client.id);
    setCustomerName(
      client.tradeName ||
        client.legalName ||
        receitaFallback?.tradeName ||
        receitaFallback?.legalName ||
        ''
    );
    if (client.document) setCustomerDocument(client.document);
    const phone =
      client.linkedContactPhone || client.phone || receitaFallback?.phone || '';
    if (phone) setCustomerPhone(phone);
    const nextEmail = client.email || receitaFallback?.email || '';
    if (nextEmail) setCustomerEmail(nextEmail);

    const parsed = parseAddressString(client.address);
    const nextCep =
      parsed.cep || (receitaFallback?.cep ? formatCep(receitaFallback.cep) : '');
    const nextCity = parsed.city || receitaFallback?.city || '';
    const nextState = (parsed.state || receitaFallback?.state || '')
      .toUpperCase()
      .slice(0, 2);
    const nextStreet = parsed.street || receitaFallback?.street || '';
    const nextNumber = parsed.number || receitaFallback?.number || '';
    const nextDistrict = parsed.district || receitaFallback?.district || '';

    // Só trava lastCepRef se cidade e UF já vieram preenchidos; senão deixa o lookup de CEP completar
    if (nextCep) {
      lastCepRef.current =
        nextCity && nextState ? nextCep.replace(/\D/g, '') : '';
      setAddressCep(nextCep);
    }
    if (nextStreet) setAddressStreet(nextStreet);
    if (nextNumber) setAddressNumber(nextNumber);
    if (nextDistrict) setAddressDistrict(nextDistrict);
    if (nextCity) setAddressCity(nextCity);
    if (nextState) setAddressState(nextState);

    setSidePanel('none');
    onNotify(`Cliente "${client.tradeName}" selecionado (dados cadastrados priorizados).`);
  }

  function applyCnpjLookup(data: CnpjLookupResult, opts: { preserveExisting: boolean }) {
    const p = opts.preserveExisting;
    if (!p || !customerName.trim()) setCustomerName(data.tradeName || data.legalName || customerName);
    if (data.cep && (!p || !addressCep.trim())) {
      const formattedCep = formatCep(data.cep);
      lastCepRef.current =
        data.city && data.state ? formattedCep.replace(/\D/g, '') : '';
      setAddressCep(formattedCep);
    }
    if (data.city && (!p || !addressCity.trim())) setAddressCity(data.city);
    if (data.state && (!p || !addressState.trim())) {
      setAddressState(String(data.state).toUpperCase().slice(0, 2));
    }
    if (data.street && (!p || !addressStreet.trim())) setAddressStreet(data.street);
    if (data.number && (!p || !addressNumber.trim())) setAddressNumber(data.number);
    if (data.district && (!p || !addressDistrict.trim())) setAddressDistrict(data.district);
    if (data.phone && (!p || !customerPhone.trim())) setCustomerPhone(data.phone);
    if (data.email && (!p || !customerEmail.trim())) setCustomerEmail(data.email);
    onNotify('Dados do CNPJ aplicados ao orçamento.');
  }

  function toggleService(svc: { id: string; name: string; price?: number }) {
    setSelectedServices((prev) => {
      const exists = prev.some((s) => (s.id && s.id === svc.id) || s.name.toLowerCase() === svc.name.toLowerCase());
      if (exists) {
        return prev.filter((s) => !((s.id && s.id === svc.id) || s.name.toLowerCase() === svc.name.toLowerCase()));
      }
      return [...prev, { id: svc.id, name: svc.name, price: svc.price ?? null }];
    });
  }

  function toggleEquipmentItem(eq: EquipmentItem) {
    setSelectedEquipment((prev) => {
      const exists = prev.some((e) => (e.id && e.id === eq.id) || e.name.toLowerCase() === eq.name.toLowerCase());
      if (exists) {
        return prev.filter((e) => !((e.id && e.id === eq.id) || e.name.toLowerCase() === eq.name.toLowerCase()));
      }
      return [...prev, { id: eq.id, name: eq.name }];
    });
  }

  async function handleFilesSelected(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploadingAttachment(true);
    setMobileAttachMenuOpen(false);
    try {
      const uploaded: SalesAttachment[] = [];
      for (const file of Array.from(fileList)) {
        const dataUrl = await readFileAsDataUrl(file);
        const res = await apiFetch(`/api/tenants/${tenantSlug}/sales/attachments/upload`, {
          method: 'POST',
          body: JSON.stringify({
            fileBase64: dataUrl,
            mimeType: file.type,
            fileName: file.name
          })
        });
        if (res?.attachment) {
          uploaded.push(res.attachment);
        }
      }
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded]);
        onNotify(`${uploaded.length} anexo(s) adicionado(s).`);
      }
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao enviar anexo.');
    } finally {
      setUploadingAttachment(false);
    }
  }

  function updateAttachmentCaption(id: string, caption: string) {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, caption } : a)));
  }

  function removeAttachment(id: string) {
    setAttachments((prev) => {
      const next = prev.filter((a) => a.id !== id);
      if (next.length === 0) setLightboxIndex(null);
      return next;
    });
    setAttachmentPreviews((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  function handlePreviewLoaded(attId: string, data: AttachmentPreviewData) {
    setAttachmentPreviews((prev) => (prev[attId] ? prev : { ...prev, [attId]: data }));
  }

  async function handleSubmit(explicitDraft = false, overrideStatus?: QuoteStatusKey) {
    setSaving(true);
    try {
      const targetStatus: QuoteStatusKey = explicitDraft
        ? 'DRAFT'
        : overrideStatus ?? (status === 'DRAFT' ? 'IN_PROGRESS' : status);
      const payload = {
        id: editingQuote?.id,
        status: targetStatus,
        quoteDate,
        clientId: clientId || null,
        customerName: customerName.trim(),
        customerDocument: customerDocument.trim() || null,
        customerPhone: customerPhone.trim() || null,
        customerEmail: customerEmail.trim() || null,
        addressCep: addressCep.trim() || null,
        addressCity: addressCity.trim() || null,
        addressState: addressState.trim().toUpperCase() || null,
        addressStreet: addressStreet.trim() || null,
        addressNumber: addressNumber.trim() || null,
        addressDistrict: addressDistrict.trim() || null,
        selectedServices,
        linearMeters: linearMeters.trim() ? parseDecimalNumber(linearMeters) : null,
        cubicMeters: cubicMeters.trim() ? parseDecimalNumber(cubicMeters) : null,
        selectedEquipment,
        notes: notes.trim() || null,
        totalAmount: parsedAmountNum,
        paymentMethod,
        professionalId: professionalId || null,
        professionalName: professionalName || null,
        signatureUrl: signatureDataUrl ? null : signatureUrl || null,
        signatureDataUrl: signatureDataUrl || null,
        referralSource: referralSource || null,
        attachments,
        customFieldsData
      };

      const res = await apiFetch(`/api/tenants/${tenantSlug}/sales`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const savedQuote = res?.quote as SalesQuoteItem;
      setPaymentConfirmOpen(false);
      await onSaved(savedQuote);
      if (savedQuote?.status === 'FINALIZED') {
        onNotify(`Orçamento ${savedQuote.code} salvo como Finalizado!`);
      } else if (savedQuote?.status === 'DRAFT') {
        onNotify(
          explicitDraft && hasEssentialData
            ? `Orçamento ${savedQuote.code} salvo como Rascunho.`
            : `Orçamento ${savedQuote.code} salvo como Rascunho (faltam dados essenciais).`
        );
      } else {
        onNotify(`Orçamento ${savedQuote?.code || ''} salvo como Em andamento!`);
      }
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar orçamento.');
    } finally {
      setSaving(false);
    }
  }

  const paymentSelectOptions = (() => {
    const rawOpts =
      fieldsCfg.paymentMethod?.options && fieldsCfg.paymentMethod.options.length > 0
        ? fieldsCfg.paymentMethod.options
        : DEFAULT_PAYMENT_METHOD_OPTIONS;
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string; icon: React.ReactNode }> = [];

    for (const rawOpt of rawOpts) {
      const text = String(rawOpt || '').trim();
      if (!text) continue;
      const canonical = resolveCanonicalPaymentKey(text);
      const value = canonical || text;
      if (seen.has(value)) continue;
      seen.add(value);
      const displayLabel =
        canonical && text.toUpperCase() === canonical
          ? CANONICAL_PAYMENT_KEY_TO_LABEL[canonical] || text
          : text;
      const Icon = (canonical && PAYMENT_ICON_MAP[canonical]) || WalletCards;
      list.push({
        value,
        label: displayLabel,
        icon: <Icon className="w-4 h-4 text-current" />
      });
    }

    if (paymentMethod && !seen.has(paymentMethod)) {
      const canonical = resolveCanonicalPaymentKey(paymentMethod);
      const Icon = (canonical && PAYMENT_ICON_MAP[canonical]) || WalletCards;
      list.push({
        value: paymentMethod,
        label: CANONICAL_PAYMENT_KEY_TO_LABEL[paymentMethod] || paymentMethod,
        icon: <Icon className="w-4 h-4 text-current" />
      });
    }
    return list;
  })();

  const referralSelectOptions = (() => {
    const rawOpts =
      fieldsCfg.referralSource?.options && fieldsCfg.referralSource.options.length > 0
        ? fieldsCfg.referralSource.options
        : DEFAULT_REFERRAL_SOURCE_OPTIONS;
    const seen = new Set<string>();
    const list: Array<{ value: string; label: string; icon?: React.ReactNode }> = [
      { value: '', label: 'Não informado' }
    ];
    for (const rawOpt of rawOpts) {
      const text = String(rawOpt || '').trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      list.push({ value: text, label: text, icon: renderReferralIcon(text) });
    }
    if (referralSource && !seen.has(referralSource)) {
      list.push({
        value: referralSource,
        label: referralSource,
        icon: renderReferralIcon(referralSource)
      });
    }
    return list;
  })();

  const isPixSelected = resolveCanonicalPaymentKey(paymentMethod) === 'PIX';

  function renderCustomFieldControl(cf: SalesCustomField, colClassOverride?: string) {
    const colClass =
      colClassOverride ||
      widthToColSpanClass(
        cf.width || (cf.type === 'textarea' || cf.type === 'checkbox' ? 'full' : 'half')
      );
    const val = customFieldsData[cf.id];

    if (cf.type === 'checkbox') {
      return (
        <label
          key={`cf-${cf.id}`}
          data-testid={`sales-custom-field-${cf.id}`}
          className={`${colClass} flex items-center justify-between p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] cursor-pointer`}
        >
          <span className="text-xs font-medium text-[var(--nx-text)]">
            {cf.label}
            {cf.required ? ' *' : ''}
          </span>
          <input
            type="checkbox"
            checked={Boolean(val)}
            onChange={(e) =>
              setCustomFieldsData((prev) => ({ ...prev, [cf.id]: e.target.checked }))
            }
            className="w-4 h-4 accent-[#0A0A0B] dark:accent-[#D4FF00]"
          />
        </label>
      );
    }

    if (cf.type === 'textarea') {
      return (
        <div key={`cf-${cf.id}`} className={`${colClass} nx-field !mb-0`}>
          <textarea
            rows={3}
            placeholder=" "
            title={cf.placeholder || undefined}
            data-testid={`sales-custom-field-${cf.id}`}
            value={String(val || '')}
            onChange={(e) =>
              setCustomFieldsData((prev) => ({ ...prev, [cf.id]: e.target.value }))
            }
          />
          <label>
            {cf.label}
            {cf.required ? ' *' : ''}
          </label>
        </div>
      );
    }

    if (cf.type === 'select') {
      const opts = (cf.options || []).map((o) => ({ value: o, label: o }));
      if (val && !opts.some((o) => o.value === String(val))) {
        opts.push({ value: String(val), label: String(val) });
      }
      return (
        <CustomSelect
          key={`cf-${cf.id}`}
          label={`${cf.label}${cf.required ? ' *' : ''}`}
          className={`${colClass} !mb-0`}
          testId={`sales-custom-field-${cf.id}`}
          value={String(val || '')}
          onChange={(v) => setCustomFieldsData((prev) => ({ ...prev, [cf.id]: v }))}
          options={[{ value: '', label: cf.placeholder || 'Selecionar...' }, ...opts]}
        />
      );
    }

    return (
      <div key={`cf-${cf.id}`} className={`${colClass} nx-field !mb-0`}>
        <input
          type="text"
          inputMode={cf.type === 'number' ? 'decimal' : undefined}
          placeholder=" "
          title={cf.placeholder || undefined}
          data-testid={`sales-custom-field-${cf.id}`}
          value={String(val || '')}
          onChange={(e) =>
            setCustomFieldsData((prev) => ({
              ...prev,
              [cf.id]:
                cf.type === 'number'
                  ? e.target.value.replace(/[^\d.,-]/g, '')
                  : e.target.value
            }))
          }
        />
        <label>
          {cf.label}
          {cf.required ? ' *' : ''}
        </label>
      </div>
    );
  }

  function renderOrderedStepItems(tabKey: 'client' | 'service' | 'payment') {
    type OrderedItem = {
      id: string;
      order: number;
      seq: number;
      width: SalesFieldWidth;
      mobileHalf?: boolean;
      render: (colClass: string) => React.ReactNode;
    };
    const items: OrderedItem[] = [];
    let seq = 0;

    const pushStandard = (
      key: StandardSalesFieldKey,
      fallbackOrder: number,
      fallbackWidth: SalesFieldWidth,
      renderer: (colClass: string) => React.ReactNode,
      mobileHalf = false
    ) => {
      if (!isEnabled(key)) return;
      const f = fieldsCfg[key];
      const order = typeof f?.order === 'number' ? f.order : fallbackOrder;
      const width = f?.width || fallbackWidth;
      items.push({ id: `std-${key}`, order, seq: seq++, width, mobileHalf, render: renderer });
    };

    if (tabKey === 'client') {
      pushStandard('customerName', 1, 'two_thirds', (colClass) => (
        <div
          key="std-customerName"
          className={`${colClass} nx-field !mb-0 relative ${!customerName && cnpjPreview?.name ? 'nx-field--ghost' : ''}`}
        >
          <input
            type="text"
            placeholder=" "
            value={customerName}
            data-testid="sales-customer-name-input"
            onChange={(e) => {
              setCustomerName(e.target.value);
              if (clientId) setClientId('');
            }}
            style={{ paddingRight: '46px' }}
          />
          {!customerName && cnpjPreview?.name && (
            <span className="nx-ghost-value">{cnpjPreview.name}</span>
          )}
          <label>{labelFor('customerName', 'Nome do cliente / empresa')} *</label>
          <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
            <button
              type="button"
              onClick={() => setSidePanel(sidePanel === 'clients' ? 'none' : 'clients')}
              aria-label="Pesquisar clientes cadastrados"
              title="Pesquisar clientes cadastrados"
              data-testid="sales-client-picker-btn"
              className={`w-[32px] h-[32px] md:w-[30px] md:h-[30px] rounded-lg md:rounded-md border flex items-center justify-center transition-all shrink-0 active:scale-95 ${
                sidePanel === 'clients'
                  ? 'border-[#0A0A0B] bg-[#0A0A0B] text-[#D4FF00] dark:border-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>
      ));

      pushStandard('quoteDate', 2, 'third', (colClass) => (
        <div
          key="std-quoteDate"
          className={`${colClass} relative h-[52px] md:h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] transition-all`}
        >
          <span className="absolute left-[14px] top-[8px] text-[10.5px] md:left-[12px] md:top-[7px] md:text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
            {labelFor('quoteDate', 'Data')}
            {isRequired('quoteDate') ? ' *' : ''}
          </span>
          <CustomDatePicker
            variant="embedded"
            value={quoteDate}
            onChange={setQuoteDate}
            placeholder="Data do orçamento"
            ariaLabel="Data do orçamento"
          />
        </div>
      ));

      pushStandard('customerPhone', 3, 'full', (colClass) => (
        <div
          key="std-customerPhone"
          className={`${colClass} nx-field !mb-0 relative ${!customerPhone && cnpjPreview?.phone ? 'nx-field--ghost' : ''}`}
        >
          <input
            type="tel"
            inputMode="tel"
            placeholder=" "
            value={customerPhone}
            data-testid="sales-phone-input"
            onChange={(e) => setCustomerPhone(e.target.value)}
            style={{ paddingRight: '46px' }}
          />
          {!customerPhone && cnpjPreview?.phone && (
            <span className="nx-ghost-value">{cnpjPreview.phone}</span>
          )}
          <label>
            {labelFor('customerPhone', 'Telefone WhatsApp')}
            {isRequired('customerPhone') ? ' *' : ''}
          </label>
          <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
            <WhatsAppPickerButton
              active={sidePanel === 'contacts'}
              onClick={() => setSidePanel(sidePanel === 'contacts' ? 'none' : 'contacts')}
            />
          </div>
        </div>
      ));

      pushStandard('cpfCnpj', 10, 'full', (colClass) => (
        <CnpjLookupField
          key="std-cpfCnpj"
          className={colClass}
          value={customerDocument}
          onChange={setCustomerDocument}
          label={labelFor('cpfCnpj', 'CPF / CNPJ')}
          required={isRequired('cpfCnpj')}
          clients={clients}
          selectedClientId={clientId || null}
          onApplyRegisteredClient={applyRegisteredClient}
          onApplyCnpjData={applyCnpjLookup}
          onPreviewChange={setCnpjPreview}
          testId="sales-cnpj-input"
        />
      ));

      pushStandard('email', 20, 'half', (colClass) => (
        <EmailAutocompleteField
          key="std-email"
          label={`${labelFor('email', 'E-mail')}${isRequired('email') ? ' *' : ''}`}
          required={isRequired('email')}
          value={customerEmail}
          onChange={setCustomerEmail}
          ghostValue={cnpjPreview?.email}
          testId="sales-email-input"
          suggestionsTestId="sales-email-suggestions"
          className={`${colClass} !mb-0`}
        />
      ));

      pushStandard('address', 30, 'full', (colClass) => (
        <div key="std-address" className={`${colClass}`}>
          <div className="grid grid-cols-12 gap-2.5 sm:gap-3">
            <div className={`col-span-6 order-1 sm:col-span-4 sm:order-1 nx-field !mb-0 relative ${!addressCep && cnpjPreview?.cep ? 'nx-field--ghost' : ''}`}>
              <input
                type="text"
                inputMode="numeric"
                placeholder=" "
                value={addressCep}
                data-testid="sales-cep-input"
                onChange={(e) => setAddressCep(formatCep(e.target.value))}
              />
              {!addressCep && cnpjPreview?.cep && (
                <span className="nx-ghost-value !right-3">{formatCep(cnpjPreview.cep)}</span>
              )}
              <label>CEP</label>
              {cepLoading && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--nx-primary)] absolute right-3 top-1/2 -translate-y-1/2" />
              )}
            </div>

            <div className={`col-span-6 order-3 sm:col-span-5 sm:order-2 nx-field !mb-0 relative ${!addressCity && cnpjPreview?.city ? 'nx-field--ghost' : ''}`}>
              <input
                type="text"
                placeholder=" "
                value={addressCity}
                data-testid="sales-city-input"
                onChange={(e) => setAddressCity(e.target.value)}
              />
              {!addressCity && cnpjPreview?.city && (
                <span className="nx-ghost-value !right-3">{cnpjPreview.city}</span>
              )}
              <label>Cidade</label>
            </div>

            <div className={`col-span-6 order-2 sm:col-span-3 sm:order-3 ${!addressState && cnpjPreview?.state ? 'nx-field--ghost' : ''}`}>
              <UfSelectField
                value={addressState}
                onChange={setAddressState}
                ghostValue={cnpjPreview?.state}
                testId="sales-uf-select"
                className="!mb-0"
              />
            </div>

            <div className={`col-span-8 order-5 sm:col-span-6 sm:order-4 nx-field !mb-0 relative ${!addressStreet && cnpjPreview?.street ? 'nx-field--ghost' : ''}`}>
              <input
                type="text"
                placeholder=" "
                value={addressStreet}
                data-testid="sales-street-input"
                onChange={(e) => setAddressStreet(e.target.value)}
              />
              {!addressStreet && cnpjPreview?.street && (
                <span className="nx-ghost-value !right-3">{cnpjPreview.street}</span>
              )}
              <label>Endereço (Rua / Av.){isRequired('address') ? ' *' : ''}</label>
            </div>

            <div className={`col-span-4 order-6 sm:col-span-2 sm:order-5 nx-field !mb-0 relative ${!addressNumber && cnpjPreview?.number ? 'nx-field--ghost' : ''}`}>
              <input
                type="text"
                inputMode="numeric"
                placeholder=" "
                value={addressNumber}
                data-testid="sales-number-input"
                onChange={(e) => setAddressNumber(e.target.value)}
              />
              {!addressNumber && cnpjPreview?.number && (
                <span className="nx-ghost-value !right-2">{cnpjPreview.number}</span>
              )}
              <label>Nº</label>
            </div>

            <div className={`col-span-6 order-4 sm:col-span-4 sm:order-6 nx-field !mb-0 relative ${!addressDistrict && cnpjPreview?.district ? 'nx-field--ghost' : ''}`}>
              <input
                type="text"
                placeholder=" "
                value={addressDistrict}
                data-testid="sales-district-input"
                onChange={(e) => setAddressDistrict(e.target.value)}
              />
              {!addressDistrict && cnpjPreview?.district && (
                <span className="nx-ghost-value !right-3">{cnpjPreview.district}</span>
              )}
              <label>Bairro</label>
            </div>
          </div>
        </div>
      ));
    }

    if (tabKey === 'service') {
      pushStandard('servicesChecklist', 10, 'full', (colClass) => (
        <div key="std-servicesChecklist" className={colClass}>
          <MultiSelectDropdown
            label={`${labelFor('servicesChecklist', 'Serviços')}${isRequired('servicesChecklist') ? ' *' : ''}`}
            placeholder="Selecionar serviços"
            singularNoun="serviço"
            pluralNoun="serviços"
            formatChipLabel={shortenServiceChipLabel}
            onClearAll={() => setSelectedServices([])}
            testId="sales-services-dropdown"
            emptyText="Nenhum serviço cadastrado na Grade de Serviços."
            options={activeServices.map((svc) => ({
              id: svc.id,
              label: svc.name
            }))}
            selectedIds={selectedServices.map((s) => s.id || '').filter(Boolean)}
            selectedLabels={selectedServices.map((s) => s.name)}
            onToggle={(opt) => {
              const found = activeServices.find((s) => s.id === opt.id);
              if (found) toggleService(found);
            }}
          />
        </div>
      ));

      pushStandard(
        'linearMeters',
        20,
        'half',
        (colClass) => (
          <NumberField
            key="std-linearMeters"
            label={`${labelFor('linearMeters', 'Total de metros lineares')}${isRequired('linearMeters') ? ' *' : ''}`}
            required={isRequired('linearMeters')}
            value={linearMeters}
            onChange={setLinearMeters}
            step={0.5}
            min={0}
            className={`${colClass} !mb-0`}
          />
        ),
        true
      );

      pushStandard(
        'cubicMeters',
        30,
        'half',
        (colClass) => (
          <NumberField
            key="std-cubicMeters"
            label={`${labelFor('cubicMeters', 'Total de metros cúbicos')}${isRequired('cubicMeters') ? ' *' : ''}`}
            required={isRequired('cubicMeters')}
            value={cubicMeters}
            onChange={setCubicMeters}
            step={0.5}
            min={0}
            className={`${colClass} !mb-0`}
          />
        ),
        true
      );

      pushStandard('equipment', 40, 'full', (colClass) => (
        <div key="std-equipment" className={colClass}>
          <MultiSelectDropdown
            label={`${labelFor('equipment', 'Equipamentos utilizados')}${isRequired('equipment') ? ' *' : ''}`}
            placeholder="Selecionar equipamentos"
            singularNoun="equipamento"
            pluralNoun="equipamentos"
            onClearAll={() => setSelectedEquipment([])}
            testId="sales-equipment-dropdown"
            emptyText="Cadastre equipamentos em Pessoas → Equipe → Equipamentos."
            options={activeEquipment.map((eq) => ({
              id: eq.id,
              label: eq.name,
              subtitle: eq.category || undefined
            }))}
            selectedIds={selectedEquipment.map((e) => e.id || '').filter(Boolean)}
            selectedLabels={selectedEquipment.map((e) => e.name)}
            onToggle={(opt) => {
              const found = activeEquipment.find((e) => e.id === opt.id);
              if (found) toggleEquipmentItem(found);
            }}
          />
        </div>
      ));

      pushStandard('notes', 50, 'full', (colClass) => (
        <div key="std-notes" className={`${colClass} nx-field !mb-0`}>
          <textarea
            rows={3}
            placeholder=" "
            value={notes}
            data-testid="sales-notes-input"
            onChange={(e) => setNotes(e.target.value)}
          />
          <label>{labelFor('notes', 'Observações')}{isRequired('notes') ? ' *' : ''}</label>
        </div>
      ));
    }

    if (tabKey === 'payment') {
      pushStandard('totalAmount', 1, 'full', (colClass) => (
        <div key="std-totalAmount" className={`${colClass} nx-field !mb-0`}>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder=" "
            value={totalAmount}
            data-testid="sales-total-amount-input"
            onChange={(e) => setTotalAmount(formatCurrencyMaskBrl(e.target.value))}
          />
          <label>{labelFor('totalAmount', 'Valor Total (R$)')} *</label>
        </div>
      ));

      pushStandard('professional', 10, 'half', (colClass) => (
        <CustomSelect
          key="std-professional"
          label={`${labelFor('professional', 'Profissional')}${isRequired('professional') ? ' *' : ''}`}
          className={`${colClass} !mb-0`}
          value={professionalId}
          onChange={(val) => {
            setProfessionalId(val);
            const found = activeProfessionals.find((p) => p.id === val);
            setProfessionalName(found ? found.name : '');
          }}
          options={[
            { value: '', label: 'Selecionar profissional...' },
            ...activeProfessionals.map((p) => ({
              value: p.id,
              label: p.role ? `${p.name} (${p.role})` : p.name
            }))
          ]}
        />
      ));

      pushStandard('paymentMethod', 20, 'full', (colClass) => (
        <div key="std-paymentMethod" className={`${colClass} flex items-center gap-3 transition-all`}>
          <CustomSelect
            label={`${labelFor('paymentMethod', 'Forma de pagamento')}${isRequired('paymentMethod') ? ' *' : ''}`}
            testId="sales-payment-method-select"
            className="flex-1 min-w-0 !mb-0"
            value={paymentMethod}
            onChange={(val) => setPaymentMethod(val as PaymentMethodKey)}
            options={paymentSelectOptions}
          />

          {isPixSelected && isEnabled('pixQrCode') && (
            <button
              type="button"
              data-testid="sales-show-pix-qr-btn"
              onClick={() => setPixModalOpen(true)}
              title="Mostrar QR Code e Chave PIX na tela"
              aria-label="Mostrar QR Code e Chave PIX na tela"
              className="h-[52px] w-[52px] md:h-[46px] md:w-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-white dark:bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[var(--nx-text)] inline-flex items-center justify-center shrink-0 transition-all active:scale-95 animate-fade-up shadow-2xs"
            >
              <QrCode className="w-5 h-5" />
            </button>
          )}
        </div>
      ));

      if (!isEnabled('paymentMethod') && isEnabled('pixQrCode')) {
        pushStandard('pixQrCode', 30, 'full', (colClass) => (
          <div key="std-pixQrCode" className={colClass}>
            <button
              type="button"
              data-testid="sales-show-pix-qr-btn"
              onClick={() => setPixModalOpen(true)}
              className="w-full h-11 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
            >
              <QrCode className="w-4 h-4" />
              <span>{labelFor('pixQrCode', 'Mostrar QR Code PIX')}</span>
            </button>
          </div>
        ));
      }

      pushStandard('clientSignature', 40, 'full', (colClass) => (
        <div key="std-clientSignature" className={`${colClass} space-y-2`}>
          <span className="text-xs font-bold text-[var(--nx-text)] block">
            {labelFor('clientSignature', 'Assinatura do contratante')}
            {isRequired('clientSignature') ? ' *' : ''}
          </span>

          {signatureDataUrl || signatureUrl ? (
            <div className="relative p-3.5 rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] bg-white flex items-center justify-center min-h-[112px]">
              <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
                <button
                  type="button"
                  data-testid="sales-open-signature-btn"
                  onClick={() => setSignatureModalOpen(true)}
                  title="Refazer assinatura"
                  aria-label="Refazer assinatura"
                  className="w-8 h-8 rounded-lg border border-zinc-200 bg-white/95 hover:bg-zinc-100 text-zinc-700 inline-flex items-center justify-center transition-colors active:scale-95 shadow-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="sales-remove-signature-btn"
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Remover assinatura?',
                      message: 'Deseja realmente apagar a assinatura capturada deste orçamento?',
                      confirmLabel: 'Remover',
                      variant: 'danger'
                    });
                    if (!ok) return;
                    setSignatureDataUrl('');
                    setSignatureUrl('');
                  }}
                  title="Remover assinatura"
                  aria-label="Remover assinatura"
                  className="w-8 h-8 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center transition-colors active:scale-95 shadow-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <img
                src={signatureDataUrl || signatureUrl}
                alt="Assinatura do contratante"
                className="w-auto max-w-full max-h-24 object-contain mx-auto block"
              />
            </div>
          ) : (
            <button
              type="button"
              data-testid="sales-open-signature-btn"
              onClick={() => setSignatureModalOpen(true)}
              className="w-full h-24 rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] bg-[var(--nx-bg)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors active:scale-[0.99]"
            >
              <PenTool className="w-5 h-5" />
              <span>Toque para coletar assinatura do contratante</span>
            </button>
          )}
        </div>
      ));

      pushStandard('referralSource', 50, 'full', (colClass) => (
        <CustomSelect
          key="std-referralSource"
          label={`${labelFor('referralSource', 'Como você nos encontrou?')}${
            isRequired('referralSource') ? ' *' : ' (opcional)'
          }`}
          testId="sales-referral-select"
          className={`${colClass} !mb-0`}
          value={referralSource}
          onChange={setReferralSource}
          options={referralSelectOptions}
        />
      ));
    }

    const enabledCustom = (cfg.customFields || []).filter(
      (f) => f.tab === tabKey && f.enabled !== false
    );
    enabledCustom.forEach((cf, idx) => {
      const order = typeof cf.order === 'number' ? cf.order : (idx + 1) * 10 + 100;
      const width: SalesFieldWidth =
        cf.width || (cf.type === 'textarea' || cf.type === 'checkbox' ? 'full' : 'half');
      items.push({
        id: `cf-${cf.id}`,
        order,
        seq: seq++,
        width,
        mobileHalf: cf.type === 'number' && width !== 'full',
        render: (colClass) => renderCustomFieldControl(cf, colClass)
      });
    });

    items.sort((a, b) => (a.order !== b.order ? a.order - b.order : a.seq - b.seq));
    if (items.length === 0) return null;
    const balancedClasses = computeBalancedColClasses(items);

    // Pareia campos curtos adjacentes marcados como mobileHalf em 2 colunas (col-span-6) no mobile
    const mobileColClasses = items.map(() => 'col-span-12');
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].mobileHalf && items[i + 1]?.mobileHalf) {
        mobileColClasses[i] = 'col-span-6';
        mobileColClasses[i + 1] = 'col-span-6';
        i += 1;
      }
    }

    return (
      <div className="grid grid-cols-12 gap-2.5 sm:gap-3">
        {items.map((it, idx) => it.render(`${mobileColClasses[idx]} ${balancedClasses[idx]}`))}
      </div>
    );
  }

  const stepBody = (
    <div className="space-y-3">
      {/* ======================================================= */}
      {/* CHIP 1: CLIENTE */}
      {/* ======================================================= */}
      {step === 'client' && (
        <div className="space-y-3 animate-fade-up" data-testid="sales-step-client">
          {renderOrderedStepItems('client')}
        </div>
      )}

      {/* ======================================================= */}
      {/* CHIP 2: SERVIÇO */}
      {/* ======================================================= */}
      {step === 'service' && (
        <div className="space-y-3 animate-fade-up" data-testid="sales-step-service">
          {renderOrderedStepItems('service')}
        </div>
      )}

      {/* ======================================================= */}
      {/* CHIP 3: PAGAMENTO */}
      {/* ======================================================= */}
      {step === 'payment' && (
        <div className="space-y-3 animate-fade-up" data-testid="sales-step-payment">
          {renderOrderedStepItems('payment')}
        </div>
      )}

      {/* ======================================================= */}
      {/* CHIP 4: ANEXOS (com campo de legenda abaixo de cada item) */}
      {/* ======================================================= */}
      {step === 'attachments' && (
        <div className="space-y-3 animate-fade-up" data-testid="sales-step-attachments">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--nx-text)]">
              {labelFor('attachments', 'Anexos')}
              {isRequired('attachments') ? ' *' : ''}
            </span>
          </div>
          {/* Inputs ocultos */}
          <input
            ref={desktopFileRef}
            type="file"
            multiple
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={mobileCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={mobileGalleryRef}
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={mobileDocsRef}
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.xls,.xlsx,.txt"
            className="hidden"
            onChange={(e) => {
              handleFilesSelected(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Ação de Upload: Mobile (Câmera / Galeria / Documentos) vs Desktop */}
          {isMobile ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={uploadingAttachment}
                data-testid="sales-mobile-add-attachment-btn"
                onClick={() => setMobileAttachMenuOpen((v) => !v)}
                className="w-full h-12 rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs font-bold text-[var(--nx-text)] inline-flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                {uploadingAttachment ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>{uploadingAttachment ? 'Enviando anexo...' : 'Adicionar anexo'}</span>
              </button>

              {mobileAttachMenuOpen && (
                <div
                  data-testid="sales-mobile-attach-options"
                  className="grid grid-cols-3 gap-3 animate-fade-up"
                >
                  <button
                    type="button"
                    data-testid="sales-attach-camera-btn"
                    onClick={() => mobileCameraRef.current?.click()}
                    className="h-20 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--nx-text)] active:scale-95"
                  >
                    <Camera className="w-5 h-5 text-[var(--nx-primary)]" />
                    <span>Câmera</span>
                  </button>
                  <button
                    type="button"
                    data-testid="sales-attach-gallery-btn"
                    onClick={() => mobileGalleryRef.current?.click()}
                    className="h-20 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--nx-text)] active:scale-95"
                  >
                    <ImageIcon className="w-5 h-5 text-[var(--nx-primary)]" />
                    <span>Galeria</span>
                  </button>
                  <button
                    type="button"
                    data-testid="sales-attach-docs-btn"
                    onClick={() => mobileDocsRef.current?.click()}
                    className="h-20 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--nx-text)] active:scale-95"
                  >
                    <FileText className="w-5 h-5 text-[var(--nx-primary)]" />
                    <span>Documentos</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingAttachment}
              data-testid="sales-desktop-upload-btn"
              onClick={() => desktopFileRef.current?.click()}
              className="w-full py-6 px-4 rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] bg-[var(--nx-bg)] flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] transition-colors"
            >
              {uploadingAttachment ? (
                <Loader2 className="w-5 h-5 animate-spin text-[var(--nx-primary)]" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
              <span>{uploadingAttachment ? 'Enviando arquivo...' : 'Clique para anexar fotos, imagens ou documentos'}</span>
              <span className="text-[11px] font-normal text-[var(--nx-subtle)]">
                JPG, PNG, WebP, PDF, DOCX, XLSX (máx. 10 MB por arquivo)
              </span>
            </button>
          )}

          {/* Lista de Anexos com campo de LEGENDA abaixo de cada item */}
          {attachments.length === 0 ? (
            <div className="py-6 text-center text-xs text-[var(--nx-subtle)]">
              Nenhum anexo adicionado a este orçamento ainda.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {attachments.map((att, idx) => (
                <SalesAttachmentCard
                  key={att.id}
                  tenantSlug={tenantSlug}
                  attachment={att}
                  preview={attachmentPreviews[att.id]}
                  onPreviewLoaded={handlePreviewLoaded}
                  onCaptionChange={updateAttachmentCaption}
                  onRemove={removeAttachment}
                  onOpenFullscreen={() => setLightboxIndex(idx)}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // =========================================================================
  // ABA / MODAL DE CONFIRMAÇÃO DE PAGAMENTO AO SALVAR E FECHAR
  // =========================================================================
  const paymentConfirmContent = (
    <>
      <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3.5 border-b border-[var(--nx-border)]">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-[var(--nx-text)] tracking-tight">
            Este orçamento já foi pago?
          </h3>
          {(customerName.trim() || formattedTotalSummary) && (
            <p className="text-xs text-[var(--nx-muted)] mt-0.5 truncate">
              {[customerName.trim(), formattedTotalSummary].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => setPaymentConfirmOpen(false)}
          aria-label="Fechar confirmação de pagamento"
          className="w-8 h-8 rounded-full sm:rounded-lg bg-[var(--nx-surface-alt)] sm:bg-transparent flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-5 space-y-3">
        {!hasEssentialData && (
          <div
            data-testid="sales-confirm-missing-essential"
            className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] flex items-start justify-between gap-2.5"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-[11.5px] leading-relaxed text-[var(--nx-text)]">
                <span className="font-semibold">Dados essenciais pendentes:</span>{' '}
                {missingEssentialItems.map((m) => m.label).join(', ')}. Sem eles, o orçamento fica como{' '}
                <span className="font-semibold">Rascunho</span>.
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPaymentConfirmOpen(false);
                if (missingEssentialItems[0]?.step) {
                  setStep(missingEssentialItems[0].step);
                }
              }}
              className="text-[11px] font-bold text-[var(--nx-text)] underline underline-offset-2 shrink-0 pt-0.5 hover:opacity-80"
            >
              Preencher
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={saving || !hasEssentialData}
          data-testid="sales-confirm-paid-yes"
          onClick={() => handleSubmit(false, 'FINALIZED')}
          className={`w-full p-3.5 rounded-xl border text-left flex items-center gap-3 transition-all active:scale-[0.99] ${
            hasEssentialData
              ? 'bg-[#0A0A0B] text-white border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] hover:opacity-95 shadow-sm'
              : 'bg-[var(--nx-surface-alt)] text-[var(--nx-subtle)] border-[var(--nx-border)] opacity-55 cursor-not-allowed'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              hasEssentialData
                ? 'bg-[#D4FF00]/15 text-[#D4FF00] dark:bg-black/15 dark:text-[#0A0A0B]'
                : 'bg-[var(--nx-bg)] text-[var(--nx-subtle)]'
            }`}
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-5 h-5" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold leading-tight">Sim, já foi pago</div>
            <div
              className={`text-[11.5px] mt-0.5 leading-tight ${
                hasEssentialData
                  ? 'text-white/75 dark:text-[#0A0A0B]/75'
                  : 'text-[var(--nx-subtle)]'
              }`}
            >
              {hasEssentialData
                ? 'Salvar com status Finalizado'
                : 'Preencha os dados essenciais para finalizar'}
            </div>
          </div>
        </button>

        <button
          type="button"
          disabled={saving}
          data-testid="sales-confirm-paid-no"
          onClick={() => handleSubmit(!hasEssentialData, hasEssentialData ? 'IN_PROGRESS' : 'DRAFT')}
          className="w-full p-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-left flex items-center gap-3 transition-all active:scale-[0.99] disabled:opacity-50"
        >
          <span className="w-9 h-9 rounded-lg bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Clock className="w-4 h-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[var(--nx-text)] leading-tight">
              Não, ainda não
            </div>
            <div className="text-[11.5px] text-[var(--nx-muted)] mt-0.5 leading-tight">
              {hasEssentialData
                ? 'Salvar com status Em andamento'
                : 'Salvar como Rascunho (faltam dados essenciais)'}
            </div>
          </div>
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={() => setPaymentConfirmOpen(false)}
          className="w-full h-10 rounded-xl text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
        >
          Voltar ao orçamento
        </button>
      </div>
    </>
  );

  const paymentConfirmLayer = paymentConfirmOpen ? (
    isMobile ? (
      <div
        className="fixed inset-0 z-[9998] flex flex-col justify-end"
        data-testid="sales-payment-confirm-sheet"
      >
        <div
          className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
          onClick={() => !saving && setPaymentConfirmOpen(false)}
        />
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar pagamento do orçamento"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
          drag="y"
          dragControls={paySheetDragControls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.06, bottom: 0.42 }}
          onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
            if (!saving && (info.offset.y > 70 || info.velocity.y > 300)) {
              setPaymentConfirmOpen(false);
            }
          }}
          className="relative z-10 w-full rounded-t-[24px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-16px_44px_rgba(0,0,0,0.38)] overflow-hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div
            onPointerDown={(e) => paySheetDragControls.start(e)}
            className="pt-3 pb-1 flex justify-center touch-none cursor-grab active:cursor-grabbing"
          >
            <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
          </div>
          {paymentConfirmContent}
        </motion.div>
      </div>
    ) : (
      <div
        className="fixed inset-0 z-[9998] bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        data-testid="sales-payment-confirm-modal"
        onClick={(e) => {
          if (e.target === e.currentTarget && !saving) setPaymentConfirmOpen(false);
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar pagamento do orçamento"
          className="w-full max-w-[420px] rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden animate-fade-up"
        >
          {paymentConfirmContent}
        </div>
      </div>
    )
  ) : null;

  // =========================================================================
  // RENDER MOBILE: TELA CHEIA (FULLSCREEN) + BARRA DE PROGRESSÃO NO TOPO
  // =========================================================================
  if (isMobile) {
    return createPortal(
      <>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Formulário de Orçamento"
          data-testid="sales-mobile-fullscreen-modal"
          className="fixed inset-0 z-[9990] bg-[var(--nx-bg)] flex flex-col"
        >
          {/* Header + Barra de progressão no topo */}
          <div className="bg-[var(--nx-surface)] border-b border-[var(--nx-border)] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 shrink-0 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                  {editingQuote ? `Orçamento ${String(editingQuote.code || '').replace(/^#/, '')}` : 'Novo Orçamento'} · Etapa {currentStepIdx + 1} de {visibleSteps.length}
                </div>
                <h2 className="text-base font-bold text-[var(--nx-text)] truncate">
                  {visibleSteps[currentStepIdx]?.label}
                </h2>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setPaymentConfirmOpen(true)}
                  data-testid="sales-mobile-top-save-btn"
                  aria-label="Salvar orçamento"
                  title="Salvar orçamento"
                  className="w-9 h-9 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] flex items-center justify-center text-[var(--nx-text)] disabled:opacity-50 active:scale-95 transition-all"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fechar orçamento"
                  className="w-9 h-9 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] flex items-center justify-center text-[var(--nx-text)] active:scale-95 transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Barra de progressão contínua */}
            <div
              data-testid="sales-mobile-progress-bar"
              className="h-1.5 w-full rounded-full bg-[var(--nx-surface-alt)] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-[#0A0A0B] dark:bg-[#D4FF00] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Etapas clicáveis rápidas */}
            <div className="grid grid-cols-4 gap-1">
              {visibleSteps.map((s, i) => {
                const active = s.key === step;
                const done = i < currentStepIdx;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setStep(s.key)}
                    className={`py-1 rounded-lg text-[11px] font-semibold text-center truncate transition-colors ${
                      active
                        ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                        : done
                        ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                        : 'text-[var(--nx-subtle)]'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conteúdo rolável (sempre visível; busca de clientes/WhatsApp abre como gaveta overlay sem tomar a tela inteira) */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain nx-sheet-scroll px-4 py-4">
            {stepBody}
          </div>

          {/* Gaveta Mobile Compacta (Bottom Sheet) para Clientes / WhatsApp */}
          {sidePanel !== 'none' && (
            <div
              className="fixed inset-0 z-[9995] flex flex-col justify-end"
              data-testid="sales-mobile-side-sheet"
            >
              <div
                className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                onClick={() => setSidePanel('none')}
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
                drag="y"
                dragControls={sideSheetDragControls}
                dragListener={false}
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={{ top: 0.06, bottom: 0.42 }}
                onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
                  if (info.offset.y > 75 || info.velocity.y > 320) setSidePanel('none');
                }}
                className="relative z-10 w-full h-[76svh] max-h-[82svh] rounded-t-[24px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-16px_44px_rgba(0,0,0,0.35)] flex flex-col overflow-hidden"
              >
                <div
                  onPointerDown={(e) => sideSheetDragControls.start(e)}
                  data-testid="sales-mobile-side-sheet-handle"
                  className="pt-3 pb-1 flex justify-center shrink-0 touch-none cursor-grab active:cursor-grabbing"
                >
                  <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
                </div>
                {sidePanel === 'clients' ? (
                  <RegisteredClientsSidePanel
                    bare
                    hideMobileHandle
                    isOpen={sidePanel === 'clients'}
                    clients={clients}
                    whatsappContacts={whatsappContacts}
                    selectedClientName={customerName}
                    onSelect={applyRegisteredClient}
                    onClose={() => setSidePanel('none')}
                  />
                ) : (
                  <WhatsAppContactsSidePanel
                    bare
                    hideMobileHandle
                    isOpen={sidePanel === 'contacts'}
                    contacts={whatsappContacts}
                    selectedPhone={customerPhone}
                    onSelect={(c) => {
                      setCustomerPhone(c.phone || '');
                      if (!customerName.trim() && (c.name || c.pushName)) {
                        setCustomerName(c.name || c.pushName || '');
                      }
                      setSidePanel('none');
                    }}
                    onClose={() => setSidePanel('none')}
                  />
                )}
              </motion.div>
            </div>
          )}

          {/* Rodapé fixo mobile: 2 botões de largura igual (Voltar/Rascunho | Avançar/Salvar) */}
          <div className="bg-[var(--nx-surface)] border-t border-[var(--nx-border)] px-4 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] flex items-center gap-2.5 shrink-0">
            {currentStepIdx > 0 ? (
              <button
                type="button"
                onClick={() => setStep(visibleSteps[currentStepIdx - 1].key)}
                className="h-11 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 flex-1 active:scale-[0.98] transition-all"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Voltar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSubmit(true)}
                className="h-11 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-muted)] inline-flex items-center justify-center flex-1 active:scale-[0.98] transition-all"
              >
                Rascunho
              </button>
            )}

            {currentStepIdx < visibleSteps.length - 1 ? (
              <button
                type="button"
                data-testid="sales-mobile-next-btn"
                onClick={() => setStep(visibleSteps[currentStepIdx + 1].key)}
                className="nx-btn-primary h-11 px-4 text-xs flex-1 justify-center"
              >
                <span>Avançar</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                data-testid="sales-save-btn"
                onClick={() => setPaymentConfirmOpen(true)}
                className="nx-btn-primary h-11 px-4 text-xs flex-1 justify-center"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
                <span>{saving ? 'Salvando...' : 'Salvar e fechar'}</span>
              </button>
            )}
          </div>
        </div>

        {paymentConfirmLayer}

        <PixQrCodeModal
          open={pixModalOpen}
          onClose={() => setPixModalOpen(false)}
          tenantSlug={tenantSlug}
          amount={parsedAmountNum}
          code={editingQuote?.code}
          onNotify={onNotify}
        />
        <SignaturePadModal
          open={signatureModalOpen}
          onClose={() => setSignatureModalOpen(false)}
          onConfirm={(png) => {
            setSignatureDataUrl(png);
            setSignatureModalOpen(false);
            onNotify('Assinatura do contratante capturada!');
          }}
        />
        {lightboxIndex !== null && attachments[lightboxIndex] && (
          <SalesAttachmentLightboxModal
            tenantSlug={tenantSlug}
            attachments={attachments}
            activeIndex={lightboxIndex}
            previews={attachmentPreviews}
            onPreviewLoaded={handlePreviewLoaded}
            onChangeIndex={setLightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}
      </>,
      document.body
    );
  }

  // =========================================================================
  // RENDER DESKTOP: MODAL COM 4 CHIPS/ABAS + GAVETA LATERAL ACOPLADA
  // =========================================================================
  return createPortal(
    <>
      <div
        className="nx-modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="nx-modal-box"
          role="dialog"
          aria-modal="true"
          aria-label="Formulário de Orçamento"
          data-testid="sales-desktop-modal"
        >
          <div className="nx-modal-main nx-modal-main--wide !max-w-[780px] p-5 sm:p-6 flex flex-col max-h-[90dvh]">
            {/* Cabeçalho */}
            <div className="flex items-center justify-between gap-3 mb-4 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight">
                  {editingQuote ? `Editar Venda ${String(editingQuote.code || '').replace(/^#/, '')}` : 'Novo Orçamento / Venda'}
                </h2>
                <p className="text-[11px] text-[var(--nx-muted)]">
                  Preencha as etapas abaixo. Sem valor total ou campos obrigatórios, salva automaticamente como Rascunho.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Chips / Abas no topo: Cliente | Serviço | Pagamento | Anexos */}
            <div className="flex items-center gap-2 pb-3.5 mb-4 border-b border-[var(--nx-border)] overflow-x-auto no-scrollbar shrink-0">
              {visibleSteps.map((s) => {
                const Icon = s.icon;
                const active = step === s.key;
                const badgeCount =
                  s.key === 'service' && selectedServices.length > 0
                    ? selectedServices.length
                    : s.key === 'attachments' && attachments.length > 0
                    ? attachments.length
                    : null;

                return (
                  <button
                    key={s.key}
                    type="button"
                    data-testid={`sales-chip-${s.key}`}
                    onClick={() => setStep(s.key)}
                    className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-full text-xs font-semibold leading-none border transition-all shrink-0 ${
                      active
                        ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                        : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{s.label}</span>
                    {badgeCount !== null && (
                      <span
                        className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full text-[10px] tabular-data ${
                          active
                            ? 'bg-white/15 text-current dark:bg-black/15'
                            : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Conteúdo do chip ativo com transição suave de altura */}
            <div className="overflow-y-auto nx-sheet-scroll flex-1 pr-1">
              <SmoothHeightContainer>{stepBody}</SmoothHeightContainer>
            </div>

            {/* Rodapé do Modal Desktop */}
            <div className="pt-4 mt-4 border-t border-[var(--nx-border)] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                {editingQuote && (
                  <CustomSelect
                    variant="compact"
                    value={status}
                    onChange={(v) => setStatus(v as QuoteStatusKey)}
                    options={[
                      { value: 'IN_PROGRESS', label: 'Status: Em andamento' },
                      { value: 'FINALIZED', label: 'Status: Finalizado' },
                      { value: 'DRAFT', label: 'Status: Rascunho' }
                    ]}
                    buttonClassName="h-9 bg-[var(--nx-bg)] text-xs"
                  />
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  data-testid="sales-save-btn"
                  onClick={() => setPaymentConfirmOpen(true)}
                  className="nx-btn-primary h-10 px-5 text-xs"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  <span>{saving ? 'Salvando...' : editingQuote ? 'Salvar alterações' : 'Salvar Orçamento'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Gaveta Lateral Acoplada: Clientes Cadastrados ou Contatos WhatsApp (classe oficial .nx-modal-side-panel) */}
          <div className={`nx-modal-side-panel ${sidePanel !== 'none' ? 'open' : ''}`}>
            {sidePanel === 'clients' && (
              <RegisteredClientsSidePanel
                bare
                isOpen={sidePanel === 'clients'}
                clients={clients}
                whatsappContacts={whatsappContacts}
                selectedClientName={customerName}
                onSelect={applyRegisteredClient}
                onClose={() => setSidePanel('none')}
              />
            )}
            {sidePanel === 'contacts' && (
              <WhatsAppContactsSidePanel
                bare
                isOpen={sidePanel === 'contacts'}
                contacts={whatsappContacts}
                selectedPhone={customerPhone}
                onSelect={(c) => {
                  setCustomerPhone(c.phone || '');
                  if (!customerName.trim() && (c.name || c.pushName)) {
                    setCustomerName(c.name || c.pushName || '');
                  }
                  setSidePanel('none');
                }}
                onClose={() => setSidePanel('none')}
              />
            )}
          </div>
        </div>
      </div>

      {paymentConfirmLayer}

      <PixQrCodeModal
        open={pixModalOpen}
        onClose={() => setPixModalOpen(false)}
        tenantSlug={tenantSlug}
        amount={parsedAmountNum}
        code={editingQuote?.code}
        onNotify={onNotify}
      />
      <SignaturePadModal
        open={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onConfirm={(png) => {
          setSignatureDataUrl(png);
          setSignatureModalOpen(false);
          onNotify('Assinatura do contratante capturada!');
        }}
      />
      {lightboxIndex !== null && attachments[lightboxIndex] && (
        <SalesAttachmentLightboxModal
          tenantSlug={tenantSlug}
          attachments={attachments}
          activeIndex={lightboxIndex}
          previews={attachmentPreviews}
          onPreviewLoaded={handlePreviewLoaded}
          onChangeIndex={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </>,
    document.body
  );
};
