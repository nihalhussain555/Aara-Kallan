import React from 'react';
import { ChevronDown, Timer } from 'lucide-react';
import { PHASE_TIMER_LIMITS } from '../utils/constants';

const DEFAULT_KEYS = [
  'roleAssignmentSeconds',
  'rajaRevealSeconds',
  'discoverySeconds',
  'policeIdentifySeconds',
  'revealSeconds',
  'roundResultsSeconds',
];

function timerValue(settings, key) {
  const fromPhase = settings?.phaseTimers?.[key];
  if (typeof fromPhase === 'number') return fromPhase;
  return PHASE_TIMER_LIMITS[key].default;
}

/**
 * Host-only phase countdown editors. Every value is clamped server-side against
 * PHASE_TIMER_LIMITS, so the sliders only need to offer the legal range.
 *
 * `discoverySeconds` arms once per rung, so a longer ladder means more timed turns rather
 * than a longer single search.
 */
export default function PhaseTimerSelector({
  settings,
  disabled = false,
  onChange,
  keys = DEFAULT_KEYS,
}) {
  return (
    <details className="group panel-inset">
      <summary className="cursor-pointer list-none px-3 min-h-[44px] py-2.5 flex items-center justify-between gap-2 text-[13px] font-bold text-ink select-none">
        <span className="flex items-center gap-2">
          <Timer className="w-4 h-4 text-gold-700 shrink-0" />
          Phase Durations
        </span>
        <ChevronDown className="w-4 h-4 text-ink-muted shrink-0 group-open:rotate-180 transition" />
      </summary>

      <div className="px-3 pb-3 space-y-3">
        {keys.map((key) => {
          const limit = PHASE_TIMER_LIMITS[key];
          if (!limit) return null;
          const value = timerValue(settings, key);
          return (
            <div key={key}>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <label htmlFor={`timer-${key}`} className="text-ink-soft font-semibold">
                  {limit.label}
                </label>
                <span className="font-display font-bold text-gold-800 tnum">{value}s</span>
              </div>
              <input
                id={`timer-${key}`}
                type="range"
                min={limit.min}
                max={limit.max}
                step={1}
                value={value}
                disabled={disabled}
                onChange={(e) =>
                  onChange({ phaseTimers: { ...settings?.phaseTimers, [key]: Number(e.target.value) } })
                }
                className="w-full accent-gold-600 cursor-pointer"
              />
            </div>
          );
        })}
        <p className="text-[10px] text-ink-muted leading-relaxed">
          Timers are owned by the server, so every player counts down the same clock and a
          refresh never restarts a phase.
        </p>
      </div>
    </details>
  );
}
