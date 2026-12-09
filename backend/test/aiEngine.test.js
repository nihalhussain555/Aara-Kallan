import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseDiscoveryTarget,
  createBotPlayers,
  getBotDelayMs,
  getBotQuip,
  getChooserQuipKey,
} from '../src/game/aiEngine.js';
import {
  acknowledgeRaja,
  advanceToRajaReveal,
  getDiscoveryCandidateIds,
  markRoleRevealed,
  createNewRound,
  submitDiscoveryPick,
} from '../src/game/gameEngine.js';
import { AI_BOT_PROFILES, DEFAULT_SETTINGS, GAME_PHASES, ROLES } from '../src/game/constants.js';

function humans(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `h-${i + 1}`,
    name: `Human ${i + 1}`,
    avatar: 'crown',
    isBot: false,
    ready: true,
    connected: true,
  }));
}

/** A court of bots only, which is what a solo AI match actually deals with. */
function botCourt(size, difficulty) {
  const players = humans(1).concat(
    createBotPlayers(size - 1, difficulty, ['Human 1'], ['crown'])
  );
  return {
    code: `AI${size}`,
    mode: 'ai',
    difficulty,
    players,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    customRoles: [],
    roundHistory: [],
  };
}

/** Deals a round, opens every chit and puts the crown on the first rung. */
function openRound(room, settings = DEFAULT_SETTINGS) {
  const rs = createNewRound(room.players, 1, settings);
  room.players.forEach((p) => markRoleRevealed(rs, p.id));
  advanceToRajaReveal(rs, settings);
  acknowledgeRaja(rs, rs.rajaId, 'Raja', settings, room.players);
  room.roundState = rs;
  return rs;
}

test('createBotPlayers produces distinct bots up to 10 players', () => {
  const small = createBotPlayers(4, 'hard', ['Host'], ['crown']);
  assert.equal(small.length, 4);
  assert.ok(small.every((b) => b.isBot && b.ready && b.reconnectToken === null));
  assert.ok(small.every((b) => b.avatar !== 'crown'), 'a reserved avatar is avoided');

  // Nine seats outrun the roster once a profile is reserved, so the pool deliberately
  // falls back to every profile rather than handing out duplicates.
  const bots = createBotPlayers(9, 'hard', ['Host'], ['crown']);
  assert.equal(bots.length, 9);
  assert.equal(new Set(bots.map((b) => b.name)).size, 9);
  assert.equal(new Set(bots.map((b) => b.id)).size, 9);
});

test('every bot profile carries a line for each rung of the ladder', () => {
  for (const profile of AI_BOT_PROFILES) {
    for (const key of ['raja', 'rani', 'mantri', 'police', 'caught', 'escaped', 'alibi']) {
      assert.ok(profile.quips[key], `${profile.name} is missing the "${key}" quip`);
    }
  }
  assert.equal(getChooserQuipKey(ROLES.RANI), 'rani');
  assert.equal(getChooserQuipKey(ROLES.RAJA), 'raja');
  assert.equal(getChooserQuipKey(ROLES.POLICE), 'police');
  assert.equal(getChooserQuipKey('cr-a'), 'alibi');
  const bot = createBotPlayers(1, 'easy')[0];
  assert.equal(getBotQuip(bot, 'rani'), bot.quips.rani);
  assert.equal(getBotQuip(bot, 'nothing'), null);
});

