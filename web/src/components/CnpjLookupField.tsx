import React, { useEffect, useRef, useState } from 'react';
import { Building2, Check, Loader2, Search, UserCheck, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ClientItem } from './dashboard/ClientsTab';

export interface CnpjLookupResult {
  document: string;
  documentDigits: string;
  legalName: string;
  tradeName: string;
  cep: string;
  street: string;
  number: string;
  district: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  fullAddress: string;
  status?: string;
  source?: string;
}

export interface CnpjGhostPreview {
  name?: string;
  phone?: string;
  email?: string;
  cep?: string;
  city?: string;
  state?: string;
  street?: string;
  number?: string;
  district?: string;
  source?: 'registered' | 'receita';
}

export function formatCepValue(raw: string): string {
  const digits = onlyDigits(raw).slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function parseStructuredAddress(raw?: string | null) {
  let work = String(raw || '').trim();
  if (!work) return { cep: '', street: '', number: '', district: '', city: '', state: '' };
  let cep = '';
  const cepMatch = work.match(/(?:,|\s*[-–]\s*)?\s*CEP\s*:?\s*(\d{5}-?\d{3})\s*$/i);
  if (cepMatch) {
    cep = formatCepValue(cepMatch[1]);
    work = work.slice(0, cepMatch.index).trim().replace(/[,\s-]+$/, '');
  } else {
    const inlineCep = work.match(/\b(\d{5}-\d{3})\b/);
    if (inlineCep) {
      cep = formatCepValue(inlineCep[1]);
      work = work.replace(inlineCep[0], '').replace(/\s{2,}/g, ' ').trim().replace(/[,\s-]+$/, '');
    }
  }
  let state = '';
  const ufMatch = work.match(/\s*[-/]\s*([A-Za-z]{2})\s*$/);
  if (ufMatch) {
    state = ufMatch[1].toUpperCase();
    work = work.slice(0, ufMatch.index).trim().replace(/[,\s-]+$/, '');
  }
  // Trata também "Rua X, 417 - Centro, Igrejinha" (com hífen antes do bairro)
  const parts = work
    .split(/\s*(?:,|\s[-–]\s)\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  let street = '';
  let number = '';
  let district = '';
  let city = '';
  if (parts.length >= 4) {
    street = parts[0];
    number = parts[1];
    district = parts.slice(2, -1).join(', ');
    city = parts[parts.length - 1];
  } else if (parts.length === 3) {
    street = parts[0];
    if (/^\d|^s\/n$/i.test(parts[1])) {
      number = parts[1];
      city = parts[2];
    } else {
      district = parts[1];
      city = parts[2];
    }
  } else if (parts.length === 2) {
    street = parts[0];
    if (/^\d|^s\/n$/i.test(parts[1])) number = parts[1];
    else city = parts[1];
  } else if (parts.length === 1) {
    street = parts[0];
  }
  return { cep, street, number, district, city, state };
}

interface CnpjLookupFieldProps {
  value: string;
  onChange: (formattedValue: string) => void;
  label?: string;
  clients?: ClientItem[];
  selectedClientId?: string | null;
  onApplyRegisteredClient?: (client: ClientItem, receitaEnrichment?: CnpjLookupResult | null) => void;
  onApplyCnpjData: (data: CnpjLookupResult, opts: { preserveExisting: boolean }) => void;
  onPreviewChange?: (preview: CnpjGhostPreview | null) => void;
  required?: boolean;
  className?: string;
  testId?: string;
}

function onlyDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

export function formatCpfCnpjInput(raw: string): string {
  const digits = onlyDigits(raw).slice(0, 14);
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

export function isValidCnpjCheck(digits: string): boolean {
  if (!/^\d{14}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const calc = (base: string, w: number[]) => {
    let sum = 0;
    for (let i = 0; i < w.length; i += 1) sum += Number(base[i]) * w[i];
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calc(digits.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc(digits.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return Number(digits[12]) === d1 && Number(digits[13]) === d2;
}

/**
 * Campo global de CPF/CNPJ com busca automática por CNPJ + confirmação antes de aplicar.
 * Regra de preferência do sistema: prioriza sempre clientes já cadastrados na base do tenant.
 */
export const CnpjLookupField: React.FC<CnpjLookupFieldProps> = ({
  value,
  onChange,
  label = 'CPF / CNPJ',
  clients = [],
  selectedClientId = null,
  onApplyRegisteredClient,
  onApplyCnpjData,
  onPreviewChange,
  required = false,
  className = '',
  testId = 'cnpj-lookup-input'
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingRegistered, setPendingRegistered] = useState<ClientItem | null>(null);
  const [registeredReceitaFallback, setRegisteredReceitaFallback] = useState<CnpjLookupResult | null>(null);
  const [pendingReceita, setPendingReceita] = useState<CnpjLookupResult | null>(null);
  const lastLookedUpRef = useRef<string>(onlyDigits(value));
  const userTypedRef = useRef<boolean>(false);

  const digits = onlyDigits(value);
  const isCnpjReady = digits.length === 14 && isValidCnpjCheck(digits);

  // Sincroniza preview "ghost" nos campos do formulário pai
  useEffect(() => {
    if (!onPreviewChange) return;
    if (pendingRegistered) {
      const parsedAddr = parseStructuredAddress(pendingRegistered.address);
      onPreviewChange({
        name:
          pendingRegistered.tradeName ||
          pendingRegistered.legalName ||
          registeredReceitaFallback?.tradeName ||
          registeredReceitaFallback?.legalName ||
          '',
        phone:
          pendingRegistered.linkedContactPhone ||
          pendingRegistered.phone ||
          registeredReceitaFallback?.phone ||
          '',
        email: pendingRegistered.email || registeredReceitaFallback?.email || '',
        cep: parsedAddr.cep || registeredReceitaFallback?.cep || '',
        city: parsedAddr.city || registeredReceitaFallback?.city || '',
        state: parsedAddr.state || registeredReceitaFallback?.state || '',
        street: parsedAddr.street || registeredReceitaFallback?.street || '',
        number: parsedAddr.number || registeredReceitaFallback?.number || '',
        district: parsedAddr.district || registeredReceitaFallback?.district || '',
        source: 'registered'
      });
      return;
    }
    if (pendingReceita) {
      onPreviewChange({
        name: pendingReceita.tradeName || pendingReceita.legalName || '',
        phone: pendingReceita.phone || '',
        email: pendingReceita.email || '',
        cep: pendingReceita.cep || '',
        city: pendingReceita.city || '',
        state: pendingReceita.state || '',
        street: pendingReceita.street || '',
        number: pendingReceita.number || '',
        district: pendingReceita.district || '',
        source: 'receita'
      });
      return;
    }
    onPreviewChange(null);
  }, [pendingRegistered, registeredReceitaFallback, pendingReceita]);

  useEffect(() => {
    return () => {
      onPreviewChange?.(null);
    };
  }, []);

  async function triggerLookup(targetDigits: string, manual = false) {
    if (!/^\d{14}$/.test(targetDigits)) {
      if (manual) setErrorMsg('Informe os 14 dígitos do CNPJ para consultar.');
      return;
    }
    if (!isValidCnpjCheck(targetDigits)) {
      if (manual) setErrorMsg('CNPJ inválido. Confira os dígitos informados.');
      return;
    }

    setErrorMsg(null);
    lastLookedUpRef.current = targetDigits;

    // 1. PRIORIDADE: verifica primeiro se já existe cliente cadastrado com este CNPJ
    const matchedLocal = clients.find((c) => onlyDigits(c.document || '') === targetDigits);
    if (matchedLocal && matchedLocal.id !== selectedClientId && onApplyRegisteredClient) {
      setPendingReceita(null);
      setPendingRegistered(matchedLocal);
      setRegisteredReceitaFallback(null);
      // Enriquece silenciosamente campos vazios (CEP, Cidade, UF, Bairro, e-mail) via Receita
      const parsedAddr = parseStructuredAddress(matchedLocal.address);
      const missingFields =
        !parsedAddr.cep ||
        !parsedAddr.city ||
        !parsedAddr.state ||
        !parsedAddr.district ||
        !parsedAddr.number ||
        !parsedAddr.street ||
        !matchedLocal.email;
      if (missingFields) {
        apiFetch(`/api/lookup/cnpj/${targetDigits}`)
          .then((res) => {
            if (res?.data && lastLookedUpRef.current === targetDigits) {
              setRegisteredReceitaFallback(res.data as CnpjLookupResult);
            }
          })
          .catch(() => {
            // Silencioso: nunca bloqueia o banner do cliente cadastrado
          });
      }
      return;
    }

    // Se já está com o cliente cadastrado selecionado e não foi consulta manual, não sobrescreve
    if (matchedLocal && matchedLocal.id === selectedClientId && !manual) {
      return;
    }

    // 2. Consulta externa segura via backend proxy (/api/lookup/cnpj/:cnpj)
    setLoading(true);
    try {
      const res = await apiFetch(`/api/lookup/cnpj/${targetDigits}`);
      if (res?.data) {
        setPendingRegistered(null);
        setRegisteredReceitaFallback(null);
        setPendingReceita(res.data as CnpjLookupResult);
      }
    } catch (err: any) {
      if (manual) {
        setErrorMsg(err?.message || 'Não foi possível consultar este CNPJ agora.');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (digits.length < 14) {
      lastLookedUpRef.current = '';
      setPendingReceita(null);
      setPendingRegistered(null);
      setRegisteredReceitaFallback(null);
      setErrorMsg(null);
      return;
    }
    // Só dispara consulta automática se o usuário digitou/colou no campo (nunca ao abrir edição já preenchida)
    if (!userTypedRef.current) {
      lastLookedUpRef.current = digits;
      return;
    }
    if (isCnpjReady && lastLookedUpRef.current !== digits) {
      const timer = setTimeout(() => {
        userTypedRef.current = false;
        triggerLookup(digits, false);
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [digits, isCnpjReady]);

  return (
    <div className={className}>
      <div className="nx-field !mb-0 relative">
        <input
          type="text"
          inputMode="numeric"
          placeholder=" "
          required={required}
          value={value}
          data-testid={testId}
          onChange={(e) => {
            userTypedRef.current = true;
            setErrorMsg(null);
            onChange(formatCpfCnpjInput(e.target.value));
          }}
          style={{ paddingRight: '46px' }}
        />
        <label>{label}{required ? ' *' : ''}</label>
        <div className="absolute right-[8px] top-1/2 -translate-y-1/2 z-10 flex items-center">
          <button
            type="button"
            disabled={loading || digits.length < 14}
            onClick={() => triggerLookup(digits, true)}
            title="Consultar dados do CNPJ"
            aria-label="Consultar dados do CNPJ"
            data-testid={`${testId}-search-btn`}
            className={`w-[32px] h-[32px] md:w-[30px] md:h-[30px] rounded-lg md:rounded-md border flex items-center justify-center transition-all shrink-0 active:scale-95 ${
              isCnpjReady
                ? 'border-[var(--nx-border-strong)] bg-[var(--nx-surface-alt)] text-[var(--nx-text)] hover:border-[var(--nx-primary)] hover:text-[var(--nx-primary)]'
                : 'border-[var(--nx-border)] bg-transparent text-[var(--nx-subtle)] opacity-50 cursor-not-allowed'
            }`}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {errorMsg && (
        <p className="text-[11px] text-rose-500 mt-1">{errorMsg}</p>
      )}

      {/* Confirmação PRIORITÁRIA compacta: Cliente já cadastrado na empresa */}
      {pendingRegistered && onApplyRegisteredClient && (
        <div
          data-testid="cnpj-registered-confirm-banner"
          className="mt-2 px-3 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/[0.07] flex flex-wrap items-center justify-between gap-2 animate-fade-up"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-[11.5px] font-medium text-[var(--nx-text)] truncate">
              Cliente cadastrado encontrado
              {!onPreviewChange && pendingRegistered.tradeName ? ` (${pendingRegistered.tradeName})` : ''} — deseja aplicar?
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="cnpj-apply-registered-btn"
              onClick={() => {
                onApplyRegisteredClient(pendingRegistered, registeredReceitaFallback);
                setPendingRegistered(null);
                setRegisteredReceitaFallback(null);
              }}
              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <Check className="w-3 h-3" />
              Aplicar
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingRegistered(null);
                setRegisteredReceitaFallback(null);
              }}
              className="h-7 px-2 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] text-[11px] font-medium"
            >
              Ignorar
            </button>
          </div>
        </div>
      )}

      {/* Confirmação compacta de dados retornados pela consulta de CNPJ (com preview ghost nos campos) */}
      {pendingReceita && (
        <div
          data-testid="cnpj-lookup-confirm-banner"
          className="mt-2 px-3 py-2 rounded-xl border border-[var(--nx-volt-border)] bg-[var(--nx-volt-surface)]/55 flex flex-wrap items-center justify-between gap-2 animate-fade-up"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Building2 className="w-3.5 h-3.5 text-[var(--nx-text)] shrink-0" />
            <span className="text-[11.5px] font-medium text-[var(--nx-text)] truncate">
              Dados do CNPJ encontrados
              {!onPreviewChange && (pendingReceita.tradeName || pendingReceita.legalName)
                ? ` (${pendingReceita.tradeName || pendingReceita.legalName})`
                : ''}{' '}
              — deseja aplicar?
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="cnpj-confirm-apply-btn"
              onClick={() => {
                onApplyCnpjData(pendingReceita, { preserveExisting: false });
                setPendingReceita(null);
              }}
              className="nx-btn-primary h-7 px-2.5 text-[11px] rounded-lg"
            >
              <Check className="w-3 h-3" />
              Aplicar
            </button>
            <button
              type="button"
              onClick={() => setPendingReceita(null)}
              aria-label="Ignorar dados do CNPJ"
              className="h-7 px-2 rounded-lg border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-[var(--nx-muted)] hover:text-[var(--nx-text)] text-[11px] font-medium"
            >
              Ignorar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
