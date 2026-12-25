import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  Bot,
  Check,
  Loader2,
  Mail,
  MessageSquare,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { NumberField } from '../../NumberField';
import { SmoothHeightContainer } from '../../SmoothHeightContainer';
import { ProspectingConfig, ProspectOptOutItem } from './types';

interface ProspectConfigModalProps {
  open: boolean;
  tenantSlug: string;
  initialConfig: ProspectingConfig;
  onClose: () => void;
  onSaved: (nextConfig: ProspectingConfig) => void;
  onNotify: (msg: string) => void;
}

const TEMPLATE_VARS = ['{nome_local}', '{cidade}', '{bairro}', '{segmento}', '{empresa}'];

export const ProspectConfigModal: React.FC<ProspectConfigModalProps> = ({
  open,
  tenantSlug,
  initialConfig,
  onClose,
  onSaved,
  onNotify
}) => {
  const [section, setSection] = useState<'ai' | 'cadence' | 'optouts'>('ai');
  const [form, setForm] = useState<ProspectingConfig>(initialConfig);
  const [optOuts, setOptOuts] = useState<ProspectOptOutItem[]>([]);
  const [loadingOptOuts, setLoadingOptOuts] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(initialConfig);
      setSection('ai');
    }
  }, [open, initialConfig]);

  useEffect(() => {
    if (!open || section !== 'optouts') return;
    setLoadingOptOuts(true);
    apiFetch(`/api/tenants/${tenantSlug}/prospecting/opt-outs`)
      .then((res) => setOptOuts(res.optOuts || []))
      .catch(() => setOptOuts([]))
      .finally(() => setLoadingOptOuts(false));
  }, [open, section, tenantSlug]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open) return null;

  async function handleSave() {
    setSaving(true);
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/config`,
        {
          method: 'PUT',
          body: JSON.stringify(form)
        }
      );
      onSaved(res.config);
      onNotify('Configurações de prospecção salvas.');
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar configurações.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveOptOut(id: string) {
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/opt-outs/${id}`, { method: 'DELETE' });
      setOptOuts((prev) => prev.filter((item) => item.id !== id));
      onNotify('Contato removido da lista Não Contatar.');
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao remover bloqueio.');
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configurar prospecção"
      className="fixed inset-0 z-[1200] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--nx-border)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                Configurar IA e cadência
              </h3>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Personalize como a IA aborda e separa interessados dos recusados.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-abas */}
        <div className="px-5 pt-3 pb-2.5 border-b border-[var(--nx-border)] flex flex-wrap gap-1.5 bg-[var(--nx-surface)]">
          {[
            { id: 'ai' as const, label: 'Oferta & IA', icon: Bot },
            { id: 'cadence' as const, label: 'Canais & Anti-Ban', icon: ShieldCheck },
            { id: 'optouts' as const, label: 'Não Contatar', icon: Ban }
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`h-8 px-3 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00]'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex-1 overflow-y-auto">
          <SmoothHeightContainer innerClassName="p-5 space-y-4">
            {section === 'ai' && (
            <>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  O que sua empresa oferece (Pitch)
                </label>
                <textarea
                  rows={3}
                  value={form.offerPitch}
                  onChange={(e) => setForm((p) => ({ ...p, offerPitch: e.target.value }))}
                  placeholder="Ex: Fazemos manutenção preventiva de redes hidráulicas e desentupimento 24h com contrato mensal para condomínios e restaurantes."
                  className="w-full p-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    Público ideal
                  </label>
                  <textarea
                    rows={2}
                    value={form.targetAudience}
                    onChange={(e) => setForm((p) => ({ ...p, targetAudience: e.target.value }))}
                    placeholder="Ex: Síndicos, gerentes prediais e donos de restaurante."
                    className="w-full p-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                    O que conta como interesse
                  </label>
                  <textarea
                    rows={2}
                    value={form.qualificationCriteria}
                    onChange={(e) => setForm((p) => ({ ...p, qualificationCriteria: e.target.value }))}
                    className="w-full p-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Como responder dúvidas / objeções comuns (opcional)
                </label>
                <textarea
                  rows={2}
                  value={form.objectionHandling}
                  onChange={(e) => setForm((p) => ({ ...p, objectionHandling: e.target.value }))}
                  placeholder="Ex: Se perguntarem preço, diga que fazemos orçamento gratuito sem compromisso e pergunte se preferem receber por aqui."
                  className="w-full p-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
                />
              </div>

              <div className="pt-2 border-t border-[var(--nx-border)] space-y-2.5">
                <div className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Geração da primeira mensagem
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      value: 'AI_PERSONALIZED' as const,
                      title: 'IA Humanizada (recomendado)',
                      desc: 'Cria uma mensagem única e natural para cada local, sempre editável na prévia.'
                    },
                    {
                      value: 'FIXED_TEMPLATE' as const,
                      title: 'Template Fixo com variáveis',
                      desc: 'Preenche automaticamente nome, cidade e segmento no texto abaixo.'
                    }
                  ].map((opt) => {
                    const active = form.messageMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, messageMode: opt.value }))}
                        className={`p-3 rounded-xl border text-left transition-colors ${
                          active
                            ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45'
                            : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)]'
                        }`}
                      >
                        <div className="text-xs font-bold text-[var(--nx-text)] flex items-center justify-between gap-2">
                          <span>{opt.title}</span>
                          {active && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#D4FF00]" />}
                        </div>
                        <p className="text-[10.5px] text-[var(--nx-muted)] mt-1 leading-relaxed">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                      {form.messageMode === 'AI_PERSONALIZED'
                        ? 'Modelo base (fallback se IA estiver indisponível)'
                        : 'Texto do template'}
                    </label>
                    <div className="flex flex-wrap gap-1">
                      {TEMPLATE_VARS.map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            setForm((p) => ({ ...p, fixedTemplate: `${p.fixedTemplate} ${v}`.trim() }))
                          }
                          className="px-2 py-0.5 rounded-md border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[10px] font-mono text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={form.fixedTemplate}
                    onChange={(e) => setForm((p) => ({ ...p, fixedTemplate: e.target.value }))}
                    className="w-full p-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
                  />
                </div>
              </div>
            </>
          )}

          {section === 'cadence' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold text-[var(--nx-text)]">Canais de envio</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        channels: { ...p.channels, whatsapp: !p.channels.whatsapp }
                      }))
                    }
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      form.channels.whatsapp
                        ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45'
                        : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <div className="text-left">
                        <div className="text-xs font-bold text-[var(--nx-text)]">WhatsApp</div>
                        <div className="text-[10.5px] text-[var(--nx-muted)]">
                          Valida se o número existe antes de enviar
                        </div>
                      </div>
                    </div>
                    <span className="nx-checkbox" role="checkbox" aria-checked={form.channels.whatsapp}>
                      {form.channels.whatsapp && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setForm((p) => ({
                        ...p,
                        channels: { ...p.channels, email: !p.channels.email }
                      }))
                    }
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                      form.channels.email
                        ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45'
                        : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <div className="text-left">
                        <div className="text-xs font-bold text-[var(--nx-text)]">E-mail (opcional)</div>
                        <div className="text-[10.5px] text-[var(--nx-muted)]">
                          Envia via template NEO quando houver e-mail
                        </div>
                      </div>
                    </div>
                    <span className="nx-checkbox" role="checkbox" aria-checked={form.channels.email}>
                      {form.channels.email && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <NumberField
                    label="Limite diário"
                    value={String(form.dailyLimit)}
                    onChange={(v) =>
                      setForm((p) => ({ ...p, dailyLimit: Math.max(1, Math.min(60, Number(v) || 20)) }))
                    }
                    min={1}
                    max={60}
                    step={1}
                  />
                </div>
                <NumberField
                  label="Intervalo mín. (seg)"
                  value={String(form.minDelaySeconds)}
                  onChange={(v) =>
                    setForm((p) => ({
                      ...p,
                      minDelaySeconds: Math.max(30, Math.min(600, Number(v) || 120))
                    }))
                  }
                  min={30}
                  max={600}
                  step={15}
                />
                <NumberField
                  label="Intervalo máx. (seg)"
                  value={String(form.maxDelaySeconds)}
                  onChange={(v) =>
                    setForm((p) => ({
                      ...p,
                      maxDelaySeconds: Math.max(
                        p.minDelaySeconds,
                        Math.min(900, Number(v) || 300)
                      )
                    }))
                  }
                  min={60}
                  max={900}
                  step={15}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <NumberField
                  label="Início janela comercial (hora)"
                  value={String(form.windowStartHour)}
                  onChange={(v) =>
                    setForm((p) => ({
                      ...p,
                      windowStartHour: Math.max(6, Math.min(20, Number(v) || 8))
                    }))
                  }
                  min={6}
                  max={20}
                  step={1}
                />
                <NumberField
                  label="Fim janela comercial (hora)"
                  value={String(form.windowEndHour)}
                  onChange={(v) =>
                    setForm((p) => ({
                      ...p,
                      windowEndHour: Math.max(
                        p.windowStartHour + 1,
                        Math.min(23, Number(v) || 19)
                      )
                    }))
                  }
                  min={8}
                  max={23}
                  step={1}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-[var(--nx-text)]">
                  Número de WhatsApp dedicado (opcional)
                </label>
                <input
                  type="text"
                  value={form.whatsappInstanceOverride}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, whatsappInstanceOverride: e.target.value }))
                  }
                  placeholder="Deixe vazio para usar o WhatsApp principal da empresa"
                  className="w-full h-11 sm:h-10 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[15px] sm:text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-text)]"
                />
              </div>

              <div className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-surface)] text-[11px] text-[var(--nx-muted)] leading-relaxed">
                <strong className="text-[var(--nx-text)]">Proteção anti-ban ativa:</strong> os
                disparos saem um de cada vez com espaçamento aleatório entre{' '}
                <strong className="tabular-data">{Math.round(form.minDelaySeconds / 60)}–{Math.round(form.maxDelaySeconds / 60)} min</strong>, respeitam o limite de{' '}
                <strong className="tabular-data">{form.dailyLimit}/dia</strong> e só rodam entre{' '}
                <strong className="tabular-data">{form.windowStartHour}h e {form.windowEndHour}h</strong>.
              </div>
            </div>
          )}

          {section === 'optouts' && (
            <div className="space-y-3">
              <p className="text-[11.5px] text-[var(--nx-muted)] leading-relaxed">
                Contatos que recusaram ou pediram para não receber mensagens ficam bloqueados aqui
                de forma permanente — mesmo que apareçam em buscas futuras.
              </p>
              {loadingOptOuts ? (
                <div className="py-10 flex items-center justify-center text-xs text-[var(--nx-muted)] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Carregando lista...</span>
                </div>
              ) : optOuts.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-[var(--nx-border)] text-xs text-[var(--nx-muted)]">
                  Nenhum contato bloqueado até o momento.
                </div>
              ) : (
                <div className="divide-y divide-[var(--nx-border)] rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] overflow-hidden">
                  {optOuts.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--nx-text)] tabular-data truncate">
                          {item.phone || item.email || item.placeId}
                        </div>
                        <div className="text-[10.5px] text-[var(--nx-muted)] truncate">
                          {item.reason || 'Bloqueado'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveOptOut(item.id)}
                        title="Remover bloqueio"
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-rose-500/10 hover:text-rose-600 transition-colors shrink-0"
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

        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
          {section === 'optouts' ? (
            <button
              type="button"
              onClick={onClose}
              className="h-11 sm:h-10 px-4 rounded-xl border border-[var(--nx-border)] text-xs font-medium text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
            >
              Fechar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="h-11 sm:h-10 px-4 rounded-xl border border-[var(--nx-border)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="h-11 sm:h-10 px-5 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-2 hover:brightness-95 transition-all disabled:opacity-60"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Salvar configurações</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
