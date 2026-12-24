import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Check,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Paperclip,
  PenTool,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Trash2,
  User,
  Wrench,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { CustomSelect } from '../../CustomSelect';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  normalizeSalesQuoteConfigClient,
  SalesCustomField,
  SalesFieldConfig,
  SalesFieldWidth,
  SalesQuoteConfig,
  SalesWizardStepKey,
  STANDARD_FIELD_STEP_MAP,
  StandardSalesFieldKey,
  widthToColSpanClass
} from '../sales/types';

interface AdminFieldsTabProps {
  tenantSlug: string;
  tenantName?: string;
  onNotify: (msg: string) => void;
  onRefreshSession: () => Promise<void> | void;
}

type StepFilterKey = SalesWizardStepKey | 'all';

const STEP_META: Array<{
  key: SalesWizardStepKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'client', label: 'Cliente', icon: User },
  { key: 'service', label: 'Serviço', icon: Wrench },
  { key: 'payment', label: 'Pagamento', icon: CreditCard },
  { key: 'attachments', label: 'Anexos', icon: Paperclip }
];

const STANDARD_FIELD_DESCRIPTIONS: Record<StandardSalesFieldKey, string> = {
  cpfCnpj: 'CPF/CNPJ com consulta automática e preenchimento de cliente',
  email: 'E-mail do cliente (usado para envio de orçamento)',
  address: 'CEP (autopreenchimento), Cidade, UF, Rua, Número e Bairro',
  servicesChecklist: 'Seleção múltipla de serviços ativos da empresa',
  linearMeters: 'Medida em metros lineares (formulário e PDF)',
  cubicMeters: 'Medida em metros cúbicos (formulário e PDF)',
  equipment: 'Equipamentos selecionados no atendimento',
  notes: 'Campo de texto livre para observações',
  professional: 'Profissional responsável pela execução',
  paymentMethod: 'Lista de formas de pagamento (edite opções abaixo)',
  pixQrCode: 'Botão de QR Code & Chave PIX na tela e no PDF',
  clientSignature: 'Coleta de assinatura digital do contratante',
  referralSource: 'Origem do cliente (edite opções abaixo)',
  attachments: 'Etapa de upload de fotos e documentos'
};

const WIDTH_OPTIONS: Array<{ value: SalesFieldWidth; label: string; short: string }> = [
  { value: 'full', label: 'Inteira (100%)', short: '1/1' },
  { value: 'half', label: 'Meia (50%)', short: '1/2' },
  { value: 'third', label: 'Terço (33%)', short: '1/3' }
];

const CUSTOM_TYPE_LABELS: Record<SalesCustomField['type'], string> = {
  text: 'Texto curto',
  number: 'Número',
  textarea: 'Texto longo',
  select: 'Lista de opções',
  checkbox: 'Checkbox (Sim/Não)'
};

type UnifiedFieldEntry =
  | {
      kind: 'standard';
      id: StandardSalesFieldKey;
      step: SalesWizardStepKey;
      order: number;
      width: SalesFieldWidth;
      enabled: boolean;
      required: boolean;
      label: string;
      options?: string[];
      aiQuestion: string;
      hasOptionsEditor: boolean;
      canRequire: boolean;
      field: SalesFieldConfig;
    }
  | {
      kind: 'custom';
      id: string;
      step: 'client' | 'service' | 'payment';
      order: number;
      width: SalesFieldWidth;
      enabled: boolean;
      required: boolean;
      label: string;
      options?: string[];
      aiQuestion: string;
      hasOptionsEditor: boolean;
      canRequire: boolean;
      field: SalesCustomField;
    };

