import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createAppServer } from '../src/index.js';
import {
  DEFAULT_ROLE_POINTS,
  GAME_PHASES,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
  ROLES,
} from '../src/game/constants.js';

/** Short but valid server-side phase durations so a four-rung ladder never races a clock. */
const FAST_PHASE_TIMERS = {
  roleAssignmentSeconds: 8,
  rajaRevealSeconds: 4,
  discoverySeconds: 8,
  policeIdentifySeconds: 8,
  revealSeconds: 3,
  roundResultsSeconds: 3,
};

/** Roomier clocks for the long ladders, where a test drives many searches on one rung. */
const STEADY_PHASE_TIMERS = {
  roleAssignmentSeconds: 8,
  rajaRevealSeconds: 5,
  discoverySeconds: 22,
  policeIdentifySeconds: 22,
  revealSeconds: 3,
  roundResultsSeconds: 3,
};

/** Every real-time channel the game uses, so a test can read exactly what the court was shown. */
const NAMED_EVENTS = [
  'game_started',
  'round_started',
  'role_assignment',
  'role_revealed',
  'chooser_changed',
  'ai_turn_started',
  'selection_submitted',
  'selection_result',
  'card_swapped',
  'role_discovered',
  'score_updated',
  'reveal_roles',
  'game_completed',
];

const SETTLED_PHASES = [
  GAME_PHASES.REVEAL_ROLES,
  GAME_PHASES.ROUND_RESULTS,
  GAME_PHASES.GAME_OVER,
];

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });
}

