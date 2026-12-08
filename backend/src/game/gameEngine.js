import crypto from 'node:crypto';
import {
  ROLES,
  ROLE_META,
  GAME_PHASES,
  DEFAULT_SCORING,
  DEFAULT_SETTINGS,
  PHASE_TIMER_LIMITS,
  TIMER_WARNING_SECONDS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIN_ROUNDS,
  MAX_ROUNDS,
  MAX_CUSTOM_ROLES,
  CUSTOM_ROLE_ID_PREFIX,
  CUSTOM_ROLE_NAME_MIN,
  CUSTOM_ROLE_NAME_MAX,
  CUSTOM_ROLE_POINTS_MIN,
  CUSTOM_ROLE_POINTS_MAX,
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

/** The five royal roles are wired into the engine's rules — a host may not shadow them. */
const RESERVED_ROLE_NAMES = new Set([
  ...Object.values(ROLES).map((r) => r.toLowerCase()),
  ...Object.values(ROLE_META).map((m) => m.name.toLowerCase()),
]);

export function sanitizeCustomRoleName(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_ROLE_NAME_MAX);
}

function newCustomRoleId() {
  return `${CUSTOM_ROLE_ID_PREFIX}-${crypto.randomUUID().slice(0, 10)}`;
}

function isCustomRoleId(value) {
  return typeof value === 'string' && value.startsWith(`${CUSTOM_ROLE_ID_PREFIX}-`);
}

/**
 * Normalises a room's custom role list into `{ id, name, points }` entries. Malformed
 * rows are dropped rather than thrown, and the uniqueness rules — a name may not repeat
 * (case-insensitively), may not shadow a royal role, and no two roles may score the same
 * — are enforced here so every caller inherits them.
 */
export function sanitizeCustomRoles(input) {
  if (!Array.isArray(input)) return [];
  const usedNames = new Set();
  const usedPoints = new Set();
  const roles = [];
  for (const raw of input) {
    if (roles.length >= MAX_CUSTOM_ROLES) break;
    const name = sanitizeCustomRoleName(raw?.name);
    const points = Number(raw?.points);
    if (name.length < CUSTOM_ROLE_NAME_MIN) continue;
    if (
      !Number.isInteger(points) ||
      points < CUSTOM_ROLE_POINTS_MIN ||
      points > CUSTOM_ROLE_POINTS_MAX
    ) {
      continue;
    }
    const key = name.toLowerCase();
    if (RESERVED_ROLE_NAMES.has(key) || usedNames.has(key) || usedPoints.has(points)) continue;
    usedNames.add(key);
    usedPoints.add(points);
    roles.push({ id: isCustomRoleId(raw?.id) ? raw.id : newCustomRoleId(), name, points });
  }
  return roles;
}

/**
 * Validates the single role a host is adding or editing. `siblings` are the room's other
 * roles, which is what uniqueness is measured against.
 */
export function validateCustomRoleDraft(draft = {}, siblings = []) {
  const name = sanitizeCustomRoleName(draft.name);
  if (name.length < CUSTOM_ROLE_NAME_MIN) {
    return {
      ok: false,
      error: `Role name needs ${CUSTOM_ROLE_NAME_MIN} to ${CUSTOM_ROLE_NAME_MAX} characters.`,
    };
  }
  if (RESERVED_ROLE_NAMES.has(name.toLowerCase())) {
    return { ok: false, error: `${name} is a royal court role — choose another name.` };
  }
  const points = Number(draft.points);
  if (
    !Number.isInteger(points) ||
    points < CUSTOM_ROLE_POINTS_MIN ||
    points > CUSTOM_ROLE_POINTS_MAX
  ) {
    return {
      ok: false,
      error: `Role points must be a whole number from ${CUSTOM_ROLE_POINTS_MIN} to ${CUSTOM_ROLE_POINTS_MAX}.`,
    };
  }
  const nameTwin = siblings.find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (nameTwin) {
    return { ok: false, error: `A role named ${nameTwin.name} already exists in this room.` };
  }
  const pointsTwin = siblings.find((r) => r.points === points);
  if (pointsTwin) {
    return {
      ok: false,
      error: `${pointsTwin.name} already scores ${points} points — every role needs its own value.`,
    };
  }
  return { ok: true, role: { id: isCustomRoleId(draft.id) ? draft.id : newCustomRoleId(), name, points } };
}

