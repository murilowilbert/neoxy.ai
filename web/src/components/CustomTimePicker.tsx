import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock, X } from 'lucide-react';
import { motion, type PanInfo } from 'motion/react';

interface CustomTimePickerProps {
  value: string;
  onChange: (nextVal: string) => void;
  ariaLabel?: string;
  variant?: 'default' | 'embedded';
  className?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const QUICK_MINUTES = ['00', '15', '30', '45'];

function parseTime(val: string): { hour: string; minute: string } {
  const match = String(val || '').match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { hour: '08', minute: '00' };
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return {
    hour: String(h).padStart(2, '0'),
    minute: String(m).padStart(2, '0')
  };
}

function normalizeTypedTime(raw: string, fallback: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) return fallback;
  let h = 0;
  let m = 0;
  if (digits.length <= 2) {
    h = Number(digits);
    m = 0;
  } else if (digits.length === 3) {
    h = Number(digits.slice(0, 1));
    m = Number(digits.slice(1, 3));
  } else {
    h = Number(digits.slice(0, 2));
    m = Number(digits.slice(2, 4));
  }
  h = Math.min(23, Math.max(0, h));
  m = Math.min(59, Math.max(0, m));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Seletor de horário oficial NEO (substitui o <input type="time"> nativo do navegador).
 * Permite digitar diretamente (ex: 0830 -> 08:30) ou escolher na lista flutuante em Portal
 * estilizada com a paleta NEO Volt, Preto Real e Modo Claro.
 */
export const CustomTimePicker: React.FC<CustomTimePickerProps> = ({
  value,
  onChange,
  ariaLabel = 'Selecionar horário',
  variant = 'default',
  className = ''
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || '08:00');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourColRef = useRef<HTMLDivElement>(null);
  const minColRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number }>({
    left: 0
  });

  const { hour: selectedHour, minute: selectedMinute } = parseTime(value);

  useEffect(() => {
    setDraft(value || '08:00');
  }, [value]);

  function updatePosition() {
    const el = wrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 204;
    const popH = 292;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < popH && rect.top > spaceBelow;
    const maxLeft = window.innerWidth - popW - 12;
    const left = Math.max(12, Math.min(rect.left, maxLeft));

    if (openUp) {
      setPos({ bottom: window.innerHeight - rect.top + 6, left });
    } else {
      setPos({ top: rect.bottom + 6, left });
    }
  }

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();

