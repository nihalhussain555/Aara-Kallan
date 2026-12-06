import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createAppServer } from '../src/index.js';
import { GAME_PHASES, ROLES } from '../src/game/constants.js';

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

test('Full 4-player Socket.IO multiplayer lifecycle & reconnection', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}`;

  const sockets = Array.from({ length: 4 }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );

  try {
    await Promise.all(sockets.map((s) => waitForEvent(s, 'connect')));

    // 1. Create room
    const createRes = await emitAck(sockets[0], 'create_room', {
      playerName: 'Arjun',
      avatar: 'crown',
      mode: 'friends',
      settings: { totalRounds: 2, turnTimerSeconds: 15, actionTimerSeconds: 10 },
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
    await waitForEvent(
      sockets[0],
      'room_state',
      (r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL
    );

    const rajaSession = playerSessions.find((p) => p.role === ROLES.RAJA);
    const policeSession = playerSessions.find((p) => p.role === ROLES.POLICE);
    const mantriSession = playerSessions.find((p) => p.role === ROLES.MANTRI);
    const kallanSession = playerSessions.find((p) => p.role === ROLES.KALLAN);

    // 8. Raja acknowledges -> COURT_ACTION
    const ackRes = await emitAck(sockets[rajaSession.idx], 'raja_ack', {});
    assert.equal(ackRes.ok, true);

    // 9. Test disconnect + reconnect mid-game for Kallan
    sockets[kallanSession.idx].disconnect();
    const reconnectedSocket = ioc(url, { transports: ['websocket'], forceNew: true });
    await waitForEvent(reconnectedSocket, 'connect');
    const reconRes = await emitAck(reconnectedSocket, 'reconnect', {
      roomCode: code,
      playerId: kallanSession.id,
      reconnectToken: kallanSession.token,
    });
    assert.equal(reconRes.ok, true);
    assert.equal(reconRes.room.roundState.myRole, ROLES.KALLAN);
    sockets[kallanSession.idx] = reconnectedSocket;

    // 10. Police investigates Kallan, Mantri consults
    const polRes = await emitAck(sockets[policeSession.idx], 'police_action', {
      targetId: kallanSession.id,
    });
    assert.equal(polRes.ok, true);
    assert.equal(polRes.isKallan, true);

    const manActRes = await emitAck(sockets[mantriSession.idx], 'mantri_action', {});
    assert.equal(manActRes.ok, true);

    // 11. Wait for MANTRI_GUESS, then submit guess
    await waitForEvent(
      sockets[mantriSession.idx],
      'room_state',
      (r) => r.roundState?.phase === GAME_PHASES.MANTRI_GUESS
    );

    const revealPromise = waitForEvent(sockets[0], 'reveal_roles');
    const scorePromise = waitForEvent(sockets[0], 'update_scores');
    const guessRes = await emitAck(sockets[mantriSession.idx], 'submit_guess', {
      suspectId: kallanSession.id,
    });
    assert.equal(guessRes.ok, true);
    assert.equal(guessRes.correct, true);

    const [revealData, scoreData] = await Promise.all([revealPromise, scorePromise]);
    assert.equal(revealData.caught, true);
    assert.equal(scoreData.totalScores[rajaSession.id], 1000);
    assert.equal(scoreData.totalScores[mantriSession.id], 800);
    assert.equal(scoreData.totalScores[policeSession.id], 600);
    assert.equal(scoreData.totalScores[kallanSession.id], 0);

    // 12. Joining a started room must fail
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

  try {
    await waitForEvent(client, 'connect');
    const createRes = await emitAck(client, 'create_room', {
      playerName: 'Nihal',
      avatar: 'tiger',
      mode: 'ai',
      aiConfig: { playerCount: 6, difficulty: 'hard' },
      settings: { totalRounds: 2, turnTimerSeconds: 12, actionTimerSeconds: 8 },
    });
    assert.equal(createRes.ok, true);
    assert.equal(createRes.room.players.length, 6);

    const rolePromise = waitForEvent(client, 'role_assignment');
    const startRes = await emitAck(client, 'start_game', {});
    assert.equal(startRes.ok, true);
    const assigned = await rolePromise;

    // Wait for RAJA_REVEAL
    const rajaState = await waitForEvent(
      client,
      'room_state',
      (r) => r.roundState?.phase === GAME_PHASES.RAJA_REVEAL,
      6000
    );
    if (rajaState.roundState.rajaId === createRes.playerId) {
      await emitAck(client, 'raja_ack', {});
    }

    // Wait for COURT_ACTION
    const courtState = await waitForEvent(
      client,
      'room_state',
      (r) => r.roundState?.phase === GAME_PHASES.COURT_ACTION,
      6000
    );
    const otherTarget = courtState.players.find(
      (p) => p.id !== createRes.playerId && p.id !== courtState.roundState.rajaId
    );
    if (assigned.role === ROLES.POLICE) {
      await emitAck(client, 'police_action', { targetId: otherTarget.id });
    } else if (assigned.role === ROLES.MANTRI) {
      await emitAck(client, 'mantri_action', { targetId: otherTarget.id });
    }

    // Wait for MANTRI_GUESS (if human is Mantri, submit guess; otherwise AI Mantri guesses automatically)
    const guessState = await waitForEvent(
      client,
      'room_state',
      (r) => r.roundState?.phase === GAME_PHASES.MANTRI_GUESS,
      10000
    );
    if (guessState.roundState.canMantriGuess) {
      const suspect = guessState.players.find(
        (p) => p.id !== createRes.playerId && p.id !== guessState.roundState.rajaId
      );
      await emitAck(client, 'submit_guess', { suspectId: suspect.id });
    }

    const reveal = await waitForEvent(client, 'reveal_roles', () => true, 8000);
    assert.equal(reveal.roundNumber, 1);
    assert.equal(Object.keys(reveal.rolesByPlayerId).length, 6);
  } finally {
    client.disconnect();
    for (const code of [...roomManager.rooms.keys()]) {
      roomManager.destroyRoom(code);
    }
    server.close();
  }
});
