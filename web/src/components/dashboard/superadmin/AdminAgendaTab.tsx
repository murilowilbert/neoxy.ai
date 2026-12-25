import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarOff,
  Check,
  Clock,
  Edit3,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  Wrench,
  X
} from 'lucide-react';
import { apiFetch } from '../../../lib/api';
import {
  DEFAULT_PROFESSIONAL_SCOPES,
  normalizeProfessionalScopes,
  PROFESSIONAL_SCOPE_OPTIONS,
  type ProfessionalScopeKey
} from '../../../lib/professionalScopes';
import { CustomSelect, type SelectOption } from '../../CustomSelect';
import { CustomDatePicker } from '../../CustomDatePicker';
import { CustomTimePicker } from '../../CustomTimePicker';

interface AdminAgendaTabProps {
  tenantSlug: string;
  tenantName?: string;
  onNotify: (msg: string) => void;
  onRefreshSession: () => Promise<void> | void;
}

interface TimeSlot {
  start: string;
  end: string;
}

interface ScheduleException {
  date: string;
  type: 'closed' | 'horario_especial';
  reason: string;
  returnDate?: string;
  specialHours?: { open: string; close: string };
}

interface ServiceItemRow {
  id: string;
  name: string;
  category?: string | null;
  price?: number | null;
  durationMinutes: number;
  active: boolean;
}

interface ProfessionalRow {
  id: string;
  name: string;
  role: string;
  specialty?: string | null;
  phone?: string | null;
  commissionPct: number;
  active: boolean;
  availableScopes?: ProfessionalScopeKey[];
}

interface ProfessionalFormState {
  id?: string;
  name: string;
  specialty: string;
  role: string;
  phone: string;
  commissionPct: string;
  active: boolean;
  availableScopes: ProfessionalScopeKey[];
}

const WEEK_DAYS: Array<{ key: string; label: string; legacyKey: string }> = [
  { key: '1', label: 'Segunda-feira', legacyKey: 'segunda' },
  { key: '2', label: 'Terça-feira', legacyKey: 'terca' },
  { key: '3', label: 'Quarta-feira', legacyKey: 'quarta' },
  { key: '4', label: 'Quinta-feira', legacyKey: 'quinta' },
  { key: '5', label: 'Sexta-feira', legacyKey: 'sexta' },
  { key: '6', label: 'Sábado', legacyKey: 'sabado' },
  { key: '0', label: 'Domingo', legacyKey: 'domingo' }
];

const BASE_TIMEZONE_OPTIONS: SelectOption[] = [
  { value: 'America/Sao_Paulo', label: 'America/Sao_Paulo (Brasília / Sul / Sudeste)' },
  { value: 'America/Manaus', label: 'America/Manaus (Amazonas / UTC-4)' },
  { value: 'America/Belem', label: 'America/Belem (Pará / Amapá / UTC-3)' },
  { value: 'America/Fortaleza', label: 'America/Fortaleza (Nordeste / UTC-3)' },
  { value: 'America/Cuiaba', label: 'America/Cuiaba (Mato Grosso / UTC-4)' },
  { value: 'America/Rio_Branco', label: 'America/Rio_Branco (Acre / UTC-5)' }
];

const THRESHOLD_PRESETS = [70, 80, 90];

const EMPTY_PROF_FORM: ProfessionalFormState = {
  name: '',
  specialty: '',
  role: 'Especialista',
  phone: '',
  commissionPct: '30',
  active: true,
  availableScopes: [...DEFAULT_PROFESSIONAL_SCOPES]
};

function createDefaultSchedule(): Record<string, TimeSlot[]> {
  return {
    '1': [{ start: '08:00', end: '18:00' }],
    '2': [{ start: '08:00', end: '18:00' }],
    '3': [{ start: '08:00', end: '18:00' }],
    '4': [{ start: '08:00', end: '18:00' }],
    '5': [{ start: '08:00', end: '18:00' }],
    '6': [{ start: '08:00', end: '12:00' }],
    '0': []
  };
}

function normalizeSchedule(rawSchedule: any): Record<string, TimeSlot[]> {
  if (!rawSchedule || typeof rawSchedule !== 'object') {
    return createDefaultSchedule();
  }
  const out: Record<string, TimeSlot[]> = {};
  for (const day of WEEK_DAYS) {
    const direct = rawSchedule[day.key];
    if (Array.isArray(direct)) {
      out[day.key] = direct
        .map((s: any) => ({
          start: String(s?.start || s?.open || '08:00'),
          end: String(s?.end || s?.close || '18:00')
        }))
        .slice(0, 2);
      continue;
    }
    const legacy = rawSchedule[day.legacyKey];
    if (legacy && typeof legacy === 'object') {
      if (legacy.closed) {
        out[day.key] = [];
      } else if (Array.isArray(legacy.periods) && legacy.periods.length > 0) {
        out[day.key] = legacy.periods
          .map((p: any) => ({
            start: String(p?.open || p?.start || '08:00'),
            end: String(p?.close || p?.end || '18:00')
          }))
          .slice(0, 2);
      } else if (legacy.open && legacy.close) {
        out[day.key] = [{ start: String(legacy.open), end: String(legacy.close) }];
      } else {
        out[day.key] = [];
      }
      continue;
    }
    out[day.key] = day.key === '0' ? [] : [{ start: '08:00', end: '18:00' }];
  }
  return out;
}

