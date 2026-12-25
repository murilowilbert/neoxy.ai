import React, { useState, useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import {
  LayoutDashboard,
  Package,
  Scissors,
  Calendar,
  FileText,
  CircleDollarSign,
  MessageSquare,
  Settings,
  Lock,
  LogOut,
  Plus,
  Trash2,
  Edit3,
  Send,
  RefreshCw,
  PauseCircle,
  PlayCircle,
  Search,
  Filter,
  X,
  FileDown,
  Mail,
  QrCode,
  Clock,
  AlertCircle,
  Printer,
  Users,
  Repeat,
  ClipboardList,
  Bell,
  LayoutGrid,
  Grid3X3,
  List,
  Upload,
  Video,
  Image as ImageIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Power,
  FlaskConical,
  ChevronRight,
  Tag,
  Radio,
  Mic,
  MapPin,
  ThumbsUp,
  Check,
  PhoneOff,
  Eye,
  MessageCircle,
  Building2,
  SlidersHorizontal,
  Globe,
  Store,
  Wrench,
  Radar
} from 'lucide-react';
import { apiFetch, apiDownloadBlob, getToken, setToken } from '../lib/api';
import {
  DEFAULT_PROFESSIONAL_SCOPES,
  hasProfessionalScope,
  normalizeProfessionalScopes,
  PROFESSIONAL_SCOPE_OPTIONS,
  type ProfessionalScopeKey
} from '../lib/professionalScopes';
import MobileBottomDock, { MobileSubTabStrip } from '../components/mobile/MobileBottomDock';
import ThemeToggle from '../components/ThemeToggle';
import LanguageToggle from '../components/LanguageToggle';
import NotificationsPopover from '../components/NotificationsPopover';
import GlobalSearchPopover, { SearchableItem } from '../components/GlobalSearchPopover';
import { MediaFieldBox } from '../components/MediaFieldBox';
import { EmailAutocompleteField } from '../components/EmailAutocompleteField';
import NeoxyLogo from '../components/NeoxyLogo';
import { OverviewAnalyticsPanel, TenantAnalytics } from '../components/dashboard/OverviewAnalyticsPanel';
import { WhatsAppContactsTab, WhatsAppContactItem } from '../components/dashboard/WhatsAppContactsTab';
import { PromotionsTab, PromotionItem } from '../components/dashboard/PromotionsTab';
import {
  QuickRepliesTab,
  FollowUpRadarTab,
  QuickReplyItem,
  RadarItem
} from '../components/dashboard/QuickRepliesAndRadarTab';
import { CompanyHoursTab } from '../components/dashboard/CompanyHoursTab';
import { WhatsAppInboxTab } from '../components/dashboard/WhatsAppInboxTab';
import {
  WhatsAppSyncTab,
  WhatsAppSyncStatus,
  WhatsAppSyncPreferences
} from '../components/dashboard/WhatsAppSyncTab';
import { DemandInsightsTab } from '../components/dashboard/DemandInsightsTab';
import { AgendaViewTab, AgendaFeaturesConfig } from '../components/dashboard/AgendaViewTab';
import { ClientsTab, ClientItem, ClientOpenRequest } from '../components/dashboard/ClientsTab';
import { BillingTab } from '../components/dashboard/BillingTab';
import { SalesTab } from '../components/dashboard/SalesTab';
import { ProspectingTab } from '../components/dashboard/prospecting/ProspectingTab';
import { SuperAdminConsole } from '../components/dashboard/superadmin/SuperAdminConsole';
import { SalesFormConfigModal } from '../components/dashboard/sales/SalesFormConfigModal';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  EquipmentItem,
  SalesQuoteConfig,
  SalesQuoteItem
} from '../components/dashboard/sales/types';
import { CnpjLookupField } from '../components/CnpjLookupField';
import { WebLinksTab } from '../components/dashboard/WebLinksTab';
import { FeatureMotionTooltip, FeatureDemoId } from '../components/FeatureMotionTooltip';
import {
  CompactNumberInput,
  formatCurrencyFromNumberBrl,
  NumberField,
  parseDecimalNumber
} from '../components/NumberField';
import { DASHBOARD_SORT_OPTIONS, NeoSortButton } from '../components/NeoToolbarControls';
import JellyRadio from '../components/reactbits/JellyRadio';
import { CustomSelect } from '../components/CustomSelect';
import { CustomDatePicker } from '../components/CustomDatePicker';
import { CustomTimePicker } from '../components/CustomTimePicker';
import {
  WhatsAppContactsSidePanel,
  WhatsAppPickerButton
} from '../components/WhatsAppContactPickerPopover';
import { RegisteredClientsSidePanel } from '../components/RegisteredClientsSidePanel';
import { CardGridSkeleton, TableSkeleton, ChatReplySkeleton } from '../components/Skeleton';

interface DashboardPageProps {
  user: any;
  tenants: any[];
  onLogout: () => void;
  onRefreshSession: () => Promise<void>;
}

interface InstructionTemplate {
  id: string;
  name: string;
  instruction: string;
}

interface ServiceVariant {
  label: string;
  durationMinutes: number;
  price: number;
}

const DEFAULT_SERVICE_TEMPLATES: InstructionTemplate[] = [];

const DEFAULT_CHECKIN_ITEMS: string[] = [
  'Endereço e acesso confirmados',
  'Cliente confirmado via WhatsApp',
  'Equipe e materiais conferidos',
  'Atendimento concluído'
];

const OS_STAGES = [
  { key: 'CONFIRMED', step: 1, label: 'Agendado', shortLabel: '1. Agendado' },
  { key: 'IN_PROGRESS', step: 2, label: 'Em Execução', shortLabel: '2. Execução' },
  { key: 'READY_FOR_PICKUP', step: 3, label: 'Pronto p/ Retirada', shortLabel: '3. Pronto' },
  { key: 'COMPLETED', step: 4, label: 'Finalizado', shortLabel: '4. Entregue' }
];

