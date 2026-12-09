import React, { useEffect, useState } from 'react';
import { MAX_ROUNDS, MIN_ROUNDS, ROUND_PRESETS } from '../utils/constants';

export function validateCustomRoundInput(rawValue) {
  if (rawValue === '' || rawValue === null || rawValue === undefined) {
    return `Enter a number between ${MIN_ROUNDS} and ${MAX_ROUNDS}.`;
  }
  const num = Number(rawValue);
  if (!Number.isInteger(num) || num < MIN_ROUNDS || num > MAX_ROUNDS) {
    return `Rounds must be a whole number between ${MIN_ROUNDS} and ${MAX_ROUNDS}.`;
  }
  return '';
}

export default function RoundSelector({
  value,
  onChange,
  onValidityChange,
  disabled = false,
  requireExplicitApply = false,
  label = 'Rounds',
}) {
  const isPresetValue = ROUND_PRESETS.includes(value);
  const [customMode, setCustomMode] = useState(!isPresetValue);
  const [customText, setCustomText] = useState(String(value ?? 5));
  const [error, setError] = useState('');

  useEffect(() => {
    if (value !== null && value !== undefined) {
      if (disabled || !ROUND_PRESETS.includes(value)) {
        setCustomMode(!ROUND_PRESETS.includes(value));
      }
      setCustomText(String(value));
      setError('');
      onValidityChange?.(true, '');
    }
  }, [value, disabled]);

  const handlePresetClick = (preset) => {
    if (disabled) return;
    setCustomMode(false);
    setCustomText(String(preset));
    setError('');
    onValidityChange?.(true, '');
    onChange(preset);
  };

  const handleCustomClick = () => {
    if (disabled) return;
    setCustomMode(true);
    const seed = value && value >= MIN_ROUNDS && value <= MAX_ROUNDS ? String(value) : '5';
    setCustomText(seed);
    setError('');
    onValidityChange?.(true, '');
  };

  const handleCustomInputChange = (e) => {
    const nextText = e.target.value;
    setCustomText(nextText);
    const validationErr = validateCustomRoundInput(nextText);
    setError(validationErr);
    onValidityChange?.(!validationErr, validationErr);

    if (!validationErr && !requireExplicitApply) {
      onChange(Number(nextText));
    }
  };

  const commitCustomValue = () => {
    if (disabled) return;
    const validationErr = validateCustomRoundInput(customText);
    setError(validationErr);
    onValidityChange?.(!validationErr, validationErr);
    if (!validationErr) {
      const parsed = Number(customText);
      if (parsed !== value) {
        onChange(parsed);
      }
    }
  };

  const handleKeyDown = (e) => {
    if (requireExplicitApply && e.key === 'Enter') {
      e.preventDefault();
      commitCustomValue();
    }
  };

  return (
    <div className="space-y-2">
      {label && (
        <div className="flex items-center justify-between">
          <label className="kicker">{label}</label>
          <span className="text-[11px] font-bold text-gold-800 tnum">
            {value} {value === 1 ? 'Round' : 'Rounds'}
          </span>
        </div>
      )}

      {/* Two tidy rows of three on a phone; one row once there is room. */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {ROUND_PRESETS.map((preset) => {
          const active = !customMode && value === preset;
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              onClick={() => handlePresetClick(preset)}
              aria-pressed={active}
              className="btn-choice"
            >
              {preset}
            </button>
          );
        })}

        <button
          type="button"
          disabled={disabled}
          onClick={handleCustomClick}
          aria-pressed={customMode}
          className="btn-choice"
        >
          Custom
        </button>
      </div>

      {customMode && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={MIN_ROUNDS}
              max={MAX_ROUNDS}
              step={1}
              disabled={disabled}
              value={customText}
              onChange={handleCustomInputChange}
              onBlur={requireExplicitApply ? commitCustomValue : undefined}
              onKeyDown={handleKeyDown}
              placeholder={`${MIN_ROUNDS}-${MAX_ROUNDS}`}
              aria-label="Custom number of rounds"
              className="field min-h-[44px]"
            />
            {requireExplicitApply && !disabled && (
              <button
                type="button"
                onClick={commitCustomValue}
                disabled={Boolean(error)}
                className="btn-gold min-h-[44px] px-3.5 rounded-lg text-xs shrink-0"
              >
                Apply
              </button>
            )}
          </div>
          {error ? (
            <p className="text-[11px] text-burgundy-700 font-semibold">{error}</p>
          ) : (
            <p className="text-[11px] text-ink-muted">
              Enter between {MIN_ROUNDS} and {MAX_ROUNDS} rounds.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
