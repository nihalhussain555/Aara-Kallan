import React from 'react';
import { roleConfigForPlayerCount, roleUiFor } from '../utils/constants';

export default function RoleRosterPreview({
  playerCount,
  customRoles = [],
  rolePoints = null,
}) {
  const config = roleConfigForPlayerCount(Number(playerCount), customRoles);
  if (!config) return null;

  const selectionRoles = new Set(config.progression);

  return (
    <div className="panel-inset p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="kicker text-[11px]">Roles in this court</span>
        <span className="text-[11px] font-semibold text-ink-muted">
          {config.roles.length} unique roles
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {config.roles.map((roleId) => {
          const role = roleUiFor(roleId, customRoles, rolePoints);
          if (!role) return null;
          return (
            <div
              key={roleId}
              className="min-w-0 flex items-center justify-between gap-1.5 rounded-md border border-ink/10 bg-parchment/60 px-2 py-1.5"
              style={{ borderLeftColor: role.accent, borderLeftWidth: 3 }}
            >
              <span className="text-[11px] font-semibold text-ink truncate">{role.name}</span>
              <span className="text-[10px] text-ink-muted shrink-0">{role.points} pts</span>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-ink-muted leading-relaxed">
        {selectionRoles.size} roles take part in the search; other unique roles stay sealed.
      </p>
    </div>
  );
}
