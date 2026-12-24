import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { CustomSelect, SelectOption } from '../../CustomSelect';

export interface AdminModulesTabProps {
  tenantSlug: string;
  tenantName?: string;
  onNotify: (msg: string) => void;
  onUpdated: () => Promise<void> | void;
}

interface ToolDetailItem {
  key: string;
  label: string;
  description?: string;
  kind?: string;
  allowedModes?: string[];
  storedMode?: string;
  effectiveMode?: string;
  blockedByModule?: boolean;
  blockedReason?: string | null;
  requiredModule?: string | null;
  lockedOn?: boolean;
}

interface ModulesApiResponse {
  success?: boolean;
  tenant?: {
    id: string;
    slug: string;
    name: string;
    businessType?: string;
    enabledModules?: string[];
    active?: boolean;
  };
  availableModules?: string[];
  businessTypePresets?: Record<string, string[]>;
  whatsappCapabilities?: Record<string, boolean>;
  whatsappCapabilityPresets?: Record<string, Record<string, boolean>>;
  moduleToToolKeys?: Record<string, string[]>;
  effectivePolicies?: Record<string, string>;
  toolDetails?: Record<string, ToolDetailItem>;
}

const DEFAULT_AVAILABLE_MODULES = [
  'stock',
  'services',
  'sales',
  'appointments',
  'documents',
  'web_links',
  'crm',
  'prospecting'
] as const;

const DEFAULT_BUSINESS_TYPE_PRESETS: Record<string, string[]> = {
  RETAIL: ['stock', 'sales', 'crm'],
  SERVICES: ['services', 'sales', 'appointments', 'crm'],
  OFFICE: ['appointments', 'documents', 'crm'],
  HYBRID: ['stock', 'services', 'sales', 'appointments', 'documents', 'crm']
};

const DEFAULT_MODULE_TO_TOOL_KEYS: Record<string, string[]> = {
  appointments: ['manage_appointments', 'send_appointment_confirmation', 'query_availability'],
  sales: ['create_quote', 'create_sale'],
  documents: ['send_billing'],
  services: ['query_catalog_prices'],
  stock: ['query_catalog_prices'],
  web_links: [],
  crm: [],
  prospecting: []
};

const FALLBACK_TOOL_LABELS: Record<string, string> = {
  manage_appointments: 'Marcar, remarcar e cancelar',
  send_appointment_confirmation: 'Enviar confirmação',
  query_availability: 'Consultar horários livres e dias cheios',
  create_quote: 'Criar orçamento',
  create_sale: 'Criar venda',
  send_billing: 'Enviar cobrança',
  query_catalog_prices: 'Consultar serviços, produtos e preços',
  human_handoff: 'Transferir para humano'
};

const BUSINESS_TYPE_OPTIONS: SelectOption[] = [
  { value: 'RETAIL', label: 'Varejo / Comércio (RETAIL)' },
  { value: 'SERVICES', label: 'Serviços / Agenda (SERVICES)' },
  { value: 'OFFICE', label: 'Escritório / Consultório (OFFICE)' },
  { value: 'HYBRID', label: 'Híbrido / Completo (HYBRID)' }
];

const MODULE_META: Record<
  string,
  {
    label: string;
    description: string;
    offImpactNote?: string;
  }
> = {
  stock: {
    label: 'Estoque & Produtos',
    description: 'Catálogo de produtos físicos, preços, variações e consulta de saldo em estoque.',
    offImpactNote: 'Desativa a consulta de catálogo/estoque pela IA (se Serviços também estiver desligado).'
  },
  services: {
    label: 'Serviços & Procedimentos',
    description: 'Lista de serviços, durações padrão, variações por porte e valores de atendimento.',
    offImpactNote: 'Desativa a listagem de serviços pela IA e o catálogo de procedimentos.'
  },
  sales: {
    label: 'Vendas & Orçamentos',
    description: 'Geração de orçamentos estruturados, vendas diretas e PDF comercial.'
  },
  appointments: {
    label: 'Agenda & Agendamentos',
    description: 'Horários disponíveis, marcações, remarcações, cancelamentos e confirmações.'
  },
  documents: {
    label: 'Cobranças & Documentos',
    description: 'Envio de cobranças, boletos, notas fiscais e leitura de documentos financeiros.'
  },
  web_links: {
    label: 'Web · Links (LinkHub)',
    description: 'Página pública de links, vitrine mobile e blocos interativos da empresa.',
    offImpactNote: 'Bloqueia o gerenciador de links e as rotas públicas/API do LinkHub.'
  },
  crm: {
    label: 'CRM & Relacionamento',
    description: 'Contatos do WhatsApp, campanhas promocionais, respostas rápidas e radar de retorno.',
    offImpactNote: 'Desativa respostas rápidas automáticas, promoções e contexto CRM no atendimento.'
  },
  prospecting: {
    label: 'Prospecção Ativa',
    description: 'Captação, qualificação e classificação automática de leads na fila comercial.',
    offImpactNote: 'Bloqueia a ferramenta classificar_lead_prospeccao na IA e o módulo de prospecção.'
  }
};

