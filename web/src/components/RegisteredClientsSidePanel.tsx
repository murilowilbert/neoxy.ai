import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, Search, X } from 'lucide-react';
import type { ClientItem } from './dashboard/ClientsTab';
import type { WhatsAppContactItem } from './dashboard/WhatsAppContactsTab';
import { WhatsAppBrandIcon } from './WhatsAppContactPickerPopover';

function normalizeStr(val?: string | null): string {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeDigits(val?: string | null): string {
  return String(val || '').replace(/\D/g, '');
}

function phoneKeys(raw?: string | null): string[] {
  const digits = normalizeDigits(raw);
  if (!digits) return [];
  const keys = new Set<string>([digits]);
  if (digits.startsWith('55') && digits.length >= 12) {
    const local = digits.slice(2);
    keys.add(local);
    if (local.length === 11 && local[2] === '9') {
      keys.add(`${local.slice(0, 2)}${local.slice(3)}`);
      keys.add(`55${local.slice(0, 2)}${local.slice(3)}`);
    } else if (local.length === 10) {
      keys.add(`${local.slice(0, 2)}9${local.slice(2)}`);
      keys.add(`55${local.slice(0, 2)}9${local.slice(2)}`);
    }
  } else if (digits.length === 10 || digits.length === 11) {
    keys.add(`55${digits}`);
    if (digits.length === 11 && digits[2] === '9') {
      keys.add(`${digits.slice(0, 2)}${digits.slice(3)}`);
      keys.add(`55${digits.slice(0, 2)}${digits.slice(3)}`);
    } else if (digits.length === 10) {
      keys.add(`${digits.slice(0, 2)}9${digits.slice(2)}`);
      keys.add(`55${digits.slice(0, 2)}9${digits.slice(2)}`);
    }
  }
  return Array.from(keys);
}

function findMatchedContact(
  phone: string | null | undefined,
  contacts: WhatsAppContactItem[]
): WhatsAppContactItem | null {
  const keys = phoneKeys(phone);
  if (keys.length === 0 || contacts.length === 0) return null;
  const keySet = new Set(keys);
  for (const c of contacts) {
    for (const ck of phoneKeys(c.phone)) {
      if (keySet.has(ck)) return c;
    }
  }
  return null;
}

function getInitials(name?: string | null): string {
  const clean = String(name || '').trim();
  if (!clean) return 'CL';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

const ClientListAvatar: React.FC<{
  name?: string | null;
  avatarUrl?: string | null;
  linked?: boolean;
}> = ({ name, avatarUrl, linked = false }) => {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [avatarUrl]);

  return (
    <div className="relative inline-flex shrink-0">
      {avatarUrl && !imgErr ? (
        <img
          src={avatarUrl}
          alt={name || 'Cliente'}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgErr(true)}
          className="w-9 h-9 rounded-full object-cover border border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)]"
        />
      ) : (
        <div className="w-9 h-9 rounded-full bg-[var(--nx-primary-soft)] text-[var(--nx-primary)] border border-[var(--nx-border)] flex items-center justify-center text-xs font-bold">
          {getInitials(name)}
        </div>
      )}
      {linked && (
        <span
          title="Cliente vinculado ao WhatsApp"
          className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#25D366] text-white ring-2 ring-[var(--nx-surface)] flex items-center justify-center shadow-sm"
        >
          <WhatsAppBrandIcon className="w-2 h-2" />
        </span>
      )}
    </div>
  );
};

function formatCpfCnpj(raw?: string | null): string {
  const digits = normalizeDigits(raw).slice(0, 14);
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

interface RegisteredClientsSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientItem[];
  whatsappContacts?: WhatsAppContactItem[];
  selectedClientId?: string | null;
  selectedClientName?: string;
  onSelect: (client: ClientItem) => void;
  bare?: boolean;
  hideMobileHandle?: boolean;
  testIdPrefix?: string;
}

/**
 * Gaveta lateral acoplada de Clientes Cadastrados (padrão NEO, divisórias entre cadastros
 * e transição deslizante via wrapper persistente .nx-modal-side-panel).
 */