/**
 * Metadata for any dealt role id, royal or custom. Custom entries are shaped like
 * ROLE_META so the existing reveal/UI paths keep working unchanged.
 */
export function roleMetaFor(roleId, customRoles = []) {
  if (!roleId) return null;
  if (ROLE_META[roleId]) return ROLE_META[roleId];
  const custom = customRoles.find((r) => r.id === roleId);
  if (!custom) return null;
  return {
    id: custom.id,
    name: custom.name,
    malayalam: null,
    title: 'Custom Court Role',
    description: `A role devised by the host. It scores a flat ${custom.points} points whenever it is dealt.`,
    isCustom: true,
    points: custom.points,
  };
}

/**
 * The four core court roles always ride in the deck. Any extra seats go to the host's
 * custom roles first — at most one of each, so a role never doubles up in a round —
 * and fall back to Praja when they run out. A room without custom roles deals exactly
 * the traditional deck.
 */
export function buildRoleDeck(playerCount, customRoles = []) {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const deck = [ROLES.RAJA, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN];
  const extras = sanitizeCustomRoles(customRoles).map((r) => r.id);
  for (let i = 0; deck.length < playerCount; i += 1) {
    deck.push(i < extras.length ? extras[i] : ROLES.PRAJA);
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

export function sanitizePhaseTimers(input = {}) {
  const sanitized = {};
  for (const [key, limits] of Object.entries(PHASE_TIMER_LIMITS)) {
    const candidate = Number(input[key]);
    sanitized[key] = Number.isFinite(candidate)
      ? Math.round(Math.min(limits.max, Math.max(limits.min, candidate)))
      : limits.default;
  }
  return sanitized;
}

const LEGACY_TIMER_KEYS = {
  courtActionSeconds: 'actionTimerSeconds',
  mantriGuessSeconds: 'turnTimerSeconds',
};

export function sanitizeSettings(input = {}) {
  const totalRounds = Number(input.totalRounds);
  const rawTimers = { ...(input.phaseTimers || {}) };
  for (const [phaseKey, legacyKey] of Object.entries(LEGACY_TIMER_KEYS)) {
    if (rawTimers[phaseKey] === undefined && input[legacyKey] !== undefined) {
      rawTimers[phaseKey] = input[legacyKey];
    }
  }
  const phaseTimers = sanitizePhaseTimers(rawTimers);

  return {
    totalRounds:
      Number.isInteger(totalRounds) && totalRounds >= MIN_ROUNDS && totalRounds <= MAX_ROUNDS
        ? totalRounds
        : DEFAULT_SETTINGS.totalRounds,
    // Legacy aliases kept in sync with phaseTimers for older clients.
    turnTimerSeconds: phaseTimers.mantriGuessSeconds,
    actionTimerSeconds: phaseTimers.courtActionSeconds,
    phaseTimers,
    scoring: sanitizeScoring(input.scoring || {}),
  };
}

/** Absolute server deadline helper — the single source of truth for every countdown. */
export function phaseTimerMs(settings, phase) {
  const timers = settings?.phaseTimers || {};
  const key = {
    [GAME_PHASES.ROLE_ASSIGNMENT]: 'roleAssignmentSeconds',
    [GAME_PHASES.RAJA_REVEAL]: 'rajaRevealSeconds',
    [GAME_PHASES.COURT_ACTION]: 'courtActionSeconds',
    [GAME_PHASES.POLICE_IDENTIFY]: 'policeIdentifySeconds',
    [GAME_PHASES.MANTRI_GUESS]: 'mantriGuessSeconds',
    [GAME_PHASES.REVEAL_ROLES]: 'revealSeconds',
    [GAME_PHASES.ROUND_RESULTS]: 'roundResultsSeconds',
  }[phase];
  if (key && Number.isFinite(timers[key])) return timers[key] * 1000;
  if (phase === GAME_PHASES.COURT_ACTION) {
    return (settings?.actionTimerSeconds || DEFAULT_SETTINGS.actionTimerSeconds) * 1000;
  }
  if (phase === GAME_PHASES.MANTRI_GUESS) {
    return (settings?.turnTimerSeconds || DEFAULT_SETTINGS.turnTimerSeconds) * 1000;
  }
  if (phase === GAME_PHASES.ROLE_ASSIGNMENT) {
    return PHASE_TIMER_LIMITS.roleAssignmentSeconds.default * 1000;
  }
  if (phase === GAME_PHASES.RAJA_REVEAL) return 8000;
  if (phase === GAME_PHASES.REVEAL_ROLES) return 4500;
  return ROUND_RESULTS_AUTO_NEXT_MS;
}

export function isPhaseExpired(roundState, now = Date.now()) {
  return Boolean(roundState?.phaseDeadline) && now >= roundState.phaseDeadline;
}

function setPhase(roundState, phase, settings, now = Date.now()) {
  roundState.phase = phase;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline = phase === GAME_PHASES.GAME_OVER ? null : now + phaseTimerMs(settings, phase);
  return roundState.phaseDeadline - now;
}

function pushEvent(roundState, text, type, now = Date.now()) {
  roundState.events.push({ id: `evt-${now}-${type}-${roundState.events.length}`, text, type, timestamp: now });
}

export function createNewRound(players, roundNumber, settings, customRoles = []) {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`Cannot start round with ${players.length} players.`);
  }

  // Snapshot the roster for this round: scores, history and replays must describe the
  // roles as the host defined them at deal time, not whatever they are edited to later.
  const dealtCustomRoles = sanitizeCustomRoles(customRoles);
  const deck = buildRoleDeck(players.length, dealtCustomRoles);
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
  const roundState = {
    roundNumber,
    phase: GAME_PHASES.ROLE_ASSIGNMENT,
    rolesByPlayerId,
    customRoles: dealtCustomRoles,
    rajaId,
    mantriId,
    policeId,
    kallanId,
    rajaAcknowledged: false,
    // Players who have physically scratched their chit open this round. The deal
    // phase holds until this list covers everyone.
    roleRevealedBy: [],
    roleRevealGraceUsed: false,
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
    // The Police's decisive "who is the Kallan" identification for this round.
    identification: null, // { policeId, targetId, correct, submittedAt }
    alibisSubmitted: [],
    guess: null,
    roundScores: null,
    resolution: null, // { caught: boolean, by: 'POLICE' | 'MANTRI' | 'TIMEOUT' }
    phaseStartedAt: now,
    phaseDeadline: now + phaseTimerMs(settings, GAME_PHASES.ROLE_ASSIGNMENT),
    events: [
      {
        id: `evt-${now}-deal`,
        text: `Round ${roundNumber} begun! Secret royal chits have been dealt — scratch yours to learn your role.`,
        type: 'system',
        timestamp: now,
      },
    ],
  };
  return roundState;
}

