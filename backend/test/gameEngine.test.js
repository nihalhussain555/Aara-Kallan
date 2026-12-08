import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeRaja,
  advanceToMantriGuess,
  advanceToPoliceIdentify,
  advanceToRajaReveal,
  buildRoleDeck,
  createNewRound,
  expirePoliceIdentification,
  markRoleRevealed,
  pendingRoleReveals,
  performMantriAction,
  projectRoomForPlayer,
  sanitizePhaseTimers,
  sanitizeSettings,
  submitMantriGuess,
  submitPoliceIdentification,
  validateRoundCount,
} from '../src/game/gameEngine.js';
import {
  DEFAULT_SETTINGS,
  GAME_PHASES,
  PHASE_TIMER_LIMITS,
  ROLES,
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

/** Deals a round and runs it forward to the Police identification turn. */
function toPoliceIdentify(players, settings = DEFAULT_SETTINGS) {
  const rs = createNewRound(players, 1, settings);
  advanceToRajaReveal(rs, settings);
  const nonRaja = players.find((p) => p.id !== rs.rajaId);
  assert.equal(acknowledgeRaja(rs, nonRaja.id, nonRaja.name, settings).ok, false);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', settings);
  performMantriAction(rs, players, rs.mantriId, null);
  advanceToPoliceIdentify(rs, settings);
  assert.equal(rs.phase, GAME_PHASES.POLICE_IDENTIFY);
  return rs;
}

test('buildRoleDeck produces balanced roles for 4, 6, 8, and 10 players', () => {
  for (const count of [4, 6, 8, 10]) {
    const deck = buildRoleDeck(count);
    assert.equal(deck.length, count);
    assert.equal(deck.filter((r) => r === ROLES.RAJA).length, 1);
    assert.equal(deck.filter((r) => r === ROLES.MANTRI).length, 1);
    assert.equal(deck.filter((r) => r === ROLES.POLICE).length, 1);
    assert.equal(deck.filter((r) => r === ROLES.KALLAN).length, 1);
    assert.equal(deck.filter((r) => r === ROLES.PRAJA).length, count - 4);
  }
});

test('projectRoomForPlayer hides other secret roles before reveal phase', () => {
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
    roundState: rs,
    roundHistory: [],
  };

  // During ROLE_ASSIGNMENT, only viewer's own role is visible
  const viewDeal = projectRoomForPlayer(room, players[0].id);
  for (const p of viewDeal.players) {
    if (p.id === players[0].id) {
      assert.equal(p.role, rs.rolesByPlayerId[players[0].id]);
    } else {
      assert.equal(p.role, null);
    }
  }

  // During RAJA_REVEAL, Raja becomes visible, others remain null
  advanceToRajaReveal(rs, DEFAULT_SETTINGS);
  const viewerNonRaja = players.find((p) => p.id !== rs.rajaId);
  const viewRaja = projectRoomForPlayer(room, viewerNonRaja.id);
  for (const p of viewRaja.players) {
    if (p.id === viewerNonRaja.id) {
      assert.equal(p.role, rs.rolesByPlayerId[viewerNonRaja.id]);
    } else if (p.id === rs.rajaId) {
      assert.equal(p.role, ROLES.RAJA);
    } else {
      assert.equal(p.role, null);
    }
  }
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
    roundState: rs,
    roundHistory: [],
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

  players.forEach((p) => markRoleRevealed(rs, p.id));
  assert.equal(pendingRoleReveals(rs, players).length, 0);
});

test('only the Police can identify, and self/Raja targets are rejected', () => {
  const players = makePlayers(4);
  const rs = toPoliceIdentify(players);

  // The Raja, the Mantri and a Praja all lack authority here.
  assert.equal(submitPoliceIdentification(rs, players, rs.rajaId, rs.kallanId, DEFAULT_SETTINGS).ok, false);
  assert.equal(
    submitPoliceIdentification(rs, players, rs.mantriId, rs.kallanId, DEFAULT_SETTINGS).ok,
    false
  );
  // Not in the room at all.
  assert.equal(
    submitPoliceIdentification(rs, players, rs.policeId, 'ghost-player', DEFAULT_SETTINGS).ok,
    false
  );
  // Police cannot name themselves or the Raja.
  assert.equal(
    submitPoliceIdentification(rs, players, rs.policeId, rs.policeId, DEFAULT_SETTINGS).ok,
    false
  );
  assert.equal(
    submitPoliceIdentification(rs, players, rs.policeId, rs.rajaId, DEFAULT_SETTINGS).ok,
    false
  );
  assert.equal(rs.identification, null);
});

test('a correct Police identification ends the round and scores the court', () => {
  const players = makePlayers(4);
  const rs = toPoliceIdentify(players);

  const res = submitPoliceIdentification(rs, players, rs.policeId, rs.kallanId, DEFAULT_SETTINGS);
  assert.equal(res.ok, true);
  assert.equal(res.correct, true);
  assert.equal(res.endsRound, true);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.deepEqual(rs.resolution, { caught: true, by: 'POLICE', at: rs.resolution.at });

  // No Mantri accusation is taken once the Police has closed the case.
  advanceToMantriGuess(rs, DEFAULT_SETTINGS);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);

  const scores = rs.roundScores;
  assert.equal(scores[rs.rajaId].totalPoints, 1000);
  assert.equal(scores[rs.policeId].totalPoints, 600); // policeCatch 500 + patrol bonus 100
  assert.equal(scores[rs.mantriId].totalPoints, 400); // mantriAssist, never got the turn
  assert.equal(scores[rs.kallanId].totalPoints, 0);

  // Duplicate identification is rejected even after the round resolved.
  assert.equal(
    submitPoliceIdentification(rs, players, rs.policeId, rs.kallanId, DEFAULT_SETTINGS).ok,
    false
  );
});

