import React, {useEffect, useRef, useState} from 'react';

export interface NumericInputProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  decimals?: number;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  onChange: (val: number) => void;
  /** Fired on Enter or blur after clamping/parsing, even if onChange already synced the value while typing */
  onCommit?: (val: number) => void;
}

/**
 * CAD-grade numeric input that never fights the user while typing or clearing.
 * - Allows empty string, partial digits, decimals, and minus sign while focused.
 * - Live-syncs immediately whenever the typed number is valid and inside [min, max].
 * - Clamps cleanly to [min, max] on blur or Enter, and reverts on Escape.
 */
export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  decimals: decimalsProp,
  disabled = false,
  placeholder,
  className = '',
  ariaLabel,
  onChange,
  onCommit,
}) => {
  const [draft, setDraft] = useState<string>(() => formatNum(value));
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(formatNum(value));
    }
  }, [value, focused]);

  const clampAndRound = (n: number): number => {
    let clamped = n;
    if (Number.isFinite(min)) clamped = Math.max(min, clamped);
    if (Number.isFinite(max)) clamped = Math.min(max, clamped);
    // Avoid floating point noise like 0.30000000000000004
    const resolvedDecimals =
      decimalsProp !== undefined ? decimalsProp : getStepDecimals(step);
    if (resolvedDecimals > 0) {
      const factor = Math.pow(10, Math.max(resolvedDecimals, 2));
      clamped = Math.round(clamped * factor) / factor;
    } else if (Number.isInteger(step) && Number.isInteger(n)) {
      clamped = Math.round(clamped);
    }
    return clamped;
  };

  const commitDraft = (raw: string) => {
    const cleaned = raw.trim().replace(',', '.');
    if (cleaned === '' || cleaned === '-' || cleaned === '.' || cleaned === '-.') {
      setDraft(formatNum(value));
      return;
    }
    const parsed = Number(cleaned);
    if (Number.isNaN(parsed) || !Number.isFinite(parsed)) {
      setDraft(formatNum(value));
      return;
    }
    const finalVal = clampAndRound(parsed);
    setDraft(formatNum(finalVal));
    if (finalVal !== value) {
      onChange(finalVal);
    }
    onCommit?.(finalVal);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    // Allow digits, optional leading minus, decimal dot/comma, or empty string
    if (raw !== '' && !/^-?\d*[.,]?\d*$/.test(raw)) {
      return;
    }
    setDraft(raw);

    const cleaned = raw.trim().replace(',', '.');
    if (
      cleaned !== '' &&
      cleaned !== '-' &&
      cleaned !== '.' &&
      cleaned !== '-.' &&
      !cleaned.endsWith('.')
    ) {
      const parsed = Number(cleaned);
      if (
        !Number.isNaN(parsed) &&
        Number.isFinite(parsed) &&
        parsed >= min &&
        parsed <= max
      ) {
        onChange(parsed);
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commitDraft(draft);
      inputRef.current?.blur();
    } else if (e.key === 'Escape') {
      setDraft(formatNum(value));
      inputRef.current?.blur();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = Number(draft.replace(',', '.'));
      const current = Number.isNaN(base) ? value : base;
      const delta = e.key === 'ArrowUp' ? step : -step;
      const next = clampAndRound(current + delta);
      setDraft(formatNum(next));
      onChange(next);
    }
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
      value={draft}
      onFocus={(e) => {
        setFocused(true);
        // Select all text on focus for rapid CAD parameter entry
        e.currentTarget.select();
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      className={className}
    />
  );
};

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return String(Math.round(n * 1000) / 1000);
}

function getStepDecimals(step: number): number {
  const s = String(step);
  const idx = s.indexOf('.');
  return idx === -1 ? 0 : s.length - idx - 1;
}
