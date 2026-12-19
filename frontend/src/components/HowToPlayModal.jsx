import React from 'react';
import { X, Target, ArrowDown, Repeat2, Trophy, Siren } from 'lucide-react';
import {
  ROLES,
  DEFAULT_ROLE_POINTS,
  roleConfigForPlayerCount,
  roleUiFor,
} from '../utils/constants';
import { RoleIllustration } from './RoleCard';

function taskFor(role, ui, selectionRoles) {
  if (role === ROLES.RAJA) return 'Lead the round. Pick a sealed player seat and search for the Rani.';
  if (role === ROLES.POLICE) return 'Make one final choice: name the player you believe is Kallan.';
  if (role === ROLES.KALLAN) return 'Stay hidden. The Police gets one final guess; the round ends after it.';
  if (!selectionRoles.has(role)) return 'Keep your role secret while the active search roles investigate.';
  return `When you take the turn, search for the next rank below ${ui.name}.`;
}
function earnsFor(role, ui, selectionRoles) {
  if (role === ROLES.KALLAN) return 'Never any points, caught or free — the thief is not a rank that can score.';
  if (role === ROLES.POLICE)
    return `Name the Kallan on the final call to bank ${ui.points} points. Name the wrong seat, or run out of time, and nobody is paid.`;
  if (!selectionRoles.has(role)) return 'A unique sealed role in this court; it does not take a search turn in the configured progression.';
  return `Find the next rank to earn ${ui.points} points. A wrong pick earns nothing.`;
}

export default function HowToPlayModal({ open, onClose, room }) {
  if (!open) return null;
  const customRoles = room?.customRoles || [];
  const rolePoints = room?.settings?.rolePoints || DEFAULT_ROLE_POINTS;
  const playerCount = room?.settings?.playerCount || 4;
  const roleConfig = roleConfigForPlayerCount(playerCount, customRoles);
  const roles = roleConfig?.roles || roleConfigForPlayerCount(4)?.roles || [];
  const selectionRoles = new Set(
    room?.roundState?.discovery?.sequence || roleConfig?.progression || []
  );
  const selectionNames = [...selectionRoles]
    .map((role) => roleUiFor(role, customRoles, rolePoints)?.name)
    .filter(Boolean)
    .join(' → ');

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-forest-950/80" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="panel relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl shadow-lift p-4 xs:p-5 sm:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]" role="dialog" aria-modal="true" aria-labelledby="guide-title">
        <button type="button" onClick={onClose} className="absolute top-2 right-2 sm:top-3 sm:right-3 w-11 h-11 grid place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/5" aria-label="Close How to Play"><X /></button>
        <div className="pr-12">
          <span className="chip font-ml">കളി നിയമങ്ങൾ</span>
          <h2 id="guide-title" className="t-section font-bold text-ink mt-2">How to Play & Role Guide</h2>
          <p className="text-sm text-ink-soft mt-2 leading-relaxed">Find the hidden roles, earn points, and help the Police catch the Kallan. Roles stay secret during play; this guide explains what each role does without showing who has it.</p>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3">
          <article className="panel-inset p-4"><h3 className="font-bold text-ink flex gap-2 items-center"><Target className="w-4 h-4 text-gold-700"/>The goal</h3><p className="text-sm text-ink-soft mt-1.5">The Raja starts the hunt. Players search the rank ladder one seat at a time. Earn the most points across all rounds to win.</p></article>
          <article className="panel-inset p-4"><h3 className="font-bold text-ink flex gap-2 items-center"><ArrowDown className="w-4 h-4 text-gold-700"/>The rank ladder</h3><p className="text-sm text-ink-soft mt-1.5">This {playerCount}-player court searches: {selectionNames}. Other unique roles stay sealed as possible decoys.</p></article>
          <article className="panel-inset p-4"><h3 className="font-bold text-ink flex gap-2 items-center"><Repeat2 className="w-4 h-4 text-gold-700"/>Choose a player</h3><p className="text-sm text-ink-soft mt-1.5">On your turn, tap an eligible sealed seat, then press Search to confirm. A correct choice reveals that rank, awards the points your own rank is worth, and hands the turn to the player you found. A wrong choice earns no points: your cards exchange and the selected player takes the same turn.</p></article>
          <article className="panel-inset p-4"><h3 className="font-bold text-ink flex gap-2 items-center"><Siren className="w-4 h-4 text-gold-700"/>Police and the final call</h3><p className="text-sm text-ink-soft mt-1.5">Police gets one final guess at Kallan, and no cards exchange on it. Name the thief and the Police bank their own rank value — “Police Caught Kallan!”. Name the wrong seat, or let the clock run out, and nobody is paid. Either way the Kallan scores 0, the round ends there, and every role is revealed.</p></article>
        </div>

        <div className="mt-6">
          <div className="flex flex-wrap items-end justify-between gap-2 mb-3"><div><h3 className="kicker">Meet the roles</h3><p className="text-xs text-ink-muted mt-1">Points shown use this room’s settings.</p></div><span className="chip"><Trophy className="w-3.5 h-3.5"/> Highest total wins</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {roles.map((role) => {
              const ui = roleUiFor(role, customRoles, rolePoints);
              return <article key={role} className="panel-inset p-3.5 flex gap-3 min-w-0">
                <div className="shrink-0 w-[4.5rem] h-[6.25rem] rounded-lg border bg-[#f5eddd] flex flex-col items-center justify-center" style={{ borderColor: `${ui.accent}66`, color: ui.accent }}>
                  <RoleIllustration role={role} customRoles={customRoles} className="w-12 h-12" />
                  <span className="font-display text-[11px] font-bold text-ink mt-1">{ui.name}</span>
                  <span className="text-[9px] text-ink-muted">{ui.rewardKind === 'none' ? 'No points' : `${ui.points} pts`}</span>
                </div>
                <div className="min-w-0"><h4 className="font-display font-bold text-ink">{ui.name}</h4><p className="text-xs text-ink-soft mt-1 leading-relaxed">{ui.description}</p><p className="text-xs text-ink mt-2"><strong>What to do:</strong> {taskFor(role, ui, selectionRoles)}</p><p className="text-xs text-gold-800 mt-1"><strong>Points:</strong> {earnsFor(role, ui, selectionRoles)}</p></div>
              </article>;
            })}
          </div>
        </div>
        <div className="mt-6 flex justify-end"><button type="button" onClick={onClose} className="btn-action btn-gold w-auto px-5">Got It, Let’s Play!</button></div>
      </section>
    </div>
  );
}
