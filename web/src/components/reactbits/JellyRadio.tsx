import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react';
import { motion, useReducedMotion } from 'motion/react';

import './JellyRadio.css';

export type JellyRadioItem =
  | string
  | {
      value: string;
      label?: ReactNode;
      icon?: ReactNode;
      title?: string;
      ariaLabel?: string;
      disabled?: boolean;
    };

export interface JellyRadioProps {
  items?: JellyRadioItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string, index: number) => void;
  chipColor?: string;
  activeColor?: string;
  textColor?: string;
  activeTextColor?: string;
  size?: 'sm' | 'md' | 'lg';
  gap?: number;
  radius?: number;
  swell?: number;
  barge?: number;
  shrink?: number;
  jelly?: number;
  bounce?: number;
  stagger?: number;
  stiffness?: number;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const DEFAULT_ITEMS: JellyRadioItem[] = ['Off', 'Low', 'Medium', 'High', 'Max'];
const SIZES: Record<string, [number, number, number]> = {
  sm: [30, 12, 10],
  md: [36, 13, 14],
  lg: [44, 14, 18]
};

const JellyRadio: React.FC<JellyRadioProps> = ({
  items = DEFAULT_ITEMS,
  value,
  defaultValue,
  onChange,
  chipColor = 'transparent',
  activeColor = 'var(--nx-volt-gradient)',
  textColor = 'var(--nx-muted)',
  activeTextColor = '#09090B',
  size = 'sm',
  gap = 6,
  radius = 10,
  disabled = false,
  ariaLabel = 'Options',
  className = ''
}) => {
  const list = items.map(it => (typeof it === 'string' ? { value: it, label: it } : it));
  const [inner, setInner] = useState(() => defaultValue ?? list[0]?.value);
  const current = value ?? inner;
  const at = Math.max(
    0,
    list.findIndex(it => it.value === current)
  );
  const reduce = useReducedMotion();
  const groupRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pillRect, setPillRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    ready: boolean;
  }>({ x: 0, y: 0, w: 0, h: 0, ready: false });
  const instantNextRef = useRef(true);
  const [h, font, px] = SIZES[size] ?? SIZES.md;
  const itemsKey = list.map(it => it.value).join('|');

  const syncIndicator = () => {
    const el = chipRefs.current[at];
    if (!el) return;
    const x = el.offsetLeft;
    const y = el.offsetTop;
    const w = el.offsetWidth;
    const ch = el.offsetHeight;
    if (w <= 0 || ch <= 0) return;
    setPillRect(prev => {
      if (
        prev.ready &&
        Math.abs(prev.x - x) < 0.5 &&
        Math.abs(prev.y - y) < 0.5 &&
        Math.abs(prev.w - w) < 0.5 &&
        Math.abs(prev.h - ch) < 0.5
      ) {
        return prev;
      }
      return { x, y, w, h: ch, ready: true };
    });
  };

  useLayoutEffect(() => {
    syncIndicator();
    const observer = new ResizeObserver(() => {
      instantNextRef.current = true;
      syncIndicator();
    });
    if (groupRef.current) observer.observe(groupRef.current);
    document.fonts?.ready.then(() => {
      instantNextRef.current = true;
      syncIndicator();
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, size, gap, at]);

  useEffect(() => {
    instantNextRef.current = false;
  }, [at]);

  const commit = (i: number) => {
    if (disabled || i === at || !list[i] || list[i].disabled) return;
    instantNextRef.current = false;
    if (value === undefined) setInner(list[i].value);
    onChange?.(list[i].value, i);
  };

  const stepFrom = (i: number, dir: number) => {
    const n = list.length;
    let j = i;
    for (let tries = 0; tries < n; tries++) {
      j = (j + dir + n) % n;
      if (!list[j].disabled) return j;
    }
    return i;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = stepFrom(i, 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = stepFrom(i, -1);
    else if (e.key === 'Home') next = stepFrom(-1, 1);
    else if (e.key === 'End') next = stepFrom(list.length, -1);
    else if (e.key === ' ' || e.key === 'Enter') next = i;
    if (next === null) return;
    e.preventDefault();
    commit(next);
    chipRefs.current[next]?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      data-disabled={disabled ? '' : undefined}
      className={`jelly-radio${className ? ` ${className}` : ''}`}
      style={
        {
          '--jr-chip': chipColor,
          '--jr-active': activeColor,
          '--jr-text': textColor,
          '--jr-active-text': activeTextColor,
          '--jr-gap': `${gap}px`,
          '--jr-radius': `${radius}px`,
          '--jr-h': `${h}px`,
          '--jr-font': `${font}px`,
          '--jr-px': `${px}px`,
          '--jr-pad-x': '4px',
          '--jr-pad-y': '4px'
        } as CSSProperties
      }
    >
      {pillRect.ready && (
        <motion.div
          aria-hidden="true"
          className="jelly-radio__indicator"
          initial={false}
          animate={{
            x: pillRect.x,
            y: pillRect.y,
            width: pillRect.w,
            height: pillRect.h
          }}
          transition={
            reduce || instantNextRef.current
              ? { duration: 0 }
              : { type: 'spring', stiffness: 460, damping: 32, mass: 0.85 }
          }
        />
      )}
      {list.map((it, i) => (
        <button
          key={it.value}
          ref={el => {
            chipRefs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === at}
          aria-label={it.ariaLabel || it.title || (typeof it.label === 'string' ? it.label : it.value)}
          title={it.title}
          tabIndex={i === at ? 0 : -1}
          disabled={disabled || !!it.disabled}
          className="jelly-radio__chip"
          data-on={i === at ? 'true' : 'false'}
          data-indicator={pillRect.ready ? 'true' : 'false'}
          onClick={() => commit(i)}
          onKeyDown={e => onKeyDown(e, i)}
        >
          <span className="jelly-radio__skin">
            {it.icon ? <span className="jelly-radio__icon">{it.icon}</span> : null}
            {it.label ? <span className="jelly-radio__label">{it.label}</span> : null}
          </span>
        </button>
      ))}
    </div>
  );
};

export default JellyRadio;