function waitForEvent(socket, eventName, predicate = () => true, timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(eventName, handler);
      reject(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    function handler(data) {
      if (predicate(data)) {
        clearTimeout(timer);
        socket.off(eventName, handler);
        resolve(data);
      }
    }
    socket.on(eventName, handler);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Buffers every `room_state` a socket receives. The server emits state before it resolves
 * the ack that caused it, so tests read the buffered stream instead of racing the wire.
 */
function watchRoomStates(socket) {
  const states = [];
  socket.on('room_state', (room) => states.push(room));
  const findFrom = (predicate, fromIndex) => {
    for (let i = Math.max(0, fromIndex); i < states.length; i += 1) {
      if (predicate(states[i])) return states[i];
    }
    return null;
  };
  return {
    /** The most recent state this socket was sent. */
    last: () => states[states.length - 1] || null,
    /** Index to pass as `fromIndex` so a recurring state is not matched historically. */
    cursor: () => states.length,
    waitForState(predicate, timeoutMs = 12000, description = 'room_state', fromIndex = 0) {
      return new Promise((resolve, reject) => {
        const already = findFrom(predicate, fromIndex);
        if (already) {
          resolve(already);
          return;
        }
        const poll = setInterval(() => {
          const hit = findFrom(predicate, fromIndex);
          if (hit) {
            clearTimeout(timer);
            clearInterval(poll);
            resolve(hit);
          }
        }, 25);
        const timer = setTimeout(() => {
          clearInterval(poll);
          reject(new Error(`Timed out waiting for ${description}`));
        }, timeoutMs);
      });
    },
  };
}

/**
 * Buffers the named game events. A broadcast always precedes the ack that triggered it, so
 * reading from this log is the only race-free way to assert what every client was told.
 */
function watchEvents(socket) {
  const log = [];
  for (const name of NAMED_EVENTS) {
    socket.on(name, (payload) => log.push({ name, payload }));
  }
  const matches = (name, pred) =>
    log.filter((entry) => entry.name === name && (!pred || pred(entry.payload)));
  return {
    log,
    all: (name) => matches(name).map((entry) => entry.payload),
    count: (name, pred = null) => matches(name, pred).length,
    find(name, pred = null) {
      const hit = matches(name, pred)[0];
      return hit ? hit.payload : null;
    },
  };
}

/**
 * A real player scratches their chit during the deal phase, and the phase holds until
 * everyone has. Tests that are not about the scratch gate open their card the moment the
 * deal appears so rounds keep moving at their old pace.
 */
function autoScratch(socket) {
  let lastDeal = null;
  socket.on('room_state', (room) => {
    const rs = room?.roundState;
    if (!rs || rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) return;
    const key = `${room.code}:${rs.roundNumber}`;
    if (lastDeal === key) return;
    lastDeal = key;
    setTimeout(() => socket.emit('role_reveal', {}, () => {}), 60);
  });
}

async function startApp() {
  const app = createAppServer();
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${app.server.address().port}`,
    destroy() {
      for (const code of [...app.roomManager.rooms.keys()]) {
        app.roomManager.destroyRoom(code);
      }
      app.server.close();
    },
  };
}

/**
 * The court's own mirror of the deal: which role sits on which seat right now. It starts
 * from what each human was privately told and is folded forward by every swap the server
 * reports, so a test can drive the ladder using only the information real players hold.
 */
function makeCourt({ ids, sockets, tokens = [], watchers, logs }) {
  const court = {
    ids,
    sockets,
    tokens,
    watchers,
    logs,
    /** seat id -> role written on the chit currently sitting there. */
    roleAt: new Map(),

    resetMirror(assigned) {
      court.roleAt = new Map(ids.map((id, i) => [id, assigned[i]?.role ?? null]));
    },
    roleOf(seatId) {
      return court.roleAt.get(seatId) ?? null;
    },
    seatWithRole(role) {
      for (const [seat, value] of court.roleAt.entries()) {
        if (value === role) return seat;
      }
      return null;
    },
    /** Socket index of the seat holding `role` right now. */
    idxOf(role) {
      return court.ids.indexOf(court.seatWithRole(role));
    },
    /** Fold one accepted pick's swaps into the mirror, exactly as the server did. */
    applySwaps(swaps = []) {
      for (const swap of swaps) {
        const a = court.roleAt.has(swap.fromPlayerId) ? court.roleAt.get(swap.fromPlayerId) : undefined;
        const b = court.roleAt.has(swap.toPlayerId) ? court.roleAt.get(swap.toPlayerId) : undefined;
        if (a === undefined || b === undefined) {
          // A seat nobody was ever told about joined the hop, so the mirror goes blind here.
          court.roleAt.set(swap.fromPlayerId, null);
          court.roleAt.set(swap.toPlayerId, null);
          continue;
        }
        court.roleAt.set(swap.fromPlayerId, b);
        court.roleAt.set(swap.toPlayerId, a);
      }
    },
    board(idx = 0) {
      return court.watchers[idx].last()?.roundState || null;
    },
    rungState(idx = 0) {
      return court.board(idx)?.discovery || null;
    },
    /** Swaps a disconnected socket back in, with fresh watchers on the replacement. */
    adopt(idx, socket) {
      court.sockets[idx] = socket;
      court.watchers[idx] = watchRoomStates(socket);
      court.logs[idx] = watchEvents(socket);
    },
    close() {
      court.sockets.forEach((s) => s.disconnect());
    },
  };
  return court;
}

/**
 * A friends room of `count` human seats: connected, joined, ready, and dealt. `beforeStart`
 * runs in the lobby, which is where settings and custom roles still belong.
 */
async function friendsCourt(app, count, settings = {}, { autoOpen = true, beforeStart = null } = {}) {
  const sockets = Array.from({ length: count }, () =>
    ioc(app.url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchRoomStates(s));
  const logs = sockets.map((s) => watchEvents(s));
  if (autoOpen) sockets.forEach((s) => autoScratch(s));
  await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));

  const createRes = await emitAck(sockets[0], 'create_room', {
    playerName: 'Host',
    avatar: 'crown',
    mode: 'friends',
    settings,
  });
  assert.equal(createRes.ok, true, createRes.error);
  const ids = [createRes.playerId];
  const tokens = [createRes.reconnectToken];
  for (let i = 1; i < count; i += 1) {
    const joined = await emitAck(sockets[i], 'join_room', {
      roomCode: createRes.roomCode,
      playerName: `Guest${i}`,
      avatar: 'tiger',
    });
    assert.equal(joined.ok, true, joined.error);
    ids.push(joined.playerId);
    tokens.push(joined.reconnectToken);
    await emitAck(sockets[i], 'player_ready', { ready: true });
  }
  await emitAck(sockets[0], 'player_ready', { ready: true });
  if (beforeStart) await beforeStart({ sockets, watchers, logs, ids, code: createRes.roomCode });

  const roles = Promise.all(
    sockets.map((s) => waitForEvent(s, 'role_assignment', (p) => p.roundNumber === 1, 20000))
  );
  const started = waitForEvent(sockets[0], 'game_started', () => true, 20000);
  const startRes = await emitAck(sockets[0], 'start_game', {});
  assert.equal(startRes.ok, true, startRes.error);
  const assigned = await roles;

  const court = makeCourt({ ids, sockets, tokens, watchers, logs });
  court.resetMirror(assigned);
  court.code = createRes.roomCode;
  court.assigned = assigned;
  court.gameStart = await started;
  court.startRes = startRes;
  return court;
}

/** Waits until every human socket has been shown a board holding `picks` completed searches. */
function boardsAfter(court, picks, phaseDeadline = null, timeoutMs = 10000) {
  return Promise.all(
    court.watchers.map((w) =>
      w.waitForState(
        (r) =>
          (r.roundState?.discovery?.selectionHistory?.length ?? 0) >= picks &&
          (phaseDeadline === null || r.roundState?.phaseDeadline === phaseDeadline),
        timeoutMs,
        `board with ${picks} searches`
      )
    )
  );
}

/** The engine freezes a rung for PICK_LOCK_MS after any accepted pick so one search animates. */
async function outlastLock(court, idx = 0, ack = null, lead = 200) {
  const lockedUntil = ack?.lockedUntil ?? court.rungState(idx)?.lockedUntil;
  if (lockedUntil && lockedUntil > Date.now()) {
    await sleep(lockedUntil - Date.now() + lead);
  }
}

/** Names a seat from its own socket, checks the server accepted it, and waits out the lock. */
async function search(court, actorIdx, targetId) {
  // A real client holds its grid until the previous search finishes; do the same here so the
  // next pick is legal instead of being refused by the in-flight lock. The wait is done both
  // ways because the frozen deadline is only guaranteed to be in the ack this pick produced.
  await outlastLock(court, actorIdx);
  const res = await emitAck(court.sockets[actorIdx], 'discovery_pick', { targetId });
  assert.equal(res.ok, true, res.error);
  court.applySwaps(res.swaps);
  await outlastLock(court, actorIdx, res);
  return res;
}

function waitForPhase(court, phase, timeoutMs = 25000) {
  return Promise.all(
    court.watchers.map((w) =>
      w.waitForState((r) => r.roundState?.phase === phase, timeoutMs, `${phase} phase`)
    )
  );
}

/**
 * A broadcast travels to each socket over its own connection, so a peer's event can land a
 * tick after the acting player's ack resolves. Poll the buffer instead of reading it blind.
 */
async function seenEvent(court, idx, name, pred = null, timeoutMs = 6000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const hit = court.logs[idx].find(name, pred);
    if (hit) return hit;
    if (Date.now() > end) throw new Error(`seat ${idx} was never told ${name}`);
    await sleep(25);
  }
}

/** The same event, as every human socket received it. */
async function seenEventOnAll(court, name, pred = null, timeoutMs = 6000) {
  await Promise.all(
    court.logs.map((_, idx) => seenEvent(court, idx, name, pred, timeoutMs))
  );
  return court.logs.map((_, idx) => court.logs[idx].find(name, pred));
}

/**
 * Waits for a board matching `pred` that arrives from now on. The watchers buffer the whole
 * match, so a wait that ignores the cursor can be satisfied by a stale earlier phase — the
 * lobby seen before the first deal, for instance.
 */
function freshState(court, idx, pred, description, timeoutMs = 12000) {
  const w = court.watchers[idx];
  return w.waitForState(pred, timeoutMs, description, w.cursor());
}

/**
 * Opens the court: the deal is scratched, the Raja claims the crown, and the first rung is
 * handed over. Tests that drive the ladder themselves call this instead of picking a seat
 * while the round is still sitting in RAJA_REVEAL.
 */
async function summonCourt(court) {
  await waitForPhase(court, GAME_PHASES.RAJA_REVEAL);
  const rajaIdx = court.idxOf(ROLES.RAJA);
  assert.ok(rajaIdx >= 0, 'a Raja was dealt');
  assert.equal((await emitAck(court.sockets[rajaIdx], 'raja_ack', {})).ok, true);
  return seenEvent(court, rajaIdx, 'chooser_changed', (p) => p.stepIndex === 1);
}

/**
 * Drives a court whose seats may be AI: whenever a human is on the clock the test names a
 * still-open seat for them, and bot turns are left entirely to the server.
 */
async function driveUntilSettled(court, { timeoutMs = 80000 } = {}) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const room = court.watchers[0].last();
    const rs = room?.roundState;
    if (rs && (SETTLED_PHASES.includes(rs.phase) || room.status === 'GAME_OVER')) return rs;
    if (rs) {
      const d = rs.discovery || {};
      // `unlocked` is stamped when the server projected the state, so read the absolute
      // deadline instead: this process shares the server clock.
      const frozen = d.lockedUntil && d.lockedUntil > Date.now();
      if (rs.phase === GAME_PHASES.RAJA_REVEAL && !rs.rajaAcknowledged) {
        const idx = court.ids.indexOf(rs.rajaId);
        if (idx >= 0) await emitAck(court.sockets[idx], 'raja_ack', {});
      } else if (d.chooserId && !frozen && d.candidateIds?.length) {
        const idx = court.ids.indexOf(d.chooserId);
        if (idx >= 0) {
          const res = await emitAck(court.sockets[idx], 'discovery_pick', {
            targetId: d.candidateIds[0],
          });
          if (res.ok) court.applySwaps(res.swaps);
        }
      }
    }
    await sleep(120);
  }
  throw new Error('the round never settled');
}

test('four friends: unique chits, a real swap on a miss, and one payment per rung', async () => {
  const app = await startApp();
  const court = await friendsCourt(app, 4, {
    totalRounds: 1,
    phaseTimers: FAST_PHASE_TIMERS,
  }, { autoOpen: false });

  try {
    // ---- Initialization: one chit per seat, four distinct roles, nobody told more than their own.
    assert.deepEqual(court.gameStart.sequence, [
      ROLES.RAJA,
      ROLES.RANI,
      ROLES.POLICE,
      ROLES.KALLAN,
    ]);
    const cardIds = court.assigned.map((a) => a.cardId);
    assert.equal(new Set(cardIds).size, 4, 'every role rides its own uniquely identified chit');
    const dealt = court.watchers.map((w) => w.last());
    dealt.forEach((room, i) => {
      const rs = room.roundState;
      assert.equal(rs.phase, GAME_PHASES.ROLE_ASSIGNMENT);
      assert.equal(rs.myCardId, cardIds[i]);
      assert.equal(rs.rajaId, null, 'the crown stays hidden until the deal closes');
      for (const p of room.players) {
        if (p.id !== court.ids[i]) assert.equal(p.role, null, 'no seat leaks its role');
      }
    });

    court.sockets.forEach((s) => autoScratch(s));
    await waitForPhase(court, GAME_PHASES.RAJA_REVEAL);
    const rajaIdx = court.idxOf(ROLES.RAJA);
    const raniIdx = court.idxOf(ROLES.RANI);

    // ---- Only the Raja can open the court, and only once.
    assert.equal((await emitAck(court.sockets[(rajaIdx + 1) % 4], 'raja_ack', {})).ok, false);
    assert.equal((await emitAck(court.sockets[rajaIdx], 'raja_ack', {})).ok, true);
    assert.equal((await emitAck(court.sockets[rajaIdx], 'raja_ack', {})).ok, false);

    // ---- Every client is shown the same first rung against the same deadline.
    const rungs = await seenEventOnAll(court, 'chooser_changed');
    assert.equal(rungs.every(Boolean), true, 'every socket was told who searches next');
    assert.equal(rungs[0].chooserId, court.ids[rajaIdx]);
    assert.equal(rungs[0].targetRole, ROLES.RANI);
    assert.equal(rungs[0].stepIndex, 1);
    assert.equal(rungs[0].phase, GAME_PHASES.DISCOVERY);
    assert.equal(rungs[0].candidateIds.length, 3, 'the Raja may search any other sealed seat');
    for (const rung of rungs) {
      assert.deepEqual([...rung.candidateIds].sort(), [...rungs[0].candidateIds].sort());
      assert.equal(rung.phaseDeadline, rungs[0].phaseDeadline);
    }

    // ---- TEST 2: a wrong search swaps real chits, scores nobody, and keeps the Raja hunting.
    const wrongSeat = court.seatWithRole(ROLES.POLICE);
    const beforeRoles = court.watchers.map((w) => w.last().roundState.myRole);
    const miss = await emitAck(court.sockets[rajaIdx], 'discovery_pick', { targetId: wrongSeat });
    assert.equal(miss.ok, true);
    assert.equal(miss.correct, false);
    assert.equal(miss.award, null, 'a wrong selection never awards points');
    assert.ok(miss.swaps.length >= 1, 'the strike-out moved actual cards');
    court.applySwaps(miss.swaps);

    // A second search cannot land while the first is still animating.
    const during = await emitAck(court.sockets[rajaIdx], 'discovery_pick', {
      targetId: court.rungState(rajaIdx).candidateIds[0],
    });
    assert.equal(during.ok, false);
    assert.equal(during.locked, true, 'one search resolves at a time');
    assert.equal(during.swaps.length, 0, 'a refused pick swaps nothing');

    const afterStates = await boardsAfter(court, 1);
    const afterRoles = afterStates.map((r) => r.roundState.myRole);
    for (const swap of miss.swaps) {
      const a = court.ids.indexOf(swap.fromPlayerId);
      const b = court.ids.indexOf(swap.toPlayerId);
      assert.equal(afterRoles[a], beforeRoles[b], 'the two seats traded roles');
      assert.equal(afterRoles[b], beforeRoles[a]);
      assert.notEqual(swap.fromCardId, swap.toCardId);
    }

    const afterCards = afterStates[0].roundState.cards;
    assert.deepEqual(afterCards.map((c) => c.id).sort(), cardIds.slice().sort());
    assert.equal(new Set(afterCards.map((c) => c.holderId)).size, 4, 'no chit duplicated or lost');
    assert.deepEqual(afterCards.map((c) => c.position).sort(), [0, 1, 2, 3]);
    for (const swap of miss.swaps) {
      assert.equal(afterCards.find((c) => c.id === swap.fromCardId).holderId, swap.toPlayerId);
      assert.equal(afterCards.find((c) => c.id === swap.toCardId).holderId, swap.fromPlayerId);
    }
    // The revealed crown and the chit being hunted are both off-limits to a scramble.
    const touched = new Set(miss.swaps.flatMap((s) => [s.fromPlayerId, s.toPlayerId]));
    assert.equal(touched.has(court.ids[rajaIdx]), false);
    assert.equal(touched.has(court.ids[raniIdx]), false);
    const raniCard = afterCards.find((c) => c.id === cardIds[raniIdx]);
    assert.equal(raniCard.holderId, court.ids[raniIdx], 'the Rani chit never left its seat');
    assert.equal(raniCard.role, null, 'and it is still sealed for every viewer');

    for (const room of afterStates) {
      assert.equal(room.players.every((p) => p.score === 0), true, 'no points moved');
      assert.equal(room.roundState.discovery.triedIds.includes(wrongSeat), true);
      assert.equal(room.roundState.discovery.chooserId, court.ids[rajaIdx]);
      // Every screen is frozen for the same window, so no client can fire the next search early.
      assert.equal(room.roundState.discovery.unlocked, false);
      assert.equal(room.roundState.discovery.canChoose, false);
      assert.ok(room.roundState.discovery.lockedUntil > Date.now());
    }

    // Every client was told about the same swap, so every client animates the same one.
    const swapViews = await seenEventOnAll(court, 'card_swapped');
    assert.equal(swapViews.every(Boolean), true);
    const swapKey = (view) =>
      view.swaps.map((s) => `${s.fromPlayerId}>${s.toPlayerId}:${s.fromCardId}/${s.toCardId}`);
    for (const view of swapViews) {
      assert.deepEqual(swapKey(view), swapKey(swapViews[0]));
      assert.equal(view.stepIndex, 1);
    }
    for (const view of await seenEventOnAll(court, 'selection_result')) {
      assert.equal(view.correct, false);
      assert.equal(view.award, null);
    }

    // ---- TEST 1: the same Raja, still on the clock, now finds the Rani.
    const foundRani = await search(court, rajaIdx, court.seatWithRole(ROLES.RANI));
    assert.equal(foundRani.correct, true);
    assert.equal(foundRani.foundRole, ROLES.RANI);
    assert.equal(foundRani.award.playerId, court.ids[rajaIdx]);
    assert.equal(foundRani.award.amount, DEFAULT_ROLE_POINTS.RAJA);
    assert.equal(foundRani.endsRound, false, 'finding the Rani does not end the round');

    // ---- TEST 4: the discovered Rani takes the search and hunts the next rank down.
    const handoff = await seenEvent(
      court,
      raniIdx,
      'chooser_changed',
      (p) => p.chooserId === court.ids[raniIdx]
    );
    assert.equal(handoff.targetRole, ROLES.POLICE);
    assert.equal(handoff.stepIndex, 2);
    assert.equal(handoff.candidateIds.includes(court.ids[rajaIdx]), false);
    const discovered = await seenEvent(
      court,
      0,
      'role_discovered',
      (p) => p.role === ROLES.RANI
    );
    assert.equal(discovered.playerId, court.ids[raniIdx]);
    assert.deepEqual(discovered.revealedIds.sort(), [court.ids[rajaIdx], court.ids[raniIdx]].sort());

    const foundPolice = await search(court, raniIdx, court.seatWithRole(ROLES.POLICE));
    assert.equal(foundPolice.award.amount, DEFAULT_ROLE_POINTS.RANI);
    const policeIdx = court.idxOf(ROLES.POLICE);
    const identifyBoard = (await boardsAfter(court, 3))[policeIdx].roundState;
    assert.equal(identifyBoard.phase, GAME_PHASES.POLICE_IDENTIFY);
    assert.equal(identifyBoard.discovery.chooserId, court.ids[policeIdx]);
    assert.equal(identifyBoard.discovery.targetRole, ROLES.KALLAN);
    assert.equal(identifyBoard.policeClue, null, 'a four-seat court has no spare seat for a warrant');

    // ---- TEST 5: the Police names the Kallan, and the round closes on that single call.
    const kallanSeat = court.seatWithRole(ROLES.KALLAN);
    const caught = await search(court, policeIdx, kallanSeat);
    assert.equal(caught.correct, true);
    assert.equal(caught.endsRound, true);
    assert.equal(caught.award.amount, DEFAULT_ROLE_POINTS.POLICE);

    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    assert.ok(scored, 'the court was told the new scores');
    assert.deepEqual(scored.totalScores, {
      [court.seatWithRole(ROLES.RAJA)]: DEFAULT_ROLE_POINTS.RAJA,
      [court.seatWithRole(ROLES.RANI)]: DEFAULT_ROLE_POINTS.RANI,
      [court.seatWithRole(ROLES.POLICE)]: DEFAULT_ROLE_POINTS.POLICE,
      [court.seatWithRole(ROLES.KALLAN)]: 0,
    });
    assert.deepEqual(
      scored.ledger.map((e) => `${e.kind}:${e.stepIndex}:${e.playerId}`),
      [
        `discover:1:${court.seatWithRole(ROLES.RAJA)}`,
        `discover:2:${court.seatWithRole(ROLES.RANI)}`,
        `discover:3:${court.seatWithRole(ROLES.POLICE)}`,
      ],
      'one rung, one payment, in ladder order'
    );

    const reveal = court.logs[0].find('reveal_roles', (p) => p.roundNumber === 1);
    assert.equal(reveal.caught, true);
    assert.equal(reveal.caughtBy, ROLES.POLICE);
    assert.deepEqual(Object.values(reveal.rolesByPlayerId).sort(), [
      ROLES.KALLAN,
      ROLES.POLICE,
      ROLES.RAJA,
      ROLES.RANI,
    ]);
    assert.equal(reveal.discovery.swaps, 1);
    assert.equal(reveal.discovery.picks, 4);
    assert.equal(reveal.discovery.brokenAtRole, null);

    // ---- A settled round takes no further picks.
    assert.equal(
      (await emitAck(court.sockets[policeIdx], 'discovery_pick', { targetId: kallanSeat })).ok,
      false
    );

    const over = await court.watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 4,
      20000,
      'match over'
    );
    const completed = court.logs[0].find('game_completed');
    assert.equal(completed.winner.playerId, court.seatWithRole(ROLES.RAJA));
    assert.equal(over.standings[0].totalScore, DEFAULT_ROLE_POINTS.RAJA);
    assert.equal(over.roundHistory[0].ledger.length, 3);
  } finally {
    court.close();
    app.destroy();
  }
});

test('eight seats: the Police can miss, and the Kallan collects the thief prize once', async () => {
  const KALLAN_PRIZE = 900;
  const app = await startApp();
  const court = await friendsCourt(app, 8, {
    totalRounds: 1,
    phaseTimers: STEADY_PHASE_TIMERS,
    cardSwaps: 2,
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: KALLAN_PRIZE },
  });

  try {
    assert.deepEqual(court.gameStart.sequence, [
      ROLES.RAJA,
      ROLES.RANI,
      ROLES.MANTRI,
      ROLES.POLICE,
      ROLES.KALLAN,
    ]);
    assert.equal(
      court.assigned.filter((a) => a.role === ROLES.PRAJA).length,
      3,
      'three seats sit outside the ladder'
    );

    const firstRung = await summonCourt(court);
    assert.equal(firstRung.targetRole, ROLES.RANI);
    assert.equal(firstRung.candidateIds.length, 7, 'the crown searches every other sealed chit');
    await search(court, court.idxOf(ROLES.RAJA), court.seatWithRole(ROLES.RANI));
    await search(court, court.idxOf(ROLES.RANI), court.seatWithRole(ROLES.MANTRI));
    await search(court, court.idxOf(ROLES.MANTRI), court.seatWithRole(ROLES.POLICE));

    // ---- TEST 6: a missed final search pays the actual Kallan, and the Police keeps hunting.
    const kallanSeat = court.seatWithRole(ROLES.KALLAN);
    const policeIdx = court.idxOf(ROLES.POLICE);
    const openSeats = court.rungState(policeIdx).candidateIds;
    assert.equal(openSeats.length, 4, 'the thief plus three innocent chits are still sealed');
    assert.equal(openSeats.includes(kallanSeat), true);
    const wrongOnce = openSeats.find((id) => id !== kallanSeat);

    const missOne = await search(court, policeIdx, wrongOnce);
    assert.equal(missOne.correct, false);
    assert.equal(missOne.award, null, 'a wrong call pays the chooser nothing');
    assert.equal(missOne.kallanAward.playerId, kallanSeat);
    assert.equal(missOne.kallanAward.amount, KALLAN_PRIZE);
    assert.equal(missOne.endsRound, false, 'the Police gets another look');
    assert.equal(court.seatWithRole(ROLES.KALLAN), kallanSeat, 'the hunted chit never moved');

    const wrongTwice = court
      .rungState(policeIdx)
      .candidateIds.find((id) => id !== kallanSeat);
    const missTwo = await search(court, policeIdx, wrongTwice);
    assert.equal(missTwo.correct, false);
    assert.equal(missTwo.kallanAward, null, 'the escape prize is one-time, not one per miss');
    assert.ok(missTwo.swaps.length >= 1, 'the second miss still scrambles the court');

    const caught = await search(court, policeIdx, kallanSeat);
    assert.equal(caught.endsRound, true);

    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    const evasions = scored.ledger.filter((e) => e.kind === 'kallan_evaded');
    assert.equal(evasions.length, 1);
    assert.equal(evasions[0].playerId, kallanSeat);
    assert.equal(scored.roundScores[kallanSeat].bonusPoints, KALLAN_PRIZE);
    assert.equal(
      scored.roundScores[kallanSeat].totalPoints,
      KALLAN_PRIZE,
      'being caught afterwards does not cancel the prize'
    );
    assert.equal(
      scored.roundScores[court.seatWithRole(ROLES.POLICE)].totalPoints,
      DEFAULT_ROLE_POINTS.POLICE
    );
    assert.equal(scored.totalScores[kallanSeat], KALLAN_PRIZE);
    assert.equal(
      Object.values(scored.roundScores).reduce((sum, s) => sum + s.totalPoints, 0),
      scored.ledger.reduce((sum, e) => sum + e.amount, 0),
      'the scoreboard is the ledger, nothing more and nothing less'
    );
  } finally {
    court.close();
    app.destroy();
  }
});

test('a friends court needs two real humans before AI may fill the leftover seats', async () => {
  const app = await startApp();
  const host = ioc(app.url, { transports: ['websocket'], forceNew: true });
  autoScratch(host);
  const watcher = watchRoomStates(host);

  try {
    await waitForEvent(host, 'connect');
    const created = await emitAck(host, 'create_room', {
      playerName: 'Host',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 1, phaseTimers: FAST_PHASE_TIMERS },
    });
    assert.equal(created.ok, true, created.error);

    // One person alone is not a multiplayer room. The host is auto-ready, so the only thing
    // missing is the second real player — and AI seats must not stand in for them.
    const refused = await emitAck(host, 'start_game', {});
    assert.equal(refused.ok, false, 'a solo friends room cannot start');
    assert.match(refused.error, /at least \d+ real players/);
    assert.equal(watcher.last().players.length, 1, 'no AI was quietly seated by the refusal');
    assert.equal(watcher.last().status, 'LOBBY');

    const guest = ioc(app.url, { transports: ['websocket'], forceNew: true });
    autoScratch(guest);
    await waitForEvent(guest, 'connect');
    const joined = await emitAck(guest, 'join_room', {
      roomCode: created.roomCode,
      playerName: 'Guest',
      avatar: 'crown',
    });
    assert.equal(joined.ok, true, joined.error);
    await emitAck(guest, 'player_ready', { ready: true });

    const started = await emitAck(host, 'start_game', {});
    assert.equal(started.ok, true, started.error);
    assert.equal(started.addedBots.length, MIN_PLAYERS - MIN_HUMAN_PLAYERS);

    // The whole court, humans and fillers together, must be tellable apart seat by seat.
    const room = await watcher.waitForState((r) => r.players.length === MIN_PLAYERS, 8000, 'four seats');
    const seats = room.players.map((p) => ({ name: p.name.toLowerCase(), avatar: p.avatar, id: p.id }));
    assert.equal(new Set(seats.map((s) => s.name)).size, MIN_PLAYERS, 'no two seats share a name');
    assert.equal(new Set(seats.map((s) => s.avatar)).size, MIN_PLAYERS, 'no two seats share an avatar');
    assert.equal(new Set(seats.map((s) => s.id)).size, MIN_PLAYERS, 'every seat has its own id');
    assert.equal(room.players.filter((p) => p.isBot).length, MIN_PLAYERS - MIN_HUMAN_PLAYERS);
    assert.equal(
      room.players.filter((p) => !p.isBot).length,
      MIN_HUMAN_PLAYERS,
      'the AI fill never counted as a real player'
    );
    guest.disconnect();
  } finally {
    host.disconnect();
    app.destroy();
  }
});

test('two humans are topped up with AI, and the bots take their own validated turns', async () => {
  const app = await startApp();
  const court = await friendsCourt(app, 2, {
    totalRounds: 1,
    phaseTimers: STEADY_PHASE_TIMERS,
  });

  try {
    // ---- TEST 7: the server fills the court instead of refusing a small room.
    assert.equal(court.startRes.addedBots.length, MIN_PLAYERS - 2);
    const botIds = court.startRes.addedBots.map((b) => b.id);
    assert.equal(new Set(botIds).size, 2);
    assert.equal(botIds.some((id) => court.ids.includes(id)), false, 'AI ids are their own');
    assert.deepEqual(court.gameStart.sequence, [
      ROLES.RAJA,
      ROLES.RANI,
      ROLES.POLICE,
      ROLES.KALLAN,
    ]);

    const room = court.watchers[0].last();
    assert.equal(room.players.length, 4);
    const bots = room.players.filter((p) => p.isBot);
    assert.equal(bots.length, 2);
    assert.equal(bots.every((b) => b.connected), true);
    assert.equal(bots.some((b) => b.voiceEnabled), false, 'AI seats carry no audio');

    // Nobody scratches for the bots: they open their own chits and the deal still closes.
    await waitForPhase(court, GAME_PHASES.RAJA_REVEAL);
    await driveUntilSettled(court);

    const reveal = court.logs[0].find('reveal_roles', (p) => p.roundNumber === 1);
    assert.ok(reveal, 'the round finished');
    assert.equal(Object.keys(reveal.rolesByPlayerId).length, 4);
    assert.deepEqual(Object.values(reveal.rolesByPlayerId).sort(), [
      ROLES.KALLAN,
      ROLES.POLICE,
      ROLES.RAJA,
      ROLES.RANI,
    ]);

    // ---- TEST 8: every AI turn became a legal, server-validated search.
    const botTurns = court.logs[0].all('ai_turn_started');
    assert.ok(botTurns.length >= 1, 'an AI seat was put on the clock');
    for (const turn of botTurns) {
      assert.equal(turn.thinking, true);
      const picked = court.logs[0].find(
        'selection_submitted',
        (p) => p.chooserId === turn.chooserId && p.stepIndex === turn.stepIndex
      );
      assert.ok(picked, `the AI turn on rung ${turn.stepIndex} produced a pick`);
      assert.equal(
        turn.candidateIds.includes(picked.targetId),
        true,
        'the bot could only name a seat the court allowed'
      );
      assert.notEqual(picked.targetId, turn.chooserId, 'a chooser never searches itself');
    }

    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    assert.equal(Object.keys(scored.totalScores).length, 4, 'AI seats score through the same ledger');
    assert.equal(
      bots.every((b) => Object.keys(scored.roundScores).includes(b.id)),
      true,
      'each of the four seats was scored'
    );

    const over = await court.watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 4,
      20000,
      'the mixed court finished its match'
    );
    assert.equal(over.roundHistory[0].discovery.revealedIds.length >= 2, true);
  } finally {
    court.close();
    app.destroy();
  }
});

test('every client animates the same board, and a sealed chit never leaks its role', async () => {
  const app = await startApp();
  const court = await friendsCourt(app, 4, {
    totalRounds: 1,
    phaseTimers: FAST_PHASE_TIMERS,
  });

  try {
    // ---- TEST 9: four screens, one truth — mid-ladder and after the settlement.
    const firstRung = await summonCourt(court);
    const rajaIdx = court.idxOf(ROLES.RAJA);
    const raniSeat = court.seatWithRole(ROLES.RANI);
    // Open with a miss so the board the four screens must share has actually moved.
    const miss = await search(court, rajaIdx, firstRung.candidateIds.find((id) => id !== raniSeat));
    assert.ok(miss.swaps.length >= 1, 'a miss trades real chits');
    await search(court, rajaIdx, raniSeat);

    const raniIdx = court.idxOf(ROLES.RANI);
    await search(court, raniIdx, court.seatWithRole(ROLES.POLICE));

    const board = court.board();
    const states = await boardsAfter(court, 3, board.phaseDeadline);

    const viewOf = (room) => {
      const rs = room.roundState;
      return {
        phase: rs.phase,
        phaseDeadline: rs.phaseDeadline,
        stepIndex: rs.discovery.stepIndex,
        chooserId: rs.discovery.chooserId,
        targetRole: rs.discovery.targetRole,
        revealedIds: [...rs.discovery.revealedIds].sort(),
        triedIds: [...rs.discovery.triedIds].sort(),
        swapHistory: rs.discovery.swapHistory.map((s) => `${s.fromPlayerId}>${s.toPlayerId}`),
        cards: rs.cards
          .map((c) => `${c.id}@${c.position}:${c.holderId}:${c.role ?? 'sealed'}`)
          .sort(),
        scores: room.players.map((p) => `${p.id}:${p.score}`).sort(),
      };
    };
    const expected = viewOf(states[0]);
    assert.equal(expected.swapHistory.length, 1);
    for (const room of states) {
      assert.deepEqual(viewOf(room), expected, 'all four screens hold the identical board');
    }

    // Privacy: only self, the crown and the ranks the court watched being found are visible.
    for (const room of states) {
      const rs = room.roundState;
      for (const p of room.players) {
        const allowed =
          p.id === room.viewerId || p.id === rs.rajaId || rs.discovery.revealedIds.includes(p.id);
        assert.equal(
          p.role !== null,
          allowed,
          `${allowed ? 'public' : 'hidden'} seat ${p.id} reported as ${p.role}`
        );
      }
      for (const card of rs.cards) {
        const isPublic =
          rs.discovery.revealedIds.includes(card.holderId) || card.holderId === rs.rajaId;
        assert.equal(card.role !== null, isPublic, 'a sealed chit reports no role');
      }
      assert.equal(rs.revealedRoles, null);
      assert.equal(rs.roundScores, null);
      assert.deepEqual(rs.awards, []);
      assert.equal(JSON.stringify(room).includes('rolesByPlayerId'), false);
    }

    await driveUntilSettled(court);
    const settled = await Promise.all(
      court.watchers.map((w) =>
        w.waitForState(
          (r) => SETTLED_PHASES.includes(r.roundState?.phase) && r.roundState?.roundScores,
          20000,
          'settled board'
        )
      )
    );
    const totals = settled.map((room) => room.players.map((p) => `${p.id}:${p.score}`).sort().join(','));
    assert.equal(new Set(totals).size, 1, 'the four screens agree on the final scores');
    for (const room of settled) {
      assert.equal(Object.keys(room.roundState.revealedRoles).length, 4);
      assert.equal(room.roundState.cards.every((c) => c.role !== null), true, 'all revealed');
    }
  } finally {
    court.close();
    app.destroy();
  }
});

test('a refresh during a swap restores the server board without repeating the swap', async () => {
  const app = await startApp();
  const court = await friendsCourt(app, 6, {
    totalRounds: 1,
    phaseTimers: STEADY_PHASE_TIMERS,
  });

  try {
    // ---- TEST 10: drop mid-animation and come back to exactly the same truth.
    await summonCourt(court);
    const rajaIdx = court.idxOf(ROLES.RAJA);
    const raniSeat = court.seatWithRole(ROLES.RANI);
    const wrongSeat = court.rungState(rajaIdx).candidateIds.find((id) => id !== raniSeat);

    const miss = await emitAck(court.sockets[rajaIdx], 'discovery_pick', { targetId: wrongSeat });
    assert.equal(miss.ok, true);
    assert.equal(miss.correct, false);
    court.applySwaps(miss.swaps);
    const [leftBoard] = await boardsAfter(court, 1);
    const swapsApplied = leftBoard.roundState.discovery.swapHistory.length;
    assert.ok(swapsApplied >= 1);
    const rungDeadline = leftBoard.roundState.phaseDeadline;
    const cardHolders = leftBoard.roundState.cards.map((c) => `${c.id}:${c.holderId}`).sort();
    const ghostRoles = court.watchers.map((w) => w.last().roundState.myRole);

    const ghostId = court.ids[rajaIdx];
    const ghostToken = court.tokens[rajaIdx];
    court.sockets[rajaIdx].disconnect();
    const back = ioc(app.url, { transports: ['websocket'], forceNew: true });
    court.adopt(rajaIdx, back);
    await waitForEvent(back, 'connect');
    const recon = await emitAck(back, 'reconnect', {
      roomCode: court.code,
      playerId: ghostId,
      reconnectToken: ghostToken,
    });
    assert.equal(recon.ok, true, recon.error);

    const rs = recon.room.roundState;
    assert.equal(rs.phase, GAME_PHASES.DISCOVERY);
    assert.equal(rs.myRole, ROLES.RAJA, 'the seat comes back as the same role');
    assert.equal(rs.myCardId, court.assigned[rajaIdx].cardId);
    assert.equal(rs.discovery.chooserId, ghostId, 'the Raja is still the active chooser');
    assert.equal(rs.discovery.stepIndex, 1);
    assert.equal(rs.discovery.swapHistory.length, swapsApplied, 'no swap was replayed');
    assert.deepEqual(
      rs.cards.map((c) => `${c.id}:${c.holderId}`).sort(),
      cardHolders,
      'the board comes back exactly as it was left'
    );
    assert.equal(rs.discovery.triedIds.includes(wrongSeat), true);
    assert.equal(rs.phaseDeadline, rungDeadline, 'the rung clock was not restarted by the refresh');
    for (const p of recon.room.players) {
      if (p.id !== ghostId && !rs.discovery.revealedIds.includes(p.id)) {
        assert.equal(p.role, null, 'the reconnect still leaks nothing');
      }
    }

    // A client that resends its interrupted pick is refused and changes no cards.
    await outlastLock(court, rajaIdx, miss, 300);
    const resend = await emitAck(back, 'discovery_pick', { targetId: wrongSeat });
    assert.equal(resend.ok, false);
    assert.equal(resend.locked, false, 'refused because the seat is spent, not because of a lock');
    assert.equal(resend.swaps.length, 0);
    const afterResend = (await boardsAfter(court, swapsApplied ? 1 : 0))[rajaIdx].roundState;
    assert.equal(afterResend.discovery.swapHistory.length, swapsApplied);

    // ---- The round still finishes, and still pays out once per rung.
    await outlastLock(court, rajaIdx);
    await driveUntilSettled(court);
    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    assert.ok(scored, 'the match was scored once the board recovered');
    const rungsPaid = scored.ledger.filter((e) => e.kind === 'discover').map((e) => e.stepIndex);
    assert.equal(new Set(rungsPaid).size, rungsPaid.length, 'no rung paid out twice');
    assert.equal(new Set(scored.ledger.map((e) => e.key)).size, scored.ledger.length);

    const history = (await seenEvent(court, 0, 'reveal_roles')).discovery;
    assert.equal(history.swapHistory.length, history.steps.reduce((n, s) => n + s.swaps.length, 0));
    assert.equal(history.picks, history.selectionHistory.length);
    const restored = court.watchers.map((w) => w.last().roundState.myRole);
    assert.deepEqual(
      [...restored].sort(),
      [...ghostRoles].sort(),
      'the court ends holding exactly the chits it was dealt: a swap moves a role, it never mints or loses one'
    );
  } finally {
    court.close();
    app.destroy();
  }
});

test('the deal holds until every chit is scratched, and a refresh never re-deals', async () => {
  const app = await startApp();
  const court = await friendsCourt(app, 4, {
    totalRounds: 1,
    phaseTimers: FAST_PHASE_TIMERS,
  }, { autoOpen: false });

  try {
    const startedAt = Date.now();
    assert.equal(new Set(court.assigned.map((a) => a.role)).size, 4);
    assert.equal(new Set(court.assigned.map((a) => a.cardId)).size, 4);

    // The gate holds long past the point a fixed deal timer would have moved on.
    await sleep(1300);
    const held = await court.watchers[0].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.ROLE_ASSIGNMENT && r.roundState.roleRevealCount === 0,
      3000,
      'deal with nothing scratched'
    );
    assert.equal(held.roundState.roleRevealRequired, 4);

    for (let i = 0; i < 3; i += 1) {
      assert.equal((await emitAck(court.sockets[i], 'role_reveal', {})).ok, true);
    }
    const three = await court.watchers[3].waitForState(
      (r) => r.roundState?.roleRevealCount === 3,
      5000,
      'three scratches broadcast'
    );
    assert.equal(three.roundState.phase, GAME_PHASES.ROLE_ASSIGNMENT);
    assert.equal(three.roundState.myRoleRevealed, false);
    // The court is told a chit opened, never what it showed.
    const revealed = court.logs[3].all('role_revealed');
    assert.equal(revealed.length, 3);
    for (const event of revealed) {
      assert.equal(event.role, undefined);
      assert.equal(typeof event.cardId, 'string');
    }
    for (const p of three.players) {
      if (p.id !== three.viewerId) assert.equal(p.role, null);
    }

    // Scratching twice is idempotent: it cannot re-deal the seat or double-count the reveal.
    assert.equal((await emitAck(court.sockets[0], 'role_reveal', {})).ok, true);
    assert.equal(court.watchers[0].last().roundState.roleRevealCount, 3);

    assert.equal((await emitAck(court.sockets[3], 'role_reveal', {})).ok, true);
    await waitForPhase(court, GAME_PHASES.RAJA_REVEAL, 8000);
    assert.ok(Date.now() - startedAt < 8000, 'the deal closed on the last scratch, not the clock');
    assert.equal(court.board().roleRevealCount, 4);
    assert.equal(court.board().rajaId, court.seatWithRole(ROLES.RAJA));

    // A mid-match refresh returns the same seat with the same chit already open.
    const guestIdx = 1;
    const before = court.watchers[guestIdx].last().roundState;
    court.sockets[guestIdx].disconnect();
    const guestAgain = ioc(app.url, { transports: ['websocket'], forceNew: true });
    court.adopt(guestIdx, guestAgain);
    await waitForEvent(guestAgain, 'connect');
    const recon = await emitAck(guestAgain, 'reconnect', {
      roomCode: court.code,
      playerId: court.ids[guestIdx],
      reconnectToken: court.tokens[guestIdx],
    });
    assert.equal(recon.ok, true);
    assert.equal(recon.room.roundState.myRole, before.myRole);
    assert.equal(recon.room.roundState.myCardId, before.myCardId);
    assert.equal(recon.room.roundState.myRoleRevealed, true);
    assert.equal(recon.room.roundState.roleRevealCount, 4);
    assert.equal((await emitAck(guestAgain, 'role_reveal', {})).ok, false, 'no chit left to scratch');

    // Joining a room that is already playing is refused.
    const late = ioc(app.url, { transports: ['websocket'], forceNew: true });
    await waitForEvent(late, 'connect');
    assert.equal(
      (await emitAck(late, 'join_room', { roomCode: court.code, playerName: 'Late' })).ok,
      false
    );
    late.disconnect();
  } finally {
    court.close();
    app.destroy();
  }
});

test('an idle court is closed by the server watchdog, and the Kallan is still paid', async () => {
  const app = await startApp();
  const KALLAN_PRIZE = 250;
  const court = await friendsCourt(app, 4, {
    totalRounds: 1,
    phaseTimers: { ...FAST_PHASE_TIMERS, rajaRevealSeconds: 4, discoverySeconds: 8 },
    rolePoints: { ...DEFAULT_ROLE_POINTS, [ROLES.KALLAN]: KALLAN_PRIZE },
  });

  try {
    const rajaIdx = court.idxOf(ROLES.RAJA);
    const kallanSeat = court.seatWithRole(ROLES.KALLAN);
    await waitForPhase(court, GAME_PHASES.RAJA_REVEAL);

    // The Raja never summons the court: the watchdog does it, and the search still opens.
    const opened = await court.watchers[0].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.DISCOVERY,
      15000,
      'the expired Raja turn still opened the first rung'
    );
    assert.equal(opened.roundState.rajaAcknowledged, true);
    assert.equal(opened.roundState.discovery.chooserId, court.ids[rajaIdx]);
    assert.equal(opened.roundState.events.some((e) => /Time ran out/.test(e.text)), true);

    // Then nobody searches at all. The round must close, not hang.
    const settledRoom = await court.watchers[0].waitForState(
      (r) => SETTLED_PHASES.includes(r.roundState?.phase),
      25000,
      'the idle round was closed by the watchdog'
    );
    assert.equal(settledRoom.roundState.discovery.complete, true);

    const reveal = court.logs[0].find('reveal_roles');
    assert.equal(reveal.caught, false);
    assert.equal(reveal.caughtBy, 'DISCOVERY');
    assert.equal(reveal.discovery.completed, false);
    assert.equal(reveal.discovery.brokenAtRole, ROLES.RANI);
    assert.equal(reveal.discovery.brokenAtStep, 1);
    assert.equal(reveal.discovery.picks, 0);

    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    const evasions = scored.ledger.filter((e) => e.kind === 'kallan_evaded');
    assert.equal(evasions.length, 1, 'a broken ladder still pays the thief once');
    assert.equal(scored.roundScores[kallanSeat].totalPoints, KALLAN_PRIZE);
    assert.equal(
      scored.ledger.filter((e) => e.kind === 'discover').length,
      0,
      'no rung completed, so no rung paid'
    );

    await court.watchers[0].waitForState((r) => r.status === 'GAME_OVER', 20000, 'match over');
    assert.equal(
      (await emitAck(court.sockets[rajaIdx], 'discovery_pick', { targetId: kallanSeat })).ok,
      false
    );
  } finally {
    court.close();
    app.destroy();
  }
});

test('settings: validation, host-only writes, mid-game freeze, auto rounds, and play again', async () => {
  const app = await startApp();
  let late = null;
  const court = await friendsCourt(app, 4, { totalRounds: 25, phaseTimers: FAST_PHASE_TIMERS }, {
    async beforeStart({ sockets, watchers }) {
      // A guest may never write the room's configuration.
      assert.equal((await emitAck(sockets[1], 'update_settings', { settings: { totalRounds: 3 } })).ok, false);
      assert.equal((await emitAck(sockets[0], 'update_settings', { settings: { totalRounds: 0 } })).ok, false);
      assert.equal((await emitAck(sockets[0], 'update_settings', { settings: { totalRounds: 55 } })).ok, false);

      // An unreachable point value is dropped, never stored.
      const junk = await emitAck(sockets[0], 'update_settings', {
        settings: { rolePoints: { RAJA: 99999, RANI: -4 } },
      });
      assert.equal(junk.ok, true);
      assert.equal(junk.settings.rolePoints[ROLES.RAJA], DEFAULT_ROLE_POINTS.RAJA);
      assert.equal(junk.settings.rolePoints[ROLES.RANI], DEFAULT_ROLE_POINTS.RANI);

      const guestSync = watchers[1].waitForState(
        (r) => r.settings.totalRounds === 2,
        8000,
        'guest sees the round count change'
      );
      const updated = await emitAck(sockets[0], 'update_settings', {
        settings: { totalRounds: 2, rolePoints: { [ROLES.RAJA]: 1000 } },
      });
      assert.equal(updated.ok, true);
      await guestSync;

      // A partial timer update keeps the rest of the table configured.
      const timers = await emitAck(sockets[0], 'update_settings', {
        settings: { phaseTimers: { discoverySeconds: 12 } },
      });
      assert.equal(timers.settings.phaseTimers.discoverySeconds, 12);
      assert.equal(timers.settings.phaseTimers.policeIdentifySeconds, 8);
      assert.equal(timers.settings.rolePoints[ROLES.RAJA], 1000);
    },
  });

  try {
    assert.equal(court.gameStart.roundNumber, 1);
    assert.equal(court.board().roundNumber, 1);

    await driveUntilSettled(court);
    const round1 = court.logs[0].find('score_updated', (p) => p.roundNumber === 1);
    assert.ok(round1, 'round 1 was scored');
    const round1Sum = Object.values(round1.totalScores).reduce((a, b) => a + b, 0);
    assert.ok(round1Sum > 0);

    // Settings freeze the moment the match is dealing.
    assert.equal((await emitAck(court.sockets[0], 'update_settings', { settings: { totalRounds: 9 } })).ok, false);
    // And the results screen is not open yet, so a manual advance is refused.
    assert.equal((await emitAck(court.sockets[0], 'next_round', {})).ok, false);
    await court.watchers[0].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.ROUND_RESULTS,
      15000,
      'round results'
    );

    // Round 2 starts on its own; the test never has to ask for it.
    const roles2 = Promise.all(
      court.sockets.map((s) => waitForEvent(s, 'role_assignment', (p) => p.roundNumber === 2, 25000))
    );
    const assigned2 = await roles2;
    assert.equal(new Set(assigned2.map((a) => a.role)).size, 4);
    assert.equal(new Set(assigned2.map((a) => a.cardId)).size, 4, 'the chits were re-dealt fresh');
    court.resetMirror(assigned2);
    await driveUntilSettled(court);

    const round2 = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 2);
    const round2Sum = Object.values(round2.totalScores).reduce((a, b) => a + b, 0);
    assert.ok(round2Sum >= round1Sum, 'scores accumulate across rounds');

    const over = await court.watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 4,
      30000,
      'match over'
    );
    assert.equal(over.roundHistory.length, 2);
    assert.equal(over.roundHistory[1].roundNumber, 2);
    assert.ok(over.standings[0].totalScore >= over.standings[1].totalScore);
    assert.equal(over.gameWinner.playerId, over.standings[0].playerId);
    assert.equal(over.settings.totalRounds, 2);

    late = ioc(app.url, { transports: ['websocket'], forceNew: true });
    await waitForEvent(late, 'connect');
    assert.equal((await emitAck(late, 'join_room', { roomCode: court.code, playerName: 'Late' })).ok, false);

    const lobbyStart = court.watchers[0].cursor();
    assert.equal((await emitAck(court.sockets[1], 'play_again', {})).ok, false, 'guests cannot restart');
    assert.equal((await emitAck(court.sockets[0], 'play_again', {})).ok, true);
    const lobby = await court.watchers[0].waitForState(
      (r) => r.status === 'LOBBY',
      10000,
      'lobby after play again',
      lobbyStart
    );
    assert.equal(lobby.settings.totalRounds, 2);
    assert.equal(lobby.roundHistory.length, 0);
    assert.equal(lobby.players.every((p) => p.score === 0), true);

    // Back to the lobby for real: the humans stay, and the settings open up again.
    assert.equal((await emitAck(court.sockets[0], 'return_to_lobby', {})).ok, true);
    const reLobby = await freshState(
      court,
      1,
      (r) => r.status === 'LOBBY' && r.roundState === null,
      'clean lobby'
    );
    assert.equal(reLobby.players.length, 4, 'a return to the lobby keeps every human seated');
    assert.equal((await emitAck(court.sockets[0], 'update_settings', { settings: { totalRounds: 3 } })).ok, true);
  } finally {
    if (late) late.disconnect();
    court.close();
    app.destroy();
  }
});

test('custom roles ride the ladder over sockets and price themselves', async () => {
  const app = await startApp();
  let saved = null;
  const court = await friendsCourt(
    app,
    6,
    { totalRounds: 1, phaseTimers: STEADY_PHASE_TIMERS },
    {
      autoOpen: false,
      async beforeStart({ sockets, watchers }) {
        assert.equal(
          (await emitAck(sockets[1], 'custom_role_save', { name: 'Charana', points: 300 })).ok,
          false,
          'only the host writes the roster'
        );
        saved = await emitAck(sockets[0], 'custom_role_save', { name: 'Charana', points: 300 });
        assert.equal(saved.ok, true);
        assert.match(saved.role.id, /^cr-/);
        assert.match(
          (await emitAck(sockets[0], 'custom_role_save', { name: 'charana', points: 700 })).error,
          /already exists/
        );
        assert.match(
          (await emitAck(sockets[0], 'custom_role_save', { name: 'Patwari', points: 300 })).error,
          /already scores/
        );
        for (const w of watchers) {
          const synced = await w.waitForState(
            (r) => r.customRoles?.some((c) => c.name === 'Charana'),
            8000,
            'roster synced to every screen'
          );
          assert.equal(synced.customRoles.length, 1);
        }
      },
    }
  );

  try {
    const roleId = saved.role.id;
    // The host's rank slots in below the Rani, and the Mantri loses its seat to it.
    assert.deepEqual(court.gameStart.sequence, [
      ROLES.RAJA,
      ROLES.RANI,
      roleId,
      ROLES.POLICE,
      ROLES.KALLAN,
    ]);
    const holderIdx = court.assigned.findIndex((a) => a.role === roleId);
    assert.ok(holderIdx >= 0, 'the custom role was dealt to exactly one seat');
    assert.equal(court.assigned[holderIdx].roleMeta.name, 'Charana');
    assert.equal(court.assigned.filter((a) => a.role === ROLES.MANTRI).length, 0);
    assert.equal(court.assigned.filter((a) => a.role === ROLES.PRAJA).length, 1);
    assert.match(
      (await emitAck(court.sockets[0], 'custom_role_save', { name: 'Bhecari', points: 500 })).error,
      /locked/
    );

    for (const s of court.sockets) {
      assert.equal((await emitAck(s, 'role_reveal', {})).ok, true);
    }
    const firstRung = await summonCourt(court);
    assert.equal(firstRung.targetRoleMeta.name, 'Rani');

    await search(court, court.idxOf(ROLES.RAJA), court.seatWithRole(ROLES.RANI));
    const foundCustom = await search(court, court.idxOf(ROLES.RANI), court.seatWithRole(roleId));
    assert.equal(foundCustom.foundRole, roleId);
    assert.equal(foundCustom.award.amount, DEFAULT_ROLE_POINTS.RANI);

    const customIdx = court.idxOf(roleId);
    const board = (await boardsAfter(court, 2))[customIdx].roundState;
    assert.equal(board.discovery.chooserId, court.ids[customIdx]);
    assert.equal(board.discovery.targetRole, ROLES.POLICE);
    assert.equal(board.discovery.targetRoleMeta.name, 'Police');

    const foundPolice = await search(court, customIdx, court.seatWithRole(ROLES.POLICE));
    assert.equal(foundPolice.award.amount, 300, 'a host-authored rank prices itself');
    assert.equal(foundPolice.award.roleName, 'Charana');
    await search(court, court.idxOf(ROLES.POLICE), court.seatWithRole(ROLES.KALLAN));

    const scored = await seenEvent(court, 0, 'score_updated', (p) => p.roundNumber === 1);
    assert.equal(scored.roundScores[court.seatWithRole(roleId)].totalPoints, 300);
    assert.equal(scored.roundScores[court.seatWithRole(roleId)].roleName, 'Charana');
    assert.equal(
      Object.values(scored.roundScores).reduce((sum, s) => sum + s.totalPoints, 0),
      scored.ledger.reduce((sum, e) => sum + e.amount, 0)
    );
    assert.equal(
      Object.values(scored.roundScores).filter((s) => s.roleName === 'Charana').length,
      1,
      'the custom role reached exactly one seat'
    );

    await court.watchers[0].waitForState((r) => r.status === 'GAME_OVER', 25000, 'match over');
    assert.equal((await emitAck(court.sockets[0], 'custom_role_save', { name: 'Bhecari', points: 500 })).ok, true);
    assert.equal((await emitAck(court.sockets[0], 'custom_role_remove', { roleId })).ok, true);
  } finally {
    court.close();
    app.destroy();
  }
});

test('a full AI room deals, hunts and settles itself without a human touching it', async () => {
  const app = await startApp();
  const client = ioc(app.url, { transports: ['websocket'], forceNew: true });
  autoScratch(client);
  const watcher = watchRoomStates(client);
  const log = watchEvents(client);

  try {
    await waitForEvent(client, 'connect');
    const created = await emitAck(client, 'create_room', {
      playerName: 'Solo',
      avatar: 'tiger',
      mode: 'ai',
      aiConfig: { playerCount: 6, difficulty: 'medium' },
      settings: {
        totalRounds: 2,
        phaseTimers: { ...STEADY_PHASE_TIMERS, discoverySeconds: 14, policeIdentifySeconds: 14 },
      },
    });
    assert.equal(created.ok, true);
    assert.equal(created.room.players.length, 6);
    assert.equal(created.room.players.filter((p) => p.isBot).length, 5);

    const startedP = waitForEvent(client, 'game_started', () => true, 20000);
    assert.equal((await emitAck(client, 'start_game', {})).ok, true);
    assert.deepEqual((await startedP).sequence, [
      ROLES.RAJA,
      ROLES.RANI,
      ROLES.MANTRI,
      ROLES.POLICE,
      ROLES.KALLAN,
    ]);

    // The whole match plays out on server timers: nobody scratches, chooses or advances.
    const over = await watcher.waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 6,
      150000,
      'the AI match finished on its own'
    );
    assert.equal(log.count('round_started'), 1, 'round 2 auto-started');
    assert.equal(log.count('game_completed'), 1);
    assert.equal(over.roundHistory.length, 2);
    for (const entry of over.roundHistory) {
      assert.equal(Object.keys(entry.roles).length, 6);
      assert.equal(new Set(Object.values(entry.roles)).size, 6, 'roles stayed unique per round');
      assert.equal(entry.ledger.length, new Set(entry.ledger.map((e) => e.key)).size);
      assert.equal(
        Object.values(entry.scores).reduce((sum, s) => sum + s.totalPoints, 0),
        entry.ledger.reduce((sum, e) => sum + e.amount, 0),
        'every point in the scoreboard came from the ledger'
      );
      for (const s of Object.values(entry.scores)) {
        assert.equal(
          (s.basePoints ?? 0) + (s.bonusPoints ?? 0),
          s.totalPoints,
          'a rank-hunt award and a thief prize together make the round total'
        );
      }
      // Every payout names a seat the server's own end-of-round role table confirms held that
      // rank, so no client can score by claiming an identity it was never dealt.
      for (const award of entry.ledger) {
        if (award.kind === 'kallan_evaded') {
          assert.equal(award.roleId, ROLES.KALLAN);
          assert.equal(entry.roles[award.playerId], ROLES.KALLAN);
          continue;
        }
        assert.equal(award.kind, 'discover');
        assert.equal(
          entry.roles[award.playerId],
          award.roleId,
          'a rung pays the price of the rank the finder actually held'
        );
      }
      const policePay = entry.ledger.find((e) => e.roleId === ROLES.POLICE);
      if (policePay) {
        assert.equal(entry.caught, true, 'the Police is only ever paid for naming the thief');
      }
      assert.equal(entry.discovery.sequence[0], ROLES.RAJA);
      assert.equal(entry.discovery.sequence[entry.discovery.sequence.length - 1], ROLES.KALLAN);
      assert.equal(
        entry.discovery.swaps,
        (entry.discovery.swapHistory || []).length,
        'the audit trail counts every swap that happened'
      );
      assert.equal(entry.discovery.picks, (entry.discovery.selectionHistory || []).length);
    }
    assert.equal(over.players.every((p) => typeof p.score === 'number'), true);
    assert.equal(over.gameWinner.totalScore, over.standings[0].totalScore);
    assert.equal(over.standings[0].totalScore >= over.standings[5].totalScore, true);
    // Bots are scored on the same ledger as humans and stand in the same leaderboard.
    const botRows = over.standings.filter((row) => row.isBot);
    assert.equal(botRows.length, 5, 'every AI seat is on the final leaderboard');
    for (const row of over.standings) {
      assert.equal(
        row.stats.discoveryPoints + row.stats.prizePoints,
        row.totalScore,
        `${row.name}'s leaderboard split adds back up`
      );
    }
    assert.ok(
      botRows.some((row) => row.stats.discoveryPoints > 0),
      'a bot was paid for its own discovery, not a human one'
    );
  } finally {
    client.disconnect();
    app.destroy();
  }
});
