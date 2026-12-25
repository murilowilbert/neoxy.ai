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
  Check,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Edit3,
  Trash2,
  FileText,
  Mail,
  MoreVertical,
  Users,
  List,
  CalendarDays,
  Columns3,
  MessageSquare,
  Phone,
  ExternalLink,
  CalendarOff,
  Maximize2,
  Minimize2
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import JellyRadio from '../reactbits/JellyRadio';
import { NeoSortButton, AGENDA_SCOPE_OPTIONS } from '../NeoToolbarControls';
import { SmoothHeightContainer } from '../SmoothHeightContainer';
import AgendaWeekView from './AgendaWeekView';

const WhatsAppLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 32 32" className={`${className} shrink-0`} fill="currentColor" aria-hidden="true">
    <path d="M16.002 3C8.832 3 3 8.832 3 16.002c0 2.295.6 4.534 1.74 6.508L3 29l6.68-1.712A12.95 12.95 0 0 0 16.002 29C23.17 29 29 23.17 29 16.002 29 8.832 23.17 3 16.002 3Zm0 23.62c-1.99 0-3.938-.535-5.635-1.547l-.404-.24-3.964 1.016 1.058-3.864-.263-.42a10.56 10.56 0 0 1-1.622-5.563c0-5.862 4.77-10.632 10.63-10.632 2.84 0 5.51 1.106 7.518 3.114a10.563 10.563 0 0 1 3.112 7.518c0 5.86-4.77 10.618-10.43 10.618Zm5.83-7.95c-.32-.16-1.89-.932-2.182-1.04-.293-.106-.506-.16-.72.16-.212.32-.824 1.04-1.01 1.253-.186.214-.373.24-.692.08-.32-.16-1.35-.498-2.572-1.588-.95-.847-1.592-1.894-1.778-2.214-.187-.32-.02-.493.14-.652.144-.143.32-.373.48-.56.16-.186.213-.32.32-.533.106-.214.053-.4-.027-.56-.08-.16-.72-1.733-.986-2.373-.26-.623-.523-.538-.72-.548l-.613-.01c-.213 0-.56.08-.853.4-.293.32-1.12 1.093-1.12 2.666 0 1.572 1.146 3.092 1.306 3.306.16.213 2.256 3.445 5.465 4.83.763.33 1.36.526 1.825.674.766.244 1.464.21 2.015.127.615-.092 1.89-.773 2.156-1.52.266-.746.266-1.386.186-1.52-.08-.133-.293-.213-.613-.373Z" />
  </svg>
);

export interface AgendaFeaturesConfig {
  manualAgenda: boolean;
  autoConfirmation: boolean;
  clientSelfBooking: boolean;
  whatsappCommand: boolean;
  confirmationLeadHours: number;
  almostFullThresholdPct?: number;
}

export interface DayAvailabilityMeta {
  date: string;
  isOpen: boolean;
  status: 'available' | 'almost_full' | 'full' | 'closed';
  statusLabel: string;
  occupancyPct: number;
  isHoliday: boolean;
  holidayName?: string | null;
  isSpecialHours: boolean;
  specialHoursReason?: string | null;
  reason?: string | null;
  periods: Array<{ open: string; close: string }>;
  availableCount: number;
  busyCount: number;
  bookedMinutes: number;
  totalCapacityMinutes: number;
  nextFreeTime?: string | null;
  byProfessional?: Array<{
    id: string;
    name: string;
    occupancyPct: number;
    status: 'available' | 'almost_full' | 'full' | 'closed';
    statusLabel: string;
  }>;
}

interface MonthAvailabilityResponse {
  month: string;
  durationMinutes: number;
  almostFullThresholdPct: number;
  activeProfessionalsCount: number;
  professionals?: Array<{ id: string; name: string }>;
  days: Record<string, DayAvailabilityMeta>;
  holidays: Array<{
    date: string;
    dateBr: string;
    name: string;
    isHoliday: boolean;
    isSpecialHours: boolean;
    isOpen: boolean;
    periods: Array<{ open: string; close: string }>;
  }>;
}

