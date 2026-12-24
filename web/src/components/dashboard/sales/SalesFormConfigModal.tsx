import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { CustomSelect } from '../../CustomSelect';
import { SmoothHeightContainer } from '../../SmoothHeightContainer';
import {
  DEFAULT_SALES_QUOTE_CONFIG,
  normalizeSalesQuoteConfigClient,
  SalesCustomField,
  SalesQuoteConfig
} from './types';

interface SalesFormConfigModalProps {
  open: boolean;
  onClose: () => void;
  tenantSlug: string;
  tenantName: string;
  initialConfig?: SalesQuoteConfig | null;
  onSaved: (nextConfig: SalesQuoteConfig) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const STANDARD_FIELD_META: Array<{
  key: keyof SalesQuoteConfig['fields'];
  group: string;
  desc: string;
}> = [
  { key: 'cpfCnpj', group: 'Cliente', desc: 'Campo de CPF/CNPJ com busca automática' },
  { key: 'address', group: 'Cliente', desc: 'CEP (autopreenchimento), Cidade, UF, Endereço, Nº e Bairro' },
  { key: 'email', group: 'Cliente', desc: 'E-mail do cliente (habilita envio de orçamento por e-mail)' },
  { key: 'servicesChecklist', group: 'Serviço', desc: 'Checkboxes carregados da Grade de Serviços' },
  { key: 'linearMeters', group: 'Serviço', desc: 'Total de metros lineares (caixa no formulário e PDF)' },
  { key: 'cubicMeters', group: 'Serviço', desc: 'Total de metros cúbicos (caixa no formulário e PDF)' },
  { key: 'equipment', group: 'Serviço', desc: 'Equipamentos utilizados (carregados de Equipe → Equipamentos)' },
  { key: 'notes', group: 'Serviço', desc: 'Campo de observações livres' },
  { key: 'paymentMethod', group: 'Pagamento', desc: 'Formas de pagamento com ícones' },
  { key: 'pixQrCode', group: 'Pagamento', desc: 'Botão Mostrar QR Code PIX na tela e no rodapé do PDF' },
  { key: 'professional', group: 'Pagamento', desc: 'Seleção do profissional (Equipe → Profissionais)' },
  { key: 'clientSignature', group: 'Pagamento', desc: 'Assinatura digital do contratante (Desktop e Mobile Landscape)' },
  { key: 'referralSource', group: 'Pagamento', desc: 'Pergunta opcional "Como você nos encontrou?"' },
  { key: 'attachments', group: 'Anexos', desc: 'Aba de fotos/arquivos com legenda (Câmera/Galeria/Docs no mobile)' }
];

export const SalesFormConfigModal: React.FC<SalesFormConfigModalProps> = ({
  open,
  onClose,
  tenantSlug,
  tenantName,
  initialConfig,
  onSaved,
  onNotify
}) => {
  const [subTab, setSubTab] = useState<'standard' | 'custom'>('standard');
  const [config, setConfig] = useState<SalesQuoteConfig>(DEFAULT_SALES_QUOTE_CONFIG);
  const [saving, setSaving] = useState(false);

  // Novo campo personalizado
  const [newLabel, setNewLabel] = useState('');
  const [newTab, setNewTab] = useState<'client' | 'service' | 'payment'>('service');
  const [newType, setNewType] = useState<'text' | 'number' | 'textarea' | 'select' | 'checkbox'>('text');
  const [newOptions, setNewOptions] = useState('');
  const [newRequired, setNewRequired] = useState(false);
  const [newShowInPdf, setNewShowInPdf] = useState(true);

  useEffect(() => {
    if (!open) return;
    setConfig(normalizeSalesQuoteConfigClient(initialConfig || DEFAULT_SALES_QUOTE_CONFIG));
  }, [open, initialConfig]);

  if (!open) return null;

  function toggleField(key: keyof SalesQuoteConfig['fields'], prop: 'enabled' | 'required') {
    setConfig((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: {
          ...prev.fields[key],
          [prop]: !prev.fields[key][prop]
        }
      }
    }));
  }

  function updateFieldLabel(key: keyof SalesQuoteConfig['fields'], label: string) {
    setConfig((prev) => ({
      ...prev,
      fields: {
        ...prev.fields,
        [key]: {
          ...prev.fields[key],
          label
        }
      }
    }));
  }

  function handleAddCustomField() {
    const clean = newLabel.trim();
    if (!clean) {
      onNotify('Informe o nome do campo personalizado.');
      return;
    }
    const maxOrder = config.customFields
      .filter((f) => f.tab === newTab)
      .reduce((acc, f) => Math.max(acc, typeof f.order === 'number' ? f.order : 0), 50);
    const field: SalesCustomField = {
      id: `cf_${Date.now().toString(36)}`,
      label: clean,
      tab: newTab,
      type: newType,
      enabled: true,
      order: maxOrder + 10,
      width: newType === 'textarea' || newType === 'checkbox' ? 'full' : 'half',
      options:
        newType === 'select'
          ? newOptions
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [],
      required: newRequired,
      showInPdf: newShowInPdf,
      aiQuestion: ''
    };
    setConfig((prev) => ({
      ...prev,
      customFields: [...prev.customFields, field]
    }));
    setNewLabel('');
    setNewOptions('');
    setNewRequired(false);
    setNewShowInPdf(true);
  }

  function handleRemoveCustomField(id: string) {
    setConfig((prev) => ({
      ...prev,
      customFields: prev.customFields.filter((f) => f.id !== id)
    }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/sales-config`, {
        method: 'PATCH',
        body: JSON.stringify(config)
      });
      const savedCfg = res?.salesQuoteConfig || config;
      await onSaved(savedCfg);
      onNotify(`Modelo de orçamento atualizado para ${tenantName}!`);
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar personalização do orçamento.');
    } finally {
      setSaving(false);
    }
  }

  return createPortal(
    <div
      className="nx-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personalizar Formulário de Orçamento"
        data-testid="sales-admin-config-modal"
        className="w-full max-w-[780px] max-h-[90dvh] rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-2xl flex flex-col overflow-hidden animate-fade-up"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--nx-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--nx-text)] truncate">
                Personalizar Orçamento — {tenantName}
              </h2>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Controle exclusivo Admin: ligue/desligue campos padrão e crie campos específicos desta empresa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-abas */}
        <div className="px-5 pt-3 pb-2.5 border-b border-[var(--nx-border)] flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('standard')}
            className={`h-8 px-3.5 rounded-full text-xs font-semibold border transition-all ${
              subTab === 'standard'
                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
            }`}
          >
            Campos Padrão
          </button>
          <button
            type="button"
            onClick={() => setSubTab('custom')}
            className={`h-8 px-3.5 rounded-full text-xs font-semibold border transition-all inline-flex items-center gap-1.5 ${
              subTab === 'custom'
                ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)]'
            }`}
          >
            <span>Campos Personalizados</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/15 dark:bg-white/15 tabular-data">
              {config.customFields.length}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto nx-sheet-scroll flex-1">
          <SmoothHeightContainer innerClassName="p-5 space-y-3">
          {subTab === 'standard' ? (
            <>
              <div className="p-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-[var(--nx-text)]">
                    Incluir fotos anexadas na Página 2 do PDF
                  </div>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Quando o orçamento tiver imagens anexadas com legenda, gera automaticamente a página de anexos no PDF.
                  </p>
                </div>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={config.includePhotoAttachmentsInPdf}
                  onClick={() =>
                    setConfig((p) => ({
                      ...p,
                      includePhotoAttachmentsInPdf: !p.includePhotoAttachmentsInPdf
                    }))
                  }
                  className="nx-checkbox shrink-0"
                >
                  {config.includePhotoAttachmentsInPdf && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>
              </div>

              <div className="space-y-2.5">
                {STANDARD_FIELD_META.map((item) => {
                  const cfg = config.fields[item.key];
                  return (
                    <div
                      key={item.key}
                      className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]">
                            {item.group}
                          </span>
                          <input
                            type="text"
                            value={cfg.label}
                            onChange={(e) => updateFieldLabel(item.key, e.target.value)}
                            className="bg-transparent border-b border-transparent focus:border-[var(--nx-primary)] text-xs font-bold text-[var(--nx-text)] focus:outline-none px-0.5"
                            title="Clique para renomear o rótulo deste campo"
                          />
                        </div>
                        <p className="text-[11px] text-[var(--nx-muted)]">{item.desc}</p>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--nx-muted)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cfg.required}
                            disabled={!cfg.enabled}
                            onChange={() => toggleField(item.key, 'required')}
                            className="rounded accent-[#0A0A0B] dark:accent-[#D4FF00]"
                          />
                          <span>Obrigatório</span>
                        </label>

                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={cfg.enabled}
                          aria-label={`Ativar ${cfg.label}`}
                          data-testid={`sales-cfg-toggle-${item.key}`}
                          onClick={() => toggleField(item.key, 'enabled')}
                          className="nx-checkbox shrink-0"
                        >
                          {cfg.enabled && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {/* Criar novo campo personalizado */}
              <div className="p-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] space-y-3">
                <div className="text-xs font-bold text-[var(--nx-text)]">
                  Adicionar novo campo personalizado
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5 nx-field !mb-0">
                    <input
                      type="text"
                      placeholder=" "
                      value={newLabel}
                      data-testid="sales-custom-field-label"
                      onChange={(e) => setNewLabel(e.target.value)}
                    />
                    <label>Nome do campo (ex: Placa / Garantia)</label>
                  </div>
                  <div className="sm:col-span-3">
                    <CustomSelect
                      label="Aba"
                      className="!mb-0"
                      value={newTab}
                      onChange={(v) => setNewTab(v as any)}
                      options={[
                        { value: 'client', label: 'Cliente' },
                        { value: 'service', label: 'Serviço' },
                        { value: 'payment', label: 'Pagamento' }
                      ]}
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <CustomSelect
                      label="Tipo"
                      className="!mb-0"
                      value={newType}
                      onChange={(v) => setNewType(v as any)}
                      options={[
                        { value: 'text', label: 'Texto curto' },
                        { value: 'number', label: 'Número' },
                        { value: 'textarea', label: 'Texto longo' },
                        { value: 'select', label: 'Lista de opções' },
                        { value: 'checkbox', label: 'Checkbox (Sim/Não)' }
                      ]}
                    />
                  </div>
                </div>

                {newType === 'select' && (
                  <div className="nx-field !mb-0">
                    <input
                      type="text"
                      placeholder=" "
                      value={newOptions}
                      onChange={(e) => setNewOptions(e.target.value)}
                    />
                    <label>Opções separadas por vírgula (ex: 30 dias, 90 dias, 1 ano)</label>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--nx-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newRequired}
                        onChange={(e) => setNewRequired(e.target.checked)}
                      />
                      <span>Obrigatório</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--nx-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newShowInPdf}
                        onChange={(e) => setNewShowInPdf(e.target.checked)}
                      />
                      <span>Exibir no PDF</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    data-testid="sales-add-custom-field-btn"
                    onClick={handleAddCustomField}
                    className="nx-btn-primary h-9 px-3.5 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar campo</span>
                  </button>
                </div>
              </div>

              {/* Lista de campos personalizados */}
              {config.customFields.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--nx-subtle)] border border-dashed border-[var(--nx-border)] rounded-xl">
                  Nenhum campo personalizado criado para esta empresa ainda.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {config.customFields.map((cf) => (
                    <div
                      key={cf.id}
                      className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--nx-text)] flex items-center gap-2 flex-wrap">
                          <span>{cf.label}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]">
                            {cf.tab === 'client' ? 'Cliente' : cf.tab === 'payment' ? 'Pagamento' : 'Serviço'} · {cf.type}
                          </span>
                          {cf.required && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              Obrigatório
                            </span>
                          )}
                          {cf.showInPdf !== false && (
                            <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              PDF
                            </span>
                          )}
                        </div>
                        {cf.options && cf.options.length > 0 && (
                          <div className="text-[11px] text-[var(--nx-muted)] mt-0.5">
                            Opções: {cf.options.join(', ')}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomField(cf.id)}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                        title="Remover campo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
          </SmoothHeightContainer>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            data-testid="sales-save-config-btn"
            onClick={handleSave}
            className="nx-btn-primary h-10 px-5 text-xs"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Salvando...' : 'Salvar Personalização'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