/**
 * Records that a player scratched their own chit open. Idempotent, so a refresh or a
 * second tap never re-deals the role or re-opens the round.
 */
export function markRoleRevealed(roundState, playerId) {
  if (!roundState || !playerId) return { ok: false, changed: false };
  if (!Array.isArray(roundState.roleRevealedBy)) roundState.roleRevealedBy = [];
  if (roundState.roleRevealedBy.includes(playerId)) return { ok: true, changed: false };
  roundState.roleRevealedBy.push(playerId);
  return { ok: true, changed: true };
}

/** Ids of everyone still holding an unscratched chit. */
export function pendingRoleReveals(roundState, players) {
  const revealed = roundState?.roleRevealedBy || [];
  return players.filter((p) => !revealed.includes(p.id)).map((p) => p.id);
}

export function advanceToRajaReveal(roundState, settings) {
  if (roundState.phase !== GAME_PHASES.ROLE_ASSIGNMENT) {
    return { changed: false, error: 'Not in role assignment phase.' };
  }
  setPhase(roundState, GAME_PHASES.RAJA_REVEAL, settings);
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
  setPhase(roundState, GAME_PHASES.COURT_ACTION, settings, now);
  roundState.events.push({
    id: `evt-${now}-raja`,
    text: `${rajaName} revealed as Raja! "Mantri & Police, step forth and find the Kallan!"`,
    type: 'raja',
    timestamp: now,
  });

  return { ok: true };
}

