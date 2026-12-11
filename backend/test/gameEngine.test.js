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
  roleMetaFor,
  sanitizePhaseTimers,
  sanitizeRolePoints,
  sanitizeSettings,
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

test('buildRoleDeck keeps one sealed citizen so the ladder is never a forced pick', () => {
  for (const count of [4, 5, 6, 8, 10]) {
    const deck = buildRoleDeck(count);
    assert.equal(deck.length, count);
    for (const role of [ROLES.RAJA, ROLES.RANI, ROLES.POLICE, ROLES.KALLAN]) {
      assert.equal(deck.filter((r) => r === role).length, 1, `${role} deals exactly once`);
    }
    // The traditional deck tops out at five rungs; every seat above that is a sealed
    // citizen, so a court of five or more always leaves the Police a real choice.
    const rungs = count >= 6 ? 5 : 4;
    assert.equal(deck.filter((r) => r === ROLES.MANTRI).length, count >= 6 ? 1 : 0);
    const prajas = deck.filter((r) => r === ROLES.PRAJA).length;
    assert.equal(prajas, count - rungs);
    assert.equal(prajas >= 1 || count === 4, true, 'the court always holds a sealed decoy');
    const ladder = buildDiscoverySequence(deck, []);
    assert.equal(ladder.ok, true);
    assert.equal(ladder.sequence.length, rungs);
    assert.equal(ladder.sequence[0], ROLES.RAJA);
    assert.equal(ladder.sequence[ladder.sequence.length - 1], ROLES.KALLAN);
    assert.equal(ladder.sequence[ladder.sequence.length - 2], ROLES.POLICE);
    assert.equal(ladder.sequence.length + prajas, count, 'every seat is either a rung or a decoy');
  }

  // Host roles fill the middle rungs in authored order, ahead of the Mantri.
  const custom = [
    { id: 'cr-a', name: 'Amachan', points: 300 },
    { id: 'cr-b', name: 'Yuvraj', points: 150 },
  ];
  const deck8 = buildRoleDeck(8, custom);
  assert.equal(deck8.filter((r) => r === 'cr-a').length, 1);
  assert.equal(deck8.filter((r) => r === 'cr-b').length, 1);
  assert.equal(deck8.filter((r) => r === ROLES.MANTRI).length, 1);
  assert.equal(deck8.filter((r) => r === ROLES.PRAJA).length, 1);
  assert.deepEqual(buildDiscoverySequence(deck8, custom).sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    'cr-a',
    'cr-b',
    ROLES.MANTRI,
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);
});