function normalizeExceptions(rawList: any): ScheduleException[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((ex) => ex && typeof ex === 'object' && ex.date)
    .map((ex) => {
      const rawType = String(ex.type || 'closed').toLowerCase();
      const type: 'closed' | 'horario_especial' =
        rawType === 'horario_especial' ? 'horario_especial' : 'closed';
      return {
        date: String(ex.date),
        type,
        reason: String(ex.reason || ''),
        returnDate: ex.returnDate ? String(ex.returnDate) : undefined,
        specialHours:
          type === 'horario_especial'
            ? {
                open: String(ex.specialHours?.open || '09:00'),
                close: String(ex.specialHours?.close || '13:00')
              }
            : undefined
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

function timeToMinutes(hhmm: string): number | null {
  const m = String(hhmm || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatDateBr(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return iso || '--/--/----';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatCurrencyBr(val?: number | null): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return 'Sob consulta';
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export const AdminAgendaTab: React.FC<AdminAgendaTabProps> = ({
  tenantSlug,
  tenantName,
  onNotify,
  onRefreshSession
}) => {
  const [loading, setLoading] = useState(false);

  // Secao 1 & 2: Horario Comercial, Fuso e Excecoes
  const [timezone, setTimezone] = useState('America/Sao_Paulo');
  const [schedule, setSchedule] = useState<Record<string, TimeSlot[]>>(createDefaultSchedule);
  const [exceptions, setExceptions] = useState<ScheduleException[]>([]);
  const [autoNationalHolidays, setAutoNationalHolidays] = useState(true);
  const [savingHours, setSavingHours] = useState(false);

  // Form nova excecao
  const [newExDate, setNewExDate] = useState('');
  const [newExType, setNewExType] = useState<'closed' | 'horario_especial'>('closed');
  const [newExOpen, setNewExOpen] = useState('09:00');
  const [newExClose, setNewExClose] = useState('13:00');
  const [newExReason, setNewExReason] = useState('');

  // Secao 3: Limite Quase Cheio
  const [almostFullThresholdPct, setAlmostFullThresholdPct] = useState<number>(80);
  const [savingThreshold, setSavingThreshold] = useState(false);

  // Secao 4: Servicos & Duracoes
  const [services, setServices] = useState<ServiceItemRow[]>([]);
  const [serviceDrafts, setServiceDrafts] = useState<
    Record<string, { durationMinutes: string; active: boolean }>
  >({});
  const [savingServiceId, setSavingServiceId] = useState<string | null>(null);

  // Secao 5: Profissionais
  const [professionals, setProfessionals] = useState<ProfessionalRow[]>([]);
  const [profForm, setProfForm] = useState<ProfessionalFormState>(EMPTY_PROF_FORM);
  const [savingProf, setSavingProf] = useState(false);
  const [confirmDeleteProfId, setConfirmDeleteProfId] = useState<string | null>(null);
  const [deletingProfId, setDeletingProfId] = useState<string | null>(null);

  const applyAgendaPayload = useCallback((res: any) => {
    const bh = res?.businessHours || {};
    const af = res?.agendaFeatures || {};

    setTimezone(String(bh.timezone || 'America/Sao_Paulo'));
    setSchedule(normalizeSchedule(bh.schedule));
    setExceptions(normalizeExceptions(bh.exceptions));
    setAutoNationalHolidays(bh.autoNationalHolidays !== false);

    const rawThreshold = Number(af.almostFullThresholdPct);
    setAlmostFullThresholdPct(
      Number.isFinite(rawThreshold) ? Math.max(50, Math.min(99, Math.round(rawThreshold))) : 80
    );

    const srvList: ServiceItemRow[] = Array.isArray(res?.services) ? res.services : [];
    setServices(srvList);
    const nextDrafts: Record<string, { durationMinutes: string; active: boolean }> = {};
    for (const srv of srvList) {
      nextDrafts[srv.id] = {
        durationMinutes: String(Math.max(15, Math.min(480, Number(srv.durationMinutes) || 30))),
        active: srv.active !== false
      };
    }
    setServiceDrafts(nextDrafts);

    setProfessionals(Array.isArray(res?.professionals) ? res.professionals : []);
  }, []);

  const loadAgendaState = useCallback(async () => {
    if (!tenantSlug) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda`);
      applyAgendaPayload(res);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao carregar configurações de agenda.');
    } finally {
      setLoading(false);
    }
  }, [tenantSlug, applyAgendaPayload, onNotify]);

  useEffect(() => {
    setProfForm(EMPTY_PROF_FORM);
    setConfirmDeleteProfId(null);
    setNewExDate('');
    setNewExReason('');
    if (tenantSlug) {
      void loadAgendaState();
    }
  }, [tenantSlug, loadAgendaState]);

  const timezoneOptions = useMemo<SelectOption[]>(() => {
    if (!timezone || BASE_TIMEZONE_OPTIONS.some((o) => o.value === timezone)) {
      return BASE_TIMEZONE_OPTIONS;
    }
    return [{ value: timezone, label: timezone }, ...BASE_TIMEZONE_OPTIONS];
  }, [timezone]);

  const calendarCustomHolidays = useMemo(
    () => exceptions.map((ex) => ({ date: ex.date, name: ex.reason, isCustom: true })),
    [exceptions]
  );

  function toggleDayOpen(dayKey: string) {
    setSchedule((prev) => {
      const current = prev[dayKey] || [];
      return {
        ...prev,
        [dayKey]: current.length > 0 ? [] : [{ start: '08:00', end: '18:00' }]
      };
    });
  }

  function updateSlot(dayKey: string, idx: number, field: 'start' | 'end', value: string) {
    setSchedule((prev) => {
      const slots = [...(prev[dayKey] || [])];
      if (!slots[idx]) return prev;
      slots[idx] = { ...slots[idx], [field]: value };
      return { ...prev, [dayKey]: slots };
    });
  }

  function addSecondSlot(dayKey: string) {
    setSchedule((prev) => {
      const slots = [...(prev[dayKey] || [])];
      if (slots.length === 1) {
        slots[0] = { start: slots[0].start || '08:00', end: '12:00' };
        slots.push({ start: '13:30', end: '18:00' });
      }
      return { ...prev, [dayKey]: slots };
    });
  }

  function removeSecondSlot(dayKey: string) {
    setSchedule((prev) => {
      const slots = [...(prev[dayKey] || [])];
      if (slots.length > 1) {
        return {
          ...prev,
          [dayKey]: [{ start: slots[0].start, end: slots[slots.length - 1].end }]
        };
      }
      return prev;
    });
  }

  function handleAddException(e: React.FormEvent) {
    e.preventDefault();
    if (!newExDate) {
      onNotify('Escolha a data da exceção ou feriado no calendário.');
      return;
    }
    if (!newExReason.trim()) {
      onNotify('Informe o motivo do feriado ou horário especial.');
      return;
    }
    if (newExType === 'horario_especial') {
      const openMin = timeToMinutes(newExOpen);
      const closeMin = timeToMinutes(newExClose);
      if (openMin === null || closeMin === null || closeMin <= openMin) {
        onNotify('No horário especial, o horário de término deve ser maior que o de abertura.');
        return;
      }
    }

    const nextItem: ScheduleException = {
      date: newExDate,
      type: newExType,
      reason: newExReason.trim(),
      specialHours:
        newExType === 'horario_especial' ? { open: newExOpen, close: newExClose } : undefined
    };

    setExceptions((prev) => {
      const filtered = prev.filter((ex) => ex.date !== newExDate);
      return [...filtered, nextItem].sort((a, b) => a.date.localeCompare(b.date));
    });
    setNewExDate('');
    setNewExReason('');
    onNotify('Exceção adicionada à lista. Clique em Salvar para confirmar no servidor.');
  }

  function handleRemoveException(date: string) {
    setExceptions((prev) => prev.filter((ex) => ex.date !== date));
  }

  async function handleSaveHours(sourceLabel: 'hours' | 'exceptions') {
    if (!tenantSlug) return;

    for (const day of WEEK_DAYS) {
      const slots = schedule[day.key] || [];
      for (const slot of slots) {
        const sMin = timeToMinutes(slot.start);
        const eMin = timeToMinutes(slot.end);
        if (sMin === null || eMin === null || eMin <= sMin) {
          onNotify(
            `Horário inválido em ${day.label}: o fechamento (${slot.end}) deve ser maior que a abertura (${slot.start}).`
          );
          return;
        }
      }
    }

    setSavingHours(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda/hours`, {
        method: 'PATCH',
        body: JSON.stringify({
          timezone,
          schedule,
          exceptions,
          autoNationalHolidays
        })
      });
      if (res?.businessHours) {
        setTimezone(String(res.businessHours.timezone || timezone));
        setSchedule(normalizeSchedule(res.businessHours.schedule));
        setExceptions(normalizeExceptions(res.businessHours.exceptions));
        setAutoNationalHolidays(res.businessHours.autoNationalHolidays !== false);
      }
      await onRefreshSession();
      onNotify(
        sourceLabel === 'exceptions'
          ? 'Feriados e exceções salvos com sucesso!'
          : 'Horário comercial e fuso horário salvos com sucesso!'
      );
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar horários da empresa.');
    } finally {
      setSavingHours(false);
    }
  }

  function handleThresholdChange(raw: number) {
    if (!Number.isFinite(raw)) return;
    setAlmostFullThresholdPct(Math.max(50, Math.min(99, Math.round(raw))));
  }

  async function handleSaveThreshold() {
    if (!tenantSlug) return;
    const clamped = Math.max(50, Math.min(99, Math.round(Number(almostFullThresholdPct) || 80)));
    setAlmostFullThresholdPct(clamped);
    setSavingThreshold(true);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda/threshold`, {
        method: 'PATCH',
        body: JSON.stringify({ almostFullThresholdPct: clamped })
      });
      if (res?.agendaFeatures?.almostFullThresholdPct !== undefined) {
        setAlmostFullThresholdPct(Number(res.agendaFeatures.almostFullThresholdPct));
      }
      await onRefreshSession();
      onNotify(`Limite "Quase cheio" atualizado para ${clamped}%.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar limite de ocupação.');
    } finally {
      setSavingThreshold(false);
    }
  }

  async function handleSaveService(service: ServiceItemRow) {
    if (!tenantSlug) return;
    const draft = serviceDrafts[service.id];
    if (!draft) return;

    const rawDur = Number(draft.durationMinutes);
    if (!Number.isFinite(rawDur) || rawDur < 15 || rawDur > 480) {
      onNotify('A duração do serviço deve ficar entre 15 e 480 minutos.');
      return;
    }

    const durationMinutes = Math.round(rawDur);
    setSavingServiceId(service.id);
    try {
      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda/services/${service.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          durationMinutes,
          active: draft.active
        })
      });
      const updatedService: ServiceItemRow = res?.service || {
        ...service,
        durationMinutes,
        active: draft.active
      };
      setServices((prev) => prev.map((s) => (s.id === service.id ? { ...s, ...updatedService } : s)));
      setServiceDrafts((prev) => ({
        ...prev,
        [service.id]: {
          durationMinutes: String(updatedService.durationMinutes),
          active: updatedService.active !== false
        }
      }));
      await onRefreshSession();
      onNotify(`Serviço "${service.name}" atualizado (${durationMinutes} min).`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao atualizar duração do serviço.');
    } finally {
      setSavingServiceId(null);
    }
  }

  function handleStartEditProfessional(prof: ProfessionalRow) {
    setConfirmDeleteProfId(null);
    setProfForm({
      id: prof.id,
      name: prof.name || '',
      specialty: prof.specialty || '',
      role: prof.role || 'Especialista',
      phone: prof.phone || '',
      commissionPct: String(Number.isFinite(Number(prof.commissionPct)) ? prof.commissionPct : 30),
      active: prof.active !== false,
      availableScopes: normalizeProfessionalScopes(prof.availableScopes)
    });
  }

  async function handleSaveProfessional(e: React.FormEvent) {
    e.preventDefault();
    if (!tenantSlug) return;
    const cleanName = profForm.name.trim();
    if (cleanName.length < 2) {
      onNotify('Informe o nome do profissional (mínimo 2 caracteres).');
      return;
    }
    const parsedCommission = Number(profForm.commissionPct);
    if (!Number.isFinite(parsedCommission) || parsedCommission < 0 || parsedCommission > 100) {
      onNotify('A comissão deve ser um número entre 0% e 100%.');
      return;
    }

    setSavingProf(true);
    try {
      const payload: Record<string, any> = {
        name: cleanName,
        specialty: profForm.specialty.trim() || null,
        role: profForm.role.trim() || 'Especialista',
        phone: profForm.phone.trim() || null,
        commissionPct: Math.round(parsedCommission * 100) / 100,
        active: profForm.active,
        availableScopes: profForm.availableScopes
      };
      if (profForm.id) {
        payload.id = profForm.id;
      }

      const res = await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda/professionals`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      const savedProf: ProfessionalRow | undefined = res?.professional;
      if (savedProf?.id) {
        setProfessionals((prev) => {
          const exists = prev.some((p) => p.id === savedProf.id);
          const next = exists
            ? prev.map((p) => (p.id === savedProf.id ? savedProf : p))
            : [...prev, savedProf];
          return next.sort((a, b) => a.name.localeCompare(b.name));
        });
      } else {
        await loadAgendaState();
      }
      setProfForm(EMPTY_PROF_FORM);
      await onRefreshSession();
      onNotify(
        profForm.id
          ? `Profissional "${cleanName}" atualizado.`
          : `Profissional "${cleanName}" adicionado à equipe.`
      );
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao salvar profissional.');
    } finally {
      setSavingProf(false);
    }
  }

  async function handleDeleteProfessional(prof: ProfessionalRow) {
    if (!tenantSlug) return;
    setDeletingProfId(prof.id);
    try {
      await apiFetch(`/api/admin/tenants/${tenantSlug}/agenda/professionals/${prof.id}`, {
        method: 'DELETE'
      });
      setProfessionals((prev) => prev.filter((p) => p.id !== prof.id));
      if (profForm.id === prof.id) {
        setProfForm(EMPTY_PROF_FORM);
      }
      setConfirmDeleteProfId(null);
      await onRefreshSession();
      onNotify(`Profissional "${prof.name}" removido.`);
    } catch (err: any) {
      onNotify(err?.message || 'Erro ao remover profissional.');
    } finally {
      setDeletingProfId(null);
    }
  }

  if (loading && services.length === 0 && professionals.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-10 flex items-center justify-center gap-2 text-xs text-[var(--nx-muted)]">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Carregando configurações de agenda da empresa...</span>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="admin-agenda-tab">
      {/* Cabeçalho de contexto da aba */}
      <div className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--nx-text)] truncate">
              Agenda, Horários &amp; Equipe — {tenantName || tenantSlug}
            </h3>
            <p className="text-[11px] text-[var(--nx-muted)] truncate">
              Fuso horário, expediente semanal, feriados, limite de ocupação, serviços e profissionais isolados por empresa.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAgendaState()}
          disabled={loading}
          className="h-9 px-3.5 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] hover:bg-[var(--nx-surface-alt)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {/* ================================================================= */}
      {/* SEÇÃO 1 & 2: HORÁRIO COMERCIAL/FUSO + FERIADOS/EXCEÇÕES           */}
      {/* ================================================================= */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* SEÇÃO 1: Horário Comercial & Fuso Horário */}
        <section
          className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 sm:p-5 space-y-4 flex flex-col justify-between"
          data-testid="admin-agenda-hours-section"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--nx-text)]">
                    1. Horário Comercial &amp; Fuso Horário
                  </h4>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Expediente semanal (0–6) e fuso oficial do atendimento e da IA.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[var(--nx-text)] mb-1.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[var(--nx-muted)]" />
                <span>Fuso horário (IANA)</span>
              </label>
              <CustomSelect
                variant="compact"
                value={timezone}
                onChange={setTimezone}
                options={timezoneOptions}
                testId="admin-agenda-timezone-select"
                className="w-full"
                buttonClassName="w-full h-10 bg-[var(--nx-bg)] rounded-xl"
              />
            </div>

            <div className="space-y-2">
              {WEEK_DAYS.map((day) => {
                const slots = schedule[day.key] || [];
                const isOpen = slots.length > 0;
                return (
                  <div
                    key={day.key}
                    data-testid={`admin-agenda-day-${day.key}`}
                    className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isOpen}
                          aria-label={`Abrir em ${day.label}`}
                          data-testid={`admin-agenda-day-toggle-${day.key}`}
                          onClick={() => toggleDayOpen(day.key)}
                          className="nx-checkbox"
                        >
                          {isOpen && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                        <span className="text-xs font-semibold text-[var(--nx-text)]">
                          {day.label}
                        </span>
                      </div>

                      {isOpen ? (
                        slots.length === 1 ? (
                          <button
                            type="button"
                            onClick={() => addSecondSlot(day.key)}
                            className="text-[11px] font-semibold text-[var(--nx-volt-ink)] hover:underline"
                          >
                            + Intervalo
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeSecondSlot(day.key)}
                            className="text-[11px] font-medium text-[var(--nx-muted)] hover:text-[var(--nx-text)]"
                          >
                            Turno único
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--nx-subtle)]">
                          Fechado
                        </span>
                      )}
                    </div>

                    {isOpen && (
                      <div className="flex flex-wrap items-center gap-2 pl-7">
                        {slots.map((slot, idx) => (
                          <div key={idx} className="inline-flex items-center gap-1.5">
                            <CustomTimePicker
                              value={slot.start}
                              onChange={(val) => updateSlot(day.key, idx, 'start', val)}
                              ariaLabel={`Abertura ${day.label} turno ${idx + 1}`}
                            />
                            <span className="text-[11px] text-[var(--nx-subtle)]">às</span>
                            <CustomTimePicker
                              value={slot.end}
                              onChange={(val) => updateSlot(day.key, idx, 'end', val)}
                              ariaLabel={`Fechamento ${day.label} turno ${idx + 1}`}
                            />
                            {idx === 0 && slots.length > 1 && (
                              <span className="text-[11px] text-[var(--nx-subtle)] mx-0.5">e</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--nx-border)] flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveHours('hours')}
              disabled={savingHours}
              data-testid="admin-agenda-save-hours-btn"
              className="nx-btn-primary h-10 px-4 text-xs inline-flex items-center gap-2 disabled:opacity-50"
            >
              {savingHours ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar horários e fuso</span>
            </button>
          </div>
        </section>

        {/* SEÇÃO 2: Feriados, Exceções & Horário Especial */}
        <section
          className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 sm:p-5 space-y-4 flex flex-col justify-between"
          data-testid="admin-agenda-exceptions-section"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
                  <CalendarOff className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--nx-text)]">
                    2. Feriados, Exceções &amp; Horário Especial
                  </h4>
                  <p className="text-[11px] text-[var(--nx-muted)]">
                    Datas fechadas, plantões ou expedientes diferenciados sobrepõem o semanal.
                  </p>
                </div>
              </div>
            </div>

            {/* Toggle autoNationalHolidays */}
            <div
              onClick={() => setAutoNationalHolidays((v) => !v)}
              className="p-3 rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] flex items-center justify-between gap-3 cursor-pointer hover:border-[var(--nx-border-strong)] transition-colors"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--nx-text)]">
                  Fechar automaticamente nos feriados nacionais
                </div>
                <div className="text-[11px] text-[var(--nx-muted)]">
                  Você pode abrir qualquer feriado adicionando uma exceção de Horário Especial abaixo.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoNationalHolidays}
                aria-label="Fechar automaticamente nos feriados nacionais"
                data-testid="admin-agenda-auto-holidays-toggle"
                onClick={(e) => {
                  e.stopPropagation();
                  setAutoNationalHolidays((v) => !v);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                  autoNationalHolidays
                    ? 'bg-[var(--nx-primary)] border-transparent'
                    : 'bg-[var(--nx-surface-alt)] border-[var(--nx-border-strong)]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                    autoNationalHolidays
                      ? 'translate-x-5 bg-[var(--nx-primary-fg)]'
                      : 'translate-x-1 bg-[var(--nx-subtle)]'
                  }`}
                />
              </button>
            </div>

            {/* Formulário de nova exceção */}
            <form
              onSubmit={handleAddException}
              className="p-3.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                    Data da exceção / feriado
                  </label>
                  <CustomDatePicker
                    value={newExDate}
                    onChange={setNewExDate}
                    placeholder="Escolher data"
                    ariaLabel="Data da exceção"
                    customHolidays={calendarCustomHolidays}
                    onHolidayDetected={(holName) => {
                      if (!newExReason.trim()) setNewExReason(holName);
                    }}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                    Tipo de exceção
                  </label>
                  <CustomSelect
                    variant="compact"
                    value={newExType}
                    onChange={(val) => setNewExType(val as 'closed' | 'horario_especial')}
                    options={[
                      { value: 'closed', label: 'Fechado o dia todo' },
                      { value: 'horario_especial', label: 'Horário especial' }
                    ]}
                    testId="admin-agenda-exception-type-select"
                    className="w-full"
                    buttonClassName="w-full h-10 bg-[var(--nx-surface)] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                  Motivo / descrição
                </label>
                <input
                  type="text"
                  value={newExReason}
                  onChange={(e) => setNewExReason(e.target.value)}
                  data-testid="admin-agenda-exception-reason-input"
                  placeholder="Ex: Feriado Municipal, Plantão de Sábado, Recesso..."
                  className="w-full h-10 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
                />
              </div>

              {newExType === 'horario_especial' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="text-[11px] font-medium text-[var(--nx-muted)]">
                    Expediente especial:
                  </span>
                  <CustomTimePicker
                    value={newExOpen}
                    onChange={setNewExOpen}
                    ariaLabel="Abertura horário especial"
                  />
                  <span className="text-[11px] text-[var(--nx-subtle)]">às</span>
                  <CustomTimePicker
                    value={newExClose}
                    onChange={setNewExClose}
                    ariaLabel="Fechamento horário especial"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  data-testid="admin-agenda-add-exception-btn"
                  className="h-9 px-3.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-semibold text-[var(--nx-text)] inline-flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar exceção</span>
                </button>
              </div>
            </form>

            {/* Lista de exceções */}
            <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
              {exceptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-[var(--nx-muted)] rounded-xl border border-dashed border-[var(--nx-border)]">
                  Nenhuma exceção ou horário especial cadastrado.
                </div>
              ) : (
                exceptions.map((ex) => (
                  <div
                    key={ex.date}
                    className="p-3 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[var(--nx-text)] tabular-data">
                          {formatDateBr(ex.date)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-data ${
                            ex.type === 'closed'
                              ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                              : 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25'
                          }`}
                        >
                          {ex.type === 'closed'
                            ? 'Fechado'
                            : `Especial ${ex.specialHours?.open || ''}–${ex.specialHours?.close || ''}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--nx-muted)] truncate mt-0.5">
                        {ex.reason}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveException(ex.date)}
                      aria-label={`Remover exceção ${formatDateBr(ex.date)}`}
                      className="p-1.5 rounded-lg text-[var(--nx-subtle)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                      title="Remover exceção"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--nx-border)] flex justify-end">
            <button
              type="button"
              onClick={() => void handleSaveHours('exceptions')}
              disabled={savingHours}
              data-testid="admin-agenda-save-exceptions-btn"
              className="nx-btn-primary h-10 px-4 text-xs inline-flex items-center gap-2 disabled:opacity-50"
            >
              {savingHours ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar exceções</span>
            </button>
          </div>
        </section>
      </div>

      {/* ================================================================= */}
      {/* SEÇÃO 3: LIMITE "QUASE CHEIO" (almostFullThresholdPct)            */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 sm:p-5 space-y-4"
        data-testid="admin-agenda-threshold-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[var(--nx-text)]">
                3. Limite &quot;Quase Cheio&quot; da Agenda
              </h4>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Percentual de ocupação diária (50–99%) em que o dia muda de &quot;Disponível&quot; para &quot;Quase cheio&quot;.
              </p>
            </div>
          </div>

          <span
            data-testid="admin-agenda-threshold-badge"
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-amber-500/14 text-amber-800 dark:text-amber-300 border border-amber-500/35 text-xs font-bold tabular-data"
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            {almostFullThresholdPct}%
          </span>
        </div>

        <div className="p-4 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <input
              type="range"
              min={50}
              max={99}
              step={1}
              value={almostFullThresholdPct}
              onChange={(e) => handleThresholdChange(Number(e.target.value))}
              aria-label="Limite de ocupação Quase Cheio"
              data-testid="admin-agenda-threshold-slider"
              className="flex-1 accent-[#0A0A0B] dark:accent-[#D4FF00] cursor-pointer"
            />
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="number"
                min={50}
                max={99}
                value={almostFullThresholdPct}
                onChange={(e) => handleThresholdChange(Number(e.target.value))}
                aria-label="Valor percentual Quase Cheio"
                data-testid="admin-agenda-threshold-input"
                className="w-20 h-9 px-2.5 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs font-bold text-[var(--nx-text)] tabular-data text-center focus:outline-none focus:border-[var(--nx-primary)]"
              />
              <span className="text-xs font-semibold text-[var(--nx-muted)]">%</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[var(--nx-muted)] mr-1">Atalhos:</span>
              {THRESHOLD_PRESETS.map((presetVal) => {
                const isActive = almostFullThresholdPct === presetVal;
                return (
                  <button
                    key={presetVal}
                    type="button"
                    onClick={() => setAlmostFullThresholdPct(presetVal)}
                    data-testid={`admin-agenda-threshold-preset-${presetVal}`}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-bold tabular-data border transition-colors ${
                      isActive
                        ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border-[var(--nx-volt-border)]'
                        : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border)] hover:text-[var(--nx-text)]'
                    }`}
                  >
                    {presetVal}%
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void handleSaveThreshold()}
              disabled={savingThreshold}
              data-testid="admin-agenda-save-threshold-btn"
              className="nx-btn-primary h-9 px-4 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {savingThreshold ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar limite</span>
            </button>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* SEÇÃO 4: DURAÇÃO PADRÃO POR SERVIÇO (ServiceItem)                 */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] overflow-hidden"
        data-testid="admin-agenda-services-section"
      >
        <div className="p-4 sm:p-5 border-b border-[var(--nx-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[var(--nx-text)]">
                4. Duração Padrão por Serviço
              </h4>
              <p className="text-[11px] text-[var(--nx-muted)]">
                Tempo reservado na agenda para cada serviço cadastrado (15 a 480 min) e status ativo.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] text-[11px] font-semibold text-[var(--nx-muted)] tabular-data">
            {services.length} {services.length === 1 ? 'serviço' : 'serviços'}
          </span>
        </div>

        {services.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--nx-muted)]">
            Nenhum serviço cadastrado para esta empresa ainda.
          </div>
        ) : (
          <div className="divide-y divide-[var(--nx-border)]">
            {services.map((srv) => {
              const draft = serviceDrafts[srv.id] || {
                durationMinutes: String(srv.durationMinutes || 30),
                active: srv.active !== false
              };
              const isSavingThis = savingServiceId === srv.id;
              return (
                <div
                  key={srv.id}
                  data-testid={`admin-agenda-service-row-${srv.id}`}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[var(--nx-text)] truncate">
                        {srv.name}
                      </span>
                      {srv.category && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-bg)] border border-[var(--nx-border)] text-[var(--nx-muted)]">
                          {srv.category}
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          draft.active
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                        }`}
                      >
                        {draft.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--nx-muted)] mt-0.5 tabular-data">
                      Valor: {formatCurrencyBr(srv.price)} · Atual: {srv.durationMinutes} min
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div className="inline-flex items-center gap-1.5">
                      <label className="text-[11px] text-[var(--nx-muted)]">Duração</label>
                      <input
                        type="number"
                        min={15}
                        max={480}
                        value={draft.durationMinutes}
                        onChange={(e) =>
                          setServiceDrafts((prev) => ({
                            ...prev,
                            [srv.id]: { ...draft, durationMinutes: e.target.value }
                          }))
                        }
                        data-testid={`admin-agenda-service-duration-${srv.id}`}
                        className="w-20 h-9 px-2.5 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border-strong)] text-xs font-semibold text-[var(--nx-text)] tabular-data text-center focus:outline-none focus:border-[var(--nx-primary)]"
                      />
                      <span className="text-[11px] text-[var(--nx-muted)]">min</span>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft.active}
                      aria-label={`Ativar serviço ${srv.name}`}
                      onClick={() =>
                        setServiceDrafts((prev) => ({
                          ...prev,
                          [srv.id]: { ...draft, active: !draft.active }
                        }))
                      }
                      data-testid={`admin-agenda-service-active-${srv.id}`}
                      className={`h-9 px-3 rounded-xl border text-[11px] font-semibold transition-colors ${
                        draft.active
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                      }`}
                    >
                      {draft.active ? 'Ativo' : 'Pausado'}
                    </button>

                    <button
                      type="button"
                      disabled={isSavingThis}
                      onClick={() => void handleSaveService(srv)}
                      data-testid={`admin-agenda-service-save-${srv.id}`}
                      className="h-9 px-3.5 rounded-xl bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {isSavingThis ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Salvar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* SEÇÃO 5: PROFISSIONAIS / EQUIPE (Professional CRUD)               */}
      {/* ================================================================= */}
      <section
        className="rounded-2xl border border-[var(--nx-border)] bg-[var(--nx-surface)] p-4 sm:p-5 space-y-4"
        data-testid="admin-agenda-professionals-section"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="nx-icon-tile nx-icon-tile--sm shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-[var(--nx-text)]">
                5. Profissionais / Equipe
              </h4>
              <p className="text-[11px] text-[var(--nx-muted)]">
                A quantidade de profissionais ativos define a capacidade simultânea de atendimentos da agenda.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full border border-[var(--nx-border)] bg-[var(--nx-bg)] text-[11px] font-semibold text-[var(--nx-muted)] tabular-data">
            {professionals.filter((p) => p.active !== false).length} ativos / {professionals.length} total
          </span>
        </div>

        {/* Formulário Adicionar / Editar Profissional */}
        <form
          onSubmit={handleSaveProfessional}
          className="p-4 rounded-xl bg-[var(--nx-bg)] border border-[var(--nx-border)] space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--nx-text)]">
              <UserPlus className="w-3.5 h-3.5 text-[var(--nx-volt-ink)]" />
              <span>{profForm.id ? 'Editar profissional' : 'Adicionar profissional'}</span>
            </div>
            {profForm.id && (
              <button
                type="button"
                onClick={() => setProfForm(EMPTY_PROF_FORM)}
                className="text-[11px] font-semibold text-[var(--nx-muted)] hover:text-[var(--nx-text)] inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" /> Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-4">
              <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                Nome completo *
              </label>
              <input
                type="text"
                value={profForm.name}
                onChange={(e) => setProfForm((prev) => ({ ...prev, name: e.target.value }))}
                data-testid="admin-agenda-prof-name-input"
                placeholder="Ex: Dr. João Silva ou Equipe 01"
                className="w-full h-9 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                Função / Cargo
              </label>
              <input
                type="text"
                value={profForm.role}
                onChange={(e) => setProfForm((prev) => ({ ...prev, role: e.target.value }))}
                data-testid="admin-agenda-prof-role-input"
                placeholder="Ex: Especialista, Técnico"
                className="w-full h-9 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                Especialidade
              </label>
              <input
                type="text"
                value={profForm.specialty}
                onChange={(e) => setProfForm((prev) => ({ ...prev, specialty: e.target.value }))}
                data-testid="admin-agenda-prof-specialty-input"
                placeholder="Ex: Hidrojateamento, Estética, Avaliação..."
                className="w-full h-9 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] focus:outline-none focus:border-[var(--nx-primary)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-4">
              <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                Telefone / WhatsApp
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={profForm.phone}
                onChange={(e) => setProfForm((prev) => ({ ...prev, phone: e.target.value }))}
                data-testid="admin-agenda-prof-phone-input"
                placeholder="(51) 99999-9999"
                className="w-full h-9 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] tabular-data focus:outline-none focus:border-[var(--nx-primary)]"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-[10.5px] font-semibold text-[var(--nx-muted)] mb-1">
                Comissão (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={profForm.commissionPct}
                onChange={(e) => setProfForm((prev) => ({ ...prev, commissionPct: e.target.value }))}
                data-testid="admin-agenda-prof-commission-input"
                className="w-full h-9 px-3 rounded-xl bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] text-xs text-[var(--nx-text)] tabular-data focus:outline-none focus:border-[var(--nx-primary)]"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="button"
                role="switch"
                aria-checked={profForm.active}
                onClick={() => setProfForm((prev) => ({ ...prev, active: !prev.active }))}
                data-testid="admin-agenda-prof-active-toggle"
                className={`w-full h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                  profForm.active
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-[var(--nx-surface)] text-[var(--nx-muted)] border-[var(--nx-border-strong)]'
                }`}
              >
                {profForm.active ? 'Ativo' : 'Inativo'}
              </button>
            </div>

            <div className="sm:col-span-3 flex justify-end">
              <button
                type="submit"
                disabled={savingProf}
                data-testid="admin-agenda-prof-save-btn"
                className="nx-btn-primary w-full h-9 px-4 text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {savingProf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{profForm.id ? 'Atualizar' : 'Salvar profissional'}</span>
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--nx-border)] space-y-2">
            <div className="text-[10.5px] font-semibold text-[var(--nx-muted)]">
              Onde pode ser selecionado
            </div>
            <div className="flex flex-wrap gap-2">
              {PROFESSIONAL_SCOPE_OPTIONS.map((opt) => {
                const checked = profForm.availableScopes.includes(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    data-testid={`admin-agenda-prof-scope-${opt.key}`}
                    onClick={() =>
                      setProfForm((prev) => ({
                        ...prev,
                        availableScopes: checked
                          ? prev.availableScopes.filter((s) => s !== opt.key)
                          : [...prev.availableScopes, opt.key]
                      }))
                    }
                    className={`h-8 px-3 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-2 transition-colors ${
                      checked
                        ? 'border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/45 text-[var(--nx-text)]'
                        : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-muted)]'
                    }`}
                  >
                    <span className="nx-checkbox !w-4 !h-4" aria-hidden="true">
                      {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span>{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </form>

        {/* Lista de profissionais */}
        {professionals.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--nx-muted)] rounded-xl border border-dashed border-[var(--nx-border)]">
            Nenhum profissional cadastrado ainda para esta empresa.
          </div>
        ) : (
          <div className="divide-y divide-[var(--nx-border)] rounded-xl border border-[var(--nx-border)] bg-[var(--nx-bg)] overflow-hidden">
            {professionals.map((prof) => {
              const isConfirmingDelete = confirmDeleteProfId === prof.id;
              const isDeleting = deletingProfId === prof.id;
              return (
                <div
                  key={prof.id}
                  data-testid={`admin-agenda-prof-row-${prof.id}`}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[var(--nx-text)]">{prof.name}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--nx-surface)] border border-[var(--nx-border)] text-[var(--nx-muted)]">
                        {prof.role || 'Especialista'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          prof.active !== false
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                            : 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25'
                        }`}
                      >
                        {prof.active !== false ? 'Ativo' : 'Inativo'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--nx-muted)] mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {prof.specialty && <span>{prof.specialty}</span>}
                      {prof.phone && <span className="tabular-data">{prof.phone}</span>}
                      <span className="tabular-data">Comissão: {prof.commissionPct ?? 30}%</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDeleteProfessional(prof)}
                          data-testid={`admin-agenda-prof-confirm-delete-${prof.id}`}
                          className="h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {isDeleting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
                          <span>Confirmar</span>
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteProfId(null)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[11px] font-semibold text-[var(--nx-text)]"
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEditProfessional(prof)}
                          data-testid={`admin-agenda-prof-edit-${prof.id}`}
                          className="h-8 px-2.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-[11px] font-semibold text-[var(--nx-text)] inline-flex items-center gap-1 transition-colors"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProfId(prof.id)}
                          data-testid={`admin-agenda-prof-delete-${prof.id}`}
                          className="h-8 w-8 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20 inline-flex items-center justify-center transition-colors"
                          aria-label={`Remover ${prof.name}`}
                          title="Remover profissional"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default AdminAgendaTab;
