import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  MapPin,
  Plus,
  Search,
  Send,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  Edit3,
  Trash2,
  FileText,
  MoreVertical,
  Users,
  List,
  CalendarDays,
  MessageSquare,
  Phone
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import JellyRadio from '../reactbits/JellyRadio';
import { NeoSortButton, AGENDA_SCOPE_OPTIONS } from '../NeoToolbarControls';

export interface AgendaFeaturesConfig {
  manualAgenda: boolean;
  autoConfirmation: boolean;
  clientSelfBooking: boolean;
  whatsappCommand: boolean;
  confirmationLeadHours: number;
}

export interface AgendaAppointmentItem {
  id: string;
  title?: string | null;
  address?: string | null;
  customerName: string;
  customerPhone: string;
  serviceId?: string | null;
  professionalId?: string | null;
  scheduledAt: string;
  status: string;
  confirmationStatus?: string | null;
  confirmationSentAt?: string | null;
  confirmedAt?: string | null;
  confirmationReplyText?: string | null;
  source?: string | null;
  variantLabel?: string | null;
  agreedPrice?: number | null;
  agreedDuration?: number | null;
  notes?: string | null;
  checkinChecklist?: string[];
  service?: {
    id: string;
    name: string;
    price?: number;
    durationMinutes?: number;
  } | null;
  professional?: {
    id: string;
    name: string;
    commissionPct?: number;
  } | null;
}

interface AgendaViewTabProps {
  tenantSlug: string;
  appointments: AgendaAppointmentItem[];
  agendaFeatures: AgendaFeaturesConfig;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onCreateNew: (presetDateIso?: string) => void;
  onEdit: (appt: AgendaAppointmentItem) => void;
  onDelete: (appt: AgendaAppointmentItem) => void;
  onVoucher: (appt: AgendaAppointmentItem) => void;
  onAdvanceStage: (appt: AgendaAppointmentItem, targetStatus?: string) => void;
  onOpenContacts: () => void;
  onNotify: (msg: string) => void;
}

type ConfirmationFilter = 'ALL' | 'CONFIRMED' | 'AWAITING_REPLY' | 'DECLINED' | 'PENDING_OR_NONE';

const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
];

