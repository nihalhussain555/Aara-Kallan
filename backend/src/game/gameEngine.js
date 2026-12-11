import crypto from 'node:crypto';
import {
  ROLES,
  ROLE_META,
  GAME_PHASES,
  DEFAULT_ROLE_POINTS,
  DEFAULT_SETTINGS,
  PHASE_TIMER_LIMITS,
  CORE_ROLE_IDS,
  ROLE_POINTS_MIN,
  ROLE_POINTS_MAX,
  TURN_TRANSITION_MS,
  ALWAYS_DEALT_ROLES,
  TIMER_WARNING_SECONDS,
  TIMER_CRITICAL_SECONDS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIN_ROUNDS,
  MAX_ROUNDS,
  MAX_CUSTOM_ROLES,
  CUSTOM_ROLE_ID_PREFIX,
  CUSTOM_ROLE_NAME_MIN,
  CUSTOM_ROLE_NAME_MAX,
  CUSTOM_ROLE_DESCRIPTION_MAX,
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

/** The royal roles are wired into the engine's rules — a host may not shadow them. */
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
 * Normalises a room's custom role list into `{ id, name, description, points }` entries. Malformed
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
    const description = typeof raw?.description === 'string'
      ? raw.description.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_ROLE_DESCRIPTION_MAX)
      : '';
    roles.push({
      id: isCustomRoleId(raw?.id) ? raw.id : newCustomRoleId(),
      name,
      ...(description ? { description } : {}),
      points,
    });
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
  const description = typeof draft.description === 'string'
    ? draft.description.trim().replace(/\s+/g, ' ').slice(0, CUSTOM_ROLE_DESCRIPTION_MAX)
    : '';
  return { ok: true, role: { id: isCustomRoleId(draft.id) ? draft.id : newCustomRoleId(), name, ...(description ? { description } : {}), points } };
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
    description: custom.description || `A host-created rank. Find the next rank below it to earn ${custom.points} points.`,
    isCustom: true,
    points: custom.points,
  };
}

/**
 * The discovery ladder for a room, highest rank first: Raja → Rani → the host's custom
 * roles in the order they were authored → Mantri → Police → Kallan. Nothing about it is
 * tied to a player count; a four-seat court simply has no room for the optional middle
 * rungs and deals the traditional Raja → Rani → Police → Kallan.
 */
export function buildRoleHierarchy(customRoles = []) {
  const custom = sanitizeCustomRoles(customRoles).map((r) => r.id);
  return [
    ROLES.RAJA,
    ROLES.RANI,
    ...custom,
    ROLES.MANTRI,
    ROLES.POLICE,
    ROLES.KALLAN,
  ];
}

/**
 * Deal one chit per seat by walking the ladder. The four fixed rungs (Raja, Rani, Police,
 * Kallan) always ride, and the remaining seats go to the ladder's optional middle — the
 * host's custom roles first, then the Mantri — in hierarchy order. Any seat left over is
 * a Praja, which sits outside the ladder entirely.
 *
 * Above the minimum court size one seat is always held back for a Praja. A ladder that
 * fills every seat would make each search a forced pick — the deduction *is* the game, so
 * the court needs at least one sealed chit that can never be the hunted rank.
 */
export function buildRoleDeck(playerCount, customRoles = []) {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const hierarchy = buildRoleHierarchy(customRoles);
  const fixed = hierarchy.filter((role) => ALWAYS_DEALT_ROLES.includes(role));
  const optional = hierarchy.filter((role) => !ALWAYS_DEALT_ROLES.includes(role));
  const decoys = playerCount > fixed.length ? 1 : 0;
  const middleSlots = Math.max(0, playerCount - fixed.length - decoys);
  const chosen = [...fixed, ...optional.slice(0, middleSlots)];
  while (chosen.length < playerCount) chosen.push(ROLES.PRAJA);
  return shuffleArray(chosen);
}

/**
 * The order the court searches for roles, derived from the seats actually dealt. Validates
 * the ladder before a round is allowed to start: it must open at the top, close at the
 * Kallan, hold the Police directly above the Kallan, and never repeat a rank.
 */
export function buildDiscoverySequence(dealtRoles, customRoles = []) {
  const hierarchy = buildRoleHierarchy(customRoles);
  const dealt = new Set(dealtRoles);
  const sequence = hierarchy.filter((role) => dealt.has(role));
  if (sequence[0] !== ROLES.RAJA || sequence[sequence.length - 1] !== ROLES.KALLAN) {
    return { ok: false, error: 'The role ladder must run from the Raja down to the Kallan.' };
  }
  if (sequence[sequence.length - 2] !== ROLES.POLICE) {
    return { ok: false, error: 'The Police must sit directly above the Kallan in the ladder.' };
  }
  if (sequence.length < ALWAYS_DEALT_ROLES.length) {
    return { ok: false, error: 'The ladder needs a Raja, a Rani, a Police and a Kallan.' };
  }
  return { ok: true, sequence };
}

/**
 * Whether the room's configured roles can actually produce a playable ladder at this size.
 * Checked before the first deal and again on every settings/custom-role change, so a host
 * can never start a match the engine would refuse to deal.
 */
