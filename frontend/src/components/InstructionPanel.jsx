import React, { useMemo } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Crown,
  Hand,
  Loader2,
  Lightbulb,
  ScrollText,
  Search,
  ShieldAlert,
  Siren,
} from 'lucide-react';
import { DEFAULT_ROLE_POINTS, GAME_PHASES, roleUiFor } from '../utils/constants';

/**
 * Contextual "what do I do right now" coach for the game board. Everything it reads is
 * already public in the room projection — phase, chooser, hunted rank, pick history — so
 * it can never leak a sealed chit. It replaces what a human host would shout across the
 * table: whose turn it is, what to tap, and why the last pick changed the board.
 */

function headlineFor(ctx) {
  const { rs, d, iAmChooser, isFinalRung, chooser, targetName, rajaName } = ctx;

  if (rs.phase === GAME_PHASES.ROLE_ASSIGNMENT) {
    return {
      icon: <ScrollText className="w-4 h-4" />,
      title: rs.myRoleRevealed ? 'Your chit is open — read it quietly' : 'Scratch your sealed chit',
      lines: rs.myRoleRevealed
        ? [
            'The court waits for every player. Keep your role to yourself.',
            'The hunt begins once everyone has scratched — or the timer runs out.',
          ]
        : [
            'Rub the foil on your card to see your secret role.',
            'Only you can see what is written on your chit.',
          ],
    };
  }

  if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
    return iAmChooser
      ? {
          icon: <Crown className="w-4 h-4" />,
          title: 'You are the Raja!',
          lines: [
            'You are revealed to everyone. Press "Summon Court" to start.',
            `Your first job: find who hides the ${ctx.raniName}.`,
            'If you sit too long, the court starts without you.',
          ],
        }
      : {
          icon: <Crown className="w-4 h-4" />,
          title: `${rajaName} is the Raja`,
          lines: [
            'The Raja is the only role revealed at the start.',
            `Wait for ${rajaName} to summon the court — then the hunt for the ${ctx.raniName} begins.`,
            'Your chit stays secret. Nobody scores from just watching.',
          ],
        };
  }

  if (rs.phase === GAME_PHASES.DISCOVERY || rs.phase === GAME_PHASES.POLICE_IDENTIFY) {
    if (iAmChooser) {
      return isFinalRung
        ? {
            icon: <Siren className="w-4 h-4" />,
            title: 'Find the Kallan. You have only one chance.',
            lines: [
              'Tap one player, then confirm the name.',
              'Whichever way it lands, the thief is the seat that is paid — your call only decides what they bank.',
              'This call ends the round either way — no second pick, and no chit moves.',
            ],
          }
        : {
            icon: <Search className="w-4 h-4" />,
            title: `Find the player holding ${targetName}`,
            lines: [
              `Select one sealed chit and press Search.`,
              `Wrong pick: your chit trades with theirs, they take the turn, and the same rank is still the target. No points are lost.`,
              `Correct pick: nothing is exchanged, you bank the points your own rank is worth, and the seat you found hunts one rung lower.`,
            ],
          };
    }
    const chooserLabel = chooser?.isBot ? `${chooser?.name} (AI)` : chooser?.name || 'The chooser';
    return {
      icon: chooser?.isBot ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hand className="w-4 h-4" />,
      title: isFinalRung
        ? `${chooserLabel} is naming the Kallan`
        : `${chooserLabel} hunts the ${targetName}`,
      lines: isFinalRung
        ? [
            'This is the final call — it ends the round.',
            'Watch the face of the chooser. That pick decides it all.',
          ]
        : [
            `Only ${chooser?.isBot ? 'the AI' : chooserLabel} can pick right now.`,
            'If they miss, the two chits swap and the search moves to a new player.',
            'Bluff, stay calm, and keep your chit unreadable.',
          ],
    };
  }

  if (rs.phase === GAME_PHASES.REVEAL_ROLES) {
    const caught = Boolean(rs.resolution?.caught);
    return {
      icon: caught ? <CheckCircle2 className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />,
      title: caught ? 'Police caught Kallan! The round is over.' : 'Kallan escaped! The round is over.',
      lines: caught
        ? [
            'Every chit is flipped open — the whole ladder stands revealed.',
            'The thief was named, so they bank the points the caller’s rank was worth.',
            'The Police scores nothing for making the call.',
          ]
        : [
            'Every chit is flipped open — the whole ladder stands revealed.',
            'The thief was never named, so they walk free with the Kallan bounty.',
            'Nobody else is paid for the missed call.',
          ],
    };
  }

  if (rs.phase === GAME_PHASES.ROUND_RESULTS) {
    return {
      icon: <ScrollText className="w-4 h-4" />,
      title: `Round ${rs.roundNumber} is settled`,
      lines: [
        'Read the score breakdown: every award shows the reason it was paid.',
        ctx.nextRound
          ? 'The next round deals fresh chits automatically when this timer ends.'
          : 'Final standings are being prepared...',
      ],
    };
  }

  return { icon: <ScrollText className="w-4 h-4" />, title: 'Royal Durbar', lines: [] };
}

