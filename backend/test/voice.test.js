import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createAppServer } from '../src/index.js';

function emitAck(socket, event, payload = {}, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: '__timeout__' }), timeoutMs);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

/** Resolves for a socket that connected before this was called, too. */
function connected(socket, timeoutMs = 5000) {
  if (socket.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('connect', ok);
      reject(new Error('Timed out waiting for connect'));
    }, timeoutMs);
    function ok() {
      clearTimeout(timer);
      resolve();
    }
    socket.on('connect', ok);
  });
}

function waitForEvent(socket, eventName, predicate = () => true, timeoutMs = 5000) {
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
 * Buffers `room_state` pushes so a state that already landed (server emits before the
 * ack resolves) is still matchable.
 */
function watchStates(socket) {
  const states = [];
  socket.on('room_state', (room) => states.push(room));
  return {
    cursor: () => states.length,
    waitForState(predicate, timeoutMs = 5000, fromIndex = 0) {
      return new Promise((resolve, reject) => {
        const scan = () => {
          for (let i = Math.max(0, fromIndex); i < states.length; i += 1) {
            if (predicate(states[i])) return states[i];
          }
          return null;
        };
        const already = scan();
        if (already) {
          resolve(already);
          return;
        }
        const poll = setInterval(() => {
          const hit = scan();
          if (hit) {
            clearInterval(poll);
            clearTimeout(timer);
            resolve(hit);
          }
        }, 20);
        const timer = setTimeout(() => {
          clearInterval(poll);
          reject(new Error('Timed out waiting for room_state'));
        }, timeoutMs);
      });
    },
  };
}

const settle = (ms = 250) => new Promise((r) => setTimeout(r, ms));

function record(socket, eventName) {
  const seen = [];
  socket.on(eventName, (payload) => seen.push(payload));
  return seen;
}

/** `count` humans seated in one friends room. */
async function openRoom(url, count = 4) {
  const sockets = Array.from({ length: count }, () =>
    ioc(url, { transports: ['websocket'], forceNew: true })
  );
  const watchers = sockets.map((s) => watchStates(s));
  await Promise.all(sockets.map((s) => connected(s)));

  const createRes = await emitAck(sockets[0], 'create_room', {
    playerName: 'Host',
    avatar: 'crown',
    mode: 'friends',
    settings: { totalRounds: 1 },
  });
  assert.equal(createRes.ok, true);

  const ids = [createRes.playerId];
  for (let i = 1; i < count; i += 1) {
    const jr = await emitAck(sockets[i], 'join_room', {
      roomCode: createRes.roomCode,
      playerName: `Guest${i}`,
      avatar: 'tiger',
    });
    assert.equal(jr.ok, true);
    ids.push(jr.playerId);
  }
  return { sockets, watchers, ids, code: createRes.roomCode };
}

const voiceCount = (room) => room.players.filter((p) => p.voiceEnabled).length;

test('voice seats are opt-in, server-tracked, and broadcast through room_state', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  const stranger = ioc(url, { transports: ['websocket'], forceNew: true });
  const strangerConnected = connected(stranger);
  const room = await openRoom(url, 3);
  const { sockets, watchers, ids } = room;
  await strangerConnected;

  try {
    // Outside any room there is no voice session to join.
    const homeless = await emitAck(stranger, 'voice_enable', {});
    assert.equal(homeless.ok, false);
    assert.match(homeless.error, /Not in a room/);

    assert.equal((await emitAck(sockets[0], 'voice_disable', {})).ok, true);

    // Mic state cannot be pushed before enabling voice.
    const earlyMic = await emitAck(sockets[1], 'voice_mic', { muted: true });
    assert.equal(earlyMic.ok, false);

    const seatState = await emitAck(sockets[0], 'voice_enable', {});
    assert.equal(seatState.ok, true);
    assert.deepEqual(seatState.peers, []);

    // Second seat joining is told whom to call, and everybody sees the roster.
    const oneSeat = await watchers[2].waitForState((r) => voiceCount(r) === 1);
    assert.equal(oneSeat.players.find((p) => p.id === ids[0]).voiceEnabled, true);
    assert.equal(oneSeat.players.find((p) => p.id === ids[1]).voiceEnabled, false);
    assert.equal(oneSeat.myVoice.enabled, false);

    const seatTwo = await emitAck(sockets[1], 'voice_enable', { micMuted: false });
    assert.equal(seatTwo.peers.length, 1);
    assert.equal(seatTwo.peers[0].playerId, ids[0]);

    const twoSeats = await watchers[0].waitForState((r) => voiceCount(r) === 2);
    assert.equal(twoSeats.myVoice.enabled, true);
    assert.equal(twoSeats.myVoice.micMuted, false);

    // Muting propagates to every other seat.
    const muted = waitForEvent(
      sockets[2],
      'room_state',
      (r) => r.players.find((p) => p.id === ids[1])?.micMuted === true
    );
    const micRes = await emitAck(sockets[1], 'voice_mic', { muted: true });
    assert.equal(micRes.ok, true);
    assert.equal(micRes.micMuted, true);
    assert.ok(await muted);

    // And leaving the voice session clears it.
    const disableCursor = watchers[0].cursor();
    assert.equal((await emitAck(sockets[1], 'voice_disable', {})).ok, true);
    const oneSeatAgain = await watchers[0].waitForState(
      (r) => voiceCount(r) === 1 && r.players.find((p) => p.id === ids[1])?.micMuted === false,
      5000,
      disableCursor
    );
    assert.ok(oneSeatAgain);

    // A stranger in another room must not be able to signal these seats.
    const otherRoom = await emitAck(stranger, 'create_room', {
      playerName: 'Stranger',
      avatar: 'lotus',
      mode: 'friends',
      settings: { totalRounds: 1 },
    });
    assert.equal(otherRoom.ok, true);
    assert.equal((await emitAck(stranger, 'voice_enable', {})).ok, true);

    const leaked = record(sockets[0], 'voice_signal');
    stranger.emit('voice_signal', { to: ids[0], data: { type: 'offer', sdp: 'v=0\r\nx' } });
    // Guessing a player id from another room reaches nobody.
    stranger.emit('voice_signal', { to: otherRoom.playerId, data: { type: 'offer', sdp: 'v=0\r\nx' } });
    await settle();
    assert.equal(leaked.length, 0);
  } finally {
    sockets.forEach((s) => s.disconnect());
    stranger.disconnect();
    for (const code of [...roomManager.rooms.keys()]) roomManager.destroyRoom(code);
    server.close();
  }
});