export function validateRoleHierarchy(playerCount, customRoles = []) {
  if (!Number.isInteger(playerCount) || playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    return {
      ok: false,
      error: `The court needs between ${MIN_PLAYERS} and ${MAX_PLAYERS} players.`,
    };
  }
  const clean = sanitizeCustomRoles(customRoles);
  const needed = ALWAYS_DEALT_ROLES.length;
  if (playerCount < needed) {
    return {
      ok: false,
      error: `Need at least ${needed} players to deal a Raja, a Rani, a Police and a Kallan.`,
    };
  }
  let deck;
  try {
    deck = buildRoleDeck(playerCount, clean);
  } catch (err) {
    return { ok: false, error: err.message };
  }
  return buildDiscoverySequence(deck, clean);
}

/**
 * Clamps the room's per-rank point table. Custom roles keep their own authored value, so
 * only the core ranks are normalised here. The Kallan is a priced rank like any other: the
 * thief is paid on the final call (the POLICE value when caught, their own value when free),
 * and both numbers are host-editable.
 */
export function sanitizeRolePoints(input = {}) {
  const merged = { ...DEFAULT_ROLE_POINTS };
  for (const key of CORE_ROLE_IDS) {
    const val = Number(input?.[key]);
    if (Number.isFinite(val) && val >= ROLE_POINTS_MIN && val <= ROLE_POINTS_MAX) {
      merged[key] = Math.round(val);
    }
  }
  return merged;
}

/**
 * What one rank is worth in this round. A host's custom role always prices itself; the
 * core ranks read the room's point table, falling back to the shipped defaults.
 */
