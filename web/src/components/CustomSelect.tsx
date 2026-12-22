import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import { motion, type PanInfo } from 'motion/react';
import { AutoScrollLabel } from './AutoScrollLabel';

export interface SelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  icon?: React.ReactNode;
}

interface CustomSelectProps {
  value: string;
  onChange: (nextVal: string) => void;
  options: SelectOption[];
  label?: string;
  placeholder?: string;
  variant?: 'field' | 'compact';
  className?: string;
  buttonClassName?: string;
  showTriggerIcon?: boolean;
  menuMinWidth?: number;
  testId?: string;
}

/**
 * Seletor customizado no estilo oficial Neoxy (mesma caixa flutuante do autocomplete de e-mail),
 * renderizado via Portal para nunca ser cortado por modais ou áreas com scroll.
 */
export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  label,
  placeholder = 'Selecionar...',
  variant = 'field',
  className = '',
  buttonClassName = '',
  showTriggerIcon = true,
  menuMinWidth = 165,
  testId
}) => {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  }>({ left: 0, width: 180 });

  const selectedOption = options.find((o) => o.value === value);
  const displayText = selectedOption?.triggerLabel || selectedOption?.label || placeholder;

  function updatePosition() {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(260, options.length * 38 + 14);
    const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    const width = Math.max(rect.width, menuMinWidth);
    const maxLeft = window.innerWidth - width - 10;
    const left = Math.max(10, Math.min(rect.left, maxLeft));

    if (openUp) {
      setMenuPos({
        bottom: window.innerHeight - rect.top + 5,
        left,
        width
      });
    } else {
      setMenuPos({
        top: rect.bottom + 5,
        left,
        width
      });
    }
  }

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value);
    setActiveIdx(idx >= 0 ? idx : 0);
  }, [open, options.length, value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        shellRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((prev) => (prev + 1) % Math.max(1, options.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((prev) => (prev - 1 + options.length) % Math.max(1, options.length));
      } else if (e.key === 'Enter' && activeIdx >= 0 && options[activeIdx]) {
        e.preventDefault();
        onChange(options[activeIdx].value);
        setOpen(false);
      }
    };
    const handleRelayout = (e: Event) => {
      if (
        (shellRef.current && e.target instanceof Node && shellRef.current.contains(e.target)) ||
        (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target))
      ) {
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
  }, [open, activeIdx, options]);

  const menuPortal =
    open &&
    createPortal(
      isMobile ? (
        <div
          className="fixed inset-0 z-[10070] flex flex-col justify-end"
          data-testid="neo-select-mobile-overlay"
        >
          <div
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={label || placeholder}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.08, bottom: 0.42 }}
            onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
              if (info.offset.y > 75 || info.velocity.y > 320) setOpen(false);
            }}
            className="relative z-10 w-full max-h-[75svh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
            style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
          >
            <div className="pt-3 pb-2.5 px-4 border-b border-[var(--nx-border)] shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-bold text-[var(--nx-text)] truncate">
                  {label || placeholder}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar opções"
                  className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <ul ref={menuRef} role="listbox" className="overflow-y-auto p-3 space-y-1.5">
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                return (
                  <li key={`${opt.value}-${idx}`} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full min-h-[48px] px-4 py-3 rounded-2xl border text-left text-sm font-medium flex items-center justify-between gap-3 active:scale-[0.99] transition-all ${
                        isSelected
                          ? 'bg-[var(--nx-primary)] text-[var(--nx-primary-fg)] border-transparent font-semibold'
                          : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 truncate">
                        {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {isSelected && <Check className="w-4 h-4 shrink-0" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </div>
      ) : (
        <div
          ref={shellRef}
          className="nx-custom-select-menu-shell animate-slide-down"
          style={{
            position: 'fixed',
            top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
            bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
            left: `${menuPos.left}px`,
            width: `${menuPos.width}px`,
            zIndex: 10070
          }}
        >
          <ul
            ref={menuRef}
            role="listbox"
            className="nx-custom-select-menu-list nx-dropdown-scroll"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === activeIdx;
              return (
                <li key={`${opt.value}-${idx}`} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`nx-custom-select-option ${
                      isSelected
                        ? 'nx-custom-select-option--selected'
                        : isHighlighted
                        ? 'nx-custom-select-option--hover'
                        : ''
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[var(--nx-primary)] shrink-0" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ),
      document.body
    );

  if (variant === 'compact') {
    return (
      <div className={`relative inline-block ${className}`.trim()}>
        <button
          ref={triggerRef}
          type="button"
          data-testid={testId}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`inline-flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] hover:border-[var(--nx-primary)] text-xs font-medium text-[var(--nx-text)] transition-colors ${
            open ? 'border-[var(--nx-primary)] ring-2 ring-[var(--nx-primary-ring)]' : ''
          } ${buttonClassName}`.trim()}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            {showTriggerIcon && selectedOption?.icon && (
              <span className="shrink-0 flex items-center">{selectedOption.icon}</span>
            )}
            <span className="truncate">{displayText}</span>
          </span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-[var(--nx-muted)] shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180 text-[var(--nx-primary)]' : ''
            }`}
          />
        </button>
        {menuPortal}
      </div>
    );
  }

  return (
    <div className={`nx-field nx-field--custom-select ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`nx-select-trigger ${open ? 'is-open' : ''} ${buttonClassName}`.trim()}
      >
        <span
          className={`flex items-center gap-2 min-w-0 truncate ${
            selectedOption ? 'text-[var(--nx-text)]' : 'text-[var(--nx-subtle)]'
          }`}
        >
          {showTriggerIcon && selectedOption?.icon && (
            <span className="shrink-0 flex items-center">{selectedOption.icon}</span>
          )}
          <span className="truncate">{displayText}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[var(--nx-muted)] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-[var(--nx-primary)]' : ''
          }`}
        />
      </button>
      {label && <AutoScrollLabel className="nx-label-floated">{label}</AutoScrollLabel>}
      {menuPortal}
    </div>
  );
};

export default CustomSelect;