test('validateRoleHierarchy refuses a court the engine could not deal', () => {
  assert.equal(validateRoleHierarchy(4).ok, true);
  assert.equal(validateRoleHierarchy(3).ok, false);
  assert.equal(validateRoleHierarchy(11).ok, false);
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

  // Found seats become public, and the reveal phase opens everything. A discovery exchanges
  // the two chits, so the finder is now the publicly-known Rani and the seat that was found
  // carries the crown.
  settle(rs);
  const crownSeat = rs.rajaId;
  const rani = seatHolding(rs, ROLES.RANI);
  submitDiscoveryPick(rs, players, crownSeat, rani, DEFAULT_SETTINGS);
  const afterFind = projectRoomForPlayer(room, viewer.id);
  assert.deepEqual(afterFind.roundState.discovery.revealedIds.slice().sort(), [crownSeat, rani].sort());
  assert.equal(afterFind.players.find((p) => p.id === rani).role, ROLES.RAJA);
  assert.equal(afterFind.players.find((p) => p.id === crownSeat).role, ROLES.RANI);
  assert.equal(rs.rajaId, rani, 'the Raja chit travelled to the seat that was found');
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
test('TEST 1: a correct pick reveals the rank, pays the finder their own role and keeps them hunting', () => {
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

  // §2: the finder becomes the holder of the rank they uncovered, so exactly the two chits
  // trade and no seat beside them moves.
  assert.equal(movedChits(rs, before).length, 2, 'only the chooser and the found seat change hands');
  assert.equal(rs.rolesByPlayerId[crownSeat], ROLES.RANI);
  assert.equal(rs.rolesByPlayerId[raniSeat], ROLES.RAJA);
  assert.equal(rs.raniId, crownSeat, 'the Rani chit now sits on the seat that found her');
  assert.equal(rs.rajaId, raniSeat, 'the crown travels to the seat that was found');

  // §2/§4: the discovery pays the rank the chooser was holding, to the chooser.
  assert.equal(res.award.playerId, crownSeat);
  assert.equal(res.award.roleId, ROLES.RAJA);
  assert.equal(res.award.amount, pointsForRole(ROLES.RAJA, settings));
  assert.equal(res.award.amount, 1000);
  assert.deepEqual(ledgerKeys(rs), [`discover:1:${ROLES.RAJA}:${crownSeat}`]);

  // §2: the same seat carries the next rung, hunting the rank below the one it just found.
  assert.equal(res.nextChooserId, crownSeat);
  assert.equal(res.step.stepIndex, 2);
  assert.equal(rs.discovery.chooserId, crownSeat);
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
  assert.equal(awarded.length, rs.discovery.sequence.length - 1);
  assert.equal(new Set(awarded.map((e) => e.key)).size, awarded.length, 'no duplicate awards');
  assert.equal(
    rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN),
    false,
    '§4: the Kallan rung is never a payout'
  );
});

// --- BRIEF TEST 4: a correct pick steps down the host-authored ladder.
test('TEST 4: the finder keeps the turn and hunts the next highest configured role', () => {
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
    'cr-b',
    ROLES.MANTRI,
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
  assert.equal(rs.discovery.chooserId, crownSeat, 'the finder keeps the turn, they do not pass it on');
  assert.equal(rs.rolesByPlayerId[crownSeat], ROLES.RANI);
  assert.equal(
    rs.discovery.targetRole,
    'cr-a',
    'the next highest configured role is hunted, not a hardcoded Mantri'
  );
  assert.equal(rs.raniId, crownSeat);
  assert.equal(roleMetaFor(rs.discovery.targetRole, rs.customRoles).name, 'Amachan');

  // The second rung pays the rank the finder is now holding: the Rani price, to the same seat.
  settle(rs);
  const amachanSeat = seatHolding(rs, 'cr-a');
  const second = submitDiscoveryPick(rs, players, crownSeat, amachanSeat, settings);
  assert.equal(second.award.playerId, crownSeat);
  assert.equal(second.award.roleId, ROLES.RANI);
  assert.equal(second.award.amount, 800);
  assert.equal(rs.discovery.chooserId, crownSeat);
  assert.equal(rs.discovery.targetRole, 'cr-b');
  assert.equal(rs.rolesByPlayerId[crownSeat], 'cr-a');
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

// --- BRIEF TEST 5: the Police names the Kallan (scenario A).
test('TEST 5: naming the Kallan pays the Police, scores the thief nothing and ends the round at once', () => {
  // A host-priced Kallan must not survive sanitising: §4 pins the thief at zero.
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 900 },
  });
  assert.equal(settings.rolePoints[ROLES.KALLAN], 0);

  // Seven seats keeps two sealed citizens, which is what lets the patrol post a warrant.
  const { players, rs } = openCourt(7, settings);
  assert.deepEqual(rs.discovery.sequence, [
    ROLES.RAJA,
    ROLES.RANI,
    ROLES.MANTRI,
    ROLES.POLICE,
    ROLES.KALLAN,
  ]);
  const crownSeat = rs.rajaId;
  const policeSeat = toFinalRung(rs, players, settings);
  assert.equal(rs.phase, GAME_PHASES.POLICE_IDENTIFY);
  assert.equal(rs.discovery.chooserId, rs.policeId);
  assert.equal(rs.policeAction.publicClue.type, 'WARRANT');
  assert.equal(rs.policeAction.publicClue.suspectIds.length, 2);
  assert.ok(rs.policeAction.publicClue.suspectIds.includes(rs.kallanId));
  // Every rung above was banked by the one seat that kept the turn all the way down.
  assert.equal(policeSeat, crownSeat);
  assert.deepEqual(ledgerKeys(rs), [
    `discover:1:${ROLES.RAJA}:${crownSeat}`,
    `discover:2:${ROLES.RANI}:${crownSeat}`,
    `discover:3:${ROLES.MANTRI}:${crownSeat}`,
  ]);
  const before = holderByCard(rs);

  const res = submitDiscoveryPick(rs, players, policeSeat, rs.kallanId, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  assert.equal(res.endsRound, true);
  assert.equal(res.award.roleId, ROLES.POLICE);
  assert.equal(res.award.playerId, policeSeat);
  assert.equal(res.award.amount, pointsForRole(ROLES.POLICE, settings));
  // §3A: the catch is settled on the call itself — no exchange, no hand-off.
  assert.deepEqual(res.swaps, []);
  assert.equal(movedChits(rs, before).length, 0, 'the final call moves no chit');
  assert.equal(res.nextChooserId, undefined, 'the final call never passes the turn');
  assert.equal(rs.identification.correct, true);
  assert.equal(rs.identification.targetId, rs.kallanId);
  assert.equal(rs.resolution.caught, true);
  assert.equal(rs.resolution.by, 'POLICE');
  assert.equal(rs.discovery.complete, true);
  assert.equal(rs.discovery.lockedUntil, null);
  assert.equal(rs.discovery.chooserId, policeSeat);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0, '§4: the Kallan is never paid');
  assert.equal(rs.roundScores[rs.kallanId].bonusPoints, 0);
  assert.match(rs.roundScores[rs.kallanId].reason, /Caught red-handed/);
  assert.equal(rs.roundScores[policeSeat].totalPoints, 1000 + 800 + 600 + 400);

  // The search is over: no second selection, and no re-settlement of the round.
  assert.equal(submitDiscoveryPick(rs, players, policeSeat, rs.kallanId, settings).ok, false);
  expireDiscoveryStep(rs, players, settings);
  assert.equal(rs.discovery.complete, true);
  assert.deepEqual(ledgerKeys(rs).sort(), [
    `discover:1:${ROLES.RAJA}:${crownSeat}`,
    `discover:2:${ROLES.RANI}:${crownSeat}`,
    `discover:3:${ROLES.MANTRI}:${crownSeat}`,
    `discover:4:${ROLES.POLICE}:${crownSeat}`,
  ].sort());
  assert.equal(
    rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN),
    false,
    '§4: the Kallan rung is not a payout, in any direction'
  );
});