const WHATSAPP_CAPABILITY_ITEMS: ReadonlyArray<{
  key: string;
  label: string;
  desc: string;
}> = [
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
];

const DEFAULT_WHATSAPP_CAPABILITIES: Record<string, boolean> = {
  whatsappEnabled: true,
  audioUnderstanding: true,
  visionPhotos: true,
  pdfReading: true,
  antiBan: true,
  quotedReplies: true,
  reactions: true,
  locationPin: true,
  polls: true,
  postServiceReview: true,
  sentimentAlert: true,
  quickReplies: true,
  catalogMediaSend: true
};

const DEFAULT_WHATSAPP_PRESETS: Record<string, Record<string, boolean>> = {
  guri_services: {
    ...DEFAULT_WHATSAPP_CAPABILITIES,
    pdfReading: false
  },
  retail: { ...DEFAULT_WHATSAPP_CAPABILITIES },
  clinic: { ...DEFAULT_WHATSAPP_CAPABILITIES },
  full: { ...DEFAULT_WHATSAPP_CAPABILITIES },
  minimal: {
    whatsappEnabled: true,
    audioUnderstanding: false,
    visionPhotos: false,
    pdfReading: false,
    antiBan: true,
    quotedReplies: false,
    reactions: false,
    locationPin: false,
    polls: false,
    postServiceReview: false,
    sentimentAlert: false,
    quickReplies: true,
    catalogMediaSend: false
  }
};

const WHATSAPP_PRESET_META: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'guri_services', label: 'Desentupidora 24h' },
  { key: 'retail', label: 'Varejo' },
  { key: 'clinic', label: 'Clínica' },
  { key: 'full', label: 'Completo' },
  { key: 'minimal', label: 'Mínimo' }
];

function normalizeCaps(raw?: Record<string, boolean>): Record<string, boolean> {
  const next: Record<string, boolean> = {};
  for (const item of WHATSAPP_CAPABILITY_ITEMS) {
    next[item.key] =
      raw && typeof raw[item.key] === 'boolean'
        ? raw[item.key]
        : DEFAULT_WHATSAPP_CAPABILITIES[item.key];
  }
  return next;
}

function sameModules(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((m) => setA.has(m));
}

function sameCaps(a: Record<string, boolean>, b: Record<string, boolean>): boolean {
  return WHATSAPP_CAPABILITY_ITEMS.every((it) => Boolean(a[it.key]) === Boolean(b[it.key]));
}