function getTenantSettingsObj(t: any): Record<string, any> {
  if (!t) return {};
  if (t.parsedSettings && typeof t.parsedSettings === 'object' && !Array.isArray(t.parsedSettings)) {
    return t.parsedSettings;
  }
  if (typeof t.settings === 'string') {
    try {
      const parsed = JSON.parse(t.settings);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (t.settings && typeof t.settings === 'object' && !Array.isArray(t.settings)) {
    return t.settings;
  }
  return {};
}

const ADMIN_WHATSAPP_CAPABILITY_ITEMS = [
  { key: 'whatsappEnabled', label: 'WhatsApp IA Ativo', desc: 'Atendimento automático no chip' },
  { key: 'audioUnderstanding', label: 'Áudio / Voz', desc: 'Transcrição e compreensão Gemini' },
  { key: 'visionPhotos', label: 'Visão de Fotos', desc: 'Leitura de imagens enviadas' },
  { key: 'pdfReading', label: 'Leitura PDF / PIX', desc: 'Boletos, NFs e comprovantes' },
  { key: 'antiBan', label: 'Ritmo Anti-Ban', desc: 'Delays e throttle por minuto' },
  { key: 'quotedReplies', label: 'Citação (Quote)', desc: 'Responde citando a mensagem' },
  { key: 'reactions', label: 'Reações Emoji', desc: 'Joinha/coração automático' },
  { key: 'locationPin', label: 'Pin Mapa & vCard', desc: 'Localização nativa e contato' },
  { key: 'polls', label: 'Enquetes Nativas', desc: 'Triagem clicável no WhatsApp' },
  { key: 'postServiceReview', label: 'Avaliação Pós-Venda', desc: 'Google Meu Negócio ou CSAT' },
  { key: 'sentimentAlert', label: 'Alerta Sentimento', desc: 'Aviso vermelho p/ urgência' },
  { key: 'quickReplies', label: 'Respostas Rápidas', desc: 'Gatilhos por palavras-chave' },
  { key: 'catalogMediaSend', label: 'Mídia de Catálogo', desc: 'Envia fotos/vídeos {{COD}}' }
] as const;

const EMPTY_EXPANDED_MENUS = {
  whatsapp: false,
  catalog: false,
  services: false,
  sales: false,
  people: false,
  web: false,
  profile: false
} as const;

type SidebarGroupKey = keyof typeof EMPTY_EXPANDED_MENUS;

export const DashboardPage: React.FC<DashboardPageProps> = ({
  user,
  tenants,
  onLogout,
  onRefreshSession
}) => {
  const initialTenant =
    tenants.find((t) => t.businessType === 'SERVICES') || tenants[0] || null;

  const [selectedTenant, setSelectedTenant] = useState<any>(initialTenant);
  const selectedTenantRef = useRef<any>(selectedTenant);
  selectedTenantRef.current = selectedTenant;
  const onRefreshSessionRef = useRef(onRefreshSession);
  onRefreshSessionRef.current = onRefreshSession;
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [collapsedFlyout, setCollapsedFlyout] = useState<{
    group: 'whatsapp' | 'catalog' | 'services' | 'sales' | 'people' | 'web' | 'profile';
    top: number;
    left: number;
  } | null>(null);
  const [prospectingTick, setProspectingTick] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [stockActionsSheetOpen, setStockActionsSheetOpen] = useState(false);
  const [aiTestPickerOpen, setAiTestPickerOpen] = useState(false);
  const [testPhoneInput, setTestPhoneInput] = useState('');

  // Dados dos módulos
  const [metrics, setMetrics] = useState<any>(null);
  const [catalog, setCatalog] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [professionals, setProfessionals] = useState<any[]>([]);
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [salesQuotes, setSalesQuotes] = useState<SalesQuoteItem[]>([]);
  const [salesConfig, setSalesConfig] = useState<SalesQuoteConfig>(DEFAULT_SALES_QUOTE_CONFIG);
  const [teamSubTab, setTeamSubTab] = useState<'professionals' | 'equipment'>('professionals');
  const [adminSalesConfigTenant, setAdminSalesConfigTenant] = useState<any | null>(null);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [agendaFeatures, setAgendaFeatures] = useState<AgendaFeaturesConfig>({
    manualAgenda: true,
    autoConfirmation: true,
    clientSelfBooking: false,
    whatsappCommand: true,
    confirmationLeadHours: 24,
    almostFullThresholdPct: 80
  });
  const [apptAvailability, setApptAvailability] = useState<any | null>(null);
  const [apptAvailabilityLoading, setApptAvailabilityLoading] = useState(false);
  const [contactPickerQuery, setContactPickerQuery] = useState('');
  const [savingAgendaAdminSlug, setSavingAgendaAdminSlug] = useState<string | null>(null);
  const [savingWaCapsAdminSlug, setSavingWaCapsAdminSlug] = useState<string | null>(null);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [documents, setDocuments] = useState<any[]>([]);
  const [inboxSessions, setInboxSessions] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<TenantAnalytics | null>(null);
  const [contacts, setContacts] = useState<WhatsAppContactItem[]>([]);
  const [promotions, setPromotions] = useState<PromotionItem[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>([]);
  const [radarItems, setRadarItems] = useState<RadarItem[]>([]);
  const [whatsappSyncStatus, setWhatsappSyncStatus] = useState<WhatsAppSyncStatus | null>(null);
  const [expandedMenus, setExpandedMenus] = useState<Record<SidebarGroupKey, boolean>>({
    ...EMPTY_EXPANDED_MENUS
  });
  const [activePromotionsGroup, setActivePromotionsGroup] = useState<'catalog' | 'services'>('catalog');
  const [simPhone, setSimPhone] = useState('5551988887777');
  const [inboxReplyDrafts, setInboxReplyDrafts] = useState<Record<string, string>>({});
  const [sendingInboxPhone, setSendingInboxPhone] = useState<string | null>(null);
  const [highlightedPhone, setHighlightedPhone] = useState<string | null>(null);

  // Busca, Filtro e Ordenação (Padrão MedPet)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchExpanded, setSearchExpanded] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const [filterBy, setFilterBy] = useState<string>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const filterWrapRef = useRef<HTMLDivElement>(null);

  const [sortBy, setSortBy] = useState<'recent' | 'alpha-asc' | 'alpha-desc' | 'price-desc'>('recent');
  const [sortOpen, setSortOpen] = useState(false);

  // Templates de Observações (Pílulas + Gaveta Lateral — vazio por padrão para todas as empresas)
  const [templates, setTemplates] = useState<InstructionTemplate[]>(() => {
    try {
      const saved = localStorage.getItem('neoxy_obs_templates_v2');
      return saved ? JSON.parse(saved) : DEFAULT_SERVICE_TEMPLATES;
    } catch {
      return DEFAULT_SERVICE_TEMPLATES;
    }
  });

  // Modal de Serviço (Criar / Editar + Variações por Porte + Ciclo de Retorno + Gaveta Lateral)
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<any | null>(null);
  const [srvForm, setSrvForm] = useState<{
    sku: string;
    name: string;
    unit: string;
    brand: string;
    category: string;
    durationMinutes: string;
    price: string;
    returnCycleDays: string;
    imageUrl: string;
    videoUrl: string;
    mediaGallery: string[];
    description: string;
    variants: ServiceVariant[];
    availableLocationIds: string[];
  }>({
    sku: '',
    name: '',
    unit: 'serviço',
    brand: '',
    category: 'Serviços',
    durationMinutes: '60',
    price: '',
    returnCycleDays: '',
    imageUrl: '',
    videoUrl: '',
    mediaGallery: [],
    description: '',
    variants: [],
    availableLocationIds: []
  });
  const [srvSidePanelOpen, setSrvSidePanelOpen] = useState(false);

  // Modal de Profissional / Recurso e Comissões
  const [profModalOpen, setProfModalOpen] = useState(false);
  const [editingProf, setEditingProf] = useState<any | null>(null);
  const [profForm, setProfForm] = useState<{
    name: string;
    role: string;
    specialty: string;
    commissionPct: string;
    phone: string;
    availableScopes: ProfessionalScopeKey[];
  }>({
    name: '',
    role: 'Especialista / Profissional',
    specialty: '',
    commissionPct: '25',
    phone: '',
    availableScopes: [...DEFAULT_PROFESSIONAL_SCOPES]
  });

  // Modal de Equipamento (Equipe -> Equipamentos)
  const [equipModalOpen, setEquipModalOpen] = useState(false);
  const [editingEquip, setEditingEquip] = useState<EquipmentItem | null>(null);
  const [equipForm, setEquipForm] = useState({
    name: '',
    category: '',
    notes: ''
  });

  // Modal de Agendamento / Ordem de Serviço (Criar / Editar + Porte + Profissional + Checklist + Gaveta Lateral)
  const [apptModalOpen, setApptModalOpen] = useState(false);
  const [editingAppt, setEditingAppt] = useState<any | null>(null);
  const [apptForm, setApptForm] = useState<{
    title: string;
    address: string;
    customerName: string;
    customerPhone: string;
    customerDocument: string;
    clientId: string;
    serviceId: string;
    professionalId: string;
    variantLabel: string;
    agreedPrice: string;
    agreedDuration: string;
    scheduledAt: string;
    status: string;
    notes: string;
    checkinChecklist: string[];
    sendConfirmationNow: boolean;
  }>({
    title: '',
    address: '',
    customerName: '',
    customerPhone: '',
    customerDocument: '',
    clientId: '',
    serviceId: '',
    professionalId: '',
    variantLabel: '',
    agreedPrice: '',
    agreedDuration: '60',
    scheduledAt: '',
    status: 'CONFIRMED',
    notes: '',
    checkinChecklist: [],
    sendConfirmationNow: false
  });
  const [customChecklistInput, setCustomChecklistInput] = useState('');
  const [apptSidePanelMode, setApptSidePanelMode] = useState<'none' | 'models' | 'contacts' | 'clients'>('none');
  const [apptRenderedSidePanel, setApptRenderedSidePanel] = useState<'models' | 'contacts' | 'clients'>('clients');

  function setApptSidePanel(next: 'none' | 'models' | 'contacts' | 'clients') {
    if (next !== 'none') setApptRenderedSidePanel(next);
    setApptSidePanelMode(next);
  }

  // Estado compartilhado da Gaveta Lateral de Templates
  const [templateSearch, setTemplateSearch] = useState('');
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [newTemplateTitle, setNewTemplateTitle] = useState('');
  const [newTemplateText, setNewTemplateText] = useState('');

  // Modal de Voucher / Ordem de Serviço PDF e Validador QR
  const [voucherAppt, setVoucherAppt] = useState<any | null>(null);
  const [voucherPdfLoading, setVoucherPdfLoading] = useState(false);
  const [validatorInput, setValidatorInput] = useState('');
  const [validatorError, setValidatorError] = useState<string | null>(null);

  // Modal de Disparo por E-mail / WhatsApp com Autocomplete
  const [notifyAppt, setNotifyAppt] = useState<any | null>(null);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notifySent, setNotifySent] = useState(false);

  // Modal de Confirmação de Exclusão
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'service' | 'appointment' | 'professional' | 'equipment' | 'catalog' | 'document';
    item: any;
  } | null>(null);

  // Visualização Lista / Grade / Grade Compacta (5 ou 6 por linha) para Produtos e Serviços
  const [catalogViewMode, setCatalogViewMode] = useState<'list' | 'grid' | 'compact'>('grid');
  const [serviceViewMode, setServiceViewMode] = useState<'grid' | 'list' | 'compact'>('grid');

  // Formulários de Catálogo (Criar / Editar com todas características opcionais)
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatalog, setEditingCatalog] = useState<any | null>(null);
  const [newCatalog, setNewCatalog] = useState({
    code: '',
    ean: '',
    name: '',
    unit: 'un',
    brand: '',
    category: 'Insumos & Produtos',
    price: '',
    stockQty: '',
    weightKg: '',
    lengthCm: '',
    widthCm: '',
    heightCm: '',
    imageUrl: '',
    videoUrl: '',
    mediaGallery: [] as string[],
    description: '',
    availableLocationIds: [] as string[]
  });

  // Upload de Planilha de Estoque (CSV / XLSX)
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [importResult, setImportResult] = useState<any | null>(null);

  // Sincronização de Preços / API PDV Externo
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [pdvProviderUrl, setPdvProviderUrl] = useState('');
  const [pdvApiKey, setPdvApiKey] = useState('');
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncResult, setSyncResult] = useState<any | null>(null);

  const [clientOpenRequest, setClientOpenRequest] = useState<ClientOpenRequest | null>(null);

  // Configurações do Estabelecimento & IA
  const [attendantName, setAttendantName] = useState('');
  const [tone, setTone] = useState('');
  const [deliveryPolicy, setDeliveryPolicy] = useState('');
  const [paymentMethods, setPaymentMethods] = useState('');
  const [simMessage, setSimMessage] = useState('');
  const [simImage, setSimImage] = useState<string | null>(null);
  const [simAudio, setSimAudio] = useState<string | null>(null);
  const [simAudioName, setSimAudioName] = useState<string>('');
  const [simDocument, setSimDocument] = useState<{ base64: string; fileName: string; mimeType: string } | null>(null);
  const [simResult, setSimResult] = useState<any>(null);
  const [simLoading, setSimLoading] = useState(false);

  const [botFeatures, setBotFeatures] = useState({
    aiMasterEnabled: true,
    testModeEnabled: false,
    testModePhone: '',
    testModeContactName: '',
    audioUnderstandingEnabled: true,
    pdfReadingEnabled: true,
    antiBanEnabled: true,
    quotedRepliesEnabled: true,
    reactionsEnabled: true,
    locationPinEnabled: true,
    sentimentAlertEnabled: true,
    reviewMode: 'google_review' as 'google_review' | 'poll_csat' | 'both'
  });
  const [savingBotFeatures, setSavingBotFeatures] = useState(false);

  // Carrossel da Tela de Login (Super Admin)
  const [authSlides, setAuthSlides] = useState<any[]>([]);
  const [newSlide, setNewSlide] = useState({
    title: '',
    subtitle: '',
    badge: 'Destaque',
    imageUrl: ''
  });

  const notifyEmailId = useId();

  async function loadAuthSlides() {
    if (user.role !== 'SUPER_ADMIN') return;
    try {
      const res = await apiFetch('/api/admin/auth-slides');
      setAuthSlides(res.slides || []);
    } catch {}
  }

  async function handleSaveAuthSlide(e: React.FormEvent) {
    e.preventDefault();
    if (!newSlide.title.trim() || !newSlide.imageUrl.trim()) return;
    try {
      await apiFetch('/api/admin/auth-slides', {
        method: 'POST',
        body: JSON.stringify({
          ...newSlide,
          sortOrder: authSlides.length + 1
        })
      });
      setNewSlide({ title: '', subtitle: '', badge: 'Destaque', imageUrl: '' });
      showToast('Banner adicionado ao carrossel de login.');
      loadAuthSlides();
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleDeleteAuthSlide(slideId: string) {
    try {
      await apiFetch(`/api/admin/auth-slides/${slideId}`, { method: 'DELETE' });
      showToast('Banner removido do carrossel.');
      loadAuthSlides();
    } catch (err: any) {
      showToast(err.message);
    }
  }

  useEffect(() => {
    if (user.role === 'SUPER_ADMIN') {
      loadAuthSlides();
    }
  }, [user.role]);

  useEffect(() => {
    if (tenants.length > 0 && !selectedTenant) {
      setSelectedTenant(tenants.find((t) => t.businessType === 'SERVICES') || tenants[0]);
    } else if (selectedTenant) {
      const updated = tenants.find((t) => t.slug === selectedTenant.slug);
      if (updated) setSelectedTenant(updated);
    }
  }, [tenants]);

  useEffect(() => {
    if (selectedTenant) {
      loadTenantData(selectedTenant.slug);
      const s = getTenantSettingsObj(selectedTenant);
      setAttendantName(s.persona?.attendantName || 'Atendente');
      setTone(s.persona?.tone || 'humanizado, prestativo e objetivo');
      setDeliveryPolicy(s.rules?.deliveryPolicy || '');
      setPaymentMethods(s.rules?.paymentMethods || '');
      setPdvProviderUrl(s.pdvSync?.providerUrl || '');
      setPdvApiKey(s.pdvSync?.apiKey || '');
      const bf = s.botFeatures || {};
      const nextPhone = String(bf.testModePhone || '').replace(/\D/g, '');
      setTestPhoneInput(nextPhone);
      setBotFeatures({
        aiMasterEnabled: bf.aiMasterEnabled !== false,
        testModeEnabled: bf.testModeEnabled === true,
        testModePhone: nextPhone,
        testModeContactName: String(bf.testModeContactName || '').trim(),
        audioUnderstandingEnabled: bf.audioUnderstandingEnabled !== false,
        pdfReadingEnabled: bf.pdfReadingEnabled !== false,
        antiBanEnabled: bf.antiBanEnabled !== false,
        quotedRepliesEnabled: bf.quotedRepliesEnabled !== false,
        reactionsEnabled: bf.reactionsEnabled !== false,
        locationPinEnabled: bf.locationPinEnabled !== false,
        sentimentAlertEnabled: bf.sentimentAlertEnabled !== false,
        reviewMode:
          bf.reviewMode || (s.storeInfo?.googleReviewUrl ? 'google_review' : 'poll_csat')
      });
    }
  }, [selectedTenant?.slug, selectedTenant?.settings, selectedTenant?.updatedAt]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchExpanded(false);
      }
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    setSearchQuery('');
    setFilterBy('all');
    setSortBy('recent');
  }, [activeTab]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3800);
  }

  function saveTemplatesToStorage(updated: InstructionTemplate[]) {
    setTemplates(updated);
    try {
      localStorage.setItem('neoxy_obs_templates_v2', JSON.stringify(updated));
    } catch {}
  }

  function parseModules(raw: any): string[] {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  async function loadTenantData(slug: string) {
    setLoading(true);
    try {
      const currentTenant =
        selectedTenantRef.current?.slug === slug ? selectedTenantRef.current : selectedTenant;
      const mods: string[] = parseModules(currentTenant?.enabledModules);
      const [mRes, inboxRes, anRes, ctRes, cliRes, prRes, qrRes, rdRes, waRes] = await Promise.all([
        apiFetch(`/api/tenants/${slug}/metrics`),
        apiFetch(`/api/tenants/${slug}/inbox`),
        apiFetch(`/api/tenants/${slug}/analytics`).catch(() => ({ analytics: null })),
        apiFetch(`/api/tenants/${slug}/contacts`).catch(() => ({ contacts: [] })),
        apiFetch(`/api/tenants/${slug}/clients`).catch(() => ({ clients: [] })),
        apiFetch(`/api/tenants/${slug}/promotions`).catch(() => ({ promotions: [] })),
        apiFetch(`/api/tenants/${slug}/quick-replies`).catch(() => ({ quickReplies: [] })),
        apiFetch(`/api/tenants/${slug}/radar`).catch(() => ({ radar: [] })),
        apiFetch(`/api/tenants/${slug}/whatsapp/status`).catch(() => ({
          whatsapp: {
            status: 'DISCONNECTED',
            isConnected: false,
            instanceName: `neo-${slug}`,
            phoneNumber: null,
            profileName: null,
            connectedAt: null,
            lastSyncAt: null,
            gateway: {
              mode: 'sandbox' as const,
              reachable: false,
              latencyMs: null,
              baseUrl: 'http://localhost:8080',
              hasCustomCredentials: false,
              webhookUrl: `${window.location.origin}/api/webhooks/whatsapp`
            },
            qr: null,
            pairingCode: null,
            preferences: {
              autoReconnect: true,
              ignoreGroups: true,
              rejectCalls: true,
              alwaysOnline: false,
              readReceipts: true,
              typingIndicator: true,
              syncContactsOnConnect: true
            },
            health: {
              totalContacts: 0,
              totalSessions: 0,
              messagesLast24h: 0,
              antiBanActive: true
            }
          }
        }))
      ]);
      setMetrics(mRes.metrics);
      setInboxSessions(inboxRes.sessions || []);
      setAnalytics(anRes.analytics || null);
      setContacts(ctRes.contacts || []);
      setClients(cliRes.clients || []);
      setPromotions(prRes.promotions || []);
      setQuickReplies(qrRes.quickReplies || []);
      setRadarItems(rdRes.radar || []);
      setWhatsappSyncStatus(waRes.whatsapp || null);

      if (mods.includes('stock')) {
        const cRes = await apiFetch(`/api/tenants/${slug}/catalog`);
        setCatalog(cRes.items || []);
      } else {
        setCatalog([]);
      }

      if (mods.includes('services') || mods.includes('sales')) {
        const [sRes, pRes, eRes] = await Promise.all([
          mods.includes('services')
            ? apiFetch(`/api/tenants/${slug}/services`).catch(() => ({ services: [] }))
            : Promise.resolve({ services: [] }),
          apiFetch(`/api/tenants/${slug}/professionals`).catch(() => ({ professionals: [] })),
          apiFetch(`/api/tenants/${slug}/equipment`).catch(() => ({ equipment: [] }))
        ]);
        setServices(sRes.services || []);
        setProfessionals(pRes.professionals || []);
        setEquipment(eRes.equipment || []);
      } else {
        setServices([]);
        setProfessionals([]);
        setEquipment([]);
      }

      if (mods.includes('sales')) {
        const salesRes = await apiFetch(`/api/tenants/${slug}/sales`).catch(() => ({
          quotes: [],
          salesQuoteConfig: DEFAULT_SALES_QUOTE_CONFIG
        }));
        setSalesQuotes(salesRes.quotes || []);
        setSalesConfig(
          salesRes.salesQuoteConfig || salesRes.salesConfig || DEFAULT_SALES_QUOTE_CONFIG
        );
      } else {
        setSalesQuotes([]);
        setSalesConfig(DEFAULT_SALES_QUOTE_CONFIG);
      }

      if (mods.includes('appointments')) {
        const aRes = await apiFetch(`/api/tenants/${slug}/appointments`);
        setAppointments(aRes.appointments || []);
        if (aRes.agendaFeatures) {
          setAgendaFeatures(aRes.agendaFeatures);
        }
      } else {
        setAppointments([]);
      }

      if (mods.includes('documents')) {
        const dRes = await apiFetch(`/api/tenants/${slug}/documents`);
        setDocuments(dRes.documents || []);
      } else {
        setDocuments([]);
      }
    } catch (err: any) {
      showToast(`Erro ao carregar dados: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  const enabledModules: string[] = parseModules(selectedTenant?.enabledModules);

  function getParentGroupForTab(tab: string, preferredGroup?: string): SidebarGroupKey | null {
    if (['inbox', 'contacts', 'quickreplies', 'radar'].includes(tab)) return 'whatsapp';
    if (['catalog', 'catalog_popular', 'catalog_opportunities'].includes(tab)) return 'catalog';
    if (['services', 'services_popular', 'services_opportunities'].includes(tab)) return 'services';
    if (tab === 'promotions') {
      if (preferredGroup === 'services') return 'services';
      if (preferredGroup === 'catalog') return 'catalog';
      return enabledModules.includes('stock') ? 'catalog' : 'services';
    }
    if (['professionals', 'clients'].includes(tab)) return 'people';
    if (['sales', 'prospecting'].includes(tab)) return 'sales';
    if (tab === 'web_links') return 'web';
    if (['whatsapp_sync', 'ai_settings', 'settings', 'profile_hours'].includes(tab)) {
      return 'profile';
    }
    return null;
  }

  function toggleSidebarGroup(groupKey: SidebarGroupKey) {
    setExpandedMenus((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey]
    }));
  }

  useEffect(() => {
    if (!sidebarCollapsed) {
      setCollapsedFlyout(null);
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!collapsedFlyout) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCollapsedFlyout(null);
    };
    const handleDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-sidebar-flyout]') || target?.closest('[data-sidebar-flyout-trigger]')) return;
      setCollapsedFlyout(null);
    };
    const handleScroll = () => setCollapsedFlyout(null);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [collapsedFlyout]);

  function openCollapsedFlyout(
    e: React.MouseEvent<HTMLButtonElement>,
    group: 'whatsapp' | 'catalog' | 'services' | 'sales' | 'people' | 'web' | 'profile'
  ) {
    const rect = e.currentTarget.getBoundingClientRect();
    const estimatedH = group === 'catalog' || group === 'services' || group === 'profile' ? 235 : 155;
    const top = Math.max(12, Math.min(rect.top, window.innerHeight - estimatedH - 12));
    const left = Math.min(rect.right + 10, window.innerWidth - 236);
    setCollapsedFlyout((prev) => (prev?.group === group ? null : { group, top, left }));
  }

  function selectTab(tab: string, preferredGroup?: string) {
    const parentGroup = getParentGroupForTab(tab, preferredGroup);
    if (tab === 'promotions') {
      setActivePromotionsGroup(parentGroup === 'services' ? 'services' : 'catalog');
    }
    setCollapsedFlyout(null);
    setExpandedMenus(
      parentGroup
        ? { ...EMPTY_EXPANDED_MENUS, [parentGroup]: true }
        : { ...EMPTY_EXPANDED_MENUS }
    );
    setActiveTab(tab);
  }
  const storeLocations: Array<{ id: string; name: string; city?: string; isPrimary?: boolean }> =
    Array.isArray((selectedTenant?.parsedSettings || selectedTenant?.settings)?.storeInfo?.locations)
      ? (selectedTenant?.parsedSettings || selectedTenant?.settings).storeInfo.locations
      : [];

  // Atualizações silenciosas em tempo real (sem mostrar loading nem exigir F5)
  async function refreshInboxSilent(slug: string, focusPhone?: string) {
    try {
      const qs = focusPhone ? `?phone=${encodeURIComponent(focusPhone)}` : '';
      const [inboxRes, mRes, anRes, rdRes] = await Promise.all([
        apiFetch(`/api/tenants/${slug}/inbox${qs}`),
        apiFetch(`/api/tenants/${slug}/metrics`).catch(() => null),
        apiFetch(`/api/tenants/${slug}/analytics`).catch(() => null),
        apiFetch(`/api/tenants/${slug}/radar`).catch(() => null)
      ]);
      if (inboxRes?.sessions) setInboxSessions(inboxRes.sessions);
      if (mRes?.metrics) setMetrics(mRes.metrics);
      if (anRes?.analytics) setAnalytics(anRes.analytics);
      if (rdRes?.radar) setRadarItems(rdRes.radar);
    } catch {}
  }

  async function refreshAppointmentsSilent(slug: string) {
    try {
      const aRes = await apiFetch(`/api/tenants/${slug}/appointments`);
      if (Array.isArray(aRes?.appointments)) setAppointments(aRes.appointments);
      if (aRes?.agendaFeatures) setAgendaFeatures(aRes.agendaFeatures);
    } catch {}
  }

  async function refreshContactsSilent(slug: string) {
    try {
      const ctRes = await apiFetch(`/api/tenants/${slug}/contacts`);
      if (Array.isArray(ctRes?.contacts)) setContacts(ctRes.contacts);
    } catch {}
  }

  async function refreshWhatsAppStatusSilent(slug: string) {
    try {
      const waRes = await apiFetch(`/api/tenants/${slug}/whatsapp/status`);
      if (waRes?.whatsapp) setWhatsappSyncStatus(waRes.whatsapp);
    } catch {}
  }

  // Stream SSE ao vivo por estabelecimento: atualiza Inbox, Agenda, Contatos, Status WhatsApp e Sino sem recarregar a página
  useEffect(() => {
    const slug = selectedTenant?.slug;
    const token = getToken();
    if (!slug || !token || typeof EventSource === 'undefined') {
      setRealtimeConnected(false);
      return;
    }

    let closed = false;
    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let debounceInbox: ReturnType<typeof setTimeout> | null = null;
    let debounceAppts: ReturnType<typeof setTimeout> | null = null;
    let debounceContacts: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const url = `/api/tenants/${encodeURIComponent(slug)}/events?token=${encodeURIComponent(token)}`;
      es = new EventSource(url);

      es.addEventListener('connected', () => {
        if (!closed) setRealtimeConnected(true);
      });

      es.onopen = () => {
        if (!closed) setRealtimeConnected(true);
      };

      es.onmessage = (ev) => {
        if (closed || !ev?.data) return;
        try {
          const payload = JSON.parse(ev.data);
          const evtType = String(payload?.type || '');
          if (evtType === 'inbox_updated') {
            if (debounceInbox) clearTimeout(debounceInbox);
            debounceInbox = setTimeout(() => {
              refreshInboxSilent(slug);
            }, 250);
          } else if (evtType === 'appointments_updated') {
            if (debounceAppts) clearTimeout(debounceAppts);
            debounceAppts = setTimeout(() => {
              refreshAppointmentsSilent(slug);
            }, 250);
          } else if (evtType === 'contacts_updated') {
            if (debounceContacts) clearTimeout(debounceContacts);
            debounceContacts = setTimeout(() => {
              refreshContactsSilent(slug);
            }, 350);
          } else if (evtType === 'whatsapp_status_updated') {
            refreshWhatsAppStatusSilent(slug);
          } else if (evtType === 'notifications_updated') {
            window.dispatchEvent(new CustomEvent('neo:notifications-updated'));
          } else if (evtType === 'prospecting_updated') {
            setProspectingTick((n) => n + 1);
          } else if (evtType === 'data_updated') {
            void (async () => {
              await onRefreshSessionRef.current();
              await loadTenantData(slug);
            })();
          }
        } catch {}
      };

      es.onerror = () => {
        if (closed) return;
        setRealtimeConnected(false);
        es?.close();
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 4000);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      setRealtimeConnected(false);
      es?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (debounceInbox) clearTimeout(debounceInbox);
      if (debounceAppts) clearTimeout(debounceAppts);
      if (debounceContacts) clearTimeout(debounceContacts);
    };
  }, [selectedTenant?.slug, selectedTenant?.settings, selectedTenant?.updatedAt]);

  // Fallback automático de 10s quando SSE estiver offline (apenas com a aba visível)
  useEffect(() => {
    const slug = selectedTenant?.slug;
    if (!slug || realtimeConnected) return;
    if (!['inbox', 'appointments', 'overview'].includes(activeTab)) return;

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (activeTab === 'inbox' || activeTab === 'overview') refreshInboxSilent(slug);
      if (activeTab === 'appointments') refreshAppointmentsSilent(slug);
    }, 10000);

    return () => clearInterval(timer);
  }, [selectedTenant?.slug, realtimeConnected, activeTab]);

  // Atualiza Agenda imediatamente ao voltar para a aba/janela do navegador
  useEffect(() => {
    const slug = selectedTenant?.slug;
    if (!slug || activeTab !== 'appointments') return;
    const onFocusOrVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshAppointmentsSilent(slug);
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [selectedTenant?.slug, activeTab]);

  async function handleToggleWhatsAppBehaviorPref(key: keyof WhatsAppSyncPreferences) {
    if (!selectedTenant?.slug || !whatsappSyncStatus) return;
    const prevPrefs = whatsappSyncStatus.preferences;
    const nextPrefs = { ...prevPrefs, [key]: !prevPrefs[key] };
    setWhatsappSyncStatus({ ...whatsappSyncStatus, preferences: nextPrefs });
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/whatsapp/config`, {
        method: 'PUT',
        body: JSON.stringify({ preferences: nextPrefs })
      });
      if (res.whatsapp) {
        setWhatsappSyncStatus(res.whatsapp);
      }
      showToast('Preferência da IA no WhatsApp salva.');
    } catch (err: any) {
      setWhatsappSyncStatus({ ...whatsappSyncStatus, preferences: prevPrefs });
      showToast(err.message);
    }
  }

  function toggleSmartChipText(currentText: string, snippet: string): string {
    let next = currentText || '';
    if (next.includes(snippet)) {
      next = next.replace(snippet, '').trim().replace(/\n{3,}/g, '\n\n');
    } else {
      next = next ? `${next}\n${snippet}` : snippet;
    }
    return next;
  }

  function handleSaveTemplate() {
    if (!newTemplateTitle.trim() || !newTemplateText.trim()) return;
    if (editingTemplateId) {
      const updated = templates.map((t) =>
        t.id === editingTemplateId
          ? { ...t, name: newTemplateTitle.trim(), instruction: newTemplateText.trim() }
          : t
      );
      saveTemplatesToStorage(updated);
      showToast('Modelo de instrução atualizado.');
    } else {
      const created: InstructionTemplate = {
        id: `tpl-${Date.now()}`,
        name: newTemplateTitle.trim(),
        instruction: newTemplateText.trim()
      };
      saveTemplatesToStorage([created, ...templates]);
      showToast('Novo modelo de instrução salvo.');
    }
    setCreatingTemplate(false);
    setEditingTemplateId(null);
    setNewTemplateTitle('');
    setNewTemplateText('');
  }

  // =========================================================================
  // CRUD DE PROFISSIONAIS / RECURSOS E COMISSÕES (FEATURE 1)
  // =========================================================================
  function openCreateProf() {
    setEditingProf(null);
    setProfForm({
      name: '',
      role: 'Especialista / Recurso',
      specialty: '',
      commissionPct: '25',
      phone: '',
      availableScopes: [...DEFAULT_PROFESSIONAL_SCOPES]
    });
    setProfModalOpen(true);
  }

  function openEditProf(prof: any) {
    setEditingProf(prof);
    setProfForm({
      name: prof.name || '',
      role: prof.role || 'Especialista',
      specialty: prof.specialty || '',
      commissionPct: String(prof.commissionPct ?? 20),
      phone: prof.phone || '',
      availableScopes: normalizeProfessionalScopes(prof.availableScopes)
    });
    setProfModalOpen(true);
  }

  async function handleSaveProfessional(e: React.FormEvent) {
    e.preventDefault();
    if (!profForm.name.trim()) return;
    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/professionals`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingProf?.id,
          name: profForm.name,
          role: profForm.role,
          specialty: profForm.specialty,
          commissionPct: Number(profForm.commissionPct || 0),
          phone: profForm.phone,
          availableScopes: profForm.availableScopes
        })
      });
      setProfModalOpen(false);
      showToast(editingProf ? 'Profissional atualizado.' : 'Profissional cadastrado na equipe.');
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // =========================================================================
  // CRUD DE EQUIPAMENTOS (EQUIPE -> EQUIPAMENTOS, CONSUMIDO EM VENDAS)
  // =========================================================================
  function openCreateEquip() {
    setEditingEquip(null);
    setEquipForm({
      name: '',
      category: '',
      notes: ''
    });
    setEquipModalOpen(true);
  }

  function openEditEquip(equip: EquipmentItem) {
    setEditingEquip(equip);
    setEquipForm({
      name: equip.name || '',
      category: equip.category || '',
      notes: equip.notes || ''
    });
    setEquipModalOpen(true);
  }

  async function handleSaveEquipment(e: React.FormEvent) {
    e.preventDefault();
    if (!equipForm.name.trim() || !selectedTenant?.slug) return;
    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/equipment`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingEquip?.id,
          name: equipForm.name.trim(),
          category: equipForm.category.trim() || null,
          notes: equipForm.notes.trim() || null
        })
      });
      setEquipModalOpen(false);
      showToast(editingEquip ? 'Equipamento atualizado.' : 'Equipamento cadastrado com sucesso.');
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // =========================================================================
  // CRUD DE SERVIÇOS + VARIAÇÕES POR PORTE + CICLO DE RETORNO (FEATURES 2 & 4)
  // =========================================================================
  function openCreateService(prefillName?: string) {
    setEditingService(null);
    setSrvForm({
      sku: '',
      name: typeof prefillName === 'string' ? prefillName : '',
      unit: 'serviço',
      brand: '',
      category: 'Serviços',
      durationMinutes: '60',
      price: '',
      returnCycleDays: '',
      imageUrl: '',
      videoUrl: '',
      mediaGallery: [],
      description: '',
      variants: [],
      availableLocationIds: []
    });
    setSrvSidePanelOpen(false);
    setServiceModalOpen(true);
  }

  function openEditService(srv: any) {
    setEditingService(srv);
    const gallery =
      Array.isArray(srv.mediaGallery) && srv.mediaGallery.length > 0
        ? srv.mediaGallery.filter(Boolean)
        : [srv.imageUrl, srv.videoUrl].filter(Boolean);
    setSrvForm({
      sku: srv.sku || '',
      name: srv.name || '',
      unit: srv.unit || 'serviço',
      brand: srv.brand || '',
      category: srv.category || 'Serviços',
      durationMinutes: String(srv.durationMinutes || 45),
      price: formatCurrencyFromNumberBrl(srv.price, { allowZero: true }),
      returnCycleDays: srv.returnCycleDays ? String(srv.returnCycleDays) : '',
      imageUrl: srv.imageUrl || '',
      videoUrl: srv.videoUrl || '',
      mediaGallery: gallery,
      description: srv.description || '',
      variants: Array.isArray(srv.variants) ? srv.variants : [],
      availableLocationIds: Array.isArray(srv.availableLocationIds) ? srv.availableLocationIds : []
    });
    setSrvSidePanelOpen(false);
    setServiceModalOpen(true);
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    if (!srvForm.name.trim()) return;
    try {
      const cleanVariants = srvForm.variants
        .filter((v) => v.label.trim() !== '')
        .map((v) => ({
          label: v.label.trim(),
          durationMinutes: Number(v.durationMinutes || 30),
          price: parseDecimalNumber(v.price) || 0
        }));

      await apiFetch(`/api/tenants/${selectedTenant.slug}/services`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingService?.id,
          sku: srvForm.sku || null,
          name: srvForm.name,
          unit: srvForm.unit || 'serviço',
          brand: srvForm.brand || null,
          category: srvForm.category,
          durationMinutes: Number(srvForm.durationMinutes || 30),
          price: parseDecimalNumber(srvForm.price) || 0,
          returnCycleDays: null,
          imageUrl: srvForm.imageUrl || null,
          videoUrl: srvForm.videoUrl || null,
          mediaGallery: srvForm.mediaGallery,
          variants: cleanVariants,
          availableLocationIds: srvForm.availableLocationIds,
          description: srvForm.description
        })
      });
      setServiceModalOpen(false);
      showToast(editingService ? 'Serviço atualizado com sucesso.' : 'Novo serviço cadastrado.');
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // =========================================================================
  // CRUD DE AGENDAMENTOS / ORDENS DE SERVIÇO (FEATURES 1, 2, 3, 4, 5)
  // =========================================================================
  function openCreateAppt(options?: {
    serviceId?: string;
    professionalId?: string;
    variant?: ServiceVariant;
    customerName?: string;
    customerPhone?: string;
    presetDateIso?: string;
  }) {
    setEditingAppt(null);
    let baseDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (options?.presetDateIso) {
      const dtMatch = String(options.presetDateIso).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/);
      if (dtMatch) {
        const [, y, m, d, hh, mm] = dtMatch;
        baseDate = new Date(
          Number(y),
          Number(m) - 1,
          Number(d),
          hh !== undefined ? Number(hh) : 10,
          mm !== undefined ? Number(mm) : 0,
          0,
          0
        );
      } else {
        baseDate.setHours(10, 0, 0, 0);
      }
    } else {
      baseDate.setHours(10, 0, 0, 0);
    }
    const localIso = new Date(baseDate.getTime() - baseDate.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);

    const targetService =
      services.find((s) => s.id === options?.serviceId) || null;
    const defaultVariant =
      options?.variant ||
      (Array.isArray(targetService?.variants) && targetService.variants.length > 0
        ? targetService.variants[0]
        : null);

    setApptForm({
      title: targetService?.name || '',
      address: '',
      customerName: options?.customerName || '',
      customerPhone: options?.customerPhone || '',
      customerDocument: '',
      clientId: '',
      serviceId: targetService?.id || '',
      professionalId: options?.professionalId || professionals[0]?.id || '',
      variantLabel: defaultVariant ? defaultVariant.label : '',
      agreedPrice: defaultVariant
        ? String(defaultVariant.price)
        : targetService
        ? String(targetService.price)
        : '',
      agreedDuration: defaultVariant
        ? String(defaultVariant.durationMinutes)
        : targetService
        ? String(targetService.durationMinutes)
        : '60',
      scheduledAt: localIso,
      status: 'CONFIRMED',
      notes: '',
      checkinChecklist: [],
      sendConfirmationNow: false
    });
    setContactPickerQuery('');
    setCustomChecklistInput('');
    setApptSidePanel('none');
    setApptModalOpen(true);
  }

  function openEditAppt(appt: any) {
    setEditingAppt(appt);
    const dt = appt.scheduledAt ? new Date(appt.scheduledAt) : new Date();
    const localIso = new Date(dt.getTime() - dt.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);

    setApptForm({
      title: appt.title || appt.service?.name || '',
      address: appt.address || '',
      customerName: appt.customerName || '',
      customerPhone: appt.customerPhone || '',
      customerDocument: appt.customerDocument || '',
      clientId: '',
      serviceId: appt.serviceId || '',
      professionalId: appt.professionalId || '',
      variantLabel: appt.variantLabel || '',
      agreedPrice:
        appt.agreedPrice !== null && appt.agreedPrice !== undefined
          ? String(appt.agreedPrice)
          : appt.service?.price !== undefined
          ? String(appt.service.price)
          : '',
      agreedDuration:
        appt.agreedDuration !== null && appt.agreedDuration !== undefined
          ? String(appt.agreedDuration)
          : appt.service?.durationMinutes !== undefined
          ? String(appt.service.durationMinutes)
          : '60',
      scheduledAt: localIso,
      status: appt.status || 'CONFIRMED',
      notes: appt.notes || '',
      checkinChecklist: Array.isArray(appt.checkinChecklist) ? appt.checkinChecklist : [],
      sendConfirmationNow: false
    });
    setContactPickerQuery('');
    setCustomChecklistInput('');
    setApptSidePanel('none');
    setApptModalOpen(true);
  }

  // Consulta disponibilidade real ao vivo dentro do modal Novo/Editar Compromisso
  useEffect(() => {
    if (!apptModalOpen || !selectedTenant?.slug) {
      setApptAvailability(null);
      return;
    }
    const [datePart] = String(apptForm.scheduledAt || '').split('T');
    if (!datePart || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      setApptAvailability(null);
      return;
    }
    let active = true;
    const dur = Math.max(15, Number(apptForm.agreedDuration) || 60);
    const params = new URLSearchParams({
      date: datePart,
      durationMinutes: String(dur)
    });
    if (apptForm.professionalId) params.set('professionalId', apptForm.professionalId);
    if (editingAppt?.id) params.set('excludeId', editingAppt.id);

    setApptAvailabilityLoading(true);
    apiFetch(`/api/tenants/${selectedTenant.slug}/agenda/availability?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setApptAvailability(res);
      })
      .catch(() => {
        if (!active) return;
        setApptAvailability(null);
      })
      .finally(() => {
        if (!active) return;
        setApptAvailabilityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    apptModalOpen,
    selectedTenant?.slug,
    apptForm.scheduledAt,
    apptForm.agreedDuration,
    apptForm.professionalId,
    editingAppt?.id
  ]);

  function handleSelectServiceInAppt(serviceId: string) {
    const srv = services.find((s) => s.id === serviceId);
    const firstVar =
      Array.isArray(srv?.variants) && srv.variants.length > 0 ? srv.variants[0] : null;

    setApptForm((prev) => ({
      ...prev,
      serviceId,
      title: srv ? srv.name : prev.title,
      variantLabel: firstVar ? firstVar.label : '',
      agreedPrice: firstVar ? String(firstVar.price) : srv ? String(srv.price) : prev.agreedPrice,
      agreedDuration: firstVar
        ? String(firstVar.durationMinutes)
        : srv
        ? String(srv.durationMinutes)
        : prev.agreedDuration
    }));
  }

  function handleSelectVariantInAppt(v: ServiceVariant) {
    setApptForm((prev) => ({
      ...prev,
      variantLabel: v.label,
      agreedPrice: String(v.price),
      agreedDuration: String(v.durationMinutes)
    }));
  }

  function toggleChecklistItemInForm(itemLabel: string) {
    setApptForm((prev) => {
      const exists = prev.checkinChecklist.includes(itemLabel);
      return {
        ...prev,
        checkinChecklist: exists
          ? prev.checkinChecklist.filter((i) => i !== itemLabel)
          : [...prev.checkinChecklist, itemLabel]
      };
    });
  }

  async function handleSaveAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!apptForm.customerName.trim() || !apptForm.scheduledAt) return;
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/appointments`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingAppt?.id,
          title: apptForm.title.trim() || null,
          address: apptForm.address.trim() || null,
          customerName: apptForm.customerName.trim(),
          customerPhone: apptForm.customerPhone.trim(),
          customerDocument: apptForm.customerDocument.trim() || null,
          serviceId: apptForm.serviceId || null,
          professionalId: apptForm.professionalId || null,
          variantLabel: apptForm.variantLabel || null,
          agreedPrice: apptForm.agreedPrice !== '' ? Number(apptForm.agreedPrice) : null,
          agreedDuration: apptForm.agreedDuration !== '' ? Number(apptForm.agreedDuration) : 60,
          scheduledAt: apptForm.scheduledAt,
          status: apptForm.status,
          notes: apptForm.notes,
          checkinChecklist: apptForm.checkinChecklist,
          sendConfirmationNow: apptForm.sendConfirmationNow
        })
      });
      setApptModalOpen(false);
      showToast(
        res.confirmationSent
          ? 'Serviço salvo e pedido de confirmação disparado no WhatsApp.'
          : editingAppt
          ? 'Compromisso atualizado na agenda.'
          : 'Compromisso registrado na agenda.'
      );
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // Avança ou define diretamente uma das 4 etapas do Rastreio de OS + dispara WhatsApp quando Pronto p/ Retirada
  async function handleSetApptStage(appt: any, targetStatus?: string) {
    const nextStatus =
      targetStatus ||
      (appt.status === 'CONFIRMED'
        ? 'IN_PROGRESS'
        : appt.status === 'IN_PROGRESS'
        ? 'READY_FOR_PICKUP'
        : appt.status === 'READY_FOR_PICKUP'
        ? 'COMPLETED'
        : 'CONFIRMED');

    const protocolCode = `OS-${appt.id.slice(-4).toUpperCase()}`;
    const serviceLabel = appt.service?.name || 'Atendimento';
    const notifyWhatsAppMessage =
      nextStatus === 'READY_FOR_PICKUP'
        ? `Olá, ${appt.customerName}! O atendimento (${serviceLabel}${
            appt.variantLabel ? ` - ${appt.variantLabel}` : ''
          }) já está PRONTO PARA RETIRADA em ${selectedTenant?.name}. Protocolo #${protocolCode}.`
        : nextStatus === 'IN_PROGRESS'
        ? `Olá, ${appt.customerName}! Check-in confirmado em ${selectedTenant?.name}. Seu atendimento (${serviceLabel}) acaba de iniciar. Protocolo #${protocolCode}.`
        : undefined;

    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/appointments`, {
        method: 'POST',
        body: JSON.stringify({
          id: appt.id,
          customerName: appt.customerName,
          customerPhone: appt.customerPhone,
          serviceId: appt.serviceId,
          professionalId: appt.professionalId,
          variantLabel: appt.variantLabel,
          agreedPrice: appt.agreedPrice,
          agreedDuration: appt.agreedDuration,
          scheduledAt: appt.scheduledAt,
          status: nextStatus,
          notes: appt.notes,
          checkinChecklist: appt.checkinChecklist,
          returnDueAt: appt.returnDueAt,
          returnNotified: appt.returnNotified,
          notifyWhatsAppMessage
        })
      });

      const toastByStage: Record<string, string> = {
        CONFIRMED: 'Status retornado para Etapa 1: Agendado.',
        IN_PROGRESS: 'Etapa 2: Em Execução (Check-in registrado e cliente avisado).',
        READY_FOR_PICKUP: `Etapa 3: Pronto para Retirada! Aviso enviado ao WhatsApp (${appt.customerPhone}).`,
        COMPLETED: 'Etapa 4: Ordem de Serviço concluída e ciclo de retorno programado.'
      };

      showToast(toastByStage[nextStatus] || 'Status atualizado.');
      loadTenantData(selectedTenant.slug);
      if (voucherAppt?.id === appt.id) {
        setVoucherAppt({ ...appt, status: nextStatus });
      }
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // Alterna item de checklist diretamente de dentro do Voucher / Check-in Rápido
  async function handleToggleVoucherChecklist(appt: any, itemLabel: string) {
    const current: string[] = Array.isArray(appt.checkinChecklist) ? appt.checkinChecklist : [];
    const updated = current.includes(itemLabel)
      ? current.filter((i) => i !== itemLabel)
      : [...current, itemLabel];

    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/appointments`, {
        method: 'POST',
        body: JSON.stringify({
          id: appt.id,
          customerName: appt.customerName,
          customerPhone: appt.customerPhone,
          serviceId: appt.serviceId,
          professionalId: appt.professionalId,
          variantLabel: appt.variantLabel,
          agreedPrice: appt.agreedPrice,
          agreedDuration: appt.agreedDuration,
          scheduledAt: appt.scheduledAt,
          status: appt.status,
          notes: appt.notes,
          checkinChecklist: updated,
          returnDueAt: appt.returnDueAt,
          returnNotified: appt.returnNotified
        })
      });
      setVoucherAppt({ ...appt, checkinChecklist: updated });
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  // Dispara lembrete de Ciclo de Retorno no WhatsApp (Feature 4)
  async function handleSendReturnReminder(appt: any) {
    const serviceLabel = appt.service?.name || 'procedimento';
    const cycleDays = appt.service?.returnCycleDays || 15;
    const msg = `Olá, ${appt.customerName}! Aqui é da equipe ${selectedTenant?.name}. Completou o ciclo recomendado de ${cycleDays} dias desde o último ${serviceLabel}. Vamos garantir o próximo horário na agenda desta semana?`;

    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/appointments`, {
        method: 'POST',
        body: JSON.stringify({
          id: appt.id,
          customerName: appt.customerName,
          customerPhone: appt.customerPhone,
          serviceId: appt.serviceId,
          professionalId: appt.professionalId,
          variantLabel: appt.variantLabel,
          agreedPrice: appt.agreedPrice,
          agreedDuration: appt.agreedDuration,
          scheduledAt: appt.scheduledAt,
          status: appt.status,
          notes: appt.notes,
          checkinChecklist: appt.checkinChecklist,
          returnDueAt: appt.returnDueAt,
          returnNotified: true,
          notifyWhatsAppMessage: msg
        })
      });
      showToast(`Lembrete de retorno enviado para ${appt.customerName} no WhatsApp!`);
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleDownloadVoucherPdf(appt: any) {
    if (!selectedTenant || !appt?.id) return;
    setVoucherPdfLoading(true);
    try {
      const code = `OS-${String(appt.id).slice(-4).toUpperCase()}`;
      await apiDownloadBlob(
        `/api/tenants/${selectedTenant.slug}/appointments/${appt.id}/voucher-pdf`,
        {},
        `Comprovante-${code}.pdf`
      );
      showToast(`Comprovante #${code} gerado em PDF.`);
    } catch (err: any) {
      showToast(err.message || 'Falha ao gerar PDF do comprovante.');
    } finally {
      setVoucherPdfLoading(false);
    }
  }

  function handleValidateProtocol() {
    const q = validatorInput.trim().toLowerCase();
    if (!q) {
      setValidatorError('Informe o código do protocolo, nome do cliente ou telefone.');
      return;
    }
    const found = appointments.find(
      (a) =>
        a.id.toLowerCase().includes(q) ||
        `os-${a.id.slice(-4)}`.toLowerCase() === q ||
        a.customerName.toLowerCase().includes(q) ||
        a.customerPhone.toLowerCase().includes(q)
    );
    if (!found) {
      setValidatorError('Nenhum agendamento encontrado para este código ou cliente.');
      return;
    }
    setValidatorError(null);
    setVoucherAppt(found);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const { type, item } = deleteTarget;
    try {
      if (type === 'service') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/services/${item.id}`, { method: 'DELETE' });
        showToast('Serviço excluído.');
      } else if (type === 'professional') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/professionals/${item.id}`, { method: 'DELETE' });
        showToast('Profissional removido da equipe.');
      } else if (type === 'equipment') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/equipment/${item.id}`, { method: 'DELETE' });
        showToast('Equipamento removido.');
      } else if (type === 'appointment') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/appointments/${item.id}`, { method: 'DELETE' });
        showToast('Agendamento excluído.');
      } else if (type === 'catalog') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/catalog/${item.id}`, { method: 'DELETE' });
        showToast('Item removido do catálogo.');
      } else if (type === 'document') {
        await apiFetch(`/api/tenants/${selectedTenant.slug}/documents/${item.id}`, { method: 'DELETE' });
        showToast('Documento removido.');
      }
      setDeleteTarget(null);
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  function openCreateCatalog(prefillName?: string) {
    setEditingCatalog(null);
    setNewCatalog({
      code: '',
      ean: '',
      name: typeof prefillName === 'string' ? prefillName : '',
      unit: 'un',
      brand: '',
      category: 'Insumos & Produtos',
      price: '',
      stockQty: '',
      weightKg: '',
      lengthCm: '',
      widthCm: '',
      heightCm: '',
      imageUrl: '',
      videoUrl: '',
      mediaGallery: [],
      description: '',
      availableLocationIds: []
    });
    setCatModalOpen(true);
  }

  function openEditCatalog(item: any) {
    setEditingCatalog(item);
    const gallery =
      Array.isArray(item.mediaGallery) && item.mediaGallery.length > 0
        ? item.mediaGallery.filter(Boolean)
        : [item.imageUrl, item.videoUrl].filter(Boolean);
    setNewCatalog({
      code: item.code || '',
      ean: item.ean || '',
      name: item.name || '',
      unit: item.unit || 'un',
      brand: item.brand || '',
      category: item.category || 'Geral',
      price: formatCurrencyFromNumberBrl(item.price, { allowZero: true }),
      stockQty: item.stockQty !== undefined && item.stockQty !== null ? String(item.stockQty) : '',
      weightKg: item.weightKg !== undefined && item.weightKg !== null ? String(item.weightKg) : '',
      lengthCm: item.lengthCm !== undefined && item.lengthCm !== null ? String(item.lengthCm) : '',
      widthCm: item.widthCm !== undefined && item.widthCm !== null ? String(item.widthCm) : '',
      heightCm: item.heightCm !== undefined && item.heightCm !== null ? String(item.heightCm) : '',
      imageUrl: item.imageUrl || '',
      videoUrl: item.videoUrl || '',
      mediaGallery: gallery,
      description: item.description || '',
      availableLocationIds: Array.isArray(item.availableLocationIds) ? item.availableLocationIds : []
    });
    setCatModalOpen(true);
  }

  async function handleAddCatalog(e: React.FormEvent) {
    e.preventDefault();
    try {
      const parsedPrice = parseDecimalNumber(newCatalog.price);
      const parsedWeight = parseDecimalNumber(newCatalog.weightKg);
      const parsedLength = parseDecimalNumber(newCatalog.lengthCm);
      const parsedWidth = parseDecimalNumber(newCatalog.widthCm);
      const parsedHeight = parseDecimalNumber(newCatalog.heightCm);
      await apiFetch(`/api/tenants/${selectedTenant.slug}/catalog`, {
        method: 'POST',
        body: JSON.stringify({
          id: editingCatalog?.id,
          ...newCatalog,
          price: Number.isFinite(parsedPrice) ? parsedPrice : 0,
          stockQty: Number(parseDecimalNumber(newCatalog.stockQty) || 0),
          weightKg: Number.isFinite(parsedWeight) ? parsedWeight : '',
          lengthCm: Number.isFinite(parsedLength) ? parsedLength : '',
          widthCm: Number.isFinite(parsedWidth) ? parsedWidth : '',
          heightCm: Number.isFinite(parsedHeight) ? parsedHeight : ''
        })
      });
      setCatModalOpen(false);
      setEditingCatalog(null);
      showToast(editingCatalog ? 'Produto atualizado com sucesso.' : 'Produto cadastrado no estoque.');
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleImportSpreadsheet(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportLoading(true);
    setImportResult(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/catalog/import`, {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          fileBase64: base64
        })
      });
      setImportResult(res);
      showToast(`Importação concluída: ${res.imported} itens atualizados/criados.`);
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(`Erro na importação: ${err.message}`);
    } finally {
      setImportLoading(false);
      e.target.value = '';
    }
  }

  async function handleSyncPrices(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setSyncLoading(true);
    setSyncResult(null);
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/catalog/sync-prices`, {
        method: 'POST',
        body: JSON.stringify({
          providerUrl: pdvProviderUrl,
          apiKey: pdvApiKey,
          saveConfig: true
        })
      });
      setSyncResult(res);
      showToast(
        res.updatedCount || res.createdCount
          ? `Preços sincronizados: ${res.updatedCount} atualizados, ${res.createdCount} novos.`
          : res.message || 'Sincronização concluída.'
      );
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(`Erro ao sincronizar preços: ${err.message}`);
    } finally {
      setSyncLoading(false);
    }
  }

  async function handleToggleHandoff(customerPhone: string, pauseForHuman: boolean) {
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/inbox/handoff`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone, pauseForHuman })
      });
      const fallbackEndOfDay = new Date();
      fallbackEndOfDay.setHours(23, 59, 59, 999);
      const nextPausedUntil = pauseForHuman
        ? res?.session?.pausedUntil || fallbackEndOfDay.toISOString()
        : null;
      const targetDigits = String(customerPhone || '').replace(/\D/g, '');
      setInboxSessions((prev) =>
        prev.map((s: any) => {
          const sDigits = String(s?.customerPhone || '').replace(/\D/g, '');
          const samePhone =
            s?.customerPhone === customerPhone ||
            (targetDigits.length >= 8 &&
              sDigits.length >= 8 &&
              sDigits.slice(-8) === targetDigits.slice(-8));
          if (!samePhone) return s;
          return {
            ...s,
            state: pauseForHuman ? 'HUMAN_HANDOFF' : 'IDLE',
            pausedUntil: nextPausedUntil,
            ...(pauseForHuman ? {} : { sentiment: 'NEUTRAL' })
          };
        })
      );
      showToast(
        pauseForHuman
          ? `Conversa com ${customerPhone} pausada hoje para atendimento humano (a IA retorna amanhã).`
          : `Atendimento automático reativado para ${customerPhone}.`
      );
      await refreshInboxSilent(selectedTenant.slug, customerPhone);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    try {
      const currentSettings = getTenantSettingsObj(selectedTenant);
      const updatedSettings = {
        ...currentSettings,
        persona: {
          ...(currentSettings.persona || {}),
          attendantName,
          tone
        },
        rules: {
          ...(currentSettings.rules || {}),
          deliveryPolicy,
          paymentMethods
        }
      };

      await apiFetch(`/api/tenants/${selectedTenant.slug}/settings`, {
        method: 'PUT',
        body: JSON.stringify({ settings: updatedSettings })
      });
      await onRefreshSession();
      showToast('Configurações operacionais salvas.');
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleToggleSelfModule(moduleKey: string) {
    if (!selectedTenant) return;
    const current = parseModules(selectedTenant.enabledModules);
    const updated = current.includes(moduleKey)
      ? current.filter((m) => m !== moduleKey)
      : [...current, moduleKey];

    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          enabledModules: updated
        })
      });
      if (res.tenant) {
        setSelectedTenant(res.tenant);
      }
      await onRefreshSession();
      await loadTenantData(selectedTenant.slug);
      showToast(
        updated.includes(moduleKey)
          ? `Funcionalidade ativada no seu painel.`
          : `Funcionalidade ocultada do seu painel.`
      );
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleApplyProfilePreset(
    presetType: 'SERVICES' | 'RETAIL' | 'OFFICE' | 'HYBRID'
  ) {
    if (!selectedTenant) return;
    const presets: Record<string, string[]> = {
      SERVICES: ['services', 'appointments', 'crm'],
      RETAIL: ['stock', 'crm'],
      OFFICE: ['appointments', 'documents', 'crm'],
      HYBRID: ['stock', 'services', 'appointments', 'documents', 'crm']
    };
    const nextModules = presets[presetType] || ['crm'];

    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          businessType: presetType,
          enabledModules: nextModules
        })
      });
      if (res.tenant) {
        setSelectedTenant(res.tenant);
      }
      await onRefreshSession();
      await loadTenantData(selectedTenant.slug);
      showToast('Configurações e módulos atualizados com sucesso.');
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleToggleModuleAdmin(tenant: any, moduleKey: string) {
    const current: string[] = parseModules(tenant.enabledModules);
    const updated = current.includes(moduleKey)
      ? current.filter((m) => m !== moduleKey)
      : [...current, moduleKey];

    try {
      await apiFetch(`/api/admin/tenants/${tenant.slug}/modules`, {
        method: 'PATCH',
        body: JSON.stringify({
          businessType: tenant.businessType,
          enabledModules: updated
        })
      });
      await onRefreshSession();
      showToast(`Módulo "${moduleKey}" atualizado para ${tenant.name}.`);
    } catch (err: any) {
      showToast(err.message);
    }
  }

  async function handleUpdateAdminAgendaFeatures(tenant: any, patch: Record<string, any>) {
    setSavingAgendaAdminSlug(tenant.slug);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenant.slug}/agenda-features`, {
        method: 'PATCH',
        body: JSON.stringify({ ...patch, enableModule: true })
      });
      if (selectedTenant?.slug === tenant.slug && res.agendaFeatures) {
        setAgendaFeatures(res.agendaFeatures);
      }
      await onRefreshSession();
      showToast(`Sub-funções da Agenda atualizadas para ${tenant.name}.`);
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar funções da agenda.');
    } finally {
      setSavingAgendaAdminSlug(null);
    }
  }

  async function handleUpdateAdminWhatsAppCaps(tenant: any, patch: Record<string, any>) {
    setSavingWaCapsAdminSlug(tenant.slug);
    try {
      await apiFetch(`/api/admin/tenants/${tenant.slug}/whatsapp-capabilities`, {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      await onRefreshSession();
      showToast(`Recursos do WhatsApp/IA atualizados para ${tenant.name}.`);
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar funções do WhatsApp.');
    } finally {
      setSavingWaCapsAdminSlug(null);
    }
  }

  function handleSelectSimImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setSimImage(String(reader.result || ''));
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleSelectSimAudio(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Áudio excede o limite de 10 MB para simulação.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSimAudio(String(reader.result || ''));
      setSimAudioName(file.name);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  function handleSelectSimDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Documento excede o limite de 10 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSimDocument({
        base64: String(reader.result || ''),
        fileName: file.name,
        mimeType: file.type || 'application/pdf'
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleSimulateChat(e: React.FormEvent) {
    e.preventDefault();
    if (!simMessage.trim() && !simImage && !simAudio && !simDocument) return;
    setSimLoading(true);
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/test-chat`, {
        method: 'POST',
        body: JSON.stringify({
          message: simMessage,
          media: simImage || undefined,
          audio: simAudio || undefined,
          document: simDocument || undefined,
          customerPhone: simPhone.trim() || '5551988887777'
        })
      });
      setSimResult(res.response);
      setSimImage(null);
      setSimAudio(null);
      setSimAudioName('');
      setSimDocument(null);
      loadTenantData(selectedTenant.slug);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setSimLoading(false);
    }
  }

  async function handleSendInboxReply(customerPhone: string, attendantName?: string) {
    const text = (inboxReplyDrafts[customerPhone] || '').trim();
    if (!text) return;
    setSendingInboxPhone(customerPhone);
    try {
      await apiFetch(`/api/tenants/${selectedTenant.slug}/inbox/reply`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone, text, attendantName: attendantName || user?.name || '' })
      });
      setInboxReplyDrafts((prev) => ({ ...prev, [customerPhone]: '' }));
      await loadTenantData(selectedTenant.slug);
      showToast('Resposta humana enviada e registrada na conversa.');
    } catch (err: any) {
      showToast(err.message || 'Erro ao enviar resposta.');
    } finally {
      setSendingInboxPhone(null);
    }
  }

  async function handleSendInboxReview(customerPhone: string) {
    if (!selectedTenant) return;
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/inbox/send-review`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone })
      });
      await loadTenantData(selectedTenant.slug);
      showToast(
        res.googleReviewUrl
          ? 'Link de avaliação Google Meu Negócio enviado na conversa!'
          : 'Enquete de avaliação CSAT enviada na conversa!'
      );
    } catch (err: any) {
      showToast(err.message || 'Erro ao enviar convite de avaliação.');
    }
  }

  async function handleSendInboxLocation(customerPhone: string) {
    if (!selectedTenant) return;
    try {
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/inbox/send-location`, {
        method: 'POST',
        body: JSON.stringify({ customerPhone })
      });
      await loadTenantData(selectedTenant.slug);
      showToast(
        res.type === 'native_pin'
          ? 'Pin clicável no mapa enviado ao cliente!'
          : 'Endereço / link do mapa enviado ao cliente!'
      );
    } catch (err: any) {
      showToast(err.message || 'Erro ao enviar localização.');
    }
  }

  async function handleUpdateBotFeatures(patch: Partial<typeof botFeatures>) {
    if (!selectedTenant) return;
    const next = { ...botFeatures, ...patch };
    setBotFeatures(next);
    setSavingBotFeatures(true);
    try {
      const currentSettings = getTenantSettingsObj(selectedTenant);
      const res = await apiFetch(`/api/tenants/${selectedTenant.slug}/settings`, {
        method: 'PUT',
        body: JSON.stringify({
          settings: {
            ...currentSettings,
            botFeatures: next
          }
        })
      });
      if (res.tenant) {
        setSelectedTenant(res.tenant);
      }
      await onRefreshSession();
      showToast('Configurações inteligentes do bot atualizadas!');
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar recursos do bot.');
    } finally {
      setSavingBotFeatures(false);
    }
  }

  function handleQuickCreateFromDemand(itemName: string) {
    if (enabledModules.includes('stock')) {
      selectTab('catalog');
      openCreateCatalog(itemName);
    } else if (enabledModules.includes('services')) {
      selectTab('services');
      openCreateService();
      setSrvForm((prev: any) => ({ ...prev, name: itemName }));
    }
  }

  // Filtros e Ordenações inteligentes
  const filteredServices = [...services]
    .filter((srv) => {
      if (filterBy !== 'all' && srv.category !== filterBy) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          srv.name?.toLowerCase().includes(q) ||
          srv.category?.toLowerCase().includes(q) ||
          srv.description?.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'alpha-asc') return a.name.localeCompare(b.name);
      if (sortBy === 'alpha-desc') return b.name.localeCompare(a.name);
      if (sortBy === 'price-desc') return Number(b.price) - Number(a.price);
      return 0;
    });

  const filteredAppointments = [...appointments]
    .filter((appt) => {
      if (filterBy !== 'all' && appt.status !== filterBy) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          appt.customerName?.toLowerCase().includes(q) ||
          appt.customerPhone?.toLowerCase().includes(q) ||
          appt.service?.name?.toLowerCase().includes(q) ||
          appt.professional?.name?.toLowerCase().includes(q) ||
          appt.variantLabel?.toLowerCase().includes(q) ||
          appt.notes?.toLowerCase().includes(q) ||
          appt.id?.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'alpha-asc') return a.customerName.localeCompare(b.customerName);
      if (sortBy === 'alpha-desc') return b.customerName.localeCompare(a.customerName);
      if (sortBy === 'price-desc') {
        const pB = Number(b.agreedPrice ?? b.service?.price ?? 0);
        const pA = Number(a.agreedPrice ?? a.service?.price ?? 0);
        return pB - pA;
      }
      return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    });

  // Lista de Ciclos de Retorno / Recorrência (Feature 4)
  const returnAppointments = [...appointments]
    .filter((appt) => Boolean(appt.returnDueAt || appt.service?.returnCycleDays))
    .sort((a, b) => {
      const dA = a.returnDueAt ? new Date(a.returnDueAt).getTime() : Infinity;
      const dB = b.returnDueAt ? new Date(b.returnDueAt).getTime() : Infinity;
      return dA - dB;
    });

  const dueReturnsCount = returnAppointments.filter((appt) => {
    if (!appt.returnDueAt || appt.returnNotified) return false;
    const limit = Date.now() + 7 * 24 * 60 * 60 * 1000;
    return new Date(appt.returnDueAt).getTime() <= limit;
  }).length;

  const filteredCatalog = [...catalog]
    .filter((item) => {
      if (filterBy !== 'all' && (item.category || 'Geral') !== filterBy) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.name?.toLowerCase().includes(q) ||
          item.code?.toLowerCase().includes(q) ||
          item.ean?.toLowerCase().includes(q) ||
          item.brand?.toLowerCase().includes(q) ||
          item.category?.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'alpha-asc') return a.name.localeCompare(b.name);
      if (sortBy === 'alpha-desc') return b.name.localeCompare(a.name);
      if (sortBy === 'price-desc') return Number(b.price) - Number(a.price);
      return 0;
    });

  // Totais da Equipe & Comissões
  const totalTeamRevenue = professionals.reduce((acc, p) => acc + Number(p.totalRevenue || 0), 0);
  const totalTeamCommission = professionals.reduce((acc, p) => acc + Number(p.totalCommission || 0), 0);

  // Serviço atualmente selecionado no formulário de agendamento
  const selectedServiceInAppt = services.find((s) => s.id === apptForm.serviceId) || null;
  const selectedServiceVariants: ServiceVariant[] = Array.isArray(selectedServiceInAppt?.variants)
    ? selectedServiceInAppt.variants
    : [];

  function renderMedPetToolbar(options: {
    title?: string;
    subtitle?: string;
    viewToggle?: React.ReactNode;
    searchPlaceholder: string;
    filterOptions?: { key: string; label: string }[];
    primaryButtonLabel: string;
    onPrimaryClick: () => void;
    secondaryActions?: Array<{
      id: string;
      label: string;
      description: string;
      icon: React.ReactNode;
      onClick: () => void;
    }>;
  }) {
    const activeFilterLabel =
      options.filterOptions?.find((f) => f.key === filterBy)?.label || 'Filtrar';

    const activeMobileSortOpt =
      DASHBOARD_SORT_OPTIONS.find((opt) => opt.key === sortBy) || DASHBOARD_SORT_OPTIONS[0];
    const ActiveMobileSortIcon = sortBy === 'recent' ? Filter : activeMobileSortOpt.icon;

    const mobileSortShort: Record<string, string> = {
      recent: 'Filtrar',
      'alpha-asc': 'A-Z',
      'alpha-desc': 'Z-A',
      'price-desc': 'Valor'
    };

    const hasFilters = Boolean(options.filterOptions && options.filterOptions.length > 0);
    const hasSecondary = Boolean(options.secondaryActions && options.secondaryActions.length > 0);
    const mobileActionCols =
      hasFilters && hasSecondary ? 'grid-cols-3' : hasFilters || hasSecondary ? 'grid-cols-2' : 'grid-cols-1';

    return (
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5">
        {/* VERSÃO MOBILE (< md): 3 linhas simétricas de ponta a ponta (zero espaço vazio) */}
        <div className="md:hidden w-full space-y-3" data-testid="mobile-section-toolbar">
          {/* Linha 1: Título à esquerda + CTA Principal NEO Volt à direita */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              {options.title && (
                <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight truncate">
                  {options.title}
                </h2>
              )}
            </div>
            <button
              type="button"
              onClick={options.onPrimaryClick}
              className="nx-btn-primary h-11 pl-3.5 pr-[18px] text-xs leading-none shrink-0 active:scale-[0.98]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="leading-none">{options.primaryButtonLabel}</span>
            </button>
          </div>

          {/* Linha 2: Busca inline direta em 1 toque (16px sem zoom iOS) + Alternador Visual */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center gap-2 h-11 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] focus-within:border-[var(--nx-primary)] focus-within:ring-2 focus-within:ring-[var(--nx-primary-ring)] transition-all">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] shrink-0" />
              <input
                type="text"
                inputMode="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={options.searchPlaceholder}
                className="w-full min-w-0 bg-transparent text-[15px] text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="w-6 h-6 rounded-full bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] flex items-center justify-center shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {options.viewToggle && <div className="shrink-0">{options.viewToggle}</div>}
          </div>

          {/* Linha 3: Grade uniforme 100% largura (Filtrar | Ordenar | Estoque) */}
          <div className={`grid ${mobileActionCols} gap-2 w-full`}>
            {hasFilters && (
              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                data-testid="mobile-toolbar-filter-btn"
                className={`nx-btn-sort !h-11 !w-full !justify-center !rounded-xl !px-3 text-xs font-semibold leading-none active:scale-[0.98] ${
                  filterBy !== 'all' ? 'nx-btn-sort--active' : ''
                }`}
              >
                <Filter className="w-4 h-4 shrink-0" />
                <span className="truncate leading-none">
                  {filterBy === 'all' ? 'Filtrar' : activeFilterLabel}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSortOpen(true)}
              data-testid="mobile-toolbar-sort-btn"
              className={`nx-btn-sort !h-11 !w-full !justify-center !rounded-xl !px-3 text-xs font-semibold leading-none active:scale-[0.98] ${
                sortBy !== 'recent' ? 'nx-btn-sort--active' : ''
              }`}
            >
              <ActiveMobileSortIcon className="w-4 h-4 shrink-0" />
              <span className="truncate leading-none">{mobileSortShort[sortBy] || 'Filtrar'}</span>
            </button>

            {hasSecondary && (
              <button
                type="button"
                onClick={() => setStockActionsSheetOpen(true)}
                data-testid="mobile-toolbar-actions-btn"
                className="nx-btn-sort !h-11 !w-full !justify-center !rounded-xl !px-3 text-xs font-semibold leading-none active:scale-[0.98]"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span className="truncate leading-none">Estoque</span>
              </button>
            )}
          </div>

          {/* Chip rápido para limpar filtro ativo em 1 toque */}
          {filterBy !== 'all' && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--nx-primary-soft)] border border-[var(--nx-border)] text-xs">
              <span className="font-semibold text-[var(--nx-text)] truncate">
                Filtro: {activeFilterLabel}
              </span>
              <button
                type="button"
                onClick={() => setFilterBy('all')}
                className="inline-flex items-center gap-1 font-semibold text-[var(--nx-text)] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                Limpar
              </button>
            </div>
          )}

          {/* Bottom Sheet Mobile: Filtrar */}
          {filterOpen &&
            hasFilters &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[9998] flex flex-col justify-end"
                data-testid="mobile-filter-sheet"
              >
                <div
                  onClick={() => setFilterOpen(false)}
                  className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Filtrar registros"
                  className="relative z-10 w-full max-h-[75svh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
                  style={{ paddingBottom: 'calc(18px + env(safe-area-inset-bottom))' }}
                >
                  <div className="pt-3 pb-2.5 px-4 border-b border-[var(--nx-border)] shrink-0">
                    <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-[var(--nx-text)]">Filtrar por</span>
                      <button
                        type="button"
                        onClick={() => setFilterOpen(false)}
                        className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)]"
                        aria-label="Fechar filtro"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="overflow-y-auto p-3 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterBy('all');
                        setFilterOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm font-semibold flex items-center justify-between ${
                        filterBy === 'all'
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                      }`}
                    >
                      <span>Todos os registros</span>
                      {filterBy === 'all' && <Check className="w-4 h-4" />}
                    </button>
                    {options.filterOptions!.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => {
                          setFilterBy(f.key);
                          setFilterOpen(false);
                        }}
                        className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm font-medium flex items-center justify-between ${
                          filterBy === f.key
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent font-semibold'
                            : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                        }`}
                      >
                        <span className="truncate">{f.label}</span>
                        {filterBy === f.key && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              </div>,
              document.body
            )}

          {/* Bottom Sheet Mobile: Ordenar */}
          {sortOpen &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[9998] flex flex-col justify-end"
                data-testid="mobile-sort-sheet"
              >
                <div
                  onClick={() => setSortOpen(false)}
                  className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Ordenar registros"
                  className="relative z-10 w-full rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
                  style={{ paddingBottom: 'calc(18px + env(safe-area-inset-bottom))' }}
                >
                  <div className="pt-3 pb-2.5 px-4 border-b border-[var(--nx-border)]">
                    <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-[var(--nx-text)]">Ordenar por</span>
                      <button
                        type="button"
                        onClick={() => setSortOpen(false)}
                        className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)]"
                        aria-label="Fechar ordenação"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="p-3 space-y-1.5">
                    {DASHBOARD_SORT_OPTIONS.map((opt) => {
                      const OptIcon = opt.icon;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setSortBy(opt.key as any);
                            setSortOpen(false);
                          }}
                          className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm font-medium flex items-center justify-between ${
                            sortBy === opt.key
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent font-semibold'
                              : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2.5">
                            <OptIcon className="w-4 h-4 shrink-0" />
                            <span>{opt.label}</span>
                          </span>
                          {sortBy === opt.key && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>,
              document.body
            )}

          {/* Bottom Sheet Mobile: Ações de Estoque (Importar Planilha / Atualizar Preços PDV) */}
          {stockActionsSheetOpen &&
            hasSecondary &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className="md:hidden fixed inset-0 z-[9998] flex flex-col justify-end"
                data-testid="mobile-stock-actions-sheet"
              >
                <div
                  onClick={() => setStockActionsSheetOpen(false)}
                  className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Ações de estoque"
                  className="relative z-10 w-full rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
                  style={{ paddingBottom: 'calc(18px + env(safe-area-inset-bottom))' }}
                >
                  <div className="pt-3 pb-2.5 px-4 border-b border-[var(--nx-border)]">
                    <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
                    <div className="flex items-center justify-between">
                      <span className="text-base font-bold text-[var(--nx-text)]">
                        Ações de estoque
                      </span>
                      <button
                        type="button"
                        onClick={() => setStockActionsSheetOpen(false)}
                        className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)]"
                        aria-label="Fechar ações"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="p-3.5 space-y-2.5">
                    {options.secondaryActions!.map((act) => (
                      <button
                        key={act.id}
                        type="button"
                        onClick={() => {
                          setStockActionsSheetOpen(false);
                          act.onClick();
                        }}
                        className="w-full p-4 rounded-2xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] flex items-center gap-3.5 text-left active:scale-[0.99] transition-transform"
                      >
                        <span className="w-11 h-11 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center shrink-0">
                          {act.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--nx-text)]">
                            {act.label}
                          </div>
                          <div className="text-xs text-[var(--nx-muted)] mt-0.5 leading-snug">
                            {act.description}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>

        {/* VERSÃO DESKTOP (md+): Barra horizontal original 100% preservada */}
        <div className="hidden md:flex flex-wrap items-center justify-between gap-4 w-full">
          <div className="flex items-center gap-3 min-w-0">
            <div>
              {options.title && (
                <h2 className="text-lg font-bold text-[var(--nx-text)]">{options.title}</h2>
              )}
            </div>
            {options.viewToggle}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {hasSecondary && (
              <>
                {options.secondaryActions!.map((act) => (
                  <button
                    key={act.id}
                    type="button"
                    onClick={act.onClick}
                    className="nx-btn-sort !pl-3 !pr-3.5"
                  >
                    {act.icon}
                    <span className="leading-none">{act.label}</span>
                  </button>
                ))}
                <div className="h-6 w-px bg-[var(--nx-border)] mx-0.5" />
              </>
            )}

            <div className="nx-sort-wrapper" ref={searchWrapRef}>
              <button
                type="button"
                className={`nx-btn-sort ${
                  searchQuery ? 'nx-btn-sort--active !pl-3 !pr-3.5' : '!w-10 !px-0 justify-center'
                }`}
                onClick={() => {
                  setSearchExpanded((o) => !o);
                  if (!searchExpanded) setTimeout(() => searchInputRef.current?.focus(), 50);
                }}
                aria-label="Pesquisar"
              >
                <Search className="w-4 h-4 shrink-0" />
                {searchQuery ? <span className="max-w-[110px] truncate leading-none">{searchQuery}</span> : null}
              </button>

              {searchExpanded && (
                <div className="nx-sort-dropdown" style={{ minWidth: '290px', padding: '8px' }}>
                  <div className="flex items-center gap-2 h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)]">
                    <Search className="w-3.5 h-3.5 text-[var(--nx-subtle)] shrink-0" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      placeholder={options.searchPlaceholder}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full bg-transparent text-xs text-[var(--nx-text)] outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          searchInputRef.current?.focus();
                        }}
                        className="text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {hasFilters && (
              <div className="nx-sort-wrapper" ref={filterWrapRef}>
                {filterBy === 'all' ? (
                  <button
                    type="button"
                    className="nx-btn-sort !pl-3 !pr-3.5"
                    onClick={() => setFilterOpen((o) => !o)}
                  >
                    <Filter className="w-4 h-4 shrink-0" />
                    <span className="leading-none">Filtrar</span>
                  </button>
                ) : (
                  <div className="nx-filter-active-group">
                    <button
                      type="button"
                      className="nx-btn-sort nx-btn-sort--active !pl-3 !pr-3.5"
                      onClick={() => setFilterOpen((o) => !o)}
                    >
                      <Filter className="w-4 h-4 shrink-0" />
                      <span className="leading-none">{activeFilterLabel}</span>
                    </button>
                    <button
                      type="button"
                      className="nx-btn-filter-clear"
                      onClick={() => setFilterBy('all')}
                      aria-label="Limpar filtro"
                      title="Limpar filtro"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {filterOpen && (
                  <ul className="nx-sort-dropdown">
                    <li>
                      <button
                        type="button"
                        className={`nx-sort-option ${filterBy === 'all' ? 'nx-sort-option--active' : ''}`}
                        onClick={() => {
                          setFilterBy('all');
                          setFilterOpen(false);
                        }}
                      >
                        Todos os registros
                      </button>
                    </li>
                    {options.filterOptions!.map((f) => (
                      <li key={f.key}>
                        <button
                          type="button"
                          className={`nx-sort-option ${filterBy === f.key ? 'nx-sort-option--active' : ''}`}
                          onClick={() => {
                            setFilterBy(f.key);
                            setFilterOpen(false);
                          }}
                        >
                          {f.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <NeoSortButton
              value={sortBy}
              options={DASHBOARD_SORT_OPTIONS}
              onChange={(key) => setSortBy(key as any)}
              defaultLabel="Filtrar"
              resetKey={activeTab}
              testId="desktop-toolbar-sort-btn"
            />

            <button
              type="button"
              onClick={options.onPrimaryClick}
              className="nx-btn-primary h-10 pl-3.5 pr-[18px] text-xs leading-none"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="leading-none">{options.primaryButtonLabel}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderCoupledTemplatesSidePanel(
    isOpen: boolean,
    onClose: () => void,
    currentText: string,
    onToggleInstruction: (snippet: string) => void,
    bare = false
  ) {
    const matchingTemplates = templates.filter(
      (t) =>
        t.name.toLowerCase().includes(templateSearch.toLowerCase()) ||
        t.instruction.toLowerCase().includes(templateSearch.toLowerCase())
    );

    const templatesBody = (
      <>
          <div className="min-[901px]:hidden pt-3 pb-1 flex justify-center shrink-0">
            <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
          </div>
          <div className="px-5 py-3.5 sm:py-4 border-b border-[var(--nx-border)] flex items-center justify-between shrink-0">
            <div>
              <h3 className="text-sm font-bold text-[var(--nx-text)]">Modelos Salvos</h3>
              <p className="text-[11px] text-[var(--nx-subtle)] mt-0.5">Clique para inserir ou remover</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-full sm:rounded-lg bg-[var(--nx-surface-alt)] sm:bg-transparent flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
              aria-label="Fechar modelos salvos"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

        <div className="flex-1 overflow-y-auto">
          {creatingTemplate ? (
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[var(--nx-muted)] mb-1.5">
                  Título curto do modelo (ex: Confirmar acesso)
                </label>
                <input
                  type="text"
                  value={newTemplateTitle}
                  onChange={(e) => setNewTemplateTitle(e.target.value)}
                  placeholder="Ex: Confirmar portaria ou endereço"
                  className="w-full h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none focus:border-[var(--nx-primary)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--nx-muted)] mb-1.5">
                  Texto completo da observação
                </label>
                <textarea
                  rows={5}
                  value={newTemplateText}
                  onChange={(e) => setNewTemplateText(e.target.value)}
                  placeholder="Digite a observação padrão para inserir rapidamente..."
                  className="w-full p-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none focus:border-[var(--nx-primary)] resize-none"
                />
              </div>
            </div>
          ) : (
            <>
              <div className="p-3 border-b border-[var(--nx-border)]">
                <div className="flex items-center gap-2 h-8 px-2.5 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-surface)]">
                  <Search className="w-3.5 h-3.5 text-[var(--nx-subtle)]" />
                  <input
                    type="text"
                    value={templateSearch}
                    onChange={(e) => setTemplateSearch(e.target.value)}
                    placeholder="Buscar modelo..."
                    className="w-full bg-transparent text-xs text-[var(--nx-text)] outline-none"
                  />
                </div>
              </div>

              <ul className="divide-y divide-[var(--nx-border)]">
                {matchingTemplates.map((tpl) => {
                  const isActive = currentText.includes(tpl.instruction);
                  return (
                    <li
                      key={tpl.id}
                      className={`group relative transition-colors ${
                        isActive ? 'bg-[var(--nx-primary-soft)]' : 'hover:bg-[var(--nx-surface-alt)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleInstruction(tpl.instruction)}
                        className="w-full text-left p-3.5 pr-10"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isActive ? 'bg-[var(--nx-primary)]' : 'bg-[var(--nx-border-strong)]'
                            }`}
                          />
                          <strong className="text-xs font-semibold text-[var(--nx-text)]">
                            {tpl.name}
                          </strong>
                        </div>
                        <p className="text-[11px] text-[var(--nx-muted)] line-clamp-2 mt-1">
                          {tpl.instruction}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTemplateId(tpl.id);
                          setNewTemplateTitle(tpl.name);
                          setNewTemplateText(tpl.instruction);
                          setCreatingTemplate(true);
                        }}
                        className="opacity-0 group-hover:opacity-100 absolute right-2.5 top-3 w-7 h-7 rounded-lg border-0 bg-transparent hover:bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center justify-center transition-opacity"
                        title="Editar modelo"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
                {matchingTemplates.length === 0 && (
                  <li className="p-6 text-center text-xs text-[var(--nx-subtle)]">
                    Nenhuma observação padrão salva ainda.
                  </li>
                )}
              </ul>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-end gap-2.5">
          {creatingTemplate ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setCreatingTemplate(false);
                  setEditingTemplateId(null);
                  setNewTemplateTitle('');
                  setNewTemplateText('');
                }}
                className="px-4 py-2 text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveTemplate}
                className="nx-btn-primary px-4 py-2 text-xs"
              >
                Salvar modelo
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setCreatingTemplate(true)}
              className="w-full py-2.5 text-xs font-semibold text-[var(--nx-primary)] border border-dashed border-[var(--nx-primary)] rounded-xl hover:bg-[var(--nx-primary-soft)] transition-colors flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Novo Modelo Padrão
            </button>
          )}
        </div>
      </>
    );

    if (bare) {
      return templatesBody;
    }

    return (
      <>
        {isOpen && (
          <div
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 z-[10015] bg-black/50 backdrop-blur-[2px] min-[901px]:hidden"
          />
        )}
        <div className={`nx-modal-side-panel ${isOpen ? 'open' : ''}`}>
          {templatesBody}
        </div>
      </>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--nx-bg)] text-[var(--nx-text)] flex flex-col md:flex-row transition-colors">
      {toast && (
        <div className="fixed bottom-24 md:bottom-5 left-4 right-4 md:left-auto md:right-5 z-50 px-4 py-3 rounded-xl bg-[var(--nx-text)] text-[var(--nx-bg)] text-xs font-medium shadow-lg border border-[var(--nx-border-strong)] animate-fade-up text-center md:text-left">
          {toast}
        </div>
      )}

      {/* TOPO COMPACTO ESTILO APP NATIVO MOBILE (< md) — fundido sem corte à barra iOS/Safari */}
      <header
        data-testid="mobile-dashboard-topbar"
        className="md:hidden sticky top-0 z-30 bg-[var(--nx-bg)]/92 backdrop-blur-xl border-b border-[var(--nx-border)] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2"
      >
        <button
          type="button"
          onClick={() => selectTab('overview')}
          aria-label="NEO — Ir para Resumo"
          className="inline-flex items-center active:opacity-80 transition-opacity shrink-0"
        >
          <NeoxyLogo variant="lockup" height={17} />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <GlobalSearchPopover
            variant="ghost"
            enabledModules={enabledModules}
            isSuperAdmin={user?.role === 'SUPER_ADMIN'}
            catalog={catalog}
            services={services}
            contacts={contacts}
            quickReplies={quickReplies}
            onSelectResult={(item: SearchableItem) => {
              selectTab(item.tab, item.expandMenu);
              if (item.prefillSearch) {
                setSearchQuery(item.prefillSearch);
                setSearchExpanded(true);
              }
            }}
          />
          <NotificationsPopover
            variant="ghost"
            isSuperAdmin={user?.role === 'SUPER_ADMIN'}
            selectedTenantSlug={selectedTenant?.slug}
            tenants={tenants}
            onNavigateTab={(tab) => {
              selectTab(tab);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onToast={(msg) => {
              setToast(msg);
              setTimeout(() => setToast(null), 3500);
            }}
          />
          <ThemeToggle variant="ghost" />
        </div>
      </header>

      {/* SIDEBAR ERP COLAPSÁVEL (APENAS DESKTOP md+ — NO MOBILE USA DOCK INFERIOR NATIVO) */}
      <aside
        className={`hidden md:flex w-full ${
          sidebarCollapsed ? 'md:w-[74px]' : 'md:w-64'
        } md:sticky md:top-0 md:h-screen bg-[var(--nx-surface)] border-r border-[var(--nx-border)] flex-col justify-between shrink-0 transition-all duration-200`}
      >
        <div
          className={`${
            sidebarCollapsed ? 'p-3' : 'pl-4 sm:pl-5 pr-2.5 sm:pr-3.5 py-4 sm:py-5'
          } flex-1 overflow-y-auto min-h-0 nx-sidebar-scroll`}
        >
          <div
            className={`${
              sidebarCollapsed
                ? 'flex flex-col items-center gap-2'
                : 'flex items-center justify-between gap-2'
            } mb-4 pb-3.5 border-b border-[var(--nx-border)]`}
          >
            {/* Logo NEO */}
            <div
              className="flex items-center cursor-pointer shrink-0"
              onClick={() => selectTab('overview')}
              data-tooltip={sidebarCollapsed ? 'NEO — Resumo' : undefined}
              data-tooltip-placement="right"
            >
              {sidebarCollapsed ? (
                <div className="w-9 h-9 rounded-xl nx-volt-badge flex items-center justify-center shadow-sm shrink-0">
                  <NeoxyLogo variant="cube" height={20} tone="black" />
                </div>
              ) : (
                <NeoxyLogo variant="lockup" height={16} />
              )}
            </div>

            {/* 3 botões ghost quadrados arredondados (h-8 w-8 rounded-lg): Pesquisar, Sino e Recolher/Expandir sidebar */}
            <div
              className={`flex items-center ${
                sidebarCollapsed ? 'flex-col gap-1' : 'gap-0.5 shrink-0'
              }`}
            >
              <GlobalSearchPopover
                variant="ghost"
                enabledModules={enabledModules}
                isSuperAdmin={user?.role === 'SUPER_ADMIN'}
                catalog={catalog}
                services={services}
                contacts={contacts}
                quickReplies={quickReplies}
                onSelectResult={(item: SearchableItem) => {
                  selectTab(item.tab, item.expandMenu);
                  if (item.prefillSearch) {
                    setSearchQuery(item.prefillSearch);
                    setSearchExpanded(true);
                  }
                }}
              />
              <NotificationsPopover
                variant="ghost"
                isSuperAdmin={user?.role === 'SUPER_ADMIN'}
                selectedTenantSlug={selectedTenant?.slug}
                tenants={tenants}
                onNavigateTab={(tab) => {
                  selectTab(tab);
                }}
                onToast={(msg) => {
                  setToast(msg);
                  setTimeout(() => setToast(null), 3500);
                }}
              />
              {sidebarCollapsed ? (
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  className="hidden md:flex h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors items-center justify-center shrink-0"
                  data-tooltip="Expandir menu lateral"
                  data-tooltip-placement="right"
                  aria-label="Expandir menu lateral"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  className="hidden md:flex h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors items-center justify-center shrink-0"
                  title="Recolher menu lateral"
                  aria-label="Recolher menu lateral"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Navegação Adaptativa com Submenus Expansíveis */}
          <nav className="space-y-1.5">
            {/* Resumo */}
            <button
              type="button"
              onClick={() => selectTab('overview')}
              data-tooltip={sidebarCollapsed ? 'Resumo' : undefined}
              data-tooltip-placement="right"
              aria-label="Resumo"
              className={`w-full flex items-center ${
                sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
              } rounded-lg text-xs font-medium transition-colors ${
                activeTab === 'overview'
                  ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                  : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutDashboard className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span>Resumo</span>}
              </span>
            </button>

            {/* Grupo Expansível: WhatsApp */}
            <div>
              <button
                type="button"
                data-sidebar-flyout-trigger
                onClick={(e) => {
                  if (sidebarCollapsed) {
                    openCollapsedFlyout(e, 'whatsapp');
                  } else {
                    toggleSidebarGroup('whatsapp');
                  }
                }}
                data-tooltip={
                  sidebarCollapsed && collapsedFlyout?.group !== 'whatsapp' ? 'WhatsApp' : undefined
                }
                data-tooltip-placement="right"
                aria-label="WhatsApp"
                aria-expanded={
                  sidebarCollapsed ? collapsedFlyout?.group === 'whatsapp' : expandedMenus.whatsapp
                }
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                } rounded-lg text-xs font-medium transition-colors ${
                  ['inbox', 'contacts'].includes(activeTab)
                    ? sidebarCollapsed
                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                      : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                    : sidebarCollapsed && collapsedFlyout?.group === 'whatsapp'
                    ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                    : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="relative inline-flex shrink-0">
                    <MessageSquare className="w-4 h-4 shrink-0" />
                    {sidebarCollapsed && metrics?.handoffSessions > 0 && (
                      <span
                        className={`${
                          ['inbox', 'contacts'].includes(activeTab)
                            ? 'nx-notif-dot-primary'
                            : 'nx-notif-dot'
                        } absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  {!sidebarCollapsed && <span>WhatsApp</span>}
                </span>
                {!sidebarCollapsed && (
                  <span className="flex items-center gap-1.5">
                    {metrics?.handoffSessions > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--nx-error)] text-white font-semibold text-[10px] tabular-data">
                        {metrics.handoffSessions}
                      </span>
                    )}
                    <span className="w-5 inline-flex items-center justify-center shrink-0">
                      <ChevronRight
                        className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                        data-open={expandedMenus.whatsapp ? 'true' : 'false'}
                      />
                    </span>
                  </span>
                )}
              </button>

              {!sidebarCollapsed && (
                <div
                  className="nx-submenu-collapse"
                  data-open={expandedMenus.whatsapp ? 'true' : 'false'}
                  aria-hidden={!expandedMenus.whatsapp}
                >
                  <div className="nx-submenu-collapse-inner">
                    <div className="nx-submenu-rail">
                      {[
                        { key: 'inbox', label: 'Conversas', count: inboxSessions.length },
                        {
                          key: 'contacts',
                          label: 'Contatos',
                          count: contacts.length
                        }
                      ].map((sub) => (
                        <button
                          key={sub.key}
                          type="button"
                          onClick={() => selectTab(sub.key)}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === sub.key
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>{sub.label}</span>
                          <span
                            className={`text-[10px] tabular-data ${
                              activeTab === sub.key ? 'opacity-90' : 'opacity-70'
                            }`}
                          >
                            {sub.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Grupo Expansível: Catálogo (quando módulo stock ativo) */}
            {enabledModules.includes('stock') && (
              <div>
                <button
                  type="button"
                  data-sidebar-flyout-trigger
                  onClick={(e) => {
                    if (sidebarCollapsed) {
                      openCollapsedFlyout(e, 'catalog');
                    } else {
                      toggleSidebarGroup('catalog');
                    }
                  }}
                  data-tooltip={
                    sidebarCollapsed && collapsedFlyout?.group !== 'catalog' ? 'Catálogo' : undefined
                  }
                  data-tooltip-placement="right"
                  aria-label="Catálogo"
                  aria-expanded={
                    sidebarCollapsed ? collapsedFlyout?.group === 'catalog' : expandedMenus.catalog
                  }
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-lg text-xs font-medium transition-colors ${
                    activeTab === 'catalog' ||
                    activeTab === 'catalog_popular' ||
                    activeTab === 'catalog_opportunities' ||
                    (activeTab === 'promotions' && (activePromotionsGroup === 'catalog' || !enabledModules.includes('services')))
                      ? sidebarCollapsed
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                      : sidebarCollapsed && collapsedFlyout?.group === 'catalog'
                      ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                      : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Package className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span>Catálogo</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="w-5 inline-flex items-center justify-center shrink-0">
                      <ChevronRight
                        className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                        data-open={expandedMenus.catalog ? 'true' : 'false'}
                      />
                    </span>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <div
                    className="nx-submenu-collapse"
                    data-open={expandedMenus.catalog ? 'true' : 'false'}
                    aria-hidden={!expandedMenus.catalog}
                  >
                    <div className="nx-submenu-collapse-inner">
                      <div className="nx-submenu-rail">
                        <button
                          type="button"
                          onClick={() => selectTab('catalog')}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'catalog'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Produtos & Estoque</span>
                          <span className="text-[10px] tabular-data opacity-80">{catalog.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('promotions', 'catalog')}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'promotions' && (activePromotionsGroup === 'catalog' || !enabledModules.includes('services'))
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Promoções & Ofertas</span>
                          <span className="text-[10px] tabular-data opacity-80">
                            {promotions.filter((p) => p.active).length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('catalog_popular')}
                          data-testid="sidebar-catalog-popular"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'catalog_popular'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Mais Procurados</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('catalog_opportunities')}
                          data-testid="sidebar-catalog-opportunities"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'catalog_opportunities'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Oportunidades</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Grupo Expansível: Serviços (quando módulo services ativo) */}
            {enabledModules.includes('services') && (
              <div>
                <button
                  type="button"
                  data-sidebar-flyout-trigger
                  onClick={(e) => {
                    if (sidebarCollapsed) {
                      openCollapsedFlyout(e, 'services');
                    } else {
                      toggleSidebarGroup('services');
                    }
                  }}
                  data-tooltip={
                    sidebarCollapsed && collapsedFlyout?.group !== 'services' ? 'Serviços' : undefined
                  }
                  data-tooltip-placement="right"
                  aria-label="Serviços"
                  aria-expanded={
                    sidebarCollapsed ? collapsedFlyout?.group === 'services' : expandedMenus.services
                  }
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-lg text-xs font-medium transition-colors ${
                    activeTab === 'services' ||
                    activeTab === 'services_popular' ||
                    activeTab === 'services_opportunities' ||
                    (activeTab === 'promotions' && (activePromotionsGroup === 'services' || !enabledModules.includes('stock')))
                      ? sidebarCollapsed
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                      : sidebarCollapsed && collapsedFlyout?.group === 'services'
                      ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                      : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Scissors className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span>Serviços</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="w-5 inline-flex items-center justify-center shrink-0">
                      <ChevronRight
                        className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                        data-open={expandedMenus.services ? 'true' : 'false'}
                      />
                    </span>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <div
                    className="nx-submenu-collapse"
                    data-open={expandedMenus.services ? 'true' : 'false'}
                    aria-hidden={!expandedMenus.services}
                  >
                    <div className="nx-submenu-collapse-inner">
                      <div className="nx-submenu-rail">
                        <button
                          type="button"
                          onClick={() => selectTab('services')}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'services'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Grade de Serviços</span>
                          <span className="text-[10px] tabular-data opacity-80">{services.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('promotions', 'services')}
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'promotions' && (activePromotionsGroup === 'services' || !enabledModules.includes('stock'))
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Promoções & Ofertas</span>
                          <span className="text-[10px] tabular-data opacity-80">
                            {promotions.filter((p) => p.active).length}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('services_popular')}
                          data-testid="sidebar-services-popular"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'services_popular'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Mais Procurados</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => selectTab('services_opportunities')}
                          data-testid="sidebar-services-opportunities"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'services_opportunities'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Oportunidades</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Grupo Expansível: Vendas (Vendas & Prospecção) */}
            {(enabledModules.includes('sales') || enabledModules.includes('prospecting')) && (
              <div>
                <button
                  type="button"
                  data-sidebar-flyout-trigger
                  onClick={(e) => {
                    if (sidebarCollapsed) {
                      openCollapsedFlyout(e, 'sales');
                    } else {
                      toggleSidebarGroup('sales');
                    }
                  }}
                  data-tooltip={
                    sidebarCollapsed && collapsedFlyout?.group !== 'sales' ? 'Vendas' : undefined
                  }
                  data-tooltip-placement="right"
                  aria-label="Vendas"
                  aria-expanded={
                    sidebarCollapsed ? collapsedFlyout?.group === 'sales' : expandedMenus.sales
                  }
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-lg text-xs font-medium transition-colors ${
                    ['sales', 'prospecting'].includes(activeTab)
                      ? sidebarCollapsed
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                      : sidebarCollapsed && collapsedFlyout?.group === 'sales'
                      ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                      : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className="relative inline-flex shrink-0">
                      <Store className="w-4 h-4 shrink-0" />
                    </span>
                    {!sidebarCollapsed && <span>Vendas</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="w-5 inline-flex items-center justify-center shrink-0">
                      <ChevronRight
                        className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                        data-open={expandedMenus.sales ? 'true' : 'false'}
                      />
                    </span>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <div
                    className="nx-submenu-collapse"
                    data-open={expandedMenus.sales ? 'true' : 'false'}
                    aria-hidden={!expandedMenus.sales}
                  >
                    <div className="nx-submenu-collapse-inner">
                      <div className="nx-submenu-rail">
                        {enabledModules.includes('sales') && (
                          <button
                            type="button"
                            onClick={() => selectTab('sales')}
                            data-testid="sidebar-sales-quotes"
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                              activeTab === 'sales'
                                ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                                : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            <span>Vendas</span>
                            <span className="text-[10px] tabular-data opacity-80">{salesQuotes.length}</span>
                          </button>
                        )}
                        {enabledModules.includes('prospecting') && (
                          <button
                            type="button"
                            onClick={() => selectTab('prospecting')}
                            data-testid="sidebar-sales-prospecting"
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                              activeTab === 'prospecting'
                                ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                                : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            <span>Prospecção</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Módulos Operacionais (Agenda e Cobranças) */}
            {[
              {
                key: 'appointments',
                label: 'Agenda',
                icon: Calendar,
                count: appointments.length,
                show: enabledModules.includes('appointments')
              },
              {
                key: 'documents',
                label: 'Cobranças',
                icon: CircleDollarSign,
                count: documents.length,
                show: enabledModules.includes('documents')
              }
            ]
              .filter((item) => item.show)
              .map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectTab(item.key)}
                    data-tooltip={sidebarCollapsed ? item.label : undefined}
                    data-tooltip-placement="right"
                    aria-label={item.label}
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                    } rounded-lg text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="relative inline-flex shrink-0">
                        <Icon className="w-4 h-4 shrink-0" />
                      </span>
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </span>
                    {!sidebarCollapsed && item.count !== undefined && (
                      <span className="w-5 inline-flex items-center justify-center text-[11px] tabular-data opacity-80 shrink-0">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}

            {/* Grupo Expansível: Pessoas (Equipe & Clientes) */}
            <div>
              <button
                type="button"
                data-sidebar-flyout-trigger
                onClick={(e) => {
                  if (sidebarCollapsed) {
                    openCollapsedFlyout(e, 'people');
                  } else {
                    toggleSidebarGroup('people');
                  }
                }}
                data-tooltip={
                  sidebarCollapsed && collapsedFlyout?.group !== 'people' ? 'Pessoas' : undefined
                }
                data-tooltip-placement="right"
                aria-label="Pessoas"
                aria-expanded={
                  sidebarCollapsed ? collapsedFlyout?.group === 'people' : expandedMenus.people
                }
                data-testid="sidebar-people-group"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                } rounded-lg text-xs font-medium transition-colors ${
                  ['professionals', 'clients'].includes(activeTab)
                    ? sidebarCollapsed
                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                      : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                    : sidebarCollapsed && collapsedFlyout?.group === 'people'
                    ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                    : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span>Pessoas</span>}
                </span>
                {!sidebarCollapsed && (
                  <span className="w-5 inline-flex items-center justify-center shrink-0">
                    <ChevronRight
                      className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                      data-open={expandedMenus.people ? 'true' : 'false'}
                    />
                  </span>
                )}
              </button>

              {!sidebarCollapsed && (
                <div
                  className="nx-submenu-collapse"
                  data-open={expandedMenus.people ? 'true' : 'false'}
                  aria-hidden={!expandedMenus.people}
                >
                  <div className="nx-submenu-collapse-inner">
                    <div className="nx-submenu-rail">
                      {enabledModules.includes('services') && (
                        <button
                          type="button"
                          onClick={() => selectTab('professionals')}
                          data-testid="sidebar-people-team"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'professionals'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Equipe</span>
                          <span className="text-[10px] tabular-data opacity-80">
                            {professionals.length}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => selectTab('clients')}
                        data-testid="sidebar-people-clients"
                        className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          activeTab === 'clients'
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                            : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        <span>Clientes</span>
                        <span className="text-[10px] tabular-data opacity-80">{clients.length}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Grupo Expansível: Web (Links & Presença Digital) */}
            {enabledModules.includes('web_links') && (
              <div>
                <button
                  type="button"
                  data-sidebar-flyout-trigger
                  onClick={(e) => {
                    if (sidebarCollapsed) {
                      openCollapsedFlyout(e, 'web');
                    } else {
                      toggleSidebarGroup('web');
                    }
                  }}
                  data-tooltip={
                    sidebarCollapsed && collapsedFlyout?.group !== 'web' ? 'Web' : undefined
                  }
                  data-tooltip-placement="right"
                  aria-label="Web"
                  aria-expanded={
                    sidebarCollapsed ? collapsedFlyout?.group === 'web' : expandedMenus.web
                  }
                  data-testid="sidebar-web-group"
                  className={`w-full flex items-center ${
                    sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-lg text-xs font-medium transition-colors ${
                    activeTab === 'web_links'
                      ? sidebarCollapsed
                        ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                        : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                      : sidebarCollapsed && collapsedFlyout?.group === 'web'
                      ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                      : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span>Web</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="w-5 inline-flex items-center justify-center shrink-0">
                      <ChevronRight
                        className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                        data-open={expandedMenus.web ? 'true' : 'false'}
                      />
                    </span>
                  )}
                </button>

                {!sidebarCollapsed && (
                  <div
                    className="nx-submenu-collapse"
                    data-open={expandedMenus.web ? 'true' : 'false'}
                    aria-hidden={!expandedMenus.web}
                  >
                    <div className="nx-submenu-collapse-inner">
                      <div className="nx-submenu-rail">
                        <button
                          type="button"
                          onClick={() => selectTab('web_links')}
                          data-testid="sidebar-web-links"
                          className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                            activeTab === 'web_links'
                              ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                              : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          <span>Links</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Grupo Expansível: Configurações */}
            <div>
              <button
                type="button"
                data-sidebar-flyout-trigger
                onClick={(e) => {
                  if (sidebarCollapsed) {
                    openCollapsedFlyout(e, 'profile');
                  } else {
                    toggleSidebarGroup('profile');
                  }
                }}
                data-tooltip={
                  sidebarCollapsed && collapsedFlyout?.group !== 'profile' ? 'Configurações' : undefined
                }
                data-tooltip-placement="right"
                aria-label="Configurações"
                aria-expanded={
                  sidebarCollapsed ? collapsedFlyout?.group === 'profile' : expandedMenus.profile
                }
                data-testid="sidebar-configuracoes-btn"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2.5'
                } rounded-lg text-xs font-medium transition-colors ${
                  ['settings', 'ai_settings', 'profile_hours', 'whatsapp_sync'].includes(activeTab)
                    ? sidebarCollapsed
                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                      : 'bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] font-semibold'
                    : sidebarCollapsed && collapsedFlyout?.group === 'profile'
                    ? 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                    : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="relative inline-flex shrink-0">
                    <Settings className="w-4 h-4 shrink-0" />
                    {whatsappSyncStatus && !whatsappSyncStatus.isConnected && (
                      <span
                        className={`${
                          sidebarCollapsed &&
                          ['settings', 'ai_settings', 'profile_hours', 'whatsapp_sync'].includes(activeTab)
                            ? 'nx-notif-dot-primary'
                            : 'nx-notif-dot'
                        } absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  {!sidebarCollapsed && <span>Configurações</span>}
                </span>
                {!sidebarCollapsed && (
                  <span className="w-5 inline-flex items-center justify-center shrink-0">
                    <ChevronRight
                      className="w-3.5 h-3.5 opacity-70 nx-sidebar-chevron"
                      data-open={expandedMenus.profile ? 'true' : 'false'}
                    />
                  </span>
                )}
              </button>

              {!sidebarCollapsed && (
                <div
                  className="nx-submenu-collapse"
                  data-open={expandedMenus.profile ? 'true' : 'false'}
                  aria-hidden={!expandedMenus.profile}
                >
                  <div className="nx-submenu-collapse-inner">
                    <div className="nx-submenu-rail">
                      <button
                        type="button"
                        onClick={() => selectTab('whatsapp_sync')}
                        data-testid="sidebar-sync-btn"
                        className={`w-full flex items-center justify-between gap-2 text-left px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          activeTab === 'whatsapp_sync'
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                            : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        <span>Sincronização</span>
                        {whatsappSyncStatus && (
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              whatsappSyncStatus.isConnected
                                ? 'bg-emerald-500'
                                : 'bg-amber-500 animate-pulse'
                            }`}
                            title={
                              whatsappSyncStatus.isConnected
                                ? 'WhatsApp conectado'
                                : 'WhatsApp não sincronizado'
                            }
                          />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab('ai_settings')}
                        data-testid="sidebar-ai-settings-btn"
                        className={`w-full text-left px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          activeTab === 'ai_settings'
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                            : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        Ajustes da IA
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab('settings')}
                        data-testid="sidebar-modules-btn"
                        className={`w-full text-left px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          activeTab === 'settings'
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                            : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        Módulos
                      </button>
                      <button
                        type="button"
                        onClick={() => selectTab('profile_hours')}
                        data-testid="sidebar-dados-comerciais-btn"
                        className={`w-full text-left px-2.5 py-2 rounded-md text-[11.5px] font-medium transition-colors ${
                          activeTab === 'profile_hours'
                            ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                            : 'text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]'
                        }`}
                      >
                        Dados Comerciais
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {user.role === 'SUPER_ADMIN' && (
              <button
                type="button"
                onClick={() => selectTab('superadmin')}
                data-tooltip={sidebarCollapsed ? 'Super Admin' : undefined}
                data-tooltip-placement="right"
                aria-label="Super Admin"
                className={`w-full flex items-center ${
                  sidebarCollapsed ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2.5'
                } rounded-lg text-xs font-medium transition-colors mt-3 border-t border-[var(--nx-border)] pt-3 ${
                  activeTab === 'superadmin'
                    ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                    : 'text-[var(--nx-primary)] hover:bg-[var(--nx-surface-alt)]'
                }`}
              >
                <Lock className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span>Super Admin</span>}
              </button>
            )}
          </nav>
        </div>

        <div className={`${sidebarCollapsed ? 'p-3' : 'p-4'} border-t border-[var(--nx-border)] bg-[var(--nx-bg)]`}>
          {!sidebarCollapsed && (
            <div className="mb-3">
              <div className="text-xs font-semibold text-[var(--nx-text)] truncate">{user.name}</div>
              <div className="text-[11px] text-[var(--nx-subtle)] truncate tabular-data">{user.email}</div>
            </div>
          )}
          <div
            className={`flex items-center ${
              sidebarCollapsed ? 'flex-col gap-1.5' : 'gap-1.5'
            }`}
          >
            {sidebarCollapsed ? (
              <>
                <LanguageToggle variant="ghost" />
                <ThemeToggle variant="ghost" />
                <button
                  type="button"
                  onClick={() => {
                    setToken(null);
                    onLogout();
                  }}
                  data-tooltip="Sair"
                  data-tooltip-placement="right"
                  aria-label="Sair"
                  className="h-8 w-8 flex items-center justify-center rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setToken(null);
                    onLogout();
                  }}
                  aria-label="Sair"
                  className="flex-1 h-9 flex items-center justify-center gap-2 px-3 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] transition-colors"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sair</span>
                </button>
                <LanguageToggle variant="ghost" className="!h-9 !w-9" />
                <ThemeToggle variant="ghost" className="!h-9 !w-9" />
              </>
            )}
          </div>
        </div>
      </aside>

      {/* Menu lateral flutuante quando a sidebar desktop está contraída */}
      {sidebarCollapsed &&
        collapsedFlyout &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const group = collapsedFlyout.group;
            const titleMap: Record<typeof group, string> = {
              whatsapp: 'WhatsApp',
              catalog: 'Catálogo',
              services: 'Serviços',
              sales: 'Vendas',
              people: 'Pessoas',
              web: 'Web',
              profile: 'Configurações'
            };

            const items: Array<{
              key: string;
              label: string;
              count?: number;
              active: boolean;
              preferredGroup?: string;
              dot?: 'connected' | 'disconnected';
            }> =
              group === 'whatsapp'
                ? [
                    {
                      key: 'inbox',
                      label: 'Conversas',
                      count: inboxSessions.length,
                      active: activeTab === 'inbox'
                    },
                    {
                      key: 'contacts',
                      label: 'Contatos',
                      count: contacts.length,
                      active: activeTab === 'contacts'
                    }
                  ]
                : group === 'catalog'
                ? [
                    {
                      key: 'catalog',
                      label: 'Produtos & Estoque',
                      count: catalog.length,
                      active: activeTab === 'catalog'
                    },
                    {
                      key: 'promotions',
                      label: 'Promoções & Ofertas',
                      count: promotions.filter((p) => p.active).length,
                      active:
                        activeTab === 'promotions' &&
                        (activePromotionsGroup === 'catalog' || !enabledModules.includes('services')),
                      preferredGroup: 'catalog'
                    },
                    {
                      key: 'catalog_popular',
                      label: 'Mais Procurados',
                      active: activeTab === 'catalog_popular'
                    },
                    {
                      key: 'catalog_opportunities',
                      label: 'Oportunidades',
                      active: activeTab === 'catalog_opportunities'
                    }
                  ]
                : group === 'services'
                ? [
                    {
                      key: 'services',
                      label: 'Grade de Serviços',
                      count: services.length,
                      active: activeTab === 'services'
                    },
                    {
                      key: 'promotions',
                      label: 'Promoções & Ofertas',
                      count: promotions.filter((p) => p.active).length,
                      active:
                        activeTab === 'promotions' &&
                        (activePromotionsGroup === 'services' || !enabledModules.includes('stock')),
                      preferredGroup: 'services'
                    },
                    {
                      key: 'services_popular',
                      label: 'Mais Procurados',
                      active: activeTab === 'services_popular'
                    },
                    {
                      key: 'services_opportunities',
                      label: 'Oportunidades',
                      active: activeTab === 'services_opportunities'
                    }
                  ]
                : group === 'sales'
                ? [
                    ...(enabledModules.includes('sales')
                      ? [
                          {
                            key: 'sales',
                            label: 'Vendas',
                            count: salesQuotes.length,
                            active: activeTab === 'sales'
                          }
                        ]
                      : []),
                    ...(enabledModules.includes('prospecting')
                      ? [
                          {
                            key: 'prospecting',
                            label: 'Prospecção',
                            active: activeTab === 'prospecting'
                          }
                        ]
                      : [])
                  ]
                : group === 'people'
                ? [
                    ...(enabledModules.includes('services')
                      ? [
                          {
                            key: 'professionals',
                            label: 'Equipe',
                            count: professionals.length,
                            active: activeTab === 'professionals'
                          }
                        ]
                      : []),
                    {
                      key: 'clients',
                      label: 'Clientes',
                      count: clients.length,
                      active: activeTab === 'clients'
                    }
                  ]
                : group === 'web'
                ? [
                    {
                      key: 'web_links',
                      label: 'Links',
                      active: activeTab === 'web_links'
                    }
                  ]
                : [
                    {
                      key: 'whatsapp_sync',
                      label: 'Sincronização',
                      active: activeTab === 'whatsapp_sync',
                      dot: whatsappSyncStatus
                        ? whatsappSyncStatus.isConnected
                          ? 'connected'
                          : 'disconnected'
                        : undefined
                    },
                    {
                      key: 'ai_settings',
                      label: 'Ajustes da IA',
                      active: activeTab === 'ai_settings'
                    },
                    {
                      key: 'settings',
                      label: 'Módulos',
                      active: activeTab === 'settings'
                    },
                    {
                      key: 'profile_hours',
                      label: 'Dados Comerciais',
                      active: activeTab === 'profile_hours'
                    }
                  ];

            return (
              <div
                data-sidebar-flyout
                data-testid="sidebar-collapsed-flyout"
                role="menu"
                aria-label={titleMap[group]}
                style={{ top: collapsedFlyout.top, left: collapsedFlyout.left }}
                className="fixed z-[170] w-56 rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 animate-fade-up"
              >
                <div className="px-2.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-subtle)] border-b border-[var(--nx-border)] mb-1">
                  {titleMap[group]}
                </div>
                <div className="space-y-0.5">
                  {items.map((it) => (
                    <button
                      key={`${group}-${it.key}-${it.preferredGroup || 'default'}`}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        selectTab(it.key, it.preferredGroup);
                        setCollapsedFlyout(null);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                        it.active
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] font-semibold'
                          : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                      }`}
                    >
                      <span className="truncate">{it.label}</span>
                      {it.count !== undefined && (
                        <span
                          className={`text-[10px] tabular-data px-1.5 py-0.5 rounded-full ${
                            it.active
                              ? 'bg-white/15 text-current dark:bg-black/15'
                              : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                          }`}
                        >
                          {it.count}
                        </span>
                      )}
                      {it.dot && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            it.dot === 'connected' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                          }`}
                        />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {/* ÁREA DE TRABALHO PRINCIPAL (pb-28 no mobile para respiro limpo acima da dock inferior) */}
      <main className="flex-1 min-w-0 px-4 py-4 pb-28 sm:p-8 md:pb-8 overflow-y-auto nx-main-scroll w-full max-w-[1680px] mx-auto">
        <MobileSubTabStrip
          activeTab={activeTab}
          enabledModules={enabledModules}
          onSelectTab={(tab) => {
            selectTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />

        {selectedTenant && activeTab === 'overview' && (
          <header className="md:sticky md:top-3 z-20 nx-liquid-glass rounded-2xl px-4 py-3.5 sm:px-5 mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--nx-text)] truncate">
                  {selectedTenant.name}
                </h1>
                <span className="px-2.5 py-0.5 text-[11px] font-semibold bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)] rounded-full">
                  {selectedTenant.businessType === 'SERVICES'
                    ? 'Prestador de Serviços'
                    : selectedTenant.businessType === 'RETAIL'
                    ? 'Comércio & Varejo'
                    : 'Escritório & Consultoria'}
                </span>
              </div>
            </div>

            <div
              className={`grid ${
                enabledModules.includes('appointments') ? 'grid-cols-2' : 'grid-cols-1'
              } sm:flex items-center gap-2 w-full sm:w-auto shrink-0`}
            >
              {enabledModules.includes('appointments') && (
                <button
                  onClick={() => openCreateAppt()}
                  className="nx-btn-primary h-10 sm:h-auto px-4 py-2 text-xs w-full sm:w-auto active:scale-[0.98]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Novo Agendamento
                </button>
              )}
              <button
                onClick={() => loadTenantData(selectedTenant.slug)}
                className="inline-flex items-center justify-center gap-1.5 h-10 sm:h-auto px-3.5 py-2 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)]/80 hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] transition-colors w-full sm:w-auto active:scale-[0.98]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            </div>
          </header>
        )}

        {/* ABA 1: RESUMO OPERACIONAL & TELEMETRIA INDUSTRIAL */}
        {activeTab === 'overview' && (
          <div className="space-y-6 animate-fade-up">
            <OverviewAnalyticsPanel
              analytics={analytics}
              metrics={metrics}
              enabledModules={enabledModules}
              loading={loading}
              onQuickCreateFromDemand={handleQuickCreateFromDemand}
              onOpenConversation={(phone) => {
                setHighlightedPhone(phone);
                selectTab('inbox');
              }}
              onNavigateTab={(tab) => {
                selectTab(tab);
              }}
            />

            {enabledModules.includes('appointments') && (
              <div className="nx-spotlight-card p-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="nx-icon-tile">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[var(--nx-text)]">
                        Check-in Rápido, Vistoria de Entrada & Validador de OS
                      </h2>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full md:w-auto">
                    <div className="flex items-center gap-2 px-3 py-2 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] flex-1 md:w-72">
                      <Search className="w-3.5 h-3.5 text-[var(--nx-subtle)]" />
                      <input
                        type="text"
                        value={validatorInput}
                        onChange={(e) => {
                          setValidatorInput(e.target.value);
                          setValidatorError(null);
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && handleValidateProtocol()}
                        placeholder="Nome do cliente, telefone ou protocolo..."
                        className="w-full bg-transparent text-xs text-[var(--nx-text)] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleValidateProtocol}
                      className="nx-btn-primary px-4 py-2 text-xs whitespace-nowrap"
                    >
                      Validar Check-in
                    </button>
                  </div>
                </div>
                {validatorError && (
                  <p className="nx-field-error mt-2">
                    <AlertCircle className="w-3.5 h-3.5" />
                    {validatorError}
                  </p>
                )}
              </div>
            )}

            {/* Simulador de Atendimento WhatsApp */}
            <div className="nx-spotlight-card p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-sm font-bold text-[var(--nx-text)]">
                    Simulador de Atendimento WhatsApp ({selectedTenant?.name})
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-[var(--nx-muted)]">Número teste:</span>
                  <input
                    type="text"
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    placeholder="5551988887777"
                    className="w-36 px-2.5 py-1.5 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] tabular-data text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                  />
                </div>
              </div>

              {(simImage || simAudio || simDocument) && (
                <div className="mb-3 flex flex-wrap items-center gap-2.5">
                  {simImage && (
                    <div className="flex items-center gap-2.5 p-2 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border)]">
                      <img
                        src={simImage}
                        alt="Prévia da foto"
                        className="w-9 h-9 rounded object-cover border border-[var(--nx-border)]"
                      />
                      <span className="text-xs text-[var(--nx-text)]">Foto anexada</span>
                      <button
                        type="button"
                        onClick={() => setSimImage(null)}
                        className="p-1 text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
                        title="Remover foto"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {simAudio && (
                    <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs">
                      <Mic className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                      <span className="text-[var(--nx-text)] max-w-[160px] truncate">
                        {simAudioName || 'Áudio anexado'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSimAudio(null);
                          setSimAudioName('');
                        }}
                        className="p-0.5 text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
                        title="Remover áudio"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  {simDocument && (
                    <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs">
                      <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                      <span className="text-[var(--nx-text)] max-w-[180px] truncate">
                        {simDocument.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSimDocument(null)}
                        className="p-0.5 text-[var(--nx-subtle)] hover:text-[var(--nx-error)]"
                        title="Remover documento"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleSimulateChat} className="flex flex-wrap sm:flex-nowrap gap-2 mb-3">
                <label
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] cursor-pointer shrink-0 transition-colors"
                  title="Anexar foto para identificação pela IA"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                  Foto
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSelectSimImage}
                    className="hidden"
                  />
                </label>
                <label
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] cursor-pointer shrink-0 transition-colors"
                  title="Anexar áudio (.ogg, .mp3, .wav, .m4a) para compreensão de voz"
                >
                  <Mic className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                  Áudio
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={handleSelectSimAudio}
                    className="hidden"
                  />
                </label>
                <label
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] cursor-pointer shrink-0 transition-colors"
                  title="Anexar PDF / Comprovante PIX / Boleto para leitura inteligente"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                  PDF
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={handleSelectSimDocument}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={simMessage}
                  onChange={(e) => setSimMessage(e.target.value)}
                  placeholder={
                    selectedTenant?.businessType === 'SERVICES'
                      ? 'Ex: Quero agendar um atendimento, onde vocês ficam? ou anexe áudio/PDF'
                      : 'Ex: Qual o preço da ducha Lorenzetti? Onde fica a loja? ou anexe áudio/PDF'
                  }
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                />
                <button
                  type="submit"
                  disabled={simLoading}
                  className="nx-btn-primary px-4 py-2 text-xs shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {simLoading ? 'Processando...' : 'Testar'}
                </button>
              </form>

              {simLoading ? (
                <ChatReplySkeleton />
              ) : simResult ? (
                <div className="p-3.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs space-y-2 animate-fade-up">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-[var(--nx-text)]">Resposta gerada:</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {simResult.sentiment && (
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            simResult.sentiment === 'URGENT' || simResult.sentiment === 'FRUSTRATED'
                              ? 'bg-[var(--nx-error)] text-white'
                              : simResult.sentiment === 'POSITIVE'
                              ? 'bg-[var(--nx-accent-bg)] text-[var(--nx-accent)]'
                              : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
                          }`}
                        >
                          Sentimento: {simResult.sentiment}
                        </span>
                      )}
                      {simResult.blockedByContactFilter && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-error-bg)] text-[var(--nx-error)] text-[10px] font-semibold">
                          Bloqueado pelo Filtro de Contatos
                        </span>
                      )}
                      {simResult.quickReplyTriggered && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-semibold tabular-data">
                          Gatilho {simResult.quickReplyTriggered}
                        </span>
                      )}
                      {simResult.imageAnalyzed && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] text-[10px] font-semibold">
                          Visão de Foto
                        </span>
                      )}
                      {simResult.audioAnalyzed && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] text-[10px] font-semibold">
                          Áudio Compreendido
                        </span>
                      )}
                      {simResult.documentAnalyzed && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] text-[10px] font-semibold">
                          PDF Lido
                        </span>
                      )}
                      {simResult.sideEffects?.documentSaved && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-semibold">
                          Comprovante Salvo em Contas
                        </span>
                      )}
                      {simResult.sideEffects?.locationSent && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-semibold">
                          Pin de Mapa Enviado
                        </span>
                      )}
                      {simResult.sideEffects?.pollSent && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-semibold">
                          Enquete Enviada
                        </span>
                      )}
                      {simResult.sideEffects?.reviewSent && (
                        <span className="px-2 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-semibold">
                          Avaliação Enviada
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-[var(--nx-muted)] leading-relaxed whitespace-pre-line">
                    {simResult.replyText || simResult.text || JSON.stringify(simResult)}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* ABA 1B: VENDAS & ORÇAMENTOS MODULARES */}
        {activeTab === 'sales' && selectedTenant && (
          <SalesTab
            tenantSlug={selectedTenant.slug}
            tenantName={selectedTenant.name || ''}
            isSuperAdmin={user?.role === 'SUPER_ADMIN'}
            quotes={salesQuotes}
            salesConfig={salesConfig}
            clients={clients}
            whatsappContacts={contacts}
            services={services}
            professionals={professionals}
            equipment={equipment}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onRefreshBillings={() => loadTenantData(selectedTenant.slug)}
            onConfigUpdated={async (nextCfg) => {
              setSalesConfig(nextCfg);
              await onRefreshSession();
            }}
            onNotify={(msg) => showToast(msg)}
            onOpenClient={(req) => {
              setClientOpenRequest({ ...req, nonce: Date.now() });
              selectTab('clients');
            }}
          />
        )}

        {/* ABA 1C: PROSPECÇÃO REGIONAL & CAPTAÇÃO COM IA */}
        {activeTab === 'prospecting' && selectedTenant && (
          <ProspectingTab
            tenantSlug={selectedTenant.slug}
            tenantName={selectedTenant.name || ''}
            realtimeTick={prospectingTick}
            onNotify={(msg) => showToast(msg)}
            onOpenInbox={(phone) => {
              setHighlightedPhone(phone);
              selectTab('inbox');
            }}
            onLeadConverted={(client, action) => {
              void loadTenantData(selectedTenant.slug);
              if (action === 'client') {
                setClientOpenRequest({
                  clientId: client?.id || null,
                  customerName: client?.tradeName || null,
                  customerPhone: client?.phone || null,
                  initialTab: 'data',
                  nonce: Date.now()
                });
                selectTab('clients');
              } else if (action === 'quote') {
                selectTab('sales');
              } else if (action === 'appointment') {
                selectTab('appointments');
              }
            }}
          />
        )}

        {/* ABA 2: AGENDA INTELIGENTE & CONFIRMAÇÃO VIA WHATSAPP */}
        {activeTab === 'appointments' && selectedTenant && (
          <AgendaViewTab
            tenantSlug={selectedTenant.slug}
            appointments={appointments}
            agendaFeatures={agendaFeatures}
            loading={loading}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onCreateNew={(presetDateIso) => openCreateAppt({ presetDateIso })}
            onEdit={(appt) => openEditAppt(appt)}
            onDelete={(appt) => setDeleteTarget({ type: 'appointment', item: appt })}
            onVoucher={(appt) => setVoucherAppt(appt)}
            onAdvanceStage={(appt, st) => handleSetApptStage(appt, st)}
            onOpenContacts={() => selectTab('contacts')}
            onNotify={(msg) => showToast(msg)}
          />
        )}

        {/* ABA 3: SERVIÇOS */}
        {activeTab === 'services' && (
          <div className="space-y-5 animate-fade-up">
            {renderMedPetToolbar({
              title: 'Serviços',
              viewToggle: (
                <JellyRadio
                  ariaLabel="Modo de visualização de serviços"
                  variant="segmented"
                  className="h-10 shrink-0"
                  value={serviceViewMode}
                  onChange={(val) => setServiceViewMode(val as 'list' | 'grid' | 'compact')}
                  size="sm"
                  chipColor="transparent"
                  activeColor="var(--nx-volt-gradient)"
                  textColor="var(--nx-muted)"
                  activeTextColor="#09090B"
                  items={[
                    {
                      value: 'list',
                      icon: <List className="w-4 h-4 shrink-0" />,
                      title: 'Linhas',
                      ariaLabel: 'Visualizar em linhas'
                    },
                    {
                      value: 'grid',
                      icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
                      title: 'Grade padrão',
                      ariaLabel: 'Visualizar em grade padrão'
                    },
                    {
                      value: 'compact',
                      icon: <Grid3X3 className="w-4 h-4 shrink-0" />,
                      title: sidebarCollapsed ? 'Grade compacta (6 por linha)' : 'Grade compacta (5 por linha)',
                      ariaLabel: 'Visualizar em grade compacta'
                    }
                  ]}
                />
              ),
              searchPlaceholder: 'Buscar serviço, categoria, SKU...',
              primaryButtonLabel: 'Novo Serviço',
              onPrimaryClick: openCreateService
            })}

            {loading && filteredServices.length === 0 ? (
              serviceViewMode === 'list' ? (
                <TableSkeleton rows={6} />
              ) : serviceViewMode === 'compact' ? (
                <CardGridSkeleton
                  count={sidebarCollapsed ? 6 : 5}
                  columns={sidebarCollapsed ? 6 : 5}
                  compact
                />
              ) : (
                <CardGridSkeleton count={4} columns={2} />
              )
            ) : serviceViewMode === 'list' ? (
              <>
                {/* Cards limpos no mobile (< md) sem precisar rolar tabela */}
                <div className="md:hidden space-y-2.5">
                  {filteredServices.map((srv) => (
                    <div
                      key={`mob-srv-${srv.id}`}
                      className="nx-card-interactive p-3.5 !rounded-2xl flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-[var(--nx-text)] truncate">
                          {srv.name}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs text-[var(--nx-muted)]">
                          <span>{srv.category || 'Serviços'}</span>
                          <span>·</span>
                          <span className="font-bold text-[var(--nx-volt-ink)] tabular-data">
                            R$ {Number(srv.activePromotion ? srv.effectivePrice : srv.price).toFixed(2)}
                          </span>
                          <span className="tabular-data">({srv.durationMinutes}m)</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditService(srv)}
                          aria-label={`Editar ${srv.name}`}
                          className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center active:scale-95 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'service', item: srv })}
                          aria-label={`Excluir ${srv.name}`}
                          className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-error)] hover:bg-rose-500/10 flex items-center justify-center active:scale-95 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-2xl overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-xs font-semibold text-[var(--nx-muted)]">
                      <th className="py-3 px-4">SKU / Cód.</th>
                      <th className="py-3 px-4">Serviço / Procedimento</th>
                      <th className="py-3 px-4">Categoria</th>
                      <th className="py-3 px-4">Mídia Bot</th>
                      <th className="py-3 px-4">Base (R$ / Tempo)</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-border)] text-xs">
                    {filteredServices.map((srv) => (
                      <tr key={srv.id} className="hover:bg-[var(--nx-bg)]">
                        <td className="py-3 px-4 text-[var(--nx-muted)] tabular-data">
                          {srv.sku || '-'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[var(--nx-text)]">{srv.name}</div>
                          {srv.brand && (
                            <div className="text-[11px] text-[var(--nx-subtle)]">{srv.brand}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[var(--nx-muted)]">{srv.category || 'Serviços'}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1.5">
                            {srv.imageUrl && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-medium">
                                Foto
                              </span>
                            )}
                            {srv.videoUrl && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] text-[10px] font-medium">
                                Vídeo
                              </span>
                            )}
                            {!srv.imageUrl && !srv.videoUrl && (
                              <span className="text-[var(--nx-subtle)]">-</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--nx-text)] tabular-data">
                          {srv.activePromotion ? (
                            <div className="flex flex-col">
                              <span className="text-[var(--nx-accent)] font-bold">
                                R$ {Number(srv.effectivePrice).toFixed(2)} / {srv.durationMinutes}m
                              </span>
                              <span className="text-[10px] line-through text-[var(--nx-subtle)]">
                                R$ {Number(srv.price).toFixed(2)} (-{srv.discountPct}%)
                              </span>
                            </div>
                          ) : (
                            <>R$ {Number(srv.price).toFixed(2)} / {srv.durationMinutes}m</>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditService(srv)}
                            className="p-1.5 rounded text-[var(--nx-muted)] hover:text-[var(--nx-primary)] transition-colors"
                            title="Editar características do serviço"
                          >
                            <Edit3 className="w-4 h-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'service', item: srv })}
                            className="p-1.5 rounded text-[var(--nx-subtle)] hover:text-[var(--nx-error)] transition-colors"
                            title="Excluir serviço"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            ) : serviceViewMode === 'compact' ? (
              <div
                className={`grid ${
                  sidebarCollapsed
                    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3'
                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5'
                }`}
              >
                {filteredServices.map((srv) => {
                  const srvVariants: ServiceVariant[] = Array.isArray(srv.variants)
                    ? srv.variants
                    : [];
                  return (
                    <div
                      key={srv.id}
                      className="nx-card-interactive group p-2.5 !rounded-2xl flex flex-col justify-between overflow-hidden animate-fade-up"
                    >
                      <div>
                        <div className="relative h-28 rounded-xl bg-[var(--nx-surface-alt)] ring-1 ring-inset ring-black/10 dark:ring-white/10 flex items-center justify-center overflow-hidden mb-2.5">
                          {srv.imageUrl ? (
                            <img
                              src={srv.imageUrl}
                              alt={srv.name}
                              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
                            />
                          ) : (
                            <div className="nx-icon-tile nx-icon-tile--sm">
                              <Scissors className="w-4 h-4" />
                            </div>
                          )}
                          <span className="absolute top-2 left-2 max-w-[82%] truncate px-2 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--nx-surface)]/90 backdrop-blur-md text-[var(--nx-text)] border border-[var(--nx-border)]">
                            {srv.category || 'Serviços'}
                          </span>
                        </div>

                        <div className="px-0.5 space-y-1">
                          <h3 className="text-[13.5px] font-bold tracking-tight text-[var(--nx-text)] leading-snug line-clamp-2 min-h-[36px]">
                            {srv.name}
                          </h3>
                          <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--nx-muted)] tabular-data">
                            <span className="truncate">{srv.durationMinutes} min</span>
                            {srvVariants.length > 0 && (
                              <span className="shrink-0 text-[10px] font-semibold text-[var(--nx-volt-ink)]">
                                {srvVariants.length} portes
                              </span>
                            )}
                          </div>
                          <div className="flex items-baseline justify-between gap-1 pt-1">
                            {srv.activePromotion ? (
                              <div className="flex items-baseline gap-1 min-w-0">
                                <span className="text-[14px] font-bold text-[var(--nx-accent)] tabular-data truncate">
                                  R$ {Number(srv.effectivePrice).toFixed(2)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-full bg-[var(--nx-amber-bg)] text-[var(--nx-amber)] text-[9.5px] font-bold tabular-data shrink-0">
                                  -{srv.discountPct}%
                                </span>
                              </div>
                            ) : (
                              <span className="text-[14px] font-bold text-[var(--nx-volt-ink)] tabular-data truncate">
                                R$ {Number(srv.price).toFixed(2)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-t border-[var(--nx-border)]">
                        <button
                          type="button"
                          onClick={() => openEditService(srv)}
                          className="nx-btn-secondary flex-1 py-1.5 px-2 text-[11px] gap-1"
                        >
                          <Edit3 className="w-3 h-3 shrink-0" />
                          <span className="truncate">Editar</span>
                        </button>
                        {enabledModules.includes('appointments') && (
                          <button
                            type="button"
                            onClick={() => openCreateAppt({ serviceId: srv.id })}
                            className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)] hover:opacity-90 transition-opacity"
                            title="Agendar este serviço"
                            aria-label="Agendar este serviço"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'service', item: srv })}
                          className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-[var(--nx-error)] bg-[var(--nx-error-bg)] hover:opacity-90 transition-opacity"
                          title="Excluir serviço"
                          aria-label="Excluir serviço"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 ${
                  sidebarCollapsed ? 'xl:grid-cols-3' : ''
                } gap-5`}
              >
                {filteredServices.map((srv) => {
                  const srvVariants: ServiceVariant[] = Array.isArray(srv.variants)
                    ? srv.variants
                    : [];

                  return (
                    <div
                      key={srv.id}
                      className="nx-card-interactive group flex flex-col justify-between overflow-hidden animate-fade-up"
                    >
                      {srv.imageUrl && (
                        <div className="p-3.5 pb-0">
                          <div className="relative h-44 rounded-xl bg-[var(--nx-bg)] ring-1 ring-inset ring-black/10 dark:ring-white/10 overflow-hidden">
                            <img
                              src={srv.imageUrl}
                              alt={srv.name}
                              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                            />
                            {srv.videoUrl && (
                              <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md text-white text-[10px] font-semibold">
                                <Video className="w-3 h-3" />
                                Vídeo Bot
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center gap-1.5 mb-3 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-accent-bg)] text-[var(--nx-accent)]">
                            ● Ativo
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)]">
                            {srv.category || 'Serviços'}
                          </span>
                        </div>

                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <div className="min-w-0">
                            <h3 className="text-base leading-snug font-bold tracking-tight text-[var(--nx-text)]">
                              {srv.name}
                            </h3>
                            {(srv.sku || srv.brand || srv.unit) && (
                              <div className="text-xs font-medium text-[var(--nx-muted)] mt-1">
                                {[srv.sku, srv.brand, srv.unit].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            {srv.activePromotion ? (
                              <>
                                <div className="flex items-baseline justify-end gap-1.5">
                                  <span className="text-base sm:text-[17px] font-bold text-[var(--nx-accent)] tabular-data">
                                    R$ {Number(srv.effectivePrice).toFixed(2)}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--nx-amber-bg)] text-[var(--nx-amber)] text-[10px] font-bold tabular-data">
                                    -{srv.discountPct}%
                                  </span>
                                </div>
                                <span className="block text-[11px] line-through text-[var(--nx-subtle)] tabular-data">
                                  R$ {Number(srv.price).toFixed(2)}
                                </span>
                              </>
                            ) : (
                              <span className="text-base sm:text-[17px] font-bold text-[var(--nx-volt-ink)] tabular-data">
                                R$ {Number(srv.price).toFixed(2)}
                              </span>
                            )}
                            <span className="block text-[11px] text-[var(--nx-muted)] tabular-data mt-0.5">
                              Base: {srv.durationMinutes} min
                            </span>
                          </div>
                        </div>

                        {srvVariants.length > 0 && (
                          <div className="mb-3.5 p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)]">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] mb-2">
                              Variações de Porte / Complexidade (Clique para agendar)
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {srvVariants.map((v, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  onClick={() =>
                                    openCreateAppt({ serviceId: srv.id, variant: v })
                                  }
                                  className="p-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] hover:bg-[var(--nx-primary-soft)] text-left transition-colors"
                                >
                                  <div className="text-[11px] font-semibold text-[var(--nx-text)] truncate">
                                    {v.label}
                                  </div>
                                  <div className="text-[11.5px] font-bold text-[var(--nx-primary)] tabular-data mt-0.5">
                                    R$ {Number(v.price).toFixed(2)}
                                  </div>
                                  <div className="text-[10px] text-[var(--nx-subtle)] tabular-data">
                                    {v.durationMinutes} min
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        <p className="text-xs text-[var(--nx-muted)] leading-relaxed border-t border-[var(--nx-border)] pt-3 mt-auto">
                          {srv.description || 'Nenhuma observação cadastrada.'}
                        </p>
                      </div>

                      <div
                        data-testid={`service-card-actions-${srv.id}`}
                        className={`grid ${
                          enabledModules.includes('appointments') ? 'grid-cols-3' : 'grid-cols-2'
                        } divide-x divide-[var(--nx-border)] border-t border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs font-semibold`}
                      >
                        <button
                          type="button"
                          onClick={() => openEditService(srv)}
                          className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          <span>Editar</span>
                        </button>
                        {enabledModules.includes('appointments') && (
                          <button
                            type="button"
                            onClick={() => openCreateAppt({ serviceId: srv.id })}
                            className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-volt-ink)] hover:bg-[var(--nx-volt-surface)] transition-colors"
                          >
                            <Calendar className="w-3.5 h-3.5 shrink-0" />
                            <span>Agendar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'service', item: srv })}
                          className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-error)] hover:bg-[var(--nx-error-bg)] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Excluir</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 4: EQUIPE (PROFISSIONAIS <-> EQUIPAMENTOS) */}
        {activeTab === 'professionals' && (
          <div className="space-y-5 animate-fade-up" data-testid="team-tab">
            <div className="nx-spotlight-card px-4 sm:px-5 py-3.5" data-testid="team-header-card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full sm:w-auto">
                  <h2 className="text-lg font-bold text-[var(--nx-text)] shrink-0">Equipe</h2>
                  <div data-testid="team-subtab-toggle" className="w-full sm:w-auto">
                    <JellyRadio
                      ariaLabel="Alternar entre Profissionais e Equipamentos"
                      variant="segmented"
                      layout="auto"
                      size="sm"
                      className="h-10 w-full sm:w-auto shrink-0"
                      value={teamSubTab}
                      onChange={(val) => setTeamSubTab(val as 'professionals' | 'equipment')}
                      items={[
                        {
                          value: 'professionals',
                          icon: <Users className="w-4 h-4 shrink-0" />,
                          label: (
                            <span className="inline-flex items-center gap-1.5 leading-none">
                              <span>Profissionais</span>
                              <span className="text-[10px] opacity-75 tabular-data">
                                ({professionals.length})
                              </span>
                            </span>
                          )
                        },
                        {
                          value: 'equipment',
                          icon: <Wrench className="w-4 h-4 shrink-0" />,
                          label: (
                            <span className="inline-flex items-center gap-1.5 leading-none">
                              <span>Equipamentos</span>
                              <span className="text-[10px] opacity-75 tabular-data">
                                ({equipment.length})
                              </span>
                            </span>
                          )
                        }
                      ]}
                    />
                  </div>
                </div>

                {teamSubTab === 'professionals' ? (
                  <button
                    type="button"
                    onClick={openCreateProf}
                    data-testid="btn-new-professional"
                    className="nx-btn-primary h-10 w-full sm:w-auto justify-center pl-3.5 pr-[18px] text-xs leading-none shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="leading-none">Novo Profissional</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openCreateEquip}
                    data-testid="btn-new-equipment"
                    className="nx-btn-primary h-10 w-full sm:w-auto justify-center pl-3.5 pr-[18px] text-xs leading-none shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span className="leading-none">Novo Equipamento</span>
                  </button>
                )}
              </div>
            </div>

            {teamSubTab === 'professionals' ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {professionals.map((prof) => (
                    <div
                      key={prof.id}
                      className="nx-card-interactive flex flex-col justify-between overflow-hidden animate-fade-up"
                    >
                      <div className="p-5">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span className="inline-flex items-center h-6 px-2.5 rounded-full text-[11px] font-semibold leading-none bg-[var(--nx-primary-soft)] text-[var(--nx-primary)]">
                            {prof.role}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-[var(--nx-text)] mb-0.5">
                          {prof.name}
                        </h3>
                        <p className="text-xs text-[var(--nx-muted)] mb-3">
                          {prof.specialty || 'Atendimento geral'}
                        </p>

                        <div className="p-3 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[var(--nx-muted)]">Atendimentos atribuídos:</span>
                            <strong className="text-[var(--nx-text)] tabular-data">
                              {prof.appointmentsCount ?? 0}
                            </strong>
                          </div>
                          {prof.phone && (
                            <div className="flex items-center justify-between">
                              <span className="text-[var(--nx-muted)]">Contato:</span>
                              <strong className="text-[var(--nx-text)] tabular-data">
                                {prof.phone}
                              </strong>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--nx-border)]">
                            <span className="text-[var(--nx-muted)] shrink-0">Exibir em:</span>
                            <div className="flex flex-wrap justify-end gap-1">
                              {(() => {
                                const scopes = normalizeProfessionalScopes(prof.availableScopes);
                                if (scopes.length === 0) {
                                  return (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface-alt)] text-[var(--nx-subtle)]">
                                      Oculto
                                    </span>
                                  );
                                }
                                return PROFESSIONAL_SCOPE_OPTIONS.filter((opt) =>
                                  scopes.includes(opt.key)
                                ).map((opt) => (
                                  <span
                                    key={opt.key}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-text)]"
                                  >
                                    {opt.shortLabel}
                                  </span>
                                ));
                              })()}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-[var(--nx-border)] border-t border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => openEditProf(prof)}
                          className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openCreateAppt({ professionalId: prof.id })}
                          className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-volt-ink)] hover:bg-[var(--nx-volt-surface)] transition-colors"
                        >
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span>Agendar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'professional', item: prof })}
                          className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-error)] hover:bg-[var(--nx-error-bg)] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Excluir</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <>
                {equipment.length === 0 ? (
                  <div className="bg-[var(--nx-surface)] border border-dashed border-[var(--nx-border-strong)] rounded-xl p-10 text-center space-y-3">
                    <div className="mx-auto w-11 h-11 rounded-2xl bg-[var(--nx-surface-alt)] flex items-center justify-center text-[var(--nx-muted)]">
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div className="text-sm font-semibold text-[var(--nx-text)]">
                      Nenhum equipamento cadastrado ainda
                    </div>
                    <p className="text-xs text-[var(--nx-muted)] max-w-md mx-auto">
                      Cadastre caminhões, máquinas, veículos ou ferramentas para selecionar facilmente nos orçamentos de Vendas.
                    </p>
                    <button
                      type="button"
                      onClick={openCreateEquip}
                      className="nx-btn-primary h-10 px-4 text-xs inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" /> Cadastrar primeiro equipamento
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-testid="equipment-grid">
                    {equipment.map((eq) => (
                      <div
                        key={eq.id}
                        className="nx-card-interactive flex flex-col justify-between overflow-hidden animate-fade-up"
                      >
                        <div className="p-5">
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <span className="inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11px] font-semibold leading-none bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border border-[var(--nx-border)]">
                              <Wrench className="w-3 h-3" />
                              {eq.category || 'Equipamento'}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-[var(--nx-text)] mb-1">
                            {eq.name}
                          </h3>
                          <p className="text-xs text-[var(--nx-muted)]">
                            {eq.notes || 'Disponível para seleção nos orçamentos de Vendas.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 divide-x divide-[var(--nx-border)] border-t border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => openEditEquip(eq)}
                            className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5 shrink-0" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'equipment', item: eq })}
                            className="h-11 sm:h-10 flex items-center justify-center gap-1.5 text-[var(--nx-error)] hover:bg-[var(--nx-error-bg)] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Excluir</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ABA 4B: PESSOAS -> CLIENTES */}
        {activeTab === 'clients' && selectedTenant && (
          <ClientsTab
            tenantSlug={selectedTenant.slug}
            clients={clients}
            contacts={contacts}
            documents={documents}
            salesQuotes={salesQuotes}
            salesConfig={salesConfig}
            services={services}
            professionals={professionals}
            equipment={equipment}
            externalOpenRequest={clientOpenRequest}
            onConsumeExternalOpen={() => setClientOpenRequest(null)}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onNotify={(msg) => showToast(msg)}
          />
        )}

        {/* ABA 4C: WEB -> LINKS (AGREGADOR MOBILE-FIRST & INSIGHTS) */}
        {activeTab === 'web_links' && selectedTenant && (
          <WebLinksTab
            tenantSlug={selectedTenant.slug}
            onNotify={(msg) => showToast(msg)}
          />
        )}

        {/* ABA 5: CICLO DE RETORNO & RECORRÊNCIA AUTOMÁTICA (FEATURE 4) */}
        {activeTab === 'returns' && (
          <div className="space-y-6 animate-fade-up">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[var(--nx-text)]">
                  Ciclo de Retorno & Recorrência Ativa via WhatsApp
                </h2>
              </div>
              <button
                type="button"
                onClick={() => openCreateAppt()}
                className="nx-btn-primary h-11 sm:h-10 w-full sm:w-auto pl-3.5 pr-[18px] text-xs leading-none"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="leading-none">Novo Agendamento</span>
              </button>
            </div>

            {returnAppointments.length === 0 ? (
              <div className="bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-xl p-10 text-center text-xs text-[var(--nx-subtle)]">
                Nenhum ciclo de retorno programado até o momento.
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {returnAppointments.map((appt) => {
                    const dueTime = appt.returnDueAt
                      ? new Date(appt.returnDueAt).getTime()
                      : Date.now();
                    const isOverdue = dueTime <= Date.now();
                    return (
                      <div key={`mob-ret-${appt.id}`} className="nx-card-interactive p-4 !rounded-2xl space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--nx-text)] truncate">
                              {appt.customerName || 'Cliente'}
                            </div>
                            <div className="text-xs text-[var(--nx-muted)] tabular-data">
                              {appt.customerPhone}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                              isOverdue
                                ? 'bg-[var(--nx-error-bg)] text-[var(--nx-error)]'
                                : 'bg-[var(--nx-amber-bg)] text-[var(--nx-amber)]'
                            }`}
                          >
                            {isOverdue ? 'Vencido' : 'Próximo'}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--nx-muted)] flex items-center justify-between">
                          <span className="truncate">{appt.service?.name || 'Procedimento'}</span>
                          <span className="tabular-data font-semibold text-[var(--nx-text)] shrink-0">
                            {appt.returnDueAt ? new Date(appt.returnDueAt).toLocaleDateString('pt-BR') : '-'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSendReturnReminder(appt)}
                            className="h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openCreateAppt({
                                serviceId: appt.serviceId,
                                professionalId: appt.professionalId,
                                customerName: appt.customerName,
                                customerPhone: appt.customerPhone
                              })
                            }
                            className="nx-btn-primary h-10 px-3 text-xs"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Reagendar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden md:block nx-spotlight-card overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-xs font-semibold text-[var(--nx-muted)]">
                      <th className="py-3 px-4">Cliente / WhatsApp</th>
                      <th className="py-3 px-4">Último Procedimento</th>
                      <th className="py-3 px-4">Ciclo</th>
                      <th className="py-3 px-4">Data Prevista de Retorno</th>
                      <th className="py-3 px-4">Status do Lembrete</th>
                      <th className="py-3 px-4 text-right">Ações de Recorrência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-border)] text-xs">
                    {returnAppointments.map((appt) => {
                      const dueTime = appt.returnDueAt
                        ? new Date(appt.returnDueAt).getTime()
                        : Date.now();
                      const isOverdue = dueTime <= Date.now();
                      const isSoon =
                        !isOverdue && dueTime <= Date.now() + 7 * 24 * 60 * 60 * 1000;

                      return (
                        <tr key={appt.id} className="hover:bg-[var(--nx-bg)]">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[var(--nx-text)]">{appt.customerName}</div>
                            <div className="text-[11px] text-[var(--nx-muted)] tabular-data">
                              {appt.customerPhone}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[var(--nx-text)]">
                              {appt.service?.name || 'Serviço'}
                            </div>
                            {appt.variantLabel && (
                              <div className="text-[11px] text-[var(--nx-primary)]">
                                {appt.variantLabel}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 tabular-data text-[var(--nx-muted)]">
                            Cada {appt.service?.returnCycleDays || 15} dias
                          </td>
                          <td className="py-3.5 px-4 tabular-data">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold text-[11px] ${
                                isOverdue
                                  ? 'bg-[var(--nx-error-bg)] text-[var(--nx-error)]'
                                  : isSoon
                                  ? 'bg-[var(--nx-amber-bg)] text-[var(--nx-amber)]'
                                  : 'bg-[var(--nx-surface-alt)] text-[var(--nx-text)]'
                              }`}
                            >
                              {appt.returnDueAt
                                ? new Date(appt.returnDueAt).toLocaleDateString('pt-BR')
                                : 'Programado'}{' '}
                              {isOverdue ? '(Vencido)' : isSoon ? '(Próximo)' : ''}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            {appt.returnNotified ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--nx-accent-bg)] text-[var(--nx-accent)]">
                                ● Lembrete enviado no WhatsApp
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-[var(--nx-amber-bg)] text-[var(--nx-amber)]">
                                ● Aguardando disparo
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSendReturnReminder(appt)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-primary-soft)] hover:text-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] transition-colors"
                            >
                              <Bell className="w-3.5 h-3.5" />
                              {appt.returnNotified ? 'Reenviar WhatsApp' : 'Disparar WhatsApp'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openCreateAppt({
                                  serviceId: appt.serviceId,
                                  professionalId: appt.professionalId,
                                  customerName: appt.customerName,
                                  customerPhone: appt.customerPhone
                                })
                              }
                              className="nx-btn-primary px-3 py-1.5 text-[11px]"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              Reagendar Retorno
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </div>
        )}

        {/* ABA 6: CATÁLOGO DE PRODUTOS */}
        {activeTab === 'catalog' && (
          <div className="space-y-5 animate-fade-up">
            {renderMedPetToolbar({
              title: 'Catálogo',
              viewToggle: (
                <JellyRadio
                  ariaLabel="Modo de visualização do catálogo"
                  variant="segmented"
                  className="h-10 shrink-0"
                  value={catalogViewMode}
                  onChange={(val) => setCatalogViewMode(val as 'list' | 'grid' | 'compact')}
                  size="sm"
                  chipColor="transparent"
                  activeColor="var(--nx-volt-gradient)"
                  textColor="var(--nx-muted)"
                  activeTextColor="#09090B"
                  items={[
                    {
                      value: 'list',
                      icon: <List className="w-4 h-4 shrink-0" />,
                      title: 'Linhas',
                      ariaLabel: 'Visualizar em linhas'
                    },
                    {
                      value: 'grid',
                      icon: <LayoutGrid className="w-4 h-4 shrink-0" />,
                      title: sidebarCollapsed ? 'Grade padrão (4 por linha)' : 'Grade padrão (3 por linha)',
                      ariaLabel: 'Visualizar em grade padrão'
                    },
                    {
                      value: 'compact',
                      icon: <Grid3X3 className="w-4 h-4 shrink-0" />,
                      title: sidebarCollapsed ? 'Grade compacta (6 por linha)' : 'Grade compacta (5 por linha)',
                      ariaLabel: 'Visualizar em grade compacta'
                    }
                  ]}
                />
              ),
              searchPlaceholder: 'Buscar SKU, EAN, produto, marca...',
              primaryButtonLabel: 'Novo Produto',
              onPrimaryClick: openCreateCatalog,
              secondaryActions: [
                {
                  id: 'import',
                  label: 'Importar',
                  description: 'Subir planilha CSV ou Excel com produtos, preços e estoque em lote.',
                  icon: <Upload className="w-4 h-4" />,
                  onClick: () => {
                    setImportResult(null);
                    setImportModalOpen(true);
                  }
                },
                {
                  id: 'sync-prices',
                  label: 'Atualizar Preços',
                  description: 'Sincronizar valores e disponibilidade direto da API do seu PDV ou ERP.',
                  icon: <RefreshCw className={`w-4 h-4 ${syncLoading ? 'animate-spin' : ''}`} />,
                  onClick: () => {
                    setSyncResult(null);
                    setSyncModalOpen(true);
                  }
                }
              ]
            })}

            {loading && filteredCatalog.length === 0 ? (
              catalogViewMode === 'list' ? (
                <TableSkeleton rows={6} />
              ) : catalogViewMode === 'compact' ? (
                <CardGridSkeleton
                  count={sidebarCollapsed ? 6 : 5}
                  columns={sidebarCollapsed ? 6 : 5}
                  compact
                />
              ) : (
                <CardGridSkeleton count={6} columns={3} />
              )
            ) : catalogViewMode === 'list' ? (
              <>
                {/* Cards limpos no mobile (< md) para visualização em lista sem rolagem lateral */}
                <div className="md:hidden space-y-2.5" data-testid="catalog-mobile-list">
                  {filteredCatalog.map((item) => (
                    <div
                      key={`mob-cat-${item.id}`}
                      className="nx-card-interactive p-3 !rounded-2xl flex items-center gap-3"
                    >
                      <div className="w-14 h-14 rounded-xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] overflow-hidden shrink-0 flex items-center justify-center">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt={item.name} className="w-full h-full object-cover" />
                        ) : (
                          <Package className="w-5 h-5 text-[var(--nx-subtle)] opacity-50" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[13.5px] font-bold text-[var(--nx-text)] line-clamp-1">
                          {item.name}
                        </div>
                        <div className="flex items-center gap-2 text-xs tabular-data">
                          <span className="font-bold text-[var(--nx-volt-ink)]">
                            R$ {Number(item.activePromotion ? item.effectivePrice : item.price).toFixed(2)}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--nx-accent-bg)] text-[var(--nx-accent)]">
                            {item.stockQty} {item.unit || 'un'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditCatalog(item)}
                          aria-label={`Editar ${item.name}`}
                          className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center active:scale-95 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'catalog', item })}
                          aria-label={`Excluir ${item.name}`}
                          className="w-9 h-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-error)] hover:bg-rose-500/10 flex items-center justify-center active:scale-95 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-2xl overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-xs font-semibold text-[var(--nx-muted)]">
                      <th className="py-3 px-4">SKU / EAN</th>
                      <th className="py-3 px-4">Descrição do Item</th>
                      <th className="py-3 px-4">Categoria</th>
                      <th className="py-3 px-4">Mídia Bot</th>
                      <th className="py-3 px-4">Preço Unit.</th>
                      <th className="py-3 px-4">Estoque</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nx-border)] text-xs">
                    {filteredCatalog.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--nx-bg)]">
                        <td className="py-3 px-4 text-[var(--nx-muted)] tabular-data">
                          <div className="font-semibold text-[var(--nx-text)]">{item.code}</div>
                          {item.ean && (
                            <div className="text-[10px] text-[var(--nx-subtle)]">EAN: {item.ean}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[var(--nx-text)]">{item.name}</div>
                          {item.brand && (
                            <div className="text-[11px] text-[var(--nx-subtle)]">Marca: {item.brand}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-[var(--nx-muted)]">{item.category}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-1">
                            {item.imageUrl && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] text-[10px] font-medium">
                                Foto
                              </span>
                            )}
                            {item.videoUrl && (
                              <span className="px-1.5 py-0.5 rounded bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] text-[10px] font-medium">
                                Vídeo
                              </span>
                            )}
                            {!item.imageUrl && !item.videoUrl && (
                              <span className="text-[var(--nx-subtle)]">-</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--nx-text)] tabular-data">
                          {item.activePromotion ? (
                            <div className="flex flex-col">
                              <span className="text-[var(--nx-accent)] font-bold">
                                R$ {Number(item.effectivePrice).toFixed(2)}
                              </span>
                              <span className="text-[10px] line-through text-[var(--nx-subtle)]">
                                R$ {Number(item.price).toFixed(2)} (-{item.discountPct}%)
                              </span>
                            </div>
                          ) : (
                            <>R$ {Number(item.price).toFixed(2)}</>
                          )}
                        </td>
                        <td className="py-3 px-4 tabular-data">
                          {item.stockQty} {item.unit || 'un'}.
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditCatalog(item)}
                            className="p-1.5 rounded text-[var(--nx-muted)] hover:text-[var(--nx-primary)] transition-colors"
                            title="Editar características do produto"
                          >
                            <Edit3 className="w-4 h-4 inline" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'catalog', item })}
                            className="p-1.5 rounded text-[var(--nx-subtle)] hover:text-[var(--nx-error)] transition-colors"
                            title="Remover item"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            ) : catalogViewMode === 'compact' ? (
              <div
                className={`grid ${
                  sidebarCollapsed
                    ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3'
                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5'
                }`}
              >
                {filteredCatalog.map((item) => (
                  <div
                    key={item.id}
                    className="nx-card-interactive group p-2.5 !rounded-2xl flex flex-col justify-between overflow-hidden animate-fade-up"
                  >
                    <div>
                      <div className="relative h-28 rounded-xl bg-[var(--nx-surface-alt)] ring-1 ring-inset ring-black/10 dark:ring-white/10 flex items-center justify-center overflow-hidden mb-2.5">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1 text-[var(--nx-subtle)]">
                            <ImageIcon className="w-5 h-5 opacity-40" />
                            <span className="text-[10px]">Sem foto</span>
                          </div>
                        )}
                        <span className="absolute top-2 left-2 max-w-[82%] truncate px-2 py-0.5 rounded-full text-[9.5px] font-semibold bg-[var(--nx-surface)]/90 backdrop-blur-md text-[var(--nx-text)] border border-[var(--nx-border)]">
                          {item.category || 'Geral'}
                        </span>
                        {item.videoUrl && (
                          <span
                            className="absolute top-2 right-2 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center"
                            title="Vídeo Bot ativo"
                          >
                            <Video className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>

                      <div className="px-0.5 space-y-1">
                        <h3 className="text-[13.5px] font-bold tracking-tight text-[var(--nx-text)] leading-snug line-clamp-2 min-h-[36px]">
                          {item.name}
                        </h3>

                        <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--nx-muted)] tabular-data">
                          <span className="truncate">{item.code}</span>
                          {item.brand && (
                            <span className="truncate max-w-[48%] text-right">{item.brand}</span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-1.5">
                          <div className="flex items-baseline gap-1 min-w-0">
                            {item.activePromotion ? (
                              <>
                                <span className="text-[14px] font-bold text-[var(--nx-accent)] tabular-data truncate">
                                  R$ {Number(item.effectivePrice).toFixed(2)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-full bg-[var(--nx-amber-bg)] text-[var(--nx-amber)] text-[9px] font-bold tabular-data shrink-0">
                                  -{item.discountPct}%
                                </span>
                              </>
                            ) : (
                              <span className="text-[14px] font-bold text-[var(--nx-volt-ink)] tabular-data truncate">
                                R$ {Number(item.price).toFixed(2)}
                              </span>
                            )}
                          </div>
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] tabular-data shrink-0">
                            {item.stockQty} {item.unit || 'un'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2.5 mt-2.5 border-t border-[var(--nx-border)]">
                      <button
                        type="button"
                        onClick={() => openEditCatalog(item)}
                        className="nx-btn-secondary flex-1 py-1.5 px-2 text-[11px] gap-1"
                      >
                        <Edit3 className="w-3 h-3 shrink-0" />
                        <span className="truncate">Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ type: 'catalog', item })}
                        className="w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-[var(--nx-error)] bg-[var(--nx-error-bg)] hover:opacity-90 transition-opacity"
                        title="Excluir produto"
                        aria-label="Excluir produto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 ${
                  sidebarCollapsed ? 'xl:grid-cols-4' : ''
                } gap-5`}
              >
                {filteredCatalog.map((item) => {
                  const hasDimensions = item.lengthCm || item.widthCm || item.heightCm;
                  return (
                    <div
                      key={item.id}
                      className="nx-card-interactive group p-4 flex flex-col justify-between overflow-hidden animate-fade-up"
                    >
                      <div>
                        {/* Mídia com bordas arredondadas internas, contenção sutil e micro-zoom */}
                        <div className="relative h-44 rounded-xl bg-[var(--nx-surface-alt)] ring-1 ring-inset ring-black/10 dark:ring-white/10 flex items-center justify-center overflow-hidden mb-4">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-1.5 text-[var(--nx-subtle)]">
                              <ImageIcon className="w-7 h-7 opacity-40" />
                              <span className="text-xs">Sem foto cadastrada</span>
                            </div>
                          )}
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--nx-surface)]/90 backdrop-blur-md text-[var(--nx-text)] border border-[var(--nx-border)] shadow-sm">
                            {item.category || 'Geral'}
                          </span>
                          {item.videoUrl && (
                            <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/75 backdrop-blur-md text-white text-[10px] font-semibold">
                              <Video className="w-3 h-3" />
                              Vídeo Bot
                            </span>
                          )}
                        </div>

                        {/* Hierarquia Tipográfica: Headline > Subhead > Body */}
                        <div className="px-1 space-y-2">
                          <h3 className="text-[20px] font-bold tracking-tight text-[var(--nx-text)] leading-snug line-clamp-2">
                            {item.name}
                          </h3>

                          <div className="flex items-center justify-between text-[14px] font-medium text-[var(--nx-muted)] tabular-data">
                            <span>SKU: {item.code}</span>
                            {item.brand && <span className="truncate max-w-[50%]">{item.brand}</span>}
                          </div>

                          <div className="flex items-baseline justify-between pt-2">
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              {item.activePromotion ? (
                                <>
                                  <span className="text-[18px] font-bold text-[var(--nx-accent)] tabular-data">
                                    R$ {Number(item.effectivePrice).toFixed(2)}
                                  </span>
                                  <span className="text-xs line-through text-[var(--nx-subtle)] tabular-data">
                                    R$ {Number(item.price).toFixed(2)}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-[var(--nx-amber-bg)] text-[var(--nx-amber)] text-[11px] font-bold tabular-data">
                                    -{item.discountPct}%
                                  </span>
                                </>
                              ) : (
                                <span className="text-[18px] font-bold text-[var(--nx-volt-ink)] tabular-data">
                                  R$ {Number(item.price).toFixed(2)}
                                </span>
                              )}
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] tabular-data">
                              {item.stockQty} {item.unit || 'un'}
                            </span>
                          </div>

                          {(item.ean || item.weightKg || hasDimensions) && (
                            <div className="pt-2 border-t border-[var(--nx-border)] text-xs text-[var(--nx-muted)] space-y-0.5 tabular-data">
                              {item.ean && <div>EAN: {item.ean}</div>}
                              {(item.weightKg || hasDimensions) && (
                                <div>
                                  {item.weightKg ? `Peso: ${item.weightKg}kg` : ''}
                                  {item.weightKg && hasDimensions ? ' · ' : ''}
                                  {hasDimensions
                                    ? `Dim.: ${item.lengthCm || 0}×${item.widthCm || 0}×${item.heightCm || 0} cm`
                                    : ''}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Ações em pílula padronizadas */}
                      <div className="flex items-center gap-2.5 pt-4 mt-4 border-t border-[var(--nx-border)]">
                        <button
                          type="button"
                          onClick={() => openEditCatalog(item)}
                          className="nx-btn-secondary flex-1 h-11 sm:h-10 px-3 text-xs font-semibold"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ type: 'catalog', item })}
                          className="inline-flex items-center justify-center gap-1.5 flex-1 h-11 sm:h-10 px-3 rounded-full text-xs font-semibold text-[var(--nx-error)] bg-[var(--nx-error-bg)] hover:opacity-90 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ABA 7: COBRANÇAS (NOTAS FISCAIS, BOLETOS & AVISOS DE VENCIMENTO) */}
        {activeTab === 'documents' && selectedTenant && (
          <BillingTab
            tenantSlug={selectedTenant.slug}
            documents={documents}
            clients={clients}
            whatsappContacts={contacts}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onRefreshClients={() => loadTenantData(selectedTenant.slug)}
            onNotify={(msg) => showToast(msg)}
            onOpenClient={(req) => {
              setClientOpenRequest({ ...req, nonce: Date.now() });
              selectTab('clients');
            }}
          />
        )}

        {/* ABA 8: INBOX AO VIVO ESTILO WHATSAPP WEB & PAUSA PARA HUMANO */}
        {activeTab === 'inbox' && (
          <WhatsAppInboxTab
            tenantSlug={selectedTenant?.slug}
            sessions={inboxSessions}
            quickReplies={quickReplies}
            highlightedPhone={highlightedPhone}
            onClearHighlight={() => setHighlightedPhone(null)}
            inboxReplyDrafts={inboxReplyDrafts}
            onChangeDraft={(phone, text) =>
              setInboxReplyDrafts((prev) => ({ ...prev, [phone]: text }))
            }
            sendingInboxPhone={sendingInboxPhone}
            onSendReply={handleSendInboxReply}
            onToggleHandoff={handleToggleHandoff}
            onSendLocation={handleSendInboxLocation}
            onSendReview={handleSendInboxReview}
            onRefreshInbox={(focusPhone) => selectedTenant && refreshInboxSilent(selectedTenant.slug, focusPhone)}
            onNotify={showToast}
            userName={user?.name}
            professionals={professionals}
            clients={clients}
            whatsappContacts={contacts}
            isLive={realtimeConnected}
          />
        )}

        {/* SUB-ABA WHATSAPP: CONTATOS & FILTRO DE BLOQUEIO IA */}
        {activeTab === 'contacts' && selectedTenant && (
          <WhatsAppContactsTab
            tenantSlug={selectedTenant.slug}
            contacts={contacts}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABA WHATSAPP: RESPOSTAS RÁPIDAS & GATILHOS */}
        {activeTab === 'quickreplies' && selectedTenant && (
          <QuickRepliesTab
            tenantSlug={selectedTenant.slug}
            quickReplies={quickReplies}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABA WHATSAPP: RADAR DE FOLLOW-UP */}
        {activeTab === 'radar' && selectedTenant && (
          <FollowUpRadarTab
            tenantSlug={selectedTenant.slug}
            radar={radarItems}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onOpenInbox={() => selectTab('inbox')}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABA CATÁLOGO / SERVIÇOS: PROMOÇÕES & OFERTAS */}
        {activeTab === 'promotions' && selectedTenant && (
          <PromotionsTab
            tenantSlug={selectedTenant.slug}
            promotions={promotions}
            catalog={catalog}
            services={services}
            enabledModules={enabledModules}
            onRefresh={() => loadTenantData(selectedTenant.slug)}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABAS CATÁLOGO: MAIS PROCURADOS & OPORTUNIDADES (apenas se módulo stock ativo) */}
        {activeTab === 'catalog_popular' && selectedTenant && enabledModules.includes('stock') && (
          <DemandInsightsTab
            tenantSlug={selectedTenant.slug}
            scope="products"
            mode="popular"
            onQuickCreate={(name) => openCreateCatalog(name)}
            onOpenConversation={(phone) => {
              setHighlightedPhone(phone);
              selectTab('inbox');
            }}
          />
        )}
        {activeTab === 'catalog_opportunities' && selectedTenant && enabledModules.includes('stock') && (
          <DemandInsightsTab
            tenantSlug={selectedTenant.slug}
            scope="products"
            mode="opportunities"
            onQuickCreate={(name) => openCreateCatalog(name)}
            onOpenConversation={(phone) => {
              setHighlightedPhone(phone);
              selectTab('inbox');
            }}
          />
        )}

        {/* SUB-ABAS SERVIÇOS: MAIS PROCURADOS & OPORTUNIDADES (apenas se módulo services ativo) */}
        {activeTab === 'services_popular' && selectedTenant && enabledModules.includes('services') && (
          <DemandInsightsTab
            tenantSlug={selectedTenant.slug}
            scope="services"
            mode="popular"
            onQuickCreate={(name) => openCreateService(name)}
            onOpenConversation={(phone) => {
              setHighlightedPhone(phone);
              selectTab('inbox');
            }}
          />
        )}
        {activeTab === 'services_opportunities' && selectedTenant && enabledModules.includes('services') && (
          <DemandInsightsTab
            tenantSlug={selectedTenant.slug}
            scope="services"
            mode="opportunities"
            onQuickCreate={(name) => openCreateService(name)}
            onOpenConversation={(phone) => {
              setHighlightedPhone(phone);
              selectTab('inbox');
            }}
          />
        )}

        {/* SUB-ABA CONFIGURAÇÕES: SINCRONIZAÇÃO WHATSAPP (QR CODE & PAREAMENTO) */}
        {activeTab === 'whatsapp_sync' && selectedTenant && (
          <WhatsAppSyncTab
            tenant={selectedTenant}
            initialStatus={whatsappSyncStatus}
            onStatusChange={(next) => setWhatsappSyncStatus(next)}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABA CONFIGURAÇÕES: DADOS COMERCIAIS (UNIDADES, COMODIDADES, HORÁRIOS & FERIADOS) */}
        {activeTab === 'profile_hours' && selectedTenant && (
          <CompanyHoursTab
            tenant={selectedTenant}
            onSaved={async () => {
              await onRefreshSession();
              await loadTenantData(selectedTenant.slug);
            }}
            onNotify={showToast}
          />
        )}

        {/* SUB-ABA CONFIGURAÇÕES: MÓDULOS DO PAINEL */}
        {activeTab === 'settings' && (
          <div className="space-y-6 animate-fade-up" data-testid="modules-tab">
            <div className="nx-spotlight-card p-6 space-y-6">
              <div>
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Personalizar Módulos & Funções do Painel
                </h2>
              </div>

              {/* Perfis Prontos (Presets em 1 clique) */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] mb-2.5">
                  Aplicar perfil rápido
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { key: 'SERVICES' as const, label: 'Serviços', desc: 'Agenda + Equipe' },
                    { key: 'RETAIL' as const, label: 'Comércio', desc: 'Catálogo + Estoque' },
                    { key: 'OFFICE' as const, label: 'Escritório', desc: 'Agenda + Contas' },
                    { key: 'HYBRID' as const, label: 'Completo', desc: 'Todos os módulos' }
                  ].map((preset) => {
                    const active = selectedTenant?.businessType === preset.key;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => handleApplyProfilePreset(preset.key)}
                        className={`p-3.5 rounded-xl border text-left transition-all ${
                          active
                            ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]'
                            : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[var(--nx-text)]">{preset.label}</div>
                        <div className="text-[11px] text-[var(--nx-muted)] mt-0.5">{preset.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Switches Individuais por Módulo */}
              <div className="space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
                  Funções disponíveis para ativação
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {[
                    {
                      key: 'services',
                      title: 'Serviços, Portes & Equipe / Comissões',
                      desc: 'Libera Serviços (grade, mais procurados, oportunidades) e Equipe & Comissões.',
                      icon: Scissors
                    },
                    {
                      key: 'sales',
                      title: 'Vendas & Orçamentos Modulares',
                      desc: 'Libera Vendas com orçamento configurável, assinatura na tela, QR Code PIX, PDF e envio WhatsApp/E-mail.',
                      icon: Store
                    },
                    {
                      key: 'prospecting',
                      title: 'Prospecção Regional & Captação com IA',
                      desc: 'Libera busca regional no mapa (Google Maps), enriquecimento de redes sociais, fila anti-ban e triagem automática por IA com caixa limpa.',
                      icon: Radar
                    },
                    {
                      key: 'appointments',
                      title: 'Agenda, Rastreio OS (4 Etapas) & Retornos',
                      desc: 'Libera Agenda & Rastreio OS (checklist, voucher PDF, aviso WhatsApp) e Retornos.',
                      icon: Calendar
                    },
                    {
                      key: 'stock',
                      title: 'Catálogo de Produtos, Peças & Insumos',
                      desc: 'Libera Catálogo (estoque, promoções, mais procurados, oportunidades) e busca na IA.',
                      icon: Package
                    },
                    {
                      key: 'documents',
                      title: 'Cobranças, Notas Fiscais & Boletos',
                      desc: 'Libera Cobranças para extração automática de NF/Boleto, exportação PDF e avisos no vencimento.',
                      icon: CircleDollarSign
                    },
                    {
                      key: 'web_links',
                      title: 'Web · Agregador de Links & Insights',
                      desc: 'Libera página mobile-first para bio do Instagram (com carrossel, cupom, domínio próprio e analytics).',
                      icon: Globe
                    }
                  ].map((mod) => {
                    const isEnabled = enabledModules.includes(mod.key);
                    const Icon = mod.icon;
                    return (
                      <div
                        key={mod.key}
                        className={`p-4 rounded-xl border transition-colors flex items-center justify-between gap-4 ${
                          isEnabled
                            ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45'
                            : 'border-[var(--nx-border)] bg-[var(--nx-bg)]'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--nx-text)]">
                              {mod.title}
                            </div>
                            <p className="text-[11px] text-[var(--nx-muted)] mt-0.5 leading-relaxed">
                              {mod.desc}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleSelfModule(mod.key)}
                          role="checkbox"
                          aria-checked={isEnabled}
                          aria-label={mod.title}
                          className="nx-checkbox shrink-0"
                        >
                          {isEnabled && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SUB-ABA CONFIGURAÇÕES: AJUSTES DA IA (CONTROLES OPERACIONAIS, PERSONA, REGRAS E COMPORTAMENTO NO WHATSAPP) */}
        {activeTab === 'ai_settings' && (() => {
          const adminCaps = getTenantSettingsObj(selectedTenant).whatsappCapabilities || {};
          const whatsappAdminAllowed = adminCaps.whatsappEnabled !== false;
          return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-up" data-testid="ai-settings-tab">
            {!whatsappAdminAllowed && (
              <div className="lg:col-span-12 p-4 rounded-2xl border border-amber-500/35 bg-amber-500/10 flex items-center gap-3 text-xs text-amber-800 dark:text-amber-200">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  O atendimento automático por WhatsApp IA está temporariamente desativado pelo Administrador para esta conta. Solicite a liberação no Painel Admin.
                </span>
              </div>
            )}
            {/* Coluna Esquerda (7 cols): Controles Operacionais (Kill Switch + Modo Teste) e Comportamento no WhatsApp */}
            <div className="lg:col-span-7 space-y-6">
              {/* Controles Operacionais da IA no WhatsApp (substitui o antigo card Chave API Gemini) */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* CONTROLE A — Chave Mestre Liga/Desliga da IA (Kill Switch) */}
                <div
                  data-testid="ai-kill-switch-card"
                  className={`nx-spotlight-card p-5 flex flex-col justify-between gap-4 border transition-colors ${
                    botFeatures.aiMasterEnabled
                      ? ''
                      : '!border-rose-500/45 bg-rose-500/[0.03]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`nx-icon-tile nx-icon-tile--sm shrink-0 ${
                          botFeatures.aiMasterEnabled
                            ? ''
                            : '!bg-rose-500/15 !text-rose-600 dark:!text-rose-400 !border-rose-500/30'
                        }`}
                      >
                        <Power className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[var(--nx-text)] leading-snug">
                          Atendimento da IA
                        </h3>
                        <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed mt-0.5">
                          Liga ou pausa imediatamente todas as respostas automáticas no WhatsApp.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--nx-border)]">
                    <span
                      data-testid="ai-master-status-badge"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                        botFeatures.aiMasterEnabled
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          botFeatures.aiMasterEnabled ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                        }`}
                      />
                      {botFeatures.aiMasterEnabled ? 'IA Ativa' : 'IA Pausada'}
                    </span>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={botFeatures.aiMasterEnabled}
                      aria-label={botFeatures.aiMasterEnabled ? 'Pausar IA no WhatsApp' : 'Ativar IA no WhatsApp'}
                      data-testid="ai-master-kill-switch"
                      disabled={savingBotFeatures}
                      onClick={() =>
                        handleUpdateBotFeatures({
                          aiMasterEnabled: !botFeatures.aiMasterEnabled
                        })
                      }
                      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors shrink-0 disabled:opacity-60 ${
                        botFeatures.aiMasterEnabled
                          ? 'bg-emerald-500'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          botFeatures.aiMasterEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* CONTROLE B — Modo de Teste em Contato Específico */}
                <div
                  data-testid="ai-test-mode-card"
                  className={`nx-spotlight-card p-5 flex flex-col justify-between gap-4 border transition-colors ${
                    botFeatures.testModeEnabled
                      ? '!border-amber-500/50 bg-amber-500/[0.04]'
                      : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`nx-icon-tile nx-icon-tile--sm shrink-0 ${
                          botFeatures.testModeEnabled
                            ? '!bg-amber-500/15 !text-amber-700 dark:!text-amber-300 !border-amber-500/30'
                            : ''
                        }`}
                      >
                        <FlaskConical className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-[var(--nx-text)] leading-snug">
                          Modo de Teste
                        </h3>
                        <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed mt-0.5">
                          Quando ativo, a IA responde <strong>exclusivamente</strong> ao contato escolhido.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={botFeatures.testModeEnabled}
                      aria-label={botFeatures.testModeEnabled ? 'Desativar Modo de Teste' : 'Ativar Modo de Teste'}
                      data-testid="ai-test-mode-switch"
                      disabled={savingBotFeatures}
                      onClick={() => {
                        const nextEnabled = !botFeatures.testModeEnabled;
                        const typedDigits = testPhoneInput.replace(/\D/g, '');
                        if (nextEnabled && !typedDigits) {
                          setAiTestPickerOpen(true);
                          showToast('Digite um número ou selecione um contato do WhatsApp.');
                          return;
                        }
                        handleUpdateBotFeatures({
                          testModeEnabled: nextEnabled,
                          testModePhone: typedDigits
                        });
                      }}
                      className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors shrink-0 disabled:opacity-60 ${
                        botFeatures.testModeEnabled
                          ? 'bg-amber-500'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          botFeatures.testModeEnabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Campo editável para digitar qualquer número + ícone do WhatsApp ao lado para escolher contato */}
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--nx-border)]">
                    <div
                      data-testid="ai-test-contact-box"
                      className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] focus-within:border-[var(--nx-primary)] flex items-center gap-2 transition-colors"
                    >
                      <input
                        type="tel"
                        inputMode="tel"
                        data-testid="ai-test-phone-input"
                        value={testPhoneInput}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^\d+\s()-]/g, '');
                          setTestPhoneInput(val);
                        }}
                        onBlur={() => {
                          const digits = testPhoneInput.replace(/\D/g, '');
                          if (digits !== botFeatures.testModePhone) {
                            handleUpdateBotFeatures({
                              testModePhone: digits,
                              testModeContactName: '',
                              testModeEnabled: digits ? botFeatures.testModeEnabled : false
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                        placeholder="Digite o número ou escolha..."
                        aria-label="Número de WhatsApp para Modo de Teste"
                        className="w-full min-w-0 bg-transparent text-xs font-medium text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] tabular-data focus:outline-none"
                      />
                      {botFeatures.testModeContactName &&
                        testPhoneInput.replace(/\D/g, '') === botFeatures.testModePhone && (
                          <span className="hidden sm:inline-block max-w-[96px] truncate px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] text-[10px] font-semibold text-[var(--nx-muted)] shrink-0">
                            {botFeatures.testModeContactName}
                          </span>
                        )}
                      {testPhoneInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setTestPhoneInput('');
                            handleUpdateBotFeatures({
                              testModeEnabled: false,
                              testModePhone: '',
                              testModeContactName: ''
                            });
                          }}
                          aria-label="Remover contato de teste"
                          title="Limpar contato de teste"
                          className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <WhatsAppPickerButton
                      active={aiTestPickerOpen}
                      onClick={() => setAiTestPickerOpen((v) => !v)}
                    />
                  </div>
                </div>
              </div>

              <WhatsAppContactsSidePanel
                standalone
                isOpen={aiTestPickerOpen}
                onClose={() => setAiTestPickerOpen(false)}
                contacts={contacts}
                selectedPhone={botFeatures.testModePhone}
                onSelect={(contact) => {
                  const cleanPhone = String(contact.phone || '').replace(/\D/g, '');
                  const displayName = contact.name || contact.pushName || cleanPhone;
                  setTestPhoneInput(cleanPhone);
                  handleUpdateBotFeatures({
                    testModePhone: cleanPhone,
                    testModeContactName: displayName,
                    testModeEnabled: true
                  });
                }}
              />

              {/* Comportamento do Atendente no WhatsApp (movido de Sincronização para Ajustes da IA) */}
              <div className="nx-spotlight-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-[var(--nx-text)]">
                      Comportamento & Proteção no WhatsApp
                    </h3>
                  </div>
                  <span className="text-[10.5px] font-medium text-[var(--nx-subtle)] px-2.5 py-1 rounded-full bg-[var(--nx-bg)] border border-[var(--nx-border)]">
                    Passe o mouse p/ ver em ação
                  </span>
                </div>

                <div className="divide-y divide-[var(--nx-border)]">
                  {[
                    {
                      key: 'ignoreGroups' as const,
                      demo: 'ignoreGroups' as FeatureDemoId,
                      title: 'Ignorar mensagens de grupos',
                      desc: 'Evita que o atendente NEO responda conversas de grupos familiares ou internos.',
                      icon: <Users className="w-4 h-4" />
                    },
                    {
                      key: 'rejectCalls' as const,
                      demo: 'rejectCalls' as FeatureDemoId,
                      title: 'Rejeitar chamadas automaticamente',
                      desc: 'Recusa ligações de voz/vídeo no WhatsApp comercial para manter o fluxo por texto e áudio.',
                      icon: <PhoneOff className="w-4 h-4" />
                    },
                    {
                      key: 'typingIndicator' as const,
                      demo: 'typingIndicator' as FeatureDemoId,
                      title: 'Indicador "digitando..." humanizado',
                      desc: 'Simula digitação proporcional ao tamanho da resposta (proteção anti-banimento).',
                      icon: <MessageCircle className="w-4 h-4" />
                    },
                    {
                      key: 'readReceipts' as const,
                      demo: 'readReceipts' as FeatureDemoId,
                      title: 'Confirmar leitura (dois riscos azuis)',
                      desc: 'Marca mensagens recebidas como lidas com atraso natural antes de responder.',
                      icon: <Eye className="w-4 h-4" />
                    },
                    {
                      key: 'alwaysOnline' as const,
                      demo: 'alwaysOnline' as FeatureDemoId,
                      title: 'Manter status "Online"',
                      desc: 'Exibe a conta como disponível continuamente no WhatsApp dos clientes.',
                      icon: <Radio className="w-4 h-4" />
                    }
                  ].map((item) => {
                    const checked = Boolean(whatsappSyncStatus?.preferences?.[item.key]);
                    return (
                      <FeatureMotionTooltip key={item.key} feature={item.demo}>
                        <div className="py-3.5 first:pt-1 last:pb-0 flex items-center justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-muted)] shrink-0 mt-0.5">
                              {item.icon}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--nx-text)]">
                                {item.title}
                              </div>
                              <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed mt-0.5">
                                {item.desc}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            aria-label={item.title}
                            onClick={() => handleToggleWhatsAppBehaviorPref(item.key)}
                            className="nx-checkbox shrink-0"
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                        </div>
                      </FeatureMotionTooltip>
                    );
                  })}
                </div>
              </div>

              {/* Card de Recursos Inteligentes da IA (mesmo estilo de linhas divididas + mini-tutoriais motion no hover) */}
              <div className="nx-spotlight-card p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[var(--nx-text)]">
                      Recursos Inteligentes da IA
                    </h3>
                    <p className="text-xs text-[var(--nx-muted)] mt-0.5">
                      Ative ou desative cada recurso de voz, PDF, anti-banimento, localização, avaliação e sentimento.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {savingBotFeatures && (
                      <span className="text-[11px] text-[var(--nx-volt-ink)] font-semibold">
                        Salvando...
                      </span>
                    )}
                    <span className="text-[10.5px] font-medium text-[var(--nx-subtle)] px-2.5 py-1 rounded-full bg-[var(--nx-bg)] border border-[var(--nx-border)]">
                      Passe o mouse p/ ver em ação
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[var(--nx-border)]" data-testid="ai-smart-features-list">
                  {[
                    {
                      key: 'audioUnderstandingEnabled' as const,
                      capKey: 'audioUnderstanding',
                      demo: 'audioUnderstanding' as FeatureDemoId,
                      title: 'Compreensão de Áudio',
                      desc: 'Ouve e entende áudios (.ogg/.mp3) do WhatsApp via Gemini.',
                      icon: Mic
                    },
                    {
                      key: 'pdfReadingEnabled' as const,
                      capKey: 'pdfReading',
                      demo: 'pdfReading' as FeatureDemoId,
                      title: 'Leitura de PDF & PIX',
                      desc: 'Lê boletos/comprovantes e registra em Cobranças.',
                      icon: FileText
                    },
                    {
                      key: 'antiBanEnabled' as const,
                      capKey: 'antiBan',
                      demo: 'antiBan' as FeatureDemoId,
                      title: 'Ritmo Humano Anti-Ban',
                      desc: 'Tempo proporcional de digitação, atraso de leitura e throttle.',
                      icon: Clock
                    },
                    {
                      key: 'quotedRepliesEnabled' as const,
                      capKey: 'quotedReplies',
                      demo: 'quotedReplies' as FeatureDemoId,
                      title: 'Citação de Mensagens',
                      desc: 'Responde citando diretamente a mensagem enviada pelo cliente.',
                      icon: MessageSquare
                    },
                    {
                      key: 'reactionsEnabled' as const,
                      capKey: 'reactions',
                      demo: 'reactions' as FeatureDemoId,
                      title: 'Reações com Emoji',
                      desc: 'Reage com joinha ou coração ao receber comprovantes e confirmações.',
                      icon: ThumbsUp
                    },
                    {
                      key: 'locationPinEnabled' as const,
                      capKey: 'locationPin',
                      demo: 'locationPin' as FeatureDemoId,
                      title: 'Pin no Mapa & vCard',
                      desc: 'Envia localização clicável e cartão de contato quando solicitado.',
                      icon: MapPin
                    },
                    {
                      key: 'sentimentAlertEnabled' as const,
                      capKey: 'sentimentAlert',
                      demo: 'sentimentAlert' as FeatureDemoId,
                      title: 'Alerta Vermelho de Sentimento',
                      desc: 'Detecta cliente irritado/urgente, pausa IA e alerta em vermelho.',
                      icon: AlertCircle
                    }
                  ].map((feat) => {
                    const allowedByAdmin = adminCaps[feat.capKey] !== false;
                    const active = allowedByAdmin && Boolean(botFeatures[feat.key]);
                    const Icon = feat.icon;
                    return (
                      <FeatureMotionTooltip key={feat.key} feature={feat.demo}>
                        <div className={`py-3.5 first:pt-1 last:pb-0 flex items-center justify-between gap-4 ${!allowedByAdmin ? 'opacity-60' : ''}`}>
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-muted)] shrink-0 mt-0.5">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-[var(--nx-text)]">
                                  {feat.title}
                                </span>
                                {!allowedByAdmin && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[9.5px] font-semibold text-[var(--nx-muted)]">
                                    <Lock className="w-2.5 h-2.5" /> Desativado pelo Admin
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed mt-0.5">
                                {feat.desc}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={active}
                            aria-label={feat.title}
                            disabled={!allowedByAdmin}
                            onClick={() => allowedByAdmin && handleUpdateBotFeatures({ [feat.key]: !active })}
                            className="nx-checkbox shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </button>
                        </div>
                      </FeatureMotionTooltip>
                    );
                  })}
                </div>

                {/* Modo de Avaliação Pós-Atendimento */}
                <div className="pt-3 border-t border-[var(--nx-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[var(--nx-text)]">
                      Avaliação Pós-Atendimento
                    </div>
                    <p className="text-[11px] text-[var(--nx-muted)]">
                      Escolha enviar o link direto do Google Meu Negócio (configurado em Dados Comerciais) ou uma enquete nativa no WhatsApp.
                    </p>
                  </div>
                  <CustomSelect
                    variant="compact"
                    value={botFeatures.reviewMode}
                    onChange={(val) =>
                      handleUpdateBotFeatures({
                        reviewMode: val as 'google_review' | 'poll_csat' | 'both'
                      })
                    }
                    options={[
                      { value: 'google_review', label: 'Link direto Google Meu Negócio' },
                      { value: 'poll_csat', label: 'Enquete Nativa no WhatsApp (CSAT)' },
                      { value: 'both', label: 'Google Meu Negócio + Enquete CSAT' }
                    ]}
                    buttonClassName="py-2 bg-[var(--nx-bg)] min-w-[230px]"
                  />
                </div>
              </div>
            </div>

            {/* Coluna Direita (5 cols): Persona, Tom de Voz & Políticas da IA */}
            <form
              onSubmit={handleSaveSettings}
              className="lg:col-span-5 nx-spotlight-card p-6 space-y-5 h-fit"
            >
              <div>
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Persona & Regras da IA
                </h2>
              </div>

              <div className="nx-field">
                <input
                  type="text"
                  placeholder=" "
                  value={attendantName}
                  onChange={(e) => setAttendantName(e.target.value)}
                />
                <label>Nome do atendente virtual</label>
              </div>

              <div className="nx-field">
                <input
                  type="text"
                  placeholder=" "
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                />
                <label>Tom de voz e postura na conversa</label>
              </div>

              <div className="nx-field">
                <textarea
                  rows={3}
                  placeholder=" "
                  value={deliveryPolicy}
                  onChange={(e) => setDeliveryPolicy(e.target.value)}
                />
                <label>Política de agendamento, preparo ou entregas</label>
              </div>

              <div className="nx-field">
                <input
                  type="text"
                  placeholder=" "
                  value={paymentMethods}
                  onChange={(e) => setPaymentMethods(e.target.value)}
                />
                <label>Meios de pagamento aceitos</label>
              </div>

              <button type="submit" className="nx-btn-primary w-full py-2.5 text-xs justify-center">
                Salvar ajustes da IA
              </button>
            </form>
          </div>
          );
        })()}

        {/* ABA 10: CONSOLE SUPER ADMIN */}
        {activeTab === 'superadmin' && user.role === 'SUPER_ADMIN' && (
          <div className="space-y-6 animate-fade-up">
            <SuperAdminConsole
              tenants={tenants}
              defaultTenantSlug={selectedTenant?.slug}
              onNotify={(msg) => showToast(msg)}
              onRefreshSession={() => onRefreshSession()}
            />

            <div>
              <h2 className="text-base font-bold text-[var(--nx-text)]">
                Visão Geral de Empresas e Feature Flags
              </h2>
            </div>

            <div className="nx-spotlight-card overflow-x-auto">
              <table className="w-full min-w-[620px] text-left border-collapse">
                <thead>
                  <tr className="bg-[var(--nx-surface-alt)] border-b border-[var(--nx-border)] text-xs font-semibold text-[var(--nx-muted)]">
                    <th className="py-3 px-4">Estabelecimento</th>
                    <th className="py-3 px-4">Perfil</th>
                    <th className="py-3 px-4">Catálogo (stock)</th>
                    <th className="py-3 px-4">Serviços (services)</th>
                    <th className="py-3 px-4">Vendas (sales)</th>
                    <th className="py-3 px-4">Agenda (appointments)</th>
                    <th className="py-3 px-4">Contas (documents)</th>
                    <th className="py-3 px-4">Links (web_links)</th>
                    <th className="py-3 px-4">Orçamento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border)] text-xs">
                  {tenants.map((t) => {
                    const mods: string[] = parseModules(t.enabledModules);
                    return (
                      <tr key={t.id}>
                        <td className="py-3 px-4 font-semibold text-[var(--nx-text)]">
                          <div className="flex items-center gap-2">
                            <span>{t.name}</span>
                            {selectedTenant?.id !== t.id && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedTenant(t);
                                  selectTab('overview');
                                }}
                                className="px-2 py-0.5 rounded-full text-[10px] font-semibold border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
                              >
                                Abrir
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[var(--nx-muted)]">{t.businessType}</td>
                        {['stock', 'services', 'sales', 'appointments', 'documents', 'web_links'].map((modKey) => {
                          const active = mods.includes(modKey);
                          return (
                            <td key={modKey} className="py-3 px-4">
                              <button
                                onClick={() => handleToggleModuleAdmin(t, modKey)}
                                className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                  active
                                    ? 'bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] border-[var(--nx-accent-border)]'
                                    : 'bg-[var(--nx-bg)] text-[var(--nx-subtle)] border-[var(--nx-border)]'
                                }`}
                              >
                                {active ? 'Habilitado' : 'Desativado'}
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setAdminSalesConfigTenant(t)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] transition-colors whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            Personalizar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Controle Granular Modular da Agenda (Sub-funções por Empresa) */}
            <div className="pt-4 space-y-3" data-testid="superadmin-agenda-flags">
              <div>
                <h3 className="text-base font-bold text-[var(--nx-text)]">
                  Sub-funções Modulares da Agenda por Empresa
                </h3>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {tenants.map((t) => {
                  const tSettings = t.parsedSettings || t.settings || {};
                  const af = {
                    manualAgenda: tSettings.agendaFeatures?.manualAgenda !== false,
                    autoConfirmation: tSettings.agendaFeatures?.autoConfirmation !== false,
                    clientSelfBooking: Boolean(tSettings.agendaFeatures?.clientSelfBooking),
                    whatsappCommand: tSettings.agendaFeatures?.whatsappCommand !== false,
                    confirmationLeadHours: Number(tSettings.agendaFeatures?.confirmationLeadHours) || 24
                  };
                  const busy = savingAgendaAdminSlug === t.slug;

                  return (
                    <div
                      key={`agenda-cfg-${t.id}`}
                      className="nx-spotlight-card p-4 sm:p-5 space-y-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--nx-border)]">
                        <div>
                          <div className="text-sm font-bold text-[var(--nx-text)]">{t.name}</div>
                          <div className="text-[11px] text-[var(--nx-muted)]">
                            {af.clientSelfBooking
                              ? 'Perfil atual: Clínica / Autoagendamento IA'
                              : 'Perfil atual: Equipe / Desentupidora (sem autoagendamento)'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateAdminAgendaFeatures(t, { preset: 'team_only' })
                            }
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              !af.clientSelfBooking
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            Modo Equipe
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateAdminAgendaFeatures(t, { preset: 'clinic_self_booking' })
                            }
                            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                              af.clientSelfBooking
                                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            Modo Clínica
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          {
                            key: 'manualAgenda',
                            label: 'Agenda Manual',
                            desc: 'Cadastro no painel'
                          },
                          {
                            key: 'autoConfirmation',
                            label: 'Confirmação WhatsApp',
                            desc: 'Pergunta Sim/Não automática'
                          },
                          {
                            key: 'clientSelfBooking',
                            label: 'Autoagendamento IA',
                            desc: 'Cliente marca horário livre'
                          },
                          {
                            key: 'whatsappCommand',
                            label: 'Comando !agenda',
                            desc: 'Equipe agenda pelo WhatsApp'
                          }
                        ].map((item) => {
                          const enabled = Boolean((af as any)[item.key]);
                          return (
                            <button
                              key={item.key}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleUpdateAdminAgendaFeatures(t, { [item.key]: !enabled })
                              }
                              className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                                enabled
                                  ? 'bg-[var(--nx-accent-bg)] border-[var(--nx-accent-border)]'
                                  : 'bg-[var(--nx-bg)] border-[var(--nx-border)] opacity-75'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[var(--nx-text)] truncate">
                                  {item.label}
                                </div>
                                <div className="text-[10.5px] text-[var(--nx-muted)] truncate">
                                  {item.desc}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                  enabled
                                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-[var(--nx-surface-alt)] text-[var(--nx-subtle)]'
                                }`}
                              >
                                {enabled ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                        <span className="text-[var(--nx-muted)] font-medium">
                          Antecedência da confirmação:
                        </span>
                        <div className="flex items-center gap-1">
                          {[2, 4, 12, 24, 48].map((hrs) => (
                            <button
                              key={hrs}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleUpdateAdminAgendaFeatures(t, {
                                  confirmationLeadHours: hrs
                                })
                              }
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                af.confirmationLeadHours === hrs
                                  ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                                  : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                              }`}
                            >
                              {hrs}h
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Controle Granular de Funções do WhatsApp & IA por Empresa */}
            <div className="pt-4 space-y-3" data-testid="superadmin-whatsapp-flags">
              <div>
                <h3 className="text-base font-bold text-[var(--nx-text)]">
                  Funções Modulares do WhatsApp &amp; IA por Empresa
                </h3>
                <p className="text-xs text-[var(--nx-muted)]">
                  Libere ou bloqueie individualmente cada capacidade do bot no WhatsApp para cada cliente (o que estiver OFF fica bloqueado no prompt, no servidor e nas configurações do cliente).
                </p>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {tenants.map((t) => {
                  const tSettings = getTenantSettingsObj(t);
                  const wc = tSettings.whatsappCapabilities || {};
                  const busyWa = savingWaCapsAdminSlug === t.slug;
                  const activeCount = ADMIN_WHATSAPP_CAPABILITY_ITEMS.filter(
                    (it) => wc[it.key] !== false
                  ).length;

                  return (
                    <div
                      key={`wa-caps-${t.id}`}
                      className="nx-spotlight-card p-4 sm:p-5 space-y-3.5"
                      data-testid={`superadmin-wa-card-${t.slug}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--nx-border)]">
                        <div>
                          <div className="text-sm font-bold text-[var(--nx-text)]">{t.name}</div>
                          <div className="text-[11px] text-[var(--nx-muted)]">
                            {activeCount} de {ADMIN_WHATSAPP_CAPABILITY_ITEMS.length} recursos WhatsApp liberados
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {[
                            { preset: 'guri_services', label: 'Desentupidora 24h' },
                            { preset: 'retail', label: 'Varejo' },
                            { preset: 'clinic', label: 'Clínica' },
                            { preset: 'full', label: 'Completo' }
                          ].map((p) => (
                            <button
                              key={p.preset}
                              type="button"
                              disabled={busyWa}
                              onClick={() => handleUpdateAdminWhatsAppCaps(t, { preset: p.preset })}
                              className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)] transition-colors"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {ADMIN_WHATSAPP_CAPABILITY_ITEMS.map((item) => {
                          const enabled = wc[item.key] !== false;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              disabled={busyWa}
                              data-testid={`admin-wa-cap-${t.slug}-${item.key}`}
                              onClick={() =>
                                handleUpdateAdminWhatsAppCaps(t, { [item.key]: !enabled })
                              }
                              className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                                enabled
                                  ? 'bg-[var(--nx-accent-bg)] border-[var(--nx-accent-border)]'
                                  : 'bg-[var(--nx-bg)] border-[var(--nx-border)] opacity-75'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[var(--nx-text)] truncate">
                                  {item.label}
                                </div>
                                <div className="text-[10.5px] text-[var(--nx-muted)] truncate">
                                  {item.desc}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                  enabled
                                    ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-[var(--nx-surface-alt)] text-[var(--nx-subtle)]'
                                }`}
                              >
                                {enabled ? 'ON' : 'OFF'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Gerenciador de Banners do Carrossel da Tela de Login / Cadastro */}
            <div className="pt-4 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[var(--nx-text)]">
                  Banners da Tela de Login & Cadastro (Carrossel)
                </h3>
                <p className="text-xs text-[var(--nx-muted)]">
                  Adicione imagens promocionais, avisos ou fotos do sistema que ficam passando automaticamente na coluna esquerda do login.
                </p>
              </div>

              <form
                onSubmit={handleSaveAuthSlide}
                className="bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-medium text-[var(--nx-muted)] mb-1">
                    Título do banner
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Promoção Plano Anual"
                    value={newSlide.title}
                    onChange={(e) => setNewSlide({ ...newSlide, title: e.target.value })}
                    className="w-full px-3 py-2 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-medium text-[var(--nx-muted)] mb-1">
                    Subtítulo curto
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 30% OFF para novas clínicas"
                    value={newSlide.subtitle}
                    onChange={(e) => setNewSlide({ ...newSlide, subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--nx-muted)] mb-1">
                    Selo (Badge)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Novidade"
                    value={newSlide.badge}
                    onChange={(e) => setNewSlide({ ...newSlide, badge: e.target.value })}
                    className="w-full px-3 py-2 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-medium text-[var(--nx-muted)] mb-1">
                    URL da imagem
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://..."
                    value={newSlide.imageUrl}
                    onChange={(e) => setNewSlide({ ...newSlide, imageUrl: e.target.value })}
                    className="w-full px-3 py-2 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] outline-none"
                  />
                </div>
                <div className="md:col-span-2">
                  <button type="submit" className="nx-btn-primary w-full py-2 text-xs">
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar Banner
                  </button>
                </div>
              </form>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {authSlides.map((slide) => (
                  <div
                    key={slide.id}
                    className="bg-[var(--nx-surface)] border border-[var(--nx-border)] rounded-lg overflow-hidden flex flex-col justify-between"
                  >
                    <div className="relative h-32 bg-[var(--nx-bg)]">
                      <img
                        src={slide.imageUrl}
                        alt={slide.title}
                        className="w-full h-full object-cover"
                      />
                      {slide.badge && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-semibold bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]">
                          {slide.badge}
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--nx-text)] truncate">
                          {slide.title}
                        </div>
                        <div className="text-[11px] text-[var(--nx-muted)] line-clamp-2 mt-0.5">
                          {slide.subtitle || 'Sem subtítulo'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteAuthSlide(slide.id)}
                        className="p-1.5 rounded text-[var(--nx-subtle)] hover:text-[var(--nx-error)] shrink-0"
                        title="Remover banner"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* =================================================================== */}
      {/* MODAL 1: CRIAR / EDITAR SERVIÇO + VARIAÇÕES DE PORTE + RETORNO      */}
      {/* =================================================================== */}
      {serviceModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setServiceModalOpen(false);
          }}
        >
          <div className="nx-modal-box" role="dialog" aria-modal="true">
            <div className="nx-modal-main nx-modal-main--2col p-5 sm:p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight">
                  {editingService ? 'Editar Serviço & Variações' : 'Novo Serviço / Procedimento'}
                </h2>
                <button
                  type="button"
                  onClick={() => setServiceModalOpen(false)}
                  aria-label="Fechar modal"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveService} className="space-y-4">
                {/* Topo em 2 colunas: Dados do serviço à esquerda + Palco grande de mídia à direita */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                  <div className="lg:col-span-7 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          required
                          value={srvForm.name}
                          onChange={(e) => setSrvForm({ ...srvForm, name: e.target.value })}
                        />
                        <label>Nome do serviço *</label>
                      </div>

                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          required
                          value={srvForm.category}
                          onChange={(e) => setSrvForm({ ...srvForm, category: e.target.value })}
                        />
                        <label>Categoria</label>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                      <div className="nx-field !mb-0">
                        <input
                          type="text"
                          placeholder=" "
                          value={srvForm.sku}
                          onChange={(e) => setSrvForm({ ...srvForm, sku: e.target.value })}
                        />
                        <label>SKU (opcional)</label>
                      </div>

                      <CustomSelect
                        label="Unidade"
                        value={srvForm.unit}
                        onChange={(val) => setSrvForm({ ...srvForm, unit: val })}
                        options={[
                          { value: 'serviço', label: 'Por serviço' },
                          { value: 'hora', label: 'Por hora' },
                          { value: 'metro', label: 'Por metro' },
                          { value: 'visita', label: 'Por visita' },
                          { value: 'diária', label: 'Por diária' }
                        ]}
                      />
                    </div>

                    <div className="nx-field !mb-0">
                      <input
                        type="text"
                        placeholder=" "
                        value={srvForm.brand}
                        onChange={(e) => setSrvForm({ ...srvForm, brand: e.target.value })}
                      />
                      <label>Linha / Equipamento (opcional)</label>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                      <NumberField
                        label="Duração (min)"
                        value={srvForm.durationMinutes}
                        onChange={(val) => setSrvForm({ ...srvForm, durationMinutes: val })}
                        allowDecimal={false}
                        step={5}
                        min={5}
                        required
                      />
                      <NumberField
                        label="Valor base (R$)"
                        value={srvForm.price}
                        onChange={(val) => setSrvForm({ ...srvForm, price: val })}
                        currency
                        step={5}
                        min={0}
                        required
                      />
                    </div>
                  </div>

                  <div className="lg:col-span-5 flex flex-col">
                    <MediaFieldBox
                      variant="stage"
                      tenantSlug={selectedTenant?.slug || ''}
                      imageUrl={srvForm.imageUrl}
                      videoUrl={srvForm.videoUrl}
                      mediaGallery={srvForm.mediaGallery}
                      onChange={({ imageUrl, videoUrl, mediaGallery }) =>
                        setSrvForm((prev) => ({ ...prev, imageUrl, videoUrl, mediaGallery }))
                      }
                    />
                  </div>
                </div>

                {/* Tabela de Preço e Tempo por Porte / Complexidade (largura total, sem Padrão P / M / G) */}
                <div className="p-4 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="text-xs font-bold text-[var(--nx-text)]">
                        Tabela de Preço e Tempo por Porte / Complexidade
                      </div>
                      <p className="text-[11px] text-[var(--nx-muted)]">
                        Defina durações e valores diferenciados conforme o porte ou complexidade.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSrvForm((prev) => ({
                          ...prev,
                          variants: [
                            ...prev.variants,
                            { label: '', durationMinutes: 60, price: parseDecimalNumber(prev.price) || 0 }
                          ]
                        }))
                      }
                      className="h-8 px-3 rounded-lg text-[11px] font-semibold bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] hover:opacity-90 transition-opacity"
                    >
                      + Variação
                    </button>
                  </div>

                  {srvForm.variants.length > 0 && (
                    <div className="space-y-2">
                      {srvForm.variants.map((v, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            placeholder="Descrição da variação"
                            value={v.label}
                            onChange={(e) => {
                              const next = [...srvForm.variants];
                              next[idx] = { ...next[idx], label: e.target.value };
                              setSrvForm({ ...srvForm, variants: next });
                            }}
                            className="col-span-12 sm:col-span-6 h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                          />
                          <CompactNumberInput
                            placeholder="Min"
                            ariaLabel="Duração da variação em minutos"
                            allowDecimal={false}
                            step={5}
                            min={5}
                            value={v.durationMinutes}
                            onChange={(val) => {
                              const next = [...srvForm.variants];
                              next[idx] = { ...next[idx], durationMinutes: Number(val) };
                              setSrvForm({ ...srvForm, variants: next });
                            }}
                            className="col-span-5 sm:col-span-2"
                          />
                          <CompactNumberInput
                            placeholder="0,00"
                            ariaLabel="Valor da variação em reais"
                            currency
                            step={5}
                            min={0}
                            value={formatCurrencyFromNumberBrl(v.price)}
                            onChange={(val) => {
                              const next = [...srvForm.variants];
                              next[idx] = { ...next[idx], price: parseDecimalNumber(val) || 0 };
                              setSrvForm({ ...srvForm, variants: next });
                            }}
                            className="col-span-5 sm:col-span-3"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setSrvForm({
                                ...srvForm,
                                variants: srvForm.variants.filter((_, i) => i !== idx)
                              })
                            }
                            aria-label="Remover variação"
                            className="col-span-2 sm:col-span-1 h-10 flex items-center justify-center rounded-xl text-[var(--nx-subtle)] hover:text-[var(--nx-error)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Observações + Pílulas integradas DENTRO da caixa + Botão de seta para modelos */}
                <div className="rounded-xl border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all overflow-hidden">
                  <div className="px-3.5 pt-2.5 pb-1.5">
                    <label
                      htmlFor="srv-notes-textarea"
                      className="block text-[10px] font-semibold text-[var(--nx-primary)] mb-1"
                    >
                      Observações
                    </label>
                    <textarea
                      id="srv-notes-textarea"
                      rows={3}
                      placeholder="Digite detalhes, recomendações de preparo, garantias ou regras deste serviço..."
                      value={srvForm.description}
                      onChange={(e) => setSrvForm({ ...srvForm, description: e.target.value })}
                      className="w-full bg-transparent text-[13.5px] leading-relaxed text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] outline-none resize-none"
                    />
                  </div>

                  <div
                    className="px-3.5 py-2 border-t border-[var(--nx-border)] bg-[var(--nx-bg)]/55 flex items-center justify-between gap-2.5"
                    data-testid="srv-notes-pills-bar"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                      {templates.length > 0 ? (
                        templates.slice(0, 4).map((tpl) => {
                          const isActive = srvForm.description.includes(tpl.instruction);
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() =>
                                setSrvForm((prev) => ({
                                  ...prev,
                                  description: toggleSmartChipText(prev.description, tpl.instruction)
                                }))
                              }
                              className={`nx-smart-chip ${isActive ? 'active' : ''}`}
                            >
                              {tpl.name}
                            </button>
                          );
                        })
                      ) : (
                        <span className="text-[11px] text-[var(--nx-subtle)]">
                          Modelos rápidos de observação
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSrvSidePanelOpen((o) => !o)}
                      data-testid="srv-open-models-arrow"
                      aria-label={srvSidePanelOpen ? 'Fechar modelos salvos' : 'Abrir modelos salvos'}
                      title={srvSidePanelOpen ? 'Fechar modelos salvos' : 'Abrir modelos salvos'}
                      className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                        srvSidePanelOpen
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)]'
                      }`}
                    >
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          srvSidePanelOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {storeLocations.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--nx-text)] inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[var(--nx-volt-ink)]" />
                        Disponível nas unidades
                      </span>
                      <span className="text-[10px] text-[var(--nx-subtle)]">
                        {srvForm.availableLocationIds.length === 0
                          ? 'Todas as unidades'
                          : `${srvForm.availableLocationIds.length} selecionada(s)`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {storeLocations.map((loc) => {
                        const checked = srvForm.availableLocationIds.includes(loc.id);
                        return (
                          <button
                            key={loc.id}
                            type="button"
                            onClick={() =>
                              setSrvForm((prev) => ({
                                ...prev,
                                availableLocationIds: checked
                                  ? prev.availableLocationIds.filter((id) => id !== loc.id)
                                  : [...prev.availableLocationIds, loc.id]
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors ${
                              checked
                                ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border-[var(--nx-volt-border)] font-semibold'
                                : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                            <span>{loc.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-border)]">
                  <button
                    type="button"
                    onClick={() => setServiceModalOpen(false)}
                    className="h-10 px-4 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="nx-btn-primary h-10 px-5 text-xs">
                    {editingService ? 'Salvar alterações' : 'Cadastrar serviço'}
                  </button>
                </div>
              </form>
            </div>

            {renderCoupledTemplatesSidePanel(
              srvSidePanelOpen,
              () => setSrvSidePanelOpen(false),
              srvForm.description,
              (snippet) =>
                setSrvForm((prev) => ({
                  ...prev,
                  description: toggleSmartChipText(prev.description, snippet)
                }))
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: CRIAR / EDITAR AGENDAMENTO + PORTE + PROFISSIONAL + CHECKLIST */}
      {/* =================================================================== */}
      {apptModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setApptModalOpen(false);
          }}
        >
          <div className="nx-modal-box" role="dialog" aria-modal="true">
            <div className="nx-modal-main nx-modal-main--wide p-5 sm:p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight">
                  {editingAppt ? 'Editar Compromisso' : 'Novo Compromisso'}
                </h2>
                <button
                  type="button"
                  onClick={() => setApptModalOpen(false)}
                  aria-label="Fechar modal"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveAppointment} className="space-y-4">
                {/* Linha 1: Nome do Cliente + Telefone WhatsApp com botão minimalista da logo do WhatsApp */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="nx-field !mb-0 relative">
                    <input
                      type="text"
                      placeholder=" "
                      required
                      value={apptForm.customerName}
                      data-testid="appt-customer-name-input"
                      onChange={(e) => setApptForm({ ...apptForm, customerName: e.target.value })}
                      style={{ paddingRight: '46px' }}
                    />
                    <label>Nome do cliente *</label>
                    <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
                      <button
                        type="button"
                        onClick={() =>
                          setApptSidePanel(apptSidePanelMode === 'clients' ? 'none' : 'clients')
                        }
                        aria-label="Pesquisar clientes cadastrados"
                        title="Pesquisar clientes cadastrados"
                        data-testid="appt-client-picker-trigger"
                        className={`w-[32px] h-[32px] sm:w-[30px] sm:h-[30px] rounded-lg sm:rounded-md border flex items-center justify-center transition-all shrink-0 active:scale-95 ${
                          apptSidePanelMode === 'clients'
                            ? 'border-[#0A0A0B] bg-[#0A0A0B] text-[#D4FF00] dark:border-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] shadow-sm'
                            : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] hover:text-[var(--nx-primary)]'
                        }`}
                      >
                        <Search className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="nx-field !mb-0 relative">
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder=" "
                      value={apptForm.customerPhone}
                      onChange={(e) => setApptForm({ ...apptForm, customerPhone: e.target.value })}
                      style={{ paddingRight: '46px' }}
                    />
                    <label>Telefone WhatsApp</label>
                    <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
                      <WhatsAppPickerButton
                        active={apptSidePanelMode === 'contacts'}
                        onClick={() =>
                          setApptSidePanel(apptSidePanelMode === 'contacts' ? 'none' : 'contacts')
                        }
                      />
                    </div>
                  </div>
                </div>

                {/* Linha 1B: CPF / CNPJ com busca automática + confirmação (prioriza cliente cadastrado) */}
                <div>
                  <CnpjLookupField
                    value={apptForm.customerDocument}
                    onChange={(formatted) =>
                      setApptForm((prev) => ({ ...prev, customerDocument: formatted }))
                    }
                    label="CPF / CNPJ (opcional — busca automática)"
                    clients={clients}
                    selectedClientId={apptForm.clientId || null}
                    testId="appt-document-input"
                    onApplyRegisteredClient={(client) => {
                      setApptForm((prev) => ({
                        ...prev,
                        clientId: client.id,
                        customerDocument: client.document || prev.customerDocument,
                        customerName:
                          client.tradeName ||
                          client.legalName ||
                          client.representativeName ||
                          prev.customerName,
                        customerPhone:
                          client.linkedContactPhone || client.phone || prev.customerPhone,
                        address: client.address || prev.address
                      }));
                      showToast(`Cliente cadastrado "${client.tradeName}" aplicado pelo CPF/CNPJ.`);
                    }}
                    onApplyCnpjData={(data, { preserveExisting }) => {
                      setApptForm((prev) => {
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
                          address:
                            keep && prev.address.trim()
                              ? prev.address
                              : data.fullAddress || prev.address
                        };
                      });
                      showToast('Dados do CNPJ aplicados no agendamento.');
                    }}
                  />
                </div>

                {/* Linha 2: Serviço (puxa duração padrão editável) + Local / Endereço + Equipe Responsável */}
                {services.length > 0 && (
                  <div>
                    <CustomSelect
                      label="Serviço (puxa duração padrão — editável abaixo)"
                      className="!mb-0"
                      value={apptForm.serviceId}
                      onChange={(val) => handleSelectServiceInAppt(val)}
                      options={[
                        { value: '', label: 'Personalizado / livre' },
                        ...services.map((s) => ({
                          value: s.id,
                          label: `${s.name} (${s.durationMinutes || 60} min)`
                        }))
                      ]}
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="nx-field !mb-0">
                    <input
                      type="text"
                      placeholder=" "
                      value={apptForm.address}
                      onChange={(e) => setApptForm({ ...apptForm, address: e.target.value })}
                    />
                    <label>Local / Endereço</label>
                  </div>

                  <CustomSelect
                    label="Equipe Responsável"
                    className="!mb-0"
                    value={apptForm.professionalId}
                    onChange={(val) => setApptForm({ ...apptForm, professionalId: val })}
                    options={[
                      { value: '', label: 'Sem equipe específica' },
                      ...professionals
                        .filter(
                          (p) =>
                            p.active !== false &&
                            (hasProfessionalScope(p, 'agenda') ||
                              (Boolean(apptForm.professionalId) && p.id === apptForm.professionalId))
                        )
                        .map((p) => ({
                          value: p.id,
                          label: p.role ? `${p.name} (${p.role})` : p.name
                        }))
                    ]}
                  />
                </div>

                {/* Linha 3: Data, Horário (Pickers NEO) e Duração Média — todos com altura exata de 46px e ícones centralizados */}
                {(() => {
                  const [datePart, timePart] = String(apptForm.scheduledAt || '').split('T');
                  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(datePart || '') ? datePart : '';
                  const safeTime = /^\d{2}:\d{2}$/.test((timePart || '').slice(0, 5))
                    ? timePart.slice(0, 5)
                    : '10:00';

                  return (
                    <div className="grid grid-cols-12 gap-2.5 sm:gap-3.5 items-stretch">
                      <div className="col-span-12 sm:col-span-5 relative h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all">
                        <span className="absolute left-3 top-[6px] text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
                          Data *
                        </span>
                        <CustomDatePicker
                          variant="embedded"
                          value={safeDate}
                          onChange={(nextDate) =>
                            setApptForm((prev) => ({
                              ...prev,
                              scheduledAt: nextDate ? `${nextDate}T${safeTime}` : ''
                            }))
                          }
                          placeholder="Escolher data"
                          ariaLabel="Data do compromisso"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-3 relative h-[46px] rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all">
                        <span className="absolute left-3 top-[6px] text-[10px] font-semibold text-[var(--nx-primary)] leading-none pointer-events-none z-10">
                          Horário *
                        </span>
                        <CustomTimePicker
                          variant="embedded"
                          value={safeTime}
                          onChange={(nextTime) => {
                            const fallbackDay =
                              safeDate ||
                              new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                                .toISOString()
                                .slice(0, 10);
                            setApptForm((prev) => ({
                              ...prev,
                              scheduledAt: `${fallbackDay}T${nextTime}`
                            }));
                          }}
                          ariaLabel="Horário do compromisso"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-4">
                        <NumberField
                          label="Duração (min)"
                          value={apptForm.agreedDuration}
                          onChange={(val) => setApptForm({ ...apptForm, agreedDuration: val })}
                          allowDecimal={false}
                          step={5}
                          min={15}
                          className="!mb-0"
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Alerta ao vivo de disponibilidade, ocupação, feriado, duração e conflito */}
                {(() => {
                  if (!apptForm.scheduledAt) return null;
                  const [datePart, timePart] = String(apptForm.scheduledAt).split('T');
                  const safeTime = (timePart || '').slice(0, 5);
                  const dur = Math.max(15, Number(apptForm.agreedDuration) || 60);

                  if (apptAvailabilityLoading && !apptAvailability) {
                    return (
                      <div className="px-3.5 py-2 rounded-xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[11px] text-[var(--nx-muted)]">
                        Verificando disponibilidade real da agenda...
                      </div>
                    );
                  }

                  if (apptAvailability && !apptAvailability.isOpen) {
                    return (
                      <div className="space-y-2 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Dia fechado:{' '}
                            {apptAvailability.holidayName
                              ? `Feriado — ${apptAvailability.holidayName}`
                              : apptAvailability.reason || 'fora do expediente'}
                          </span>
                        </div>
                        {Array.isArray(apptAvailability.nextAvailableDays) &&
                          apptAvailability.nextAvailableDays.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="opacity-80">Próximos dias livres:</span>
                              {apptAvailability.nextAvailableDays.slice(0, 3).map((d: any) => (
                                <button
                                  key={d.date}
                                  type="button"
                                  onClick={() =>
                                    setApptForm((prev) => ({
                                      ...prev,
                                      scheduledAt: `${d.date}T${d.availableTimes?.[0] || '09:00'}`
                                    }))
                                  }
                                  className="px-2 py-0.5 rounded-md border border-rose-500/35 bg-[var(--nx-surface)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] font-medium"
                                >
                                  {d.dateBr} ({d.availableTimes?.[0]})
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    );
                  }

                  const startMs = new Date(apptForm.scheduledAt).getTime();
                  const endMs = startMs + dur * 60000;
                  const overlap = !Number.isNaN(startMs)
                    ? appointments.find((a) => {
                        if (editingAppt && a.id === editingAppt.id) return false;
                        if (a.status === 'CANCELLED' || a.confirmationStatus === 'DECLINED') return false;
                        if (apptForm.professionalId && a.professionalId && a.professionalId !== apptForm.professionalId) {
                          return false;
                        }
                        const aStart = new Date(a.scheduledAt).getTime();
                        const aDur =
                          Math.max(15, Number(a.agreedDuration || a.service?.durationMinutes || 60)) *
                          60000;
                        return startMs < aStart + aDur && endMs > aStart;
                      })
                    : null;

                  const freeTimes: string[] = Array.isArray(apptAvailability?.availableTimes)
                    ? apptAvailability.availableTimes
                    : [];

                  const fitsWindow = (() => {
                    if (!apptAvailability?.periods?.length || !/^\d{2}:\d{2}$/.test(safeTime)) return true;
                    const [sh, sm] = safeTime.split(':').map(Number);
                    const sMin = sh * 60 + sm;
                    const eMin = sMin + dur;
                    return apptAvailability.periods.some((p: any) => {
                      const [ph, pm] = String(p.open).split(':').map(Number);
                      const [ch, cm] = String(p.close).split(':').map(Number);
                      return sMin >= ph * 60 + pm && eMin <= ch * 60 + cm;
                    });
                  })();

                  if (!fitsWindow) {
                    return (
                      <div className="space-y-2 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Este horário não comporta a duração inteira ({dur} min) dentro do expediente.
                          </span>
                        </div>
                        {freeTimes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="opacity-80">Horários livres:</span>
                            {freeTimes.slice(0, 6).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() =>
                                  setApptForm((prev) => ({
                                    ...prev,
                                    scheduledAt: `${datePart}T${t}`
                                  }))
                                }
                                className="px-2 py-0.5 rounded-md border border-rose-500/35 bg-[var(--nx-surface)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] font-medium tabular-data"
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (overlap) {
                    return (
                      <div className="space-y-2 px-3.5 py-2.5 rounded-xl bg-amber-500/12 border border-amber-500/35 text-xs text-amber-800 dark:text-amber-300">
                        <div className="flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>
                            Atenção: existe outro compromisso nesse horário (
                            <strong>{overlap.customerName}</strong>).
                          </span>
                        </div>
                        {freeTimes.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="opacity-80">Sugestões livres:</span>
                            {freeTimes.slice(0, 6).map((t) => (
                              <button
                                key={t}
                                type="button"
                                onClick={() =>
                                  setApptForm((prev) => ({
                                    ...prev,
                                    scheduledAt: `${datePart}T${t}`
                                  }))
                                }
                                className="px-2 py-0.5 rounded-md border border-amber-500/35 bg-[var(--nx-surface)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] font-medium tabular-data"
                              >
                                {t}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (apptAvailability?.status === 'almost_full') {
                    return (
                      <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-500/12 border border-amber-500/35 text-[11.5px] text-amber-800 dark:text-amber-300">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>
                          Este dia está <strong>quase cheio ({apptAvailability.occupancyPct}%)</strong> — restam{' '}
                          {freeTimes.length} horário(s) que comportam {dur} min.
                        </span>
                      </div>
                    );
                  }

                  if (apptAvailability?.isOpen) {
                    return (
                      <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11.5px] text-emerald-700 dark:text-emerald-300">
                        <span>
                          Horário livre · Dia <strong>{apptAvailability.statusLabel}</strong> ({apptAvailability.occupancyPct}%)
                        </span>
                        {apptAvailability.isSpecialHours && (
                          <span className="text-[10.5px] font-semibold">
                            Horário especial
                          </span>
                        )}
                      </div>
                    );
                  }

                  return null;
                })()}

                {/* Observações + Pílulas DENTRO da caixa + Botão de seta para modelos */}
                <div className="rounded-lg border-[1.5px] border-[var(--nx-border-strong)] bg-[var(--nx-surface)] focus-within:border-[var(--nx-primary)] focus-within:ring-[3px] focus-within:ring-[var(--nx-primary-ring)] transition-all overflow-hidden">
                  <div className="px-3.5 pt-2.5 pb-1.5">
                    <label
                      htmlFor="appt-notes-textarea"
                      className="block text-[10px] font-semibold text-[var(--nx-primary)] mb-1"
                    >
                      Observações
                    </label>
                    <textarea
                      id="appt-notes-textarea"
                      rows={3}
                      placeholder="Digite detalhes do atendimento, ponto de referência ou instruções..."
                      value={apptForm.notes}
                      onChange={(e) => setApptForm({ ...apptForm, notes: e.target.value })}
                      className="w-full bg-transparent text-[13.5px] leading-relaxed text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] outline-none resize-none"
                    />
                  </div>

                  {/* Barra de pílulas DENTRO da caixa de observação + seta no último item */}
                  <div
                    className="px-3.5 py-2 border-t border-[var(--nx-border)] bg-[var(--nx-bg)]/55 flex items-center justify-between gap-2.5"
                    data-testid="appt-notes-pills-bar"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
                      {templates.length > 0 ? (
                        templates.slice(0, 4).map((tpl) => {
                          const isActive = apptForm.notes.includes(tpl.instruction);
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() =>
                                setApptForm((prev) => ({
                                  ...prev,
                                  notes: toggleSmartChipText(prev.notes, tpl.instruction)
                                }))
                              }
                              className={`nx-smart-chip ${isActive ? 'active' : ''}`}
                            >
                              {tpl.name}
                            </button>
                          );
                        })
                      ) : (
                        <span className="text-[11px] text-[var(--nx-subtle)]">
                          Modelos rápidos de observação
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setApptSidePanel(apptSidePanelMode === 'models' ? 'none' : 'models')
                      }
                      data-testid="appt-open-models-arrow"
                      aria-label={
                        apptSidePanelMode === 'models'
                          ? 'Fechar modelos salvos'
                          : 'Abrir modelos salvos'
                      }
                      title={
                        apptSidePanelMode === 'models'
                          ? 'Fechar modelos salvos'
                          : 'Abrir modelos salvos'
                      }
                      className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-all ${
                        apptSidePanelMode === 'models'
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)]'
                      }`}
                    >
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          apptSidePanelMode === 'models' ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Disparo imediato de confirmação via WhatsApp (Checkbox customizado NEO) */}
                {agendaFeatures.autoConfirmation && (() => {
                  const canSend = apptForm.customerPhone.trim().length >= 8;
                  const checked = canSend && apptForm.sendConfirmationNow;
                  return (
                    <button
                      type="button"
                      disabled={!canSend}
                      onClick={() =>
                        canSend &&
                        setApptForm((p) => ({
                          ...p,
                          sendConfirmationNow: !p.sendConfirmationNow
                        }))
                      }
                      role="checkbox"
                      aria-checked={checked}
                      className={`w-full text-left flex items-center justify-between gap-3.5 px-3.5 py-3 rounded-xl border transition-colors ${
                        checked
                          ? 'bg-[var(--nx-accent-bg)] border-[var(--nx-accent-border)]'
                          : 'bg-[var(--nx-bg)] border-[var(--nx-border-strong)]'
                      } ${canSend ? 'cursor-pointer hover:border-[var(--nx-primary)]' : 'opacity-60 cursor-not-allowed'}`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--nx-text)]">
                          Já enviar pedido de confirmação no WhatsApp ao salvar
                        </div>
                        <div className="text-[11px] text-[var(--nx-muted)] mt-0.5 leading-snug">
                          {canSend
                            ? 'O bot envia a mensagem perguntando Sim/Não agora mesmo e atualiza a agenda com a resposta.'
                            : 'Selecione um contato no ícone do WhatsApp ou informe o telefone acima para ativar.'}
                        </div>
                      </div>
                      <span
                        className={`nx-checkbox shrink-0 ${checked ? 'is-checked' : ''}`}
                        aria-hidden="true"
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })()}

                <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--nx-border)]">
                  <button
                    type="button"
                    onClick={() => setApptModalOpen(false)}
                    className="h-10 px-4 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
                  >
                    Cancelar
                  </button>
                  <button type="submit" className="nx-btn-primary h-10 px-5 text-xs">
                    {editingAppt ? 'Salvar alterações' : 'Confirmar agendamento'}
                  </button>
                </div>
              </form>
            </div>

            {apptSidePanelMode !== 'none' && (
              <div
                onClick={() => setApptSidePanel('none')}
                aria-hidden="true"
                className="fixed inset-0 z-[10015] bg-black/50 backdrop-blur-[2px] min-[901px]:hidden"
              />
            )}
            <div
              className={`nx-modal-side-panel ${apptSidePanelMode !== 'none' ? 'open' : ''}`}
              role={apptSidePanelMode !== 'none' ? 'dialog' : undefined}
              aria-label={
                apptRenderedSidePanel === 'clients'
                  ? 'Selecionar Cliente Cadastrado'
                  : apptRenderedSidePanel === 'contacts'
                  ? 'Contatos do WhatsApp'
                  : 'Modelos Salvos'
              }
              data-testid={
                apptRenderedSidePanel === 'clients'
                  ? 'appt-client-side-panel'
                  : apptRenderedSidePanel === 'contacts'
                  ? 'whatsapp-contacts-side-panel'
                  : undefined
              }
            >
              {apptRenderedSidePanel === 'clients' ? (
                <RegisteredClientsSidePanel
                  bare
                  isOpen={apptSidePanelMode === 'clients'}
                  onClose={() => setApptSidePanel('none')}
                  clients={clients}
                  selectedClientName={apptForm.customerName}
                  testIdPrefix="appt"
                  onSelect={(client) => {
                    setApptForm((prev) => ({
                      ...prev,
                      clientId: client.id,
                      customerDocument: client.document || prev.customerDocument,
                      customerName:
                        client.tradeName || client.legalName || client.representativeName || prev.customerName,
                      customerPhone: client.linkedContactPhone || client.phone || prev.customerPhone,
                      address: client.address || prev.address
                    }));
                    showToast(`Cliente "${client.tradeName}" selecionado.`);
                    setApptSidePanel('none');
                  }}
                />
              ) : apptRenderedSidePanel === 'contacts' ? (
                <WhatsAppContactsSidePanel
                  bare
                  isOpen={apptSidePanelMode === 'contacts'}
                  onClose={() => setApptSidePanel('none')}
                  contacts={contacts}
                  selectedPhone={apptForm.customerPhone}
                  onSelect={(contact) =>
                    setApptForm((prev) => ({
                      ...prev,
                      customerName: contact.name || contact.pushName || prev.customerName,
                      customerPhone: contact.phone
                    }))
                  }
                />
              ) : (
                renderCoupledTemplatesSidePanel(
                  apptSidePanelMode === 'models',
                  () => setApptSidePanel('none'),
                  apptForm.notes,
                  (snippet) =>
                    setApptForm((prev) => ({
                      ...prev,
                      notes: toggleSmartChipText(prev.notes, snippet)
                    })),
                  true
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2B: CRIAR / EDITAR PROFISSIONAL E COMISSÃO (FEATURE 1)        */}
      {/* =================================================================== */}
      {profModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfModalOpen(false);
          }}
        >
          <div className="nx-modal-main p-6 max-w-md max-h-[90dvh] overflow-y-auto" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[var(--nx-text)]">
                {editingProf ? 'Editar Profissional / Recurso' : 'Novo Profissional / Recurso'}
              </h2>
              <button
                type="button"
                onClick={() => setProfModalOpen(false)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfessional} className="space-y-3.5">
              <div className="nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  required
                  value={profForm.name}
                  onChange={(e) => setProfForm({ ...profForm, name: e.target.value })}
                />
                <label>Nome do profissional ou equipe</label>
              </div>

              <div className="nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  required
                  value={profForm.role}
                  onChange={(e) => setProfForm({ ...profForm, role: e.target.value })}
                />
                <label>Cargo / Função</label>
              </div>

              <div className="nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  value={profForm.specialty}
                  onChange={(e) => setProfForm({ ...profForm, specialty: e.target.value })}
                />
                <label>Especialidade / área de atuação</label>
              </div>

              <div className="nx-field !mb-0">
                <input
                  type="tel"
                  inputMode="tel"
                  placeholder=" "
                  value={profForm.phone}
                  onChange={(e) => setProfForm({ ...profForm, phone: e.target.value })}
                />
                <label>Telefone / WhatsApp do profissional</label>
              </div>

              <div className="space-y-2 pt-1">
                <div>
                  <div className="text-xs font-bold text-[var(--nx-text)]">
                    Onde pode ser selecionado
                  </div>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Escolha em quais telas este profissional ou recurso aparece para seleção.
                  </p>
                </div>

                <div className="space-y-2">
                  {PROFESSIONAL_SCOPE_OPTIONS.map((opt) => {
                    const checked = profForm.availableScopes.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        data-testid={`prof-scope-${opt.key}`}
                        onClick={() =>
                          setProfForm((prev) => ({
                            ...prev,
                            availableScopes: checked
                              ? prev.availableScopes.filter((s) => s !== opt.key)
                              : [...prev.availableScopes, opt.key]
                          }))
                        }
                        className={`w-full p-3 rounded-xl border text-left flex items-start gap-3 transition-colors ${
                          checked
                            ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/35'
                            : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)]'
                        }`}
                      >
                        <span className="nx-checkbox mt-0.5 shrink-0" aria-hidden="true">
                          {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-[var(--nx-text)]">
                            {opt.label}
                          </span>
                          <span className="block text-[11px] text-[var(--nx-muted)] mt-0.5 leading-snug">
                            {opt.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setProfModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[var(--nx-muted)] border border-[var(--nx-border-strong)] rounded-md"
                >
                  Cancelar
                </button>
                <button type="submit" className="nx-btn-primary px-4 py-2 text-xs">
                  {editingProf ? 'Salvar alterações' : 'Cadastrar profissional'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2C: CRIAR / EDITAR EQUIPAMENTO (EQUIPE -> EQUIPAMENTOS)       */}
      {/* =================================================================== */}
      {equipModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEquipModalOpen(false);
          }}
        >
          <div className="nx-modal-main p-6 max-w-md" role="dialog" aria-modal="true" data-testid="modal-equipment">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[var(--nx-text)]">
                {editingEquip ? 'Editar Equipamento' : 'Novo Equipamento'}
              </h2>
              <button
                type="button"
                onClick={() => setEquipModalOpen(false)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEquipment} className="space-y-3.5">
              <div className="nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  required
                  value={equipForm.name}
                  data-testid="equipment-name-input"
                  onChange={(e) => setEquipForm({ ...equipForm, name: e.target.value })}
                />
                <label>Nome do equipamento *</label>
              </div>

              <div className="nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  value={equipForm.category}
                  data-testid="equipment-category-input"
                  onChange={(e) => setEquipForm({ ...equipForm, category: e.target.value })}
                />
                <label>Categoria (ex: Veículo, Máquina, Insumo)</label>
              </div>

              <div className="nx-field">
                <input
                  type="text"
                  placeholder=" "
                  value={equipForm.notes}
                  data-testid="equipment-notes-input"
                  onChange={(e) => setEquipForm({ ...equipForm, notes: e.target.value })}
                />
                <label>Observações (opcional)</label>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setEquipModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[var(--nx-muted)] border border-[var(--nx-border-strong)] rounded-md"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="equipment-save-btn"
                  className="nx-btn-primary px-4 py-2 text-xs"
                >
                  {editingEquip ? 'Salvar alterações' : 'Cadastrar equipamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2D: SUPER ADMIN PERSONALIZAR ORÇAMENTO POR EMPRESA            */}
      {/* =================================================================== */}
      {adminSalesConfigTenant && (
        <SalesFormConfigModal
          open={Boolean(adminSalesConfigTenant)}
          tenantSlug={adminSalesConfigTenant.slug}
          tenantName={adminSalesConfigTenant.name}
          initialConfig={
            getTenantSettingsObj(adminSalesConfigTenant).salesQuoteConfig ||
            DEFAULT_SALES_QUOTE_CONFIG
          }
          onClose={() => setAdminSalesConfigTenant(null)}
          onNotify={(msg) => showToast(msg)}
          onSaved={async (nextCfg) => {
            if (selectedTenant?.slug === adminSalesConfigTenant.slug) {
              setSalesConfig(nextCfg);
            }
            await onRefreshSession();
            showToast(`Formulário de orçamento de ${adminSalesConfigTenant.name} atualizado!`);
          }}
        />
      )}

      {/* =================================================================== */}
      {/* MODAL 3: VOUCHER / ORDEM DE SERVIÇO PDF & VISTORIA INTERATIVA       */}
      {/* =================================================================== */}
      {voucherAppt && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVoucherAppt(null);
          }}
        >
          <div className="nx-modal-main p-6 max-w-lg max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-[var(--nx-border)]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] flex items-center justify-center">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--nx-text)]">
                    Ordem de Serviço #OS-{voucherAppt.id.slice(-4).toUpperCase()}
                  </h2>
                  <p className="text-[11px] text-[var(--nx-subtle)]">{selectedTenant?.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVoucherAppt(null)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs mb-4">
              <div>
                <span className="text-[10px] uppercase text-[var(--nx-subtle)] block">Cliente</span>
                <strong className="text-[var(--nx-text)]">{voucherAppt.customerName}</strong>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[var(--nx-subtle)] block">WhatsApp</span>
                <strong className="text-[var(--nx-text)] tabular-data">{voucherAppt.customerPhone}</strong>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[var(--nx-subtle)] block">Data e Hora</span>
                <strong className="text-[var(--nx-text)] tabular-data">
                  {new Date(voucherAppt.scheduledAt).toLocaleString('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short'
                  })}
                </strong>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[var(--nx-subtle)] block">Profissional / Recurso</span>
                <strong className="text-[var(--nx-text)]">
                  {voucherAppt.professional?.name || 'Equipe Técnica'}
                </strong>
              </div>
            </div>

            {/* Rastreio de 4 Etapas dentro do Voucher */}
            <div className="mb-4 p-3 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)]">
              <div className="text-[10px] font-semibold uppercase text-[var(--nx-subtle)] mb-2">
                Etapa Atual da Ordem de Serviço (Clique para alterar e avisar cliente)
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {OS_STAGES.map((st) => {
                  const isCurrent = voucherAppt.status === st.key;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => handleSetApptStage(voucherAppt, st.key)}
                      className={`py-1.5 px-1.5 rounded text-[10px] font-semibold transition-colors ${
                        isCurrent
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border border-[var(--nx-border)] hover:text-[var(--nx-text)]'
                      }`}
                    >
                      {st.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-xs mb-4">
              <div className="flex items-center justify-between mb-1">
                <span className="font-semibold text-[var(--nx-text)]">
                  {voucherAppt.service?.name || 'Atendimento Geral'}
                  {voucherAppt.variantLabel ? ` (${voucherAppt.variantLabel})` : ''}
                </span>
                <span className="font-bold text-[var(--nx-primary)] tabular-data">
                  R$ {Number(voucherAppt.agreedPrice ?? voucherAppt.service?.price ?? 0).toFixed(2)}
                </span>
              </div>
              <p className="text-[11px] text-[var(--nx-muted)] leading-relaxed mt-1">
                {voucherAppt.notes || 'Apresente este comprovante na recepção no horário agendado.'}
              </p>
            </div>

            {/* Checklist de Entrada Interativo dentro do Voucher */}
            <div className="p-3.5 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs mb-4">
              <div className="font-semibold text-[var(--nx-text)] mb-2">
                Checklist de Recepção / Anamnese de Entrada:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(
                  new Set([
                    ...DEFAULT_CHECKIN_ITEMS,
                    ...(Array.isArray(voucherAppt.checkinChecklist)
                      ? voucherAppt.checkinChecklist
                      : [])
                  ])
                ).map((item) => {
                  const isChecked =
                    Array.isArray(voucherAppt.checkinChecklist) &&
                    voucherAppt.checkinChecklist.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleToggleVoucherChecklist(voucherAppt, item)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                        isChecked
                          ? 'bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] border-[var(--nx-accent-border)]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border)]'
                      }`}
                    >
                      {isChecked ? '● ' : '○ '}
                      {item}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--nx-border)]">
              <button
                type="button"
                disabled={voucherPdfLoading}
                onClick={() => handleDownloadVoucherPdf(voucherAppt)}
                className="px-3.5 py-2 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileDown className="w-3.5 h-3.5" />
                {voucherPdfLoading ? 'Gerando PDF...' : 'Baixar Comprovante PDF'}
              </button>

              <button
                type="button"
                onClick={() => handleSetApptStage(voucherAppt)}
                className="nx-btn-primary px-4 py-2 text-xs"
              >
                {voucherAppt.status === 'CONFIRMED'
                  ? '1. Validar Check-in Agora'
                  : voucherAppt.status === 'IN_PROGRESS'
                  ? '2. Marcar Pronto p/ Retirada (WhatsApp)'
                  : voucherAppt.status === 'READY_FOR_PICKUP'
                  ? '3. Confirmar Entrega Final'
                  : 'Reabrir Ordem de Serviço'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 4: NOTIFICAR CLIENTE COM AUTOCOMPLETE DE E-MAIL (MEDPET)      */}
      {/* =================================================================== */}
      {notifyAppt && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNotifyAppt(null);
          }}
        >
          <div className="nx-modal-main p-6 max-w-md max-h-[90dvh] overflow-y-auto" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[var(--nx-text)]">
                Enviar Comprovante & Lembrete
              </h2>
              <button
                type="button"
                onClick={() => setNotifyAppt(null)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {notifySent ? (
              <div className="py-6 text-center space-y-2 animate-fade-up">
                <div className="w-10 h-10 rounded-full bg-[var(--nx-accent-bg)] text-[var(--nx-accent)] flex items-center justify-center mx-auto font-bold">
                  OK
                </div>
                <p className="text-sm font-semibold text-[var(--nx-text)]">
                  Aviso enviado para {notifyAppt.customerName}!
                </p>
                <p className="text-xs text-[var(--nx-muted)]">
                  O comprovante foi disparado para o WhatsApp ({notifyAppt.customerPhone}) e e-mail informado.
                </p>
              </div>
            ) : (
              <div>
                <p className="text-xs text-[var(--nx-muted)] mb-4">
                  Envie os detalhes do agendamento de <strong>{notifyAppt.customerName}</strong> por WhatsApp e e-mail.
                </p>

                <EmailAutocompleteField
                  id={notifyEmailId}
                  label="E-mail do cliente (opcional)"
                  value={notifyEmail}
                  onChange={setNotifyEmail}
                  testId="notify-email-input"
                  suggestionsTestId="notify-email-suggestions"
                />

                <div className="p-3 rounded-md bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs text-[var(--nx-muted)] mb-4">
                  <strong className="text-[var(--nx-text)] block mb-1">
                    Prévia da mensagem automática ({notifyAppt.customerPhone}):
                  </strong>
                  Olá, {notifyAppt.customerName}! Confirmamos seu agendamento de{' '}
                  {notifyAppt.service?.name || 'Atendimento'} em {selectedTenant?.name} para{' '}
                  {new Date(notifyAppt.scheduledAt).toLocaleString('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short'
                  })}
                  . Protocolo #OS-{notifyAppt.id.slice(-4).toUpperCase()}.
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setNotifyAppt(null)}
                    className="px-4 py-2 text-xs font-medium text-[var(--nx-muted)] border border-[var(--nx-border-strong)] rounded-md"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifySent(true);
                      setTimeout(() => setNotifyAppt(null), 1800);
                    }}
                    className="nx-btn-primary px-4 py-2 text-xs"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Disparar confirmação
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 5: CRIAR / EDITAR PRODUTO COM CARACTERÍSTICAS OPCIONAIS       */}
      {/* =================================================================== */}
      {catModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCatModalOpen(false);
          }}
        >
          <div
            className="nx-modal-main nx-modal-main--2col p-5 sm:p-6"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-[var(--nx-text)] tracking-tight">
                {editingCatalog ? 'Editar Produto' : 'Novo Produto'}
              </h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                aria-label="Fechar modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCatalog} className="space-y-4">
              {/* Topo em 2 colunas: Dados do produto à esquerda + Palco grande de mídia à direita */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7 space-y-3.5">
                  <div className="nx-field !mb-0">
                    <input
                      type="text"
                      placeholder=" "
                      required
                      value={newCatalog.name}
                      onChange={(e) => setNewCatalog({ ...newCatalog, name: e.target.value })}
                    />
                    <label>Nome do produto *</label>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                    <div className="nx-field !mb-0">
                      <input
                        type="text"
                        placeholder=" "
                        required
                        value={newCatalog.code}
                        onChange={(e) => setNewCatalog({ ...newCatalog, code: e.target.value })}
                      />
                      <label>Código SKU *</label>
                    </div>
                    <div className="nx-field !mb-0">
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder=" "
                        value={newCatalog.ean}
                        onChange={(e) => setNewCatalog({ ...newCatalog, ean: e.target.value })}
                      />
                      <label>Código EAN / Barras</label>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-2.5 sm:gap-3.5">
                    <div className="col-span-6 sm:col-span-4 min-w-0">
                      <CustomSelect
                        label="Unidade"
                        value={newCatalog.unit}
                        onChange={(val) => setNewCatalog({ ...newCatalog, unit: val })}
                        options={[
                          { value: 'un', label: 'Unidade (un)' },
                          { value: 'cx', label: 'Caixa (cx)' },
                          { value: 'kg', label: 'Quilograma (kg)' },
                          { value: 'm', label: 'Metro (m)' },
                          { value: 'lt', label: 'Litro (lt)' },
                          { value: 'bd', label: 'Balde (bd)' },
                          { value: 'pct', label: 'Pacote (pct)' },
                          { value: 'kit', label: 'Kit (kit)' },
                          { value: 'par', label: 'Par (par)' }
                        ]}
                      />
                    </div>
                    <div className="nx-field !mb-0 col-span-6 sm:col-span-3 min-w-0">
                      <input
                        type="text"
                        placeholder=" "
                        value={newCatalog.brand}
                        onChange={(e) => setNewCatalog({ ...newCatalog, brand: e.target.value })}
                      />
                      <label>Marca</label>
                    </div>
                    <div className="nx-field !mb-0 col-span-12 sm:col-span-5 min-w-0">
                      <input
                        type="text"
                        placeholder=" "
                        value={newCatalog.category}
                        onChange={(e) => setNewCatalog({ ...newCatalog, category: e.target.value })}
                      />
                      <label>Categoria</label>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <NumberField
                      label="Preço (R$) *"
                      value={newCatalog.price}
                      onChange={(val) => setNewCatalog({ ...newCatalog, price: val })}
                      currency
                      step={0.5}
                      min={0}
                      required
                    />
                    <NumberField
                      label="Estoque *"
                      value={newCatalog.stockQty}
                      onChange={(val) => setNewCatalog({ ...newCatalog, stockQty: val })}
                      allowDecimal={false}
                      step={1}
                      min={0}
                      required
                    />
                  </div>
                </div>

                <div className="lg:col-span-5 flex flex-col">
                  <MediaFieldBox
                    variant="stage"
                    tenantSlug={selectedTenant?.slug || ''}
                    imageUrl={newCatalog.imageUrl}
                    videoUrl={newCatalog.videoUrl}
                    mediaGallery={newCatalog.mediaGallery}
                    onChange={({ imageUrl, videoUrl, mediaGallery }) =>
                      setNewCatalog((prev) => ({ ...prev, imageUrl, videoUrl, mediaGallery }))
                    }
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2.5">
                <div className="text-xs font-bold text-[var(--nx-text)]">
                  Peso & Dimensões
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <NumberField
                    label="Peso (kg)"
                    value={newCatalog.weightKg}
                    onChange={(val) => setNewCatalog({ ...newCatalog, weightKg: val })}
                    step={0.1}
                    min={0}
                  />
                  <NumberField
                    label="Compr. (cm)"
                    value={newCatalog.lengthCm}
                    onChange={(val) => setNewCatalog({ ...newCatalog, lengthCm: val })}
                    step={0.5}
                    min={0}
                  />
                  <NumberField
                    label="Largura (cm)"
                    value={newCatalog.widthCm}
                    onChange={(val) => setNewCatalog({ ...newCatalog, widthCm: val })}
                    step={0.5}
                    min={0}
                  />
                  <NumberField
                    label="Altura (cm)"
                    value={newCatalog.heightCm}
                    onChange={(val) => setNewCatalog({ ...newCatalog, heightCm: val })}
                    step={0.5}
                    min={0}
                  />
                </div>
              </div>

              <div className="nx-field !mb-0">
                <textarea
                  rows={2}
                  placeholder=" "
                  value={newCatalog.description}
                  onChange={(e) => setNewCatalog({ ...newCatalog, description: e.target.value })}
                />
                <label>Observações</label>
              </div>

              {storeLocations.length > 0 && (
                <div className="p-3.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--nx-text)] inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-[var(--nx-volt-ink)]" />
                      Disponível nas unidades
                    </span>
                    <span className="text-[10px] text-[var(--nx-subtle)]">
                      {newCatalog.availableLocationIds.length === 0
                        ? 'Todas as unidades'
                        : `${newCatalog.availableLocationIds.length} selecionada(s)`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {storeLocations.map((loc) => {
                      const checked = newCatalog.availableLocationIds.includes(loc.id);
                      return (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() =>
                            setNewCatalog((prev) => ({
                              ...prev,
                              availableLocationIds: checked
                                ? prev.availableLocationIds.filter((id) => id !== loc.id)
                                : [...prev.availableLocationIds, loc.id]
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11px] font-medium border transition-colors ${
                            checked
                              ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border-[var(--nx-volt-border)] font-semibold'
                              : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                          <span>{loc.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-4 border-t border-[var(--nx-border)]">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="h-10 px-4 text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] border border-[var(--nx-border-strong)] rounded-full transition-colors"
                >
                  Cancelar
                </button>
                <button type="submit" className="nx-btn-primary h-10 px-5 text-xs">
                  {editingCatalog ? 'Salvar alterações' : 'Cadastrar produto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 5B: IMPORTAR PLANILHA DE ESTOQUE (CSV / XLSX DE OUTRO PDV)    */}
      {/* =================================================================== */}
      {importModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportModalOpen(false);
          }}
        >
          <div className="nx-modal-main p-6 max-w-lg" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Importar Estoque via Planilha (CSV / Excel)
                </h2>
                <p className="text-[11px] text-[var(--nx-muted)]">
                  Envie a tabela exportada do seu ERP/PDV para cadastrar ou atualizar preços e estoque em lote.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs text-[var(--nx-muted)] mb-4 space-y-1">
              <div className="font-semibold text-[var(--nx-text)]">Colunas reconhecidas automaticamente:</div>
              <p className="text-[11px] leading-relaxed">
                <code>SKU / Codigo</code>, <code>EAN</code>, <code>Nome / Produto</code>, <code>Unidade</code>,{' '}
                <code>Marca</code>, <code>Categoria</code>, <code>Preco / Valor</code>, <code>Estoque / Qtd</code>,{' '}
                <code>Peso</code>, <code>Comprimento</code>, <code>Largura</code>, <code>Altura</code>,{' '}
                <code>Imagem</code> e <code>Video</code>.
              </p>
            </div>

            <label className="block w-full p-6 rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] hover:border-[var(--nx-primary)] bg-[var(--nx-surface-alt)] text-center cursor-pointer transition-colors">
              <Upload className="w-6 h-6 text-[var(--nx-primary)] mx-auto mb-2" />
              <div className="text-xs font-bold text-[var(--nx-text)]">
                {importLoading ? 'Processando planilha...' : 'Clique para selecionar arquivo .XLSX, .XLS ou .CSV'}
              </div>
              <div className="text-[11px] text-[var(--nx-muted)] mt-1">
                Itens com mesmo código SKU serão atualizados automaticamente
              </div>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                disabled={importLoading}
                onChange={handleImportSpreadsheet}
                className="hidden"
              />
            </label>

            {importResult && (
              <div className="mt-4 p-3.5 rounded-lg bg-[var(--nx-accent-bg)] border border-[var(--nx-accent-border)] text-xs text-[var(--nx-accent)]">
                <strong>Importação concluída ({importResult.fileName}):</strong> {importResult.imported} produtos
                salvos/atualizados ({importResult.skipped} linhas ignoradas).
              </div>
            )}

            <div className="flex justify-end pt-4">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[var(--nx-muted)] border border-[var(--nx-border-strong)] rounded-md"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 5C: ATUALIZAR PREÇOS / API DE SINCRONIZAÇÃO PDV EXTERNO       */}
      {/* =================================================================== */}
      {syncModalOpen && (
        <div
          className="nx-modal-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSyncModalOpen(false);
          }}
        >
          <div className="nx-modal-main p-6 max-w-lg max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-bold text-[var(--nx-text)]">
                  Atualizar Preços & Integração API PDV
                </h2>
                <p className="text-[11px] text-[var(--nx-muted)]">
                  Puxe preços atualizados de um provedor externo (ERP/PDV/Planilha) ou conecte via nossa API v1.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSyncModalOpen(false)}
                className="p-1.5 rounded-md text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSyncPrices} className="space-y-2">
              <div className="nx-field">
                <input
                  type="url"
                  placeholder=" "
                  value={pdvProviderUrl}
                  onChange={(e) => setPdvProviderUrl(e.target.value)}
                />
                <label>URL do Provedor PDV / ERP (JSON ou CSV público)</label>
              </div>

              <div className="nx-field">
                <input
                  type="text"
                  placeholder=" "
                  value={pdvApiKey}
                  onChange={(e) => setPdvApiKey(e.target.value)}
                />
                <label>Token / API Key de autenticação (opcional)</label>
              </div>

              <button
                type="submit"
                disabled={syncLoading}
                className="nx-btn-primary w-full py-2.5 text-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} />
                {syncLoading ? 'Sincronizando preços...' : 'Salvar e Atualizar Preços Agora'}
              </button>
            </form>

            {syncResult && (
              <div className="mt-4 p-3 rounded-lg bg-[var(--nx-accent-bg)] border border-[var(--nx-accent-border)] text-xs text-[var(--nx-accent)]">
                {syncResult.message ? (
                  <div>{syncResult.message}</div>
                ) : (
                  <div>
                    <strong>Sincronizado:</strong> {syncResult.updatedCount} preços atualizados e{' '}
                    {syncResult.createdCount} novos itens importados.
                  </div>
                )}
              </div>
            )}

            {/* Documentação Rápida da API Própria Neoxy v1 para PDVs externos */}
            <div className="mt-5 pt-4 border-t border-[var(--nx-border)] space-y-2">
              <div className="text-xs font-bold text-[var(--nx-text)]">
                Endpoint da API Neoxy (Para seu PDV empurrar preços automaticamente)
              </div>
              <div className="p-2.5 rounded bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[11px] font-mono text-[var(--nx-primary)] break-all">
                POST {window.location.origin}/api/v1/tenants/{selectedTenant?.slug}/catalog/sync
              </div>
              <div className="text-[11px] text-[var(--nx-muted)]">
                Header: <code>x-api-key: {pdvApiKey || 'neoxy-super-secret'}</code> / Body JSON:{' '}
                <code>{`{"items":[{"sku":"SKU-01","nome":"Produto","preco":99.90,"estoque":10}]}`}</code>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 7: CONFIRMAÇÃO DE EXCLUSÃO (ESTILO NEO)                       */}
      {/* =================================================================== */}
      {deleteTarget && (
        <div
          className="nx-modal-backdrop !z-[10050] !p-0 sm:!p-5"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeleteTarget(null);
          }}
        >
          <div
            className="nx-spotlight-card w-full sm:max-w-md px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 rounded-t-[28px] sm:rounded-2xl shadow-2xl animate-fade-up"
            role="dialog"
            aria-modal="true"
            data-testid="modal-confirm-delete"
          >
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3.5" />
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="nx-icon-tile nx-icon-tile--sm bg-rose-500/15 text-rose-500 border-rose-500/30 shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-[var(--nx-text)]">Confirmar exclusão</h2>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Esta remoção é permanente e não pode ser desfeita.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-full text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-[13px] text-[var(--nx-muted)] leading-relaxed mb-6">
              Tem certeza que deseja excluir{' '}
              <strong className="text-[var(--nx-text)]">
                "{deleteTarget.item.name || deleteTarget.item.customerName || deleteTarget.item.title}"
              </strong>
              ? Esta ação não pode ser desfeita.
            </p>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-11 sm:h-10 px-4 rounded-full text-xs font-medium text-[var(--nx-text)] border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] transition-colors w-full sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-11 sm:h-10 inline-flex items-center justify-center gap-1.5 px-5 rounded-full text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white transition-colors w-full sm:w-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BARRA INFERIOR MOBILE ESTILO APP + ABA EXPANSÍVEL "OUTROS" */}
      <MobileBottomDock
        activeTab={activeTab}
        onSelectTab={(tab) => {
          selectTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        enabledModules={enabledModules}
        isSuperAdmin={user?.role === 'SUPER_ADMIN'}
        userName={user?.name}
        userEmail={user?.email}
        handoffCount={metrics?.handoffSessions || 0}
        dueReturnsCount={dueReturnsCount}
        whatsappConnected={Boolean(whatsappSyncStatus?.isConnected)}
        hasWhatsappStatus={Boolean(whatsappSyncStatus)}
        onLogout={() => {
          setToken(null);
          onLogout();
        }}
      />
    </div>
  );
};