test('a wrong Police identification ends the round — the Police gets one chance', () => {
  const players = makePlayers(6);
  const rs = toPoliceIdentify(players);
  const praja = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA);

  const res = submitPoliceIdentification(rs, players, rs.policeId, praja.id, DEFAULT_SETTINGS);
  assert.equal(res.ok, true);
  assert.equal(res.correct, false);
  assert.equal(res.endsRound, true);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.deepEqual(rs.resolution, { caught: false, by: 'POLICE', at: rs.resolution.at });
  assert.equal(rs.policeAction.publicClue.type, 'CLEARED');
  assert.deepEqual(rs.policeAction.publicClue.suspectIds, [praja.id]);

  // The round is closed: no second identification, and the Mantri gets no accusation.
  assert.equal(
    submitPoliceIdentification(rs, players, rs.policeId, rs.kallanId, DEFAULT_SETTINGS).ok,
    false
  );
  assert.equal(advanceToMantriGuess(rs, DEFAULT_SETTINGS).changed, false);

  const scores = rs.roundScores;
  assert.equal(scores[rs.rajaId].totalPoints, 1000);
  assert.equal(scores[rs.kallanId].totalPoints, 800); // escaped with the reward
  assert.equal(scores[rs.policeId].totalPoints, 250); // policeMiss, no hit bonus
  assert.equal(scores[rs.mantriId].totalPoints, 0); // never reached the accusation stage
  const otherPraja = players.find(
    (p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA && p.id !== praja.id
  );
  assert.equal(scores[otherPraja.id].totalPoints, 200);
});

test('Kallan steals points when the Mantri guesses wrong', () => {
  const players = makePlayers(6);
  const rs = toPoliceIdentify(players);
  const praja = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA);
  // The Mantri only accuses when the Police let their window expire unused.
  expirePoliceIdentification(rs);
  advanceToMantriGuess(rs, DEFAULT_SETTINGS);

  const target = praja.id;
  const wrongRes = submitMantriGuess(rs, players, rs.mantriId, target, DEFAULT_SETTINGS);
  assert.equal(wrongRes.ok, true);
  assert.equal(wrongRes.correct, false);
  assert.equal(wrongRes.roundScores[rs.mantriId].totalPoints, 0);
  assert.equal(wrongRes.roundScores[rs.kallanId].totalPoints, 800);
});

test('identification and accusation are rejected once the phase deadline passes', () => {
  const players = makePlayers(4);
  const rs = toPoliceIdentify(players);

  rs.phaseDeadline = Date.now() - 1;
  const late = submitPoliceIdentification(rs, players, rs.policeId, rs.kallanId, DEFAULT_SETTINGS);
  assert.equal(late.ok, false);
  assert.equal(late.expired, true);
  assert.equal(rs.identification, null);

  expirePoliceIdentification(rs);
  assert.equal(rs.identification.correct, false);
  assert.equal(rs.identification.expired, true);

  advanceToMantriGuess(rs, DEFAULT_SETTINGS);
  rs.phaseDeadline = Date.now() - 1;
  const lateGuess = submitMantriGuess(rs, players, rs.mantriId, rs.kallanId, DEFAULT_SETTINGS);
  assert.equal(lateGuess.ok, false);
  assert.equal(lateGuess.expired, true);
});

test('sanitizeSettings clamps phase timers and keeps legacy aliases in sync', () => {
  const settings = sanitizeSettings({
    totalRounds: 3,
    phaseTimers: {
      courtActionSeconds: 999,
      policeIdentifySeconds: 40,
      mantriGuessSeconds: -5,
    },
  });

  assert.equal(settings.phaseTimers.courtActionSeconds, PHASE_TIMER_LIMITS.courtActionSeconds.max);
  assert.equal(settings.phaseTimers.policeIdentifySeconds, 40);
  assert.equal(settings.phaseTimers.mantriGuessSeconds, PHASE_TIMER_LIMITS.mantriGuessSeconds.min);
  assert.equal(settings.actionTimerSeconds, settings.phaseTimers.courtActionSeconds);
  assert.equal(settings.turnTimerSeconds, settings.phaseTimers.mantriGuessSeconds);

  // Legacy-only payloads still configure the matching phase timer.
  const legacy = sanitizeSettings({ turnTimerSeconds: 45, actionTimerSeconds: 20 });
  assert.equal(legacy.phaseTimers.mantriGuessSeconds, 45);
  assert.equal(legacy.phaseTimers.courtActionSeconds, 20);

  assert.deepEqual(
    Object.keys(sanitizePhaseTimers({})).sort(),
    Object.keys(PHASE_TIMER_LIMITS).sort()
  );
  assert.equal(
    sanitizeSettings({}).phaseTimers.roleAssignmentSeconds,
    PHASE_TIMER_LIMITS.roleAssignmentSeconds.default
  );
  assert.equal(TIMER_WARNING_SECONDS, 10);
});

test('validateRoundCount and sanitizeSettings support 1 to 50 custom rounds', () => {
  for (const valid of [1, 3, 5, 10, 27, 50]) {
    const res = validateRoundCount(valid);
    assert.equal(res.ok, true);
    assert.equal(res.value, valid);
    assert.equal(sanitizeSettings({ totalRounds: valid }).totalRounds, valid);
  }

  for (const invalid of [0, -2, 51, 100, 3.5, '', null, undefined, 'abc']) {
    const res = validateRoundCount(invalid);
    assert.equal(res.ok, false);
  }

  assert.equal(sanitizeSettings({ totalRounds: 51 }).totalRounds, DEFAULT_SETTINGS.totalRounds);
  assert.equal(sanitizeSettings({ totalRounds: 0 }).totalRounds, DEFAULT_SETTINGS.totalRounds);
});