export const AdminModulesTab: React.FC<AdminModulesTabProps> = ({
  tenantSlug,
  tenantName,
  onNotify,
  onUpdated
}) => {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [availableModules, setAvailableModules] = useState<string[]>([...DEFAULT_AVAILABLE_MODULES]);
  const [businessTypePresets, setBusinessTypePresets] = useState<Record<string, string[]>>(
    DEFAULT_BUSINESS_TYPE_PRESETS
  );
  const [moduleToToolKeys, setModuleToToolKeys] = useState<Record<string, string[]>>(
    DEFAULT_MODULE_TO_TOOL_KEYS
  );
  const [toolDetails, setToolDetails] = useState<Record<string, ToolDetailItem>>({});
  const [whatsappPresets, setWhatsappPresets] = useState<Record<string, Record<string, boolean>>>(
    DEFAULT_WHATSAPP_PRESETS
  );

  // Estado salvo no servidor (para detectar rascunho não salvo)
  const [savedBusinessType, setSavedBusinessType] = useState<string>('SERVICES');
  const [savedModules, setSavedModules] = useState<string[]>([]);
  const [savedCapabilities, setSavedCapabilities] = useState<Record<string, boolean>>(
    DEFAULT_WHATSAPP_CAPABILITIES
  );

  // Estado editável local
  const [businessType, setBusinessType] = useState<string>('SERVICES');
  const [enabledModules, setEnabledModules] = useState<string[]>([]);
  const [whatsappCapabilities, setWhatsappCapabilities] = useState<Record<string, boolean>>(
    DEFAULT_WHATSAPP_CAPABILITIES
  );

  const [savingModules, setSavingModules] = useState(false);
  const [savingCapabilities, setSavingCapabilities] = useState(false);

  const loadModulesState = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    setLoadError(null);
    try {
      const data = (await apiFetch(
        `/api/admin/tenants/${tenantSlug}/modules`
      )) as ModulesApiResponse;

      const avail =
        Array.isArray(data.availableModules) && data.availableModules.length > 0
          ? data.availableModules
          : [...DEFAULT_AVAILABLE_MODULES];
      const presetsMap =
        data.businessTypePresets && Object.keys(data.businessTypePresets).length > 0
          ? data.businessTypePresets
          : DEFAULT_BUSINESS_TYPE_PRESETS;
      const modMap =
        data.moduleToToolKeys && Object.keys(data.moduleToToolKeys).length > 0
          ? data.moduleToToolKeys
          : DEFAULT_MODULE_TO_TOOL_KEYS;
      const waPresetsMap =
        data.whatsappCapabilityPresets && Object.keys(data.whatsappCapabilityPresets).length > 0
          ? data.whatsappCapabilityPresets
          : DEFAULT_WHATSAPP_PRESETS;

      const nextBt = data.tenant?.businessType || 'SERVICES';
      const nextMods = Array.isArray(data.tenant?.enabledModules)
        ? Array.from(new Set(data.tenant.enabledModules.filter((m) => avail.includes(m))))
        : [];
      const nextCaps = normalizeCaps(data.whatsappCapabilities);

      setAvailableModules(avail);
      setBusinessTypePresets(presetsMap);
      setModuleToToolKeys(modMap);
      setToolDetails(data.toolDetails || {});
      setWhatsappPresets(waPresetsMap);

      setSavedBusinessType(nextBt);
      setSavedModules(nextMods);
      setSavedCapabilities(nextCaps);

      setBusinessType(nextBt);
      setEnabledModules(nextMods);
      setWhatsappCapabilities(nextCaps);
    } catch (err: any) {
      const msg = err?.message || 'Erro ao carregar módulos e capacidades da empresa.';
      setLoadError(msg);
      onNotify(msg);
    } finally {
      setLoading(false);
    }
  }, [tenantSlug, onNotify]);

  useEffect(() => {
    void loadModulesState();
  }, [loadModulesState]);

  const modulesDirty = useMemo(
    () => businessType !== savedBusinessType || !sameModules(enabledModules, savedModules),
    [businessType, savedBusinessType, enabledModules, savedModules]
  );

  const capabilitiesDirty = useMemo(
    () => !sameCaps(whatsappCapabilities, savedCapabilities),
    [whatsappCapabilities, savedCapabilities]
  );

  const matchingWaPresetKey = useMemo(() => {
    for (const p of WHATSAPP_PRESET_META) {
      const presetObj = whatsappPresets[p.key];
      if (presetObj && sameCaps(whatsappCapabilities, normalizeCaps(presetObj))) {
        return p.key;
      }
    }
    return null;
  }, [whatsappCapabilities, whatsappPresets]);

  const recommendedModulesForSelectedType = useMemo(() => {
    const raw = businessTypePresets[businessType] || DEFAULT_BUSINESS_TYPE_PRESETS[businessType] || [];
    return raw.filter((m) => availableModules.includes(m));
  }, [businessType, businessTypePresets, availableModules]);

  function handleToggleModule(modKey: string) {
    setEnabledModules((prev) =>
      prev.includes(modKey) ? prev.filter((m) => m !== modKey) : [...prev, modKey]
    );
  }

  function handleApplyRecommendedProfile() {
    setEnabledModules(recommendedModulesForSelectedType);
  }

  function handleResetModulesDraft() {
    setBusinessType(savedBusinessType);
    setEnabledModules(savedModules);
  }

  async function handleSaveModules() {
    if (!tenantSlug) return;
    setSavingModules(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/modules`, {
        method: 'PATCH',
        body: JSON.stringify({
          businessType,
          enabledModules
        })
      });

      const updatedBt = res?.tenant?.businessType || businessType;
      const updatedMods = Array.isArray(res?.tenant?.enabledModules)
        ? res.tenant.enabledModules
        : Array.isArray(res?.tenant?.parsedModules)
        ? res.tenant.parsedModules
        : enabledModules;

      setSavedBusinessType(updatedBt);
      setSavedModules(updatedMods);
      setBusinessType(updatedBt);
      setEnabledModules(updatedMods);
      if (res?.details) {
        setToolDetails(res.details);
      }

      onNotify(
        `Módulos e perfil (${updatedBt}) salvos para ${tenantName || tenantSlug}. Bloqueios em cascata atualizados.`
      );
      await onUpdated();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar módulos da empresa.');
    } finally {
      setSavingModules(false);
    }
  }

  function handleSelectWaPreset(presetKey: string) {
    const presetCaps = whatsappPresets[presetKey] || DEFAULT_WHATSAPP_PRESETS[presetKey];
    if (!presetCaps) return;
    setWhatsappCapabilities(normalizeCaps(presetCaps));
  }

  function handleToggleCapability(capKey: string) {
    setWhatsappCapabilities((prev) => ({
      ...prev,
      [capKey]: !prev[capKey]
    }));
  }

  function handleResetCapabilitiesDraft() {
    setWhatsappCapabilities(savedCapabilities);
  }

  async function handleSaveCapabilities() {
    if (!tenantSlug) return;
    setSavingCapabilities(true);
    try {
      const payload: Record<string, any> = { ...whatsappCapabilities };
      if (matchingWaPresetKey) {
        payload.preset = matchingWaPresetKey;
      }
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/whatsapp-capabilities`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });

      const persisted = normalizeCaps(res?.whatsappCapabilities || whatsappCapabilities);
      setSavedCapabilities(persisted);
      setWhatsappCapabilities(persisted);

      onNotify(`Capacidades de WhatsApp & IA atualizadas para ${tenantName || tenantSlug}.`);
      await onUpdated();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar capacidades do WhatsApp.');
    } finally {
      setSavingCapabilities(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-12 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Carregando módulos e capacidades da empresa...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-rose-300/70 dark:border-rose-500/40 bg-[var(--nx-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="text-xs font-bold text-[var(--nx-text)]">
              Não foi possível carregar os módulos
            </div>
            <p className="text-[11.5px] text-[var(--nx-muted)] mt-0.5">{loadError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadModulesState()}
          className="h-9 px-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Tentar novamente
        </button>
      </div>
    );
  }

  const activeCapsCount = WHATSAPP_CAPABILITY_ITEMS.filter(
    (item) => Boolean(whatsappCapabilities[item.key])
  ).length;

  return (
    <div className="space-y-4">
      {/* SEÇÃO 1 + 2: PERFIL DE NEGÓCIO & MÓDULOS ATIVOS (COM BLOQUEIO EM CASCATA) */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--nx-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[var(--nx-text)] tracking-tight">
                  Perfil de Negócio &amp; Módulos Ativos
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[var(--nx-muted)] tabular-data">
                  {enabledModules.length} de {availableModules.length} ativos
                </span>
                {modulesDirty && (
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35">
                    Alterações pendentes
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[var(--nx-muted)] mt-0.5">
                Desativar um módulo bloqueia automaticamente em cascata as ferramentas da IA e rotas ligadas a ele (preservando suas regras salvas ao reativar).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {modulesDirty && (
              <button
                type="button"
                disabled={savingModules}
                onClick={handleResetModulesDraft}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Desfazer
              </button>
            )}
            <button
              type="button"
              disabled={savingModules}
              onClick={() => void handleSaveModules()}
              data-testid="admin-modules-save-btn"
              className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#09090B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all disabled:opacity-60"
            >
              {savingModules ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingModules ? 'Salvando...' : 'Salvar Módulos'}</span>
            </button>
          </div>
        </div>

        {/* Seção 1: Seletor de Perfil de Negócio + Botão de Módulos Recomendados */}
        <div className="p-4 sm:p-5 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/50">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-5 space-y-1.5">
              <label className="text-[11px] font-semibold text-[var(--nx-text)] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Perfil de Negócio (businessType)</span>
              </label>
              <CustomSelect
                variant="compact"
                value={businessType}
                onChange={setBusinessType}
                options={BUSINESS_TYPE_OPTIONS}
                placeholder="Selecionar perfil"
                className="w-full"
                buttonClassName="w-full h-10 rounded-xl bg-[var(--nx-surface)]"
                testId="admin-modules-business-type"
              />
            </div>

            <div className="lg:col-span-7 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-[11px] text-[var(--nx-muted)] leading-relaxed">
                Recomendados para <strong className="text-[var(--nx-text)]">{businessType}</strong>:{' '}
                <span className="text-[var(--nx-text)] font-medium">
                  {recommendedModulesForSelectedType
                    .map((m) => MODULE_META[m]?.label || m)
                    .join(', ')}
                </span>
              </div>
              <button
                type="button"
                disabled={savingModules}
                onClick={handleApplyRecommendedProfile}
                data-testid="admin-modules-apply-preset"
                className="h-10 px-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Aplicar módulos recomendados do perfil</span>
              </button>
            </div>
          </div>
        </div>

        {/* Seção 2: Grade dos 8 Módulos com Indicadores Explícitos de Bloqueio em Cascata */}
        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          {availableModules.map((modKey) => {
            const isActive = enabledModules.includes(modKey);
            const meta = MODULE_META[modKey] || {
              label: modKey,
              description: 'Módulo operacional da plataforma.'
            };
            const linkedToolKeys = moduleToToolKeys[modKey] || [];
            const linkedTools = linkedToolKeys.map((tk) => ({
              key: tk,
              label: toolDetails[tk]?.label || FALLBACK_TOOL_LABELS[tk] || tk
            }));

            return (
              <div
                key={modKey}
                data-testid={`admin-module-card-${modKey}`}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  isActive
                    ? 'bg-[var(--nx-surface)] border-[var(--nx-border-strong)]'
                    : 'bg-[var(--nx-bg)] border-[var(--nx-border)]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[var(--nx-text)]">{meta.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isActive
                            ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/25 dark:text-emerald-300'
                            : 'bg-rose-500/10 text-rose-700 border border-rose-500/25 dark:text-rose-300'
                        }`}
                      >
                        {isActive ? 'ATIVO' : 'DESATIVADO'}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--nx-muted)] mt-1 leading-relaxed">
                      {meta.description}
                    </p>
                  </div>

                  {/* Switch acessível */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    aria-label={`Alternar módulo ${meta.label}`}
                    data-testid={`admin-module-toggle-${modKey}`}
                    disabled={savingModules}
                    onClick={() => handleToggleModule(modKey)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--nx-primary-ring)] disabled:opacity-50 ${
                      isActive
                        ? 'bg-[var(--nx-primary)] border-transparent'
                        : 'bg-[var(--nx-surface-alt)] border-[var(--nx-border-strong)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                        isActive
                          ? 'translate-x-6 bg-[var(--nx-primary-fg)]'
                          : 'translate-x-1 bg-[var(--nx-subtle)]'
                      }`}
                    />
                  </button>
                </div>

                {/* Indicador explícito de Cascata na IA */}
                <div className="pt-2.5 border-t border-[var(--nx-border)] space-y-1.5">
                  {linkedTools.length > 0 ? (
                    <>
                      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold">
                        {isActive ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="text-[var(--nx-muted)]">
                              Ferramentas da IA vinculadas (liberadas conforme política):
                            </span>
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="text-amber-800 dark:text-amber-300">
                              Bloqueio em cascata ativo — ferramentas da IA bloqueadas:
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {linkedTools.map((tool) => (
                          <span
                            key={`${modKey}-${tool.key}`}
                            data-testid={`admin-module-cascade-${modKey}-${tool.key}`}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${
                              isActive
                                ? 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                                : 'bg-amber-100/80 text-amber-900 border-amber-300/80 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-500/35'
                            }`}
                          >
                            {!isActive && <ShieldAlert className="w-2.5 h-2.5 shrink-0" />}
                            <span>{tool.label}</span>
                          </span>
                        ))}
                      </div>
                      {modKey === 'stock' || modKey === 'services' ? (
                        <p className="text-[10px] text-[var(--nx-subtle)]">
                          {modKey === 'stock'
                            ? 'Sub-ferramenta consultar_catalogo_estoque bloqueia se Estoque e Serviços estiverem OFF.'
                            : 'Sub-ferramenta listar_servicos_e_duracoes bloqueia se Serviços e Agenda estiverem OFF.'}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[10.5px]">
                      {isActive ? (
                        <span className="text-[var(--nx-subtle)]">
                          Módulo operacional ativo sem restrição de ferramentas na IA.
                        </span>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="text-amber-800 dark:text-amber-300 font-medium">
                            {meta.offImpactNote || 'Acesso operacional e rotas deste módulo ficam bloqueados.'}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SEÇÃO 3: CAPACIDADES DO WHATSAPP & IA (PRESETS + 13 SWITCHES GRANULARES) */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-[var(--nx-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-[var(--nx-text)] tracking-tight">
                  Capacidades do WhatsApp &amp; IA
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[var(--nx-muted)] tabular-data">
                  {activeCapsCount} de {WHATSAPP_CAPABILITY_ITEMS.length} liberados
                </span>
                {capabilitiesDirty && (
                  <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35">
                    Alterações pendentes
                  </span>
                )}
              </div>
              <p className="text-[11.5px] text-[var(--nx-muted)] mt-0.5">
                Escolha um preset rápido ou ajuste individualmente cada uma das 13 capacidades do atendimento automático no WhatsApp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {capabilitiesDirty && (
              <button
                type="button"
                disabled={savingCapabilities}
                onClick={handleResetCapabilitiesDraft}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Desfazer
              </button>
            )}
            <button
              type="button"
              disabled={savingCapabilities}
              onClick={() => void handleSaveCapabilities()}
              data-testid="admin-wa-caps-save-btn"
              className="h-9 px-4 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#09090B] text-xs font-bold inline-flex items-center gap-1.5 hover:brightness-95 transition-all disabled:opacity-60"
            >
              {savingCapabilities ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{savingCapabilities ? 'Salvando...' : 'Salvar Capacidades'}</span>
            </button>
          </div>
        </div>

        {/* Presets Rápidos */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--nx-border)] bg-[var(--nx-bg)]/50 flex flex-wrap items-center justify-between gap-2.5">
          <span className="text-[11px] font-semibold text-[var(--nx-muted)]">
            Presets rápidos:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {WHATSAPP_PRESET_META.map((preset) => {
              const isSelectedPreset = matchingWaPresetKey === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={savingCapabilities}
                  onClick={() => handleSelectWaPreset(preset.key)}
                  data-testid={`admin-wa-preset-${preset.key}`}
                  className={`h-8 px-3 rounded-full text-[11px] font-semibold border transition-colors ${
                    isSelectedPreset
                      ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent'
                      : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-text)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 13 Switches Granulares */}
        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {WHATSAPP_CAPABILITY_ITEMS.map((item) => {
            const enabled = Boolean(whatsappCapabilities[item.key]);
            return (
              <button
                key={item.key}
                type="button"
                role="switch"
                aria-checked={enabled}
                disabled={savingCapabilities}
                onClick={() => handleToggleCapability(item.key)}
                data-testid={`admin-wa-cap-toggle-${item.key}`}
                className={`p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors ${
                  enabled
                    ? 'bg-[var(--nx-accent-bg)] border-[var(--nx-accent-border)]'
                    : 'bg-[var(--nx-bg)] border-[var(--nx-border)] opacity-80 hover:opacity-100'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--nx-text)] truncate">
                    {item.label}
                  </div>
                  <div className="text-[10.5px] text-[var(--nx-muted)] truncate mt-0.5">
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
    </div>
  );
};

export default AdminModulesTab;