test('chooseDiscoveryTarget only ever names a legal, still-seated seat', () => {
  for (const size of [4, 6, 8, 10]) {
    for (const difficulty of ['easy', 'medium', 'hard']) {
      const room = botCourt(size, difficulty);
      const rs = openRound(room);
      let guard = 0;
      while (!rs.discovery.complete && guard < 40) {
        guard += 1;
        rs.discovery.lockedUntil = 0;
        const chooserId = rs.discovery.chooserId;
        const chooser = room.players.find((p) => p.id === chooserId);
        const candidates = getDiscoveryCandidateIds(rs, room.players);
        if (candidates.length === 0) break;

        for (let trial = 0; trial < 25; trial += 1) {
          const target = chooseDiscoveryTarget(room, chooser);
          assert.ok(target, 'a bot must always be able to name a seat');
          assert.ok(candidates.includes(target), 'the seat must be sealed and offered');
          assert.notEqual(target, chooserId, 'a bot never searches its own chit');
          assert.equal(rs.discovery.revealedIds.includes(target), false);
        }

        const res = submitDiscoveryPick(
          rs,
          room.players,
          chooserId,
          chooseDiscoveryTarget(room, chooser),
          DEFAULT_SETTINGS
        );
        assert.equal(res.ok, true, JSON.stringify(res));
      }
      assert.equal(rs.discovery.complete, true, `the ${size}-seat ${difficulty} match finished`);
    }
  }
});

test('AI cannot cheat: on the first rung a bot finds the Rani about as often as chance', () => {
  const sizes = [6, 8, 10];
  for (const difficulty of ['easy', 'medium', 'hard']) {
    let hits = 0;
    let trials = 0;
    for (let i = 0; i < 120; i += 1) {
      const size = sizes[i % sizes.length];
      const room = botCourt(size, difficulty);
      const rs = openRound(room);
      const chooser = room.players.find((p) => p.id === rs.rajaId);
      const target = chooseDiscoveryTarget(room, chooser);
      // Nothing is public yet except the Raja's own seat, so no bot can know the Rani.
      assert.ok(getDiscoveryCandidateIds(rs, room.players).includes(target));
      trials += 1;
      if (rs.rolesByPlayerId[target] === ROLES.RANI) hits += 1;
    }
    const rate = hits / trials;
    // Chance is roughly 1/(size-1) ≈ 0.12–0.2 across those courts. A cheating bot would
    // sit near 1.0, and a broken one at 0.0.
    assert.ok(rate > 0.02 && rate < 0.6, `Rani hit rate ${rate.toFixed(3)} is not chance-like`);
  }
});

test('a full bot-driven match resolves the ladder and scores exactly one award per rung', () => {
  const room = botCourt(8, 'hard');
  const rs = openRound(room);
  let guard = 0;
  while (!rs.discovery.complete && guard < 60) {
    guard += 1;
    rs.discovery.lockedUntil = 0;
    const chooser = room.players.find((p) => p.id === rs.discovery.chooserId);
    const target = chooseDiscoveryTarget(room, chooser);
    if (!target) break;
    const res = submitDiscoveryPick(rs, room.players, chooser.id, target, DEFAULT_SETTINGS);
    assert.equal(res.ok, true, JSON.stringify(res));
    if (res.correct) {
      // The discoverer is paid their own rank, and only once per rung.
      assert.equal(rs.scoreLedger.filter((e) => e.stepIndex === res.rung).length, 1);
    } else {
      assert.equal(res.award, null);
    }
  }
  assert.equal(rs.discovery.complete, true);
  assert.equal(rs.phase, GAME_PHASES.REVEAL_ROLES);
  assert.ok(rs.roundScores);
  const keys = rs.scoreLedger.map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, 'no duplicated awards across the whole ladder');
  const total = Object.values(rs.roundScores).reduce((sum, s) => sum + s.totalPoints, 0);
  assert.equal(
    total,
    rs.scoreLedger.reduce((sum, e) => sum + e.amount, 0),
    'the ledger is the only source of points'
  );
});

test('getBotDelayMs stays inside its window and speeds up with difficulty', () => {
  for (let i = 0; i < 200; i += 1) {
    const ms = getBotDelayMs('medium', 400, 900);
    assert.ok(ms >= 0 && ms <= 900 * 1.5, `delay ${ms} escaped the window`);
  }
  const easy = Array.from({ length: 300 }, () => getBotDelayMs('easy', 1000, 2000));
  const hard = Array.from({ length: 300 }, () => getBotDelayMs('hard', 1000, 2000));
  const avg = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(avg(hard) < avg(easy), 'harder bots act faster');
  assert.ok(Math.max(...hard) < 2000 * 1.0, 'delays never exceed the top of the window');
});