export const AdminFieldsTab: React.FC<AdminFieldsTabProps> = ({
  tenantSlug,
  tenantName,
  onNotify,
  onRefreshSession
}) => {
  const [config, setConfig] = useState<SalesQuoteConfig>(DEFAULT_SALES_QUOTE_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [stepFilter, setStepFilter] = useState<StepFilterKey>('client');
  const [previewStep, setPreviewStep] = useState<SalesWizardStepKey>('client');

  // Draft input per field for adding select options
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});

  // Create custom field state
  const [showNewForm, setShowNewForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newTab, setNewTab] = useState<'client' | 'service' | 'payment'>('client');
  const [newType, setNewType] = useState<SalesCustomField['type']>('text');
  const [newWidth, setNewWidth] = useState<SalesFieldWidth>('half');
  const [newOptions, setNewOptions] = useState('');
  const [newPlaceholder, setNewPlaceholder] = useState('');
  const [newAiQuestion, setNewAiQuestion] = useState('');
  const [newRequired, setNewRequired] = useState(false);
  const [newShowInPdf, setNewShowInPdf] = useState(true);

  const loadConfig = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/sales-config`);
      setConfig(normalizeSalesQuoteConfigClient(res?.salesQuoteConfig || DEFAULT_SALES_QUOTE_CONFIG));
      setDirty(false);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao carregar campos do orçamento.');
    } finally {
      setLoading(false);
    }
  }, [tenantSlug, onNotify]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (stepFilter !== 'all') {
      setPreviewStep(stepFilter);
      if (stepFilter !== 'attachments') {
        setNewTab(stepFilter);
      }
    }
  }, [stepFilter]);

  function getStepItems(step: SalesWizardStepKey): UnifiedFieldEntry[] {
    const entries: UnifiedFieldEntry[] = [];

    (Object.keys(STANDARD_FIELD_STEP_MAP) as StandardSalesFieldKey[]).forEach((key) => {
      if (STANDARD_FIELD_STEP_MAP[key] !== step) return;
      const f = config.fields[key] || DEFAULT_SALES_QUOTE_CONFIG.fields[key];
      const def = DEFAULT_SALES_QUOTE_CONFIG.fields[key];
      entries.push({
        kind: 'standard',
        id: key,
        step,
        order: typeof f.order === 'number' ? f.order : def.order || 10,
        width: f.width || def.width || 'full',
        enabled: f.enabled !== false,
        required: Boolean(f.required),
        label: f.label || def.label,
        options: f.options,
        aiQuestion: f.aiQuestion || '',
        hasOptionsEditor: key === 'paymentMethod' || key === 'referralSource',
        canRequire: key !== 'pixQrCode',
        field: f
      });
    });

    (config.customFields || []).forEach((cf, idx) => {
      if (cf.tab !== step) return;
      const defaultW: SalesFieldWidth =
        cf.type === 'textarea' || cf.type === 'checkbox' ? 'full' : 'half';
      entries.push({
        kind: 'custom',
        id: cf.id,
        step: cf.tab,
        order: typeof cf.order === 'number' ? cf.order : (idx + 1) * 10 + 100,
        width: cf.width || defaultW,
        enabled: cf.enabled !== false,
        required: Boolean(cf.required),
        label: cf.label,
        options: cf.options || [],
        aiQuestion: cf.aiQuestion || '',
        hasOptionsEditor: cf.type === 'select',
        canRequire: true,
        field: cf
      });
    });

    entries.sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      if (a.kind !== b.kind) return a.kind === 'standard' ? -1 : 1;
      return a.id.localeCompare(b.id);
    });
    return entries;
  }

  const visibleEntries = useMemo(() => {
    if (stepFilter === 'all') {
      return [
        ...getStepItems('client'),
        ...getStepItems('service'),
        ...getStepItems('payment'),
        ...getStepItems('attachments')
      ];
    }
    return getStepItems(stepFilter);
  }, [config, stepFilter]);

  function updateStandardField(
    key: StandardSalesFieldKey,
    updater: (prev: SalesFieldConfig) => SalesFieldConfig
  ) {
    setDirty(true);
    setConfig((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: updater(prev.fields[key])
      }
    }));
  }

  function updateCustomField(
    id: string,
    updater: (prev: SalesCustomField) => SalesCustomField
  ) {
    setDirty(true);
    setConfig((prev) => ({
      ...prev,
      customFields: prev.customFields.map((cf) => (cf.id === id ? updater(cf) : cf))
    }));
  }

  function moveFieldInStep(entry: UnifiedFieldEntry, direction: -1 | 1) {
    const stepList = getStepItems(entry.step);
    const idx = stepList.findIndex((item) => item.kind === entry.kind && item.id === entry.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= stepList.length) return;

    const reordered = [...stepList];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const orderMap = new Map<string, number>();
    reordered.forEach((item, pos) => {
      orderMap.set(`${item.kind}:${item.id}`, (pos + 1) * 10);
    });

    setDirty(true);
    setConfig((prev) => {
      const nextFields = { ...prev.fields };
      (Object.keys(nextFields) as StandardSalesFieldKey[]).forEach((k) => {
        const mapped = orderMap.get(`standard:${k}`);
        if (mapped !== undefined) {
          nextFields[k] = { ...nextFields[k], order: mapped };
        }
      });

      const nextCustom = prev.customFields.map((cf) => {
        const mapped = orderMap.get(`custom:${cf.id}`);
        return mapped !== undefined ? { ...cf, order: mapped } : cf;
      });

      return { ...prev, fields: nextFields, customFields: nextCustom };
    });
  }

  function handleAddOption(entry: UnifiedFieldEntry) {
    const draftKey = `${entry.kind}:${entry.id}`;
    const raw = String(optionDrafts[draftKey] || '').trim();
    if (!raw) return;

    const additions = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (additions.length === 0) return;

    if (entry.kind === 'standard') {
      updateStandardField(entry.id, (f) => {
        const current = Array.isArray(f.options) ? f.options : [];
        const merged = [...current];
        additions.forEach((item) => {
          if (!merged.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
            merged.push(item);
          }
        });
        return { ...f, options: merged };
      });
    } else {
      updateCustomField(entry.id, (cf) => {
        const current = Array.isArray(cf.options) ? cf.options : [];
        const merged = [...current];
        additions.forEach((item) => {
          if (!merged.some((existing) => existing.toLowerCase() === item.toLowerCase())) {
            merged.push(item);
          }
        });
        return { ...cf, options: merged };
      });
    }

    setOptionDrafts((prev) => ({ ...prev, [draftKey]: '' }));
  }

  function handleRemoveOption(entry: UnifiedFieldEntry, optIndex: number) {
    if (entry.kind === 'standard') {
      updateStandardField(entry.id, (f) => ({
        ...f,
        options: (f.options || []).filter((_, i) => i !== optIndex)
      }));
    } else {
      updateCustomField(entry.id, (cf) => ({
        ...cf,
        options: (cf.options || []).filter((_, i) => i !== optIndex)
      }));
    }
  }

  function handleCreateCustomField() {
    const clean = newLabel.trim();
    if (!clean) {
      onNotify('Informe o nome do novo campo personalizado.');
      return;
    }

    const currentInStep = getStepItems(newTab);
    const maxOrder = currentInStep.reduce((acc, item) => Math.max(acc, item.order), 0);

    const parsedOptions =
      newType === 'select'
        ? newOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    const created: SalesCustomField = {
      id: `cf_${Date.now().toString(36)}`,
      label: clean,
      tab: newTab,
      type: newType,
      enabled: true,
      order: maxOrder + 10,
      width: newWidth,
      placeholder: newPlaceholder.trim(),
      options: parsedOptions,
      required: newRequired,
      showInPdf: newShowInPdf,
      aiQuestion: newAiQuestion.trim()
    };

    setDirty(true);
    setConfig((prev) => ({
      ...prev,
      customFields: [...prev.customFields, created]
    }));

    setNewLabel('');
    setNewOptions('');
    setNewPlaceholder('');
    setNewAiQuestion('');
    setNewRequired(false);
    setNewShowInPdf(true);
    setShowNewForm(false);
    if (stepFilter !== 'all' && stepFilter !== newTab) {
      setStepFilter(newTab);
    }
    setPreviewStep(newTab);
    onNotify(`Campo "${clean}" adicionado à etapa ${STEP_META.find((s) => s.key === newTab)?.label}. Salve para publicar.`);
  }

  function handleDeleteCustomField(id: string) {
    setDirty(true);
    setConfig((prev) => ({
      ...prev,
      customFields: prev.customFields.filter((cf) => cf.id !== id)
    }));
  }

  async function handleSave() {
    if (!tenantSlug) return;
    setSaving(true);
    try {
      const normalizedPayload = normalizeSalesQuoteConfigClient(config);
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/sales-config`, {
        method: 'PATCH',
        body: JSON.stringify(normalizedPayload)
      });
      setConfig(normalizeSalesQuoteConfigClient(res?.salesQuoteConfig || normalizedPayload));
      setDirty(false);
      await onRefreshSession();
      onNotify(`Campos do orçamento salvos para ${tenantName || tenantSlug}!`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar configuração de campos.');
    } finally {
      setSaving(false);
    }
  }

  const previewEntries = useMemo(
    () => getStepItems(previewStep).filter((entry) => entry.enabled),
    [config, previewStep]
  );

  function renderPreviewField(entry: UnifiedFieldEntry) {
    const colClass = widthToColSpanClass(entry.width);
    const reqMark = entry.required ? ' *' : '';
    const aiBadge = entry.aiQuestion.trim() ? (
      <span
        title={`IA pergunta: ${entry.aiQuestion}`}
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border border-[var(--nx-border)] shrink-0"
      >
        <Bot className="w-2.5 h-2.5" /> IA
      </span>
    ) : null;

    if (entry.kind === 'standard') {
      if (entry.id === 'address') {
        return (
          <div
            key={`prev-std-${entry.id}`}
            className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-2.5 space-y-2`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold text-[var(--nx-text)] truncate">
                {entry.label}{reqMark}
              </span>
              {aiBadge}
            </div>
            <div className="grid grid-cols-12 gap-1.5 text-[10px] text-[var(--nx-subtle)]">
              <div className="col-span-4 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center">
                CEP
              </div>
              <div className="col-span-5 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center">
                Cidade
              </div>
              <div className="col-span-3 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between">
                <span>UF</span>
              </div>
              <div className="col-span-6 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center truncate">
                Rua / Av.{reqMark}
              </div>
              <div className="col-span-2 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center">
                Nº
              </div>
              <div className="col-span-4 h-7 px-2 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center">
                Bairro
              </div>
            </div>
          </div>
        );
      }

      if (entry.id === 'clientSignature') {
        return (
          <div
            key={`prev-std-${entry.id}`}
            className={`${colClass} rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-bg)] p-3 flex flex-col items-center justify-center gap-1 min-h-[72px]`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--nx-text)]">
              <PenTool className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              <span>{entry.label}{reqMark}</span>
              {aiBadge}
            </div>
            <span className="text-[10px] text-[var(--nx-subtle)]">Área de assinatura digital</span>
          </div>
        );
      }

      if (entry.id === 'pixQrCode') {
        if (config.fields.paymentMethod?.enabled !== false) {
          return null;
        }
        return (
          <div
            key={`prev-std-${entry.id}`}
            className={`${colClass} h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] flex items-center justify-center gap-2 text-[11px] font-semibold text-[var(--nx-text)]`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>{entry.label}</span>
          </div>
        );
      }

      if (entry.id === 'notes') {
        return (
          <div
            key={`prev-std-${entry.id}`}
            className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-2.5 min-h-[64px] flex flex-col justify-between`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold text-[var(--nx-muted)]">
                {entry.label}{reqMark}
              </span>
              {aiBadge}
            </div>
            <span className="text-[10px] text-[var(--nx-subtle)]">Texto longo...</span>
          </div>
        );
      }

      if (entry.id === 'paymentMethod') {
        const opts = entry.options || [];
        const hasPix = opts.some((o) => o.toLowerCase().includes('pix'));
        const showPixBtn = hasPix && config.fields.pixQrCode?.enabled !== false;
        return (
          <div key={`prev-std-${entry.id}`} className={`${colClass} flex items-center gap-2`}>
            <div className="flex-1 min-w-0 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold text-[var(--nx-primary)] truncate">
                  {entry.label}{reqMark}
                </span>
                {aiBadge}
              </div>
              <div className="text-[11px] font-medium text-[var(--nx-text)] truncate">
                {opts[0] || 'A definir'}
              </div>
              {opts.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {opts.slice(0, 4).map((o, idx) => (
                    <span
                      key={`${o}-${idx}`}
                      className="px-1.5 py-0.5 rounded bg-[var(--nx-bg)] text-[9.5px] text-[var(--nx-muted)] border border-[var(--nx-border)]"
                    >
                      {o}
                    </span>
                  ))}
                  {opts.length > 4 && (
                    <span className="text-[9.5px] text-[var(--nx-subtle)]">+{opts.length - 4}</span>
                  )}
                </div>
              )}
            </div>
            {showPixBtn && (
              <div
                title="Botão QR Code PIX"
                className="w-10 h-10 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] flex items-center justify-center text-[var(--nx-text)] shrink-0"
              >
                <QrCode className="w-4 h-4" />
              </div>
            )}
          </div>
        );
      }

      if (entry.id === 'referralSource') {
        const opts = entry.options || [];
        return (
          <div
            key={`prev-std-${entry.id}`}
            className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2 space-y-1`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-[var(--nx-primary)] truncate">
                {entry.label}{entry.required ? ' *' : ' (opcional)'}
              </span>
              {aiBadge}
            </div>
            <div className="text-[11px] text-[var(--nx-muted)] truncate">
              {opts.length > 0 ? opts.join(' · ') : 'Não informado'}
            </div>
          </div>
        );
      }

      return (
        <div
          key={`prev-std-${entry.id}`}
          className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold text-[var(--nx-primary)] truncate">
              {entry.label}{reqMark}
            </span>
            {aiBadge}
          </div>
          <span className="text-[11px] text-[var(--nx-subtle)] truncate">
            {entry.id === 'linearMeters' || entry.id === 'cubicMeters'
              ? '0,0'
              : entry.id === 'servicesChecklist' || entry.id === 'equipment'
              ? 'Selecionar itens...'
              : 'Preenchimento...'}
          </span>
        </div>
      );
    }

    // Custom field preview
    const cf = entry.field;
    if (cf.type === 'checkbox') {
      return (
        <div
          key={`prev-cf-${cf.id}`}
          className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2.5 flex items-center justify-between gap-2`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[11px] font-medium text-[var(--nx-text)] truncate">
              {cf.label}{reqMark}
            </span>
            {aiBadge}
          </div>
          <span className="w-4 h-4 rounded border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] shrink-0" />
        </div>
      );
    }

    if (cf.type === 'textarea') {
      return (
        <div
          key={`prev-cf-${cf.id}`}
          className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-2.5 min-h-[64px] flex flex-col justify-between`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold text-[var(--nx-primary)] truncate">
              {cf.label}{reqMark}
            </span>
            {aiBadge}
          </div>
          <span className="text-[10px] text-[var(--nx-subtle)] truncate">
            {cf.placeholder || 'Texto longo...'}
          </span>
        </div>
      );
    }

    return (
      <div
        key={`prev-cf-${cf.id}`}
        className={`${colClass} rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold text-[var(--nx-primary)] truncate">
            {cf.label}{reqMark}
          </span>
          {aiBadge}
        </div>
        <span className="text-[11px] text-[var(--nx-subtle)] truncate">
          {cf.type === 'select'
            ? (cf.options && cf.options.length > 0 ? cf.options.join(' · ') : 'Sem opções')
            : cf.placeholder || (cf.type === 'number' ? '0' : 'Texto...')}
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="admin-fields-tab">
      {/* Cabeçalho & Escopo */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                Campos & Layout do Orçamento
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)]">
                Escopo atual: Formulário de Orçamento / Vendas
              </span>
              {dirty && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  Alterações não salvas
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--nx-muted)]">
              Controle visibilidade, ordem, largura (1/1, 1/2, 1/3), obrigatoriedade, opções e perguntas da IA para{' '}
              <strong className="text-[var(--nx-text)]">{tenantName || tenantSlug}</strong>.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            disabled={loading || saving}
            onClick={() => void loadConfig()}
            className="h-9 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Recarregar</span>
          </button>
          <button
            type="button"
            disabled={loading || saving}
            data-testid="admin-fields-save-btn"
            onClick={() => void handleSave()}
            className="nx-btn-primary h-9 px-4 text-xs"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Salvando...' : 'Salvar Campos'}</span>
          </button>
        </div>
      </div>

      {/* Opção global do PDF + Filtro de Etapas + Botão Novo Campo */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STEP_META.map((st) => {
            const Icon = st.icon;
            const active = stepFilter === st.key;
            const count = getStepItems(st.key).length;
            return (
              <button
                key={st.key}
                type="button"
                data-testid={`admin-fields-step-${st.key}`}
                onClick={() => setStepFilter(st.key)}
                className={`h-8 px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                  active
                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                    : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{st.label}</span>
                <span className="text-[10px] opacity-75 tabular-data">({count})</span>
              </button>
            );
          })}
          <button
            type="button"
            data-testid="admin-fields-step-all"
            onClick={() => setStepFilter('all')}
            className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors ${
              stepFilter === 'all'
                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
            }`}
          >
            Todos
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--nx-text)] cursor-pointer select-none">
            <button
              type="button"
              role="checkbox"
              aria-checked={config.includePhotoAttachmentsInPdf}
              data-testid="admin-fields-pdf-photos-toggle"
              onClick={() => {
                setDirty(true);
                setConfig((prev) => ({
                  ...prev,
                  includePhotoAttachmentsInPdf: !prev.includePhotoAttachmentsInPdf
                }));
              }}
              className="nx-checkbox shrink-0"
            >
              {config.includePhotoAttachmentsInPdf && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
            <span className="text-[11.5px] font-medium inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              Fotos na Página 2 do PDF
            </span>
          </label>

          <button
            type="button"
            data-testid="admin-open-new-custom-field-btn"
            onClick={() => setShowNewForm((v) => !v)}
            className="h-8 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Novo campo</span>
          </button>
        </div>
      </div>

      {/* Formulário de Criação de Campo Personalizado */}
      {showNewForm && (
        <div
          data-testid="admin-new-custom-field-panel"
          className="rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] p-4 space-y-3 animate-fade-up"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[var(--nx-text)]">
              Criar Campo Personalizado
            </h4>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              aria-label="Fechar formulário de novo campo"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4 nx-field !mb-0">
              <input
                type="text"
                placeholder=" "
                value={newLabel}
                data-testid="admin-new-field-label"
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <label>Nome do campo *</label>
            </div>
            <div className="sm:col-span-3">
              <CustomSelect
                label="Etapa"
                className="!mb-0"
                testId="admin-new-field-tab"
                value={newTab}
                onChange={(v) => setNewTab(v as 'client' | 'service' | 'payment')}
                options={[
                  { value: 'client', label: 'Cliente' },
                  { value: 'service', label: 'Serviço' },
                  { value: 'payment', label: 'Pagamento' }
                ]}
              />
            </div>
            <div className="sm:col-span-3">
              <CustomSelect
                label="Tipo"
                className="!mb-0"
                testId="admin-new-field-type"
                value={newType}
                onChange={(v) => {
                  const next = v as SalesCustomField['type'];
                  setNewType(next);
                  setNewWidth(next === 'textarea' || next === 'checkbox' ? 'full' : 'half');
                }}
                options={[
                  { value: 'text', label: 'Texto curto' },
                  { value: 'number', label: 'Número' },
                  { value: 'textarea', label: 'Texto longo' },
                  { value: 'select', label: 'Lista de opções' },
                  { value: 'checkbox', label: 'Checkbox (Sim/Não)' }
                ]}
              />
            </div>
            <div className="sm:col-span-2">
              <CustomSelect
                label="Largura"
                className="!mb-0"
                testId="admin-new-field-width"
                value={newWidth}
                onChange={(v) => setNewWidth(v as SalesFieldWidth)}
                options={WIDTH_OPTIONS.map((w) => ({ value: w.value, label: w.short }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            {newType === 'select' && (
              <div className="sm:col-span-6 nx-field !mb-0">
                <input
                  type="text"
                  placeholder=" "
                  value={newOptions}
                  data-testid="admin-new-field-options"
                  onChange={(e) => setNewOptions(e.target.value)}
                />
                <label>Opções separadas por vírgula</label>
              </div>
            )}
            <div className={`${newType === 'select' ? 'sm:col-span-6' : 'sm:col-span-12'} nx-field !mb-0`}>
              <input
                type="text"
                placeholder=" "
                value={newAiQuestion}
                data-testid="admin-new-field-ai-question"
                onChange={(e) => setNewAiQuestion(e.target.value)}
              />
              <label>Pergunta / instrução para a IA coletar (opcional)</label>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--nx-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newRequired}
                  onChange={(e) => setNewRequired(e.target.checked)}
                  className="accent-[#0A0A0B] dark:accent-[#D4FF00]"
                />
                <span>Obrigatório</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--nx-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newShowInPdf}
                  onChange={(e) => setNewShowInPdf(e.target.checked)}
                  className="accent-[#0A0A0B] dark:accent-[#D4FF00]"
                />
                <span>Exibir no PDF</span>
              </label>
            </div>

            <button
              type="button"
              data-testid="admin-add-custom-field-btn"
              onClick={handleCreateCustomField}
              className="nx-btn-primary h-9 px-4 text-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar campo</span>
            </button>
          </div>
        </div>
      )}

      {/* Grid Principal: Editor de Campos (7 cols) + Live Preview (5 cols) */}
      {loading ? (
        <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] py-12 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Carregando configuração de campos...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Coluna Esquerda: Lista Editável */}
          <div className="xl:col-span-7 space-y-2.5">
            {visibleEntries.map((entry) => {
              const stepItems = getStepItems(entry.step);
              const idxInStep = stepItems.findIndex(
                (i) => i.kind === entry.kind && i.id === entry.id
              );
              const isFirst = idxInStep <= 0;
              const isLast = idxInStep < 0 || idxInStep >= stepItems.length - 1;
              const stepLabel = STEP_META.find((s) => s.key === entry.step)?.label || entry.step;
              const draftKey = `${entry.kind}:${entry.id}`;

              return (
                <div
                  key={draftKey}
                  data-testid={`admin-field-card-${entry.id}`}
                  className={`rounded-2xl border bg-[var(--nx-surface)] p-4 space-y-3 transition-opacity ${
                    entry.enabled
                      ? 'border-[var(--nx-border)]'
                      : 'border-[var(--nx-border)] opacity-70'
                  }`}
                >
                  {/* Topo do card: Badges + Controles principais */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]">
                        {stepLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          entry.kind === 'custom'
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border)]'
                        }`}
                      >
                        {entry.kind === 'custom'
                          ? `Personalizado · ${CUSTOM_TYPE_LABELS[entry.field.type]}`
                          : 'Padrão'}
                      </span>
                      <span className="text-[10px] text-[var(--nx-subtle)] tabular-data">
                        Ordem #{entry.order}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Mover para cima/baixo */}
                      <button
                        type="button"
                        disabled={isFirst}
                        onClick={() => moveFieldInStep(entry, -1)}
                        title="Mover para cima nesta etapa"
                        aria-label={`Mover ${entry.label} para cima`}
                        data-testid={`admin-field-up-${entry.id}`}
                        className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] disabled:opacity-35"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isLast}
                        onClick={() => moveFieldInStep(entry, 1)}
                        title="Mover para baixo nesta etapa"
                        aria-label={`Mover ${entry.label} para baixo`}
                        data-testid={`admin-field-down-${entry.id}`}
                        className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] disabled:opacity-35"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      {/* Mostrar/Ocultar */}
                      <button
                        type="button"
                        data-testid={`admin-field-toggle-${entry.id}`}
                        onClick={() => {
                          if (entry.kind === 'standard') {
                            updateStandardField(entry.id, (f) => ({
                              ...f,
                              enabled: f.enabled === false
                            }));
                          } else {
                            updateCustomField(entry.id, (cf) => ({
                              ...cf,
                              enabled: cf.enabled === false
                            }));
                          }
                        }}
                        className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                          entry.enabled
                            ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                            : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                        }`}
                      >
                        {entry.enabled ? (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>Visível</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>Oculto</span>
                          </>
                        )}
                      </button>

                      {entry.kind === 'custom' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomField(entry.id)}
                          title="Excluir campo personalizado"
                          aria-label={`Excluir ${entry.label}`}
                          data-testid={`admin-delete-custom-field-${entry.id}`}
                          className="w-7 h-7 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-center text-[var(--nx-muted)] hover:text-rose-500 hover:border-rose-500/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Linha 2: Nome (label) + Largura + Obrigatório/PDF */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-6 space-y-1">
                      <label className="text-[10.5px] font-semibold text-[var(--nx-muted)] block">
                        Rótulo exibido
                      </label>
                      <input
                        type="text"
                        value={entry.label}
                        data-testid={`admin-field-label-${entry.id}`}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          if (entry.kind === 'standard') {
                            updateStandardField(entry.id, (f) => ({ ...f, label: nextVal }));
                          } else {
                            updateCustomField(entry.id, (cf) => ({ ...cf, label: nextVal }));
                          }
                        }}
                        className="w-full h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                      />
                    </div>

                    <div className="sm:col-span-3 space-y-1">
                      <label className="text-[10.5px] font-semibold text-[var(--nx-muted)] block">
                        Largura
                      </label>
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)]">
                        {WIDTH_OPTIONS.map((w) => {
                          const active = entry.width === w.value;
                          return (
                            <button
                              key={w.value}
                              type="button"
                              title={w.label}
                              data-testid={`admin-field-width-${entry.id}-${w.value}`}
                              onClick={() => {
                                if (entry.kind === 'standard') {
                                  updateStandardField(entry.id, (f) => ({ ...f, width: w.value }));
                                } else {
                                  updateCustomField(entry.id, (cf) => ({ ...cf, width: w.value }));
                                }
                              }}
                              className={`h-7 rounded-lg text-[10.5px] font-bold transition-colors ${
                                active
                                  ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)]'
                                  : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)]'
                              }`}
                            >
                              {w.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="sm:col-span-3 flex flex-wrap sm:flex-col gap-2 sm:gap-1 pt-1 sm:pt-4">
                      {entry.canRequire && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-text)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={entry.required}
                            disabled={!entry.enabled}
                            data-testid={`admin-field-required-${entry.id}`}
                            onChange={() => {
                              if (entry.kind === 'standard') {
                                updateStandardField(entry.id, (f) => ({ ...f, required: !f.required }));
                              } else {
                                updateCustomField(entry.id, (cf) => ({ ...cf, required: !cf.required }));
                              }
                            }}
                            className="accent-[#0A0A0B] dark:accent-[#D4FF00]"
                          />
                          <span>Obrigatório</span>
                        </label>
                      )}
                      {entry.kind === 'custom' && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-text)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={entry.field.showInPdf !== false}
                            onChange={() =>
                              updateCustomField(entry.id, (cf) => ({
                                ...cf,
                                showInPdf: cf.showInPdf === false
                              }))
                            }
                            className="accent-[#0A0A0B] dark:accent-[#D4FF00]"
                          />
                          <span>Exibir no PDF</span>
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Linha 3: Pergunta / Instrução para a IA */}
                  <div className="space-y-1">
                    <label className="text-[10.5px] font-semibold text-[var(--nx-muted)] inline-flex items-center gap-1">
                      <Bot className="w-3 h-3" />
                      <span>Pergunta / instrução para a IA (injetada quando criar orçamento estiver ativo)</span>
                    </label>
                    <input
                      type="text"
                      value={entry.aiQuestion}
                      placeholder={
                        entry.kind === 'standard'
                          ? STANDARD_FIELD_DESCRIPTIONS[entry.id]
                          : 'Ex: Pergunte ao cliente qual a placa do veículo ou referência de acesso.'
                      }
                      data-testid={`admin-field-ai-question-${entry.id}`}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (entry.kind === 'standard') {
                          updateStandardField(entry.id, (f) => ({ ...f, aiQuestion: val }));
                        } else {
                          updateCustomField(entry.id, (cf) => ({ ...cf, aiQuestion: val }));
                        }
                      }}
                      className="w-full h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
                    />
                  </div>

                  {/* Editor de Opções (para paymentMethod, referralSource e custom select) */}
                  {entry.hasOptionsEditor && (
                    <div className="pt-2 border-t border-[var(--nx-border)] space-y-2">
                      <div className="text-[10.5px] font-semibold text-[var(--nx-muted)]">
                        Opções da lista ({(entry.options || []).length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(entry.options || []).map((opt, optIdx) => (
                          <span
                            key={`${opt}-${optIdx}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[11px] font-medium text-[var(--nx-text)]"
                          >
                            <span>{opt}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveOption(entry, optIdx)}
                              aria-label={`Remover opção ${opt}`}
                              className="text-[var(--nx-subtle)] hover:text-rose-500"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={optionDrafts[draftKey] || ''}
                          onChange={(e) =>
                            setOptionDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddOption(entry);
                            }
                          }}
                          placeholder="Nova opção (ou várias separadas por vírgula)"
                          data-testid={`admin-field-option-input-${entry.id}`}
                          className="flex-1 min-w-0 h-8 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => handleAddOption(entry)}
                          data-testid={`admin-field-option-add-${entry.id}`}
                          className="h-8 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] hover:border-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Adicionar</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Coluna Direita: Live Preview Fiel ao Formulário */}
          <div className="xl:col-span-5 xl:sticky xl:top-4">
            <div
              data-testid="admin-fields-live-preview"
              className="rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[var(--nx-border)] flex items-center justify-between gap-2 bg-[var(--nx-bg)]">
                <div>
                  <div className="text-xs font-bold text-[var(--nx-text)]">
                    Prévia em Tempo Real
                  </div>
                  <div className="text-[10.5px] text-[var(--nx-muted)]">
                    Espelho exato da grade de 12 colunas do Orçamento
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-muted)]">
                  {previewEntries.length} ativos
                </span>
              </div>

              {/* Abas da Prévia */}
              <div className="px-4 py-2.5 border-b border-[var(--nx-border)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {STEP_META.map((st) => {
                  const Icon = st.icon;
                  const active = previewStep === st.key;
                  const hiddenStep =
                    st.key === 'attachments' && config.fields.attachments?.enabled === false;
                  return (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setPreviewStep(st.key)}
                      className={`h-7 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border shrink-0 transition-colors ${
                        active
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border)] hover:text-[var(--nx-text)]'
                      } ${hiddenStep ? 'opacity-50 line-through' : ''}`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{st.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Corpo da Prévia */}
              <div className="p-4 space-y-2.5 bg-[var(--nx-bg)]/45">
                {previewStep === 'client' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-8 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]">
                      <span className="text-[10px] font-semibold text-[var(--nx-primary)]">
                        Nome do cliente / empresa *
                      </span>
                      <span className="text-[11px] text-[var(--nx-subtle)]">Campo fixo</span>
                    </div>
                    <div className="sm:col-span-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]">
                      <span className="text-[10px] font-semibold text-[var(--nx-primary)]">Data</span>
                      <span className="text-[11px] text-[var(--nx-subtle)] tabular-data">Hoje</span>
                    </div>
                    <div className="sm:col-span-12 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]">
                      <span className="text-[10px] font-semibold text-[var(--nx-primary)]">
                        Telefone WhatsApp
                      </span>
                      <span className="text-[11px] text-[var(--nx-subtle)]">Campo fixo</span>
                    </div>
                  </div>
                )}

                {previewStep === 'payment' && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-12 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] px-3 py-2 flex flex-col justify-center min-h-[46px]">
                      <span className="text-[10px] font-semibold text-[var(--nx-primary)]">
                        Valor Total (R$) *
                      </span>
                      <span className="text-[11px] text-[var(--nx-subtle)] tabular-data">Campo fixo</span>
                    </div>
                  </div>
                )}

                {previewStep === 'attachments' ? (
                  config.fields.attachments?.enabled === false ? (
                    <div className="py-8 px-4 text-center text-xs text-[var(--nx-muted)] border border-dashed border-[var(--nx-border)] rounded-xl">
                      Etapa de Anexos está oculta no formulário de orçamento.
                    </div>
                  ) : (
                    <div className="rounded-xl border-2 border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-surface)] p-5 text-center space-y-1">
                      <Paperclip className="w-5 h-5 mx-auto text-[var(--nx-muted)]" />
                      <div className="text-xs font-bold text-[var(--nx-text)]">
                        {config.fields.attachments?.label || 'Anexos'}
                        {config.fields.attachments?.required ? ' *' : ''}
                      </div>
                      <div className="text-[11px] text-[var(--nx-muted)]">
                        Upload de fotos, imagens e documentos com legenda
                      </div>
                    </div>
                  )
                ) : previewEntries.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[var(--nx-subtle)] border border-dashed border-[var(--nx-border)] rounded-xl">
                    Todos os campos configuráveis desta etapa estão ocultos.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    {previewEntries.map((entry) => renderPreviewField(entry))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminFieldsTab;
