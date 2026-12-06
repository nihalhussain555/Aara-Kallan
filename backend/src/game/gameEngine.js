import crypto from 'node:crypto';
import {
  ROLES,
  ROLE_META,
  GAME_PHASES,
  DEFAULT_SCORING,
  DEFAULT_SETTINGS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIN_ROUNDS,
  MAX_ROUNDS,
  ROUND_RESULTS_AUTO_NEXT_MS,
} from './constants.js';

export function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function buildRoleDeck(playerCount) {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const deck = [ROLES.RAJA, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN];
  while (deck.length < playerCount) {
    deck.push(ROLES.PRAJA);
  }
  return shuffleArray(deck);
}

export function sanitizeScoring(input = {}) {
  const merged = { ...DEFAULT_SCORING };
  for (const key of Object.keys(DEFAULT_SCORING)) {
    const val = Number(input[key]);
    if (Number.isFinite(val) && val >= 0 && val <= 5000) {
      merged[key] = Math.round(val);
    }
  }
  return merged;
}

export function validateRoundCount(value) {
  if (value === undefined || value === null || value === '') {
    return {
      ok: false,
      error: `Number of rounds must be a whole number between ${MIN_ROUNDS} and ${MAX_ROUNDS}.`,
    };
  }
  const num = Number(value);
  if (!Number.isInteger(num) || num < MIN_ROUNDS || num > MAX_ROUNDS) {
    return {
      ok: false,
      error: `Number of rounds must be a whole number between ${MIN_ROUNDS} and ${MAX_ROUNDS}.`,
    };
  }
  return { ok: true, value: num };
}

export function sanitizeSettings(input = {}) {
  const totalRounds = Number(input.totalRounds);
  const turnTimerSeconds = Number(input.turnTimerSeconds);
  const actionTimerSeconds = Number(input.actionTimerSeconds);
  return {
    totalRounds:
      Number.isInteger(totalRounds) && totalRounds >= MIN_ROUNDS && totalRounds <= MAX_ROUNDS
        ? totalRounds
        : DEFAULT_SETTINGS.totalRounds,
    turnTimerSeconds:
      Number.isFinite(turnTimerSeconds) && turnTimerSeconds >= 10 && turnTimerSeconds <= 90
        ? Math.round(turnTimerSeconds)
        : DEFAULT_SETTINGS.turnTimerSeconds,
    actionTimerSeconds:
      Number.isFinite(actionTimerSeconds) && actionTimerSeconds >= 8 && actionTimerSeconds <= 60
        ? Math.round(actionTimerSeconds)
        : DEFAULT_SETTINGS.actionTimerSeconds,
    scoring: sanitizeScoring(input.scoring || {}),
  };
}

export function createNewRound(players, roundNumber, settings) {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`Cannot start round with ${players.length} players.`);
  }

  const deck = buildRoleDeck(players.length);
  const rolesByPlayerId = {};
  let rajaId = null;
  let mantriId = null;
  let policeId = null;
  let kallanId = null;

  players.forEach((player, idx) => {
    const role = deck[idx];
    rolesByPlayerId[player.id] = role;
    if (role === ROLES.RAJA) rajaId = player.id;
    if (role === ROLES.MANTRI) mantriId = player.id;
    if (role === ROLES.POLICE) policeId = player.id;
    if (role === ROLES.KALLAN) kallanId = player.id;
  });

  const now = Date.now();
  return {
    roundNumber,
    phase: GAME_PHASES.ROLE_ASSIGNMENT,
    rolesByPlayerId,
    rajaId,
    mantriId,
    policeId,
    kallanId,
    rajaAcknowledged: false,
    policeAction: {
      done: false,
      targetId: null,
      targetIsKallan: null,
      publicClue: null, // { type: 'WARRANT' | 'CLEARED', suspectIds: string[], message: string }
    },
    mantriAction: {
      done: false,
      inspectedId: null,
      inspectedRoleCategory: null, // 'PRAJA' | 'COURT_MEMBER'
    },
    alibisSubmitted: [],
    guess: null,
    roundScores: null,
    phaseStartedAt: now,
    phaseDeadline: now + 3000, // 3s role card reveal transition into RAJA_REVEAL
    events: [
      {
        id: `evt-${now}-deal`,
        text: `Round ${roundNumber} begun! Secret royal chits have been dealt.`,
        type: 'system',
        timestamp: now,
      },
    ],
  };
}