// --- BRIEF TEST 6: the Police names the wrong seat (scenario B).
test('TEST 6: a wrong final call ends the round with no exchange, no hand-off and no second pick', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 900 },
  });
  const { players, rs } = openCourt(6, settings);
  const policeSeat = toFinalRung(rs, players, settings);
  const thief = rs.kallanId;
  const before = holderByCard(rs);

  const wrong = wrongSeatFor(rs, players);
  assert.ok(wrong, 'the sealed citizen gives the Police a wrong seat to find');
  const res = submitDiscoveryPick(rs, players, policeSeat, wrong, settings);
  assert.equal(res.ok, true);
  assert.equal(res.correct, false);
  assert.equal(res.award, null, '§3B: an unsuccessful attempt never pays the Police');
  assert.equal(res.endsRound, true, '§3B: the miss settles the round immediately');
  assert.equal(res.nextChooserId, undefined);
  // No card exchange, no chooser transfer.
  assert.deepEqual(res.swaps, []);
  assert.deepEqual(movedChits(rs, before), [], 'no chit moves on the final call');
  assert.equal(rs.discovery.chooserId, policeSeat, 'the Police keeps their seat');
  assert.equal(rs.kallanId, thief, 'the Kallan chit never moved');
  assert.equal(rs.identification.correct, false);
  assert.equal(rs.identification.targetId, wrong);
  assert.equal(rs.resolution.caught, false);
  assert.equal(rs.resolution.by, 'POLICE');
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.equal(rs.roundScores[thief].totalPoints, 0, '§4: an escaped Kallan still scores nothing');
  assert.equal(rs.roundScores[thief].bonusPoints, 0);
  assert.match(rs.roundScores[thief].reason, /Never named/);
  // The final call itself pays nothing; the rungs already found stand.
  assert.equal(rs.scoreLedger.some((e) => e.stepIndex === 4), false);

  // §5: one settlement only. A second pick, then the watchdog, change nothing.
  settle(rs);
  const retry = submitDiscoveryPick(rs, players, policeSeat, thief, settings);
  assert.equal(retry.ok, false);
  assert.match(retry.error, /No one is searching/);
  expireDiscoveryStep(rs, players, settings);
  assert.equal(rs.resolution.caught, false);
  assert.equal(rs.scoreLedger.length, 3);
});

