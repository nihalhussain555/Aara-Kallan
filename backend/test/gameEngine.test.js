import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeRaja,
  advanceToMantriGuess,
  advanceToRajaReveal,
  buildRoleDeck,
  createNewRound,
  performMantriAction,
  performPoliceAction,
  projectRoomForPlayer,
  sanitizeSettings,
  submitMantriGuess,
  validateRoundCount,
} from '../src/game/gameEngine.js';
import { DEFAULT_SETTINGS, GAME_PHASES, ROLES } from '../src/game/constants.js';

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
  advanceToRajaReveal(rs);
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

test('turn validation, police patrol bonus, and Mantri catch/miss scoring work accurately', () => {
  const players = makePlayers(4);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
  advanceToRajaReveal(rs);

  // Non-Raja cannot summon court
  const nonRaja = players.find((p) => p.id !== rs.rajaId);
  const badAck = acknowledgeRaja(rs, nonRaja.id, nonRaja.name, DEFAULT_SETTINGS);
  assert.equal(badAck.ok, false);

  // Raja summons court
  const raja = players.find((p) => p.id === rs.rajaId);
  const goodAck = acknowledgeRaja(rs, raja.id, raja.name, DEFAULT_SETTINGS);
  assert.equal(goodAck.ok, true);
  assert.equal(rs.phase, GAME_PHASES.COURT_ACTION);

  // Police cannot inspect self or Raja
  assert.equal(performPoliceAction(rs, players, rs.policeId, rs.policeId).ok, false);
  assert.equal(performPoliceAction(rs, players, rs.policeId, rs.rajaId).ok, false);

  // Police inspects Kallan -> gets Patrol Bonus
  const policeRes = performPoliceAction(rs, players, rs.policeId, rs.kallanId);
  assert.equal(policeRes.ok, true);
  assert.equal(policeRes.isKallan, true);

  // Mantri completes action
  assert.equal(performMantriAction(rs, players, rs.mantriId, null).ok, true);
  advanceToMantriGuess(rs, DEFAULT_SETTINGS);

  // Non-Mantri cannot guess
  assert.equal(
    submitMantriGuess(rs, players, rs.policeId, rs.kallanId, DEFAULT_SETTINGS).ok,
    false
  );

  // Mantri guesses Kallan correctly
  const guessRes = submitMantriGuess(rs, players, rs.mantriId, rs.kallanId, DEFAULT_SETTINGS);
  assert.equal(guessRes.ok, true);
  assert.equal(guessRes.correct, true);
  assert.equal(guessRes.roundScores[rs.rajaId].totalPoints, 1000);
  assert.equal(guessRes.roundScores[rs.mantriId].totalPoints, 800);
  assert.equal(guessRes.roundScores[rs.policeId].totalPoints, 600); // 500 + 100 patrol bonus
  assert.equal(guessRes.roundScores[rs.kallanId].totalPoints, 0);

  // Duplicate guess rejected
  assert.equal(
    submitMantriGuess(rs, players, rs.mantriId, rs.kallanId, DEFAULT_SETTINGS).ok,
    false
  );
});

test('Kallan steals points when Mantri guesses wrong', () => {
  const players = makePlayers(6);
  const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
  advanceToRajaReveal(rs);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', DEFAULT_SETTINGS);
  const praja = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA);
  performPoliceAction(rs, players, rs.policeId, praja.id);
  performMantriAction(rs, players, rs.mantriId, praja.id);
  advanceToMantriGuess(rs, DEFAULT_SETTINGS);

  const wrongRes = submitMantriGuess(rs, players, rs.mantriId, praja.id, DEFAULT_SETTINGS);
  assert.equal(wrongRes.ok, true);
  assert.equal(wrongRes.correct, false);
  assert.equal(wrongRes.roundScores[rs.mantriId].totalPoints, 0);
  assert.equal(wrongRes.roundScores[rs.kallanId].totalPoints, 800);
  assert.equal(wrongRes.roundScores[praja.id].totalPoints, 200);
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