/** The running "why did the board just change" line, from the public pick history. */
function whyLine(ctx) {
  const { lastPick, players, roleNameFor, rolePoints, customRoles } = ctx;
  if (!lastPick) return null;

  const by = players.find((p) => p.id === lastPick.chooserId)?.name || 'The chooser';
  const whom = players.find((p) => p.id === lastPick.targetId)?.name || 'a seat';
  const hunted = lastPick.role ? roleNameFor(lastPick.role) : 'the rank';

  if (lastPick.correct) {
    if (lastPick.role === 'KALLAN') {
      const bounty = roleUiFor(lastPick.chooserRole, customRoles, rolePoints)?.points || 0;
      return `${whom} really was the Kallan. The final call pays the thief rather than the caller, so ${whom} banks the ${bounty} pts the caller's rank was worth and the round is settled.`;
    }
    const finderPts = roleUiFor(lastPick.chooserRole, customRoles, rolePoints)?.points || 0;
    return `${by} found the ${hunted} and banks ${finderPts} pts — points always pay the rank that was searching, as the reward for reading the court right. No chit moved, so ${whom} takes the turn and hunts one rung lower.`;
  }
  return `${whom} is not the ${hunted}. A wrong pick just trades the two chits: ${whom} now carries the searching role, so the search hands over to them. Nobody loses points for guessing.`;
}

export default function InstructionPanel({ room, secondsLeft, warningSeconds, criticalSeconds }) {
  const rs = room?.roundState;

  const ctx = useMemo(() => {
    if (!rs) return null;
    const players = room.players || [];
    const customRoles = room.customRoles || [];
    const rolePoints = room.settings?.rolePoints || DEFAULT_ROLE_POINTS;
    const d = rs.discovery || {};
    const chooser = players.find((p) => p.id === d.chooserId);
    const isFinalRung = rs.phase === GAME_PHASES.POLICE_IDENTIFY;
    const roleNameFor = (roleId) => roleUiFor(roleId, customRoles, rolePoints)?.name || roleId;
    const lastPick = (d.selectionHistory || [])[d.selectionHistory?.length - 1] || null;
    const raja = players.find((p) => p.id === rs.rajaId);
    return {
      rs,
      d,
      players,
      customRoles,
      rolePoints,
      chooser,
      isFinalRung,
      roleNameFor,
      lastPick,
      searching:
        (rs.phase === GAME_PHASES.DISCOVERY || rs.phase === GAME_PHASES.POLICE_IDENTIFY) &&
        !d.complete,
      iAmChooser:
        ((rs.phase === GAME_PHASES.DISCOVERY || rs.phase === GAME_PHASES.POLICE_IDENTIFY) &&
          !d.complete &&
          d.chooserId === room.viewerId) ||
        (rs.phase === GAME_PHASES.RAJA_REVEAL && rs.rajaId === room.viewerId && !rs.rajaAcknowledged),
      targetName: roleNameFor(d.targetRole || '') || 'the next rank',
      raniName: roleNameFor('RANI'),
      rajaName: raja?.name || 'The Raja',
      nextRound: rs.roundNumber < (room.settings?.totalRounds || 1),
      chooserName: chooser?.name || 'the chooser',
    };
  }, [rs, room.players, room.viewerId, room.customRoles, room.settings?.rolePoints, room.settings?.totalRounds]);

  if (!ctx) return null;
  const head = headlineFor(ctx);

  // Only surface a "why" line while the search is live and a pick just happened.
  const why = ctx.searching && ctx.lastPick ? whyLine(ctx) : null;

  const timeWarn =
    ctx.searching && secondsLeft > 0 && secondsLeft <= criticalSeconds
      ? 'Time is almost up — lock in your pick!'
      : ctx.searching && secondsLeft > 0 && secondsLeft <= warningSeconds
        ? 'Move fast — the clock is running low.'
        : null;

  const timeoutNote = ctx.searching
    ? ctx.isFinalRung
      ? 'If the clock hits 0:00, no call is made — the Kallan escapes and banks their own bounty.'
      : 'If the clock hits 0:00, this search ends — the round settles as a Kallan escape, and the thief is paid.'
    : null;

  return (
    <div className="panel p-3 xs:p-4 space-y-2" role="status" aria-live="polite">
      <div key={`${rs.phase}-${ctx.lastPick?.at || 0}-${rs.roundNumber}`} className="animate-reveal-pop space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-gold-500/18 border border-gold-600/45 text-gold-800 grid place-items-center shrink-0 animate-pulse-gold">
            <Lightbulb className="w-4 h-4" />
          </span>
          <p className="font-display text-[13px] xs:text-sm font-bold text-ink leading-snug">{head.title}</p>
        </div>
        <ul className="space-y-1 pl-1">
          {head.lines.map((line, i) => (
            <li key={i} className="flex items-start gap-2 text-[12px] xs:text-[13px] text-ink-soft leading-snug">
              <span className="mt-[7px] w-1.5 h-1.5 rounded-full bg-gold-600/60 shrink-0" aria-hidden="true" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      {why && (
        <div className="panel-inset flex items-start gap-2 p-2.5 text-[12px] xs:text-[13px] text-ink-soft leading-snug animate-reveal-pop">
          <ArrowLeftRight className="w-3.5 h-3.5 text-brown-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{why}</span>
        </div>
      )}

      {(timeWarn || timeoutNote) && (
        <div className="flex flex-col xs:flex-row xs:items-center gap-1.5 xs:gap-3 text-[11px] xs:text-[12px]">
          {timeWarn && (
            <span
              className={`flex items-center gap-1.5 font-bold ${
                secondsLeft <= criticalSeconds ? 'text-burgundy-700 animate-timer-alarm' : 'text-gold-800'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              {timeWarn}
            </span>
          )}
          {timeoutNote && <span className="text-ink-muted">{timeoutNote}</span>}
        </div>
      )}
    </div>
  );
}
