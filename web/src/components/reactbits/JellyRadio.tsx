import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from 'react';
import { motion, useAnimate, useReducedMotion } from 'motion/react';

import './JellyRadio.css';

export type JellyRadioItem =
  | string
  | {
      value: string;
      label?: ReactNode;
      icon?: ReactNode;
      title?: string;
      ariaLabel?: string;
      testId?: string;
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
  variant?: 'default' | 'segmented';
  layout?: 'equal' | 'auto';
  activeLabelOnly?: boolean;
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
  variant = 'default',
  layout = 'equal',
  activeLabelOnly = false,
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
  const [indicatorScope, animateIndicator] = useAnimate();
  const prevAtRef = useRef(at);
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

  const isSegmented = variant === 'segmented';

  const syncIndicator = () => {
    const groupEl = groupRef.current;
    const el = chipRefs.current[at];
    if (!el || !groupEl) return;
    let x = el.offsetLeft;
    let y = el.offsetTop;
    let w = el.offsetWidth;
    let ch = el.offsetHeight;
    if (isSegmented) {
      const gRect = groupEl.getBoundingClientRect();
      const cRect = el.getBoundingClientRect();
      ch = groupEl.clientHeight;
      y = 0;
      if (activeLabelOnly) {
        const ICON_W = 40;
        const innerW = groupEl.clientWidth;
        x = at * ICON_W;
        w =
          at === list.length - 1
            ? Math.max(ICON_W, innerW - x)
            : Math.max(ICON_W, innerW - (list.length - 1) * ICON_W);
      } else {
        x = Math.max(0, cRect.left - gRect.left - groupEl.clientLeft);
        w = at === list.length - 1 ? Math.max(0, groupEl.clientWidth - x) : cRect.width;
      }
    }
    if (w <= 0 || ch <= 0) return;
    setPillRect(prev => {
      if (
        prev.ready &&
        Math.abs(prev.x - x) < 0.25 &&
        Math.abs(prev.y - y) < 0.25 &&
        Math.abs(prev.w - w) < 0.25 &&
        Math.abs(prev.h - ch) < 0.25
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
  }, [itemsKey, size, gap, at, isSegmented, activeLabelOnly]);

  useEffect(() => {
    const moved = prevAtRef.current !== at;
    prevAtRef.current = at;
    if (moved && !reduce && !instantNextRef.current && indicatorScope.current && !activeLabelOnly) {
      animateIndicator(
        indicatorScope.current,
        { scaleX: [1, 1.12, 1] },
        { duration: 0.34, ease: [0.22, 1, 0.36, 1] }
      );
    }
    instantNextRef.current = false;
  }, [at, reduce, animateIndicator, indicatorScope, activeLabelOnly]);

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
      data-variant={variant}
      data-layout={layout}
      className={`jelly-radio${isSegmented ? ' jelly-radio--segmented' : ''}${
        isSegmented && layout === 'auto' ? ' jelly-radio--segmented-auto' : ''
      }${activeLabelOnly ? ' jelly-radio--active-label-only' : ''}${className ? ` ${className}` : ''}`}
      style={
        {
          '--jr-chip': chipColor,
          '--jr-active': activeColor,
          '--jr-text': textColor,
          '--jr-active-text': activeTextColor,
          '--jr-gap': isSegmented ? '0px' : `${gap}px`,
          '--jr-radius': isSegmented ? '0px' : `${radius}px`,
          '--jr-h': `${h}px`,
          '--jr-font': `${font}px`,
          '--jr-px': `${px}px`,
          '--jr-pad-x': isSegmented ? '0px' : '4px',
          '--jr-pad-y': isSegmented ? '0px' : '4px',
          '--jr-cols': list.length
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
              : isSegmented && activeLabelOnly
                ? { duration: 0.32, ease: [0.22, 1, 0.36, 1] }
                : isSegmented
                  ? { type: 'spring', stiffness: 390, damping: 25, mass: 0.88 }
                  : { type: 'spring', stiffness: 440, damping: 28, mass: 0.85 }
          }
        >
          <div ref={indicatorScope} className="jelly-radio__indicator-fill" />
        </motion.div>
      )}
      {list.map((it, i) => {
        const hideLabel = activeLabelOnly && i !== at && Boolean(it.icon);
        const tooltipText =
          it.title || (typeof it.label === 'string' ? it.label : undefined);
        return (
          <button
            key={it.value}
            ref={el => {
              chipRefs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={i === at}
            aria-label={it.ariaLabel || tooltipText || it.value}
            data-testid={it.testId}
            title={tooltipText}
            data-tooltip={activeLabelOnly && i !== at ? tooltipText : undefined}
            tabIndex={i === at ? 0 : -1}
            disabled={disabled || !!it.disabled}
            className={`jelly-radio__chip${
              (it.icon && !it.label) || hideLabel ? ' jelly-radio__chip--icon-only' : ''
            }`}
            data-on={i === at ? 'true' : 'false'}
            data-indicator={pillRect.ready ? 'true' : 'false'}
            onClick={() => commit(i)}
            onKeyDown={e => onKeyDown(e, i)}
          >
            <span
              className={`jelly-radio__skin${
                it.icon && it.label && !hideLabel ? ' jelly-radio__skin--icon-label' : ''
              }`}
            >
              {it.icon ? <span className="jelly-radio__icon">{it.icon}</span> : null}
              {it.label && (!hideLabel || activeLabelOnly) ? (
                <span className="jelly-radio__label">{it.label}</span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
};

export default JellyRadio;