test('voice signaling relays only between voice-enabled members of the same room', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const room = await openRoom(url, 3);
  const { sockets, watchers, ids } = room;

  try {
    for (const idx of [0, 1]) {
      assert.equal((await emitAck(sockets[idx], 'voice_enable', {})).ok, true);
    }
    await watchers[0].waitForState((r) => voiceCount(r) === 2);

    const toTwo = waitForEvent(
      sockets[1],
      'voice_signal',
      (m) => m.from === ids[0] && m.data.type === 'offer' && m.data.sdp.includes('kallan-voice')
    );
    sockets[0].emit('voice_signal', { to: ids[1], data: { type: 'offer', sdp: 'v=0\r\nkallan-voice' } });
    assert.ok(await toTwo);

    const toZero = waitForEvent(
      sockets[0],
      'voice_signal',
      (m) => m.from === ids[1] && m.data.type === 'candidate'
    );
    sockets[1].emit('voice_signal', {
      to: ids[0],
      data: {
        type: 'candidate',
        candidate: { candidate: 'candidate:1 1 udp 2122260223 127.0.0.1 50000 typ host' },
      },
    });
    assert.ok(await toZero);

    // Seat 2 never enabled voice, so it is not part of the mesh.
    const outsiderIn = record(sockets[2], 'voice_signal');
    sockets[0].emit('voice_signal', { to: ids[2], data: { type: 'offer', sdp: 'v=0\r\nx' } });

    const mesh = record(sockets[1], 'voice_signal');
    // Unknown seat, bogus signal type, and non-object payloads are all dropped.
    sockets[0].emit('voice_signal', { to: 'p-does-not-ex', data: { type: 'offer', sdp: 'v=0\r\nx' } });
    sockets[0].emit('voice_signal', { to: ids[1], data: { type: 'evil', sdp: 'v=0\r\nx' } });
    sockets[0].emit('voice_signal', { to: ids[1], data: 'not-an-object' });
    sockets[0].emit('voice_signal', { to: ids[1] });

    // A seat that left the voice session stops both sending and receiving.
    const disableCursor = watchers[1].cursor();
    assert.equal((await emitAck(sockets[0], 'voice_disable', {})).ok, true);
    await watchers[1].waitForState((r) => voiceCount(r) === 1, 5000, disableCursor);
    sockets[0].emit('voice_signal', { to: ids[1], data: { type: 'offer', sdp: 'v=0\r\nlate' } });
    await settle();

    assert.equal(outsiderIn.length, 0);
    assert.equal(mesh.length, 0, JSON.stringify(mesh));
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const code of [...roomManager.rooms.keys()]) roomManager.destroyRoom(code);
    server.close();
  }
});