test('the final call is settled once, whichever way a long court lands it', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 750 },
  });
  for (let attempt = 0; attempt < 20; attempt += 1) {
    // Ten seats keeps several sealed decoys in play, so the Police can strike out.
    const { players, rs } = openCourt(10, settings);
    const policeSeat = toFinalRung(rs, players, settings);
    const thief = rs.kallanId;

    const wrong = wrongSeatFor(rs, players);
    assert.ok(wrong, `a 10-seat court offers the Police a wrong seat (${attempt})`);
    const res = submitDiscoveryPick(rs, players, policeSeat, wrong, settings);
    assert.equal(res.correct, false);
    assert.equal(res.award, null, 'a miss never pays the Police');
    assert.equal(rs.kallanId, thief, 'the Kallan chit is never drawn into an exchange');
    assert.equal(rs.discovery.complete, true, 'the first miss closes the ladder');
    assert.equal(rs.roundScores[thief].totalPoints, 0, '§4: the thief is priced at nothing');
    assert.equal(rs.scoreLedger.some((e) => e.roleId === ROLES.KALLAN), false);
    // Nothing after the call — not even the watchdog — can pay the rung a second time.
    settle(rs);
    assert.equal(submitDiscoveryPick(rs, players, thief, policeSeat, settings).ok, false);
    expireDiscoveryStep(rs, players, settings);
    assert.equal(rs.resolution.caught, false);
    assert.equal(rs.roundScores[thief].totalPoints, 0);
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
  assert.equal(res.award, null, 'an AI Police is not paid for a miss either');
  assert.equal(res.endsRound, true);
  assert.equal(botGame.rs.roundScores[botThief].totalPoints, 0);
  // Only the three rungs above the Police ever paid out; the missed final call pays nothing.
  assert.equal(botGame.rs.scoreLedger.filter((e) => e.kind === 'discover').length, 3);
});

test('an expired rung settles the round as an escape and pays the Kallan nothing', () => {
  const settings = sanitizeSettings({
    ...structuredClone(DEFAULT_SETTINGS),
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: 750 },
  });
  const { players, rs } = openCourt(6, settings);
  const hunter = rs.rajaId;
  // The Raja searches once, fails, and the clock runs out before the new chooser acts.
  const miss = submitDiscoveryPick(rs, players, hunter, wrongSeatFor(rs, players), settings);
  assert.equal(rs.scoreLedger.length, 0);
  assert.equal(rs.discovery.chooserId, miss.nextChooserId);

  const res = expireDiscoveryStep(rs, players, settings);
  assert.equal(res.ok, true);
  assert.equal(rs.discovery.complete, true);
  assert.equal(rs.discovery.lockedUntil, null);
  assert.equal(rs.resolution.caught, false);
  assert.equal(rs.resolution.by, 'DISCOVERY');
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.equal(rs.roundScores[rs.kallanId].totalPoints, 0);
  assert.equal(rs.roundScores[hunter].totalPoints, 0, 'an unfinished rung pays nobody');
  // Settling twice (a watchdog racing a late client action) cannot double-pay.
  const second = expireDiscoveryStep(rs, players, settings);
  assert.equal(second.ok, false);
  assert.equal(rs.scoreLedger.length, 0);

  // An expired final rung is the same story: the round closes unpaid.
  const late = openCourt(6, settings);
  const policeSeat = toFinalRung(late.rs, late.players, settings);
  const caught = expireDiscoveryStep(late.rs, late.players, settings);
  assert.equal(caught.ok, true);
  assert.equal(late.rs.identification.expired, true);
  assert.equal(late.rs.identification.policeId, policeSeat);
  assert.equal(late.rs.resolution.caught, false);
  assert.equal(late.rs.roundScores[late.rs.kallanId].totalPoints, 0);
  assert.equal(late.rs.scoreLedger.some((e) => e.stepIndex === 4), false);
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
  const history = [
    {
      roundNumber: 1,
      kallanId: players[0].id,
      caught: false,
      discovery: { steps: [{ chooserId: players[1].id, correct: true }], sequence: [ROLES.RAJA] },
      scores: {
        [players[0].id]: { role: ROLES.KALLAN, totalPoints: 800, basePoints: 0, bonusPoints: 800 },
        [players[1].id]: { role: ROLES.RAJA, totalPoints: 1000, basePoints: 1000, bonusPoints: 0 },
        [players[2].id]: { role: ROLES.RANI, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
        [players[3].id]: { role: ROLES.POLICE, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
      },
    },
    {
      roundNumber: 2,
      kallanId: players[2].id,
      caught: true,
      discovery: { steps: [{ chooserId: players[1].id, correct: false }], sequence: [ROLES.RAJA] },
      scores: {
        [players[0].id]: { role: ROLES.RAJA, totalPoints: 1000, basePoints: 1000, bonusPoints: 0 },
        [players[1].id]: { role: ROLES.RANI, totalPoints: 800, basePoints: 800, bonusPoints: 0 },
        [players[2].id]: { role: ROLES.KALLAN, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
        [players[3].id]: { role: ROLES.POLICE, totalPoints: 0, basePoints: 0, bonusPoints: 0 },
      },
    },
  ];
  const standings = computeStandings(players, history);
  const byId = Object.fromEntries(standings.map((row) => [row.playerId, row]));
  assert.equal(byId[players[0].id].totalScore, 1800);
  assert.equal(byId[players[1].id].totalScore, 1800, 'the escaping Kallan ties the Raja');
  // The leaderboard splits what the hunt paid from the thief's prize, even when both tie a total.
  assert.equal(byId[players[0].id].stats.discoveryPoints, 1000);
  assert.equal(byId[players[0].id].stats.prizePoints, 800);
  assert.equal(byId[players[1].id].stats.discoveryPoints, 1800);
  assert.equal(byId[players[1].id].stats.prizePoints, 0);
  assert.equal(
    byId[players[0].id].stats.discoveryPoints + byId[players[0].id].stats.prizePoints,
    byId[players[0].id].totalScore,
    'the split always adds back up to the total'
  );
  assert.equal(byId[players[2].id].totalScore, 0);
  assert.equal(standings[0].totalScore, 1800, 'standings sort highest first');
  assert.equal(standings[3].totalScore, 0);
  assert.equal(byId[players[1].id].stats.searchesMade, 2);
  assert.equal(byId[players[1].id].stats.correctSearches, 1);
  assert.equal(byId[players[1].id].stats.timesRaja, 1);
  assert.equal(byId[players[1].id].stats.timesRani, 1);
  assert.equal(byId[players[0].id].stats.kallanEscapes, 1);
  assert.equal(byId[players[0].id].stats.timesKallan, 1);
  assert.equal(standings.reduce((sum, row) => sum + row.totalScore, 0), 3600);
});

test('pointsForRole prices a host role by its own authored value', () => {
  const settings = settingsWith({
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.MANTRI]: 600 },
  });
  const custom = [{ id: 'cr-a', name: 'Amachan', points: 333 }];
  assert.equal(pointsForRole(ROLES.RAJA, settings, custom), 1000);
  assert.equal(pointsForRole('cr-a', settings, custom), 333);
  // A core rank outside the table falls back to the shipped default, never to a wild value.
  assert.equal(pointsForRole(ROLES.PRAJA, settings, custom), DEFAULT_ROLE_POINTS.PRAJA);
  assert.equal(pointsForRole(null, settings, custom), 0);
  assert.equal(pointsForRole('cr-missing', settings, custom), 0);
});

