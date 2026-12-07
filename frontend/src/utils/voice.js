import { getSocket } from './socket';
import { ICE_SERVERS } from './env';

/**
 * Room voice chat: a WebRTC full mesh of audio-only peer connections, signalled over
 * the existing Socket.IO room channel. Audio flows browser-to-browser and never touches
 * the server, which only relays SDP/ICE between members of the same room.
 *
 * A mesh (rather than one relay stream) is what lets every human speak at the same time
 * and be heard by everyone else. With the room cap of 10 players a seat holds at most 9
 * audio connections, which is well inside what browsers handle; an SFU would only pay off
 * for much larger rooms and would need a media server this deployment does not have.
 */

const SAMPLE_INTERVAL_MS = 100;
const SPEAK_RMS_THRESHOLD = 0.012;
/** Holds the speaking ring briefly after the voice stops so it does not strobe. */
const SPEAK_HOLD_MS = 450;
const FFT_SIZE = 512;

export const VOICE_ERRORS = {
  unsupported:
    'This browser does not support WebRTC voice chat. Try the latest Chrome, Edge, Firefox or Safari.',
  insecure:
    'Voice chat needs a secure page. Open this room over HTTPS (or localhost) and try again.',
  denied:
    'Microphone blocked. Click the padlock / camera icon in the address bar, allow microphone access for this site, then turn voice chat on again.',
  nomic: 'No microphone found. Plug one in or pick a different input device in your browser settings.',
  busy: 'Your microphone is already in use by another app or tab. Close it and try again.',
  runtime: 'Could not reach the other players. Check your connection and try again.',
};

export function describeVoiceSupport() {
  if (typeof window === 'undefined') {
    return { supported: false, secureContext: false, reason: 'unsupported' };
  }
  const hasRtc = typeof window.RTCPeerConnection === 'function';
  const hasMic = Boolean(navigator.mediaDevices?.getUserMedia);
  const secureContext = window.isSecureContext !== false;
  return {
    supported: hasRtc && hasMic,
    secureContext,
    reason: !secureContext ? 'insecure' : hasRtc && hasMic ? null : 'unsupported',
  };
}

function micErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return VOICE_ERRORS.denied;
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return VOICE_ERRORS.nomic;
    case 'NotReadableError':
    case 'AbortError':
    case 'TrackStartError':
      return VOICE_ERRORS.busy;
    case 'OverconstrainedError':
      return 'No microphone matches the requested settings. Try again after changing your input device.';
    default:
      return VOICE_ERRORS.runtime;
  }
}

export class VoiceClient {
  constructor({ onChange, socketProvider } = {}) {
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
    this.socketProvider = typeof socketProvider === 'function' ? socketProvider : getSocket;
    this.socket = null;
    this.selfId = null;
    this.roomCode = null;
    this.peers = new Map();
    this.localStream = null;
    this.audioCtx = null;
    this.analyserCache = new Map();
    this.joined = false;
    this.starting = false;
    this.micMuted = false;
    this.speakerMuted = false;
    this.volume = 1;
    this.error = null;
    this.speaking = {};
    this.spokeAt = {};
    this.sampleTimer = null;
    this.awaitingGesture = false;
    this.roster = [];
    this.destroyed = false;
    this.reclaiming = false;
    this.enabledOnce = false;

    this.handleSignalMessage = this.handleSignalMessage.bind(this);
    this.handleSocketReconnect = this.handleSocketReconnect.bind(this);
    this.handleSocketDisconnect = this.handleSocketDisconnect.bind(this);
    this.unlockOnGesture = this.unlockOnGesture.bind(this);
  }

  bindSocket() {
    if (!this.socket) this.socket = this.socketProvider();
    if (this.bound) return;
    this.bound = true;
    this.socket.on('voice_signal', this.handleSignalMessage);
    this.socket.io.on('reconnect', this.handleSocketReconnect);
    // A manual reconnect (or a tab that wakes up) only guarantees the socket-level event,
    // so treat both as the same "signalling is back, re-claim the seat" signal.
    this.socket.on('connect', this.handleSocketReconnect);
    this.socket.on('disconnect', this.handleSocketDisconnect);
  }

