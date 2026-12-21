import React from 'react';
import { AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { AutoScrollLabel } from './AutoScrollLabel';

export function parseDecimalNumber(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') return raw;
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/^R\$\s*/i, '')
    .replace(/\s+/g, '');
  if (!cleaned) return NaN;
  const normalized = cleaned.includes(',')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned;
  return Number(normalized);
}

/**
 * Formata digitação de trás para frente em moeda BRL (estilo máquina de cartão / app bancário):
 * "1" -> "0,01", "12" -> "0,12", "120000" -> "1.200,00".
 * Quando vazio ou zerado, retorna "" para manter o floating label no estado inicial.
 */
export function formatCurrencyMaskBrl(raw: string): string {
  const rawDigits = String(raw ?? '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  if (!rawDigits) return '';
  const digits = rawDigits.slice(0, 11);
  const cents = Number(digits);
  if (!Number.isFinite(cents) || cents === 0) return '';
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/**
 * Formata um número vindo do banco/API (ex.: 1200 ou 150.5) para o formato da máscara BRL ("1.200,00").
 */
export function formatCurrencyFromNumberBrl(
  val?: number | string | null,
  options?: { allowZero?: boolean }
): string {
  if (val === undefined || val === null || val === '') return '';
  const num = typeof val === 'number' ? val : parseDecimalNumber(val);
  if (!Number.isFinite(num)) return '';
  if (num < 0) return '';
  if (num === 0) return options?.allowZero ? '0,00' : '';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

interface NumberFieldProps {
  label: string;
  value: string | number;
  onChange: (nextVal: string) => void;
  step?: number;
  min?: number;
  max?: number;
  required?: boolean;
  allowDecimal?: boolean;
  currency?: boolean;
  error?: string;
  shake?: boolean;
  testId?: string;
  className?: string;
}

/**
 * Campo numérico com setas customizadas elegantes e suporte nativo a vírgula decimal (pt-BR)
 * e digitação monetária de trás para frente (,00) quando `currency` está ativo.
 */
export const NumberField: React.FC<NumberFieldProps> = ({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max,
  required = false,
  allowDecimal = true,
  currency = false,
  error,
  shake = false,
  testId,
  className = ''
}) => {
  const stepDecimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;

  function adjust(direction: 1 | -1) {
    const parsed = parseDecimalNumber(value);
    const current = Number.isFinite(parsed) ? parsed : 0;
    let next = current + direction * step;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;

    if (currency) {
      onChange(formatCurrencyFromNumberBrl(next, { allowZero: required && min === 0 }));
      return;
    }

    const strVal = String(value ?? '');
    const currentDecimals = strVal.includes(',')
      ? (strVal.split(',')[1] || '').length
      : strVal.includes('.')
      ? (strVal.split('.')[1] || '').length
      : 0;
    const precision = Math.min(4, Math.max(stepDecimals, currentDecimals));
    const useComma = strVal.includes(',') || stepDecimals > 0 || !Number.isInteger(next);
    const formatted =
      precision > 0
        ? useComma
          ? next.toFixed(precision).replace('.', ',')
          : Number(next.toFixed(precision)).toString()
        : String(Math.round(next));
    onChange(formatted);
  }

  function handleInputChange(raw: string) {
    if (currency) {
      onChange(formatCurrencyMaskBrl(raw));
      return;
    }
    if (!allowDecimal) {
      const sanitized =
        min !== undefined && min >= 0 ? raw.replace(/\D/g, '') : raw.replace(/[^\d-]/g, '');
      onChange(sanitized);
      return;
    }
    const sanitized =
      min !== undefined && min >= 0
        ? raw.replace(/[^\d.,]/g, '')
        : raw.replace(/[^\d.,-]/g, '');
    onChange(sanitized);
  }

  return (
    <div
      className={`nx-field nx-field--stepper ${
        shake && error ? 'nx-shake' : ''
      } ${className}`.trim()}
    >
      <input
        type="text"
        inputMode={currency ? 'numeric' : allowDecimal ? 'decimal' : 'numeric'}
        pattern={!currency && !allowDecimal ? '[0-9]*' : undefined}
        autoComplete={currency ? 'off' : undefined}
        placeholder=" "
        value={value}
        onChange={(e) => handleInputChange(e.target.value)}
        required={required}
        data-testid={testId}
        className={error ? 'has-error' : undefined}
        aria-invalid={Boolean(error) || undefined}
      />
      <AutoScrollLabel>{label}</AutoScrollLabel>
      <div className="nx-num-stepper">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => adjust(1)}
          aria-label={`Aumentar ${label}`}
          title="Aumentar"
        >
          <ChevronUp className="w-3 h-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => adjust(-1)}
          aria-label={`Diminuir ${label}`}
          title="Diminuir"
        >
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>
      {error && (
        <p className="nx-field-error">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
};

interface CompactNumberInputProps {
  value: string | number;
  onChange: (nextVal: string) => void;
  placeholder?: string;
  step?: number;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  currency?: boolean;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
}

/**
 * Input numérico compacto (sem floating label) com o mesmo padrão oficial de setas NEO (.nx-num-stepper).
 */
export const CompactNumberInput: React.FC<CompactNumberInputProps> = ({
  value,
  onChange,
  placeholder,
  step = 1,
  min = 0,
  max,
  allowDecimal = true,
  currency = false,
  ariaLabel = 'Valor numérico',
  className = '',
  inputClassName = ''
}) => {
  const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;

  function adjust(direction: 1 | -1) {
    const parsed = parseDecimalNumber(value);
    const current = Number.isFinite(parsed) ? parsed : 0;
    let next = current + direction * step;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    if (currency) {
      onChange(formatCurrencyFromNumberBrl(next));
      return;
    }
    const formatted =
      decimals > 0 ? Number(next.toFixed(decimals)).toString() : String(Math.round(next));
    onChange(formatted);
  }

  function handleChange(raw: string) {
    if (currency) {
      onChange(formatCurrencyMaskBrl(raw));
      return;
    }
    if (!allowDecimal) {
      onChange(min !== undefined && min >= 0 ? raw.replace(/\D/g, '') : raw.replace(/[^\d-]/g, ''));
      return;
    }
    onChange(min !== undefined && min >= 0 ? raw.replace(/[^\d.,]/g, '') : raw.replace(/[^\d.,-]/g, ''));
  }

  return (
    <div className={`nx-inline-stepper-wrap ${className}`.trim()}>
      <input
        type="text"
        inputMode={currency ? 'numeric' : allowDecimal ? 'decimal' : 'numeric'}
        pattern={!currency && !allowDecimal ? '[0-9]*' : undefined}
        autoComplete={currency ? 'off' : undefined}
        placeholder={placeholder}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        className={`w-full h-10 px-2.5 rounded-xl border border-[var(--nx-border-strong)] bg-[var(--nx-surface)] text-xs text-[var(--nx-text)] tabular-data focus:outline-none focus:border-[var(--nx-primary)] ${inputClassName}`.trim()}
      />
      <div className="nx-num-stepper nx-num-stepper--compact">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => adjust(1)}
          aria-label={`Aumentar ${ariaLabel}`}
          title="Aumentar"
        >
          <ChevronUp className="w-2.5 h-2.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => adjust(-1)}
          aria-label={`Diminuir ${ariaLabel}`}
          title="Diminuir"
        >
          <ChevronDown className="w-2.5 h-2.5" />
        </button>
      </div>
    </div>
  );
};

export default NumberField;
