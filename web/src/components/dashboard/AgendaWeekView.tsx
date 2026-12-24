import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Phone,
  Users,
  Send,
  MoreVertical,
  X,
  Plus,
  CalendarOff
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  AgendaAppointmentItem,
  AgendaFeaturesConfig,
  DayAvailabilityMeta
} from './AgendaViewTab';

interface AgendaWeekViewProps {
  tenantSlug: string;
  appointments: AgendaAppointmentItem[];
  agendaFeatures: AgendaFeaturesConfig;
  selectedDayKey: string;
  onSelectDay: (dayKey: string) => void;
  onCreateNew: (presetDateTimeIso?: string) => void;
  onEdit: (appt: AgendaAppointmentItem) => void;
  onDelete: (appt: AgendaAppointmentItem) => void;
  onVoucher: (appt: AgendaAppointmentItem) => void;
  onSendConfirmation: (appt: AgendaAppointmentItem) => void;
  sendingConfId: string | null;
  onQuickConfirmationStatus: (
    appt: AgendaAppointmentItem,
    nextStatus: 'CONFIRMED' | 'DECLINED' | 'NO_RESPONSE'
  ) => void;
  updatingStatusId: string | null;
  statusStrip: React.ReactNode;
  selectedProfId: string;
  onOpenRowMenu: (e: React.MouseEvent<HTMLButtonElement>, appt: AgendaAppointmentItem) => void;
}

const WEEKDAY_SHORT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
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
const MONTH_SHORT = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez'
];

