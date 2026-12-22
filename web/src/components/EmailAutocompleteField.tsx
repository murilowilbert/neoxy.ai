import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle } from 'lucide-react';

export const DEFAULT_EMAIL_DOMAINS = [
  '@gmail.com',
  '@outlook.com',
  '@hotmail.com',
  '@icloud.com',
  '@empresa.com.br'
];

export interface EmailAutocompleteFieldProps {
  value: string;
  onChange: (next: string) => void;
  label?: string;
  id?: string;
  testId?: string;
  suggestionsTestId?: string;
  error?: string;
  errorTestId?: string;
  hasError?: boolean;
  shake?: boolean;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
  placeholder?: string;
  ghostValue?: string;
  onBlur?: () => void;
  onFocus?: () => void;
  className?: string;
  inputClassName?: string;
  variant?: 'field' | 'plain';
  domains?: string[];
}

export const EmailAutocompleteField: React.FC<EmailAutocompleteFieldProps> = ({
  value,
  onChange,
  label = 'E-mail',
  id,
  testId,
  suggestionsTestId,
  error,
  errorTestId,
  hasError = false,
  shake = false,
  required = false,
  disabled = false,
  autoComplete = 'off',
  placeholder,
  ghostValue,
  onBlur,
  onFocus,
  className = '',
  inputClassName = '',
  variant = 'field',
  domains = DEFAULT_EMAIL_DOMAINS
}) => {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
    openUpward: boolean;
  } | null>(null);
  const fieldRef = useRef<HTMLDivElement>(null);

  const rawValue = value || '';
  const atIndex = rawValue.indexOf('@');
  const hasAt = atIndex >= 0;
  const localPart = (hasAt ? rawValue.slice(0, atIndex) : rawValue).trim();
  const typedDomain = hasAt ? rawValue.slice(atIndex) : '';

  const suggestions = useMemo(() => {
    const lowerRaw = rawValue.toLowerCase();
    if (localPart.length < 1 || domains.some((d) => lowerRaw.endsWith(d.toLowerCase()))) {
      return [];
    }
    const lowerTypedDomain = typedDomain.toLowerCase();
    return domains
      .filter((d) => !hasAt || d.toLowerCase().startsWith(lowerTypedDomain))
      .map((domain) => ({
        domain,
        full: localPart + domain
      }));
  }, [rawValue, localPart, hasAt, typedDomain, domains]);

  const isDropdownVisible = open && !disabled && suggestions.length > 0;

  useLayoutEffect(() => {
    if (!isDropdownVisible) {
      setDropdownRect(null);
      setActiveIdx(-1);
      return;
    }

    const updatePos = () => {
      const el = fieldRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const estimatedHeight = Math.min(suggestions.length * 40 + 12, 220);
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight + 16;
      setDropdownRect({
        top: openUpward ? rect.top - 6 : rect.bottom + 6,
        left: rect.left,
        width: rect.width,
        openUpward
      });
    };

    updatePos();
    window.addEventListener('scroll', updatePos, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('scroll', updatePos, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [isDropdownVisible, suggestions.length]);

  const handleSelect = (fullEmail: string) => {
    onChange(fullEmail);
    setOpen(false);
    setActiveIdx(-1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownVisible) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' && activeIdx >= 0 && suggestions[activeIdx]) {
      e.preventDefault();
      handleSelect(suggestions[activeIdx].full);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setActiveIdx(-1);
    }
  };

  const showErrorState = Boolean(error || hasError);
  const showGhost = variant === 'field' && !rawValue && Boolean(ghostValue);

  const portalMenu =
    isDropdownVisible &&
    dropdownRect &&
    createPortal(
      <ul
        data-testid={suggestionsTestId}
        className="nx-email-suggestions"
        style={{
          position: 'fixed',
          top: dropdownRect.top,
          left: dropdownRect.left,
          width: dropdownRect.width,
          right: 'auto',
          zIndex: 10070,
          transform: dropdownRect.openUpward ? 'translateY(-100%)' : undefined
        }}
      >
        {suggestions.map((sug, idx) => (
          <li key={sug.full}>
            <button
              type="button"
              onMouseEnter={() => setActiveIdx(idx)}
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelect(sug.full);
              }}
              className={idx === activeIdx ? 'bg-[var(--nx-primary-soft)]' : undefined}
            >
              <span className="font-semibold text-[var(--nx-text)]">{localPart}</span>
              <span className="text-[var(--nx-muted)]">{sug.domain}</span>
            </button>
          </li>
        ))}
      </ul>,
      document.body
    );

  if (variant === 'plain') {
    return (
      <div ref={fieldRef} className={`relative ${className}`.trim()}>
        <input
          id={id}
          type="email"
          inputMode="email"
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          disabled={disabled}
          value={value}
          data-testid={testId}
          aria-invalid={showErrorState || undefined}
          className={`${inputClassName}`.trim()}
          onFocus={() => {
            setOpen(true);
            onFocus?.();
          }}
          onBlur={() => {
            onBlur?.();
            setTimeout(() => setOpen(false), 140);
          }}
          onKeyDown={handleKeyDown}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActiveIdx(-1);
          }}
        />
        {error && (
          <p className="nx-field-error" data-testid={errorTestId}>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        )}
        {portalMenu}
      </div>
    );
  }

  return (
    <div
      ref={fieldRef}
      className={`nx-field relative ${showGhost ? 'nx-field--ghost' : ''} ${
        shake && showErrorState ? 'nx-shake' : ''
      } ${className}`.trim()}
    >
      <input
        id={id}
        type="email"
        placeholder={placeholder ?? ' '}
        autoComplete={autoComplete}
        required={required}
        disabled={disabled}
        value={value}
        data-testid={testId}
        aria-invalid={showErrorState || undefined}
        className={`${showErrorState ? 'has-error' : ''} ${inputClassName}`.trim() || undefined}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
        onBlur={() => {
          onBlur?.();
          setTimeout(() => setOpen(false), 140);
        }}
        onKeyDown={handleKeyDown}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIdx(-1);
        }}
      />
      {showGhost && <span className="nx-ghost-value !right-3">{ghostValue}</span>}
      {label && <label htmlFor={id}>{label}</label>}
      {error && (
        <p className="nx-field-error" data-testid={errorTestId}>
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {portalMenu}
    </div>
  );
};

export default EmailAutocompleteField;