export function pointsForRole(roleId, settings = {}, customRoles = []) {
  if (!roleId) return 0;
  const custom = sanitizeCustomRoles(customRoles).find((r) => r.id === roleId);
  if (custom) return custom.points;
  const table = sanitizeRolePoints(settings?.rolePoints);
  return table[roleId] ?? 0;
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

export function sanitizeSettings(input = {}) {
  const totalRounds = Number(input.totalRounds);
  const phaseTimers = sanitizePhaseTimers(input.phaseTimers || {});

  return {
    totalRounds:
      Number.isInteger(totalRounds) && totalRounds >= MIN_ROUNDS && totalRounds <= MAX_ROUNDS
        ? totalRounds
        : DEFAULT_SETTINGS.totalRounds,
    phaseTimers,
    rolePoints: sanitizeRolePoints(input.rolePoints || {}),
  };
}

/** Absolute server deadline helper — the single source of truth for every countdown. */
export function phaseTimerMs(settings, phase) {
  const timers = settings?.phaseTimers || {};
  const key = {
    [GAME_PHASES.ROLE_ASSIGNMENT]: 'roleAssignmentSeconds',
    [GAME_PHASES.RAJA_REVEAL]: 'rajaRevealSeconds',
    [GAME_PHASES.DISCOVERY]: 'discoverySeconds',
    [GAME_PHASES.POLICE_IDENTIFY]: 'policeIdentifySeconds',
    [GAME_PHASES.REVEAL_ROLES]: 'revealSeconds',
    [GAME_PHASES.ROUND_RESULTS]: 'roundResultsSeconds',
  }[phase];
  if (key && Number.isFinite(timers[key])) return timers[key] * 1000;
  if (phase === GAME_PHASES.ROLE_ASSIGNMENT) {
    return PHASE_TIMER_LIMITS.roleAssignmentSeconds.default * 1000;
  }
  if (phase === GAME_PHASES.RAJA_REVEAL) {
    return PHASE_TIMER_LIMITS.rajaRevealSeconds.default * 1000;
  }
  if (phase === GAME_PHASES.DISCOVERY) {
    return PHASE_TIMER_LIMITS.discoverySeconds.default * 1000;
  }
  if (phase === GAME_PHASES.POLICE_IDENTIFY) {
    return PHASE_TIMER_LIMITS.policeIdentifySeconds.default * 1000;
  }
  if (phase === GAME_PHASES.REVEAL_ROLES) return PHASE_TIMER_LIMITS.revealSeconds.default * 1000;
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

/**
 * Card swaps move chits between seats, so the cached "who holds which rank" ids are
 * derived from the deck itself rather than maintained by hand. Called after every deal
 * and after every swap.
 */
export function reindexRoleHolders(roundState) {
  roundState.rajaId = null;
  roundState.raniId = null;
  roundState.mantriId = null;
  roundState.policeId = null;
  roundState.kallanId = null;
  for (const [playerId, role] of Object.entries(roundState.rolesByPlayerId)) {
    if (role === ROLES.RAJA) roundState.rajaId = playerId;
    else if (role === ROLES.RANI) roundState.raniId = playerId;
    else if (role === ROLES.MANTRI) roundState.mantriId = playerId;
    else if (role === ROLES.POLICE) roundState.policeId = playerId;
    else if (role === ROLES.KALLAN) roundState.kallanId = playerId;
  }
  return roundState;
}

export function createNewRound(players, roundNumber, settings, customRoles = []) {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`Cannot start round with ${players.length} players.`);
  }

  // Snapshot the roster for this round: scores, history and replays must describe the
  // roles as the host defined them at deal time, not whatever they are edited to later.
  const dealtCustomRoles = sanitizeCustomRoles(customRoles);
  const deck = buildRoleDeck(players.length, dealtCustomRoles);
  const ladder = buildDiscoverySequence(deck, dealtCustomRoles);
  if (!ladder.ok) {
    throw new Error(ladder.error);
  }

  const now = Date.now();

  /**
   * Each role is written onto its own chit. A card is a physical object with a unique id:
   * it carries exactly one role for the whole round and can only sit with one player, so
   * "swap two players' cards" moves the roles by moving the cards. `rolesByPlayerId` is
   * always derived from this list, never edited by hand.
   */
  const cards = shuffleArray(deck).map((role, idx) => ({
    id: `card-${crypto.randomUUID().slice(0, 10)}`,
    role,
    holderId: players[idx].id,
    position: idx,
  }));

  const roundState = {
    roundNumber,
    phase: GAME_PHASES.ROLE_ASSIGNMENT,
    // Stable grid order for the round, so card positions survive roster churn.
    seats: players.map((p) => p.id),
    cards,
    cardByPlayerId: {},
    rolesByPlayerId: {},
    customRoles: dealtCustomRoles,
    rajaId: null,
    raniId: null,
    mantriId: null,
    policeId: null,
    kallanId: null,
    rajaAcknowledged: false,
    // Players who have physically scratched their chit open this round. The deal
    // phase holds until this list covers everyone.
    roleRevealedBy: [],
    roleRevealGraceUsed: false,
    /**
     * Every point paid out this round, written once through `awardScore`. The round's
     * scores are derived from this ledger, so a retried handler can never double-pay.
     */
    scoreLedger: [],
    /**
     * The sequential role-discovery state. `revealedIds` are the seats whose rank the whole
     * court legally knows — exactly the rungs climbed so far, one chit each, and a seat drops
     * back into the sealed court when an exchange moves its rank onto another seat.
     * `triedIds` are the chits this rung has already turned over; they reset when the ladder
     * moves down, because the next rung hunts a different card.
     */
    discovery: {
      sequence: ladder.sequence,
      stepIndex: 0,
      targetRole: null,
      chooserId: null,
      revealedIds: [],
      triedIds: [],
      // `swaps` is the current rung's exchanges, `swapLog` the whole round's.
      swaps: [],
      swapLog: [],
      attempts: 0,
      // `history` is the selection history: one entry per pick the court made.
      history: [],
      lockedUntil: null,
      complete: false,
    },
    policeAction: {
      done: false,
      targetId: null,
      targetIsKallan: null,
      publicClue: null, // { type: 'WARRANT' | 'CLEARED', suspectIds: string[], message: string }
    },
    // The Police's call on the final rung of the ladder.
    identification: null, // { policeId, targetId, correct, attempts, submittedAt }
    alibisSubmitted: [],
    roundScores: null,
    resolution: null, // { caught: boolean, by: 'POLICE' | 'DISCOVERY', at: number }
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
  syncRolesFromCards(roundState);
  return roundState;
}

/**
 * The cards are the single source of truth for who holds what. Rebuilding the derived
 * maps after a deal and after every swap is what keeps role lookups, card ownership and
 * the positions every client animates from ever drifting apart.
 */
export function syncRolesFromCards(roundState) {
  roundState.cardByPlayerId = {};
  roundState.rolesByPlayerId = {};
  for (const card of roundState.cards) {
    roundState.cardByPlayerId[card.holderId] = card;
    roundState.rolesByPlayerId[card.holderId] = card.role;
    card.position = Math.max(0, roundState.seats.indexOf(card.holderId));
  }
  return reindexRoleHolders(roundState);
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

/**
 * The Raja's chit is the only rank opened at the start of a round. Acknowledging it puts
 * the crown at the top of the ladder and hands the first search to the Raja.
 */
export function acknowledgeRaja(roundState, actorId, rajaName, settings, players = []) {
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
  roundState.discovery.revealedIds = [roundState.rajaId];
  enterDiscoveryStep(roundState, players, settings, 1, roundState.rajaId, now);
  roundState.events.push({
    id: `evt-${now}-raja`,
    text: `${rajaName} revealed as Raja! Every other chit stays sealed — the search begins.`,
    type: 'raja',
    timestamp: now,
  });

  return { ok: true, step: describeDiscoveryStep(roundState) };
}

/**
 * Opens ladder step `stepIndex` with `chooserId` on the clock. The rung that seeks the
 * Kallan always runs in POLICE_IDENTIFY — by construction the Police sits directly above
 * the Kallan — and every rung above it runs in DISCOVERY.
 *
 * `transitionMs` delays the start of the chooser's decision clock so the court can watch
 * the previous pick's exchange first. The server deadline still owns the turn absolutely:
 * `phaseDeadline` is the only expiry, and it is set from `phaseStartedAt + the configured
 * timer`, so a reconnecting client recovers both the pause and the remaining time.
 */
export function enterDiscoveryStep(
  roundState,
  players,
  settings,
  stepIndex,
  chooserId,
  now = Date.now(),
  transitionMs = 0
) {
  const d = roundState.discovery;
  d.stepIndex = stepIndex;
  d.chooserId = chooserId;
  d.targetRole = d.sequence[stepIndex] ?? null;
  d.triedIds = [];
  d.swaps = [];
  d.attempts = 0;

  const isFinal = d.targetRole === ROLES.KALLAN;
  setPhase(roundState, isFinal ? GAME_PHASES.POLICE_IDENTIFY : GAME_PHASES.DISCOVERY, settings, now + transitionMs);
  if (isFinal) publishPatrolClue(roundState, players, now);
  return roundState.phaseDeadline - now;
}

/**
 * The public patrol clue that opens the Kallan rung. It names the thief alongside one
 * innocent seat, which the court may act on without ever being told who holds which chit.
 */
function publishPatrolClue(roundState, players, now = Date.now()) {
  const d = roundState.discovery;
  const sealed = players.filter((p) => !d.revealedIds.includes(p.id));
  if (players.length < 5 || sealed.length < 3) return;

  const decoys = sealed.filter((p) => p.id !== roundState.kallanId);
  if (decoys.length === 0) return;
  const decoy = decoys[crypto.randomInt(0, decoys.length)];
  const suspectIds = shuffleArray([roundState.kallanId, decoy.id]);
  const names = suspectIds.map((id) => players.find((p) => p.id === id)?.name).join(' or ');

  roundState.policeAction.publicClue = {
    type: 'WARRANT',
    suspectIds,
    message: `Police Patrol Warrant: the trail to the Kallan leads to ${names}!`,
  };
  pushEvent(roundState, roundState.policeAction.publicClue.message, 'police', now);
}

/**
 * Seats the current chooser is allowed to search: sealed, never their own, and never a chit
 * the court has already turned over this rung. A searched chit is proven not to be the hunted
 * rank, and it follows its holder when that holder takes the turn, so re-searching it could
 * only stall the ladder.
 */
export function getDiscoveryCandidateIds(roundState, players) {
  const d = roundState.discovery;
  return players
    .filter(
      (p) =>
        !d.revealedIds.includes(p.id) &&
        !d.triedIds.includes(p.id) &&
        p.id !== d.chooserId
    )
    .map((p) => p.id);
}

/**
 * The only way a chit ever changes hands: the two seats named trade the cards they hold, and
 * nothing else on the board moves. Roles ride on the cards, so exchanging the two owners IS
 * the role change — the derived maps, the role-indexed seat ids and every card position are
 * rebuilt from the deck, so one exchange is one atomic state for all clients.
 */
function exchangeCards(roundState, chooserId, searchedId, now = Date.now()) {
  if (!searchedId || !chooserId || searchedId === chooserId) return null;
  const chooserCard = roundState.cardByPlayerId[chooserId];
  const searchedCard = roundState.cardByPlayerId[searchedId];
  if (!chooserCard || !searchedCard) return null;

  chooserCard.holderId = searchedId;
  searchedCard.holderId = chooserId;
  syncRolesFromCards(roundState);

  return {
    at: now,
    stepIndex: roundState.discovery.stepIndex,
    fromPlayerId: searchedId,
    toPlayerId: chooserId,
    fromCardId: searchedCard.id,
    toCardId: chooserCard.id,
  };
}

/**
 * The only way a point enters a round. Each award carries an idempotency key, so a retried
 * request, a watchdog firing twice, or a bot acting inside a stale timer can never pay out
 * the same event twice.
 */
function awardScore(roundState, { playerId, roleId, amount, kind, stepIndex = null, reason }) {
  if (!playerId || !Number.isFinite(amount) || amount <= 0) return null;
  const key = `${kind}:${stepIndex ?? '-'}:${roleId}:${playerId}`;
  if (roundState.scoreLedger.some((entry) => entry.key === key)) return null;
  const entry = {
    key,
    playerId,
    roleId,
    roleName: roleMetaFor(roleId, roundState.customRoles)?.name || roleId,
    amount: Math.round(amount),
    kind,
    stepIndex,
    reason,
    at: Date.now(),
  };
  roundState.scoreLedger.push(entry);
  return entry;
}

/**
 * A chooser names one sealed seat. Exactly one of two things happens, never both:
 *
 * - Correct: NO chit moves. The chooser banks their own rank's points, the found seat steps
 *   into the light holding the rank that was hunted, and that found player takes the turn
 *   and hunts the next rung down.
 * - Wrong: the two chits — and only those two — are exchanged. The searched player now holds
 *   the chooser's rank, takes the turn, and hunts the very same rung. Nobody scores.
 * - The final rung against the Kallan is settled by `resolveRound`: no chit moves, the turn
 *   never passes, and the thief is paid for whichever way the single call lands.
 *
 * Server-authoritative: identity, phase, eligibility, in-flight lock and deadline are all
 * re-checked here.
 */
export function submitDiscoveryPick(roundState, players, actorId, targetId, settings) {
  const d = roundState.discovery;
  if (
    roundState.phase !== GAME_PHASES.DISCOVERY &&
    roundState.phase !== GAME_PHASES.POLICE_IDENTIFY
  ) {
    return { ok: false, error: 'No one is searching right now.' };
  }
  if (d.complete) {
    return { ok: false, error: 'The search is over for this round.' };
  }
  if (!actorId || actorId !== d.chooserId) {
    return { ok: false, error: 'Only the current chooser may search a chit.' };
  }
  if (isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! This search turn has closed." };
  }
  const now = Date.now();
  if (d.lockedUntil && now < d.lockedUntil) {
    return {
      ok: false,
      locked: true,
      error: 'The court is still reacting to the last search. Choose once it settles.',
    };
  }
  if (!getDiscoveryCandidateIds(roundState, players).includes(targetId)) {
    return { ok: false, error: 'That seat is not available to search.' };
  }

  const targetRole = d.targetRole;
  const chooser = players.find((p) => p.id === actorId);
  const picked = players.find((p) => p.id === targetId);
  // The rung being played. A correct pick advances `d.stepIndex` before returning, so the
  // caller is given this snapshot to attribute the result and its exchange to the right search.
  const rungIndex = d.stepIndex;
  // The chooser's own rank is the rung above: that is the point value their discovery pays.
  const chooserRole = d.sequence[d.stepIndex - 1] || roundState.rolesByPlayerId[actorId];
  const correct = roundState.rolesByPlayerId[targetId] === targetRole;
  const isFinalRung = targetRole === ROLES.KALLAN;
  const roleName = roleMetaFor(targetRole, roundState.customRoles)?.name || targetRole;

  d.attempts += 1;
  // Locked before anything else can be derived: one pick animates at a time, and a second
  // request inside the window is refused instead of queueing a second exchange. The lock
  // ends exactly when the next chooser's decision clock starts (see setPhase below).
  d.lockedUntil = now + TURN_TRANSITION_MS;
  const stepRecord = {
    stepIndex: d.stepIndex,
    role: targetRole,
    chooserId: actorId,
    chooserRole,
    targetId,
    cardId: roundState.cardByPlayerId[targetId]?.id ?? null,
    correct,
    attempt: d.attempts,
    swaps: [],
    at: now,
  };

  if (isFinalRung) {
    // Police vs Kallan. The call settles the round on the spot, whichever way it lands.
    d.history.push(stepRecord);
    d.complete = true;
    d.lockedUntil = null;
    roundState.identification = {
      policeId: actorId,
      targetId,
      correct,
      attempts: d.attempts,
      submittedAt: now,
    };
    // §4: the final call pays exactly one seat — the thief — and resolveRound owns that
    // payout, both when the call lands and when it is missed. The caller scores nothing.
    // A seat thrown into the last rung by earlier exchanges is not the Police, so the bounty
    // is priced by the seat's real rank rather than the rung's nominal one.
    const finalFinderRole = roundState.rolesByPlayerId[actorId];
    const award = correct
      ? {
          key: `final:${rungIndex}:${finalFinderRole}:${targetId}`,
          playerId: targetId,
          roleId: finalFinderRole,
          roleName: roleMetaFor(finalFinderRole, roundState.customRoles)?.name || finalFinderRole,
          amount: pointsForRole(finalFinderRole, settings, roundState.customRoles),
          kind: 'discover',
          stepIndex: null,
          reason: `${chooser?.name || 'The final chooser'} named ${picked?.name} as the Kallan`,
        }
      : null;
    resolveRound(roundState, players, settings, { caught: correct, by: 'POLICE' }, now);
    return {
      ok: true,
      correct,
      foundRole: targetRole,
      swaps: [],
      award,
      endsRound: true,
      roundScores: roundState.roundScores,
      lockedUntil: null,
      at: now,
      rung: rungIndex,
      step: describeDiscoveryStep(roundState),
    };
  }

  d.history.push(stepRecord);

  if (!correct) {
    // A miss trades exactly the two chits the court was watching, and nothing else.
    const swap = exchangeCards(roundState, actorId, targetId, now);
    stepRecord.swaps = swap ? [swap] : [];
    d.swaps.push(...stepRecord.swaps);
    d.swapLog.push(...stepRecord.swaps);
    // The searched seat now holds the chooser's rank, so it is the public one; the chooser
    // keeps the chit that was just ruled out and drops back into the sealed court.
    d.triedIds.push(actorId);
    d.revealedIds = d.revealedIds.filter((id) => id !== actorId);
    d.revealedIds.push(targetId);
    d.chooserId = targetId;
    // The rung does not move: the new chooser is hunting the very same rank. Their fresh
    // clock starts once the exchange finishes animating, so the freeze costs them nothing.
    setPhase(roundState, GAME_PHASES.DISCOVERY, settings, now + TURN_TRANSITION_MS);
    pushEvent(
      roundState,
      `${picked?.name} was not the ${roleName} — the two chits are exchanged, so ${picked?.name} ` +
        `now hunts the ${roleName} and ${chooser?.name}'s chit is ruled out.`,
      'search',
      now
    );
    return {
      ok: true,
      correct: false,
      foundRole: targetRole,
      swaps: stepRecord.swaps,
      award: null,
      nextChooserId: targetId,
      candidates: getDiscoveryCandidateIds(roundState, players),
      lockedUntil: d.lockedUntil,
      at: now,
      rung: rungIndex,
      step: describeDiscoveryStep(roundState),
    };
  }

  d.revealedIds.push(targetId);
  const award = awardScore(roundState, {
    playerId: actorId,
    roleId: chooserRole,
    amount: pointsForRole(chooserRole, settings, roundState.customRoles),
    kind: 'discover',
    stepIndex: rungIndex,
    reason: `Found ${picked?.name} as the ${roleName}`,
  });
  pushEvent(
    roundState,
    `${chooser?.name} found ${picked?.name} — the ${roleName} steps into the light!` +
      (award ? ` (${award.amount} pts)` : ''),
    'found',
    now
  );
  // No chit moves: the found seat keeps the rank that just stepped into the light, so that
  // seat is handed the hunt for the rung below. The next rung's clock starts after the
  // transition freeze.
  enterDiscoveryStep(roundState, players, settings, d.stepIndex + 1, targetId, now, TURN_TRANSITION_MS);
  const nextRole = roleMetaFor(d.targetRole, roundState.customRoles)?.name || d.targetRole;
  pushEvent(
    roundState,
    `${picked?.name} is the ${roleName} and takes the hunt down to the ${nextRole}!`,
    'turn',
    now
  );

  return {
    ok: true,
    correct: true,
    foundRole: targetRole,
    swaps: stepRecord.swaps,
    award,
    nextChooserId: targetId,
    candidates: getDiscoveryCandidateIds(roundState, players),
    lockedUntil: d.lockedUntil,
    at: now,
    rung: rungIndex,
    step: describeDiscoveryStep(roundState),
  };
}

/** What the court is allowed to see about the live step. */
function describeDiscoveryStep(roundState) {
  const d = roundState.discovery;
  return {
    stepIndex: d.stepIndex,
    targetRole: d.targetRole,
    chooserId: d.chooserId,
    phase: roundState.phase,
  };
}

/**
 * The ladder ran out of clock before the chooser found the rank. The round settles as a
 * Kallan escape: nobody below the broken rung ever got their turn.
 */
export function expireDiscoveryStep(roundState, players, settings) {
  const d = roundState.discovery;
  if (d.complete) return { ok: false, error: 'The search is already over.' };
  const now = Date.now();
  const isFinal = d.targetRole === ROLES.KALLAN;
  const roleName = roleMetaFor(d.targetRole, roundState.customRoles)?.name || d.targetRole;
  const chooser = players.find((p) => p.id === d.chooserId);

  d.complete = true;
  d.lockedUntil = null;
  // No chit moves here either: an expired rung settles the round instead of handing the
  // search to somebody else, so the exchange rule is never applied after the clock dies.
  if (isFinal) {
    roundState.identification = {
      policeId: d.chooserId,
      targetId: null,
      correct: false,
      expired: true,
      attempts: d.attempts,
      submittedAt: now,
    };
    pushEvent(roundState, 'Time ran out! The Police never named the Kallan.', 'system', now);
  } else {
    pushEvent(
      roundState,
      `Time ran out! ${chooser?.name} never found the ${roleName}, and the ladder stops here.`,
      'system',
      now
    );
  }

  resolveRound(roundState, players, settings, { caught: false, by: isFinal ? 'POLICE' : 'DISCOVERY' }, now);
  return { ok: true, roundScores: roundState.roundScores };
}

export function submitAlibi(roundState, actorId) {
  if (
    roundState.phase !== GAME_PHASES.DISCOVERY &&
    roundState.phase !== GAME_PHASES.POLICE_IDENTIFY
  ) {
    return { ok: false, error: 'Alibis can only be declared while the court is searching.' };
  }
  if (isPhaseExpired(roundState)) {
    return { ok: false, expired: true, error: "Time's up! The search turn has closed." };
  }
  if (actorId === roundState.rajaId) {
    return { ok: false, error: 'The Raja does not need an alibi.' };
  }
  if (!roundState.alibisSubmitted.includes(actorId)) {
    roundState.alibisSubmitted.push(actorId);
  }
  return { ok: true };
}


/**
 * Single settlement path for a round: pays the thief for whichever way the final call landed,
 * scores every player and opens the reveal. `by` is POLICE when the ladder reached the
 * Kallan rung, DISCOVERY when it broke below — either way the round settles as decided.
 */
export function resolveRound(roundState, players, settings, { caught, by }, now = Date.now()) {
  roundState.resolution = { caught, by, at: now };
  roundState.discovery.complete = true;
  roundState.discovery.lockedUntil = null;

  // The thief is the one seat always paid on the final call: caught, they collect the points
  // the finder's rank was worth; free, they collect the Kallan's own value. `awardScore` is
  // idempotent, so a watchdog double-settle can never pay this twice.
  const thiefId = roundState.kallanId;
  const thief = players.find((p) => p.id === thiefId);
  // The caller's rank at the moment of the call: the last Kallan-rung pick records the seat
  // that made it, which still holds the rung-above chit because a settled call moves nothing.
  const finalPick = [...(roundState.discovery.history || [])]
    .reverse()
    .find((step) => step.role === ROLES.KALLAN);
  const finderRoleId =
    roundState.rolesByPlayerId[finalPick?.chooserId ?? roundState.discovery.chooserId] ||
    ROLES.POLICE;
  const payout = caught
    ? { roleId: finderRoleId, reason: `Named as the Kallan and paid the finder's rank bounty` }
    : {
        roleId: ROLES.KALLAN,
        reason:
          by === 'DISCOVERY'
            ? 'The ladder broke above the thief: never named, so the escape bounty is theirs'
            : 'Slipped the final call — the escape bounty is theirs',
      };
  const bounty = pointsForRole(payout.roleId, settings, roundState.customRoles);
  awardScore(roundState, {
    playerId: thiefId,
    roleId: payout.roleId,
    amount: bounty,
    kind: 'discover',
    stepIndex: null,
    reason: payout.reason,
  });

  roundState.roundScores = calculateRoundScores(roundState, players, settings);
  setPhase(roundState, GAME_PHASES.REVEAL_ROLES, settings, now);

  const finalChooser = players.find(
    (p) => p.id === (finalPick?.chooserId ?? roundState.discovery.chooserId)
  );
  const finalCall = roundState.identification
    ? `${finalChooser?.name || 'The court'} was on the final call`
    : 'Time ran out before anyone made the final call';
  roundState.events.push({
    id: `evt-${now}-resolve-${roundState.events.length}`,
    text: caught
      ? `POLICE CAUGHT KALLAN! ${thief?.name || 'The thief'} was named — and takes the ${
          roleMetaFor(payout.roleId, roundState.customRoles)?.name || payout.roleId
        } bounty of ${bounty} points. The whole ladder stands revealed.`
      : by === 'DISCOVERY'
        ? `The court never found the ${
            roleMetaFor(roundState.discovery.targetRole, roundState.customRoles)?.name ||
            roundState.discovery.targetRole
          }. KALLAN ESCAPED — ${thief?.name || 'the thief'} walks away with the ${
            bounty
          }-point escape bounty.`
        : `KALLAN ESCAPED — ${finalCall}, so ${thief?.name || 'the thief'} banks the ${bounty}-point escape bounty.`,
    type: caught ? 'caught' : 'escaped',
    timestamp: now,
  });

  return roundState.roundScores;
}

/**
 * Round scores are read out of the award ledger, never recomputed from the outcome, so a
 * rank's configured points can only be paid once per rung and a settled round can be
 * replayed with identical numbers.
 */
export function calculateRoundScores(roundState, players, settings = {}) {
  const ladder = roundState.discovery?.sequence || [];
  const ledger = roundState.scoreLedger || [];
  const scores = {};

  for (const player of players) {
    const role = roundState.rolesByPlayerId[player.id];
    const mine = ledger.filter((entry) => entry.playerId === player.id);
    const discovery = mine.filter((entry) => entry.kind === 'discover');
    const extras = mine.filter((entry) => entry.kind !== 'discover');
    const basePoints = discovery.reduce((sum, entry) => sum + entry.amount, 0);
    const bonusPoints = extras.reduce((sum, entry) => sum + entry.amount, 0);
    const card = roundState.cardByPlayerId?.[player.id];
    const rung = ladder.indexOf(role);

    scores[player.id] = {
      playerId: player.id,
      role,
      roleName: roleMetaFor(role, roundState.customRoles)?.name || role,
      cardId: card?.id ?? null,
      ladderRung: rung >= 0 ? rung + 1 : null,
      discoveries: discovery.map((entry) => ({ ...entry })),
      basePoints,
      bonusPoints,
      totalPoints: basePoints + bonusPoints,
      reason:
        mine.map((entry) => entry.reason).join(' · ') ||
        fallbackReason(role, rung, roundState),
    };
  }

  return scores;
}

/**
 * Why a seat that earned nothing still has a story. Only used when the ledger holds no
 * entry for the player, so a zero-value rank is still explained on the results screen.
 */
function fallbackReason(role, rung, roundState) {
  if (role === ROLES.KALLAN) {
    return roundState.resolution?.caught
      ? 'Caught red-handed — the final bounty was set to zero, so nothing moved'
      : 'Never named — the escape bounty was set to zero, so nothing moved';
  }
  return rung >= 0
    ? 'Held a ladder rank the court never got to hunt with'
    : 'Seated off the ladder — never got a turn to search';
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
      timesRani: 0,
      timesMantri: 0,
      timesPolice: 0,
      timesKallan: 0,
      timesPraja: 0,
      kallanEscapes: 0,
      ladderRuns: 0,
      searchesMade: 0,
      correctSearches: 0,
      discoveryPoints: 0,
      prizePoints: 0,
    };
  }

  for (const round of roundHistory) {
    const searches = (round.discovery?.steps || []).filter((s) => s.chooserId);
    for (const p of players) {
      const entry = round.scores?.[p.id];
      if (!entry) continue;
      totals[p.id] = (totals[p.id] || 0) + entry.totalPoints;

      const s = stats[p.id];
      if (!s) continue;
      // Split the total by how it was won, so the leaderboard can show the rank-hunt earnings
      // separately from any other ledger award without re-reading every entry.
      s.discoveryPoints += entry.basePoints ?? 0;
      s.prizePoints += entry.bonusPoints ?? 0;
      if (entry.role === ROLES.RAJA) s.timesRaja += 1;
      if (entry.role === ROLES.RANI) s.timesRani += 1;
      if (entry.role === ROLES.MANTRI) s.timesMantri += 1;
      if (entry.role === ROLES.POLICE) s.timesPolice += 1;
      if (entry.role === ROLES.PRAJA) s.timesPraja += 1;
      if (entry.role === ROLES.KALLAN) {
        s.timesKallan += 1;
        if (!round.caught) s.kallanEscapes += 1;
      }
      if (round.caught) s.ladderRuns += 1;

      const mine = searches.filter((step) => step.chooserId === p.id);
      s.searchesMade += mine.length;
      s.correctSearches += mine.filter((step) => step.correct).length;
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
  const revealedSeats = (rs && rs.discovery && rs.discovery.revealedIds) || [];

  const players = room.players.map((p) => {
    let visibleRole = null;
    if (rs) {
      if (isRevealedPhase) {
        visibleRole = rs.rolesByPlayerId[p.id] || null;
      } else if (p.id === viewerPlayerId) {
        visibleRole = rs.rolesByPlayerId[p.id] || null;
      } else if (p.id === rs.rajaId && rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) {
        visibleRole = ROLES.RAJA;
      } else if (revealedSeats.includes(p.id)) {
        // A rung the whole court watched being found: its rank is public from then on.
        visibleRole = rs.rolesByPlayerId[p.id] || null;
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
    const d = rs.discovery || {};
    const expired = isPhaseExpired(rs);
    const stepActive =
      (rs.phase === GAME_PHASES.DISCOVERY || rs.phase === GAME_PHASES.POLICE_IDENTIFY) &&
      !d.complete &&
      !expired;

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
      policeClue: rs.policeAction.publicClue,
      // The Police's call on the final rung. Nothing about it exists until the ladder
      // reaches the Kallan, and a wrong search never lands here.
      policeIdentification: rs.identification
        ? {
            targetId: rs.identification.targetId,
            correct: Boolean(rs.identification.correct),
            expired: Boolean(rs.identification.expired),
            attempts: Number(rs.identification.attempts || 0),
            submittedAt: rs.identification.submittedAt,
          }
        : null,
      /**
       * The live rung of the role ladder. Everything in it is public by construction: the
       * chooser's identity, the rank being hunted, which seats have been searched, and
       * which chits changed hands. Which seat holds which role stays sealed.
       */
      discovery: {
        sequence: d.sequence || [],
        stepIndex: d.stepIndex ?? 0,
        targetRole: d.targetRole ?? null,
        targetRoleMeta: roleMetaFor(d.targetRole, room.customRoles),
        chooserId: d.chooserId ?? null,
        revealedIds: [...(d.revealedIds || [])],
        triedIds: [...(d.triedIds || [])],
        attempts: d.attempts ?? 0,
        swaps: (d.swaps || []).map((swap) => ({ ...swap })),
        swapHistory: (d.swapLog || []).map((swap) => ({ ...swap })),
        selectionHistory: (d.history || []).map((step) => ({ ...step })),
        lockedUntil: d.lockedUntil || null,
        complete: Boolean(d.complete),
        // Locked while the previous pick animates, so one search resolves at a time.
        unlocked: !d.lockedUntil || Date.now() >= d.lockedUntil,
        canChoose:
          stepActive &&
          viewerPlayerId === d.chooserId &&
          (!d.lockedUntil || Date.now() >= d.lockedUntil),
        candidateIds: stepActive ? getDiscoveryCandidateIds(rs, room.players) : [],
      },
      /**
       * Every chit in the round: its unique id, the seat it currently sits on, and its role
       * only where that role is public knowledge. Two clients can therefore render the same
       * card at the same position without either being told what is written on it.
       */
      cards: (rs.cards || []).map((card) => {
        const isPublic =
          isRevealedPhase ||
          revealedSeats.includes(card.holderId) ||
          (card.holderId === rs.rajaId && rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT);
        return {
          id: card.id,
          position: card.position,
          holderId: card.holderId,
          role: isPublic ? card.role : null,
          scratched: Boolean(rs.roleRevealedBy?.includes(card.holderId)),
        };
      }),
      myCardId: rs.cardByPlayerId?.[viewerPlayerId]?.id ?? null,
      awards: isRevealedPhase ? (rs.scoreLedger || []).map((entry) => ({ ...entry })) : [],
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
    timerCriticalSeconds: TIMER_CRITICAL_SECONDS,
    players,
    roundState: sanitizedRound,
    roundHistory: room.roundHistory,
    standings:
      room.status === 'GAME_OVER' || rs?.phase === GAME_PHASES.GAME_OVER
        ? computeStandings(room.players, room.roundHistory)
        : null,
    gameWinner:
      room.status === 'GAME_OVER' || rs?.phase === GAME_PHASES.GAME_OVER
        ? room.gameWinner || null
        : null,
    gameWinnerTied: Boolean(room.gameWinnerTied),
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