export const RegisteredClientsSidePanel: React.FC<RegisteredClientsSidePanelProps> = ({
  isOpen,
  onClose,
  clients,
  whatsappContacts = [],
  selectedClientId = null,
  selectedClientName = '',
  onSelect,
  bare = false,
  hideMobileHandle = false,
  testIdPrefix = 'billing'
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

  const filteredClients = useMemo(() => {
    const q = normalizeStr(query);
    const qDigits = normalizeDigits(query);
    if (!q) return clients;
    return clients.filter((c) => {
      const hay = normalizeStr(
        [c.tradeName, c.legalName, c.representativeName, c.email, c.address].filter(Boolean).join(' ')
      );
      if (hay.includes(q)) return true;
      if (
        qDigits &&
        (normalizeDigits(c.document).includes(qDigits) ||
          normalizeDigits(c.linkedContactPhone || c.phone).includes(qDigits))
      ) {
        return true;
      }
      return false;
    });
  }, [clients, query]);

  const normalizedSelectedName = normalizeStr(selectedClientName);

  const panelBody = (
    <>
      {!hideMobileHandle && (
        <div className="min-[901px]:hidden pt-3 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-[var(--nx-border-strong)]" />
        </div>
      )}

      <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--nx-border)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-[var(--nx-primary)] shrink-0" />
          <span className="text-sm font-bold text-[var(--nx-text)] truncate">
            Clientes Cadastrados
          </span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--nx-surface-alt)] text-[var(--nx-muted)] tabular-data shrink-0">
            {clients.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar lista de clientes"
          className="w-8 h-8 rounded-full sm:rounded-lg border border-[var(--nx-border-strong)] sm:border-transparent bg-[var(--nx-surface-alt)] sm:bg-transparent flex items-center justify-center text-[var(--nx-muted)] hover:text-[var(--nx-text)] hover:bg-[var(--nx-surface-alt)] transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-3 border-b border-[var(--nx-border)] shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--nx-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar nome, CPF/CNPJ, telefone..."
            data-testid={`${testIdPrefix}-client-panel-search`}
            className="nx-search-input w-full !h-9 !text-xs"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca de cliente"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--nx-subtle)] hover:text-[var(--nx-text)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain nx-sheet-scroll divide-y divide-[var(--nx-border)] pb-[env(safe-area-inset-bottom)]">
        {filteredClients.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-[var(--nx-subtle)]">
            {clients.length === 0
              ? 'Nenhum cliente cadastrado ainda.'
              : 'Nenhum cliente encontrado.'}
          </div>
        ) : (
          filteredClients.slice(0, 80).map((client) => {
            const isSelected = Boolean(
              (selectedClientId && client.id === selectedClientId) ||
                (!selectedClientId &&
                  normalizedSelectedName &&
                  normalizeStr(client.tradeName) === normalizedSelectedName)
            );
            const docDisplay = client.document ? formatCpfCnpj(client.document) : '';
            const matchedContact = findMatchedContact(
              client.linkedContactPhone || client.phone,
              whatsappContacts
            );
            const effectiveAvatar =
              client.avatarUrl || client.whatsappAvatarUrl || matchedContact?.avatarUrl || null;
            const isLinked = Boolean(
              client.whatsappLinked || client.isWhatsAppLinked || matchedContact
            );

            return (
              <button
                key={client.id}
                type="button"
                onClick={() => onSelect(client)}
                data-testid={`${testIdPrefix}-client-option-${client.id}`}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                  isSelected
                    ? 'bg-[var(--nx-primary-soft)]'
                    : 'hover:bg-[var(--nx-surface-alt)]'
                }`}
              >
                <ClientListAvatar
                  name={client.tradeName || client.legalName}
                  avatarUrl={effectiveAvatar}
                  linked={isLinked}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--nx-text)] truncate">
                    {client.tradeName}
                  </div>
                  <div className="text-[11px] text-[var(--nx-muted)] truncate tabular-data">
                    {docDisplay ||
                      client.linkedContactPhone ||
                      client.phone ||
                      client.email ||
                      'Sem documento'}
                  </div>
                </div>
                {isSelected && <Check className="w-4 h-4 text-[var(--nx-primary)] shrink-0" />}
              </button>
            );
          })
        )}
      </div>
    </>
  );

  if (bare) {
    return panelBody;
  }

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-[10015] bg-black/50 backdrop-blur-[2px] min-[901px]:hidden"
          onClick={onClose}
        />
      )}
      <div
        className={`nx-modal-side-panel ${isOpen ? 'open' : ''}`}
        role={isOpen ? 'dialog' : undefined}
        aria-label="Selecionar Cliente Cadastrado"
        data-testid={`${testIdPrefix}-client-side-panel`}
      >
        {panelBody}
      </div>
    </>
  );
};

export default RegisteredClientsSidePanel;