export function advanceToRajaReveal(roundState) {
  if (roundState.phase !== GAME_PHASES.ROLE_ASSIGNMENT) {
    return { changed: false, error: 'Not in role assignment phase.' };
  }
  const now = Date.now();
  roundState.phase = GAME_PHASES.RAJA_REVEAL;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline = now + 8000;
  return { changed: true };
}

export function acknowledgeRaja(roundState, actorId, rajaName, settings) {
  if (roundState.phase !== GAME_PHASES.RAJA_REVEAL) {
    return { ok: false, error: 'Raja reveal is not active right now.' };
  }
  if (actorId && actorId !== roundState.rajaId) {
    return { ok: false, error: 'Only the Raja can summon the court.' };
  }
  if (roundState.rajaAcknowledged) {
    return { ok: false, error: 'Raja has already summoned the court.' };
  }

  const now = Date.now();
  roundState.rajaAcknowledged = true;
  roundState.phase = GAME_PHASES.COURT_ACTION;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline = now + (settings?.actionTimerSeconds || DEFAULT_SETTINGS.actionTimerSeconds) * 1000;
  roundState.events.push({
    id: `evt-${now}-raja`,
    text: `${rajaName} revealed as Raja! "Mantri & Police, step forth and find the Kallan!"`,
    type: 'raja',
    timestamp: now,
  });

  return { ok: true };
}

export function performPoliceAction(roundState, players, actorId, targetId) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { ok: false, error: 'Court actions are not active right now.' };
  }
  if (actorId !== roundState.policeId) {
    return { ok: false, error: 'Only the Police can perform patrol investigation.' };
  }
  if (roundState.policeAction.done) {
    return { ok: false, error: 'Police has already completed patrol investigation.' };
  }

  const target = players.find((p) => p.id === targetId);
  if (!target) {
    return { ok: false, error: 'Selected suspect not found.' };
  }
  if (targetId === roundState.policeId || targetId === roundState.rajaId) {
    return { ok: false, error: 'Police cannot investigate the Raja or themselves.' };
  }

  const isKallan = roundState.rolesByPlayerId[targetId] === ROLES.KALLAN;
  roundState.policeAction.done = true;
  roundState.policeAction.targetId = targetId;
  roundState.policeAction.targetIsKallan = isKallan;

  // For 5+ players, Police's patrol narrows down the search with a court clue
  if (players.length >= 5) {
    const hiddenNonPolice = players.filter(
      (p) => p.id !== roundState.rajaId && p.id !== roundState.policeId
    );
    if (isKallan) {
      const decoys = hiddenNonPolice.filter((p) => p.id !== targetId);
      const decoy = decoys[crypto.randomInt(0, decoys.length)];
      const pair = shuffleArray([targetId, decoy.id]);
      const names = pair.map((id) => players.find((p) => p.id === id)?.name).join(' or ');
      roundState.policeAction.publicClue = {
        type: 'WARRANT',
        suspectIds: pair,
        message: `Police Patrol Warrant: Strong trail leads to ${names}!`,
      };
    } else {
      roundState.policeAction.publicClue = {
        type: 'CLEARED',
        suspectIds: [targetId],
        message: `Police Patrol Report: ${target.name} has been verified NOT the Kallan.`,
      };
    }
  }

  const now = Date.now();
  roundState.events.push({
    id: `evt-${now}-police`,
    text: roundState.policeAction.publicClue
      ? roundState.policeAction.publicClue.message
      : 'Police completed their secret patrol across the court.',
    type: 'police',
    timestamp: now,
  });

  return { ok: true, isKallan };
}