    // Centraliza a hora e minuto selecionados nas colunas ao abrir
    requestAnimationFrame(() => {
      const hBtn = hourColRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
      const mBtn = minColRef.current?.querySelector<HTMLElement>('[data-selected="true"]');
      if (hBtn && hourColRef.current) {
        hourColRef.current.scrollTop =
          hBtn.offsetTop - hourColRef.current.clientHeight / 2 + hBtn.clientHeight / 2;
      }
      if (mBtn && minColRef.current) {
        minColRef.current.scrollTop =
          mBtn.offsetTop - minColRef.current.clientHeight / 2 + mBtn.clientHeight / 2;
      }
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    const handleRelayout = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleRelayout);
    window.addEventListener('scroll', handleRelayout, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleRelayout);
      window.removeEventListener('scroll', handleRelayout, true);
    };
  }, [open]);

  function commitTime(nextHour: string, nextMinute: string) {
    const formatted = `${nextHour}:${nextMinute}`;
    setDraft(formatted);
    onChange(formatted);
  }

  function handleDraftChange(raw: string) {
    // Permite digitar dígitos e ":" livremente (até 5 caracteres)
    const cleaned = raw.replace(/[^\d:]/g, '').slice(0, 5);
    setDraft(cleaned);
    if (/^\d{2}:\d{2}$/.test(cleaned)) {
      const parsed = parseTime(cleaned);
      onChange(`${parsed.hour}:${parsed.minute}`);
    }
  }

  function handleDraftBlur() {
    const normalized = normalizeTypedTime(draft, `${selectedHour}:${selectedMinute}`);
    setDraft(normalized);
    if (normalized !== value) {
      onChange(normalized);
    }
  }

  const popoverPortal =
    open &&
    createPortal(
      isMobile ? (
        <div
          className="fixed inset-0 z-[9999] flex flex-col justify-end"
          data-testid="neo-time-picker-mobile-overlay"
        >
          <div
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
          />
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.08, bottom: 0.42 }}
            onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
              if (info.offset.y > 75 || info.velocity.y > 320) setOpen(false);
            }}
            className="relative z-10 w-full rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] px-4 pt-3 flex flex-col"
            style={{ paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' }}
          >
            <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />

            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-[var(--nx-text)]">{ariaLabel}</span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-data bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)]">
                  {selectedHour}:{selectedMinute}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fechar seletor de horário"
                className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pb-1.5 border-b border-[var(--nx-border)] text-[11px] font-bold uppercase tracking-wider text-[var(--nx-subtle)] text-center">
              <span>Hora</span>
              <span>Minuto</span>
            </div>

            <div className="grid grid-cols-2 gap-2 py-2.5">
              <div ref={hourColRef} className="nx-time-col h-52 overflow-y-auto space-y-1.5 pr-1">
                {HOURS.map((h) => {
                  const isSelected = h === selectedHour;
                  return (
                    <button
                      key={h}
                      type="button"
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => commitTime(h, selectedMinute)}
                      className={`w-full h-11 rounded-xl text-base font-semibold tabular-data transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] font-bold'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border border-[var(--nx-border)]'
                      }`}
                    >
                      {h}h
                    </button>
                  );
                })}
              </div>
              <div
                ref={minColRef}
                className="nx-time-col h-52 overflow-y-auto space-y-1.5 pl-1 border-l border-[var(--nx-border)]"
              >
                {MINUTES.map((m) => {
                  const isSelected = m === selectedMinute;
                  return (
                    <button
                      key={m}
                      type="button"
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => commitTime(selectedHour, m)}
                      className={`w-full h-11 rounded-xl text-base font-semibold tabular-data transition-all active:scale-95 ${
                        isSelected
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] font-bold'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border border-[var(--nx-border)]'
                      }`}
                    >
                      :{m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 pt-2 pb-3 border-t border-[var(--nx-border)]">
              {QUICK_MINUTES.map((qm) => (
                <button
                  key={qm}
                  type="button"
                  onClick={() => commitTime(selectedHour, qm)}
                  className={`h-10 rounded-xl text-xs font-bold tabular-data border transition-colors ${
                    selectedMinute === qm
                      ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border-[var(--nx-volt-border)]'
                      : 'bg-[var(--nx-bg)] text-[var(--nx-muted)] border-[var(--nx-border)]'
                  }`}
                >
                  :{qm}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="nx-btn-primary w-full h-11 text-sm"
            >
              Confirmar {selectedHour}:{selectedMinute}
            </button>
          </motion.div>
        </div>
      ) : (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={ariaLabel}
          className="nx-time-popover animate-slide-down"
          style={{
            position: 'fixed',
            top: pos.top !== undefined ? `${pos.top}px` : undefined,
            bottom: pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
            left: `${pos.left}px`,
            width: '204px',
            zIndex: 9999
          }}
        >
        <div className="grid grid-cols-2 gap-1.5 px-2 pt-2 pb-1.5 border-b border-[var(--nx-border)] text-[10px] font-semibold uppercase tracking-wider text-[var(--nx-subtle)] text-center">
          <span>Hora</span>
          <span>Min</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-2">
          <div
            ref={hourColRef}
            className="nx-time-col h-44 overflow-y-auto space-y-1 pr-0.5"
          >
            {HOURS.map((h) => {
              const isSelected = h === selectedHour;
              return (
                <button
                  key={h}
                  type="button"
                  data-selected={isSelected ? 'true' : undefined}
                  onClick={() => commitTime(h, selectedMinute)}
                  className={`nx-time-cell ${isSelected ? 'nx-time-cell--selected' : ''}`}
                >
                  {h}
                </button>
              );
            })}
          </div>

          <div
            ref={minColRef}
            className="nx-time-col h-44 overflow-y-auto space-y-1 pl-0.5 border-l border-[var(--nx-border)]"
          >
            {MINUTES.map((m) => {
              const isSelected = m === selectedMinute;
              return (
                <button
                  key={m}
                  type="button"
                  data-selected={isSelected ? 'true' : undefined}
                  onClick={() => commitTime(selectedHour, m)}
                  className={`nx-time-cell ${isSelected ? 'nx-time-cell--selected' : ''}`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        <div className="px-2 py-2 border-t border-[var(--nx-border)] flex items-center justify-between gap-1 bg-[var(--nx-bg)]/60 rounded-b-2xl">
          <div className="flex items-center gap-1">
            {QUICK_MINUTES.map((qm) => (
              <button
                key={qm}
                type="button"
                onClick={() => commitTime(selectedHour, qm)}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-data transition-colors ${
                  selectedMinute === qm
                    ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)] border border-[var(--nx-volt-border)]'
                    : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                }`}
              >
                :{qm}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-2.5 py-1 rounded-full text-[10.5px] font-bold nx-volt-badge hover:opacity-90 transition-opacity"
          >
            OK
          </button>
        </div>
      </div>
      ),
      document.body
    );

  return (
    <div ref={wrapRef} className={`relative ${variant === 'embedded' ? 'w-full h-full' : 'inline-flex'} ${className}`.trim()}>
      <div
        className={
          variant === 'embedded'
            ? 'relative w-full h-full flex items-end cursor-pointer'
            : `nx-time-trigger w-full justify-between ${open ? 'is-open' : ''}`
        }
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          aria-label={ariaLabel}
          value={draft}
          onChange={(e) => handleDraftChange(e.target.value)}
          onBlur={handleDraftBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              handleDraftBlur();
              setOpen(false);
            }
          }}
          className={
            variant === 'embedded'
              ? 'w-full h-full pt-[18px] pb-[5px] pl-3 pr-10 bg-transparent text-[13px] font-normal tabular-data text-[var(--nx-text)] outline-none'
              : 'w-full min-w-[46px] bg-transparent text-xs font-semibold tabular-data text-[var(--nx-text)] outline-none'
          }
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          aria-label={open ? 'Fechar lista de horários' : 'Abrir lista de horários'}
          className={
            variant === 'embedded'
              ? `absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded-md transition-colors ${
                  open
                    ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)]'
                    : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                }`
              : `flex items-center justify-center w-6 h-6 rounded-lg transition-colors ${
                  open
                    ? 'bg-[var(--nx-volt-surface)] text-[var(--nx-volt-ink)]'
                    : 'text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)]'
                }`
          }
        >
          <Clock className="w-4 h-4" />
        </button>
      </div>
      {popoverPortal}
    </div>
  );
};

export default CustomTimePicker;
