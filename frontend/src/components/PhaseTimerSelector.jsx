import React from 'react';
import { ChevronDown, Timer } from 'lucide-react';
import { PHASE_TIMER_LIMITS } from '../utils/constants';

const DEFAULT_KEYS = [
  'roleAssignmentSeconds',
  'courtActionSeconds',
  'policeIdentifySeconds',
  'mantriGuessSeconds',
  'revealSeconds',
  'roundResultsSeconds',
];

function timerValue(settings, key) {
  const fromPhase = settings?.phaseTimers?.[key];
  if (typeof fromPhase === 'number') return fromPhase;
  const legacy = key === 'courtActionSeconds' ? 'actionTimerSeconds' : 'turnTimerSeconds';
  if (typeof settings?.[legacy] === 'number') return settings[legacy];
  return PHASE_TIMER_LIMITS[key].default;
}

/**
 * Host-only phase countdown editors. Every value is clamped server-side against
 * PHASE_TIMER_LIMITS, so the sliders only need to offer the legal range.
 */
export default function PhaseTimerSelector({
  settings,
  disabled = false,
  onChange,
  keys = DEFAULT_KEYS,
}) {
  return (
    <details className="group rounded-xl bg-slate-950/70 border border-white/10">
      <summary className="cursor-pointer list-none px-3.5 min-h-[44px] py-3 flex items-center justify-between gap-2 text-[13px] font-bold text-slate-200 select-none">
        <span className="flex items-center gap-2">
          <Timer className="w-4 h-4 text-amber-300 shrink-0" />
          Phase Durations
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 group-open:rotate-180 transition" />
      </summary>

      <div className="px-3 pb-3 space-y-3">
        {keys.map((key) => {
          const limit = PHASE_TIMER_LIMITS[key];
          if (!limit) return null;
          const value = timerValue(settings, key);
          return (
            <div key={key}>
              <div className="flex items-center justify-between text-[11px] mb-1">
                <label htmlFor={`timer-${key}`} className="text-slate-400 font-semibold">
                  {limit.label}
                </label>
                <span className="font-display font-bold text-amber-300 tabular-nums">{value}s</span>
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
                className="w-full accent-amber-400 disabled:opacity-50 cursor-pointer"
              />
            </div>
          );
        })}
        <p className="text-[10px] text-slate-500 leading-relaxed">
          Timers are owned by the server, so every player counts down the same clock and a
          refresh never restarts a phase.
        </p>
      </div>
    </details>
  );
}