export function performMantriAction(roundState, players, actorId, targetId = null) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { ok: false, error: 'Court actions are not active right now.' };
  }
  if (actorId !== roundState.mantriId) {
    return { ok: false, error: 'Only the Mantri can perform ministerial consultation.' };
  }
  if (roundState.mantriAction.done) {
    return { ok: false, error: 'Mantri has already completed consultation.' };
  }

  let inspectedId = null;
  let inspectedRoleCategory = null;

  if (players.length >= 5 && targetId) {
    const target = players.find((p) => p.id === targetId);
    if (!target) {
      return { ok: false, error: 'Selected player not found.' };
    }
    if (targetId === roundState.mantriId || targetId === roundState.rajaId) {
      return { ok: false, error: 'Mantri cannot question the Raja or themselves.' };
    }
    inspectedId = targetId;
    const role = roundState.rolesByPlayerId[targetId];
    inspectedRoleCategory = role === ROLES.PRAJA ? 'PRAJA' : 'SUSPECT_OR_POLICE';
  }

  roundState.mantriAction = {
    done: true,
    inspectedId,
    inspectedRoleCategory,
  };

  const now = Date.now();
  roundState.events.push({
    id: `evt-${now}-mantri-act`,
    text: 'Mantri has reviewed the royal court and is preparing to name the Kallan.',
    type: 'mantri',
    timestamp: now,
  });

  return { ok: true, inspectedRoleCategory };
}

export function submitAlibi(roundState, actorId) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { ok: false, error: 'Alibis can only be declared during court actions.' };
  }
  if (actorId === roundState.rajaId) {
    return { ok: false, error: 'The Raja does not need an alibi.' };
  }
  if (!roundState.alibisSubmitted.includes(actorId)) {
    roundState.alibisSubmitted.push(actorId);
  }
  return { ok: true };
}

export function canAdvanceToMantriGuess(roundState) {
  return (
    roundState.phase === GAME_PHASES.COURT_ACTION &&
    roundState.policeAction.done &&
    roundState.mantriAction.done
  );
}

export function advanceToMantriGuess(roundState, settings) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { changed: false };
  }
  const now = Date.now();
  roundState.phase = GAME_PHASES.MANTRI_GUESS;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline =
    now + (settings?.turnTimerSeconds || DEFAULT_SETTINGS.turnTimerSeconds) * 1000;
  roundState.events.push({
    id: `evt-${now}-guess-turn`,
    text: 'All eyes on the Mantri! Who is the Kallan?',
    type: 'turn',
    timestamp: now,
  });
  return { changed: true };
}

export function getValidSuspectIds(roundState, players) {
  return players
    .filter((p) => p.id !== roundState.rajaId && p.id !== roundState.mantriId)
    .map((p) => p.id);
}

export function submitMantriGuess(roundState, players, actorId, suspectId, settings) {
  if (roundState.phase !== GAME_PHASES.MANTRI_GUESS) {
    return { ok: false, error: 'It is not the Mantri guessing phase.' };
  }
  if (actorId !== roundState.mantriId) {
    return { ok: false, error: 'Only the Mantri can accuse the Kallan.' };
  }
  if (roundState.guess) {
    return { ok: false, error: 'Accusation has already been locked in.' };
  }

  const validSuspects = getValidSuspectIds(roundState, players);
  if (!validSuspects.includes(suspectId)) {
    return { ok: false, error: 'Invalid suspect selected.' };
  }

  const correct = suspectId === roundState.kallanId;
  const now = Date.now();
  const mantriPlayer = players.find((p) => p.id === roundState.mantriId);
  const suspectPlayer = players.find((p) => p.id === suspectId);

  roundState.guess = {
    mantriId: roundState.mantriId,
    suspectId,
    correct,
    submittedAt: now,
  };

  roundState.roundScores = calculateRoundScores(roundState, players, settings?.scoring);
  roundState.phase = GAME_PHASES.REVEAL_ROLES;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline = now + 4500;

  roundState.events.push({
    id: `evt-${now}-accuse`,
    text: correct
      ? `${mantriPlayer?.name} (Mantri) accused ${suspectPlayer?.name} — KALLAN CAUGHT!`
      : `${mantriPlayer?.name} (Mantri) accused ${suspectPlayer?.name} — WRONG! The Kallan escaped!`,
    type: correct ? 'caught' : 'escaped',
    timestamp: now,
  });

  return { ok: true, correct, roundScores: roundState.roundScores };
}