function toLocalDateKey(d: Date | string): string {
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (Number.isNaN(dt.getTime())) return '';
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--:--';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

function formatDateShort(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '--/--';
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function getConfirmationMeta(status?: string | null) {
  const s = String(status || 'PENDING').toUpperCase();
  if (s === 'CONFIRMED') {
    return {
      key: 'CONFIRMED',
      label: 'Confirmado',
      shortLabel: 'Confirmado',
      dotClass: 'bg-emerald-500',
      badgeClass:
        'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      Icon: CheckCircle2
    };
  }
  if (s === 'AWAITING_REPLY') {
    return {
      key: 'AWAITING_REPLY',
      label: 'Aguardando resposta',
      shortLabel: 'Aguardando',
      dotClass: 'bg-amber-500',
      badgeClass:
        'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30',
      Icon: Clock
    };
  }
  if (s === 'DECLINED') {
    return {
      key: 'DECLINED',
      label: 'Cancelado',
      shortLabel: 'Cancelado',
      dotClass: 'bg-rose-500',
      badgeClass: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
      Icon: XCircle
    };
  }
  if (s === 'NO_RESPONSE') {
    return {
      key: 'NO_RESPONSE',
      label: 'Sem resposta',
      shortLabel: 'Sem resposta',
      dotClass: 'bg-orange-500',
      badgeClass:
        'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/30',
      Icon: AlertCircle
    };
  }
  return {
    key: 'PENDING',
    label: 'Aguardando envio',
    shortLabel: 'Pendente',
    dotClass: 'bg-zinc-400 dark:bg-zinc-500',
    badgeClass:
      'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]',
    Icon: HelpCircle
  };
}

function getSourceLabel(source?: string | null) {
  const s = String(source || 'PANEL').toUpperCase();
  if (s === 'WHATSAPP_CMD') return '!agenda WhatsApp';
  if (s === 'WHATSAPP_BOT') return 'Autoagendamento IA';
  return 'Painel';
}

export const AgendaViewTab: React.FC<AgendaViewTabProps> = ({
  tenantSlug,
  appointments,
  agendaFeatures,
  loading,
  onRefresh,
  onCreateNew,
  onEdit,
  onDelete,
  onVoucher,
  onAdvanceStage,
  onOpenContacts,
  onNotify
}) => {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);

  const [viewMode, setViewMode] = useState<'calendar' | 'table'>('calendar');
  const [statusFilter, setStatusFilter] = useState<ConfirmationFilter>('ALL');
  const [search, setSearch] = useState('');

  const [monthCursor, setMonthCursor] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);
  const [calendarScope, setCalendarScope] = useState<'day' | 'upcoming'>('day');
  const [mobileCalendarExpanded, setMobileCalendarExpanded] = useState(false);

  const [sendingConfId, setSendingConfId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [rowMenu, setRowMenu] = useState<{
    appt: AgendaAppointmentItem;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!rowMenu) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setRowMenu(null);
    }
    function onMouseDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-agenda-row-menu]')) return;
      setRowMenu(null);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [rowMenu]);

  function openRowMenu(e: React.MouseEvent<HTMLButtonElement>, appt: AgendaAppointmentItem) {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 196;
    const menuHeight = 228;
    const x = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 8));
    setRowMenu((prev) => (prev?.appt.id === appt.id ? null : { appt, x, y }));
  }

  // Contadores por status de confirmação
  const counts = useMemo(() => {
    let confirmed = 0;
    let awaiting = 0;
    let declined = 0;
    let pendingOrNone = 0;
    for (const a of appointments) {
      const s = String(a.confirmationStatus || 'PENDING').toUpperCase();
      if (s === 'CONFIRMED') confirmed++;
      else if (s === 'AWAITING_REPLY') awaiting++;
      else if (s === 'DECLINED') declined++;
      else pendingOrNone++;
    }
    return {
      all: appointments.length,
      confirmed,
      awaiting,
      declined,
      pendingOrNone
    };
  }, [appointments]);

  // Lista filtrada por busca + status
  const filteredAppointments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return appointments
      .filter((a) => {
        const s = String(a.confirmationStatus || 'PENDING').toUpperCase();
        if (statusFilter === 'CONFIRMED' && s !== 'CONFIRMED') return false;
        if (statusFilter === 'AWAITING_REPLY' && s !== 'AWAITING_REPLY') return false;
        if (statusFilter === 'DECLINED' && s !== 'DECLINED') return false;
        if (statusFilter === 'PENDING_OR_NONE' && s !== 'PENDING' && s !== 'NO_RESPONSE') {
          return false;
        }
        if (!q) return true;
        return (
          String(a.customerName || '').toLowerCase().includes(q) ||
          String(a.customerPhone || '').toLowerCase().includes(q) ||
          String(a.title || '').toLowerCase().includes(q) ||
          String(a.service?.name || '').toLowerCase().includes(q) ||
          String(a.address || '').toLowerCase().includes(q) ||
          String(a.notes || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [appointments, statusFilter, search]);

  // Agrupamento por data (YYYY-MM-DD) para os dots no calendário
  const byDayMap = useMemo(() => {
    const map = new Map<string, AgendaAppointmentItem[]>();
    for (const appt of filteredAppointments) {
      const key = toLocalDateKey(appt.scheduledAt);
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(appt);
      map.set(key, arr);
    }
    return map;
  }, [filteredAppointments]);

  // Células do calendário mensal (Desktop)
  const monthCells = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ key: string; date: Date; inMonth: boolean }> = [];

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ key: toLocalDateKey(d), date: d, inMonth: false });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ key: toLocalDateKey(d), date: d, inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const nextOffset = cells.length - (firstWeekday + daysInMonth) + 1;
      const d = new Date(year, month + 1, nextOffset);
      cells.push({ key: toLocalDateKey(d), date: d, inMonth: false });
    }
    return cells;
  }, [monthCursor]);

  // Faixa de 14 dias deslizável no Mobile
  const mobileDayStrip = useMemo(() => {
    const list: Array<{ key: string; date: Date; weekday: string; dayNum: number }> = [];
    for (let offset = -2; offset <= 11; offset++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
      list.push({
        key: toLocalDateKey(d),
        date: d,
        weekday: WEEKDAY_SHORT[d.getDay()],
        dayNum: d.getDate()
      });
    }
    return list;
  }, [today]);

  const calendarDisplayedAppointments = useMemo(() => {
    if (calendarScope === 'day') {
      return byDayMap.get(selectedDayKey) || [];
    }
    return filteredAppointments;
  }, [calendarScope, selectedDayKey, byDayMap, filteredAppointments]);

  async function handleSendConfirmation(appt: AgendaAppointmentItem) {
    if (!appt.customerPhone) {
      onNotify('Cadastre o telefone WhatsApp deste cliente para enviar a confirmação.');
      return;
    }
    setSendingConfId(appt.id);
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/appointments/${appt.id}/send-confirmation`,
        { method: 'POST' }
      );
      await onRefresh();
      onNotify(
        res.deliveredViaWhatsApp
          ? `Pedido de confirmação enviado no WhatsApp de ${appt.customerName}.`
          : `Confirmação registrada no histórico de ${appt.customerName} (aguardando resposta Sim/Não).`
      );
    } catch (err: any) {
      onNotify(err.message || 'Erro ao enviar confirmação.');
    } finally {
      setSendingConfId(null);
    }
  }

  async function handleQuickConfirmationStatus(
    appt: AgendaAppointmentItem,
    nextStatus: 'CONFIRMED' | 'DECLINED' | 'NO_RESPONSE'
  ) {
    setUpdatingStatusId(appt.id);
    try {
      await apiFetch(
        `/api/tenants/${tenantSlug}/appointments/${appt.id}/confirmation-status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ confirmationStatus: nextStatus })
        }
      );
      await onRefresh();
      const label =
        nextStatus === 'CONFIRMED'
          ? 'Confirmado'
          : nextStatus === 'DECLINED'
          ? 'Cancelado'
          : 'Sem resposta';
      onNotify(`Status de ${appt.customerName} atualizado para "${label}".`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao atualizar status.');
    } finally {
      setUpdatingStatusId(null);
    }
  }

  function renderAppointmentCard(appt: AgendaAppointmentItem) {
    const conf = getConfirmationMeta(appt.confirmationStatus);
    const ConfIcon = conf.Icon;
    const duration = Number(appt.agreedDuration || appt.service?.durationMinutes || 60);
    const serviceLabel = appt.title || appt.service?.name || 'Serviço agendado';
    const isSending = sendingConfId === appt.id;
    const isUpdating = updatingStatusId === appt.id;

    return (
      <div
        key={appt.id}
        data-testid={`agenda-card-${appt.id}`}
        className="nx-card-interactive !rounded-2xl overflow-hidden flex flex-col justify-between"
      >
        <div className="p-4 sm:p-5 space-y-3">
          {/* Linha superior: Data/Hora + Badge de Confirmação WhatsApp */}
          <div className="flex items-start justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="px-2.5 py-1 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs font-bold text-[var(--nx-text)] tabular-data inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                <span>
                  {formatDateShort(appt.scheduledAt)} · {formatTime(appt.scheduledAt)}
                </span>
                <span className="text-[10.5px] font-medium text-[var(--nx-muted)]">
                  ({duration}m)
                </span>
              </div>

              <span className="px-2 py-0.5 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[10px] font-semibold text-[var(--nx-muted)]">
                {getSourceLabel(appt.source)}
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${conf.badgeClass}`}
            >
              <ConfIcon className="w-3.5 h-3.5 shrink-0" />
              {conf.label}
            </span>
          </div>

          {/* Título do serviço + Cliente */}
          <div>
            <h4 className="text-[15px] font-bold text-[var(--nx-text)] leading-snug">
              {serviceLabel}
            </h4>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--nx-muted)]">
              <span className="font-semibold text-[var(--nx-text)]">{appt.customerName}</span>
              {appt.customerPhone && (
                <span className="inline-flex items-center gap-1 tabular-data">
                  <Phone className="w-3 h-3 text-[var(--nx-subtle)]" />
                  {appt.customerPhone}
                </span>
              )}
              {appt.professional?.name && (
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3 h-3 text-[var(--nx-primary)]" />
                  {appt.professional.name}
                </span>
              )}
            </div>
          </div>

          {/* Endereço / Local */}
          {appt.address && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] text-xs text-[var(--nx-text)]">
              <MapPin className="w-3.5 h-3.5 text-[var(--nx-primary)] shrink-0 mt-0.5" />
              <span className="leading-snug">{appt.address}</span>
            </div>
          )}

          {/* Resposta real recebida do cliente no WhatsApp */}
          {appt.confirmationReplyText && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[11.5px] text-[var(--nx-muted)]">
              <MessageSquare className="w-3.5 h-3.5 text-[var(--nx-text)] shrink-0 mt-0.5" />
              <span>
                Resposta no WhatsApp:{' '}
                <strong className="text-[var(--nx-text)]">
                  "{appt.confirmationReplyText}"
                </strong>
              </span>
            </div>
          )}

          {appt.notes && (
            <p className="text-xs text-[var(--nx-muted)] line-clamp-2">{appt.notes}</p>
          )}
        </div>

        {/* Barra de ações padronizada: botão WhatsApp à esquerda + menu 3 pontos à direita */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--nx-border)] bg-[var(--nx-bg)]/70 flex items-center justify-between gap-3">
          <div className="flex items-center min-w-0">
            {agendaFeatures.autoConfirmation && (
              <button
                type="button"
                disabled={isSending || !appt.customerPhone}
                onClick={() => handleSendConfirmation(appt)}
                className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-xl bg-[#0A0A0B] dark:bg-[#D4FF00] text-[#D4FF00] dark:text-[#0A0A0B] text-xs font-bold hover:opacity-90 disabled:opacity-40 transition-opacity active:scale-[0.98] whitespace-nowrap shrink-0"
                title={
                  appt.customerPhone
                    ? 'Enviar mensagem pedindo confirmação (Sim/Não) no WhatsApp'
                    : 'Sem telefone cadastrado'
                }
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSending
                    ? 'Enviando...'
                    : appt.confirmationStatus === 'AWAITING_REPLY'
                    ? 'Reenviar WhatsApp'
                    : 'Confirmar no WhatsApp'}
                </span>
              </button>
            )}
          </div>

          <button
            type="button"
            data-agenda-row-menu
            disabled={isUpdating}
            onClick={(e) => openRowMenu(e, appt)}
            className="w-9 h-9 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:border-[var(--nx-text)]/40 flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
            title="Mais ações"
            aria-label="Mais ações do serviço"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  const statusChipItems = [
    { key: 'ALL' as const, label: 'Todos', count: counts.all, dot: 'bg-zinc-400' },
    { key: 'CONFIRMED' as const, label: 'Confirmados', count: counts.confirmed, dot: 'bg-emerald-500' },
    { key: 'AWAITING_REPLY' as const, label: 'Aguardando', count: counts.awaiting, dot: 'bg-amber-500' },
    { key: 'DECLINED' as const, label: 'Cancelados', count: counts.declined, dot: 'bg-rose-500' },
    { key: 'PENDING_OR_NONE' as const, label: 'Sem resposta', count: counts.pendingOrNone, dot: 'bg-orange-500' }
  ];

  function renderStatusStrip(keyPrefix: string) {
    return statusChipItems.map((pill) => {
      const active = statusFilter === pill.key;
      return (
        <button
          key={`${keyPrefix}-${pill.key}`}
          type="button"
          onClick={() => setStatusFilter(pill.key)}
          className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
            active
              ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
              : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
          }`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${pill.dot}`} />
          <span>{pill.label}</span>
          <span
            className={`inline-flex items-center justify-center h-5 min-w-5 px-1 rounded-full text-[10px] leading-none tabular-data ${
              active
                ? 'bg-white/15 text-current dark:bg-black/15'
                : 'bg-[var(--nx-surface-alt)] text-[var(--nx-muted)]'
            }`}
          >
            {pill.count}
          </span>
        </button>
      );
    });
  }

  return (
    <div className="space-y-5 animate-fade-up" data-testid="agenda-view-tab">
      {/* Cabeçalho principal (compacto, padrão NEO Toolbar) */}
      <div className="nx-spotlight-card px-4 sm:px-5 py-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-[var(--nx-text)]">Agenda & Confirmações</h2>
          </div>

          <div className="flex flex-wrap xl:flex-nowrap items-center justify-start xl:justify-end gap-2 w-full xl:w-auto shrink-0">
            <div className="relative basis-full sm:basis-auto sm:flex-1 xl:flex-none xl:w-60">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar cliente, endereço ou telefone..."
                className="nx-search-input w-full"
              />
            </div>

            <NeoSortButton
              value={calendarScope}
              onChange={(v) => setCalendarScope(v as 'day' | 'upcoming')}
              options={AGENDA_SCOPE_OPTIONS}
              defaultLabel="Filtrar"
              testId="agenda-scope-filter"
              dropdownWidth={236}
            />

            <JellyRadio
              ariaLabel="Modo de visualização da agenda"
              className="h-10 shrink-0"
              size="sm"
              radius={9}
              gap={4}
              value={viewMode}
              onChange={(v) => setViewMode(v as 'calendar' | 'table')}
              items={[
                {
                  value: 'calendar',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5" />
                      Calendário
                    </span>
                  )
                },
                {
                  value: 'table',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <List className="w-3.5 h-3.5" />
                      Tabela
                    </span>
                  )
                }
              ]}
            />

            <button
              type="button"
              onClick={() => onCreateNew(selectedDayKey)}
              className="nx-btn-primary h-10 px-4 text-xs whitespace-nowrap shrink-0"
              data-testid="agenda-new-btn"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Serviço</span>
            </button>
          </div>
        </div>
      </div>

      {/* VISÃO 1: CALENDÁRIO + TIMELINE DO DIA */}
      {viewMode === 'calendar' && (
        <div className="space-y-4">
          {/* Mobile (< md): Chips + Faixa horizontal de dias + Calendário expansível + Lista */}
          <div className="md:hidden space-y-3">
            <div
              data-testid="agenda-mobile-status-strip"
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              {renderStatusStrip('mob-cal')}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-bold text-[var(--nx-text)] truncate">
                  {calendarScope === 'upcoming'
                    ? `Compromissos (${calendarDisplayedAppointments.length})`
                    : `Dia ${selectedDayKey.split('-').reverse().slice(0, 2).join('/')}`}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileCalendarExpanded((v) => !v)}
                    data-testid="mobile-agenda-expand-btn"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[11px] font-semibold text-[var(--nx-text)] active:scale-95 transition-transform whitespace-nowrap"
                  >
                    <CalendarDays className="w-3.5 h-3.5 text-[var(--nx-primary)]" />
                    <span>{mobileCalendarExpanded ? 'Compactar' : 'Expandir mês'}</span>
                    {mobileCalendarExpanded ? (
                      <ChevronUp className="w-3 h-3 text-[var(--nx-muted)]" />
                    ) : (
                      <ChevronDown className="w-3 h-3 text-[var(--nx-muted)]" />
                    )}
                  </button>
                </div>
              </div>

              {mobileCalendarExpanded ? (
                <div
                  className="nx-spotlight-card p-3.5 !rounded-2xl space-y-3"
                  data-testid="mobile-agenda-month-grid"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[var(--nx-text)]">
                      {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1));
                          setSelectedDayKey(todayKey);
                          setCalendarScope('day');
                        }}
                        className="h-8 px-3 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center justify-center active:scale-95"
                      >
                        Hoje
                      </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMonthCursor(
                          new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1)
                        )
                      }
                      className="w-8 h-8 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
                      aria-label="Mês anterior"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setMonthCursor(
                          new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1)
                        )
                      }
                      className="w-8 h-8 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
                      aria-label="Próximo mês"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-y-2 gap-x-1 text-center">
                  {WEEKDAY_SHORT.map((wd) => (
                    <div
                      key={`mob-wd-${wd}`}
                      className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] py-0.5"
                    >
                      {wd}
                    </div>
                  ))}

                  {monthCells.map((cell) => {
                    const dayAppts = byDayMap.get(cell.key) || [];
                    const isSelected = calendarScope === 'day' && selectedDayKey === cell.key;
                    const isToday = cell.key === todayKey;
                    const hasConfirmed = dayAppts.some(
                      (a) => String(a.confirmationStatus || '').toUpperCase() === 'CONFIRMED'
                    );
                    const hasAwaiting = dayAppts.some(
                      (a) => String(a.confirmationStatus || '').toUpperCase() === 'AWAITING_REPLY'
                    );
                    const hasDeclined = dayAppts.some(
                      (a) => String(a.confirmationStatus || '').toUpperCase() === 'DECLINED'
                    );

                    const circleTone = isSelected
                      ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] ring-2 ring-[var(--nx-primary)] font-bold shadow-sm'
                      : dayAppts.length > 0 && cell.inMonth
                      ? hasDeclined
                        ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold'
                        : hasAwaiting
                        ? 'bg-amber-400/25 text-amber-800 dark:text-amber-300 font-bold'
                        : hasConfirmed
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold'
                        : 'bg-sky-500/18 text-sky-700 dark:text-sky-300 font-bold'
                      : cell.inMonth
                      ? isToday
                        ? 'bg-[var(--nx-primary-soft)] text-[var(--nx-text)] border border-[var(--nx-primary)] font-bold'
                        : 'bg-[var(--nx-bg)] text-[var(--nx-text)]'
                      : 'bg-transparent text-[var(--nx-subtle)] opacity-35';

                    return (
                      <button
                        key={`mob-cell-${cell.key}`}
                        type="button"
                        onClick={() => {
                          setSelectedDayKey(cell.key);
                          setCalendarScope('day');
                          if (!cell.inMonth) {
                            setMonthCursor(new Date(cell.date.getFullYear(), cell.date.getMonth(), 1));
                          }
                        }}
                        className="flex flex-col items-center justify-center py-0.5 active:scale-95 transition-transform"
                      >
                        <span
                          className={`w-9 h-9 rounded-full flex items-center justify-center text-xs tabular-data transition-colors relative ${circleTone}`}
                        >
                          {cell.date.getDate()}
                          {dayAppts.length > 0 && !isSelected && (
                            <span className="absolute -bottom-0.5 w-1.5 h-1.5 rounded-full bg-current opacity-85" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-[var(--nx-border)] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[var(--nx-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70" /> Confirmado
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400/80" /> Aguardando
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-sky-500/60" /> Pendente
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500/75" /> Cancelado
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
                {mobileDayStrip.map((d) => {
                  const dayAppts = byDayMap.get(d.key) || [];
                  const isSelected = calendarScope === 'day' && selectedDayKey === d.key;
                  const isToday = d.key === todayKey;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => {
                        setSelectedDayKey(d.key);
                        setCalendarScope('day');
                      }}
                      className={`min-w-[56px] min-h-[66px] px-2 py-2 rounded-2xl border flex flex-col items-center justify-center gap-1 shrink-0 transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
                          : isToday
                          ? 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-primary)]'
                          : 'bg-[var(--nx-surface)] text-[var(--nx-text)] border-[var(--nx-border)]'
                      }`}
                    >
                      <span className="text-[10px] font-semibold uppercase opacity-75">
                        {d.weekday}
                      </span>
                      <span className="text-base font-bold tabular-data leading-none">
                        {d.dayNum}
                      </span>
                      <div className="flex items-center gap-0.5 h-2">
                        {dayAppts.slice(0, 3).map((a) => (
                          <span
                            key={a.id}
                            className={`w-1.5 h-1.5 rounded-full ${
                              getConfirmationMeta(a.confirmationStatus).dotClass
                            }`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
              )}
            </div>

            {/* Lista de serviços no Mobile */}
            {loading && calendarDisplayedAppointments.length === 0 ? (
              <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-muted)]">
                Carregando agenda...
              </div>
            ) : calendarDisplayedAppointments.length === 0 ? (
              <div className="nx-spotlight-card p-8 text-center space-y-3">
                <Calendar className="w-8 h-8 text-[var(--nx-subtle)] mx-auto opacity-60" />
                <div className="text-sm font-bold text-[var(--nx-text)]">
                  {calendarScope === 'day'
                    ? 'Nenhum compromisso neste dia'
                    : 'Nenhum compromisso encontrado'}
                </div>
                <p className="text-xs text-[var(--nx-muted)] max-w-sm mx-auto">
                  {calendarScope === 'day'
                    ? 'Selecione outro dia acima, mude o filtro para "Mostrar todos" ou cadastre um novo serviço.'
                    : 'Adicione um serviço manualmente ou use o comando !agenda no WhatsApp.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {calendarScope === 'day' && appointments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCalendarScope('upcoming')}
                      className="px-4 py-2 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)]"
                    >
                      Mostrar todos ({appointments.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onCreateNew(selectedDayKey)}
                    className="nx-btn-primary px-4 py-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Novo Serviço
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {calendarDisplayedAppointments.map((appt) => renderAppointmentCard(appt))}
              </div>
            )}
          </div>

          {/* Desktop (md+): Card unificado com chips de status no topo e 2 colunas (Agenda | Serviços) */}
          <div className="hidden md:block nx-spotlight-card overflow-hidden">
            <div
              data-testid="agenda-status-strip"
              className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-3 flex-wrap"
            >
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {renderStatusStrip('cal')}
              </div>
            </div>

            <div className="grid grid-cols-12 divide-x divide-[var(--nx-border)] items-stretch">
              {/* Coluna Esquerda: Agenda (Calendário Mensal) */}
              <div className="col-span-5 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                    Agenda
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[var(--nx-text)]">
                    {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1));
                        setSelectedDayKey(todayKey);
                        setCalendarScope('day');
                      }}
                      className="h-8 px-3 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center justify-center hover:border-[var(--nx-primary)]"
                    >
                      Hoje
                    </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMonthCursor(
                        new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1)
                      )
                    }
                    className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center hover:border-[var(--nx-primary)]"
                    aria-label="Mês anterior"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMonthCursor(
                        new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1)
                      )
                    }
                    className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] flex items-center justify-center hover:border-[var(--nx-primary)]"
                    aria-label="Próximo mês"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAY_SHORT.map((wd) => (
                  <div
                    key={wd}
                    className="text-[10.5px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] py-1"
                  >
                    {wd}
                  </div>
                ))}

                {monthCells.map((cell) => {
                  const dayAppts = byDayMap.get(cell.key) || [];
                  const isSelected = calendarScope === 'day' && selectedDayKey === cell.key;
                  const isToday = cell.key === todayKey;

                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => {
                        setSelectedDayKey(cell.key);
                        setCalendarScope('day');
                      }}
                      className={`h-11 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                        isSelected
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] font-bold'
                          : isToday
                          ? 'bg-[var(--nx-primary-soft)] text-[var(--nx-text)] border-[var(--nx-primary)] font-bold'
                          : cell.inMonth
                          ? 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-transparent hover:border-[var(--nx-border-strong)]'
                          : 'bg-transparent text-[var(--nx-subtle)] opacity-45 border-transparent'
                      }`}
                    >
                      <span className="text-xs tabular-data leading-none">
                        {cell.date.getDate()}
                      </span>
                      <div className="flex items-center gap-0.5 h-1.5">
                        {dayAppts.slice(0, 3).map((a) => (
                          <span
                            key={a.id}
                            className={`w-1.5 h-1.5 rounded-full ${
                              getConfirmationMeta(a.confirmationStatus).dotClass
                            }`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Legenda de cores */}
              <div className="pt-3 border-t border-[var(--nx-border)] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[var(--nx-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Confirmado
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Aguardando
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Cancelado
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-zinc-400" />
                  Pendente
                </span>
              </div>
            </div>

            {/* Coluna Direita: Serviços (Lista do dia selecionado ou Todos) */}
            <div className="col-span-7 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                    Serviços
                  </span>
                  <span className="text-[var(--nx-border-strong)]">·</span>
                  <span className="text-xs font-bold text-[var(--nx-text)] truncate">
                    {calendarScope === 'upcoming'
                      ? `Todos os compromissos (${calendarDisplayedAppointments.length})`
                      : `Dia ${selectedDayKey.split('-').reverse().join('/')} (${calendarDisplayedAppointments.length})`}
                  </span>
                </div>
              </div>

              {loading && calendarDisplayedAppointments.length === 0 ? (
                <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-bg)] p-8 text-center text-xs text-[var(--nx-muted)]">
                  Carregando agenda...
                </div>
              ) : calendarDisplayedAppointments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--nx-border-strong)] bg-[var(--nx-bg)] p-10 text-center space-y-3">
                  <Calendar className="w-8 h-8 text-[var(--nx-subtle)] mx-auto opacity-60" />
                  <div className="text-sm font-bold text-[var(--nx-text)]">
                    {calendarScope === 'day'
                      ? 'Nenhum compromisso neste dia'
                      : 'Nenhum compromisso encontrado'}
                  </div>
                  <p className="text-xs text-[var(--nx-muted)] max-w-sm mx-auto">
                    {calendarScope === 'day'
                      ? 'Selecione outro dia na agenda, altere o filtro no topo para "Mostrar todos" ou cadastre um novo serviço.'
                      : 'Adicione um serviço manualmente ou use o comando !agenda no WhatsApp.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {calendarScope === 'day' && appointments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCalendarScope('upcoming')}
                        className="px-4 py-2 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs font-semibold text-[var(--nx-text)]"
                      >
                        Mostrar todos ({appointments.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCreateNew(selectedDayKey)}
                      className="nx-btn-primary px-4 py-2 text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Novo Serviço
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {calendarDisplayedAppointments.map((appt) => renderAppointmentCard(appt))}
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* VISÃO 2: TABELA (Desktop) / LISTA COMPLETA (Mobile) */}
      {viewMode === 'table' && (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {renderStatusStrip('mob-tbl')}
            </div>
            {calendarDisplayedAppointments.length === 0 ? (
              <div className="nx-spotlight-card p-8 text-center text-xs text-[var(--nx-subtle)] space-y-2.5">
                <div>Nenhum compromisso encontrado neste filtro.</div>
                {calendarScope === 'day' && appointments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCalendarScope('upcoming')}
                    className="px-3.5 py-1.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)]"
                  >
                    Mostrar todos ({appointments.length})
                  </button>
                )}
              </div>
            ) : (
              calendarDisplayedAppointments.map((appt) => renderAppointmentCard(appt))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block nx-spotlight-card overflow-hidden">
            <div
              data-testid="agenda-table-status-strip"
              className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-3 flex-wrap"
            >
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {renderStatusStrip('tbl')}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--nx-border)] bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4 font-semibold">Data & Hora</th>
                    <th className="py-3 px-4 font-semibold">Cliente</th>
                    <th className="py-3 px-4 font-semibold">Serviço & Local</th>
                    <th className="py-3 px-4 font-semibold">Confirmação WhatsApp</th>
                    <th className="py-3 px-4 font-semibold">Origem</th>
                    <th className="py-3 px-4 font-semibold text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nx-border)]">
                  {calendarDisplayedAppointments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-[var(--nx-subtle)] space-y-2.5">
                        <div>Nenhum compromisso encontrado neste filtro.</div>
                        {calendarScope === 'day' && appointments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCalendarScope('upcoming')}
                            className="px-3.5 py-1.5 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-xs font-semibold text-[var(--nx-text)]"
                          >
                            Mostrar todos ({appointments.length})
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    calendarDisplayedAppointments.map((appt) => {
                      const conf = getConfirmationMeta(appt.confirmationStatus);
                      const ConfIcon = conf.Icon;
                      const duration = Number(
                        appt.agreedDuration || appt.service?.durationMinutes || 60
                      );
                      const serviceLabel = appt.title || appt.service?.name || 'Serviço agendado';
                      const isSending = sendingConfId === appt.id;

                      return (
                        <tr
                          key={appt.id}
                          className="hover:bg-[var(--nx-surface-alt)]/50 transition-colors"
                        >
                          <td className="py-3.5 px-4 whitespace-nowrap tabular-data">
                            <div className="font-bold text-[var(--nx-text)]">
                              {formatDateShort(appt.scheduledAt)} · {formatTime(appt.scheduledAt)}
                            </div>
                            <div className="text-[11px] text-[var(--nx-subtle)]">
                              {duration} min
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[var(--nx-text)]">
                              {appt.customerName}
                            </div>
                            <div className="text-[11px] text-[var(--nx-muted)] tabular-data">
                              {appt.customerPhone || 'Sem telefone'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 max-w-[260px]">
                            <div className="font-semibold text-[var(--nx-text)] truncate">
                              {serviceLabel}
                            </div>
                            {appt.address && (
                              <div className="text-[11px] text-[var(--nx-muted)] truncate flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 shrink-0" />
                                {appt.address}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${conf.badgeClass}`}
                              >
                                <ConfIcon className="w-3 h-3" />
                                {conf.label}
                              </span>
                              {appt.confirmationReplyText && (
                                <div className="text-[11px] text-[var(--nx-muted)] truncate max-w-[190px]">
                                  "{appt.confirmationReplyText}"
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-[var(--nx-muted)]">
                            {getSourceLabel(appt.source)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {agendaFeatures.autoConfirmation && (
                                <button
                                  type="button"
                                  disabled={isSending || !appt.customerPhone}
                                  onClick={() => handleSendConfirmation(appt)}
                                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[#0A0A0B] dark:bg-[#D4FF00] text-[#D4FF00] dark:text-[#0A0A0B] text-[11px] font-bold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                                  title="Enviar confirmação no WhatsApp"
                                >
                                  <Send className="w-3 h-3 shrink-0" />
                                  {isSending ? 'Enviando...' : 'Enviar no WhatsApp'}
                                </button>
                              )}
                              <button
                                type="button"
                                data-agenda-row-menu
                                onClick={(e) => openRowMenu(e, appt)}
                                className="w-8 h-8 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center justify-center"
                                title="Mais ações"
                                aria-label="Mais ações"
                              >
                                <MoreVertical className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Menu 3 pontinhos portado (padrão Cobranças) */}
      {rowMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-agenda-row-menu
            style={{ top: rowMenu.y, left: rowMenu.x }}
            className="fixed z-[160] w-48 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 text-xs animate-fade-up"
          >
            <button
              type="button"
              onClick={() => {
                const target = rowMenu.appt;
                setRowMenu(null);
                onEdit(target);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2 font-medium"
            >
              <Edit3 className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              Editar
            </button>
            <button
              type="button"
              disabled={updatingStatusId === rowMenu.appt.id}
              onClick={() => {
                const target = rowMenu.appt;
                setRowMenu(null);
                handleQuickConfirmationStatus(target, 'CONFIRMED');
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 flex items-center gap-2 font-medium disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Confirmar
            </button>
            <button
              type="button"
              disabled={updatingStatusId === rowMenu.appt.id}
              onClick={() => {
                const target = rowMenu.appt;
                setRowMenu(null);
                handleQuickConfirmationStatus(target, 'DECLINED');
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 font-medium disabled:opacity-40"
            >
              <XCircle className="w-3.5 h-3.5" />
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                const target = rowMenu.appt;
                setRowMenu(null);
                onVoucher(target);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2 font-medium"
            >
              <FileText className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
              Comprovante
            </button>
            <div className="my-1 border-t border-[var(--nx-border)]" />
            <button
              type="button"
              onClick={() => {
                const target = rowMenu.appt;
                setRowMenu(null);
                onDelete(target);
              }}
              className="w-full px-2.5 py-2 rounded-lg text-left text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-2 font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Excluir
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AgendaViewTab;
