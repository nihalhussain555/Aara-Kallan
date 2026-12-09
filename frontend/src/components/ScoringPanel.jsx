import React, { useEffect, useState } from 'react';
import { ChevronDown, Repeat, Scale } from 'lucide-react';
import {
  CARD_SWAP_CHOICES,
  CARD_SWAP_LIMITS,
  ROLE_POINTS_MAX,
  ROLE_POINTS_MIN,
  ROLE_UI,
  ROLES,
  rolePointsFor,
} from '../utils/constants';

/** The ladder ranks a host can price. PRAJA never chooses, so it is not on this list. */
const PRICEABLE_ROLES = [ROLES.RAJA, ROLES.RANI, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN];

const RANK_HINT = {
  [ROLES.RAJA]: 'Paid to whoever finds the Rani',
  [ROLES.RANI]: 'Paid to whoever finds the rank below the Rani',
  [ROLES.MANTRI]: 'Paid to whoever finds the Police',
  [ROLES.POLICE]: 'Paid to whoever names the Kallan',
  [ROLES.KALLAN]: 'Paid to the thief when the Police misses',
};

function clampPoints(value) {
  return Math.min(ROLE_POINTS_MAX, Math.max(ROLE_POINTS_MIN, Math.round(value)));
}

/**
 * Host-only prize table. A rank's value is what its holder banks for uncovering the rank
 * below it, so the whole payout ladder is authored here rather than being hardcoded by the
 * engine. The server clamps every number against ROLE_POINTS_MIN/MAX on receipt.
 */
export default function ScoringPanel({
  settings,
  customRoles = [],
  disabled = false,
  onChange,
}) {
  const points = settings?.rolePoints || {};
  const [drafts, setDrafts] = useState({});

  // A committed value from the server replaces the local buffer, so a rejected edit
  // visibly snaps back instead of silently diverging from the room's real table.
  useEffect(() => {
    setDrafts({});
  }, [settings?.rolePoints]);

  const swapChoices = settings?.cardSwaps ?? CARD_SWAP_LIMITS.default;

  function commit(role, raw) {
    const next = clampPoints(Number(raw));
    setDrafts((d) => {
      const copy = { ...d };
      delete copy[role];
      return copy;
    });
    if (next !== points[role]) {
      onChange({ rolePoints: { ...points, [role]: next } });
    }
  }

  return (
    <details className="group rounded-xl bg-slate-950/70 border border-white/10">
      <summary className="cursor-pointer list-none px-3.5 min-h-[44px] py-3 flex items-center justify-between gap-2 text-[13px] font-bold text-slate-200 select-none">
        <span className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-amber-300 shrink-0" />
          Rank Points & Swaps
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 group-open:rotate-180 transition" />
      </summary>

      <div className="px-3 pb-3 space-y-3.5">
        <div className="space-y-1.5">
          {PRICEABLE_ROLES.map((role) => {
            const value = rolePointsFor(role, points, customRoles);
            return (
              <div key={role} className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-bold shrink-0 w-[74px] justify-center ${ROLE_UI[role].badge}`}
                >
                  {ROLE_UI[role].name}
                </span>
                <div className="min-w-0 flex-1">
                  <input
                    aria-label={`${ROLE_UI[role].name} points`}
                    type="number"
                    inputMode="numeric"
                    step={50}
                    min={ROLE_POINTS_MIN}
                    max={ROLE_POINTS_MAX}
                    disabled={disabled}
                    value={drafts[role] ?? String(value)}
                    onChange={(e) => setDrafts((d) => ({ ...d, [role]: e.target.value }))}
                    onBlur={(e) => commit(role, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commit(role, e.currentTarget.value);
                      }
                    }}
                    className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/15 text-sm text-white focus:outline-none focus:border-amber-400 disabled:opacity-70"
                  />
                  <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{RANK_HINT[role]}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <span className="block text-[11px] font-semibold text-slate-400 mb-1.5">
            Chits shuffled after a wrong search
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {CARD_SWAP_CHOICES.map((count) => (
              <button
                key={count}
                type="button"
                disabled={disabled || count < CARD_SWAP_LIMITS.min || count > CARD_SWAP_LIMITS.max}
                onClick={() => onChange({ cardSwaps: count })}
                aria-pressed={swapChoices === count}
                className={`min-h-[40px] rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition ${
                  disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                } ${
                  swapChoices === count
                    ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                    : 'bg-slate-950 border-white/15 text-slate-300 hover:border-white/30'
                }`}
              >
                <Repeat className="w-3.5 h-3.5 shrink-0" />
                {count}
              </button>
            ))}
          </div>
        </div>

        {customRoles.length > 0 && (
          <p className="text-[10px] text-slate-500 leading-relaxed">
            Your custom roles price themselves — edit their points in the Custom Roles panel.
          </p>
        )}
        <p className="text-[10px] text-slate-500 leading-relaxed">
          Only the server scores a round, and it pays each discovery once even if a client retries.
        </p>
      </div>
    </details>
  );
}