export function calculateRoundScores(roundState, players, customScoring = DEFAULT_SCORING) {
  const scoring = sanitizeScoring(customScoring);
  const caught = Boolean(roundState.guess?.correct);
  const policeFoundKallan = Boolean(roundState.policeAction?.targetIsKallan);
  const scores = {};

  for (const player of players) {
    const role = roundState.rolesByPlayerId[player.id];
    let basePoints = 0;
    let bonusPoints = 0;
    let reason = '';

    switch (role) {
      case ROLES.RAJA:
        basePoints = scoring.raja;
        reason = 'Sovereign Raja of the court';
        break;
      case ROLES.MANTRI:
        basePoints = caught ? scoring.mantriCatch : scoring.mantriMiss;
        reason = caught ? 'Successfully identified the Kallan!' : 'Accused the wrong suspect';
        break;
      case ROLES.POLICE:
        basePoints = caught ? scoring.policeCatch : scoring.policeMiss;
        if (policeFoundKallan) {
          bonusPoints = scoring.policePatrolBonus;
          reason = caught
            ? 'Kallan caught + Sharp Patrol Bonus!'
            : 'Earned Sharp Patrol Bonus despite Mantri miss';
        } else {
          reason = caught ? 'Assisted the court in catching the Kallan' : 'Kallan evaded capture';
        }
        break;
      case ROLES.KALLAN:
        basePoints = caught ? scoring.kallanCaught : scoring.kallanEscape;
        reason = caught ? 'Caught red-handed!' : 'Escaped undetected & stole the reward!';
        break;
      case ROLES.PRAJA:
      default:
        basePoints = caught ? scoring.prajaCatch : scoring.prajaMiss;
        reason = caught ? 'Kingdom secured!' : 'Court fell into confusion';
        break;
    }

    scores[player.id] = {
      playerId: player.id,
      role,
      basePoints,
      bonusPoints,
      totalPoints: basePoints + bonusPoints,
      reason,
    };
  }

  return scores;
}

export function advanceToRoundResults(roundState, nextRoundDelayMs = ROUND_RESULTS_AUTO_NEXT_MS) {
  if (roundState.phase !== GAME_PHASES.REVEAL_ROLES) {
    return { changed: false };
  }
  const now = Date.now();
  roundState.phase = GAME_PHASES.ROUND_RESULTS;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline =
    typeof nextRoundDelayMs === 'number' && nextRoundDelayMs > 0 ? now + nextRoundDelayMs : null;
  return { changed: true };
}

export function computeStandings(players, roundHistory) {
  const totals = {};
  const stats = {};

  for (const p of players) {
    totals[p.id] = 0;
    stats[p.id] = {
      timesRaja: 0,
      timesMantri: 0,
      timesPolice: 0,
      timesKallan: 0,
      timesPraja: 0,
      kallanEscapes: 0,
      mantriCatches: 0,
      policeHits: 0,
    };
  }

  for (const round of roundHistory) {
    for (const p of players) {
      const entry = round.scores?.[p.id];
      if (!entry) continue;
      totals[p.id] = (totals[p.id] || 0) + entry.totalPoints;

      const s = stats[p.id];
      if (!s) continue;
      if (entry.role === ROLES.RAJA) s.timesRaja += 1;
      if (entry.role === ROLES.MANTRI) {
        s.timesMantri += 1;
        if (round.caught) s.mantriCatches += 1;
      }
      if (entry.role === ROLES.POLICE) {
        s.timesPolice += 1;
        if (entry.bonusPoints > 0) s.policeHits += 1;
      }
      if (entry.role === ROLES.KALLAN) {
        s.timesKallan += 1;
        if (!round.caught) s.kallanEscapes += 1;
      }
      if (entry.role === ROLES.PRAJA) s.timesPraja += 1;
    }
  }

  return [...players]
    .map((p) => ({
      playerId: p.id,
      name: p.name,
      avatar: p.avatar,
      isBot: Boolean(p.isBot),
      totalScore: totals[p.id] || 0,
      stats: stats[p.id],
    }))
    .sort((a, b) => b.totalScore - a.totalScore);
}

