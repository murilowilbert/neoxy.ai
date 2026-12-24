import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { OutreachPreviewItem, ProspectingUsage } from './types';

interface ProspectOutreachPreviewModalProps {
  open: boolean;
  tenantSlug: string;
  leadIds: string[];
  onClose: () => void;
  onLaunched: () => void;
  onNotify: (msg: string) => void;
}

export const ProspectOutreachPreviewModal: React.FC<ProspectOutreachPreviewModalProps> = ({
  open,
  tenantSlug,
  leadIds,
  onClose,
  onLaunched,
  onNotify
}) => {
  const [loading, setLoading] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [items, setItems] = useState<OutreachPreviewItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [included, setIncluded] = useState<Record<string, boolean>>({});
  const [usage, setUsage] = useState<ProspectingUsage | null>(null);
  const [delayRange, setDelayRange] = useState<{ min: number; max: number }>({ min: 120, max: 300 });
  const [ignoreQuietHours, setIgnoreQuietHours] = useState(false);
  const [error, setError] = useState('');

  async function loadPreview(regenerate = false) {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/tenants/${tenantSlug}/prospecting/outreach/preview`, {
        method: 'POST',
        body: JSON.stringify({ leadIds, regenerate })
      });
      setItems(res.items || []);
      setUsage(res.usage || null);
      setDelayRange({
        min: res.config?.minDelaySeconds || 120,
        max: res.config?.maxDelaySeconds || 300
      });
      const nextDrafts: Record<string, string> = {};
      const nextIncluded: Record<string, boolean> = {};
      for (const it of res.items || []) {
        nextDrafts[it.lead.id] = it.draft;
        nextIncluded[it.lead.id] = !it.isOptedOut && it.resolvedChannel !== 'NONE';
      }
      setDrafts(nextDrafts);
      setIncluded(nextIncluded);
    } catch (err: any) {
      setError(err?.message || 'Erro ao gerar prévias.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      setIgnoreQuietHours(false);
      void loadPreview(false);
    }
  }, [open, tenantSlug, leadIds.join(',')]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !launching) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, launching, onClose]);

  if (!open) return null;

  const selectedItems = items.filter(
    (it) => included[it.lead.id] && !it.isOptedOut && it.resolvedChannel !== 'NONE' && (drafts[it.lead.id] || '').trim().length >= 5
  );
  const estMinutes = Math.max(
    1,
    Math.round((selectedItems.length * (delayRange.min + delayRange.max)) / 120)
  );
  const outsideWindow = usage ? !usage.withinWindow : false;

  async function handleLaunch() {
    if (selectedItems.length === 0) return;
    setLaunching(true);
    setError('');
    try {
      const payload = {
        ignoreQuietHours,
        items: selectedItems.map((it) => ({
          leadId: it.lead.id,
          message: drafts[it.lead.id],
          channel: it.resolvedChannel
        }))
      };
      const res = await apiFetch(`/api/tenants/${tenantSlug}/prospecting/outreach/launch`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      onNotify(
        `${res.queuedCount} contato(s) adicionado(s) à fila anti-ban (~${res.estimatedTotalMinutes} min).${
          res.cappedByDailyLimit ? ' Parte ficou para amanhã pelo limite diário.' : ''
        }`
      );
      onLaunched();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível iniciar a fila.');
    } finally {
      setLaunching(false);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Revisar e disparar prospecção"
      className="fixed inset-0 z-[1200] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !launching) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--nx-border)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--nx-text)]">
                Revisar e disparar prospecção
              </h3>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Edite as mensagens geradas pela IA antes de entrar na fila anti-ban.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => loadPreview(true)}
              disabled={loading || launching}
              className="h-8 px-2.5 rounded-lg border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Regenerar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
          {error && (
            <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-300/70 bg-rose-50/90 dark:border-rose-500/40 dark:bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {outsideWindow && usage && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-amber-300/70 bg-amber-50/90 dark:border-amber-500/40 dark:bg-amber-500/10 text-[11.5px] text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  Fora do horário comercial ({usage.windowStartHour}h–{usage.windowEndHour}h).
                </span>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={ignoreQuietHours}
                  onChange={(e) => setIgnoreQuietHours(e.target.checked)}
                  className="nx-checkbox"
                />
                <span>Permitir envio agora</span>
              </label>
            </div>
          )}

          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--nx-text)]" />
              <span>Validando números no WhatsApp e escrevendo prévias humanizadas...</span>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const blocked = item.isOptedOut || item.resolvedChannel === 'NONE';
                const checked = Boolean(included[item.lead.id]) && !blocked;
                return (
                  <div
                    key={item.lead.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      blocked
                        ? 'border-[var(--nx-border)] bg-[var(--nx-bg)]/60 opacity-70'
                        : checked
                        ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/25'
                        : 'border-[var(--nx-border)] bg-[var(--nx-bg)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={blocked}
                          checked={checked}
                          onChange={(e) =>
                            setIncluded((p) => ({ ...p, [item.lead.id]: e.target.checked }))
                          }
                          className="nx-checkbox shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--nx-text)] truncate">
                            {item.lead.name}
                          </div>
                          <div className="text-[10.5px] text-[var(--nx-muted)] truncate">
                            {[item.lead.category, item.lead.city, item.lead.whatsappPhone || item.lead.phone]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      </label>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.resolvedChannel === 'WHATSAPP' || item.resolvedChannel === 'BOTH' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35">
                            <MessageSquare className="w-2.5 h-2.5" />
                            WhatsApp
                          </span>
                        ) : null}
                        {item.resolvedChannel === 'EMAIL' || item.resolvedChannel === 'BOTH' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-100 text-sky-800 border border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/35">
                            <Mail className="w-2.5 h-2.5" />
                            E-mail
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {item.warning && (
                      <div className="mb-2 text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
                        {item.warning}
                      </div>
                    )}

                    <textarea
                      rows={3}
                      disabled={blocked}
                      value={drafts[item.lead.id] ?? ''}
                      onChange={(e) =>
                        setDrafts((p) => ({ ...p, [item.lead.id]: e.target.value }))
                      }
                      className="w-full p-2.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] leading-relaxed focus:outline-none focus:border-[var(--nx-text)] resize-none disabled:opacity-60"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--nx-border)] bg-[var(--nx-surface)]">
          <div className="flex items-center gap-3 text-[11px] text-[var(--nx-muted)] tabular-data">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <strong className="text-[var(--nx-text)]">{selectedItems.length}</strong> pronto(s)
            </span>
            <span>·</span>
            <span>
              Restante hoje:{' '}
              <strong className="text-[var(--nx-text)]">
                {usage?.dailyRemaining ?? '—'}/{usage?.dailyLimit ?? '—'}
              </strong>
            </span>
            {selectedItems.length > 0 && (
              <>
                <span>·</span>
                <span>~{estMinutes} min</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={launching}
              className="h-9 px-4 rounded-xl border border-[var(--nx-border)] text-xs font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleLaunch}
              disabled={loading || launching || selectedItems.length === 0}
              className="h-9 px-5 rounded-xl bg-[image:var(--nx-volt-gradient)] text-[#0A0A0B] text-xs font-bold inline-flex items-center gap-2 hover:brightness-95 transition-all disabled:opacity-50"
            >
              {launching ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Enfileirando...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Iniciar fila ({selectedItems.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
