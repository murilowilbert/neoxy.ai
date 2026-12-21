import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, X } from 'lucide-react';
import { WhatsAppContactItem } from './dashboard/WhatsAppContactsTab';

function getInitials(name?: string | null, phone?: string): string {
  const clean = String(name || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return clean.slice(0, 2).toUpperCase();
  }
  return String(phone || '??').slice(-2);
}

function normalizeStr(v: string): string {
  return String(v || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function formatRecentTime(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (sameDay) {
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

const PickerAvatar: React.FC<{ contact: WhatsAppContactItem }> = ({ contact }) => {
  const [imgErr, setImgErr] = useState(false);
  const displayName = contact.name || contact.pushName;

  useEffect(() => {
    setImgErr(false);
  }, [contact.avatarUrl]);

  if (contact.avatarUrl && !imgErr) {
    return (
      <img
        src={contact.avatarUrl}
        alt={displayName || contact.phone}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setImgErr(true)}
        className="w-9 h-9 rounded-full object-cover border border-[var(--nx-border-strong)] shrink-0 bg-[var(--nx-surface-alt)]"
      />
    );
  }

  return (
    <div className="w-9 h-9 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25 flex items-center justify-center text-xs font-bold shrink-0">
      {getInitials(displayName, contact.phone)}
    </div>
  );
};

/**
 * Logo oficial do WhatsApp em SVG vetorial limpo para o botão minimalista dentro do campo de telefone.
 */
export const WhatsAppBrandIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.92c0 2.1.55 4.15 1.6 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.19-1.24-6.18-3.47-8.42ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.86 9.86 0 0 1-1.52-5.26c0-5.45 4.44-9.89 9.9-9.89 2.64 0 5.13 1.03 7 2.9a9.83 9.83 0 0 1 2.9 7c0 5.45-4.44 9.87-9.9 9.87Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.48-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
  </svg>
);

interface WhatsAppPickerButtonProps {
  active: boolean;
  onClick: () => void;
}

export const WhatsAppPickerButton: React.FC<WhatsAppPickerButtonProps> = ({ active, onClick }) => (
  <button
    type="button"
    onClick={(e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    }}
    data-testid="whatsapp-contact-picker-trigger"
    aria-label="Selecionar contato do WhatsApp"
    aria-expanded={active}
    title="Selecionar contato do WhatsApp"
    className={`w-[32px] h-[32px] md:w-[30px] md:h-[30px] rounded-lg md:rounded-md flex items-center justify-center transition-all border shrink-0 active:scale-95 ${
      active
        ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25 hover:bg-emerald-500 hover:text-white hover:border-emerald-500'
    }`}
  >
    <WhatsAppBrandIcon className="w-4 h-4" />
  </button>
);

interface WhatsAppContactsSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  contacts: WhatsAppContactItem[];
  selectedPhone?: string;
  onSelect: (contact: WhatsAppContactItem) => void;
  standalone?: boolean;
  bare?: boolean;
  hideMobileHandle?: boolean;
}

/**
 * Gaveta lateral acoplada (mesmo padrão da gaveta de Modelos Salvos) listando contatos
 * na ordem exata de conversas mais recentes do WhatsApp (lastMessageAt DESC).
 * Quando `standalone={true}`, renderiza via portal como modal centralizado no desktop
 * e bottom sheet nativo no mobile.
 */
export const WhatsAppContactsSidePanel: React.FC<WhatsAppContactsSidePanelProps> = ({
  isOpen,
  onClose,
  contacts,
  selectedPhone = '',
  onSelect,
  standalone = false,
  bare = false,
  hideMobileHandle = false
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (typeof window !== 'undefined' && window.innerWidth >= 768) {
        const t = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 140);
        return () => clearTimeout(t);
      }
      return;
    }
    setQuery('');
  }, [isOpen]);

  // Ordena contatos fixados primeiro e depois por conversas mais recentes no WhatsApp (lastMessageAt DESC)
  const { visibleContacts, totalMatched } = useMemo(() => {
    const sorted = [...contacts].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
      return tb - ta;
    });
    const q = normalizeStr(query);
    const matched = !q
      ? sorted
      : sorted.filter((c) => {
          const hay = normalizeStr(`${c.name || ''} ${c.pushName || ''} ${c.phone || ''}`);
          return hay.includes(q);
        });
    return {
      visibleContacts: matched.slice(0, 60),
      totalMatched: matched.length
    };
  }, [contacts, query]);

  const selectedDigits = String(selectedPhone || '').replace(/\D/g, '');

  const panelBody = (
    <>
      {/* Pílula visual de Bottom Sheet no mobile */}
      {!hideMobileHandle && (
        <div className={`${standalone ? 'sm:hidden' : 'min-[901px]:hidden'} pt-3 pb-1 flex justify-center shrink-0`}>
          <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
        </div>
      )}

      <div className="px-5 py-3.5 sm:py-4 border-b border-[var(--nx-border)] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-[var(--nx-text)] flex items-center gap-1.5">
            <span className="text-emerald-600 dark:text-emerald-400">
              <WhatsAppBrandIcon className="w-3.5 h-3.5" />
            </span>
            Contatos do WhatsApp
          </h3>
          <p className="text-[11px] text-[var(--nx-subtle)] mt-0.5">
            Conversas mais recentes primeiro
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-9 h-9 sm:w-8 sm:h-8 rounded-full sm:rounded-lg bg-[var(--nx-surface-alt)] sm:bg-transparent flex items-center justify-center text-[var(--nx-subtle)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
          aria-label="Fechar contatos do WhatsApp"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 py-3 border-b border-[var(--nx-border)] shrink-0">
        <div className="flex items-center gap-2 h-11 sm:h-9 px-3 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] focus-within:border-[var(--nx-primary)]">
          <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--nx-subtle)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar contato ou número..."
            className="w-full bg-transparent text-[15px] sm:text-xs text-[var(--nx-text)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain nx-sheet-scroll divide-y divide-[var(--nx-border)] pb-[env(safe-area-inset-bottom)]">
        {visibleContacts.length === 0 ? (
          <div className="p-6 text-center text-xs text-[var(--nx-subtle)]">
            {contacts.length === 0
              ? 'Nenhum contato sincronizado do WhatsApp ainda.'
              : 'Nenhum contato encontrado para essa busca.'}
          </div>
        ) : (
          <>
            {visibleContacts.map((contact) => {
            const digits = String(contact.phone || '').replace(/\D/g, '');
            const isSelected = Boolean(selectedDigits && digits === selectedDigits);
            const displayName = contact.name || contact.pushName || 'Contato WhatsApp';
            const recentLabel = formatRecentTime(contact.lastMessageAt);

            return (
              <button
                key={contact.id}
                type="button"
                onClick={() => {
                  onSelect(contact);
                  onClose();
                }}
                className={`w-full px-4 py-3.5 sm:py-3 flex items-center gap-3 text-left transition-colors active:bg-[var(--nx-surface-alt)] ${
                  isSelected
                    ? 'bg-emerald-500/10'
                    : 'hover:bg-[var(--nx-surface-alt)]/70'
                }`}
              >
                <PickerAvatar contact={contact} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] sm:text-xs font-bold text-[var(--nx-text)] truncate">
                      {displayName}
                    </span>
                    {recentLabel && (
                      <span className="text-[10.5px] sm:text-[10px] text-[var(--nx-subtle)] tabular-data shrink-0">
                        {recentLabel}
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-[11px] text-[var(--nx-subtle)] tabular-data truncate mt-0.5">
                    +{contact.phone}
                  </div>
                </div>
                {isSelected && (
                  <span className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </button>
            );
          })}
          {totalMatched > visibleContacts.length && (
            <div className="px-4 py-2.5 text-center text-[10.5px] text-[var(--nx-subtle)] bg-[var(--nx-bg)]">
              Mostrando {visibleContacts.length} de {totalMatched} contatos — digite acima para filtrar
            </div>
          )}
          </>
        )}
      </div>
    </>
  );

  if (bare) {
    return panelBody;
  }

  if (standalone) {
    if (!isOpen || typeof document === 'undefined') return null;
    return createPortal(
      <div
        className="fixed inset-0 z-[10015] bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
        onClick={onClose}
      >
        <div
          data-testid="whatsapp-contacts-side-panel"
          role="dialog"
          aria-modal="true"
          aria-label="Contatos do WhatsApp"
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-[400px] h-[76svh] sm:h-auto sm:max-h-[78svh] bg-[var(--nx-surface)] border border-[var(--nx-border-strong)] rounded-t-[26px] sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        >
          {panelBody}
        </div>
      </div>,
      document.body
    );
  }

  return (
    <>
      {/* Backdrop escuro exclusivo no Mobile/Tablet (< 900px) para fechar o Bottom Sheet tocando fora */}
      {isOpen && (
        <div
          onClick={onClose}
          aria-hidden="true"
          className="fixed inset-0 z-[10015] bg-black/50 backdrop-blur-[2px] min-[901px]:hidden"
        />
      )}

      <div
        className={`nx-modal-side-panel ${isOpen ? 'open' : ''}`}
        data-testid="whatsapp-contacts-side-panel"
        role={isOpen ? 'dialog' : undefined}
        aria-label="Contatos do WhatsApp"
      >
        {panelBody}
      </div>
    </>
  );
};

export default WhatsAppContactsSidePanel;