/**
 * Records the Police's suspect selection and publishes the resulting court clue.
 * Legal only during the POLICE_IDENTIFY phase.
 */
export function performPoliceAction(roundState, players, actorId, targetId) {
  if (roundState.phase !== GAME_PHASES.POLICE_IDENTIFY) {
    return { ok: false, error: 'Police identification is not active right now.' };
  }
  if (actorId !== roundState.policeId) {
    return { ok: false, error: 'Only the Police can identify a suspect.' };
  }
  if (roundState.policeAction.done) {
    return { ok: false, error: 'Police has already identified a suspect this round.' };
  }
  if (isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The identification window has closed." };
  }

  const target = players.find((p) => p.id === targetId);
  if (!target) {
    return { ok: false, error: 'Selected suspect not found.' };
  }
  if (targetId === roundState.policeId) {
    return { ok: false, error: 'Police cannot identify themselves.' };
  }
  if (targetId === roundState.rajaId) {
    return { ok: false, error: 'The Raja is above suspicion.' };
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

/**
 * The Police's decisive turn: name the player they believe is the Kallan.
 * Server-authoritative — validates role, room membership, duplicate and deadline.
 */
export function submitPoliceIdentification(roundState, players, actorId, targetId, settings) {
  if (roundState.phase !== GAME_PHASES.POLICE_IDENTIFY) {
    return { ok: false, error: 'It is not the Police identification phase.' };
  }
  if (actorId !== roundState.policeId) {
    return { ok: false, error: 'Only the Police can identify the Kallan.' };
  }
  if (roundState.identification || roundState.policeAction.done) {
    return { ok: false, error: 'The Police has already made an identification this round.' };
  }
  if (isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The identification window has closed." };
  }

  const res = performPoliceAction(roundState, players, actorId, targetId);
  if (!res.ok) return res;

  const now = Date.now();
  const correct = targetId === roundState.kallanId;
  const suspect = players.find((p) => p.id === targetId);
  const police = players.find((p) => p.id === roundState.policeId);

  roundState.identification = {
    policeId: roundState.policeId,
    targetId,
    correct,
    submittedAt: now,
  };

  // Every identification publishes a court-visible clue, even below 5 players.
  roundState.policeAction.publicClue = correct
    ? {
        type: 'WARRANT',
        suspectIds: [targetId],
        message: `Police identification: ${police?.name} names ${suspect?.name} as the Kallan!`,
      }
    : {
        type: 'CLEARED',
        suspectIds: [targetId],
        message: `Police identification: ${suspect?.name} is NOT the Kallan.`,
      };

  if (correct) {
    resolveRound(roundState, players, settings, { caught: true, by: 'POLICE' }, now);
    return { ok: true, correct, endsRound: true, roundScores: roundState.roundScores };
  }

  roundState.events.push({
    id: `evt-${now}-identify-miss`,
    text: `${police?.name} (Police) identified ${suspect?.name} — but they are NOT the Kallan!`,
    type: 'escaped',
    timestamp: now,
  });
  // One identification per round: a miss closes the case just like a hit does.
  resolveRound(roundState, players, settings, { caught: false, by: 'POLICE' }, now);
  return { ok: true, correct, endsRound: true, roundScores: roundState.roundScores };
}

/** Marks the Police turn as failed when their timer expires without an identification. */
export function expirePoliceIdentification(roundState) {
  const now = Date.now();
  roundState.identification = {
    policeId: roundState.policeId,
    targetId: null,
    correct: false,
    expired: true,
    submittedAt: now,
  };
  pushEvent(
    roundState,
    'Time ran out! The Police could not identify the Kallan this round.',
    'system',
    now
  );
  return { ok: true };
}

export function performMantriAction(
  roundState,
  players,
  actorId,
  targetId = null,
  { force = false } = {}
) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { ok: false, error: 'Court actions are not active right now.' };
  }
  if (actorId !== roundState.mantriId) {
    return { ok: false, error: 'Only the Mantri can perform ministerial consultation.' };
  }
  if (roundState.mantriAction.done) {
    return { ok: false, error: 'Mantri has already completed consultation.' };
  }
  if (!force && isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The court action window has closed." };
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
  if (
    roundState.phase !== GAME_PHASES.COURT_ACTION &&
    roundState.phase !== GAME_PHASES.POLICE_IDENTIFY
  ) {
    return { ok: false, error: 'Alibis can only be declared during court actions.' };
  }
  if (isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The court action window has closed." };
  }
  if (actorId === roundState.rajaId) {
    return { ok: false, error: 'The Raja does not need an alibi.' };
  }
  if (!roundState.alibisSubmitted.includes(actorId)) {
    roundState.alibisSubmitted.push(actorId);
  }
  return { ok: true };
}

/** COURT_ACTION is complete once the Mantri has consulted the court. */
export function canAdvanceToPoliceIdentify(roundState) {
  return roundState.phase === GAME_PHASES.COURT_ACTION && roundState.mantriAction.done;
}

export function advanceToPoliceIdentify(roundState, settings) {
  if (roundState.phase !== GAME_PHASES.COURT_ACTION) {
    return { changed: false, error: 'Not in court action phase.' };
  }
  const now = Date.now();
  setPhase(roundState, GAME_PHASES.POLICE_IDENTIFY, settings, now);
  pushEvent(
    roundState,
    'All eyes on the Police! Name the player you believe is the Kallan.',
    'turn',
    now
  );
  return { changed: true };
}

export function advanceToMantriGuess(roundState, settings) {
  if (
    roundState.phase !== GAME_PHASES.COURT_ACTION &&
    roundState.phase !== GAME_PHASES.POLICE_IDENTIFY
  ) {
    return { changed: false };
  }
  const now = Date.now();
  setPhase(roundState, GAME_PHASES.MANTRI_GUESS, settings, now);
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

/** Eligible targets for the Police identification: anyone but the Raja and the Police. */
export function getPoliceSuspectIds(roundState, players) {
  return players
    .filter((p) => p.id !== roundState.rajaId && p.id !== roundState.policeId)
    .map((p) => p.id);
}

/**
 * Single settlement path for a round: scores every player and opens the reveal.
 * `by` is POLICE when the Police's identification caught the Kallan directly.
 */
export function resolveRound(roundState, players, settings, { caught, by }, now = Date.now()) {
  roundState.resolution = { caught, by, at: now };
  roundState.roundScores = calculateRoundScores(roundState, players, settings?.scoring);
  setPhase(roundState, GAME_PHASES.REVEAL_ROLES, settings, now);

  const policePlayer = players.find((p) => p.id === roundState.policeId);
  roundState.events.push({
    id: `evt-${now}-resolve-${roundState.events.length}`,
    text: caught
      ? by === 'POLICE'
        ? `${policePlayer?.name} (Police) identified the Kallan — KALLAN CAUGHT!`
        : 'KALLAN CAUGHT! The court secures the treasury.'
      : 'The Kallan escaped and stole the reward!',
    type: caught ? 'caught' : 'escaped',
    timestamp: now,
  });

  return roundState.roundScores;
}

/**
 * Records the Mantri's accusation. `force` is reserved for the server's own deadline
 * fallback, which runs at (or after) the deadline and must still settle the round.
 */
export function submitMantriGuess(roundState, players, actorId, suspectId, settings, { force = false } = {}) {
  if (roundState.phase !== GAME_PHASES.MANTRI_GUESS) {
    return { ok: false, error: 'It is not the Mantri guessing phase.' };
  }
  if (actorId !== roundState.mantriId) {
    return { ok: false, error: 'Only the Mantri can accuse the Kallan.' };
  }
  if (roundState.guess) {
    return { ok: false, error: 'Accusation has already been locked in.' };
  }
  if (!force && isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The accusation window has closed." };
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

  roundState.events.push({
    id: `evt-${now}-accuse`,
    text: correct
      ? `${mantriPlayer?.name} (Mantri) accused ${suspectPlayer?.name} — KALLAN CAUGHT!`
      : `${mantriPlayer?.name} (Mantri) accused ${suspectPlayer?.name} — WRONG! The Kallan escaped!`,
    type: correct ? 'caught' : 'escaped',
    timestamp: now,
  });

  resolveRound(roundState, players, settings, { caught: correct, by: 'MANTRI' }, now);

  return { ok: true, correct, roundScores: roundState.roundScores };
}

export function calculateRoundScores(roundState, players, customScoring = DEFAULT_SCORING) {
  const scoring = sanitizeScoring(customScoring);
  const caught = Boolean(roundState.resolution?.caught ?? roundState.guess?.correct);
  const policeIdentified = Boolean(roundState.identification);
  const policeHitKallan = Boolean(roundState.identification?.correct);
  const policeMissedIdentification =
    policeIdentified && !roundState.identification?.expired && !policeHitKallan;
  const mantriGotTurn = Boolean(roundState.guess);
  const scores = {};
  const customRolesById = {};
  for (const role of roundState.customRoles || []) customRolesById[role.id] = role;

  for (const player of players) {
    const role = roundState.rolesByPlayerId[player.id];
    const customRole = customRolesById[role];
    let basePoints = 0;
    let bonusPoints = 0;
    let reason = '';

    if (customRole) {
      // A host's custom role is worth its own flat amount and sits outside the
      // catch-or-escape split the royal roles live on.
      basePoints = customRole.points;
      reason = `Held the custom role ${customRole.name}`;
    } else {
      switch (role) {
        case ROLES.RAJA:
          basePoints = scoring.raja;
          reason = 'Sovereign Raja of the court';
          break;
        case ROLES.MANTRI:
          if (!mantriGotTurn) {
            basePoints = caught ? scoring.mantriAssist : scoring.mantriMiss;
            reason = caught
              ? 'Kallan named by the Police before the Mantri had to accuse!'
              : 'Never reached the accusation stage';
          } else {
            basePoints = caught ? scoring.mantriCatch : scoring.mantriMiss;
            reason = caught ? 'Successfully identified the Kallan!' : 'Accused the wrong suspect';
          }
          break;
        case ROLES.POLICE:
          basePoints = caught ? scoring.policeCatch : scoring.policeMiss;
          if (policeHitKallan) {
            bonusPoints = scoring.policePatrolBonus;
            reason = caught
              ? 'Kallan identified + Sharp Eye Bonus!'
              : 'Earned Sharp Eye Bonus despite the court miss';
          } else if (policeMissedIdentification) {
            bonusPoints = scoring.policeIdentifyMiss;
            reason = 'Identified the wrong player — the Kallan slipped away';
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
    }

    scores[player.id] = {
      playerId: player.id,
      role,
      roleName: roleMetaFor(role, roundState.customRoles)?.name || role,
      basePoints,
      bonusPoints,
      totalPoints: basePoints + bonusPoints,
      reason,
    };
  }

  return scores;
}

export function advanceToRoundResults(roundState, settings, nextRoundDelayMs = null) {
  if (roundState.phase !== GAME_PHASES.REVEAL_ROLES) {
    return { changed: false };
  }
  const now = Date.now();
  roundState.phase = GAME_PHASES.ROUND_RESULTS;
  roundState.phaseStartedAt = now;
  roundState.phaseDeadline =
    typeof nextRoundDelayMs === 'number' && nextRoundDelayMs > 0
      ? now + nextRoundDelayMs
      : now + phaseTimerMs(settings, GAME_PHASES.ROUND_RESULTS);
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
      // Only the fact that the chit was opened is public — never which role it held.
      roleRevealed: Boolean(rs?.roleRevealedBy?.includes(p.id)),
      // Voice mesh membership. Bots never carry audio.
      voiceEnabled: Boolean(!p.isBot && p.connected && p.voiceEnabled),
      micMuted: Boolean(p.micMuted),
    };
  });

  let sanitizedRound = null;
  if (rs) {
    const viewerIsPolice = viewerPlayerId === rs.policeId;
    const viewerIsMantri = viewerPlayerId === rs.mantriId;
    const expired = isPhaseExpired(rs);

    sanitizedRound = {
      roundNumber: rs.roundNumber,
      phase: rs.phase,
      rajaId: rs.phase === GAME_PHASES.ROLE_ASSIGNMENT ? null : rs.rajaId,
      rajaAcknowledged: rs.rajaAcknowledged,
      myRole: rs.rolesByPlayerId[viewerPlayerId] || null,
      myRoleMeta: roleMetaFor(rs.rolesByPlayerId[viewerPlayerId], room.customRoles),
      myRoleRevealed: Boolean(rs.roleRevealedBy?.includes(viewerPlayerId)),
      roleRevealCount: rs.roleRevealedBy?.length || 0,
      roleRevealRequired: room.players.length,
      policeDone: rs.policeAction.done,
      mantriDone: rs.mantriAction.done,
      policeClue: rs.policeAction.publicClue,
      // Result of the Police's decisive identification turn; correctness is public
      // only once the Police has actually submitted, and the role itself stays hidden
      // until REVEAL_ROLES.
      policeIdentification:
        viewerIsPolice || isRevealedPhase || rs.identification
          ? {
              targetId: rs.identification?.targetId ?? null,
              correct: rs.identification ? Boolean(rs.identification.correct) : null,
              expired: Boolean(rs.identification?.expired),
              submittedAt: rs.identification?.submittedAt ?? null,
            }
          : null,
      privateMantriResult:
        viewerIsMantri || isRevealedPhase
          ? {
              inspectedId: rs.mantriAction.inspectedId,
              inspectedRoleCategory: rs.mantriAction.inspectedRoleCategory,
            }
          : null,
      canMantriGuess:
        rs.phase === GAME_PHASES.MANTRI_GUESS && viewerIsMantri && !rs.guess && !expired,
      canPoliceIdentify:
        rs.phase === GAME_PHASES.POLICE_IDENTIFY && viewerIsPolice && !rs.policeAction.done && !expired,
      canMantriAct:
        rs.phase === GAME_PHASES.COURT_ACTION && viewerIsMantri && !rs.mantriAction.done && !expired,
      policeSuspectIds:
        rs.phase === GAME_PHASES.POLICE_IDENTIFY ? getPoliceSuspectIds(rs, room.players) : [],
      guess: rs.guess,
      resolution: rs.resolution,
      roundScores: isRevealedPhase ? rs.roundScores : null,
      revealedRoles: isRevealedPhase ? rs.rolesByPlayerId : null,
      phaseStartedAt: rs.phaseStartedAt,
      phaseDeadline: rs.phaseDeadline,
      expired,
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
    // The host's custom roles are public knowledge — only who holds one stays secret.
    customRoles: room.customRoles || [],
    // Server wall-clock lets every client derive its own offset, so all players
    // count down against the identical authoritative deadline.
    serverTime: Date.now(),
    timerWarningSeconds: TIMER_WARNING_SECONDS,
    players,
    roundState: sanitizedRound,
    roundHistory: room.roundHistory,
    standings:
      room.status === 'GAME_OVER' || rs?.phase === GAME_PHASES.GAME_OVER
        ? computeStandings(room.players, room.roundHistory)
        : null,
    viewerId: viewerPlayerId,
    myVoice: (() => {
      const viewer = room.players.find((p) => p.id === viewerPlayerId);
      return {
        enabled: Boolean(viewer?.voiceEnabled && !viewer?.isBot),
        micMuted: Boolean(viewer?.micMuted),
      };
    })(),
  };
}