  /** Ack-bearing emit on this client's own socket (a test harness may pass a second one). */
  emitAck(event, payload = {}, timeoutMs = 6000) {
    return new Promise((resolve) => {
      if (!this.socket) {
        resolve({ ok: false, error: VOICE_ERRORS.runtime });
        return;
      }
      const timer = setTimeout(() => resolve({ ok: false, error: 'Server timed out.' }), timeoutMs);
      this.socket.emit(event, payload, (res) => {
        clearTimeout(timer);
        resolve(res || { ok: false, error: 'Empty server response.' });
      });
    });
  }

  snapshot() {
    const peerStates = {};
    for (const [id, peer] of this.peers) {
      peerStates[id] = { connectionState: peer.pc.connectionState || 'new', speaking: Boolean(this.speaking[id]) };
    }
    return {
      joined: this.joined,
      starting: this.starting,
      status: this.status(),
      error: this.error,
      micMuted: this.micMuted,
      speakerMuted: this.speakerMuted,
      volume: this.volume,
      speaking: { ...this.speaking },
      peers: peerStates,
      peerCount: this.peers.size,
      awaitingGesture: this.awaitingGesture,
      supported: describeVoiceSupport(),
    };
  }

  status() {
    if (!this.joined) return 'off';
    if (!this.socket?.connected) return 'disconnected';
    const states = [...this.peers.values()].map((p) => p.pc.connectionState);
    if (states.length === 0) return 'connected';
    if (states.some((s) => s === 'connected')) return 'connected';
    if (states.some((s) => s === 'failed')) return 'error';
    return 'connecting';
  }

  notify() {
    if (this.destroyed) return;
    this.onChange(this.snapshot());
  }

  async enable({ selfId, micMuted = false, speakerMuted = false, volume = 1, roster = [] }) {
    if (this.joined) return { ok: true };
    this.starting = true;
    this.notify();
    const support = describeVoiceSupport();
    if (!support.supported || !support.secureContext) {
      this.starting = false;
      this.error = support.secureContext ? VOICE_ERRORS.unsupported : VOICE_ERRORS.insecure;
      this.notify();
      return { ok: false, error: this.error };
    }

    this.selfId = selfId;
    this.speakerMuted = speakerMuted;
    this.volume = volume;
    this.bindSocket();
    // Mobile browsers only hand out audio playback inside a gesture; opening the audio
    // graph here (enable() is always click-driven) unlocks it for the whole session.
    this.ensureAudioContext();

    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (err) {
      this.starting = false;
      this.error = micErrorMessage(err);
      this.notify();
      return { ok: false, error: this.error };
    }

    const res = await this.emitAck('voice_enable', { micMuted });
    this.starting = false;
    if (!res.ok) {
      this.stopLocalStream();
      this.error = res.error || VOICE_ERRORS.runtime;
      this.notify();
      return { ok: false, error: this.error };
    }

    this.micMuted = Boolean(res.micMuted);
    this.applyMicMuted();
    this.joined = true;
    this.enabledOnce = true;
    this.error = null;
    this.sync(roster.length ? roster : null);
    this.startSampling();
    this.notify();
    return { ok: true };
  }

  /**
   * Reconciles the mesh with the voice-enabled humans of the room. Joining a seat opens a
   * peer connection; a seat leaving, muting out of the room, or dropping closes it.
   */
  sync(roster) {
    // Remember the roster even before the seat exists: the server's room_state for our
    // own voice_enable can land ahead of the ack, and that list is who we must call.
    if (roster) {
      this.roster = roster;
    }
    if (!this.joined) {
      this.tryReclaimSeat();
      return;
    }
    const wanted = new Set(
      this.roster
        .filter((p) => p.voiceEnabled && !p.isBot && p.connected !== false && p.playerId !== this.selfId)
        .map((p) => p.playerId)
    );

    for (const [id, peer] of [...this.peers]) {
      if (!wanted.has(id)) this.closePeer(id, peer);
    }
    for (const id of wanted) {
      if (!this.peers.has(id)) this.createPeer(id);
    }
    this.notify();
  }

