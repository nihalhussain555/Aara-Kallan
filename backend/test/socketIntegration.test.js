import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createAppServer } from '../src/index.js';
import { GAME_PHASES, ROLES, DEFAULT_SCORING } from '../src/game/constants.js';

/** Short but valid server-side phase durations so rounds resolve quickly. */
const FAST_PHASE_TIMERS = {
  roleAssignmentSeconds: 2,
  rajaRevealSeconds: 4,
  courtActionSeconds: 20,
  policeIdentifySeconds: 8,
  mantriGuessSeconds: 10,
  revealSeconds: 3,
  roundResultsSeconds: 3,
};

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

/**
 * Buffers every `room_state` a socket receives. Server handlers often emit state before
 * resolving the ack, so tests must be able to read states that already arrived.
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

test('Full 4-player Socket.IO multiplayer lifecycle & reconnection', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  const sockets = Array.from({ length: 4 }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchRoomStates(s));

  try {
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));

    // 1. Create room
    const createRes = await emitAck(sockets[0], 'create_room', {
      playerName: 'Arjun',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 2, phaseTimers: FAST_PHASE_TIMERS },
    });
    assert.equal(createRes.ok, true);
    assert.match(createRes.roomCode, /^[A-Z0-9]{6}$/);
    const code = createRes.roomCode;

    // 2. Invalid room code rejected
    const badJoin = await emitAck(sockets[1], 'join_room', {
      roomCode: 'ZZZZZZ',
      playerName: 'Meera',
    });
    assert.equal(badJoin.ok, false);

    // 3. Join remaining 3 players
    const joins = [];
    for (let i = 1; i < 4; i += 1) {
      const jr = await emitAck(sockets[i], 'join_room', {
        roomCode: code,
        playerName: `Player${i + 1}`,
        avatar: 'tiger',
      });
      assert.equal(jr.ok, true);
      joins.push(jr);
    }

    // 4. Host cannot start until everyone is ready
    const prematureStart = await emitAck(sockets[0], 'start_game', {});
    assert.equal(prematureStart.ok, false);

    // 5. Mark all guests ready
    for (let i = 1; i < 4; i += 1) {
      const rr = await emitAck(sockets[i], 'player_ready', { ready: true });
      assert.equal(rr.ok, true);
    }

    // 6. Start game & verify private role_assignment
    const rolePromises = sockets.map((s) => waitForEvent(s, 'role_assignment'));
    const startRes = await emitAck(sockets[0], 'start_game', {});
    assert.equal(startRes.ok, true);
    const assigned = await Promise.all(rolePromises);

    const allAssignedRoles = assigned.map((a) => a.role);
    assert.ok(allAssignedRoles.includes(ROLES.RAJA));
    assert.ok(allAssignedRoles.includes(ROLES.MANTRI));
    assert.ok(allAssignedRoles.includes(ROLES.POLICE));
    assert.ok(allAssignedRoles.includes(ROLES.KALLAN));

    const playerSessions = [
      { idx: 0, id: createRes.playerId, token: createRes.reconnectToken, role: assigned[0].role },
      ...joins.map((j, k) => ({
        idx: k + 1,
        id: j.playerId,
        token: j.reconnectToken,
        role: assigned[k + 1].role,
      })),
    ];

    // 7. Wait for RAJA_REVEAL
    await watchers[0].waitForState((r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL);

    const rajaSession = playerSessions.find((p) => p.role === ROLES.RAJA);
    const policeSession = playerSessions.find((p) => p.role === ROLES.POLICE);
    const mantriSession = playerSessions.find((p) => p.role === ROLES.MANTRI);
    const kallanSession = playerSessions.find((p) => p.role === ROLES.KALLAN);

    // 8. Raja acknowledges -> COURT_ACTION
    const ackRes = await emitAck(sockets[rajaSession.idx], 'raja_ack', {});
    assert.equal(ackRes.ok, true);

    // 9. Every client receives the identical server-side deadline for the phase
    const courtStates = await Promise.all(
      watchers.map((w) =>
        w.waitForState(
          (r) => r.roundState?.phase === GAME_PHASES.COURT_ACTION,
          12000,
          'COURT_ACTION state'
        )
      )
    );
    const courtDeadline = courtStates[0].roundState.phaseDeadline;
    assert.ok(courtDeadline > Date.now());
    for (const state of courtStates) {
      assert.equal(state.roundState.phaseDeadline, courtDeadline);
      assert.ok(Math.abs(state.serverTime - Date.now()) < 5000);
    }
    assert.equal(courtStates[0].timerWarningSeconds > 0, true);

    // 10. Test disconnect + reconnect mid-game for Kallan (timer must NOT restart)
    sockets[kallanSession.idx].disconnect();
    const reconnectedSocket = ioc(url, { transports: ['websocket'], forceNew: true });
    watchers[kallanSession.idx] = watchRoomStates(reconnectedSocket);
    await waitForEvent(reconnectedSocket, 'connect');
    const reconRes = await emitAck(reconnectedSocket, 'reconnect', {
      roomCode: code,
      playerId: kallanSession.id,
      reconnectToken: kallanSession.token,
    });
    assert.equal(reconRes.ok, true);
    assert.equal(reconRes.room.roundState.myRole, ROLES.KALLAN);
    assert.equal(reconRes.room.roundState.phase, GAME_PHASES.COURT_ACTION);
    assert.equal(reconRes.room.roundState.phaseDeadline, courtDeadline);
    sockets[kallanSession.idx] = reconnectedSocket;

    // 11. Police cannot identify before their own phase starts
    const earlyIdentify = await emitAck(sockets[policeSession.idx], 'police_identify', {
      targetId: kallanSession.id,
    });
    assert.equal(earlyIdentify.ok, false);

    // 12. Mantri completes the court action -> POLICE_IDENTIFY
    const manActRes = await emitAck(sockets[mantriSession.idx], 'mantri_action', {});
    assert.equal(manActRes.ok, true);

    const identifyState = await watchers[policeSession.idx].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.POLICE_IDENTIFY,
      12000,
      'POLICE_IDENTIFY state'
    );
    assert.equal(identifyState.roundState.canPoliceIdentify, true);
    assert.deepEqual(
      [...identifyState.roundState.policeSuspectIds].sort(),
      [mantriSession.id, kallanSession.id].sort()
    );
    // Hidden roles stay hidden during the identification turn
    assert.equal(identifyState.roundState.revealedRoles, null);

    // 13. Only the Police acts, and not on themselves or the Raja
    const wrongActor = await emitAck(sockets[mantriSession.idx], 'police_identify', {
      targetId: kallanSession.id,
    });
    assert.equal(wrongActor.ok, false);
    const selfIdentify = await emitAck(sockets[policeSession.idx], 'police_identify', {
      targetId: policeSession.id,
    });
    assert.equal(selfIdentify.ok, false);
    const rajaIdentify = await emitAck(sockets[policeSession.idx], 'police_identify', {
      targetId: rajaSession.id,
    });
    assert.equal(rajaIdentify.ok, false);

    // 14. Police names the Kallan -> round ends immediately with the reveal
    const revealPromise = waitForEvent(sockets[0], 'reveal_roles');
    const scorePromise = waitForEvent(sockets[0], 'update_scores');
    const identifyRes = await emitAck(sockets[policeSession.idx], 'police_identify', {
      targetId: kallanSession.id,
    });
    assert.equal(identifyRes.ok, true);
    assert.equal(identifyRes.correct, true);
    assert.equal(identifyRes.endsRound, true);

    // 15. Repeat submissions after the round already resolved are rejected
    const duplicate = await emitAck(sockets[policeSession.idx], 'police_identify', {
      targetId: kallanSession.id,
    });
    assert.equal(duplicate.ok, false);

    const lateGuess = await emitAck(sockets[mantriSession.idx], 'submit_guess', {
      suspectId: kallanSession.id,
    });
    assert.equal(lateGuess.ok, false);

    const [revealData, scoreData] = await Promise.all([revealPromise, scorePromise]);
    assert.equal(revealData.caught, true);
    assert.equal(revealData.caughtBy, ROLES.POLICE);
    assert.equal(revealData.identification.correct, true);
    assert.equal(revealData.rolesByPlayerId[kallanSession.id], ROLES.KALLAN);
    assert.equal(scoreData.totalScores[rajaSession.id], DEFAULT_SCORING.raja);
    assert.equal(scoreData.totalScores[mantriSession.id], DEFAULT_SCORING.mantriAssist);
    assert.equal(
      scoreData.totalScores[policeSession.id],
      DEFAULT_SCORING.policeCatch + DEFAULT_SCORING.policePatrolBonus
    );
    assert.equal(scoreData.totalScores[kallanSession.id], DEFAULT_SCORING.kallanCaught);

    // 16. Joining a started room must fail
    const extraSocket = ioc(url, { transports: ['websocket'], forceNew: true });
    await waitForEvent(extraSocket, 'connect');
    const lateJoin = await emitAck(extraSocket, 'join_room', {
      roomCode: code,
      playerName: 'LateComer',
    });
    assert.equal(lateJoin.ok, false);
    extraSocket.disconnect();
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const code of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(code);
    }
    server.close();
  }
});

test('AI mode 6-player match completes a full round cleanly', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;
  const client = ioc(url, { transports: ['websocket'], forceNew: true });
  const watcher = watchRoomStates(client);

  try {
    await waitForEvent(client, 'connect');
    const createRes = await emitAck(client, 'create_room', {
      playerName: 'Nihal',
      avatar: 'tiger',
      mode: 'ai',
      aiConfig: { playerCount: 6, difficulty: 'hard' },
      settings: { totalRounds: 2, phaseTimers: FAST_PHASE_TIMERS },
    });
    assert.equal(createRes.ok, true);
    assert.equal(createRes.room.players.length, 6);

    const rolePromise = waitForEvent(client, 'role_assignment');
    const revealPromise = waitForEvent(client, 'reveal_roles', () => true, 40000);
    const startRes = await emitAck(client, 'start_game', {});
    assert.equal(startRes.ok, true);
    const assigned = await rolePromise;

    // AI-controlled seats act on their own schedule, so read buffered states.
    const rajaState = await watcher.waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL,
      8000,
      'RAJA_REVEAL state'
    );
    if (rajaState.roundState.rajaId === createRes.playerId) {
      await emitAck(client, 'raja_ack', {});
    }

    // COURT_ACTION: the Mantri inspects a suspect (human here, otherwise a bot).
    const courtState = await watcher.waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.COURT_ACTION,
      8000,
      'COURT_ACTION state'
    );
    if (assigned.role === ROLES.MANTRI) {
      const otherTarget = courtState.players.find(
        (p) => p.id !== createRes.playerId && p.id !== courtState.roundState.rajaId
      );
      await emitAck(client, 'mantri_action', { targetId: otherTarget.id });
    }

    // POLICE_IDENTIFY follows the court action; the AI Police acts on its own timer.
    const identifyState = await watcher.waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.POLICE_IDENTIFY,
      15000,
      'POLICE_IDENTIFY state'
    );
    if (identifyState.roundState.canPoliceIdentify) {
      const res = await emitAck(client, 'police_identify', {
        targetId: identifyState.roundState.policeSuspectIds[0],
      });
      assert.equal(res.ok, true);
    }

    // A correct Police identification ends the round outright; otherwise the
    // Mantri (human or AI) still gets the accusation turn.
    const postIdentifyPhases = [
      GAME_PHASES.MANTRI_GUESS,
      GAME_PHASES.REVEAL_ROLES,
      GAME_PHASES.ROUND_RESULTS,
    ];
    const nextState = await watcher.waitForState(
      (r) => postIdentifyPhases.includes(r.roundState?.phase),
      15000,
      'post-identification state'
    );
    if (
      nextState.roundState.phase === GAME_PHASES.MANTRI_GUESS &&
      nextState.roundState.canMantriGuess
    ) {
      const suspect = nextState.players.find(
        (p) => p.id !== createRes.playerId && p.id !== nextState.roundState.rajaId
      );
      const guessRes = await emitAck(client, 'submit_guess', { suspectId: suspect.id });
      assert.equal(guessRes.ok, true);
    }

    const reveal = await revealPromise;
    assert.equal(reveal.roundNumber, 1);
    assert.equal(Object.keys(reveal.rolesByPlayerId).length, 6);
    assert.ok([ROLES.POLICE, ROLES.MANTRI].includes(reveal.caughtBy) || reveal.caughtBy === null);
  } finally {
    client.disconnect();
    for (const code of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(code);
    }
    server.close();
  }
});

test('Custom rounds: validation, mid-game lock, auto-progression, cumulative scores, and play again', async () => {
  const { server, roomManager } = createAppServer({ clientUrls: ['http://127.0.0.1'] });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  const sockets = Array.from({ length: 4 }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchRoomStates(s));

  try {
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));

    // Invalid custom round count rejected on create_room
    const badCreate = await emitAck(sockets[0], 'create_room', {
      playerName: 'Host',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 55 },
    });
    assert.equal(badCreate.ok, false);

    // Valid custom round count (e.g., 25) accepted, then updated to 2 in lobby
    const createRes = await emitAck(sockets[0], 'create_room', {
      playerName: 'Host',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 25, phaseTimers: FAST_PHASE_TIMERS },
    });
    assert.equal(createRes.ok, true);
    assert.equal(createRes.room.settings.totalRounds, 25);
    assert.equal(createRes.room.settings.phaseTimers.policeIdentifySeconds, 8);

    const code = createRes.roomCode;
    const playerIds = [createRes.playerId];
    for (let i = 1; i < 4; i += 1) {
      const jr = await emitAck(sockets[i], 'join_room', {
        roomCode: code,
        playerName: `Guest${i}`,
        avatar: 'tiger',
      });
      assert.equal(jr.ok, true);
      assert.equal(jr.room.settings.totalRounds, 25);
      playerIds.push(jr.playerId);
      await emitAck(sockets[i], 'player_ready', { ready: true });
    }

    // Non-host cannot change settings
    const guestUpdate = await emitAck(sockets[1], 'update_settings', {
      settings: { totalRounds: 3 },
    });
    assert.equal(guestUpdate.ok, false);

    // Host cannot set invalid round count (0 or 51)
    const badUpdate = await emitAck(sockets[0], 'update_settings', {
      settings: { totalRounds: 51 },
    });
    assert.equal(badUpdate.ok, false);

    // Host updates round count to 2 before game starts -> guests receive updated setting
    const guestSyncPromise = waitForEvent(
      sockets[1],
      'room_state',
      (r) => r.settings.totalRounds === 2
    );
    const goodUpdate = await emitAck(sockets[0], 'update_settings', {
      settings: { totalRounds: 2 },
    });
    assert.equal(goodUpdate.ok, true);
    const syncedGuestRoom = await guestSyncPromise;
    assert.equal(syncedGuestRoom.settings.totalRounds, 2);

    // A partial phase-timer update keeps the other timers configured
    const timerUpdate = await emitAck(sockets[0], 'update_settings', {
      settings: { phaseTimers: { courtActionSeconds: 12 } },
    });
    assert.equal(timerUpdate.ok, true);
    assert.equal(timerUpdate.settings.phaseTimers.courtActionSeconds, 12);
    assert.equal(timerUpdate.settings.phaseTimers.mantriGuessSeconds, 10);

    // Helper to play a full round and return round scores
    async function playRound(expectedRoundNumber) {
      const rolePromises = sockets.map((s) =>
        waitForEvent(s, 'role_assignment', (d) => d.roundNumber === expectedRoundNumber, 15000)
      );
      if (expectedRoundNumber === 1) {
        const startRes = await emitAck(sockets[0], 'start_game', {});
        assert.equal(startRes.ok, true);
      }
      const assigned = await Promise.all(rolePromises);

      // Cannot change round count after game starts
      const midGameUpdate = await emitAck(sockets[0], 'update_settings', {
        settings: { totalRounds: 10 },
      });
      assert.equal(midGameUpdate.ok, false);

      await watchers[0].waitForState(
        (r) =>
          r.roundState?.roundNumber === expectedRoundNumber &&
          r.roundState?.phase === GAME_PHASES.RAJA_REVEAL,
        10000,
        `round ${expectedRoundNumber} RAJA_REVEAL`
      );

      const byRole = (role) => {
        const idx = assigned.findIndex((a) => a.role === role);
        return { idx, id: playerIds[idx] };
      };
      const raja = byRole(ROLES.RAJA);
      const police = byRole(ROLES.POLICE);
      const mantri = byRole(ROLES.MANTRI);
      const kallan = byRole(ROLES.KALLAN);

      await emitAck(sockets[raja.idx], 'raja_ack', {});
      await emitAck(sockets[mantri.idx], 'mantri_action', {});

      await watchers[police.idx].waitForState(
        (r) =>
          r.roundState?.roundNumber === expectedRoundNumber &&
          r.roundState?.phase === GAME_PHASES.POLICE_IDENTIFY,
        10000,
        `round ${expectedRoundNumber} POLICE_IDENTIFY`
      );

      const scorePromise = waitForEvent(
        sockets[0],
        'update_scores',
        (d) => d.roundNumber === expectedRoundNumber,
        10000
      );
      // One identification settles the round: the Police names the actual Kallan.
      const identifyRes = await emitAck(sockets[police.idx], 'police_identify', {
        targetId: kallan.id,
      });
      assert.equal(identifyRes.ok, true);
      assert.equal(identifyRes.correct, true);
      assert.equal(identifyRes.endsRound, true);

      // The round is closed, so the Mantri gets no accusation window.
      const mantriLate = await emitAck(sockets[mantri.idx], 'submit_guess', {
        suspectId: kallan.id,
      });
      assert.equal(mantriLate.ok, false);
      return scorePromise;
    }

    // Round 1 plays -> enters ROUND_RESULTS -> automatically starts Round 2!
    const roundResultsPromise = watchers[0].waitForState(
      (r) => r.roundState?.roundNumber === 1 && r.roundState?.phase === GAME_PHASES.ROUND_RESULTS,
      10000,
      'round 1 ROUND_RESULTS'
    );
    const round1Scores = await playRound(1);
    const round1TotalSum = Object.values(round1Scores.totalScores).reduce((a, b) => a + b, 0);
    assert.ok(round1TotalSum > 0);
    const roundResultsState = await roundResultsPromise;
    assert.ok(roundResultsState.roundState.phaseDeadline > Date.now());

    // Wait for Round 2 to auto-start and finish
    const gameOverPromise = watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 4,
      30000,
      'GAME_OVER'
    );
    const round2Scores = await playRound(2);
    const round2TotalSum = Object.values(round2Scores.totalScores).reduce((a, b) => a + b, 0);
    assert.ok(round2TotalSum > round1TotalSum);

    const gameOverRoom = await gameOverPromise;
    assert.equal(gameOverRoom.roundHistory.length, 2);
    assert.equal(gameOverRoom.settings.totalRounds, 2);
    assert.ok(gameOverRoom.standings[0].totalScore >= gameOverRoom.standings[1].totalScore);

    // Play Again preserves settings (totalRounds === 2) and resets scores
    const lobbyStartIndex = watchers[0].cursor();
    const playAgainRes = await emitAck(sockets[0], 'play_again', {});
    assert.equal(playAgainRes.ok, true);
    const lobbyAgain = await watchers[0].waitForState(
      (r) => r.status === 'LOBBY',
      10000,
      'LOBBY after play again',
      lobbyStartIndex
    );
    assert.equal(lobbyAgain.settings.totalRounds, 2);
    assert.ok(lobbyAgain.players.every((p) => p.score === 0));
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const code of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(code);
    }
    server.close();
  }
});

test('Expired Police and Mantri turns are settled by the server watchdog, not stranded', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  const sockets = Array.from({ length: 4 }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchRoomStates(s));

  try {
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));
    const createRes = await emitAck(sockets[0], 'create_room', {
      playerName: 'Host',
      avatar: 'crown',
      mode: 'friends',
      settings: {
        totalRounds: 1,
        phaseTimers: {
          courtActionSeconds: 8,
          policeIdentifySeconds: 8,
          mantriGuessSeconds: 10,
          revealSeconds: 3,
          roundResultsSeconds: 3,
        },
      },
    });
    assert.equal(createRes.ok, true);
    const code = createRes.roomCode;
    const playerIds = [createRes.playerId];
    for (let i = 1; i < 4; i += 1) {
      const jr = await emitAck(sockets[i], 'join_room', {
        roomCode: code,
        playerName: `Idle${i}`,
        avatar: 'lotus',
      });
      assert.equal(jr.ok, true);
      playerIds.push(jr.playerId);
      await emitAck(sockets[i], 'player_ready', { ready: true });
    }

    const rolePromises = sockets.map((s) => waitForEvent(s, 'role_assignment'));
    assert.equal((await emitAck(sockets[0], 'start_game', {})).ok, true);
    const assigned = await Promise.all(rolePromises);
    const idxOf = (role) => assigned.findIndex((a) => a.role === role);
    const rajaIdx = idxOf(ROLES.RAJA);
    const mantriIdx = idxOf(ROLES.MANTRI);
    const policeIdx = idxOf(ROLES.POLICE);
    const kallanId = playerIds[idxOf(ROLES.KALLAN)];

    await watchers[0].waitForState((r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL);
    await emitAck(sockets[rajaIdx], 'raja_ack', {});
    await watchers[mantriIdx].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.COURT_ACTION
    );
    await emitAck(sockets[mantriIdx], 'mantri_action', {});

    // The Police never submits: the deadline must expire the identification cleanly.
    const guessState = await watchers[policeIdx].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.MANTRI_GUESS,
      20000,
      'MANTRI_GUESS after the Police timer'
    );
    assert.equal(guessState.roundState.policeIdentification.expired, true);
    assert.equal(guessState.roundState.canPoliceIdentify, false);

    const mantriTurnState = await watchers[mantriIdx].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.MANTRI_GUESS && r.roundState.canMantriGuess,
      20000,
      'Mantri accusation turn opened'
    );
    assert.equal(mantriTurnState.roundState.canMantriGuess, true);

    // The Mantri never submits either: the round must still resolve and finish.
    const revealPromise = waitForEvent(sockets[0], 'reveal_roles', () => true, 20000);
    const gameOverPromise = watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER' && r.standings?.length === 4,
      25000,
      'GAME_OVER after forced accusation'
    );

    const reveal = await revealPromise;
    assert.equal(reveal.guess.mantriId, playerIds[mantriIdx]);
    assert.equal(reveal.caughtBy, ROLES.MANTRI);
    assert.equal(typeof reveal.caught, 'boolean');

    // Once the court has forced the accusation, the Mantri can no longer act.
    const lateGuess = await emitAck(sockets[mantriIdx], 'submit_guess', { suspectId: kallanId });
    assert.equal(lateGuess.ok, false);

    const gameOverRoom = await gameOverPromise;
    assert.equal(gameOverRoom.roundHistory.length, 1);
    assert.equal(gameOverRoom.roundHistory[0].caughtBy, ROLES.MANTRI);
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const code of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(code);
    }
    server.close();
  }
});

test('A mid-game exit below the player minimum ends the match instead of killing the room', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  const sockets = Array.from({ length: 4 }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchRoomStates(s));

  try {
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));
    const createRes = await emitAck(sockets[0], 'create_room', {
      playerName: 'Host',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 2, phaseTimers: FAST_PHASE_TIMERS },
    });
    assert.equal(createRes.ok, true);
    const code = createRes.roomCode;
    const playerIds = [createRes.playerId];
    for (let i = 1; i < 4; i += 1) {
      const jr = await emitAck(sockets[i], 'join_room', {
        roomCode: code,
        playerName: `Guest${i}`,
        avatar: 'lotus',
      });
      assert.equal(jr.ok, true);
      playerIds.push(jr.playerId);
      await emitAck(sockets[i], 'player_ready', { ready: true });
    }

    const rolePromises = sockets.map((s) => waitForEvent(s, 'role_assignment'));
    assert.equal((await emitAck(sockets[0], 'start_game', {})).ok, true);
    const assigned = await Promise.all(rolePromises);
    const idxOf = (role) => assigned.findIndex((a) => a.role === role);
    const kallanId = playerIds[idxOf(ROLES.KALLAN)];

    await watchers[0].waitForState((r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL);
    await emitAck(sockets[idxOf(ROLES.RAJA)], 'raja_ack', {});
    await emitAck(sockets[idxOf(ROLES.MANTRI)], 'mantri_action', {});
    await watchers[idxOf(ROLES.POLICE)].waitForState(
      (r) => r.roundState?.phase === GAME_PHASES.POLICE_IDENTIFY
    );
    assert.equal(
      (await emitAck(sockets[idxOf(ROLES.POLICE)], 'police_identify', { targetId: kallanId })).ok,
      true
    );

    // Round 1 has resolved. While the results screen is up, a guest walks out, so the
    // room is left with three players and round 2 cannot be dealt.
    await watchers[0].waitForState((r) => r.roundState?.phase === GAME_PHASES.ROUND_RESULTS);
    assert.equal((await emitAck(sockets[3], 'leave_room', {})).ok, true);

    const gameOver = await watchers[0].waitForState(
      (r) => r.status === 'GAME_OVER',
      20000,
      'GAME_OVER after the room dropped below four players'
    );
    assert.equal(gameOver.players.length, 3);
    assert.equal(gameOver.roundState.roundNumber, 1);
    assert.equal(gameOver.roundHistory.length, 1);
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const c of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(c);
    }
    server.close();
  }
});
