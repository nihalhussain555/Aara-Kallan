/**
 * Voice chat signaling.
 *
 * Audio never touches this server: the browser peers exchange media directly over
 * WebRTC. The backend only tracks who has opted into the room's voice session and
 * relays SDP/ICE messages between members of the same room, so a player of another
 * room (or a bot, or someone outside any room) can neither receive nor inject signal.
 */

const SIGNAL_TYPES = new Set(['offer', 'answer', 'candidate']);
/** An SDP blob for an audio-only session stays well below this; anything larger is abuse. */
const MAX_SIGNAL_BYTES = 64 * 1024;


function signalLooksValid(data) {
  if (!data || typeof data !== 'object') return false;
  if (!SIGNAL_TYPES.has(data.type)) return false;
  if (data.type === 'candidate') {
    return !data.candidate || typeof data.candidate === 'object' || typeof data.candidate === 'string';
  }
  return typeof data.sdp === 'string' && data.sdp.length > 0 && data.sdp.length < MAX_SIGNAL_BYTES;
}


export function attachVoiceHandlers({ socket, io, roomManager, emitRoomState }) {
  const voiceSeat = () => {
    const ctx = roomManager.getBySocket(socket.id);
    if (!ctx) return { error: 'Not in a room.' };
    if (ctx.player.isBot) return { error: 'AI players have no microphone.' };
    return ctx;
  };

  
  socket.on('voice_enable', (payload = {}, ack) => {
    const ctx = voiceSeat();
    if (ctx.error) {
      if (typeof ack === 'function') ack({ ok: false, error: ctx.error });
      return;
    }
    const { room, player } = ctx;
    player.voiceEnabled = true;
    player.micMuted = Boolean(payload.micMuted);
    // The rest of the room reads voice membership from room_state and opens a peer
    // connection to this seat, so there is only one source of truth for the mesh.
    emitRoomState(room);
    if (typeof ack === 'function') {
      ack({
        ok: true,
        micMuted: player.micMuted,
        peers: room.players
          .filter((p) => !p.isBot && p.voiceEnabled && p.id !== player.id)
          .map((p) => ({ playerId: p.id, micMuted: Boolean(p.micMuted) })),
      });
    }
  });

  socket.on('voice_disable', (_payload = {}, ack) => {
    const ctx = voiceSeat();
    if (ctx.error) {
      if (typeof ack === 'function') ack({ ok: false, error: ctx.error });
      return;
    }
    const { room, player } = ctx;
    player.voiceEnabled = false;
    player.micMuted = false;
    emitRoomState(room);
    if (typeof ack === 'function') ack({ ok: true, voiceEnabled: false });
  });

  socket.on('voice_mic', (payload = {}, ack) => {
    const ctx = voiceSeat();
    if (ctx.error) {
      if (typeof ack === 'function') ack({ ok: false, error: ctx.error });
      return;
    }
    const { room, player } = ctx;
    if (!player.voiceEnabled) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Voice chat is not enabled.' });
      return;
    }
    player.micMuted = Boolean(payload.muted);
    emitRoomState(room);
    if (typeof ack === 'function') ack({ ok: true, micMuted: player.micMuted });
  });

  socket.on('voice_signal', (payload = {}) => {
    const ctx = voiceSeat();
    if (ctx.error) return;
    const { room, player } = ctx;
    if (!player.voiceEnabled) return;

    const targetId = typeof payload.to === 'string' ? payload.to : '';
    const target = room.players.find(
      (p) => p.id === targetId && !p.isBot && p.voiceEnabled && p.connected && p.socketId
    );
    // Unknown seat, a bot, or somebody who left the voice session: drop it silently.
    if (!target || target.id === player.id) return;
    if (!signalLooksValid(payload.data)) return;

    const targetSocket = io.sockets.sockets.get(target.socketId);
    if (!targetSocket) return;
    targetSocket.emit('voice_signal', { from: player.id, data: payload.data });
  });
}