  setRoster(players) {
    this.sync(
      (players || []).map((p) => ({
        playerId: p.id,
        voiceEnabled: Boolean(p.voiceEnabled),
        micMuted: Boolean(p.micMuted),
        connected: p.connected !== false,
        isBot: Boolean(p.isBot),
      }))
    );
  }

  createPeer(playerId) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const peer = {
      playerId,
      pc,
      // Deterministic politeness keeps a simultaneous join from deadlocking in glare:
      // the lexicographically larger id always yields and answers instead of offering.
      polite: String(this.selfId) > String(playerId),
      makingOffer: false,
      ignoreOffer: false,
      pending: [],
      stream: new MediaStream(),
      audioEl: null,
    };

    for (const track of this.localStream?.getAudioTracks() || []) {
      pc.addTrack(track, this.localStream);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) this.signal(playerId, { type: 'candidate', candidate: event.candidate });
    };
    pc.onnegotiationneeded = async () => {
      if (peer.polite) return;
      try {
        peer.makingOffer = true;
        await pc.setLocalDescription();
        this.signal(playerId, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
      } catch {
        // A peer that vanished mid-negotiation is cleaned up by the next roster sync.
      } finally {
        peer.makingOffer = false;
      }
    };
    pc.ontrack = (event) => {
      const tracks = event.streams?.[0]?.getAudioTracks?.() || (event.track ? [event.track] : []);
      for (const track of tracks) {
        if (!peer.stream.getTracks().includes(track)) peer.stream.addTrack(track);
      }
      this.mountRemoteAudio(peer);
      this.attachAnalyser(playerId, peer.stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && !peer.restarted) {
        peer.restarted = true;
        // One ICE restart recovers a dropped network path without a full re-signalling.
        try {
          pc.restartIce();
        } catch {
          /* older engines simply need a roster re-sync */
        }
      }
      this.notify();
    };

    this.peers.set(playerId, peer);
  }

  async handleSignalMessage({ from, data } = {}) {
    const peer = this.peers.get(from);
    if (!peer || !data || this.destroyed) return;
    const pc = peer.pc;

    if (data.type === 'offer' || data.type === 'answer') {
      const description = { type: data.type, sdp: data.sdp };
      const collision = description.type === 'offer' && (peer.makingOffer || pc.signalingState !== 'stable');
      peer.ignoreOffer = !peer.polite && collision;
      if (peer.ignoreOffer) return;
      try {
        await pc.setRemoteDescription(description);
        await this.flushCandidates(peer);
        if (description.type === 'offer') {
          await pc.setLocalDescription();
          this.signal(from, { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
        }
      } catch {
        this.signalLeave(from);
      }
    } else if (data.type === 'candidate') {
      if (pc.remoteDescription) {
        try {
          await pc.addIceCandidate(data.candidate);
        } catch {
          if (!peer.ignoreOffer) peer.pending.push(data.candidate);
        }
      } else {
        peer.pending.push(data.candidate);
      }
    }
    this.notify();
  }

  async flushCandidates(peer) {
    const queued = peer.pending.splice(0, peer.pending.length);
    for (const candidate of queued) {
      try {
        await peer.pc.addIceCandidate(candidate);
      } catch {
        // A stale candidate after a restart is harmless; the next one lands.
      }
    }
  }

  signal(playerId, data) {
    this.socket?.emit('voice_signal', { to: playerId, data });
  }

  signalLeave(playerId) {
    this.closePeer(playerId, this.peers.get(playerId));
    this.notify();
  }

  mountRemoteAudio(peer) {
    let el = peer.audioEl;
    if (!el) {
      el = document.createElement('audio');
      el.autoPlay = true;
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.className = 'voice-remote-audio';
      document.body.appendChild(el);
      peer.audioEl = el;
    }
    el.srcObject = peer.stream;
    el.volume = this.speakerMuted ? 0 : this.volume;
    el.muted = false;
    const play = el.play?.();
    if (play?.catch) {
      play.catch(() => {
        // Blocked by the mobile autoplay policy: retry on the first tap or key.
        this.awaitingGesture = true;
        window.addEventListener('pointerdown', this.unlockOnGesture, { once: true });
        window.addEventListener('keydown', this.unlockOnGesture, { once: true });
      });
    }
  }

  unlockOnGesture() {
    this.awaitingGesture = false;
    this.resumeAudioContext();
    for (const peer of this.peers.values()) {
      if (peer.audioEl) peer.audioEl.play?.()?.catch?.(() => {});
    }
    this.notify();
  }

  ensureAudioContext() {
    if (this.audioCtx || typeof AudioContext === 'undefined') return this.audioCtx;
    try {
      this.audioCtx = new AudioContext();
    } catch {
      this.audioCtx = null;
    }
    this.resumeAudioContext();
    return this.audioCtx;
  }

  resumeAudioContext() {
    if (this.audioCtx?.state === 'suspended') this.audioCtx.resume().catch(() => {});
  }

  attachAnalyser(key, stream) {
    const ctx = this.ensureAudioContext();
    if (!ctx || !stream?.getAudioTracks?.().length) return;
    const existing = this.analyserCache.get(key);
    if (existing) existing.source.disconnect?.();
    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      source.connect(analyser);
      this.analyserCache.set(key, {
        source,
        analyser,
        buffer: new Float32Array(analyser.fftSize),
      });
    } catch {
      // An engine that refuses the tap simply reports no speaking indicator for that seat.
    }
  }

  startSampling() {
    if (this.sampleTimer) return;
    // Own-seat level so the player can see their microphone is live.
    if (this.localStream) this.attachAnalyser(this.selfId, this.localStream);
    this.sampleTimer = setInterval(() => this.sampleLevels(), SAMPLE_INTERVAL_MS);
  }

  sampleLevels() {
    const ctx = this.audioCtx;
    if (!ctx) return;
    this.resumeAudioContext();
    const now = Date.now();
    const next = {};
    let changed = false;

    for (const [key, entry] of this.analyserCache) {
      const mutedSelf = key === this.selfId && this.micMuted;
      const isRemote = key !== this.selfId;
      const remoteDown = isRemote && (this.speakerMuted || !this.peers.get(key)?.audioEl);
      let level = 0;
      if (!mutedSelf && !remoteDown) {
        entry.analyser.getFloatTimeDomainData(entry.buffer);
        let sum = 0;
        for (let i = 0; i < entry.buffer.length; i += 1) sum += entry.buffer[i] * entry.buffer[i];
        level = Math.sqrt(sum / entry.buffer.length);
      }
      if (level > SPEAK_RMS_THRESHOLD) this.spokeAt[key] = now;
      const speaking = now - (this.spokeAt[key] || 0) < SPEAK_HOLD_MS;
      next[key] = speaking;
      if (Boolean(this.speaking[key]) !== speaking) changed = true;
    }

    if (changed || Object.keys(next).length !== Object.keys(this.speaking).length) {
      this.speaking = next;
      this.notify();
    }
  }

  stopSampling() {
    if (this.sampleTimer) clearInterval(this.sampleTimer);
    this.sampleTimer = null;
    for (const entry of this.analyserCache.values()) {
      try {
        entry.source.disconnect();
      } catch {
        /* already detached */
      }
    }
    this.analyserCache.clear();
    this.speaking = {};
    this.spokeAt = {};
  }

  applyMicMuted() {
    for (const track of this.localStream?.getAudioTracks() || []) track.enabled = !this.micMuted;
  }

  async setMicMuted(muted) {
    const next = Boolean(muted);
    this.micMuted = next;
    this.applyMicMuted();
    if (this.joined) await this.emitAck('voice_mic', { muted: next });
    this.notify();
    return next;
  }

  setSpeakerMuted(muted) {
    this.speakerMuted = Boolean(muted);
    for (const peer of this.peers.values()) {
      if (peer.audioEl) peer.audioEl.volume = this.speakerMuted ? 0 : this.volume;
    }
    this.notify();
    return this.speakerMuted;
  }

  setVolume(volume) {
    const clamped = Math.max(0, Math.min(1, Number(volume)));
    this.volume = clamped;
    for (const peer of this.peers.values()) {
      if (peer.audioEl) peer.audioEl.volume = this.speakerMuted ? 0 : clamped;
    }
    this.notify();
    return clamped;
  }

  closePeer(id, peer) {
    if (!peer) return;
    this.peers.delete(id);
    try {
      peer.pc.onicecandidate = null;
      peer.pc.onnegotiationneeded = null;
      peer.pc.ontrack = null;
      peer.pc.onconnectionstatechange = null;
      peer.pc.close();
    } catch {
      /* already closed */
    }
    if (peer.audioEl) {
      peer.audioEl.pause();
      peer.audioEl.srcObject = null;
      peer.audioEl.remove();
    }
    const cached = this.analyserCache.get(id);
    if (cached) {
      try {
        cached.source.disconnect();
      } catch {
        /* already detached */
      }
      this.analyserCache.delete(id);
    }
    delete this.speaking[id];
    delete this.spokeAt[id];
  }

  stopLocalStream() {
    for (const track of this.localStream?.getAudioTracks() || []) {
      track.stop();
      if (this.selfId) this.analyserCache.get(this.selfId)?.source.disconnect?.();
    }
    this.localStream = null;
  }

  async disable() {
    this.joined = false;
    this.stopSampling();
    for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
    this.stopLocalStream();
    if (this.socket) await this.emitAck('voice_disable', {});
    this.awaitingGesture = false;
    this.notify();
  }

  handleSocketReconnect() {
    // The transport is back before the app has re-seated the room, so drop the dead mesh
    // now and let the voice seat be re-claimed once the roster shows us connected again.
    if (!this.localStream || !this.enabledOnce) return;
    this.joined = false;
    for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
    this.stopSampling();
    this.tryReclaimSeat();
  }

  tryReclaimSeat() {
    if (this.reclaiming || this.starting || this.joined) return;
    if (!this.localStream || !this.selfId) return;
    const seated = this.roster.some((p) => p.playerId === this.selfId && p.connected !== false);
    if (!seated) return;
    this.reclaiming = true;
    this.emitAck('voice_enable', { micMuted: this.micMuted })
      .then((res) => {
        if (res.ok) {
          this.joined = true;
          this.enabledOnce = true;
          this.error = null;
          for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
          this.sync(null);
          this.startSampling();
          return;
        }
        // "Not in a room." is the normal race right after a reconnect; the next roster
        // lands once the app's reconnect ack arrives, so retry quietly.
        if (res.error && !/not in a room/i.test(res.error)) this.error = res.error;
      })
      .finally(() => {
        this.reclaiming = false;
        this.notify();
      });
  }

  handleSocketDisconnect() {
    // Without signalling every peer connection is dead weight, so close the mesh here and
    // let the roster rebuild it once the socket (and the room seat) is back.
    if (this.joined) {
      for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
      this.stopSampling();
    }
    this.notify();
  }

  destroy() {
    this.destroyed = true;
    this.stopSampling();
    for (const [id, peer] of [...this.peers]) this.closePeer(id, peer);
    this.stopLocalStream();
    if (this.audioCtx && typeof this.audioCtx.close === 'function') this.audioCtx.close().catch?.(() => {});
    this.audioCtx = null;
    if (this.socket) {
      this.socket.off('voice_signal', this.handleSignalMessage);
      this.socket.io.off('reconnect', this.handleSocketReconnect);
      this.socket.off('connect', this.handleSocketReconnect);
      this.socket.off('disconnect', this.handleSocketDisconnect);
    }
    window.removeEventListener('pointerdown', this.unlockOnGesture);
    window.removeEventListener('keydown', this.unlockOnGesture);
    this.joined = false;
  }
}
