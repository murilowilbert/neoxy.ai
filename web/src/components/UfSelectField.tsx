import React, { useMemo } from 'react';
import { CustomSelect, type SelectOption } from './CustomSelect';
import { BRAZIL_STATES, UfFlagIcon } from './UfFlagIcon';

export interface UfSelectFieldProps {
  value: string;
  onChange: (uf: string) => void;
  label?: string;
  placeholder?: string;
  ghostValue?: string;
  allowEmpty?: boolean;
  variant?: 'field' | 'compact';
  showTriggerIcon?: boolean;
  menuMinWidth?: number;
  className?: string;
  buttonClassName?: string;
  testId?: string;
}

export const UfSelectField: React.FC<UfSelectFieldProps> = ({
  value,
  onChange,
  label = 'UF',
  placeholder = 'UF',
  ghostValue,
  allowEmpty = true,
  variant = 'field',
  showTriggerIcon = true,
  menuMinWidth = 240,
  className = '',
  buttonClassName = '',
  testId
}) => {
  const normalizedValue = (value || '').trim().toUpperCase().slice(0, 2);
  const normalizedGhost = (ghostValue || '').trim().toUpperCase().slice(0, 2);
  const showGhost = !normalizedValue && Boolean(normalizedGhost);

  const options = useMemo<SelectOption[]>(() => {
    const emptyOption: SelectOption[] = allowEmpty
      ? [
          {
            value: '',
            label: 'Selecionar estado',
            triggerLabel: showGhost ? normalizedGhost : placeholder
          }
        ]
      : [];

    const stateOptions: SelectOption[] = BRAZIL_STATES.map((st) => ({
      value: st.uf,
      triggerLabel: st.uf,
      label: `${st.uf} — ${st.name}`,
      icon: <UfFlagIcon uf={st.uf} className="w-4 h-4" />
    }));

    return [...emptyOption, ...stateOptions];
  }, [allowEmpty, normalizedGhost, placeholder, showGhost]);

  return (
    <CustomSelect
      variant={variant}
      label={variant === 'field' ? label : undefined}
      placeholder={showGhost ? normalizedGhost : placeholder}
      value={normalizedValue}
      onChange={onChange}
      options={options}
      showTriggerIcon={showTriggerIcon}
      menuMinWidth={menuMinWidth}
      testId={testId}
      className={`${showGhost ? 'nx-field--ghost' : ''} ${className}`.trim()}
      buttonClassName={buttonClassName}
    />
  );
};

export default UfSelectField;
