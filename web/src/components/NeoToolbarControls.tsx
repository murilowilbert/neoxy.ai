import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownAZ,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ArrowUpZA,
  Calendar,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  History
} from 'lucide-react';

export interface NeoSortOption {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const MONTH_LABELS_PT = [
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

export const BILLING_SORT_OPTIONS: NeoSortOption[] = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'due_asc', label: 'Vencimento próximo', icon: CalendarClock },
  { key: 'amount_desc', label: 'Valor decrescente', icon: ArrowDownWideNarrow },
  { key: 'amount_asc', label: 'Valor crescente', icon: ArrowUpNarrowWide },
  { key: 'oldest', label: 'Mais antigos', icon: History },
  { key: 'alpha_asc', label: 'Alfabético (A–Z)', icon: ArrowDownAZ },
  { key: 'alpha_desc', label: 'Alfabético (Z–A)', icon: ArrowUpZA }
];

export const CLIENT_HISTORY_SORT_OPTIONS: NeoSortOption[] = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'due_asc', label: 'Vencimento próximo', icon: CalendarClock },
  { key: 'amount_desc', label: 'Valor decrescente', icon: ArrowDownWideNarrow },
  { key: 'amount_asc', label: 'Valor crescente', icon: ArrowUpNarrowWide },
  { key: 'oldest', label: 'Mais antigos', icon: History }
];

export const CLIENT_SALES_SORT_OPTIONS: NeoSortOption[] = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'amount_desc', label: 'Maior valor', icon: ArrowDownWideNarrow },
  { key: 'amount_asc', label: 'Menor valor', icon: ArrowUpNarrowWide },
  { key: 'oldest', label: 'Mais antigos', icon: History }
];

export const DASHBOARD_SORT_OPTIONS: NeoSortOption[] = [
  { key: 'recent', label: 'Mais recentes', icon: Clock },
  { key: 'alpha-asc', label: 'Nome (A–Z)', icon: ArrowDownAZ },
  { key: 'alpha-desc', label: 'Nome (Z–A)', icon: ArrowUpZA },
  { key: 'price-desc', label: 'Maior valor', icon: ArrowDownWideNarrow }
];

export const AGENDA_SCOPE_OPTIONS: NeoSortOption[] = [
  { key: 'day', label: 'Dia selecionado', icon: Clock },
  { key: 'upcoming', label: 'Mostrar todos', icon: ArrowDownWideNarrow }
];

function clampPopoverPos(x: number, y: number, w = 224, h = 280) {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  return {
    left: Math.max(10, Math.min(x, vw - w - 10)),
    top: Math.max(10, Math.min(y, vh - h - 10))
  };
}

