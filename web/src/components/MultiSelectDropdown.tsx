import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { motion, type PanInfo } from 'motion/react';
import { AutoScrollLabel } from './AutoScrollLabel';

export interface MultiSelectOption {
  id: string;
  label: string;
  subtitle?: string;
}

interface MultiSelectDropdownProps {
  label: string;
  placeholder?: string;
  singularNoun?: string;
  pluralNoun?: string;
  formatChipLabel?: (label: string) => string;
  onClearAll?: () => void;
  options: MultiSelectOption[];
  selectedIds: string[];
  selectedLabels?: string[];
  onToggle: (opt: MultiSelectOption) => void;
  emptyText?: string;
  testId?: string;
  className?: string;
}

/**
 * Botão dropdown de múltipla seleção mobile-first no padrão NEO:
 * - Trigger neutro e fixo ("Selecionar serviços" ou "3 serviços selecionados") com apenas chevron.
 * - Lista de chips selecionados com alto contraste, rótulos enxutos, alvo de toque mínimo 44x44px no "×"
 *   e ação secundária "Limpar seleção" alinhada à direita quando >= 2 itens estiverem selecionados.
 */
export const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  placeholder = 'Selecionar...',
  singularNoun = 'item',
  pluralNoun = 'itens',
  formatChipLabel,
  onClearAll,
  options,
  selectedIds,
  selectedLabels = [],
  onToggle,
  emptyText = 'Nenhuma opção cadastrada.',
  testId,
  className = ''
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  }>({ left: 0, width: 260 });

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const selectedIdSet = useMemo(() => new Set(selectedIds.filter(Boolean)), [selectedIds]);
  const selectedNameSet = useMemo(
    () => new Set(selectedLabels.map((l) => l.trim().toLowerCase()).filter(Boolean)),
    [selectedLabels]
  );

  const isOptionSelected = (opt: MultiSelectOption) =>
    selectedIdSet.has(opt.id) || selectedNameSet.has(opt.label.trim().toLowerCase());

  const selectedOptions = useMemo(
    () => options.filter((opt) => isOptionSelected(opt)),
    [options, selectedIdSet, selectedNameSet]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        String(opt.subtitle || '').toLowerCase().includes(q)
    );
  }, [options, query]);

  const summaryText = useMemo(() => {
    const count = Math.max(selectedOptions.length, selectedLabels.length);
    if (count === 0) return placeholder;
    return count === 1
      ? `1 ${singularNoun} selecionado`
      : `${count} ${pluralNoun} selecionados`;
  }, [selectedOptions.length, selectedLabels.length, placeholder, singularNoun, pluralNoun]);

  function updatePosition() {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedHeight = Math.min(310, Math.max(120, options.length * 40 + 56));
    const openUp = spaceBelow < estimatedHeight && rect.top > spaceBelow;
    const width = Math.max(rect.width, 260);
    const maxLeft = window.innerWidth - width - 10;
    const left = Math.max(10, Math.min(rect.left, maxLeft));

    if (openUp) {
      setMenuPos({ bottom: window.innerHeight - rect.top + 6, left, width });
    } else {
      setMenuPos({ top: rect.bottom + 6, left, width });
    }
  }

  useLayoutEffect(() => {
    if (!open) return;
    setQuery('');
    updatePosition();
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleRelayout = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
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

  const showSearch = options.length > 6;
  const totalSelectedCount = Math.max(selectedOptions.length, selectedLabels.length);

  const listContent = (
    <>
      {showSearch && (
        <div className="p-2 border-b border-[var(--nx-border)] shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--nx-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar ${label.toLowerCase()}...`}
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-[var(--nx-border)] bg-[var(--nx-bg)] text-xs text-[var(--nx-text)] placeholder:text-[var(--nx-subtle)] focus:outline-none focus:border-[var(--nx-primary)]"
            />
          </div>
        </div>
      )}

      <ul
        role="listbox"
        aria-multiselectable="true"
        className={isMobile ? 'overflow-y-auto p-3 space-y-1.5 flex-1 nx-dropdown-scroll' : 'overflow-y-auto max-h-[240px] p-1.5 space-y-0.5 nx-dropdown-scroll'}
      >
        {filteredOptions.length === 0 ? (
          <li className="px-3 py-5 text-center text-xs text-[var(--nx-subtle)]">
            {options.length === 0 ? emptyText : 'Nenhum item encontrado.'}
          </li>
        ) : (
          filteredOptions.map((opt) => {
            const checked = isOptionSelected(opt);
            return (
              <li key={opt.id} role="option" aria-selected={checked}>
                <button
                  type="button"
                  data-testid={testId ? `${testId}-opt-${opt.id}` : undefined}
                  onClick={() => onToggle(opt)}
                  className={
                    isMobile
                      ? `w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl border text-left text-sm font-medium flex items-center gap-3 active:scale-[0.99] transition-all ${
                          checked
                            ? 'bg-[var(--nx-primary-soft)] text-[var(--nx-text)] border-[var(--nx-primary)] font-semibold'
                            : 'bg-[var(--nx-bg)] text-[var(--nx-text)] border-[var(--nx-border)]'
                        }`
                      : `nx-custom-select-option ${checked ? 'nx-custom-select-option--selected' : ''}`
                  }
                >
                  <span
                    className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-[#0A0A0B] border-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:border-[#D4FF00] dark:text-[#0A0A0B]'
                        : 'border-[var(--nx-border-strong)] bg-[var(--nx-surface)]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="truncate block">{opt.label}</span>
                    {opt.subtitle && (
                      <span className="text-[11px] text-[var(--nx-subtle)] font-normal truncate block">
                        {opt.subtitle}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>

      {isMobile && (
        <div className="px-4 pt-2 border-t border-[var(--nx-border)] shrink-0">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="nx-btn-primary w-full h-11 text-sm justify-center"
          >
            Concluir ({totalSelectedCount})
          </button>
        </div>
      )}
    </>
  );

  const menuPortal =
    open &&
    createPortal(
      isMobile ? (
        <div className="fixed inset-0 z-[10025] flex flex-col justify-end">
          <div
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
          />
          <motion.div
            ref={menuRef}
            role="dialog"
            aria-modal="true"
            aria-label={label}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.85 }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.08, bottom: 0.42 }}
            onDragEnd={(_e: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
              if (info.offset.y > 75 || info.velocity.y > 320) setOpen(false);
            }}
            className="relative z-10 w-full max-h-[78svh] rounded-t-[28px] bg-[var(--nx-surface)] border-t border-[var(--nx-border-strong)] shadow-[0_-18px_50px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden"
            style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
          >
            <div className="pt-3 pb-2.5 px-4 border-b border-[var(--nx-border)] shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)] mx-auto mb-3" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base font-bold text-[var(--nx-text)] truncate">{label}</span>
                  {totalSelectedCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#0A0A0B] text-[#D4FF00] dark:bg-[#D4FF00] dark:text-[#0A0A0B] tabular-data shrink-0">
                      {totalSelectedCount}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fechar lista"
                  className="w-9 h-9 rounded-full bg-[var(--nx-surface-alt)] border border-[var(--nx-border)] text-[var(--nx-text)] flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {listContent}
          </motion.div>
        </div>
      ) : (
        <div
          ref={menuRef}
          className="nx-custom-select-menu animate-slide-down !p-0 overflow-hidden"
          style={{
            position: 'fixed',
            top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
            bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
            left: `${menuPos.left}px`,
            width: `${menuPos.width}px`,
            zIndex: 10025
          }}
        >
          {listContent}
        </div>
      ),
      document.body
    );

  return (
    <div className={`space-y-2 ${className}`.trim()}>
      <div className="nx-field nx-field--custom-select !mb-0">
        <button
          ref={triggerRef}
          type="button"
          data-testid={testId}
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`nx-select-trigger ${open ? 'is-open' : ''}`}
        >
          <span
            className={`truncate ${
              totalSelectedCount > 0 ? 'text-[var(--nx-text)] font-medium' : 'text-[var(--nx-subtle)]'
            }`}
          >
            {summaryText}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[var(--nx-muted)] shrink-0 transition-transform duration-150 ${
              open ? 'rotate-180 text-[var(--nx-primary)]' : ''
            }`}
          />
        </button>
        <AutoScrollLabel className="nx-label-floated">{label}</AutoScrollLabel>
        {menuPortal}
      </div>

      {selectedOptions.length > 0 && (
        <div className="space-y-1.5 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {selectedOptions.map((opt) => {
              const displayChip = formatChipLabel ? formatChipLabel(opt.label) : opt.label;
              return (
                <span
                  key={opt.id}
                  title={opt.label}
                  className="inline-flex items-center gap-1.5 pl-3 pr-1.5 min-h-[34px] rounded-full bg-[#ECECE7] dark:bg-white/[0.09] border border-[#CECEC6] dark:border-white/20 text-[12px] font-semibold text-[var(--nx-text)] max-w-full"
                >
                  <span className="truncate max-w-[210px] leading-tight">{displayChip}</span>
                  <button
                    type="button"
                    onClick={() => onToggle(opt)}
                    aria-label={`Remover ${opt.label}`}
                    data-testid={testId ? `${testId}-remove-${opt.id}` : undefined}
                    className="relative w-6 h-6 -mr-0.5 rounded-full hover:bg-black/[0.08] dark:hover:bg-white/15 hover:text-rose-600 text-[var(--nx-muted)] inline-flex items-center justify-center shrink-0 transition-colors after:content-[''] after:absolute after:w-[44px] after:h-[44px] after:top-1/2 after:left-1/2 after:-translate-x-1/2 after:-translate-y-1/2"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              );
            })}
          </div>

          {selectedOptions.length >= 2 && onClearAll && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClearAll}
                data-testid={testId ? `${testId}-clear-all` : undefined}
                className="text-[11.5px] font-semibold text-[var(--nx-muted)] hover:text-rose-600 dark:hover:text-rose-400 transition-colors py-1 px-1.5 rounded-md"
              >
                Limpar seleção
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default MultiSelectDropdown;
