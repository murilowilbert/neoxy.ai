import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  Building2,
  Calendar,
  ExternalLink,
  Globe,
  Instagram,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Star,
  Store,
  UserPlus,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import { PROSPECT_STATUS_META, ProspectLead } from './types';

interface ProspectLeadDetailDrawerProps {
  lead: ProspectLead | null;
  tenantSlug: string;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  onOpenInbox: (phone: string) => void;
  onConvertAndAction: (lead: ProspectLead, action: 'client' | 'quote' | 'appointment') => void;
  onNotify: (msg: string) => void;
}

interface ChatMsgRow {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

export const ProspectLeadDetailDrawer: React.FC<ProspectLeadDetailDrawerProps> = ({
  lead,
  tenantSlug,
  onClose,
  onUpdated,
  onOpenInbox,
  onConvertAndAction,
  onNotify
}) => {
  const [messages, setMessages] = useState<ChatMsgRow[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!lead) return;
    setNotes(lead.notes || '');
    setLoadingMsgs(true);
    apiFetch(
      `/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}/messages`
    )
      .then((res) => setMessages(res.messages || []))
      .catch(() => setMessages([]))
      .finally(() => setLoadingMsgs(false));
  }, [lead?.id, tenantSlug]);

  useEffect(() => {
    if (!lead) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lead, onClose]);

  if (!lead) return null;

  const meta = PROSPECT_STATUS_META[lead.status] || PROSPECT_STATUS_META.NEW;

  async function handleSaveNotes() {
    if (!lead) return;
    setSavingNotes(true);
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ notes })
      });
      onNotify('Observações salvas.');
      await onUpdated();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar observações.');
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleEnrich() {
    if (!lead) return;
    setBusyAction('enrich');
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}/enrich`, {
        method: 'POST'
      });
      onNotify('Dados e redes sociais atualizados.');
      await onUpdated();
    } catch (err: any) {
      onNotify(err?.message || 'Não foi possível atualizar os dados.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePromote() {
    if (!lead) return;
    setBusyAction('promote');
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/prospecting/leads/${lead.id}/promote`,
        { method: 'POST' }
      );
      onNotify('Conversa movida para a aba Conversas.');
      await onUpdated();
      if (res.customerPhone) {
        onOpenInbox(res.customerPhone);
        onClose();
      }
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao mover conversa.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleOptOut() {
    if (!lead) return;
    setBusyAction('optout');
    try {
      await apiFetch(`/api/tenants/${tenantSlug}/prospecting/leads/bulk-status`, {
        method: 'PATCH',
        body: JSON.stringify({ leadIds: [lead.id], status: 'OPT_OUT' })
      });
      onNotify('Adicionado à lista Não Contatar.');
      await onUpdated();
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao bloquear contato.');
    } finally {
      setBusyAction(null);
    }
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalhes de ${lead.name}`}
      className="fixed inset-0 z-[1200] flex justify-end bg-black/50 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg h-full flex flex-col border-l border-[var(--nx-border)] bg-[var(--nx-surface)] shadow-2xl">
        {/* Topo com foto ou cabeçalho compacto sem colisão */}
        {lead.photoUrl ? (
          <div className="relative h-44 bg-[var(--nx-bg)] shrink-0 overflow-hidden border-b border-[var(--nx-border)]">
            <img
              src={lead.photoUrl}
              alt={lead.name}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar detalhes"
              className="absolute top-3 right-3 w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-black/55 text-white flex items-center justify-center hover:bg-black/75 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="absolute bottom-3 left-4 right-4 text-white">
              <div className="flex items-center gap-2 mb-1">
                <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pillClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                  {meta.label}
                </span>
                {lead.rating !== null && lead.rating !== undefined && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-black/55 text-white tabular-data">
                    <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                    {lead.rating.toFixed(1)} ({lead.reviewCount || 0})
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold leading-tight truncate">{lead.name}</h3>
              {lead.category && (
                <p className="text-[11px] text-white/80 truncate">{lead.category}</p>
              )}
            </div>
          </div>
        ) : (
          <div className="px-5 py-4 bg-[var(--nx-bg)] shrink-0 border-b border-[var(--nx-border)] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="nx-icon-tile nx-icon-tile--sm shrink-0 mt-0.5">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${meta.pillClass}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                    {meta.label}
                  </span>
                  {lead.rating !== null && lead.rating !== undefined && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border border-[var(--nx-border)] bg-[var(--nx-surface)] text-[var(--nx-text)] tabular-data">
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                      {lead.rating.toFixed(1)} ({lead.reviewCount || 0})
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold leading-tight text-[var(--nx-text)] truncate">{lead.name}</h3>
                {lead.category && (
                  <p className="text-[11px] text-[var(--nx-muted)] truncate mt-0.5">{lead.category}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar detalhes"
              className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--nx-muted)] hover:bg-[var(--nx-surface-alt)] hover:text-[var(--nx-text)] transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {lead.aiSummary && (
            <div className="p-3 rounded-xl border border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45 text-xs space-y-1">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--nx-text)]">
                Leitura da IA
              </div>
              <p className="text-[var(--nx-text)] leading-relaxed">{lead.aiSummary}</p>
            </div>
          )}

          {/* Dados e links */}
          <div className="space-y-2.5 text-xs">
            {(lead.address || lead.city) && (
              <div className="flex items-start gap-2.5 text-[var(--nx-muted)]">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-[var(--nx-subtle)]" />
                <div className="min-w-0 flex-1">
                  <div className="text-[var(--nx-text)]">
                    {[lead.address, lead.city, lead.state].filter(Boolean).join(', ')}
                  </div>
                  {lead.distanceKm !== null && lead.distanceKm !== undefined && (
                    <div className="text-[10.5px] text-[var(--nx-muted)] tabular-data">
                      A {lead.distanceKm.toFixed(1)} km do centro da busca
                    </div>
                  )}
                </div>
                {lead.googleMapsUrl && (
                  <a
                    href={lead.googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[var(--nx-muted)] hover:text-[var(--nx-text)] shrink-0"
                    title="Abrir no Google Maps"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            {(lead.whatsappPhone || lead.phone) && (
              <div className="flex items-center gap-2.5 text-[var(--nx-text)] tabular-data">
                <Phone className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>+{lead.whatsappPhone || lead.phone}</span>
              </div>
            )}

            {lead.email && (
              <div className="flex items-center gap-2.5 text-[var(--nx-text)]">
                <Mail className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" />
                <a href={`mailto:${lead.email}`} className="hover:underline truncate">
                  {lead.email}
                </a>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {lead.instagramUrl && (
                <a
                  href={lead.instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-3 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-text)] inline-flex items-center gap-1.5"
                >
                  <Instagram className="w-3.5 h-3.5 text-pink-600" />
                  Instagram
                </a>
              )}
              {lead.facebookUrl && (
                <a
                  href={lead.facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-8 px-3 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-text)] inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-blue-600" />
                  Facebook
                </a>
              )}
              {lead.website && (
                <>
                  <a
                    href={lead.website}
                    target="_blank"
                    rel="noreferrer"
                    className="h-8 px-3 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-text)] inline-flex items-center gap-1.5"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Site
                  </a>
                  <button
                    type="button"
                    onClick={handleEnrich}
                    disabled={busyAction === 'enrich'}
                    className="h-8 px-3 rounded-lg border border-[var(--nx-border)] bg-transparent hover:bg-[var(--nx-surface-alt)] text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'enrich' ? 'animate-spin' : ''}`} />
                    Atualizar redes
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Ações rápidas */}
          <div className="space-y-2 pt-3 border-t border-[var(--nx-border)]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
              Ações em 1 clique
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handlePromote}
                disabled={busyAction === 'promote'}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                Mover p/ Conversas
              </button>
              <button
                type="button"
                onClick={() => onConvertAndAction(lead, 'client')}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Criar Cliente
              </button>
              <button
                type="button"
                onClick={() => onConvertAndAction(lead, 'quote')}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Store className="w-3.5 h-3.5" />
                Gerar Orçamento
              </button>
              <button
                type="button"
                onClick={() => onConvertAndAction(lead, 'appointment')}
                className="h-9 px-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-medium text-[var(--nx-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
                Agendar Serviço
              </button>
            </div>
          </div>

          {/* Histórico de conversa da prospecção */}
          <div className="space-y-2 pt-3 border-t border-[var(--nx-border)]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
              Histórico de abordagem
            </div>
            {loadingMsgs ? (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Carregando mensagens...</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[var(--nx-border)] text-center text-[11px] text-[var(--nx-muted)]">
                Nenhuma mensagem enviada ou recebida ainda.
              </div>
            ) : (
              <div className="space-y-2 p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] max-h-60 overflow-y-auto">
                {messages.map((m) => {
                  const isUser = m.role === 'user';
                  return (
                    <div key={m.id} className={`flex ${isUser ? 'justify-start' : 'justify-end'}`}>
                      <div
                        className={`max-w-[85%] px-3 py-2 rounded-xl text-[11.5px] leading-relaxed ${
                          isUser
                            ? 'bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-text)]'
                            : 'bg-emerald-100 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-100'
                        }`}
                      >
                        <div className="whitespace-pre-wrap">{m.content}</div>
                        <div className="text-[9.5px] opacity-60 mt-1 text-right tabular-data">
                          {new Date(m.createdAt).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notas internas */}
          <div className="space-y-2 pt-3 border-t border-[var(--nx-border)]">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)]">
              Observações internas
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anote detalhes da abordagem, decisor ou melhor horário..."
              className="w-full p-2.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-text)] resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleOptOut}
                disabled={busyAction === 'optout'}
                className="h-8 px-3 rounded-lg border border-transparent hover:bg-rose-500/10 text-[11px] font-medium text-rose-600 inline-flex items-center gap-1.5 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                Não contatar
              </button>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={savingNotes}
                className="h-8 px-3.5 rounded-lg bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {savingNotes && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Salvar nota</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