/**
 * Projects sanitized room state for a specific viewer.
 * Never leaks other players' secret roles prior to REVEAL_ROLES.
 */
export function projectRoomForPlayer(room, viewerPlayerId) {
  const rs = room.roundState;
  const isRevealedPhase =
    rs &&
    [GAME_PHASES.REVEAL_ROLES, GAME_PHASES.ROUND_RESULTS, GAME_PHASES.GAME_OVER].includes(rs.phase);

  const players = room.players.map((p) => {
    let visibleRole = null;
    if (rs) {
      if (isRevealedPhase) {
        visibleRole = rs.rolesByPlayerId[p.id] || null;
      } else if (p.id === viewerPlayerId) {
        visibleRole = rs.rolesByPlayerId[p.id] || null;
      } else if (p.id === rs.rajaId && rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) {
        visibleRole = ROLES.RAJA;
      }
    }

    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      isHost: p.id === room.hostId,
      isBot: Boolean(p.isBot),
      personality: p.personality || null,
      ready: Boolean(p.ready),
      connected: p.isBot ? true : Boolean(p.connected),
      score: room.scores[p.id] || 0,
      role: visibleRole,
      hasActed: rs ? rs.alibisSubmitted.includes(p.id) : false,
    };
  });

  let sanitizedRound = null;
  if (rs) {
    const viewerIsPolice = viewerPlayerId === rs.policeId;
    const viewerIsMantri = viewerPlayerId === rs.mantriId;

    sanitizedRound = {
      roundNumber: rs.roundNumber,
      phase: rs.phase,
      rajaId: rs.phase === GAME_PHASES.ROLE_ASSIGNMENT ? null : rs.rajaId,
      rajaAcknowledged: rs.rajaAcknowledged,
      myRole: rs.rolesByPlayerId[viewerPlayerId] || null,
      myRoleMeta: ROLE_META[rs.rolesByPlayerId[viewerPlayerId]] || null,
      policeDone: rs.policeAction.done,
      mantriDone: rs.mantriAction.done,
      policeClue: rs.policeAction.publicClue,
      privatePoliceResult:
        viewerIsPolice || isRevealedPhase
          ? {
              targetId: rs.policeAction.targetId,
              targetIsKallan: rs.policeAction.targetIsKallan,
            }
          : null,
      privateMantriResult:
        viewerIsMantri || isRevealedPhase
          ? {
              inspectedId: rs.mantriAction.inspectedId,
              inspectedRoleCategory: rs.mantriAction.inspectedRoleCategory,
            }
          : null,
      canMantriGuess: rs.phase === GAME_PHASES.MANTRI_GUESS && viewerIsMantri && !rs.guess,
      canPoliceAct:
        rs.phase === GAME_PHASES.COURT_ACTION && viewerIsPolice && !rs.policeAction.done,
      canMantriAct:
        rs.phase === GAME_PHASES.COURT_ACTION && viewerIsMantri && !rs.mantriAction.done,
      guess: rs.guess,
      roundScores: isRevealedPhase ? rs.roundScores : null,
      revealedRoles: isRevealedPhase ? rs.rolesByPlayerId : null,
      phaseStartedAt: rs.phaseStartedAt,
      phaseDeadline: rs.phaseDeadline,
      events: rs.events.slice(-12),
    };
  }

  return {
    code: room.code,
    mode: room.mode,
    difficulty: room.difficulty || null,
    hostId: room.hostId,
    settings: room.settings,
    status: room.status,
    players,
    roundState: sanitizedRound,
    roundHistory: room.roundHistory,
    standings:
      room.status === 'GAME_OVER' || rs?.phase === GAME_PHASES.GAME_OVER
        ? computeStandings(room.players, room.roundHistory)
        : null,
    viewerId: viewerPlayerId,
  };
}