export function getTodayIsoBrt(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function formatMonthDisplay(
  value: string,
  allLabel = 'Todos',
  currentYear = Number(getTodayIsoBrt().slice(0, 4)) || new Date().getFullYear()
): string {
  if (!value || value === 'all') return allLabel;
  const [yr, mo] = value.split('-');
  const idx = Number(mo) - 1;
  const label = MONTH_LABELS_PT[idx] || value;
  return Number(yr) === currentYear ? label : `${label.slice(0, 3)}/${yr.slice(2)}`;
}

interface NeoSortButtonProps {
  value: string;
  options: NeoSortOption[];
  onChange: (nextKey: string) => void;
  defaultLabel?: string;
  defaultIcon?: React.ComponentType<{ className?: string }>;
  resetKey?: string | number;
  testId?: string;
  buttonClassName?: string;
  className?: string;
  dropdownWidth?: number;
  align?: 'left' | 'right';
}

export const NeoSortButton: React.FC<NeoSortButtonProps> = ({
  value,
  options,
  onChange,
  defaultLabel = 'Filtrar',
  defaultIcon: DefaultIcon = Filter,
  resetKey,
  testId,
  buttonClassName = 'nx-btn-sort h-10 pl-3 pr-2.5 text-xs inline-flex items-center gap-2 leading-none whitespace-nowrap shrink-0',
  className = '',
  dropdownWidth = 220,
  align = 'left'
}) => {
  const [open, setOpen] = useState(false);
  const [hasSelected, setHasSelected] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHasSelected(false);
    setOpen(false);
  }, [resetKey]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeOption = useMemo(
    () => options.find((o) => o.key === value) || options[0],
    [options, value]
  );

  const showOptionState = hasSelected || (options.length > 0 && value !== options[0].key);
  const TriggerIcon = showOptionState ? activeOption.icon : DefaultIcon;
  const triggerLabel = showOptionState ? activeOption.label : defaultLabel;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          const rect = btnRef.current?.getBoundingClientRect();
          if (rect) {
            const estimatedHeight = Math.min(options.length * 38 + 20, 320);
            const rawLeft = align === 'right' ? rect.right - dropdownWidth : rect.left;
            setPos(clampPopoverPos(rawLeft, rect.bottom + 6, dropdownWidth, estimatedHeight));
          }
          setOpen((o) => !o);
        }}
        className={`${buttonClassName} ${showOptionState ? 'nx-btn-sort--active' : ''}${className ? ` ${className}` : ''}`}
      >
        <TriggerIcon
          className={`w-4 h-4 shrink-0 ${showOptionState ? 'text-[var(--nx-primary)]' : ''}`}
        />
        <span className="truncate leading-none">{triggerLabel}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0 -ml-0.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            data-testid={testId ? `${testId}-menu` : undefined}
            style={{ left: pos.left, top: pos.top, width: dropdownWidth }}
            className="fixed z-[10050] rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            {options.map((opt) => {
              const Icon = opt.icon;
              const isActive = value === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  data-testid={testId ? `${testId}-opt-${opt.key}` : undefined}
                  onClick={() => {
                    setHasSelected(true);
                    onChange(opt.key);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] font-semibold'
                      : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate leading-none">{opt.label}</span>
                  </span>
                  {isActive && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};

interface NeoMonthPickerButtonProps {
  value: string; // 'YYYY-MM' | 'all'
  onChange: (nextValue: string) => void;
  allLabel?: string;
  testId?: string;
  buttonClassName?: string;
}

export const NeoMonthPickerButton: React.FC<NeoMonthPickerButtonProps> = ({
  value,
  onChange,
  allLabel = 'Todos',
  testId,
  buttonClassName = 'nx-btn-sort h-10 pl-3 pr-2.5 text-xs inline-flex items-center gap-2 leading-none whitespace-nowrap shrink-0'
}) => {
  const currentYear = useMemo(() => Number(getTodayIsoBrt().slice(0, 4)) || new Date().getFullYear(), []);
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState<number>(() => {
    const match = String(value || '').match(/^(\d{4})-/);
    return match ? Number(match[1]) : currentYear;
  });
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const match = String(value || '').match(/^(\d{4})-/);
    if (match) setPickerYear(Number(match[1]));
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const displayLabel = useMemo(
    () => formatMonthDisplay(value, allLabel, currentYear),
    [value, allLabel, currentYear]
  );

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          const rect = btnRef.current?.getBoundingClientRect();
          if (rect) setPos(clampPopoverPos(rect.right - 260, rect.bottom + 6, 260, 280));
          setOpen((o) => !o);
        }}
        className={buttonClassName}
      >
        <Calendar className="w-4 h-4 text-[var(--nx-primary)] shrink-0" />
        <span className="truncate leading-none">{displayLabel}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0 -ml-0.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            data-testid={testId ? `${testId}-menu` : undefined}
            style={{ left: pos.left, top: pos.top }}
            className="fixed z-[10050] w-64 rounded-2xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-3 space-y-3"
          >
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setPickerYear((y) => y - 1)}
                className="w-7 h-7 rounded-lg border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
                aria-label="Ano anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-bold text-[var(--nx-text)] tabular-data">{pickerYear}</span>
              <button
                type="button"
                onClick={() => setPickerYear((y) => y + 1)}
                className="w-7 h-7 rounded-lg border border-[var(--nx-border)] flex items-center justify-center text-[var(--nx-text)] hover:border-[var(--nx-primary)]"
                aria-label="Próximo ano"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {MONTH_LABELS_PT.map((mName, idx) => {
                const monthValue = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                const selected = value === monthValue;
                return (
                  <button
                    key={monthValue}
                    type="button"
                    onClick={() => {
                      onChange(monthValue);
                      setOpen(false);
                    }}
                    className={`py-2 px-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      selected
                        ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                        : 'bg-[var(--nx-bg)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] border border-transparent'
                    }`}
                  >
                    {mName.slice(0, 3)}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="billing-month-all-btn"
              onClick={() => {
                onChange('all');
                setOpen(false);
              }}
              className={`w-full py-2 rounded-lg text-xs font-bold border transition-colors ${
                value === 'all'
                  ? 'bg-[#0A0A0B] text-[#D4FF00] border-[#0A0A0B] dark:bg-[#D4FF00] dark:text-[#0A0A0B]'
                  : 'border-[var(--nx-border-strong)] bg-[var(--nx-bg)] text-[var(--nx-text)] hover:border-[var(--nx-primary)]'
              }`}
            >
              {allLabel}
            </button>
          </div>,
          document.body
        )}
    </>
  );
};