export interface AgendaAppointmentItem {
  id: string;
  title?: string | null;
  address?: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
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

function formatPhoneBrDisplay(raw?: string | null): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  let digits = str.replace(/\D/g, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return str;
}

function buildWhatsAppUrl(raw?: string | null): string | null {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const normalized = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

function shortenFullName(raw?: string | null): string {
  const parts = String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(' ');
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

function parseAppointmentAudit(appt: AgendaAppointmentItem) {
  const rawNotes = String(appt.notes || '').trim();
  const segments = rawNotes
    ? rawNotes
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const auditPattern = /^(?:criado|alterado|atualizado|agendado|cancelado)\s+via\s+/i;
  const auditSegments = segments.filter((s) => auditPattern.test(s));
  const customSegments = segments.filter((s) => !auditPattern.test(s));

  const src = String(appt.source || 'PANEL').toUpperCase();
  const originLabel =
    src === 'WHATSAPP_CMD' || src === 'WHATSAPP_BOT' || /via\s+whatsapp/i.test(rawNotes)
      ? 'Via WhatsApp'
      : 'Via Painel';

  let authorShort = '';
  for (const seg of auditSegments) {
    const match = seg.match(/\bpor\s+(.+)$/i);
    if (match && match[1]) {
      const cleaned = match[1].replace(/[.\s]+$/, '').trim();
      if (cleaned) {
        authorShort = shortenFullName(cleaned);
        break;
      }
    }
  }

  const summary = authorShort ? `${originLabel} · ${authorShort}` : originLabel;
  const fullAudit = auditSegments.length > 0 ? auditSegments.join(' | ') : summary;
  const customNotes = customSegments.join(' · ');

  return { summary, fullAudit, customNotes };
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
        'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
    };
  }
  if (s === 'AWAITING_REPLY') {
    return {
      key: 'AWAITING_REPLY',
      label: 'Aguardando resposta',
      shortLabel: 'Aguardando',
      dotClass: 'bg-amber-500',
      badgeClass:
        'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25'
    };
  }
  if (s === 'DECLINED') {
    return {
      key: 'DECLINED',
      label: 'Cancelado',
      shortLabel: 'Cancelado',
      dotClass: 'bg-rose-500',
      badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25'
    };
  }
  if (s === 'NO_RESPONSE') {
    return {
      key: 'NO_RESPONSE',
      label: 'Sem resposta',
      shortLabel: 'Sem resposta',
      dotClass: 'bg-orange-500',
      badgeClass:
        'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25'
    };
  }
  return {
    key: 'PENDING',
    label: 'Aguardando envio',
    shortLabel: 'Pendente',
    dotClass: 'bg-amber-400',
    badgeClass:
      'bg-amber-50/70 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/25'
  };
}

function getSourceLabel(source?: string | null) {
  const s = String(source || 'PANEL').toUpperCase();
  if (s === 'WHATSAPP_CMD') return 'WhatsApp';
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

  const [viewMode, setViewMode] = useState<'calendar' | 'week' | 'table'>('calendar');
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
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const [monthStatus, setMonthStatus] = useState<MonthAvailabilityResponse | null>(null);
  const [selectedProfId, setSelectedProfId] = useState<string>('ALL');
  const [rowMenu, setRowMenu] = useState<{
    appt: AgendaAppointmentItem;
    x: number;
    y: number;
    showSendSub?: boolean;
  } | null>(null);

  const monthKey = useMemo(
    () => `${monthCursor.getFullYear()}-${String(monthCursor.getMonth() + 1).padStart(2, '0')}`,
    [monthCursor]
  );

  // Busca ocupação, status (disponível/quase cheio/cheio/fechado) e feriados do mês
  useEffect(() => {
    let active = true;
    if (!tenantSlug) return;
    const profQuery =
      selectedProfId !== 'ALL' ? `&professionalId=${encodeURIComponent(selectedProfId)}` : '';
    apiFetch(`/api/tenants/${tenantSlug}/agenda/month-status?month=${monthKey}${profQuery}`)
      .then((res) => {
        if (!active || !res?.days) return;
        setMonthStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tenantSlug, monthKey, selectedProfId, appointments, agendaFeatures.almostFullThresholdPct]);

  const availableProfessionals = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of monthStatus?.professionals || []) {
      if (p?.id && p?.name) map.set(p.id, p.name);
    }
    for (const a of appointments) {
      if (a.professional?.id && a.professional?.name) {
        map.set(a.professional.id, a.professional.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [monthStatus?.professionals, appointments]);

  const profFilterOptions = useMemo(
    () => [
      { key: 'ALL', label: 'Toda equipe', icon: Users },
      ...availableProfessionals.map((p) => ({
        key: p.id,
        label: p.name,
        icon: Users
      }))
    ],
    [availableProfessionals]
  );

  const selectedDayMeta = monthStatus?.days?.[selectedDayKey] || null;
  const activeThreshold =
    monthStatus?.almostFullThresholdPct ?? (Number(agendaFeatures.almostFullThresholdPct) || 80);

  function buildByProfTooltipSuffix(meta?: DayAvailabilityMeta | null): string {
    if (
      selectedProfId !== 'ALL' ||
      !meta?.byProfessional ||
      meta.byProfessional.length <= 1
    ) {
      return '';
    }
    const parts = meta.byProfessional.map((p) => {
      const tag =
        p.status === 'full'
          ? 'Cheio'
          : p.status === 'almost_full'
          ? 'Quase cheio'
          : 'Livre';
      return `${p.name}: ${p.occupancyPct}% (${tag})`;
    });
    return ` · Equipes: ${parts.join(' | ')}`;
  }

  function getDayStatusBadge(meta?: DayAvailabilityMeta | null) {
    if (!meta) return null;
    if (meta.status === 'closed') {
      return {
        label: 'Fechado',
        barClass: 'bg-neutral-400/70',
        badgeClass:
          'bg-neutral-200/80 text-neutral-600 dark:bg-neutral-800/80 dark:text-neutral-300 border-neutral-300/70 dark:border-neutral-700/70',
        tooltip: meta.holidayName
          ? `Fechado — Feriado: ${meta.holidayName}`
          : meta.reason || 'Estabelecimento fechado nesta data'
      };
    }
    const profSuffix = buildByProfTooltipSuffix(meta);
    if (meta.status === 'full') {
      return {
        label: `Cheio (${meta.occupancyPct}%)`,
        barClass: 'bg-rose-500',
        badgeClass:
          'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
        tooltip: `Agenda cheia (${meta.occupancyPct}% ocupada — nenhum horário livre para 60 min).${profSuffix}`
      };
    }
    if (meta.status === 'almost_full') {
      return {
        label: `Quase cheio (${meta.occupancyPct}%)`,
        barClass: 'bg-amber-500',
        badgeClass:
          'bg-amber-500/14 text-amber-800 dark:text-amber-300 border-amber-500/35',
        tooltip: `Quase cheio (${meta.occupancyPct}% ocupada, limite ${activeThreshold}%). ${meta.availableCount} horário(s) livre(s) para 60 min.${profSuffix}`
      };
    }
    return {
      label: `Disponível (${meta.occupancyPct}%)`,
      barClass: 'bg-emerald-500',
      badgeClass:
        'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      tooltip: `Disponível (${meta.occupancyPct}% ocupada). ${meta.availableCount} horário(s) livre(s) para 60 min.${profSuffix}`
    };
  }

  function handleCopyPhone(apptId: string, rawPhone: string) {
    const formatted = formatPhoneBrDisplay(rawPhone);
    if (!formatted) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(formatted).catch(() => {});
    }
    setCopiedPhoneId(apptId);
    window.setTimeout(() => {
      setCopiedPhoneId((prev) => (prev === apptId ? null : prev));
    }, 2000);
  }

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
    const menuWidth = 220;
    const menuHeight = 290;
    const x = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
    const y = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 8));
    setRowMenu((prev) => (prev?.appt.id === appt.id ? null : { appt, x, y, showSendSub: false }));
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
        if (selectedProfId !== 'ALL' && a.professional?.id !== selectedProfId) return false;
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
  }, [appointments, statusFilter, search, selectedProfId]);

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

  async function handleSendConfirmationEmail(appt: AgendaAppointmentItem) {
    const email = String(appt.customerEmail || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      onNotify('Cadastre o e-mail deste cliente em Pessoas → Clientes para enviar por e-mail.');
      return;
    }
    setSendingConfId(appt.id);
    try {
      const res = await apiFetch(
        `/api/tenants/${tenantSlug}/appointments/${appt.id}/send-email`,
        { method: 'POST', timeoutMs: 25000 }
      );
      await onRefresh();
      onNotify(`Confirmação enviada por e-mail para ${res.email}.`);
    } catch (err: any) {
      onNotify(err.message || 'Erro ao enviar confirmação por e-mail.');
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
    const duration = Number(appt.agreedDuration || appt.service?.durationMinutes || 60);
    const serviceLabel = appt.title || appt.service?.name || 'Serviço agendado';
    const formattedPhone = formatPhoneBrDisplay(appt.customerPhone);
    const waUrl = buildWhatsAppUrl(appt.customerPhone);
    const audit = parseAppointmentAudit(appt);
    const isSending = sendingConfId === appt.id;
    const isUpdating = updatingStatusId === appt.id;
    const isPhoneCopied = copiedPhoneId === appt.id;

    return (
      <div
        key={appt.id}
        data-testid={`agenda-card-${appt.id}`}
        className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[var(--nx-surface)] overflow-hidden flex flex-col justify-between transition-colors hover:border-neutral-300 dark:hover:border-neutral-700"
      >
        <div className="p-4 sm:p-5 space-y-3">
          {/* Topo: Data/Hora limpa à esquerda + Badge única de status à direita */}
          <div className="flex items-center justify-between gap-2.5 flex-wrap">
            <div className="inline-flex items-center gap-1.5 text-sm tabular-data min-w-0">
              <Clock className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
              <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                {formatDateShort(appt.scheduledAt)} · {formatTime(appt.scheduledAt)}
              </span>
              <span className="text-xs font-normal text-neutral-400 dark:text-neutral-500">
                ({duration}m)
              </span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11px] font-medium leading-none border shrink-0 ${conf.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${conf.dotClass}`} />
              <span className="leading-none">{conf.label}</span>
            </span>
          </div>

          {/* Corpo: Serviço (Nível 1), Cliente/Telefone e Endereço (Nível 2) */}
          <div className="space-y-1.5">
            <h4 className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-100 leading-snug">
              {serviceLabel}
            </h4>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-neutral-600 dark:text-neutral-400">
              <span className="font-medium text-neutral-600 dark:text-neutral-400">
                {appt.customerName}
              </span>

              {formattedPhone && (
                <span className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    data-testid={`agenda-copy-phone-${appt.id}`}
                    onClick={() => handleCopyPhone(appt.id, appt.customerPhone)}
                    data-tooltip={isPhoneCopied ? 'Número copiado!' : 'Clique para copiar o telefone'}
                    className="inline-flex items-center gap-1.5 text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors tabular-data rounded-md py-0.5"
                  >
                    {isPhoneCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          Copiado
                        </span>
                      </>
                    ) : (
                      <>
                        <Phone className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
                        <span>{formattedPhone}</span>
                      </>
                    )}
                  </button>

                  {waUrl && (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-tooltip="Abrir conversa no WhatsApp"
                      aria-label={`Abrir WhatsApp de ${appt.customerName}`}
                      className="inline-flex items-center justify-center w-6 h-6 rounded-md text-neutral-400 dark:text-neutral-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </span>
              )}

              {appt.professional?.name && (
                <span className="inline-flex items-center gap-1 text-sm text-neutral-600 dark:text-neutral-400">
                  <Users className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
                  <span>{appt.professional.name}</span>
                </span>
              )}
            </div>

            {appt.address && (
              <div className="flex items-start gap-1.5 text-sm text-neutral-600 dark:text-neutral-400 pt-0.5">
                <MapPin className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0 mt-1" />
                <span className="leading-snug">{appt.address}</span>
              </div>
            )}
          </div>

          {/* Resposta real recebida do cliente no WhatsApp */}
          {appt.confirmationReplyText && (
            <div className="flex items-start gap-2 pl-2.5 border-l-2 border-neutral-200 dark:border-neutral-700 text-xs text-neutral-600 dark:text-neutral-400">
              <MessageSquare className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0 mt-0.5" />
              <span className="leading-snug">
                Resposta no WhatsApp:{' '}
                <strong className="font-medium text-neutral-900 dark:text-neutral-100">
                  "{appt.confirmationReplyText}"
                </strong>
              </span>
            </div>
          )}

          {audit.customNotes && (
            <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2">
              {audit.customNotes}
            </p>
          )}
        </div>

        {/* Rodapé minimalista: Origem/auditoria à esquerda (Nível 3 + tooltip) + Ações agrupadas à direita */}
        <div className="px-4 sm:px-5 py-3 border-t border-neutral-200/80 dark:border-neutral-800/80 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="min-w-0 max-w-full">
            <span
              data-testid={`agenda-audit-${appt.id}`}
              data-tooltip={audit.fullAudit}
              className="inline-block max-w-full truncate text-xs text-neutral-400 dark:text-neutral-500 cursor-default hover:text-neutral-600 dark:hover:text-neutral-300 transition-colors"
            >
              {audit.summary}
            </span>
          </div>

          <div className="ml-auto flex items-center justify-end gap-1.5 max-w-full">
            {agendaFeatures.autoConfirmation && (
              <button
                type="button"
                disabled={isSending || !appt.customerPhone}
                onClick={() => handleSendConfirmation(appt)}
                className="inline-flex items-center justify-center gap-2 h-9 px-3 sm:px-3.5 rounded-lg bg-[#0A0A0B] dark:bg-[#D4FF00] text-[#D4FF00] dark:text-[#0A0A0B] text-xs font-semibold hover:opacity-90 disabled:opacity-40 transition-opacity active:scale-[0.98] whitespace-nowrap min-w-0"
                title={
                  appt.customerPhone
                    ? 'Enviar mensagem pedindo confirmação (Sim/Não) no WhatsApp'
                    : 'Sem telefone cadastrado'
                }
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isSending
                    ? 'Enviando...'
                    : appt.confirmationStatus === 'AWAITING_REPLY'
                    ? 'Reenviar WhatsApp'
                    : 'Confirmar no WhatsApp'}
                </span>
              </button>
            )}

            <button
              type="button"
              data-agenda-row-menu
              data-testid={`agenda-more-btn-${appt.id}`}
              disabled={isUpdating}
              onClick={(e) => openRowMenu(e, appt)}
              className="h-9 w-9 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center transition-colors shrink-0 disabled:opacity-40"
              title="Mais ações"
              aria-label="Mais ações do serviço"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statusChipItems = [
    {
      key: 'ALL' as const,
      label: 'Todos',
      count: counts.all,
      dot: 'bg-zinc-400',
      tooltip: 'Total de compromissos registrados na agenda (todos os status).'
    },
    {
      key: 'CONFIRMED' as const,
      label: 'Confirmados',
      count: counts.confirmed,
      dot: 'bg-emerald-500',
      tooltip: 'Compromissos confirmados pelo cliente no WhatsApp ou manualmente pela equipe.'
    },
    {
      key: 'AWAITING_REPLY' as const,
      label: 'Aguardando',
      count: counts.awaiting,
      dot: 'bg-amber-500',
      tooltip: 'Pedido de confirmação enviado no WhatsApp aguardando resposta Sim/Não do cliente.'
    },
    {
      key: 'DECLINED' as const,
      label: 'Cancelados',
      count: counts.declined,
      dot: 'bg-rose-500',
      tooltip: 'Compromissos cancelados ou desconfirmados. Os horários já foram liberados na agenda.'
    },
    {
      key: 'PENDING_OR_NONE' as const,
      label: 'Sem resposta',
      count: counts.pendingOrNone,
      dot: 'bg-orange-500',
      tooltip: 'Compromissos ainda sem envio de confirmação ou que não tiveram retorno no prazo.'
    }
  ];

  function renderStatusStrip(keyPrefix: string) {
    return statusChipItems.map((pill) => {
      const active = statusFilter === pill.key;
      return (
        <button
          key={`${keyPrefix}-${pill.key}`}
          type="button"
          data-tooltip={pill.tooltip}
          onClick={() => setStatusFilter(pill.key)}
          className={`inline-flex items-center gap-2 pl-[calc(0.75rem-1px)] pr-[calc(0.375rem-1px)] h-8 rounded-full text-xs font-semibold whitespace-nowrap border transition-all shrink-0 ${
            active
              ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] shadow-sm'
              : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)] hover:text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
          }`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${pill.dot}`} />
          <span className="leading-none">{pill.label}</span>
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
          <div className="min-w-0 flex items-center gap-2.5">
            <Calendar className="w-5 h-5 text-[var(--nx-text)] shrink-0" />
            <h2 className="text-lg font-bold text-[var(--nx-text)]">Agenda</h2>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center justify-start xl:justify-end gap-2 w-full xl:w-auto shrink-0">
            <div className="relative w-full sm:flex-1 xl:flex-none xl:w-56">
              <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar cliente, endereço ou telefone..."
                className="nx-search-input w-full"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <NeoSortButton
                value={calendarScope}
                onChange={(v) => setCalendarScope(v as 'day' | 'upcoming')}
                options={AGENDA_SCOPE_OPTIONS}
                defaultLabel="Filtrar"
                testId="agenda-scope-filter"
                dropdownWidth={236}
                className="flex-1 sm:flex-none justify-center"
              />

              {availableProfessionals.length > 1 && (
                <NeoSortButton
                  value={selectedProfId}
                  onChange={setSelectedProfId}
                  options={profFilterOptions}
                  defaultLabel="Toda equipe"
                  defaultIcon={Users}
                  resetKey={selectedProfId === 'ALL' ? 0 : 1}
                  testId="agenda-prof-filter"
                  dropdownWidth={248}
                  className="flex-1 sm:flex-none justify-center max-w-[190px]"
                />
              )}
            </div>

            <JellyRadio
              ariaLabel="Modo de visualização da agenda"
              variant="segmented"
              activeLabelOnly
              className="h-10 w-full sm:w-[206px] shrink-0"
              size="sm"
              value={viewMode}
              onChange={(v) => setViewMode(v as 'calendar' | 'week' | 'table')}
              items={[
                {
                  value: 'calendar',
                  icon: <CalendarDays className="w-4 h-4 shrink-0" />,
                  label: 'Calendário',
                  title: 'Calendário'
                },
                {
                  value: 'week',
                  icon: <Columns3 className="w-4 h-4 shrink-0" />,
                  label: 'Semana',
                  title: 'Semana'
                },
                {
                  value: 'table',
                  icon: <List className="w-4 h-4 shrink-0" />,
                  label: 'Tabela',
                  title: 'Tabela'
                }
              ]}
            />

            <button
              type="button"
              onClick={() => onCreateNew(selectedDayKey)}
              className="nx-btn-primary h-10 pl-3.5 pr-[18px] text-xs leading-none whitespace-nowrap w-full sm:w-auto justify-center shrink-0"
              data-testid="agenda-new-btn"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="leading-none">Novo Serviço</span>
            </button>
          </div>
        </div>
      </div>

      {/* VISÃO 1: CALENDÁRIO + TIMELINE DO DIA */}
      {viewMode === 'calendar' && (
        <div className="space-y-4">
          {/* Mobile (< md): Chips + Faixa horizontal de dias + Calendário expansível + Lista */}
          <div className="md:hidden space-y-3">
            <div className="relative -mx-1" data-testid="agenda-mobile-status-strip">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-5 z-10 bg-gradient-to-r from-[var(--nx-bg)] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-bg)] to-transparent"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-2 py-0.5">
                {renderStatusStrip('mob-cal')}
              </div>
            </div>

            <div
              data-testid="mobile-agenda-calendar-card"
              className="nx-spotlight-card !rounded-2xl p-3.5 space-y-2.5 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-xs font-bold text-[var(--nx-text)] truncate"
                    data-tooltip={
                      calendarScope === 'upcoming'
                        ? 'Mostrando todos os compromissos futuros e recentes filtrados.'
                        : 'Mostrando compromissos agendados para o dia selecionado.'
                    }
                  >
                    {calendarScope === 'upcoming'
                      ? `Compromissos (${calendarDisplayedAppointments.length})`
                      : `Dia ${selectedDayKey.split('-').reverse().slice(0, 2).join('/')}`}
                  </span>
                  {calendarScope === 'day' && selectedDayMeta && (() => {
                    const badge = getDayStatusBadge(selectedDayMeta);
                    if (!badge) return null;
                    return (
                      <span
                        data-tooltip={badge.tooltip}
                        className={`inline-flex items-center gap-1 h-5 px-2 rounded-full text-[10px] font-semibold border shrink-0 ${badge.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.barClass}`} />
                        {badge.label}
                      </span>
                    );
                  })()}
                </div>
                <button
                  type="button"
                  onClick={() => setMobileCalendarExpanded((v) => !v)}
                  data-testid="mobile-agenda-expand-btn"
                  aria-label={mobileCalendarExpanded ? 'Recolher calendário do mês' : 'Expandir calendário do mês'}
                  aria-expanded={mobileCalendarExpanded}
                  title={mobileCalendarExpanded ? 'Recolher mês' : 'Expandir mês'}
                  className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] active:scale-95 transition-colors shrink-0"
                >
                  {mobileCalendarExpanded ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>

              <SmoothHeightContainer durationMs={240}>
                {mobileCalendarExpanded ? (
                  <div
                    className="pt-2.5 border-t border-[var(--nx-border)] space-y-3"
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
                          className="h-8 px-3 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center justify-center active:scale-95"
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
                          className="w-8 h-8 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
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
                          className="w-8 h-8 rounded-full border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-text)] flex items-center justify-center active:scale-95"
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
                        const dayMeta = monthStatus?.days?.[cell.key] || null;
                        const statusBadge = getDayStatusBadge(dayMeta);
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
                          : dayMeta?.status === 'closed' && cell.inMonth
                          ? 'bg-neutral-200/80 dark:bg-neutral-800/80 text-neutral-500 dark:text-neutral-400 font-medium'
                          : dayMeta?.status === 'full' && cell.inMonth
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 font-bold'
                          : dayMeta?.status === 'almost_full' && cell.inMonth
                          ? 'bg-amber-400/25 text-amber-800 dark:text-amber-300 font-bold'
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
                            data-tooltip={statusBadge?.tooltip}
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
                  <div className="relative -mx-3.5" data-fade-edges="true">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-7 z-10 bg-gradient-to-r from-[var(--nx-surface)] via-[var(--nx-surface)]/80 to-transparent"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 w-9 z-10 bg-gradient-to-l from-[var(--nx-surface)] via-[var(--nx-surface)]/85 to-transparent"
                    />
                    <div
                      data-testid="mobile-agenda-day-strip"
                      className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3.5 py-0.5"
                    >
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
                                ? 'bg-[var(--nx-primary-soft)] text-[var(--nx-text)] border-[var(--nx-primary)]'
                                : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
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
                  </div>
                )}
              </SmoothHeightContainer>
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

          {/* Desktop (md+): Card unificado com chips de status no topo e 2 colunas (Agenda fixa | Serviços com scroll interno) */}
          <div className="hidden md:flex md:flex-col nx-spotlight-card overflow-hidden md:h-[calc(100dvh-152px)] md:min-h-[540px] md:max-h-[650px]">
            <div
              data-testid="agenda-status-strip"
              className="px-4 py-3 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex items-center justify-between gap-3 flex-wrap shrink-0"
            >
              <div className="relative -mx-2 min-w-0 flex-1 max-w-full">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-2.5 z-10 bg-gradient-to-r from-[var(--nx-surface)] to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-surface)] to-transparent"
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pl-2.5 pr-6 py-0.5">
                  {renderStatusStrip('cal')}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-12 divide-x divide-[var(--nx-border)] flex-1 min-h-0">
              {/* Coluna Esquerda: Agenda (Calendário Mensal) */}
              <div className="col-span-5 p-5 space-y-4 overflow-y-auto nx-card-scroll">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                    Agenda
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[var(--nx-text)]">
                    {MONTH_NAMES[monthCursor.getMonth()]} {monthCursor.getFullYear()}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMonthCursor(new Date(today.getFullYear(), today.getMonth(), 1));
                        setSelectedDayKey(todayKey);
                        setCalendarScope('day');
                      }}
                      className="h-8 px-2.5 rounded-lg border-0 bg-transparent text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-alt)] transition-colors"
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
                    className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center transition-colors"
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
                    className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center transition-colors"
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
                  const dayMeta = monthStatus?.days?.[cell.key] || null;
                  const statusBadge = getDayStatusBadge(dayMeta);
                  const isSelected = calendarScope === 'day' && selectedDayKey === cell.key;
                  const isToday = cell.key === todayKey;
                  const cellTooltip = dayMeta
                    ? `${cell.key.split('-').reverse().slice(0, 2).join('/')} · ${statusBadge?.tooltip || ''}${
                        dayMeta.isHoliday && dayMeta.holidayName ? ` · Feriado: ${dayMeta.holidayName}` : ''
                      }${dayMeta.isSpecialHours ? ` · Horário especial (${dayMeta.specialHoursReason || 'Exceção'})` : ''}`
                    : undefined;

                  return (
                    <button
                      key={cell.key}
                      type="button"
                      data-tooltip={cellTooltip}
                      onClick={() => {
                        setSelectedDayKey(cell.key);
                        setCalendarScope('day');
                      }}
                      className={`h-12 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all relative overflow-hidden ${
                        isSelected
                          ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B] dark:border-[#D4FF00] font-bold'
                          : isToday
                          ? 'bg-[var(--nx-primary-soft)] text-[var(--nx-text)] border-[var(--nx-primary)] font-bold'
                          : !cell.inMonth
                          ? 'bg-transparent text-[var(--nx-subtle)] opacity-40 border-transparent'
                          : dayMeta?.status === 'closed'
                          ? 'bg-neutral-100/90 dark:bg-neutral-900/60 text-neutral-400 dark:text-neutral-500 border-transparent hover:border-[var(--nx-border-strong)]'
                          : dayMeta?.status === 'full'
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25 hover:border-rose-500/50'
                          : dayMeta?.status === 'almost_full'
                          ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30 hover:border-amber-500/55'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-transparent hover:border-[var(--nx-border-strong)]'
                      }`}
                    >
                      <span className="text-xs tabular-data leading-none flex items-center gap-0.5">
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
                      {cell.inMonth && dayMeta && statusBadge && (
                        <span
                          aria-hidden="true"
                          className={`w-5 h-[3px] rounded-full ${statusBadge.barClass} ${
                            isSelected ? 'opacity-80' : 'opacity-70'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legenda de Ocupação */}
              <div className="pt-3 border-t border-[var(--nx-border)] space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-[var(--nx-muted)]">
                  <span className="inline-flex items-center gap-1.5" data-tooltip="Dia aberto com capacidade livre abaixo do limite configurado.">
                    <span className="w-2.5 h-1.5 rounded-full bg-emerald-500" />
                    Disponível
                  </span>
                  <span className="inline-flex items-center gap-1.5" data-tooltip={`Dia com ocupação igual ou superior a ${activeThreshold}% (ajustável em Configurações > Dados Comerciais).`}>
                    <span className="w-2.5 h-1.5 rounded-full bg-amber-500" />
                    Quase cheio
                  </span>
                  <span className="inline-flex items-center gap-1.5" data-tooltip="Dia sem horários livres que comportem a duração padrão (60 min).">
                    <span className="w-2.5 h-1.5 rounded-full bg-rose-500" />
                    Cheio
                  </span>
                  <span className="inline-flex items-center gap-1.5" data-tooltip="Dia fechado por expediente semanal, feriado ou exceção cadastrada.">
                    <span className="w-2.5 h-1.5 rounded-full bg-neutral-400/80" />
                    Fechado
                  </span>
                </div>

                {monthStatus?.holidays && monthStatus.holidays.length > 0 && (
                  <div className="pt-2 border-t border-[var(--nx-border)]/70 space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                      Feriados e datas especiais em {MONTH_NAMES[monthCursor.getMonth()]}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {monthStatus.holidays.map((h) => (
                        <button
                          key={h.date}
                          type="button"
                          onClick={() => {
                            setSelectedDayKey(h.date);
                            setCalendarScope('day');
                          }}
                          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10.5px] font-medium transition-colors ${
                            h.isSpecialHours
                              ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25 hover:border-sky-500/50'
                              : 'bg-orange-500/10 text-orange-800 dark:text-orange-300 border-orange-500/25 hover:border-orange-500/50'
                          }`}
                        >
                          <span className="font-bold tabular-data">{h.dateBr}</span>
                          <span className="truncate max-w-[140px]">{h.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Coluna Direita: Serviços (Cabeçalho fixo + Lista rolável interna) */}
            <div className="col-span-7 flex flex-col min-h-0">
              <div className="px-5 pt-5 pb-3 shrink-0 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)]">
                      Serviços
                    </span>
                    <span className="text-[var(--nx-border-strong)]">·</span>
                    <span
                      className="text-xs font-bold text-[var(--nx-text)] truncate"
                      data-tooltip={
                        calendarScope === 'upcoming'
                          ? 'Total de compromissos exibidos considerando a busca e o status selecionados.'
                          : 'Total de compromissos neste dia considerando a busca e o status selecionados.'
                      }
                    >
                      {calendarScope === 'upcoming'
                        ? `Todos os compromissos (${calendarDisplayedAppointments.length})`
                        : `Dia ${selectedDayKey.split('-').reverse().join('/')} (${calendarDisplayedAppointments.length})`}
                    </span>
                  </div>

                  {calendarScope === 'day' && selectedDayMeta && (() => {
                    const badge = getDayStatusBadge(selectedDayMeta);
                    if (!badge) return null;
                    return (
                      <span
                        data-testid="agenda-selected-day-status"
                        data-tooltip={badge.tooltip}
                        className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11px] font-semibold border shrink-0 ${badge.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.barClass}`} />
                        <span>{badge.label}</span>
                      </span>
                    );
                  })()}
                </div>

                {calendarScope === 'day' &&
                  selectedDayMeta &&
                  (selectedDayMeta.isHoliday || selectedDayMeta.isSpecialHours || !selectedDayMeta.isOpen) && (
                    <div
                      className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
                        selectedDayMeta.isSpecialHours
                          ? 'bg-sky-500/10 border-sky-500/25 text-sky-800 dark:text-sky-200'
                          : 'bg-orange-500/10 border-orange-500/25 text-orange-800 dark:text-orange-200'
                      }`}
                    >
                      <CalendarOff className="w-4 h-4 shrink-0" />
                      <span className="leading-snug">
                        {selectedDayMeta.isHoliday && selectedDayMeta.holidayName ? (
                          <>
                            <strong>Feriado: {selectedDayMeta.holidayName}</strong>
                            {selectedDayMeta.isSpecialHours && selectedDayMeta.periods.length > 0
                              ? ` · Horário especial: ${selectedDayMeta.periods.map((p) => `${p.open}–${p.close}`).join(' e ')}`
                              : ' · Agenda fechada neste dia.'}
                          </>
                        ) : selectedDayMeta.isSpecialHours && selectedDayMeta.periods.length > 0 ? (
                          <>
                            <strong>{selectedDayMeta.specialHoursReason || 'Horário especial'}</strong>
                            {` · Atendimento: ${selectedDayMeta.periods.map((p) => `${p.open}–${p.close}`).join(' e ')}`}
                          </>
                        ) : (
                          <strong>{selectedDayMeta.reason || 'Estabelecimento fechado nesta data.'}</strong>
                        )}
                      </span>
                    </div>
                  )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto nx-card-scroll px-5 pb-5">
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
        </div>
      )}

      {/* VISÃO 2: SEMANA (Grade de horários estilo Notion Calendar) */}
      {viewMode === 'week' && (
        <AgendaWeekView
          tenantSlug={tenantSlug}
          appointments={filteredAppointments}
          agendaFeatures={agendaFeatures}
          selectedDayKey={selectedDayKey}
          onSelectDay={(dayKey) => {
            setSelectedDayKey(dayKey);
            setCalendarScope('day');
          }}
          onCreateNew={(preset) => onCreateNew(preset)}
          onEdit={onEdit}
          onDelete={onDelete}
          onVoucher={onVoucher}
          onSendConfirmation={handleSendConfirmation}
          sendingConfId={sendingConfId}
          onQuickConfirmationStatus={handleQuickConfirmationStatus}
          updatingStatusId={updatingStatusId}
          statusStrip={renderStatusStrip('wk')}
          selectedProfId={selectedProfId}
          onOpenRowMenu={openRowMenu}
        />
      )}

      {/* VISÃO 3: TABELA (Desktop) / LISTA COMPLETA (Mobile) */}
      {viewMode === 'table' && (
        <>
          {/* Mobile cards */}
          <div className="md:hidden space-y-3">
            <div className="relative -mx-1" data-testid="agenda-mobile-table-status-strip">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-5 z-10 bg-gradient-to-r from-[var(--nx-bg)] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-bg)] to-transparent"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-2 py-0.5">
                {renderStatusStrip('mob-tbl')}
              </div>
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
              <div className="relative -mx-2 min-w-0 flex-1 max-w-full">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-2.5 z-10 bg-gradient-to-r from-[var(--nx-surface)] to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--nx-surface)] to-transparent"
                />
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pl-2.5 pr-6 py-0.5">
                  {renderStatusStrip('tbl')}
                </div>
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
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                              {appt.customerName}
                            </div>
                            <div className="text-[11px] text-neutral-600 dark:text-neutral-400 tabular-data">
                              {formatPhoneBrDisplay(appt.customerPhone) || 'Sem telefone'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 max-w-[260px]">
                            <div className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                              {serviceLabel}
                            </div>
                            {appt.address && (
                              <div className="text-[11px] text-neutral-600 dark:text-neutral-400 truncate flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 text-neutral-400 dark:text-neutral-500 shrink-0" />
                                {appt.address}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-1">
                              <span
                                className={`inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[11px] font-medium leading-none border ${conf.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${conf.dotClass}`} />
                                <span className="leading-none">{conf.label}</span>
                              </span>
                              {appt.confirmationReplyText && (
                                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-[190px]">
                                  "{appt.confirmationReplyText}"
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-[11px] text-neutral-400 dark:text-neutral-500">
                            {getSourceLabel(appt.source)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {agendaFeatures.autoConfirmation && (
                                <button
                                  type="button"
                                  disabled={isSending || !appt.customerPhone}
                                  onClick={() => handleSendConfirmation(appt)}
                                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-[#0A0A0B] dark:bg-[#D4FF00] text-[#D4FF00] dark:text-[#0A0A0B] text-[11px] font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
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
                                className="h-8 w-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0"
                                title="Mais ações"
                                aria-label="Mais ações"
                              >
                                <MoreVertical className="w-4 h-4" />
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
            className="fixed z-[175] w-56 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 text-xs animate-fade-up"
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

            <button
              type="button"
              data-testid="agenda-menu-send-toggle"
              onClick={() =>
                setRowMenu((prev) => (prev ? { ...prev, showSendSub: !prev.showSendSub } : null))
              }
              className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-between gap-2 font-medium"
            >
              <span className="inline-flex items-center gap-2">
                <Send className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                <span>Enviar</span>
              </span>
              <ChevronRight
                className={`w-3.5 h-3.5 text-[var(--nx-subtle)] transition-transform ${
                  rowMenu.showSendSub ? 'rotate-90' : ''
                }`}
              />
            </button>

            {rowMenu.showSendSub && (() => {
              const target = rowMenu.appt;
              const hasPhone = Boolean(
                String(target.customerPhone || '').replace(/\D/g, '').length >= 10
              );
              const hasEmail = Boolean(
                target.customerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target.customerEmail)
              );
              return (
                <div
                  data-testid="agenda-menu-send-submenu"
                  className="pl-3 pr-1 py-1 space-y-0.5 border-l-2 border-[var(--nx-border)] ml-3"
                >
                  <button
                    type="button"
                    disabled={!hasPhone || sendingConfId === target.id}
                    data-testid="agenda-send-whatsapp-btn"
                    onClick={() => {
                      if (!hasPhone) return;
                      setRowMenu(null);
                      handleSendConfirmation(target);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                      hasPhone
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                        : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <WhatsAppLogoIcon
                        className={`w-4 h-4 shrink-0 ${
                          hasPhone ? 'text-[#25D366]' : 'text-[var(--nx-muted)]'
                        }`}
                      />
                      <span>WhatsApp</span>
                    </span>
                    {!hasPhone && <span className="text-[10px]">Sem fone</span>}
                  </button>

                  <button
                    type="button"
                    disabled={!hasEmail || sendingConfId === target.id}
                    data-testid="agenda-send-email-btn"
                    onClick={() => {
                      if (!hasEmail) return;
                      setRowMenu(null);
                      handleSendConfirmationEmail(target);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium text-left transition-colors ${
                      hasEmail
                        ? 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                        : 'text-[var(--nx-muted)] opacity-45 cursor-not-allowed'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Mail
                        className={`w-3.5 h-3.5 shrink-0 ${
                          hasEmail ? 'text-[var(--nx-primary)]' : 'text-[var(--nx-muted)]'
                        }`}
                      />
                      <span>E-mail</span>
                    </span>
                    {!hasEmail && <span className="text-[10px]">Sem e-mail</span>}
                  </button>
                </div>
              );
            })()}
            {buildWhatsAppUrl(rowMenu.appt.customerPhone) && (
              <a
                href={buildWhatsAppUrl(rowMenu.appt.customerPhone) || '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setRowMenu(null)}
                className="w-full px-2.5 py-2 rounded-lg text-left text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center gap-2 font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                Abrir no WhatsApp
              </a>
            )}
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
            {(() => {
              const auditInfo = parseAppointmentAudit(rowMenu.appt);
              if (!auditInfo.fullAudit) return null;
              return (
                <div className="mt-1 pt-1.5 px-2.5 pb-1 border-t border-[var(--nx-border)] text-[10.5px] leading-relaxed text-neutral-400 dark:text-neutral-500">
                  {auditInfo.fullAudit}
                </div>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
};

export default AgendaViewTab;