test('disconnecting or leaving a room drops the voice seat for everyone', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const room = await openRoom(url, 3);
  const { sockets, watchers, ids } = room;

  try {
    for (const idx of [0, 1, 2]) {
      assert.equal((await emitAck(sockets[idx], 'voice_enable', {})).ok, true);
    }
    const allIn = await watchers[0].waitForState((r) => voiceCount(r) === 3);
    assert.equal(allIn.players.length, 3);

    // Hard network drop: the seat must disappear from the mesh, not linger.
    const dropCursor = watchers[1].cursor();
    sockets[2].disconnect();
    const goneByDrop = await watchers[1].waitForState(
      (r) => !r.players.find((p) => p.id === ids[2])?.voiceEnabled,
      5000,
      dropCursor
    );
    assert.equal(goneByDrop.players.find((p) => p.id === ids[2]).connected, false);

    // A reconnecting seat starts out of voice until the client opts back in.
    assert.equal(goneByDrop.myVoice.enabled, true);

    // Graceful exit: same result through leave_room.
    const dropped = watchers[1].cursor();
    assert.equal((await emitAck(sockets[0], 'leave_room', {})).ok, true);
    const goneByLeave = await watchers[1].waitForState(
      (r) => !r.players.some((p) => p.id === ids[0]),
      5000,
      dropped
    );
    // The dropped socket is still seated in its reconnect grace window, but out of voice.
    assert.equal(goneByLeave.players.length, 2);
    assert.equal(voiceCount(goneByLeave), 1);
  } finally {
    sockets.forEach((s) => s.disconnect());
    for (const code of [...roomManager.rooms.keys()]) roomManager.destroyRoom(code);
    server.close();
  }
});

test('AI rooms expose bots as voice-less seats to the single human', async () => {
  const { server, roomManager } = createAppServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const client = ioc(url, { transports: ['websocket'], forceNew: true });
  const watcher = watchStates(client);

  try {
    await connected(client);
    const created = await emitAck(client, 'create_room', {
      playerName: 'Solo',
      avatar: 'gem',
      mode: 'ai',
      aiConfig: { playerCount: 6, difficulty: 'easy' },
      settings: { totalRounds: 1 },
    });
    assert.equal(created.ok, true);
    assert.equal(created.room.players.length, 6);
    assert.equal(created.room.players.filter((p) => p.isBot).length, 5);
    assert.equal(voiceCount(created.room), 0);

    const res = await emitAck(client, 'voice_enable', {});
    assert.equal(res.ok, true);
    assert.deepEqual(res.peers, []);

    const state = await watcher.waitForState(
      (r) => r.players.every((p) => p.voiceEnabled === !p.isBot)
    );
    assert.equal(state.myVoice.enabled, true);
    assert.equal(voiceCount(state), 1);
  } finally {
    client.disconnect();
    for (const code of [...roomManager.rooms.keys()]) roomManager.destroyRoom(code);
    server.close();
  }
});