export interface NeoStatusDotOption {
  key: string;
  label: string;
  dotClass: string;
}

interface NeoStatusDotFilterButtonProps {
  value: string;
  options: NeoStatusDotOption[];
  onChange: (nextKey: string) => void;
  allKey?: string;
  testId?: string;
  ariaLabel?: string;
  buttonClassName?: string;
  dropdownWidth?: number;
  align?: 'left' | 'right';
}

export const NeoStatusDotFilterButton: React.FC<NeoStatusDotFilterButtonProps> = ({
  value,
  options,
  onChange,
  allKey = 'ALL',
  testId,
  ariaLabel,
  buttonClassName = 'nx-btn-sort h-10 px-2.5 inline-flex items-center justify-center gap-1.5 leading-none whitespace-nowrap shrink-0',
  dropdownWidth = 200,
  align = 'left'
}) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeOption = useMemo(
    () => options.find((o) => o.key === value) || options[0],
    [options, value]
  );

  const isFiltered = value !== allKey;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-testid={testId}
        title={`Status: ${activeOption?.label || ''}`}
        aria-label={ariaLabel || `Status: ${activeOption?.label || ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={(e) => {
          e.stopPropagation();
          const rect = btnRef.current?.getBoundingClientRect();
          if (rect) {
            const estimatedHeight = Math.min(options.length * 38 + 20, 320);
            const rawLeft = align === 'right' ? rect.right - dropdownWidth : rect.left;
            setPos(clampPopoverPos(rawLeft, rect.bottom + 6, dropdownWidth, estimatedHeight));
          }
          setOpen((o) => !o);
        }}
        className={`${buttonClassName} ${isFiltered ? 'nx-btn-sort--active' : ''}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${activeOption?.dotClass || 'bg-zinc-400'}`}
          aria-hidden="true"
        />
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0 -ml-0.5" />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onClick={(e) => e.stopPropagation()}
            data-testid={testId ? `${testId}-menu` : undefined}
            style={{ left: pos.left, top: pos.top, width: dropdownWidth }}
            className="fixed z-[10050] rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] shadow-xl p-1.5 space-y-0.5"
          >
            {options.map((opt) => {
              const isActive = value === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  data-testid={testId ? `${testId}-opt-${opt.key}` : undefined}
                  onClick={() => {
                    onChange(opt.key);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] font-semibold'
                      : 'text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate leading-none">{opt.label}</span>
                  </span>
                  {isActive && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
};
