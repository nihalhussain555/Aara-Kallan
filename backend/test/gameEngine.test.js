import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeRaja,
  advanceToRajaReveal,
  buildDiscoverySequence,
  buildRoleDeck,
  calculateRoundScores,
  computeStandings,
  createNewRound,
  expireDiscoveryStep,
  getDiscoveryCandidateIds,
  markRoleRevealed,
  pendingRoleReveals,
  pointsForRole,
  projectRoomForPlayer,
  resolveRound,
  roleMetaFor,
  sanitizePhaseTimers,
  sanitizeRolePoints,
  sanitizeSettings,
  shuffleArray,
  submitDiscoveryPick,
  syncRolesFromCards,
  validateRoleHierarchy,
  validateRoundCount,
} from '../src/game/gameEngine.js';
import {
  DEFAULT_ROLE_POINTS,
  DEFAULT_SETTINGS,
  GAME_PHASES,
  PHASE_TIMER_LIMITS,
  TURN_TRANSITION_MS,
  ROLES,
  TIMER_CRITICAL_SECONDS,
  TIMER_WARNING_SECONDS,
} from '../src/game/constants.js';
import { DEFAULT_ROLE_POINTS as REQUIRED_ROLE_POINTS, PLAYER_ROLE_CONFIG, ROLE_IDS } from '../../shared/roleConfig.js';

function makePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${i + 1}`,
    name: `Player ${i + 1}`,
    avatar: 'crown',
    isBot: false,
    ready: true,
    connected: true,
  }));
}

function settingsWith(overrides = {}) {
  return { ...structuredClone(DEFAULT_SETTINGS), ...overrides };
}

/**
 * Deals a round, scratches every chit open and puts the crown on the first rung, so a test
 * can start from the moment the Raja is on the clock.
 */
function openCourt(count, settings = DEFAULT_SETTINGS, customRoles = []) {
  const players = makePlayers(count);
  const rs = createNewRound(players, 1, settings, customRoles);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, settings);
  const ack = acknowledgeRaja(rs, rs.rajaId, 'Raja', settings, players);
  assert.equal(ack.ok, true);
  return { players, rs, settings };
}

/** Releases the in-flight pick lock without waiting out the real animation window. */
function settle(rs) {
  rs.discovery.lockedUntil = 0;
}

function seatHolding(rs, role) {
  const card = rs.cards.find((c) => c.role === role);
  return card?.holderId ?? null;
}

function wrongSeatFor(rs, players) {
  const target = rs.discovery.targetRole;
  return getDiscoveryCandidateIds(rs, players).find(
    (id) => rs.rolesByPlayerId[id] !== target
  );
}

function roleMultiset(rs) {
  return rs.cards.map((c) => c.role).sort();
}

/** cardId -> seat it currently sits on, for diffing exactly which chits moved. */
function holderByCard(rs) {
  return Object.fromEntries(rs.cards.map((c) => [c.id, c.holderId]));
}

/** The seats whose chit changed hands since `before` was taken. */
function movedChits(rs, before) {
  return rs.cards.filter((c) => before[c.id] !== c.holderId).map((c) => c.id).sort();
}

function ledgerKeys(rs) {
  return rs.scoreLedger.map((entry) => entry.key);
}

test('the deal writes one unique chit per seat, and roles ride on the chits', () => {
  const players = makePlayers(6);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);

  assert.equal(rs.cards.length, players.length);
  assert.equal(new Set(rs.cards.map((c) => c.id)).size, players.length, 'card ids are unique');
  assert.equal(new Set(rs.cards.map((c) => c.holderId)).size, players.length);
  for (const card of rs.cards) {
    assert.match(card.id, /^card-[0-9a-f-]+$/);
    assert.ok(players.some((p) => p.id === card.holderId));
    // Position is the seat the chit currently sits on, rebuilt from the seat list.
    assert.equal(card.position, rs.seats.indexOf(card.holderId));
  }
  // The derived views agree with the deck itself.
  for (const p of players) {
    assert.equal(rs.rolesByPlayerId[p.id], rs.cardByPlayerId[p.id].role);
  }
  assert.equal(rs.rajaId, seatHolding(rs, ROLES.RAJA));
  assert.equal(rs.kallanId, seatHolding(rs, ROLES.KALLAN));

  // Moving a card moves the role with it; nothing else has to be updated.
  const swap = [rs.cards[0], rs.cards[1]];
  const a = swap[0].holderId;
  const b = swap[1].holderId;
  swap[0].holderId = b;
  swap[1].holderId = a;
  syncRolesFromCards(rs);
  assert.equal(rs.rolesByPlayerId[a], swap[1].role);
  assert.equal(rs.rolesByPlayerId[b], swap[0].role);
  assert.equal(rs.cardByPlayerId[a].id, swap[1].id);
});

test('every configured player count receives its exact unique role roster and progression', () => {
  for (const count of Object.keys(PLAYER_ROLE_CONFIG).map(Number)) {
    const deck = buildRoleDeck(count);
    assert.equal(deck.length, count);
    assert.equal(new Set(deck).size, count);
    assert.deepEqual([...deck].sort(), [...PLAYER_ROLE_CONFIG[count].roles].sort());
    for (const role of [ROLES.RAJA, ROLES.RANI, ROLES.POLICE, ROLES.KALLAN]) {
      assert.equal(deck.filter((r) => r === role).length, 1, `${role} deals exactly once`);
    }
    assert.equal(deck.includes('PRAJA'), false);
    const ladder = buildDiscoverySequence(deck, []);
    assert.equal(ladder.ok, true);
    assert.deepEqual(ladder.sequence, PLAYER_ROLE_CONFIG[count].progression);
  }

  assert.deepEqual(REQUIRED_ROLE_POINTS, {
    RAJA: 1600,
    RANI: 1500,
    MANTHRI: 1400,
    POLICE: 1300,
    KALLAN: 0,
    SENATHIPATHI: 1200,
    THALAPATHI: 1100,
    AMAICHAR: 1000,
    COMMANDER: 900,
    SPY: 800,
    MINISTER: 700,
    GUARD: 600,
    AMBASSADOR: 500,
    GENERAL: 400,
    TREASURER: 300,
    COMMANDER_IN_CHIEF: 200,
  });
  assert.deepEqual(REQUIRED_ROLE_POINTS, DEFAULT_ROLE_POINTS);
  assert.deepEqual(ROLE_IDS, Object.keys(DEFAULT_ROLE_POINTS));
  assert.equal(new Set(ROLE_IDS.map((role) => DEFAULT_ROLE_POINTS[role])).size, ROLE_IDS.length);
  assert.equal(DEFAULT_ROLE_POINTS[ROLES.KALLAN], 0);
});

test('custom role mode replaces optional roles without duplicating cards', () => {
  const custom = [
    { id: 'cr-a', name: 'Amachan', points: 300 },
    { id: 'cr-b', name: 'Yuvraj', points: 150 },
  ];
  const deck8 = buildRoleDeck(8, custom);
  assert.equal(deck8.length, 8);
  assert.equal(new Set(deck8).size, 8);
  assert.equal(deck8.filter((r) => r === 'cr-a').length, 1);
  assert.equal(deck8.filter((r) => r === 'cr-b').length, 1);
  assert.equal(deck8.includes('PRAJA'), false);
  assert.deepEqual(buildDiscoverySequence(deck8, custom).sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    'cr-a',
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);
});

test('validateRoleHierarchy refuses a court the engine could not deal', () => {
  assert.equal(validateRoleHierarchy(4).ok, true);
  assert.equal(validateRoleHierarchy(3).ok, false);
  assert.equal(validateRoleHierarchy(16).ok, true);
  assert.equal(validateRoleHierarchy(17).ok, false);
  assert.equal(validateRoleHierarchy(2, []).error.includes('between'), true);
});

test('projectRoomForPlayer never leaks a sealed role, on a card or in a seat', () => {
  const players = makePlayers(6);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
  const room = {
    code: 'ABC123',
    mode: 'friends',
    hostId: players[0].id,
    status: 'IN_GAME',
    settings: DEFAULT_SETTINGS,
    players,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    customRoles: [],
    roundHistory: [],
    roundState: rs,
  };

  // Deal phase: only the viewer's own chit is readable.
  const viewDeal = projectRoomForPlayer(room, players[0].id);
  assert.equal(viewDeal.roundState.myRole, rs.rolesByPlayerId[players[0].id]);
  for (const p of viewDeal.players) {
    assert.equal(p.role, p.id === players[0].id ? rs.rolesByPlayerId[p.id] : null);
  }
  for (const card of viewDeal.roundState.cards) {
    assert.equal(card.role, null);
    assert.equal(card.scratched, false);
    assert.ok(card.id);
  }

  // Ladder phase: the Raja is public, every other seat stays sealed until it is found.
  advanceToRajaReveal(rs, DEFAULT_SETTINGS);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  acknowledgeRaja(rs, rs.rajaId, 'Raja', DEFAULT_SETTINGS, players);
  const viewer = players.find((p) => p.id !== rs.rajaId);
  const view = projectRoomForPlayer(room, viewer.id);
  assert.equal(view.roundState.discovery.targetRole, ROLES.RANI);
  for (const p of view.players) {
    const expected =
      p.id === viewer.id
        ? rs.rolesByPlayerId[p.id]
        : p.id === rs.rajaId
          ? ROLES.RAJA
          : null;
    assert.equal(p.role, expected, `${p.id} must stay sealed`);
  }
  for (const card of view.roundState.cards) {
    assert.equal(card.role, card.holderId === rs.rajaId ? ROLES.RAJA : null);
  }

  // Found seats become public, and the reveal phase opens everything. A discovery moves no
  // chit, so the found seat is published with the very rank that was hunted — and the crown
  // stays sealed on the finder's own seat.
  settle(rs);
  const crownSeat = rs.rajaId;
  const rani = seatHolding(rs, ROLES.RANI);
  submitDiscoveryPick(rs, players, crownSeat, rani, DEFAULT_SETTINGS);
  const afterFind = projectRoomForPlayer(room, viewer.id);
  assert.deepEqual(afterFind.roundState.discovery.revealedIds.slice().sort(), [crownSeat, rani].sort());
  assert.equal(afterFind.players.find((p) => p.id === rani).role, ROLES.RANI);
  assert.equal(afterFind.players.find((p) => p.id === crownSeat).role, ROLES.RAJA);
  assert.equal(
    afterFind.roundState.cards.find((c) => c.holderId === rani).role,
    ROLES.RANI,
    'the chit that was found publishes its own rank'
  );
  assert.equal(rs.rajaId, crownSeat, 'the crown never left the finder after a correct pick');
  expireDiscoveryStep(rs, players, DEFAULT_SETTINGS);
  const revealed = projectRoomForPlayer(room, viewer.id);
  assert.deepEqual(revealed.roundState.revealedRoles, rs.rolesByPlayerId);
  assert.equal(revealed.roundState.cards.every((c) => c.role !== null), true);
});

test('scratch reveals are tracked per player and expose only the flag, never the role', () => {
  const players = makePlayers(5);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
  const room = {
    code: 'SCR123',
    mode: 'friends',
    hostId: players[0].id,
    status: 'IN_GAME',
    settings: DEFAULT_SETTINGS,
    players,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    customRoles: [],
    roundHistory: [],
    roundState: rs,
  };

  assert.deepEqual(rs.roleRevealedBy, []);
  assert.equal(pendingRoleReveals(rs, players).length, players.length);

  markRoleRevealed(rs, players[0].id);
  // Idempotent: a refresh or a second tap cannot re-deal or double-count.
  markRoleRevealed(rs, players[0].id);
  assert.deepEqual(rs.roleRevealedBy, [players[0].id]);

  const view = projectRoomForPlayer(room, players[1].id);
  assert.equal(view.roundState.myRoleRevealed, false);
  assert.equal(view.roundState.roleRevealCount, 1);
  assert.equal(view.roundState.roleRevealRequired, players.length);
  assert.equal(view.players.find((p) => p.id === players[0].id).roleRevealed, true);
  assert.equal(view.roundState.myRole, rs.rolesByPlayerId[players[1].id]);
  for (const p of view.players.filter((x) => x.id !== players[1].id)) {
    assert.equal(p.role, null);
  }
  // A scratched chit is public as a fact; the role behind it is not.
  assert.equal(view.roundState.cards.find((c) => c.holderId === players[0].id).scratched, true);
  assert.equal(view.roundState.cards.find((c) => c.holderId === players[0].id).role, null);

  players.forEach((p) => markRoleRevealed(rs, p.id));
  assert.equal(pendingRoleReveals(rs, players).length, 0);
});

test('only the Raja may summon the court, and only once', () => {
  const { players, rs, settings } = openCourt(5);
  assert.equal(rs.rajaAcknowledged, true);
  assert.equal(rs.discovery.stepIndex, 1);
  assert.equal(rs.discovery.chooserId, rs.rajaId);
  assert.equal(rs.phase, GAME_PHASES.DISCOVERY);

  const fresh = createNewRound(makePlayers(5), 2, settings);
  advanceToRajaReveal(fresh, settings);
  const squatter = players.find((p) => p.id !== fresh.rajaId);
  assert.equal(acknowledgeRaja(fresh, squatter.id, squatter.name, settings, players).ok, false);
  assert.equal(fresh.discovery.chooserId, null);
  assert.equal(acknowledgeRaja(fresh, fresh.rajaId, 'Raja', settings, players).ok, true);
  assert.equal(acknowledgeRaja(fresh, fresh.rajaId, 'Raja', settings, players).ok, false);
});

// --- BRIEF TEST 1: four players, the Raja finds the Rani.
test('TEST 1: a correct pick reveals the rank, pays the finder their own role, moves no chit and passes the turn', () => {
  const { players, rs, settings } = openCourt(4);
  assert.deepEqual(rs.discovery.sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);
  const raniSeat = seatHolding(rs, ROLES.RANI);
  const crownSeat = rs.rajaId;
  const before = holderByCard(rs);

  const res = submitDiscoveryPick(rs, players, crownSeat, raniSeat, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  assert.equal(res.foundRole, ROLES.RANI);
  assert.equal(rs.discovery.complete, false);
  // The rank is now public knowledge for every client.
  assert.equal(res.rung, 1, 'the result is attributed to the rung that was played');
  assert.deepEqual(rs.discovery.revealedIds, [crownSeat, raniSeat]);

  // §2 NON-NEGOTIABLE: a correct selection exchanges no cards. Every chit stays exactly
  // where it was, so the found seat still carries the rank that stepped into the light.
  assert.deepEqual(res.swaps, [], 'a discovery reports no exchange');
  assert.deepEqual(movedChits(rs, before), [], 'no chit changes hands on a correct pick');
  assert.equal(rs.rolesByPlayerId[crownSeat], ROLES.RAJA);
  assert.equal(rs.rolesByPlayerId[raniSeat], ROLES.RANI);
  assert.equal(rs.raniId, raniSeat, 'the Rani chit never leaves the seat it was found on');
  assert.equal(rs.rajaId, crownSeat, 'the crown stays on the finder');

  // §2: the discovery pays the rank the chooser was holding, to the chooser.
  assert.equal(res.award.playerId, crownSeat);
  assert.equal(res.award.roleId, ROLES.RAJA);
  assert.equal(res.award.amount, pointsForRole(ROLES.RAJA, settings));
  assert.equal(res.award.amount, 1600);
  assert.deepEqual(ledgerKeys(rs), [`discover:1:${ROLES.RAJA}:${crownSeat}`]);

  // §2: the DISCOVERED player becomes the next chooser, hunting the rung below their own.
  assert.equal(res.nextChooserId, raniSeat);
  assert.equal(res.step.stepIndex, 2);
  assert.equal(rs.discovery.chooserId, raniSeat);
  assert.equal(rs.discovery.stepIndex, 2);
  assert.equal(rs.discovery.targetRole, ROLES.POLICE);
  assert.equal(rs.phase, GAME_PHASES.DISCOVERY);
  assert.equal(rs.discovery.triedIds.length, 0, 'each rung opens with a fresh search');
});

// --- BRIEF TEST 2: the chooser picks the wrong seat.
test('TEST 2: a wrong pick exchanges exactly those two chits and hands the turn to the searched player', () => {
  const { players, rs, settings } = openCourt(4);
  const raniSeat = seatHolding(rs, ROLES.RANI);
  const hunter = rs.rajaId;
  const held = rs.rolesByPlayerId[hunter];

  const picked = wrongSeatFor(rs, players);
  assert.ok(picked, 'a 4-seat court still offers the chooser a wrong seat');
  assert.notEqual(picked, raniSeat);
  const pickedRole = rs.rolesByPlayerId[picked];
  const hunterCardId = rs.cardByPlayerId[hunter].id;
  const pickedCardId = rs.cardByPlayerId[picked].id;
  const before = holderByCard(rs);
  const multiset = roleMultiset(rs);

  const res = submitDiscoveryPick(rs, players, hunter, picked, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, false);
  assert.equal(res.award, null, 'no points for a wrong selection');
  assert.deepEqual(rs.scoreLedger, [], 'a miss writes nothing in the ledger');
  assert.equal(res.foundRole, ROLES.RANI);

  // §1: the two seats named trade cards, and nothing else on the board moves.
  assert.equal(res.swaps.length, 1);
  assert.equal(rs.discovery.swapLog.length, 1);
  const moved = movedChits(rs, before);
  assert.equal(moved.length, 2, 'only the chooser chit and the searched chit change hands');
  assert.deepEqual(moved, [hunterCardId, pickedCardId].sort());
  assert.equal(rs.cardByPlayerId[hunter].id, pickedCardId, 'the chooser took the searched chit');
  assert.equal(rs.cardByPlayerId[picked].id, hunterCardId);
  assert.equal(rs.rolesByPlayerId[hunter], pickedRole);
  assert.equal(rs.rolesByPlayerId[picked], held, 'the searched seat now holds the chooser role');
  assert.deepEqual(roleMultiset(rs), multiset, 'no role is duplicated or lost');
  assert.equal(new Set(Object.values(rs.rolesByPlayerId)).size, players.length);
  assert.equal(rs.rajaId, picked, 'the crown followed its chit to the seat that was searched');

  // §1: the searched player becomes the chooser, still hunting the very same rank.
  assert.equal(res.nextChooserId, picked);
  assert.equal(rs.discovery.chooserId, picked);
  assert.equal(rs.discovery.stepIndex, 1);
  assert.equal(rs.discovery.targetRole, ROLES.RANI);
  assert.equal(rs.phase, GAME_PHASES.DISCOVERY);

  // The seat that just lost the turn is proven not to be the hunted rank, so it drops out of
  // this rung's search; the hunted chit stays sealed and findable.
  assert.deepEqual(rs.discovery.triedIds, [hunter]);
  assert.deepEqual(rs.discovery.revealedIds, [picked]);
  assert.equal(getDiscoveryCandidateIds(rs, players).includes(hunter), false);
  assert.equal(getDiscoveryCandidateIds(rs, players).includes(raniSeat), true);
  assert.ok(rs.discovery.lockedUntil > Date.now() - 1000);
  assert.equal(
    rs.discovery.lockedUntil - Date.now() <= TURN_TRANSITION_MS + 50,
    true,
    'the pick lock is bounded'
  );
  // The next chooser's decision clock starts only after the transition freeze, so the
  // pause between turns never eats into their thinking time.
  assert.equal(rs.phaseStartedAt, rs.discovery.lockedUntil);
  assert.equal(
    rs.phaseDeadline - rs.phaseStartedAt,
    PHASE_TIMER_LIMITS.discoverySeconds.default * 1000,
    'the re-armed rung keeps its full configured duration'
  );
});

// --- BRIEF TEST 3: a chain of wrong picks across a longer ladder.
test('TEST 3: repeated wrong picks exchange two chits each, never score, and leave the ladder completable', () => {
  const { players, rs, settings } = openCourt(8);
  const multiset = roleMultiset(rs);
  let misses = 0;
  let guard = 0;
  while (guard < 30) {
    guard += 1;
    settle(rs);
    const candidates = getDiscoveryCandidateIds(rs, players);
    const target = rs.discovery.targetRole;
    const wrong = candidates.find((id) => rs.rolesByPlayerId[id] !== target);
    if (!wrong) break;
    const chooser = rs.discovery.chooserId;
    const before = holderByCard(rs);
    const res = submitDiscoveryPick(rs, players, chooser, wrong, settings);
    assert.equal(res.correct, false);
    assert.equal(res.award, null);
    assert.equal(res.endsRound, undefined, 'a miss above the Kallan never settles the round');
    misses += 1;
    // Every miss is exactly one two-seat exchange, so the deck stays a permutation of itself.
    assert.equal(movedChits(rs, before).length, 2, 'a miss moves exactly two chits');
    assert.deepEqual(roleMultiset(rs), multiset, 'no role is duplicated or lost');
    assert.equal(new Set(rs.cards.map((c) => c.holderId)).size, players.length);
    assert.deepEqual(ledgerKeys(rs), [], 'a miss can never score');
    // The rung is unchanged; the searched seat now owns the search.
    assert.equal(rs.discovery.targetRole, target);
    assert.equal(rs.discovery.chooserId, wrong);
    // The seat that just handed over the turn is burned for this rung, and its ruled-out chit
    // can never be re-searched, so each miss costs exactly one candidate.
    assert.ok(rs.discovery.triedIds.includes(chooser));
    assert.equal(getDiscoveryCandidateIds(rs, players).includes(chooser), false);
    assert.equal(candidates.length - getDiscoveryCandidateIds(rs, players).length, 1);
  }
  assert.equal(misses >= 2, true, 'the court really did search more than once');

  // With every innocent seat ruled out, the ladder is still completable from here.
  settle(rs);
  while (rs.discovery.complete === false) {
    settle(rs);
    const target = rs.discovery.targetRole;
    const holder = seatHolding(rs, target);
    const res = submitDiscoveryPick(rs, players, rs.discovery.chooserId, holder, settings);
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.correct, true);
  }
  assert.equal(rs.resolution.caught, true);
  const awarded = rs.scoreLedger.filter((e) => e.kind === 'discover');
  // One award per rung above the Kallan, and the final call itself is the last of them: it is
  // booked against the Police seat, at the Police table entry.
  assert.equal(awarded.length, rs.discovery.sequence.length - 1);
  assert.equal(new Set(awarded.map((e) => e.key)).size, awarded.length, 'no duplicate awards');
  assert.equal(
    rs.scoreLedger.some((e) => e.playerId === rs.kallanId),
    false,
    '§1: the caught thief is on the ledger in no line at all'
  );
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0);
  const catchEntry = rs.scoreLedger.find((e) => e.roleId === ROLES.POLICE);
  assert.ok(catchEntry, '§2: naming the Kallan pays the Police their own rank value');
  assert.equal(rs.roundScores[catchEntry.playerId].totalPoints, pointsForRole(ROLES.POLICE, settings));
});

// --- BRIEF TEST 4: a correct pick steps the FOUND seat down the host-authored ladder.
test('TEST 4: the discovered seat takes the turn and hunts the next highest configured role', () => {
  const custom = [
    { id: 'cr-a', name: 'Amachan', points: 300 },
    { id: 'cr-b', name: 'Yuvraj', points: 150 },
  ];
  const players = makePlayers(8);
  const settings = settingsWith();
  const rs = createNewRound(players, 1, settings, custom);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, settings);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', settings, players);
  assert.deepEqual(rs.discovery.sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    'cr-a',
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);

  // Until the Rani is found the court is hunting her, and she is not on the clock.
  assert.equal(rs.discovery.targetRole, ROLES.RANI);
  const crownSeat = rs.rajaId;
  assert.equal(rs.discovery.chooserId, crownSeat);

  settle(rs);
  const raniSeat = seatHolding(rs, ROLES.RANI);
  const found = submitDiscoveryPick(rs, players, crownSeat, raniSeat, settings);
  assert.equal(found.correct, true);
  assert.deepEqual(found.swaps, [], 'the discovery exchanges no cards');
  assert.equal(rs.rolesByPlayerId[raniSeat], ROLES.RANI, 'the found seat keeps the rank found on it');
  assert.equal(
    rs.discovery.chooserId,
    raniSeat,
    'the player holding the discovered role becomes the next chooser'
  );
  assert.equal(
    rs.discovery.targetRole,
    'cr-a',
    'the next highest configured role is hunted, not a hardcoded Mantri'
  );
  assert.equal(roleMetaFor(rs.discovery.targetRole, rs.customRoles).name, 'Amachan');

  // The second rung is hunted by the Rani herself and pays the Rani price to her seat.
  settle(rs);
  const amachanSeat = seatHolding(rs, 'cr-a');
  const second = submitDiscoveryPick(rs, players, raniSeat, amachanSeat, settings);
  assert.equal(second.correct, true);
  assert.equal(second.award.playerId, raniSeat);
  assert.equal(second.award.roleId, ROLES.RANI);
  assert.equal(second.award.amount, 1500);
  assert.deepEqual(
    ledgerKeys(rs),
    [
      `discover:1:${ROLES.RAJA}:${crownSeat}`,
      `discover:2:${ROLES.RANI}:${raniSeat}`,
    ],
    'each rung pays its own finder, not one seat all the way down'
  );
  assert.equal(rs.discovery.chooserId, amachanSeat);
  assert.equal(rs.discovery.targetRole, ROLES.POLICE);
  assert.equal(rs.rolesByPlayerId[amachanSeat], 'cr-a');
  // A seat that has been found carries a public rank and is never searched again this rung.
  for (const cleared of [raniSeat, amachanSeat]) {
    assert.equal(rs.discovery.revealedIds.includes(cleared), true);
  }
  assert.equal(getDiscoveryCandidateIds(rs, players).includes(raniSeat), false);
});

test('a second pick inside the animation window is refused, then accepted by the new chooser', () => {
  const { players, rs, settings } = openCourt(6);
  const hunter = rs.rajaId;
  const raniSeat = seatHolding(rs, ROLES.RANI);
  const first = submitDiscoveryPick(rs, players, hunter, wrongSeatFor(rs, players), settings);
  assert.equal(first.ok, true);
  const newHunter = first.nextChooserId;

  // The seat that just lost the turn cannot act at all, lock or no lock.
  assert.match(
    submitDiscoveryPick(rs, players, hunter, raniSeat, settings).error,
    /current chooser/
  );
  const blocked = submitDiscoveryPick(rs, players, newHunter, raniSeat, settings);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.locked, true);
  assert.match(blocked.error, /still reacting/);
  assert.equal(rs.discovery.attempts, 1, 'a refused pick is not even counted');

  settle(rs);
  const retry = submitDiscoveryPick(rs, players, newHunter, raniSeat, settings);
  assert.equal(retry.ok, true);
  assert.equal(retry.correct, true);
});

test('picks from a player who is not on turn, or after the clock, are rejected', () => {
  const { players, rs, settings } = openCourt(6);
  const outsider = players.find((p) => p.id !== rs.discovery.chooserId);
  const raniSeat = seatHolding(rs, ROLES.RANI);

  assert.match(submitDiscoveryPick(rs, players, outsider.id, raniSeat, settings).error, /current chooser/);
  assert.equal(submitDiscoveryPick(rs, players, null, raniSeat, settings).ok, false);
  // The chooser's own seat is never a legal target.
  assert.equal(
    getDiscoveryCandidateIds(rs, players).includes(rs.rajaId),
    false
  );
  assert.match(
    submitDiscoveryPick(rs, players, rs.rajaId, rs.rajaId, settings).error,
    /not available/
  );
  // A dead rung closes for everyone.
  rs.phaseDeadline = Date.now() - 1;
  const late = submitDiscoveryPick(rs, players, rs.rajaId, raniSeat, settings);
  assert.equal(late.ok, false);
  assert.equal(late.expired, true);
  assert.deepEqual(rs.discovery.revealedIds, [rs.rajaId], 'an expired pick reveals nothing');
});

/** Climbs the ladder to the final rung and returns the Police seat now on the clock. */
function toFinalRung(rs, players, settings) {
  while (rs.discovery.targetRole !== ROLES.KALLAN) {
    settle(rs);
    const holder = seatHolding(rs, rs.discovery.targetRole);
    submitDiscoveryPick(rs, players, rs.discovery.chooserId, holder, settings);
  }
  settle(rs);
  return rs.discovery.chooserId;
}

// --- The brief's worked example, dealt exactly as written: P1 Raja, P2 Police, P3 Rani,
// P4 Kallan, then the six picks the spec plays out.
test('four-player scoring preserves the search flow and applies the configured role values', () => {
  const players = makePlayers(4);
  const [p1, p2, p3, p4] = players.map((p) => p.id);
  const settings = settingsWith({
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 900 },
  });
  assert.equal(
    pointsForRole(ROLES.KALLAN, settings),
    0,
    'a host cannot price the thief, so the worked example pays the Police'
  );
  const rs = createNewRound(players, 1, settings);
  const fixed = { [p1]: ROLES.RAJA, [p2]: ROLES.POLICE, [p3]: ROLES.RANI, [p4]: ROLES.KALLAN };
  // Re-deal the shuffled chits so the ranks land on the seats the example names, then rebuild
  // every derived index from the cards — the same way a scratch reveal would.
  rs.cards.forEach((card) => {
    card.holderId = Object.keys(fixed).find((id) => fixed[id] === card.role);
  });
  syncRolesFromCards(rs);
  players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, settings);
  acknowledgeRaja(rs, p1, 'Player 1', settings, players);

  // Pick 1 — the Raja names P4 and misses: the two chits trade and P4 takes the turn.
  settle(rs);
  const first = submitDiscoveryPick(rs, players, p1, p4, settings);
  assert.equal(first.correct, false);
  assert.equal(rs.rolesByPlayerId[p1], ROLES.KALLAN);
  assert.equal(rs.rolesByPlayerId[p4], ROLES.RAJA);
  assert.equal(rs.discovery.chooserId, p4);
  assert.equal(rs.discovery.targetRole, ROLES.RANI, 'a miss keeps hunting the same rank');

  // Pick 2 — P4 finds the Rani on P3: +1600 to P4, no chit moves, P3 takes the hunt.
  settle(rs);
  const second = submitDiscoveryPick(rs, players, p4, p3, settings);
  assert.equal(second.correct, true);
  assert.equal(second.award.playerId, p4);
  assert.equal(second.award.amount, 1600);
  assert.equal(rs.rolesByPlayerId[p3], ROLES.RANI, 'a discovery moves no chit');
  assert.equal(rs.discovery.chooserId, p3);
  assert.equal(rs.discovery.targetRole, ROLES.POLICE);

  // Pick 3 — P3 names P1 and misses: their chits trade, so P1 now holds the Rani.
  settle(rs);
  const third = submitDiscoveryPick(rs, players, p3, p1, settings);
  assert.equal(third.correct, false);
  assert.equal(rs.rolesByPlayerId[p1], ROLES.RANI);
  assert.equal(rs.rolesByPlayerId[p3], ROLES.KALLAN, 'the Raja chit went the other way, so P3 is now the thief');
  assert.equal(rs.discovery.chooserId, p1);
  assert.equal(rs.discovery.targetRole, ROLES.POLICE);

  // Pick 4 — P1 finds the Police on P2: +1500 to P1, P2 takes the hunt for the Kallan.
  settle(rs);
  const fourth = submitDiscoveryPick(rs, players, p1, p2, settings);
  assert.equal(fourth.correct, true);
  assert.equal(fourth.award.playerId, p1);
  assert.equal(fourth.award.amount, 1500);
  assert.equal(rs.discovery.chooserId, p2);
  assert.equal(rs.discovery.targetRole, ROLES.KALLAN);

  // Pick 5 — P2 names the Kallan chit sitting on P3: P2 banks the Police value, round over.
  settle(rs);
  const fifth = submitDiscoveryPick(rs, players, p2, p3, settings);
  assert.equal(fifth.correct, true);
  assert.equal(fifth.endsRound, true);
  assert.equal(rs.rolesByPlayerId[p3], ROLES.KALLAN, 'the third exchange moved the thief here');
  assert.equal(rs.rolesByPlayerId[p1], ROLES.RANI, 'and the Rani rode the same exchange to P1');
  assert.equal(fifth.award.playerId, p2, 'the catch pays the Police seat, not the thief');
  assert.equal(fifth.award.roleId, ROLES.POLICE);
  assert.equal(fifth.award.amount, pointsForRole(ROLES.POLICE, settings));

  assert.deepEqual(
    {
      p1: rs.roundScores[p1].totalPoints,
      p2: rs.roundScores[p2].totalPoints,
      p3: rs.roundScores[p3].totalPoints,
      p4: rs.roundScores[p4].totalPoints,
    },
    { p1: 1500, p2: 1300, p3: 0, p4: 1600 }
  );
});

// --- BRIEF TEST 5: the final call is correct (scenario A).
test('TEST 5: naming the Kallan settles at once — no exchange, and the Police bank their own rank', () => {
  // The Kallan is no longer a priced rank: whatever the host submits for the thief, the catch
  // is worth the Police table entry and nothing is ever owed to the thief.
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 900 },
  });
  assert.equal(settings.rolePoints[ROLES.KALLAN], 0, '§1: the Kallan cannot be priced');
  assert.equal(pointsForRole(ROLES.KALLAN, settings), 0);

  // Seven seats keeps two sealed citizens, which is what lets the patrol post a warrant.
  const { players, rs } = openCourt(7, settings);
  assert.deepEqual(rs.discovery.sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    ROLES.MANTRI,
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);
  const policeSeat = toFinalRung(rs, players, settings);
  // Under the no-swap rule each rank stays on the seat it was found on, so rung k was banked
  // by the seat that hunted it: the crown, then the Rani seat, then the Mantri seat.
  const raniSeat = rs.discovery.history[0].targetId;
  const mantriSeat = rs.discovery.history[1].targetId;
  assert.equal(rs.phase, GAME_PHASES.POLICE_IDENTIFY);
  assert.equal(rs.discovery.chooserId, policeSeat);
  assert.equal(rs.rolesByPlayerId[policeSeat], ROLES.POLICE, 'the final chooser truly holds the Police chit');
  assert.equal(rs.policeAction.publicClue.type, 'WARRANT');
  assert.equal(rs.policeAction.publicClue.suspectIds.length, 2);
  assert.ok(rs.policeAction.publicClue.suspectIds.includes(rs.kallanId));
  // Each rung paid its own finder, so the awards are spread across the seats that hunted.
  assert.deepEqual(ledgerKeys(rs), [
    `discover:1:${ROLES.RAJA}:${rs.rajaId}`,
    `discover:2:${ROLES.RANI}:${raniSeat}`,
    `discover:3:${ROLES.MANTRI}:${mantriSeat}`,
  ]);
  const before = holderByCard(rs);

  const res = submitDiscoveryPick(rs, players, policeSeat, rs.kallanId, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  assert.equal(res.endsRound, true);
  // §4A: the points go to the Police seat that made the call, priced at the Police table entry.
  assert.equal(rs.rolesByPlayerId[policeSeat], ROLES.POLICE);
  assert.equal(res.award.playerId, policeSeat);
  assert.equal(res.award.roleId, ROLES.POLICE);
  assert.equal(res.award.amount, pointsForRole(ROLES.POLICE, settings));
  assert.equal(res.award.stepIndex, 4, 'the catch is booked against the final rung');
  assert.notEqual(res.award.playerId, rs.kallanId, 'the thief is never paid for being caught');
  assert.notEqual(res.award.amount, pointsForRole(ROLES.RANI, settings));
  // §3A: the catch is settled on the call itself — no exchange, no hand-off.
  assert.deepEqual(res.swaps, []);
  assert.deepEqual(movedChits(rs, before), [], 'the final call moves no chit');
  assert.equal(res.nextChooserId, undefined, 'the final call never passes the turn');
  assert.equal(rs.identification.correct, true);
  assert.equal(rs.identification.targetId, rs.kallanId);
  assert.equal(rs.resolution.caught, true);
  assert.equal(rs.resolution.by, 'POLICE');
  assert.equal(rs.discovery.complete, true);
  assert.equal(rs.discovery.lockedUntil, null);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0, '§1: the Kallan never scores');
  assert.match(rs.roundScores[rs.kallanId].reason, /the thief never scores/);
  assert.equal(rs.roundScores[policeSeat].totalPoints, pointsForRole(ROLES.POLICE, settings));
  assert.equal(rs.roundScores[raniSeat].totalPoints, pointsForRole(ROLES.RANI, settings));
  const catchEvent = rs.events.filter((e) => e.type === 'caught').at(-1);
  assert.match(catchEvent.text, /Police Caught Kallan/i);
  assert.doesNotMatch(catchEvent.text, /escape/i);

  // The search is over: no second selection, and no re-settlement of the round.
  assert.equal(submitDiscoveryPick(rs, players, policeSeat, rs.kallanId, settings).ok, false);
  assert.equal(expireDiscoveryStep(rs, players, settings).ok, false);
  assert.equal(rs.discovery.complete, true);
  // Rung 4 pays once: a retry and a watchdog race can never double-credit the catch.
  assert.deepEqual(ledgerKeys(rs).sort(), [
    `discover:1:${ROLES.RAJA}:${rs.rajaId}`,
    `discover:2:${ROLES.RANI}:${raniSeat}`,
    `discover:3:${ROLES.MANTRI}:${mantriSeat}`,
    `discover:4:${ROLES.POLICE}:${policeSeat}`,
  ].sort());
});

// --- BRIEF TEST 6: the final call is wrong (scenario B).
test('TEST 6: a wrong final call ends the round with no exchange, no hand-off, and no payout', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 250 },
  });
  assert.equal(settings.rolePoints[ROLES.KALLAN], 0, '§1: a miss cannot be priced into a payout');
  const { players, rs } = openCourt(6, settings);
  const policeSeat = toFinalRung(rs, players, settings);
  const raniSeat = rs.discovery.history[0].targetId;
  const thief = rs.kallanId;
  const before = holderByCard(rs);

  const wrong = wrongSeatFor(rs, players);
  assert.ok(wrong, 'the sealed citizen gives the final chooser a wrong seat to find');
  const res = submitDiscoveryPick(rs, players, policeSeat, wrong, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, false);
  assert.equal(res.award, null, '§4B: an unsuccessful final call never pays the Police');
  assert.equal(res.endsRound, true, '§4B: the miss settles the round immediately');
  assert.equal(res.nextChooserId, undefined);
  // No card exchange, no chooser transfer.
  assert.deepEqual(res.swaps, []);
  assert.deepEqual(movedChits(rs, before), [], 'no chit moves on the final call');
  assert.equal(rs.discovery.chooserId, policeSeat, 'the final chooser keeps their seat');
  assert.equal(rs.kallanId, thief, 'the Kallan chit never moved');
  assert.equal(rs.identification.correct, false);
  assert.equal(rs.identification.targetId, wrong);
  assert.equal(rs.resolution.caught, false);
  assert.equal(rs.resolution.by, 'POLICE');
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  // §1: the thief is not paid for surviving the call, and the ledger holds no Kallan entry.
  assert.equal(rs.roundScores[thief].totalPoints, 0);
  assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
  assert.equal(rs.scoreLedger.some((e) => e.playerId === thief), false);
  assert.match(rs.roundScores[thief].reason, /the thief never scores/);
  const missEvent = rs.events.filter((e) => e.type === 'missed').at(-1);
  assert.match(missEvent.text, /no reward is owed/i);
  assert.doesNotMatch(missEvent.text, /escape/i);
  // The missed call itself pays no rung award to anyone.
  assert.equal(rs.scoreLedger.some((e) => e.stepIndex === 4), false);
  assert.equal(rs.roundScores[policeSeat].totalPoints, 0, 'the Police are paid only for a catch');
  assert.equal(rs.roundScores[raniSeat].totalPoints, 1500, 'the Rani banked the rung she hunted');
  assert.equal(rs.roundScores[wrong].totalPoints, 0, 'the wrongly named seat scores nothing');

  // §5: one settlement only. A second pick, then the watchdog, change nothing.
  settle(rs);
  const retry = submitDiscoveryPick(rs, players, policeSeat, thief, settings);
  assert.equal(retry.ok, false);
  assert.match(retry.error, /No one is searching/);
  expireDiscoveryStep(rs, players, settings);
  assert.equal(rs.resolution.caught, false);
  // Exactly the three rungs above the final call were ever paid.
  assert.equal(rs.scoreLedger.length, 3);
});

test('the final call is settled once, whichever way a long court lands it', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 750 },
  });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    // Ten seats keeps several sealed decoys in play, so the final chooser can strike out.
    const { players, rs } = openCourt(10, settings);
    const policeSeat = toFinalRung(rs, players, settings);
    const thief = rs.kallanId;

    const wrong = wrongSeatFor(rs, players);
    assert.ok(wrong, `a 10-seat court offers the final chooser a wrong seat (${attempt})`);
    const res = submitDiscoveryPick(rs, players, policeSeat, wrong, settings);
    assert.equal(res.correct, false);
    assert.equal(res.award, null, 'a miss never pays the finder seat');
    assert.equal(rs.kallanId, thief, 'the Kallan chit is never drawn into an exchange');
    assert.equal(rs.discovery.complete, true, 'the first miss closes the ladder');
    // §1: a miss pays the thief nothing, and there is no Kallan entry to pay twice.
    assert.equal(rs.roundScores[thief].totalPoints, 0, '§1: the Kallan never scores');
    assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
    // Nothing after the call — not even the watchdog — can pay a bounty that never existed.
    settle(rs);
    assert.equal(submitDiscoveryPick(rs, players, thief, policeSeat, settings).ok, false);
    expireDiscoveryStep(rs, players, settings);
    assert.equal(rs.resolution.caught, false);
    assert.equal(rs.roundScores[thief].totalPoints, 0, 'a double settle cannot create a payout');
    assert.equal(rs.roundScores[policeSeat].totalPoints, 0);
  }

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const { players, rs } = openCourt(10, settings);
    const policeSeat = toFinalRung(rs, players, settings);
    const thief = rs.kallanId;

    const res = submitDiscoveryPick(rs, players, policeSeat, thief, settings);
    assert.equal(res.correct, true);
    assert.equal(res.endsRound, true);
    // §4A: a catch pays the Police their own rank value, once, and pays the thief nothing.
    assert.equal(rs.roundScores[policeSeat].totalPoints, pointsForRole(ROLES.POLICE, settings));
    assert.equal(rs.roundScores[thief].totalPoints, 0);
    assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
    settle(rs);
    assert.equal(submitDiscoveryPick(rs, players, policeSeat, thief, settings).ok, false);
    expireDiscoveryStep(rs, players, settings);
    assert.equal(
      rs.roundScores[policeSeat].totalPoints,
      pointsForRole(ROLES.POLICE, settings),
      'a retried settle cannot double-pay the Police'
    );
    assert.equal(
      rs.scoreLedger.filter((e) => e.roleId === ROLES.POLICE).length,
      1,
      'the Police reward is written exactly once'
    );
    assert.equal(rs.scoreLedger.filter((e) => e.playerId === thief).length, 0);
  }

  // The identical rule on an all-AI court: nothing in the payout path reads `isBot`.
  const botGame = openCourt(10, settings);
  botGame.players.forEach((p) => {
    p.isBot = true;
  });
  const botChooser = toFinalRung(botGame.rs, botGame.players, settings);
  const botThief = botGame.rs.kallanId;
  const wrong = wrongSeatFor(botGame.rs, botGame.players);
  const res = submitDiscoveryPick(botGame.rs, botGame.players, botChooser, wrong, settings);
  assert.equal(res.award, null, 'an AI final chooser is not paid for a miss either');
  assert.equal(res.endsRound, true);
  assert.equal(botGame.rs.roundScores[botThief].totalPoints, 0);
  // Only the rungs above the final call were ever paid.
  const botDiscovers = botGame.rs.scoreLedger.filter((e) => e.kind === 'discover');
  assert.equal(botDiscovers.length, botGame.rs.discovery.sequence.length - 2);
  assert.equal(botGame.rs.scoreLedger.filter((e) => e.stepIndex !== null).length, 3);
});

test('an expired rung settles the round with no payout to anyone below it', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 750 },
  });
  const { players, rs } = openCourt(6, settings);
  const hunter = rs.rajaId;
  const thiefSeat = rs.kallanId;
  // The Raja searches a sealed non-thief seat, fails, and the clock runs out before the new
  // chooser acts — nothing below the broken rung was ever earned.
  const missSeat = getDiscoveryCandidateIds(rs, players).find(
    (id) => rs.rolesByPlayerId[id] !== ROLES.RANI && id !== thiefSeat
  );
  const miss = submitDiscoveryPick(rs, players, hunter, missSeat, settings);
  assert.equal(miss.correct, false);
  assert.equal(rs.kallanId, thiefSeat, 'the thief chit stayed out of the exchange');
  assert.equal(rs.scoreLedger.length, 0, 'a miss above the Kallan scores nothing');
  assert.equal(rs.discovery.chooserId, miss.nextChooserId);

  const res = expireDiscoveryStep(rs, players, settings);
  assert.equal(res.ok, true);
  assert.equal(rs.discovery.complete, true);
  assert.equal(rs.discovery.lockedUntil, null);
  assert.equal(rs.resolution.caught, false);
  assert.equal(rs.resolution.by, 'DISCOVERY');
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  // §6: a ladder that breaks above the final rung pays nobody — not the thief, not a finder.
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0);
  assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
  assert.equal(rs.roundScores[hunter].totalPoints, 0, 'an unfinished rung pays no finder');
  assert.doesNotMatch(rs.events.at(-1).text, /escape/i);
  // Settling twice (a watchdog racing a late client action) cannot create a payout.
  const second = expireDiscoveryStep(rs, players, settings);
  assert.equal(second.ok, false);
  assert.equal(rs.scoreLedger.length, 0);

  // An expired final rung pays neither the Police nor the thief, and says so.
  const late = openCourt(6, settings);
  const policeSeat = toFinalRung(late.rs, late.players, settings);
  const before = holderByCard(late.rs);
  const caught = expireDiscoveryStep(late.rs, late.players, settings);
  assert.equal(caught.ok, true);
  assert.equal(late.rs.identification.expired, true);
  assert.equal(late.rs.identification.policeId, policeSeat);
  assert.equal(late.rs.resolution.caught, false);
  assert.equal(late.rs.roundScores[late.rs.kallanId].totalPoints, 0);
  assert.equal(late.rs.roundScores[policeSeat].totalPoints, 0, 'no reward without the name');
  assert.deepEqual(movedChits(late.rs, before), [], 'an expired final call swaps no chit');
  assert.equal(late.rs.scoreLedger.some((e) => e.stepIndex === 4), false);
  assert.match(late.rs.events.at(-1).text, /Time's Up! Police failed to catch Kallan/);
});

test('calculateRoundScores reads only the ledger, so a total can never drift', () => {
  const { players, rs, settings } = openCourt(6);
  const forged = { key: 'discover:9:RAJA:p-1', playerId: 'p-1', roleId: ROLES.RAJA, amount: 42, kind: 'discover', stepIndex: 9, reason: 'x', at: Date.now() };
  rs.scoreLedger.push(forged);
  const scores = calculateRoundScores(rs, players, settings);
  assert.equal(scores['p-1'].totalPoints, 42);
  assert.equal(scores['p-1'].basePoints, 42);
  assert.equal(rs.discovery.sequence.length, 5);
  // A seat with no ledger entry earns nothing, whatever it held.
  const idle = players.find((p) => !rs.scoreLedger.some((e) => e.playerId === p.id));
  assert.equal(scores[idle.id].totalPoints, 0);
});

test('computeStandings aggregates every round once, and reports ties', () => {
  const players = makePlayers(4);
  // Synthetic history: the numbers come straight out of each round's ledger entry, so this test
  // exercises the aggregation maths only. Note both Kallan rows score nothing — once caught (R2)
  // and once never named (R1) — because §1 pins the thief to 0 whatever the court does.
  const history = [
    {
      roundNumber: 1,
      kallanId: players[2].id,
      caught: false,
      discovery: { steps: [{ chooserId: players[1].id, correct: true }], sequence: [ROLES.RAJA] },
      scores: {
        [players[0].id]: { role: ROLES.MANTRI, totalPoints: 800, basePoints: 600, bonusPoints: 200 },
        [players[1].id]: { role: ROLES.RAJA, totalPoints: 1000, basePoints: 1000, bonusPoints: 0 },
        [players[2].id]: { role: ROLES.KALLAN, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
        [players[3].id]: { role: ROLES.POLICE, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
      },
    },
    {
      roundNumber: 2,
      kallanId: players[3].id,
      caught: true,
      discovery: { steps: [{ chooserId: players[1].id, correct: false }], sequence: [ROLES.RAJA] },
      scores: {
        [players[0].id]: { role: ROLES.RAJA, totalPoints: 1000, basePoints: 1000, bonusPoints: 0 },
        [players[1].id]: { role: ROLES.RANI, totalPoints: 800, basePoints: 800, bonusPoints: 0 },
        // The catch is booked against the Police seat's own rank value.
        [players[2].id]: { role: ROLES.POLICE, totalPoints: 400, basePoints: 400, bonusPoints: 0 },
        [players[3].id]: { role: ROLES.KALLAN, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
      },
    },
  ];
  const standings = computeStandings(players, history);
  const byId = Object.fromEntries(standings.map((row) => [row.playerId, row]));
  assert.equal(byId[players[0].id].totalScore, 1800);
  assert.equal(byId[players[1].id].totalScore, 1800, 'two different routes up the ladder can tie');
  // The leaderboard splits what the hunt paid from any other award, even when both tie a total.
  assert.equal(byId[players[0].id].stats.discoveryPoints, 1600);
  assert.equal(byId[players[0].id].stats.prizePoints, 200);
  assert.equal(byId[players[1].id].stats.discoveryPoints, 1800);
  assert.equal(byId[players[1].id].stats.prizePoints, 0);
  assert.equal(
    byId[players[0].id].stats.discoveryPoints + byId[players[0].id].stats.prizePoints,
    byId[players[0].id].totalScore,
    'the split always adds back up to the total'
  );
  assert.equal(byId[players[2].id].totalScore, 400, 'the seat that made the final call banks it');
  assert.equal(byId[players[3].id].totalScore, 0);
  assert.equal(standings[0].totalScore, 1800, 'standings sort highest first');
  assert.equal(standings[3].totalScore, 0);
  assert.equal(byId[players[1].id].stats.searchesMade, 2);
  assert.equal(byId[players[1].id].stats.correctSearches, 1);
  assert.equal(byId[players[1].id].stats.timesRaja, 1);
  assert.equal(byId[players[1].id].stats.timesRani, 1);
  assert.equal(byId[players[2].id].stats.kallanEscapes, 1, 'R1: the thief was never named');
  assert.equal(byId[players[2].id].stats.timesKallan, 1);
  assert.equal(byId[players[3].id].stats.kallanEscapes, 0, 'R2: that thief was named');
  assert.equal(byId[players[3].id].stats.timesKallan, 1);
  assert.equal(byId[players[2].id].totalScore + byId[players[3].id].totalScore, 400, '§1: neither thief seat scored');
  assert.equal(standings.reduce((sum, row) => sum + row.totalScore, 0), 4000);
});

test('a new round re-deals the ladder, clears the hunt, and leaves the running scoreboard alone', () => {
  const players = makePlayers(6);
  const settings = settingsWith({ totalRounds: 5 });
  const running = Object.fromEntries(players.map((p) => [p.id, 0]));
  const deals = [];
  const deckAt = roleMultiset(createNewRound(players, 1, settings));

  for (let round = 1; round <= 5; round += 1) {
    const rs = createNewRound(players, round, settings);

    // ---- A fresh deal is a sealed court again: no search state carries over from the last round.
    assert.equal(rs.roundNumber, round);
    assert.equal(rs.phase, GAME_PHASES.ROLE_ASSIGNMENT);
    assert.equal(
      rs.rajaAcknowledged,
      false,
      'the crown is dealt but never announced before the chits are scratched'
    );
    assert.equal(rs.discovery.stepIndex, 0);
    assert.equal(rs.discovery.chooserId, null);
    assert.equal(rs.discovery.complete, false);
    assert.deepEqual(rs.discovery.history, []);
    assert.deepEqual(rs.discovery.swapLog, []);
    assert.deepEqual(rs.scoreLedger, [], 'the ledger is per-round, not per-match');
    assert.equal(rs.roundScores, null);
    assert.equal(rs.resolution, null);
    assert.equal(rs.identification, null);
    assert.deepEqual(roleMultiset(rs), deckAt, 'the same ranks are dealt every round');
    deals.push(players.map((p) => `${p.id}:${rs.rolesByPlayerId[p.id]}`).join('|'));

    // ---- Walk the whole ladder the way the court would: every rung found, one hand-off each.
    players.forEach((p) => markRoleRevealed(rs, p.id));
    advanceToRajaReveal(rs, settings);
    acknowledgeRaja(rs, rs.rajaId, 'Raja', settings, players);
    let guard = 0;
    while (!rs.discovery.complete && guard < 10) {
      guard += 1;
      settle(rs);
      const before = holderByCard(rs);
      const res = submitDiscoveryPick(
        rs,
        players,
        rs.discovery.chooserId,
        seatHolding(rs, rs.discovery.targetRole),
        settings
      );
      assert.equal(res.ok, true, JSON.stringify(res));
      assert.deepEqual(movedChits(rs, before), [], 'a found rung never moves a chit');
    }
    assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);

    // ---- A watchdog that re-settles the finished round writes no second payment.
    const settledLedger = structuredClone(rs.scoreLedger);
    resolveRound(rs, players, settings, {
      caught: rs.resolution.caught,
      by: rs.resolution.by,
    });
    assert.deepEqual(rs.scoreLedger, settledLedger, 'the bounty is idempotent');
    assert.equal(
      new Set(ledgerKeys(rs)).size,
      rs.scoreLedger.length,
      'one key, one payment, for the whole round'
    );

    // ---- The match score is what the room accumulates between rounds.
    for (const [playerId, score] of Object.entries(rs.roundScores)) {
      running[playerId] += score.totalPoints;
    }
  }

  assert.equal(
    new Set(deals).size > 1,
    true,
    'five fresh deals cannot all seat the same ranks the same way'
  );
  assert.equal(Object.keys(running).length, players.length);
  assert.ok(
    Object.values(running).reduce((sum, total) => sum + total, 0) > 0,
    'the running scoreboard carried real points across every round'
  );
});

test('pointsForRole prices a host role by its own authored value', () => {
  const settings = settingsWith({
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.MANTHRI]: 600 },
  });
  const custom = [{ id: 'cr-a', name: 'Amachan', points: 333 }];
  assert.equal(pointsForRole(ROLES.RAJA, settings, custom), 1600);
  assert.equal(pointsForRole('cr-a', settings, custom), 333);
  assert.equal(pointsForRole(ROLES.SENATHIPATHI, settings, custom), 1200);
  assert.equal(pointsForRole(ROLES.KALLAN, settings, custom), 0);
  assert.equal(pointsForRole(null, settings, custom), 0);
  assert.equal(pointsForRole('cr-missing', settings, custom), 0);
});

test('sanitizeSettings clamps phase timers and pins the Kallan to zero', () => {
  const settings = sanitizeSettings({
    totalRounds: 3,
    phaseTimers: {
      roleAssignmentSeconds: 999,
      discoverySeconds: 40,
      policeIdentifySeconds: -5,
    },
    rolePoints: { RAJA: 99999, RANI: -4, MANTHRI: 600.6, KALLAN: 250, SPY: 0 },
  });

  assert.equal(settings.phaseTimers.roleAssignmentSeconds, PHASE_TIMER_LIMITS.roleAssignmentSeconds.max);
  assert.equal(settings.phaseTimers.discoverySeconds, 40);
  assert.equal(settings.phaseTimers.policeIdentifySeconds, PHASE_TIMER_LIMITS.policeIdentifySeconds.min);
  assert.equal(settings.cardSwaps, undefined, 'the swap-count setting is gone with the scramble');
  assert.equal(settings.rolePoints[ROLES.RAJA], DEFAULT_ROLE_POINTS[ROLES.RAJA], 'out of range is ignored');
  assert.equal(settings.rolePoints[ROLES.RANI], DEFAULT_ROLE_POINTS[ROLES.RANI]);
  assert.equal(settings.rolePoints[ROLES.MANTRI], 601);
  // §1: the Kallan is not a host-priced rank — any value submitted is pinned back to 0.
  assert.equal(settings.rolePoints[ROLES.KALLAN], 0, 'a typed-in thief price never survives sanitising');
  assert.equal(sanitizeRolePoints({ [ROLES.KALLAN]: 5000 })[ROLES.KALLAN], 0);
  assert.equal(sanitizeRolePoints({ [ROLES.KALLAN]: 99999 })[ROLES.KALLAN], 0);
  assert.equal(sanitizeRolePoints({ [ROLES.SPY]: 700 })[ROLES.SPY], 700);
  assert.equal(sanitizeRolePoints({ [ROLES.POLICE]: 350 })[ROLES.POLICE], 350, 'Police stays priceable');
  assert.deepEqual(
    Object.keys(sanitizePhaseTimers({})).sort(),
    Object.keys(PHASE_TIMER_LIMITS).sort()
  );
  assert.deepEqual(Object.keys(sanitizeRolePoints({})).sort(), [...ROLE_IDS].sort());
  assert.equal(TIMER_WARNING_SECONDS, 10);
  assert.equal(TIMER_CRITICAL_SECONDS, 5);
  // Shipped defaults: 45s per discovery pick, 60s for the Police's final call.
  assert.equal(PHASE_TIMER_LIMITS.discoverySeconds.default, 45);
  assert.equal(PHASE_TIMER_LIMITS.policeIdentifySeconds.default, 60);
  assert.equal(DEFAULT_SETTINGS.phaseTimers.discoverySeconds, 45);
  assert.equal(DEFAULT_SETTINGS.phaseTimers.policeIdentifySeconds, 60);
});

test('validateRoundCount supports 1 to 50 custom rounds', () => {
  for (const valid of [1, 3, 5, 10, 27, 50]) {
    const res = validateRoundCount(valid);
    assert.equal(res.ok, true);
    assert.equal(res.value, valid);
    assert.equal(sanitizeSettings({ totalRounds: valid }).totalRounds, valid);
  }
  for (const invalid of [0, -2, 51, 100, 3.5, '', null, undefined, 'abc']) {
    assert.equal(validateRoundCount(invalid).ok, false);
  }
  assert.equal(sanitizeSettings({ totalRounds: 51 }).totalRounds, DEFAULT_SETTINGS.totalRounds);
});