test('sanitizeSettings clamps phase timers and prices the Kallan at nothing', () => {
  const settings = sanitizeSettings({
    totalRounds: 3,
    phaseTimers: {
      roleAssignmentSeconds: 999,
      discoverySeconds: 40,
      policeIdentifySeconds: -5,
    },
    rolePoints: { RAJA: 99999, RANI: -4, MANTRI: 600.6, KALLAN: 250, PRAJA: 0 },
  });

  assert.equal(settings.phaseTimers.roleAssignmentSeconds, PHASE_TIMER_LIMITS.roleAssignmentSeconds.max);
  assert.equal(settings.phaseTimers.discoverySeconds, 40);
  assert.equal(settings.phaseTimers.policeIdentifySeconds, PHASE_TIMER_LIMITS.policeIdentifySeconds.min);
  assert.equal(settings.cardSwaps, undefined, 'the swap-count setting is gone with the scramble');
  assert.equal(settings.rolePoints[ROLES.RAJA], DEFAULT_ROLE_POINTS[ROLES.RAJA], 'out of range is ignored');
  assert.equal(settings.rolePoints[ROLES.RANI], DEFAULT_ROLE_POINTS[ROLES.RANI]);
  assert.equal(settings.rolePoints[ROLES.MANTRI], 601);
  // §4: no host table can price the thief.
  assert.equal(settings.rolePoints[ROLES.KALLAN], 0);
  assert.equal(sanitizeRolePoints({ [ROLES.KALLAN]: 5000 })[ROLES.KALLAN], 0);
  assert.deepEqual(
    Object.keys(sanitizePhaseTimers({})).sort(),
    Object.keys(PHASE_TIMER_LIMITS).sort()
  );
  assert.deepEqual(Object.keys(sanitizeRolePoints({})).sort(), [
    'KALLAN',
    'MANTRI',
    'POLICE',
    'PRAJA',
    'RAJA',
    'RANI',
  ]);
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
