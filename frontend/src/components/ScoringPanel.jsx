import React, { useEffect, useState } from 'react';
import { ChevronDown, Scale } from 'lucide-react';
import {
  ROLE_POINTS_MAX,
  ROLE_POINTS_MIN,
  ROLE_UI,
  ROLES,
  rolePointsFor,
} from '../utils/constants';

/**
 * The ladder ranks a host can price. PRAJA never chooses, so it is off this list; KALLAN is on
 * it because the final call pays the thief.
 */
const PRICEABLE_ROLES = [ROLES.RAJA, ROLES.RANI, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN];

const RANK_HINT = {
  [ROLES.RAJA]: 'Paid to the crown for finding the Rani',
  [ROLES.RANI]: 'Paid to the Rani for finding the rank below',
  [ROLES.MANTRI]: 'Paid to the Mantri for finding the Police',
  [ROLES.POLICE]: 'Paid to the thief when the Police names them on the final call',
  [ROLES.KALLAN]: "Paid to the thief's own chit when the final call misses",
};

function clampPoints(value) {
  return Math.min(ROLE_POINTS_MAX, Math.max(ROLE_POINTS_MIN, Math.round(value)));
}

/**
 * Host-only prize table. A rank's value is what its holder banks for uncovering the rank
 * below it, and the Kallan value is what the thief collects when the final call misses, so
 * the whole payout ladder is authored here rather than being hardcoded by the engine. The
 * server clamps every number against ROLE_POINTS_MIN/MAX on receipt.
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
    <details className="group panel-inset">
      <summary className="cursor-pointer list-none px-3 min-h-[44px] py-2.5 flex items-center justify-between gap-2 text-[13px] font-bold text-ink select-none">
        <span className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-gold-700 shrink-0" />
          Rank Points
        </span>
        <ChevronDown className="w-4 h-4 text-ink-muted shrink-0 group-open:rotate-180 transition" />
      </summary>

      <div className="px-3 pb-3 space-y-3.5">
        <div className="space-y-1.5">
          {PRICEABLE_ROLES.map((role) => {
            const value = rolePointsFor(role, points, customRoles);
            return (
              <div key={role} className="flex items-center gap-2">
                <span
                  className={`chip w-[74px] justify-center shrink-0 ${ROLE_UI[role].badge}`}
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
                    className="field text-sm min-h-[40px] px-2.5 py-1.5"
                  />
                  <p className="text-[10px] text-ink-muted mt-0.5 leading-snug">{RANK_HINT[role]}</p>
                </div>
              </div>
            );
          })}
        </div>

        {customRoles.length > 0 && (
          <p className="text-[10px] text-ink-muted leading-relaxed">
            Your custom roles price themselves — edit their points in the Custom Roles panel.
          </p>
        )}
        <p className="text-[10px] text-ink-muted leading-relaxed">
          Only the server scores a round, and it pays each discovery once even if a client retries.
        </p>
      </div>
    </details>
  );
}
