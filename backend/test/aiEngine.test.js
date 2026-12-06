import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseMantriGuess,
  chooseMantriInspectTarget,
  choosePoliceTarget,
  createBotPlayers,
} from '../src/game/aiEngine.js';
import {
  acknowledgeRaja,
  advanceToMantriGuess,
  advanceToPoliceIdentify,
  advanceToRajaReveal,
  createNewRound,
  performMantriAction,
  performPoliceAction,
} from '../src/game/gameEngine.js';
import { DEFAULT_SETTINGS, ROLES } from '../src/game/constants.js';

test('createBotPlayers produces distinct bots up to 10 players', () => {
  const bots = createBotPlayers(9, 'hard', ['Host'], ['crown']);
  assert.equal(bots.length, 9);
  const names = new Set(bots.map((b) => b.name));
  assert.equal(names.size, 9);
  assert.ok(bots.every((b) => b.isBot && b.ready));
});

test('AI strategies always pick legal targets across difficulties', () => {
  for (const count of [4, 6, 8, 10]) {
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const human = { id: 'human-1', name: 'Human', avatar: 'crown', isBot: false, ready: true };
      const bots = createBotPlayers(count - 1, difficulty, ['Human'], ['crown']);
      const players = [human, ...bots];
      const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
      advanceToRajaReveal(rs);
      acknowledgeRaja(rs, rs.rajaId, 'Raja', DEFAULT_SETTINGS);

      const room = {
        code: 'AITEST',
        mode: 'ai',
        difficulty,
        players,
        scores: Object.fromEntries(players.map((p) => [p.id, 0])),
        roundState: rs,
        roundHistory: [],
      };

      const mantriTarget = chooseMantriInspectTarget(room, players[0]);
      if (count >= 5) {
        assert.ok(mantriTarget);
        assert.notEqual(mantriTarget, rs.rajaId);
        assert.notEqual(mantriTarget, rs.mantriId);
      }
      performMantriAction(rs, players, rs.mantriId, mantriTarget);

      advanceToPoliceIdentify(rs, DEFAULT_SETTINGS);
      const policeTarget = choosePoliceTarget(room, players[0]);
      assert.ok(policeTarget);
      assert.notEqual(policeTarget, rs.rajaId);
      assert.notEqual(policeTarget, rs.policeId);
      performPoliceAction(rs, players, rs.policeId, policeTarget);

      advanceToMantriGuess(rs, DEFAULT_SETTINGS);
      const guess = chooseMantriGuess(room, players[0]);
      assert.ok(guess);
      assert.notEqual(guess, rs.rajaId);
      assert.notEqual(guess, rs.mantriId);
    }
  }
});

test('Hard AI Mantri deduces Kallan deterministically when Police Warrant + Inspection intersect', () => {
  const human = { id: 'human-1', name: 'Human', avatar: 'crown', isBot: false, ready: true };
  const bots = createBotPlayers(5, 'hard', ['Human'], ['crown']);
  const players = [human, ...bots];

  let intersections = 0;

  for (let attempt = 0; attempt < 120; attempt += 1) {
    const rs = createNewRound(players, 1, DEFAULT_SETTINGS);
    advanceToRajaReveal(rs);
    acknowledgeRaja(rs, rs.rajaId, 'Raja', DEFAULT_SETTINGS);

    // Court action first: the Mantri questions one citizen and learns they are innocent.
    const praja = players.find((p) => rs.rolesByPlayerId[p.id] === ROLES.PRAJA);
    if (!praja) continue;
    assert.equal(performMantriAction(rs, players, rs.mantriId, praja.id).ok, true);

    // Police identification names the Kallan -> 2-suspect WARRANT [kallanId, random decoy]
    advanceToPoliceIdentify(rs, DEFAULT_SETTINGS);
    performPoliceAction(rs, players, rs.policeId, rs.kallanId);
    const warrant = rs.policeAction.publicClue;
    assert.equal(warrant.type, 'WARRANT');

    // The deduction is only certain when the warrant re-names the cleared citizen:
    // that name cannot be the Police (never flags self), so the other must be the Kallan.
    const decoy = warrant.suspectIds.find((id) => id !== rs.kallanId);
    if (decoy !== praja.id) continue;
    intersections += 1;

    advanceToMantriGuess(rs, DEFAULT_SETTINGS);
    const room = {
      difficulty: 'hard',
      players,
      scores: {},
      roundState: rs,
      roundHistory: [],
    };
    assert.equal(chooseMantriGuess(room, players[0]), rs.kallanId);
  }

  assert.ok(intersections > 0, 'warrant should overlap the inspected citizen sometimes');
});