const HOUR_HEIGHT = 48; // px per hour (compacto para caber a jornada na tela)
const DEFAULT_START_HOUR = 7;
const DEFAULT_END_HOUR = 19;

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyLocal(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function getWeekStartSunday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`;
}

function formatMinutesHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatPhoneDisplay(raw?: string | null): string {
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

function getEventTone(status?: string | null) {
  const s = String(status || 'PENDING').toUpperCase();
  const baseCard =
    'bg-white dark:bg-[#191A1F] dark:hover:bg-[#202229] border border-[var(--nx-border-strong)] dark:border-white/[0.11] shadow-[0_1px_2px_rgba(10,10,11,0.06)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_4px_12px_rgba(0,0,0,0.45)] hover:shadow-md text-[var(--nx-text)]';
  if (s === 'CONFIRMED') {
    return {
      label: 'Confirmado',
      dot: 'bg-emerald-500',
      bar: `${baseCard} border-l-[3px] border-l-emerald-500 dark:border-l-emerald-400`,
      timeText: 'text-emerald-700 dark:text-emerald-300',
      badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      cancelled: false
    };
  }
  if (s === 'AWAITING_REPLY') {
    return {
      label: 'Aguardando resposta',
      dot: 'bg-amber-500',
      bar: `${baseCard} border-l-[3px] border-l-amber-500 dark:border-l-amber-400`,
      timeText: 'text-amber-700 dark:text-amber-300',
      badge: 'bg-amber-500/14 text-amber-800 dark:text-amber-300 border-amber-500/35',
      cancelled: false
    };
  }
  if (s === 'DECLINED') {
    return {
      label: 'Cancelado',
      dot: 'bg-rose-500',
      bar: `${baseCard} border-l-[3px] border-l-rose-500 dark:border-l-rose-400 opacity-70`,
      timeText: 'text-rose-700 dark:text-rose-300',
      badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30',
      cancelled: true
    };
  }
  if (s === 'NO_RESPONSE') {
    return {
      label: 'Sem resposta',
      dot: 'bg-orange-500',
      bar: `${baseCard} border-l-[3px] border-l-orange-500 dark:border-l-orange-400`,
      timeText: 'text-orange-700 dark:text-orange-300',
      badge: 'bg-orange-500/12 text-orange-800 dark:text-orange-300 border-orange-500/30',
      cancelled: false
    };
  }
  return {
    label: 'Aguardando envio',
    dot: 'bg-sky-500',
    bar: `${baseCard} border-l-[3px] border-l-sky-500 dark:border-l-sky-400`,
    timeText: 'text-sky-700 dark:text-sky-300',
    badge: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    cancelled: false
  };
}

interface PositionedEvent {
  appt: AgendaAppointmentItem;
  startMin: number;
  endMin: number;
  durationMin: number;
  colIndex: number;
  colCount: number;
  colSpan: number;
}

/**
 * Greedy column-packing + horizontal expansion for overlapping calendar events
 * (interval graph coloring pattern used by Google Calendar / Notion Calendar).
 */
function layoutDayEvents(items: AgendaAppointmentItem[]): PositionedEvent[] {
  if (items.length === 0) return [];

  const parsed = items
    .map((appt) => {
      const dt = new Date(appt.scheduledAt);
      if (Number.isNaN(dt.getTime())) return null;
      const startMin = dt.getHours() * 60 + dt.getMinutes();
      const rawDur = Number(appt.agreedDuration || appt.service?.durationMinutes || 60);
      const durationMin = Math.max(15, Number.isFinite(rawDur) ? rawDur : 60);
      const endMin = Math.min(24 * 60, startMin + durationMin);
      return { appt, startMin, endMin: Math.max(startMin + 15, endMin), durationMin };
    })
    .filter(Boolean) as Array<{
    appt: AgendaAppointmentItem;
    startMin: number;
    endMin: number;
    durationMin: number;
  }>;

  parsed.sort((a, b) => a.startMin - b.startMin || b.durationMin - a.durationMin);

  // Build transitively overlapping clusters
  const clusters: Array<typeof parsed> = [];
  let currentCluster: typeof parsed = [];
  let clusterEnd = -1;

  for (const ev of parsed) {
    if (currentCluster.length === 0 || ev.startMin < clusterEnd) {
      currentCluster.push(ev);
      clusterEnd = Math.max(clusterEnd, ev.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [ev];
      clusterEnd = ev.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const result: PositionedEvent[] = [];

  for (const cluster of clusters) {
    // Each column tracks the end time of its last placed event
    const colEnds: number[] = [];
    const placed: Array<{
      ev: (typeof parsed)[number];
      colIndex: number;
    }> = [];

    for (const ev of cluster) {
      let chosen = -1;
      for (let c = 0; c < colEnds.length; c++) {
        if (colEnds[c] <= ev.startMin) {
          chosen = c;
          break;
        }
      }
      if (chosen === -1) {
        chosen = colEnds.length;
        colEnds.push(ev.endMin);
      } else {
        colEnds[chosen] = ev.endMin;
      }
      placed.push({ ev, colIndex: chosen });
    }

    const totalCols = Math.max(1, colEnds.length);

    // Horizontal expansion into adjacent unoccupied columns
    for (const item of placed) {
      let colSpan = 1;
      for (let nextCol = item.colIndex + 1; nextCol < totalCols; nextCol++) {
        const collides = placed.some(
          (other) =>
            other.colIndex === nextCol &&
            other.ev.startMin < item.ev.endMin &&
            other.ev.endMin > item.ev.startMin
        );
        if (collides) break;
        colSpan += 1;
      }

      result.push({
        appt: item.ev.appt,
        startMin: item.ev.startMin,
        endMin: item.ev.endMin,
        durationMin: item.ev.durationMin,
        colIndex: item.colIndex,
        colCount: totalCols,
        colSpan
      });
    }
  }

  return result;
}

export const AgendaWeekView: React.FC<AgendaWeekViewProps> = ({
  tenantSlug,
  appointments,
  agendaFeatures,
  selectedDayKey,
  onSelectDay,
  onCreateNew,
  onSendConfirmation,
  sendingConfId,
  statusStrip,
  selectedProfId,
  onOpenRowMenu
}) => {
  const [now, setNow] = useState(() => new Date());
  const todayKey = useMemo(() => toLocalDateKey(now), [now]);

  const [weekStart, setWeekStart] = useState<Date>(() =>
    getWeekStartSunday(parseDateKeyLocal(selectedDayKey))
  );
  const [daysMeta, setDaysMeta] = useState<Record<string, DayAvailabilityMeta>>({});
  const [popover, setPopover] = useState<{
    appt: AgendaAppointmentItem;
    x: number;
    y: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const didAutoScrollRef = useRef(false);

  // Sync live current-time line every 60s
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Keep week anchored when selectedDayKey changes from outside while closed
  const weekDays = useMemo(() => {
    const list: Array<{ date: Date; key: string; weekday: string; dayNum: number }> = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i);
      list.push({
        date: d,
        key: toLocalDateKey(d),
        weekday: WEEKDAY_SHORT[d.getDay()],
        dayNum: d.getDate()
      });
    }
    return list;
  }, [weekStart]);

  const weekEnd = weekDays[6]?.date || weekStart;

  // Fetch /agenda/month-status for 1 or 2 months if the week crosses a month boundary
  useEffect(() => {
    let active = true;
    if (!tenantSlug) return;
    const m1 = `${weekStart.getFullYear()}-${String(weekStart.getMonth() + 1).padStart(2, '0')}`;
    const m2 = `${weekEnd.getFullYear()}-${String(weekEnd.getMonth() + 1).padStart(2, '0')}`;
    const months = m1 === m2 ? [m1] : [m1, m2];

    const profQuery =
      selectedProfId !== 'ALL' ? `&professionalId=${encodeURIComponent(selectedProfId)}` : '';

    Promise.all(
      months.map((m) =>
        apiFetch(`/api/tenants/${tenantSlug}/agenda/month-status?month=${m}${profQuery}`).catch(() => null)
      )
    ).then((responses) => {
      if (!active) return;
      const merged: Record<string, DayAvailabilityMeta> = {};
      for (const res of responses) {
        if (res?.days && typeof res.days === 'object') {
          Object.assign(merged, res.days);
        }
      }
      setDaysMeta(merged);
    });

    return () => {
      active = false;
    };
  }, [tenantSlug, weekStart, weekEnd, selectedProfId, appointments, agendaFeatures.almostFullThresholdPct]);

  // Filter appointments belonging to this week
  const weekAppointmentsByDay = useMemo(() => {
    const weekKeySet = new Set(weekDays.map((d) => d.key));
    const map = new Map<string, AgendaAppointmentItem[]>();
    for (const a of appointments) {
      const dt = new Date(a.scheduledAt);
      if (Number.isNaN(dt.getTime())) continue;
      const key = toLocalDateKey(dt);
      if (!weekKeySet.has(key)) continue;
      const arr = map.get(key) || [];
      arr.push(a);
      map.set(key, arr);
    }
    return map;
  }, [appointments, weekDays]);

  // Auto-expand visible hour range if any appointment in this week starts earlier or ends later
  const { startHour, endHour } = useMemo(() => {
    let minH = DEFAULT_START_HOUR;
    let maxH = DEFAULT_END_HOUR;
    for (const arr of weekAppointmentsByDay.values()) {
      for (const a of arr) {
        const dt = new Date(a.scheduledAt);
        if (Number.isNaN(dt.getTime())) continue;
        const startH = dt.getHours();
        const dur = Number(a.agreedDuration || a.service?.durationMinutes || 60);
        const endH = Math.ceil((startH * 60 + dt.getMinutes() + dur) / 60);
        if (startH < minH) minH = Math.max(0, startH);
        if (endH > maxH) maxH = Math.min(24, endH);
      }
    }
    return { startHour: minH, endHour: maxH };
  }, [weekAppointmentsByDay]);

  const hours = useMemo(() => {
    const list: number[] = [];
    for (let h = startHour; h < endHour; h++) list.push(h);
    return list;
  }, [startHour, endHour]);

  const totalGridHeight = hours.length * HOUR_HEIGHT;

  // Auto-scroll gently to 07:30 or 1h before now on first mount
  useEffect(() => {
    if (didAutoScrollRef.current || !scrollRef.current) return;
    didAutoScrollRef.current = true;
    const nowHour = now.getHours();
    const targetHour = nowHour >= startHour + 1 && nowHour <= endHour - 2 ? nowHour - 1 : 7.5;
    const top = Math.max(0, (targetHour - startHour) * HOUR_HEIGHT);
    scrollRef.current.scrollTop = top;
  }, [now, startHour, endHour]);

  // Close popover on Escape / outside click (keep open while interacting with rowMenu)
  useEffect(() => {
    if (!popover) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setPopover(null);
    }
    function onMouseDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-week-event-popover]')) return;
      if (target?.closest('[data-week-event-bar]')) return;
      if (target?.closest('[data-agenda-row-menu]')) return;
      setPopover(null);
    }
    function onClick(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest('div[data-agenda-row-menu] button, div[data-agenda-row-menu] a')) {
        window.setTimeout(() => setPopover(null), 0);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('click', onClick);
    };
  }, [popover]);

  function openEventPopover(e: React.MouseEvent<HTMLButtonElement>, appt: AgendaAppointmentItem) {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const popWidth = 300;
    const popHeight = 230;
    let x = rect.right + 8;
    if (x + popWidth > window.innerWidth - 12) {
      x = Math.max(12, rect.left - popWidth - 8);
    }
    if (x < 12) {
      x = Math.max(12, Math.min(rect.left, window.innerWidth - popWidth - 12));
    }
    const y = Math.max(12, Math.min(rect.top, window.innerHeight - popHeight - 12));
    setPopover((prev) => (prev?.appt.id === appt.id ? null : { appt, x, y }));
  }

  function handleSlotClick(e: React.MouseEvent<HTMLDivElement>, dayKey: string) {
    const rect = e.currentTarget.getBoundingClientRect();
    const relY = Math.max(0, e.clientY - rect.top);
    const totalMinutes = startHour * 60 + (relY / HOUR_HEIGHT) * 60;
    const snapped = Math.floor(totalMinutes / 30) * 30;
    const hhmm = formatMinutesHHMM(Math.min(23 * 60 + 30, snapped));
    onSelectDay(dayKey);
    onCreateNew(`${dayKey}T${hhmm}`);
  }

  function goPrevWeek() {
    setWeekStart((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() - 7));
  }

  function goNextWeek() {
    setWeekStart((prev) => new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + 7));
  }

  function goToday() {
    const today = new Date();
    setWeekStart(getWeekStartSunday(today));
    onSelectDay(toLocalDateKey(today));
  }

  const headerTitle = useMemo(() => {
    const m1 = weekStart.getMonth();
    const y1 = weekStart.getFullYear();
    const m2 = weekEnd.getMonth();
    const y2 = weekEnd.getFullYear();
    if (m1 === m2 && y1 === y2) {
      return `${MONTH_NAMES[m1]} ${y1}`;
    }
    if (y1 === y2) {
      return `${MONTH_SHORT[m1]} – ${MONTH_SHORT[m2]} ${y1}`;
    }
    return `${MONTH_SHORT[m1]} ${y1} – ${MONTH_SHORT[m2]} ${y2}`;
  }, [weekStart, weekEnd]);

  const weekRangeLabel = useMemo(() => {
    const d1 = String(weekStart.getDate()).padStart(2, '0');
    const d2 = String(weekEnd.getDate()).padStart(2, '0');
    if (weekStart.getMonth() === weekEnd.getMonth()) {
      return `${d1} – ${d2} ${MONTH_SHORT[weekStart.getMonth()]}`;
    }
    return `${d1} ${MONTH_SHORT[weekStart.getMonth()]} – ${d2} ${MONTH_SHORT[weekEnd.getMonth()]}`;
  }, [weekStart, weekEnd]);

  const hasAllDayContent = useMemo(
    () =>
      weekDays.some((d) => {
        const meta = daysMeta[d.key];
        return Boolean(meta?.isHoliday || meta?.isSpecialHours || meta?.status === 'closed');
      }),
    [weekDays, daysMeta]
  );

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNowLine = nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60;
  const nowTopPx = ((nowMinutes - startHour * 60) / 60) * HOUR_HEIGHT;

  const isCurrentWeek = weekDays.some((d) => d.key === todayKey);

  return (
    <div
      className="nx-spotlight-card overflow-hidden flex flex-col md:h-[calc(100dvh-152px)] md:min-h-[460px]"
      data-testid="agenda-week-view"
    >
      {/* Barra única: chips de status + mês/datas empilhados + controles Hoje < > */}
      <div
        data-testid="agenda-week-status-strip"
        className="px-4 py-2 border-b border-[var(--nx-border)] bg-[var(--nx-surface)] flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 shrink-0"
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
            {statusStrip}
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 ml-auto">
          <div className="text-right leading-tight">
            <div className="text-xs sm:text-[13px] font-bold text-[var(--nx-text)] tracking-tight whitespace-nowrap">
              {headerTitle}
            </div>
            <div className="text-[10.5px] font-medium text-[var(--nx-muted)] tabular-data whitespace-nowrap">
              {weekRangeLabel}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={goToday}
              data-testid="agenda-week-today-btn"
              className="h-8 px-2.5 rounded-lg border-0 bg-transparent text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center justify-center hover:bg-[var(--nx-surface-alt)] transition-colors"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={goPrevWeek}
              data-testid="agenda-week-prev-btn"
              className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center transition-colors"
              aria-label="Semana anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNextWeek}
              data-testid="agenda-week-next-btn"
              className="w-8 h-8 rounded-lg border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center transition-colors"
              aria-label="Próxima semana"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Área rolável da grade semanal (cabeçalho sticky + Dia todo + grade dentro do mesmo scroll para manter linhas retas) */}
      <div className="flex-1 min-h-0 overflow-x-auto flex flex-col bg-[var(--nx-bg)]">
        <div
          ref={scrollRef}
          className="min-w-[740px] flex-1 min-h-0 overflow-y-auto nx-card-scroll relative"
        >
          {/* Bloco sticky: cabeçalho compacto dos 7 dias + faixa Dia todo */}
          <div className="sticky top-0 z-40 bg-[var(--nx-surface)] dark:bg-[#111216] dark:shadow-[0_6px_16px_rgba(0,0,0,0.35)]">
          <div className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] border-b border-[var(--nx-border)] dark:border-white/[0.09] bg-[var(--nx-surface)] dark:bg-[#111216]">
            <div className="flex flex-col items-end justify-end pr-2 pb-1.5 text-[9.5px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] dark:text-neutral-400 border-r border-[var(--nx-border)] dark:border-white/[0.07]">
              <span>BRT</span>
            </div>
            {weekDays.map((d) => {
              const isToday = d.key === todayKey;
              const isSelected = d.key === selectedDayKey;
              const meta = daysMeta[d.key];
              const statusDotClass =
                meta?.status === 'closed'
                  ? 'bg-neutral-400/80'
                  : meta?.status === 'full'
                  ? 'bg-rose-500'
                  : meta?.status === 'almost_full'
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              const dayStatusLabel =
                meta?.status === 'closed'
                  ? meta.holidayName || meta.reason || 'Fechado'
                  : meta?.status === 'full'
                  ? 'Cheio'
                  : meta?.status === 'almost_full'
                  ? 'Quase cheio'
                  : 'Disponível';

              const profSuffix =
                selectedProfId === 'ALL' && meta?.byProfessional && meta.byProfessional.length > 1
                  ? ` · Equipes: ${meta.byProfessional
                      .map((p) => {
                        const tag =
                          p.status === 'full'
                            ? 'Cheio'
                            : p.status === 'almost_full'
                            ? 'Quase cheio'
                            : 'Livre';
                        return `${p.name}: ${p.occupancyPct}% (${tag})`;
                      })
                      .join(' | ')}`
                  : '';

              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => onSelectDay(d.key)}
                  data-tooltip={
                    meta
                      ? `${d.dayNum}/${d.date.getMonth() + 1} · ${dayStatusLabel}${
                          meta.isOpen ? ` (${meta.occupancyPct}%)` : ''
                        }${profSuffix}`
                      : undefined
                  }
                  className={`py-1.5 px-2 border-r last:border-r-0 border-[var(--nx-border)] dark:border-white/[0.07] flex items-center justify-center gap-2 min-w-0 transition-colors hover:bg-[var(--nx-surface-alt)]/60 dark:hover:bg-white/[0.04] ${
                    isSelected ? 'bg-[var(--nx-primary-soft)]/50 dark:bg-[#D4FF00]/[0.06]' : ''
                  }`}
                >
                  <span
                    className={`tabular-data leading-none shrink-0 inline-flex items-center justify-center font-bold ${
                      isToday
                        ? 'min-w-[30px] h-8 px-1.5 rounded-xl bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] text-base'
                        : 'text-xl text-[var(--nx-text)]'
                    }`}
                  >
                    {d.dayNum}
                  </span>
                  <div className="flex flex-col items-start min-w-0 leading-tight">
                    <span
                      className={`text-[11px] font-semibold truncate max-w-full ${
                        isToday ? 'text-[var(--nx-text)]' : 'text-[var(--nx-muted)]'
                      }`}
                    >
                      {d.weekday}
                    </span>
                    {meta && (
                      <span className="inline-flex items-center gap-1 text-[10px] leading-tight font-medium text-[var(--nx-muted)] max-w-full">
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusDotClass}`} />
                        <span className="truncate">{dayStatusLabel}</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Faixa "Dia todo" (feriados, datas especiais e fechamentos) */}
          {hasAllDayContent && (
            <div className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] border-b border-[var(--nx-border)] dark:border-white/[0.09] bg-[var(--nx-surface)] dark:bg-[#0F1014]">
              <div className="flex items-center justify-end pr-2 py-1.5 text-[10px] font-medium text-[var(--nx-subtle)] dark:text-neutral-400 border-r border-[var(--nx-border)] dark:border-white/[0.07] whitespace-nowrap">
                Dia todo
              </div>
              {weekDays.map((d) => {
                const meta = daysMeta[d.key];
                const isHoliday = Boolean(meta?.isHoliday && meta?.holidayName);
                const isSpecial = Boolean(meta?.isSpecialHours);
                const isClosed = meta?.status === 'closed' && !isHoliday;
                return (
                  <div
                    key={`allday-${d.key}`}
                    className="px-1 py-1.5 border-r last:border-r-0 border-[var(--nx-border)] dark:border-white/[0.07] flex flex-col gap-1 min-h-[28px]"
                  >
                    {isHoliday && (
                      <div
                        data-tooltip={`Feriado: ${meta?.holidayName}${
                          isSpecial ? ' (Horário especial)' : ' (Fechado)'
                        }`}
                        className="px-1.5 py-0.5 rounded-md bg-neutral-200/80 dark:bg-white/[0.06] dark:border dark:border-white/[0.08] text-neutral-700 dark:text-neutral-200 text-[10px] font-semibold truncate flex items-center gap-1"
                      >
                        <CalendarOff className="w-2.5 h-2.5 shrink-0 opacity-75" />
                        <span className="truncate">{meta?.holidayName}</span>
                      </div>
                    )}
                    {isSpecial && (
                      <div
                        data-tooltip={meta?.specialHoursReason || 'Horário especial'}
                        className="px-1.5 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-semibold truncate"
                      >
                        {meta?.periods?.length
                          ? meta.periods.map((p) => `${p.open}–${p.close}`).join(' ')
                          : 'Especial'}
                      </div>
                    )}
                    {isClosed && (
                      <div className="px-1.5 py-0.5 rounded-md bg-neutral-200/60 dark:bg-neutral-800/60 text-neutral-500 dark:text-neutral-400 text-[10px] font-medium truncate">
                        Fechado
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          </div>

          {/* Eixo de horas + 7 colunas dentro do mesmo scroll container */}
          <div
            className="grid grid-cols-[58px_repeat(7,minmax(0,1fr))] relative"
            style={{ height: totalGridHeight }}
          >
              {/* Eixo de horas à esquerda */}
              <div className="relative border-r border-[var(--nx-border)] dark:border-white/[0.07] bg-[var(--nx-surface)]/50 dark:bg-[#0D0E11] select-none">
                {hours.map((h, idx) => (
                  <div
                    key={h}
                    className="absolute right-2 text-[10.5px] font-medium tabular-data text-[var(--nx-subtle)] dark:text-neutral-400 -translate-y-1/2"
                    style={{ top: idx === 0 ? 8 : idx * HOUR_HEIGHT }}
                  >
                    {formatHourLabel(h)}
                  </div>
                ))}

                {/* Badge do horário atual no eixo (estilo Notion Calendar) */}
                {isCurrentWeek && showNowLine && (
                  <div
                    className="absolute right-1 -translate-y-1/2 z-20 px-1 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold tabular-data leading-none shadow-sm"
                    style={{ top: nowTopPx }}
                  >
                    {formatMinutesHHMM(nowMinutes)}
                  </div>
                )}
              </div>

              {/* 7 colunas dos dias */}
              {weekDays.map((d) => {
                const dayAppts = weekAppointmentsByDay.get(d.key) || [];
                const laidOut = layoutDayEvents(dayAppts);
                const meta = daysMeta[d.key];
                const isClosed = meta?.status === 'closed';
                const isToday = d.key === todayKey;

                return (
                  <div
                    key={`col-${d.key}`}
                    data-week-day-col={d.key}
                    onClick={(e) => handleSlotClick(e, d.key)}
                    className={`relative border-r last:border-r-0 border-[var(--nx-border)] dark:border-white/[0.07] cursor-pointer transition-colors ${
                      isClosed
                        ? 'bg-neutral-100/70 dark:bg-white/[0.028]'
                        : isToday
                        ? 'bg-[var(--nx-primary-soft)]/20 dark:bg-[#D4FF00]/[0.025]'
                        : 'bg-[var(--nx-bg)] dark:bg-[#0B0C0E]'
                    }`}
                  >
                    {/* Linhas de hora e meia hora */}
                    {hours.map((h, idx) => (
                      <div
                        key={`line-${d.key}-${h}`}
                        className="absolute left-0 right-0 border-t border-black/[0.07] dark:border-white/[0.065] pointer-events-none"
                        style={{ top: idx * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                      >
                        <div
                          className="absolute left-0 right-0 border-t border-dashed border-black/[0.045] dark:border-white/[0.032]"
                          style={{ top: HOUR_HEIGHT / 2 }}
                        />
                      </div>
                    ))}

                    {/* Linha vermelha do horário atual */}
                    {isToday && showNowLine && (
                      <div
                        aria-hidden="true"
                        className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                        style={{ top: nowTopPx }}
                      >
                        <span className="w-2 h-2 rounded-full bg-rose-500 -ml-1 shrink-0" />
                        <span className="flex-1 h-[2px] bg-rose-500" />
                      </div>
                    )}

                    {/* Barras proporcionais de serviços */}
                    {laidOut.map((ev) => {
                      const clampedStart = Math.max(ev.startMin, startHour * 60);
                      const clampedEnd = Math.min(ev.endMin, endHour * 60);
                      if (clampedEnd <= clampedStart) return null;

                      const topPx = ((clampedStart - startHour * 60) / 60) * HOUR_HEIGHT;
                      const heightPx = Math.max(
                        24,
                        ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT - 2
                      );
                      const widthPct = (ev.colSpan / ev.colCount) * 100;
                      const leftPct = (ev.colIndex / ev.colCount) * 100;

                      const tone = getEventTone(ev.appt.confirmationStatus);
                      const title =
                        ev.appt.title || ev.appt.service?.name || 'Serviço agendado';
                      const timeRange = `${formatMinutesHHMM(ev.startMin)} – ${formatMinutesHHMM(
                        ev.endMin
                      )}`;
                      const showCustomer = heightPx >= 34;
                      const showProf = heightPx >= 52 && Boolean(ev.appt.professional?.name);
                      const tooltip = `${title} · ${timeRange} (${ev.durationMin}m) · ${
                        ev.appt.customerName
                      }${
                        ev.appt.professional?.name ? ` · ${ev.appt.professional.name}` : ''
                      } · ${tone.label}`;

                      return (
                        <button
                          key={ev.appt.id}
                          type="button"
                          data-week-event-bar={ev.appt.id}
                          data-tooltip={tooltip}
                          onClick={(e) => openEventPopover(e, ev.appt)}
                          style={{
                            top: topPx + 1,
                            height: heightPx,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`
                          }}
                          className={`absolute z-10 rounded-lg px-2 py-1 text-left overflow-hidden flex flex-col justify-start transition-all hover:z-30 hover:shadow-md active:scale-[0.99] backdrop-blur-[2px] ${tone.bar}`}
                        >
                          <div className="flex items-start justify-between gap-1 min-w-0">
                            <span
                              className={`text-[11px] font-bold leading-tight truncate ${
                                tone.cancelled ? 'line-through' : ''
                              }`}
                            >
                              {title}
                            </span>
                            {heightPx < 40 && (
                              <span className={`text-[10px] font-semibold tabular-data shrink-0 ${tone.timeText}`}>
                                {formatMinutesHHMM(ev.startMin)}
                              </span>
                            )}
                          </div>

                          {heightPx >= 40 && (
                            <span className={`text-[10px] font-semibold tabular-data leading-tight mt-0.5 truncate ${tone.timeText}`}>
                              {timeRange}
                            </span>
                          )}

                          {showCustomer && (
                            <span className="text-[10.5px] text-[var(--nx-muted)] dark:text-neutral-300 truncate leading-tight mt-0.5">
                              {ev.appt.customerName}
                            </span>
                          )}

                          {showProf && (
                            <span className="text-[10px] text-[var(--nx-subtle)] dark:text-neutral-400 truncate leading-tight mt-0.5 flex items-center gap-1">
                              <Users className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{ev.appt.professional?.name}</span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      {/* Rodapé de dica + legenda */}
      <div className="px-4 py-2 border-t border-[var(--nx-border)] dark:border-white/[0.08] bg-[var(--nx-surface)] dark:bg-[#111216] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--nx-muted)] shrink-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Confirmado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Aguardando
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-sky-500" /> Pendente
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> Cancelado
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10.5px] text-[var(--nx-subtle)]">
          <Plus className="w-3 h-3" /> Clique em um horário livre para agendar
        </span>
      </div>

      {/* Popover portado ao clicar em uma barra de serviço */}
      {popover &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-week-event-popover
            style={{ top: popover.y, left: popover.x }}
            className="fixed z-[165] w-[300px] rounded-2xl border border-[var(--nx-border-strong)] dark:border-white/[0.12] bg-[var(--nx-surface)] dark:bg-[#16171C] shadow-2xl dark:shadow-[0_18px_48px_rgba(0,0,0,0.65)] p-4 space-y-3 text-xs animate-fade-up"
          >
            {(() => {
              const a = popover.appt;
              const tone = getEventTone(a.confirmationStatus);
              const dt = new Date(a.scheduledAt);
              const dur = Number(a.agreedDuration || a.service?.durationMinutes || 60);
              const startMin = dt.getHours() * 60 + dt.getMinutes();
              const endMin = Math.min(24 * 60, startMin + dur);
              const dateLabel = `${String(dt.getDate()).padStart(2, '0')}/${String(
                dt.getMonth() + 1
              ).padStart(2, '0')}`;
              const isSending = sendingConfId === a.id;

              return (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1.5 h-5 px-2 rounded-full text-[10.5px] font-semibold border ${tone.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                        {tone.label}
                      </span>
                      <div className="text-sm font-bold text-[var(--nx-text)] leading-snug">
                        {a.title || a.service?.name || 'Serviço agendado'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPopover(null)}
                      className="w-7 h-7 rounded-lg text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] flex items-center justify-center shrink-0"
                      aria-label="Fechar detalhes"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5 text-[11.5px] text-[var(--nx-muted)]">
                    <div className="flex items-center gap-2 text-[var(--nx-text)] font-medium tabular-data">
                      <Clock className="w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0" />
                      <span>
                        {dateLabel} · {formatMinutesHHMM(startMin)} – {formatMinutesHHMM(endMin)} ({dur} min)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate text-[var(--nx-text)] font-medium">
                        {a.customerName}
                        {a.customerPhone ? ` · ${formatPhoneDisplay(a.customerPhone)}` : ''}
                      </span>
                    </div>
                    {a.professional?.name && (
                      <div className="flex items-center gap-2">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{a.professional.name}</span>
                      </div>
                    )}
                    {a.address && (
                      <div className="flex items-start gap-2">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="leading-snug">{a.address}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--nx-border)]">
                    {agendaFeatures.autoConfirmation ? (
                      <button
                        type="button"
                        disabled={isSending || !a.customerPhone}
                        onClick={() => {
                          setPopover(null);
                          onSendConfirmation(a);
                        }}
                        className="flex-1 h-9 rounded-xl bg-[#0A0A0B] dark:bg-[#D4FF00] text-[#D4FF00] dark:text-[#0A0A0B] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 shrink-0" />
                        <span>{isSending ? 'Enviando...' : 'Confirmar no WhatsApp'}</span>
                      </button>
                    ) : (
                      <span className="text-[11px] font-medium text-[var(--nx-muted)]">
                        Ações do serviço
                      </span>
                    )}
                    <button
                      type="button"
                      data-agenda-row-menu
                      onClick={(e) => onOpenRowMenu(e, a)}
                      className="h-9 w-9 rounded-xl border-0 bg-transparent text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] inline-flex items-center justify-center transition-colors shrink-0"
                      title="Mais ações"
                      aria-label="Mais ações"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                </>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
};

export default AgendaWeekView;
