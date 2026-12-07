import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceClient, VOICE_ERRORS, describeVoiceSupport } from '../utils/voice';
import { getVoicePrefs, setVoicePrefs } from '../utils/voiceSettings';
import { emitAsync } from '../utils/socket';

/**
 * Binds a VoiceClient to the current room: keeps the WebRTC mesh in step with the
 * server-side voice roster, restores saved speaker/volume prefs, and reports state
 * for the game screen (mic button, speaking rings, connection chip).
 */
export default function useVoiceChat({ room, showToast }) {
  const clientRef = useRef(null);
  const prefsRef = useRef(getVoicePrefs());
  const lastErrorRef = useRef(null);
  const [snap, setSnap] = useState(null);

  const code = room?.code;
  const viewerId = room?.viewerId;
  const players = room?.players;

  const getClient = useCallback(() => {
    if (!clientRef.current) {
      const client = new VoiceClient({ onChange: setSnap });
      client.setVolume(prefsRef.current.volume);
      client.speakerMuted = prefsRef.current.speakerMuted;
      clientRef.current = client;
    }
    return clientRef.current;
  }, []);

  useEffect(() => {
    const client = getClient();
    setSnap(client.snapshot());
    return () => {
      // Leaving the game screen must not leave a live microphone or seat behind.
      if (client.joined) emitAsync('voice_disable', {}, 1500);
      client.destroy();
      clientRef.current = null;
    };
  }, [getClient]);

  // Voice belongs to one room; a new room code means a new mesh.
  useEffect(() => {
    const client = clientRef.current;
    if (!client?.joined) return;
    if (client.roomCode && client.roomCode !== code) {
      client.roomCode = code;
      client.disable();
    } else {
      client.roomCode = code;
    }
  }, [code]);

  useEffect(() => {
    // Feed the roster unconditionally: VoiceClient keeps it for the moment the seat joins,
    // and the server's own room_state can arrive before voice_enable's ack.
    clientRef.current?.setRoster(players || []);
  }, [players]);

  useEffect(() => {
    if (snap?.error && snap.error !== lastErrorRef.current) {
      lastErrorRef.current = snap.error;
      showToast?.(snap.error, 'error');
    }
    if (!snap?.error) lastErrorRef.current = null;
  }, [snap?.error, showToast]);

  const enable = useCallback(async () => {
    const client = getClient();
    client.roomCode = code;
    const support = describeVoiceSupport();
    if (!support.supported) {
      showToast?.(support.secureContext ? VOICE_ERRORS.unsupported : VOICE_ERRORS.insecure, 'error');
      return;
    }
    const res = await client.enable({
      selfId: viewerId,
      speakerMuted: prefsRef.current.speakerMuted,
      volume: prefsRef.current.volume,
      roster: (players || []).map((p) => ({
        playerId: p.id,
        voiceEnabled: Boolean(p.voiceEnabled),
        micMuted: Boolean(p.micMuted),
        connected: p.connected !== false,
        isBot: Boolean(p.isBot),
      })),
    });
    if (res.ok) showToast?.('Voice chat on. Everyone in the room can hear you.', 'success');
  }, [getClient, code, viewerId, players, showToast]);

  const disable = useCallback(async () => {
    await clientRef.current?.disable();
  }, []);

  const toggleMic = useCallback(async () => {
    const client = clientRef.current;
    if (!client?.joined) return;
    const next = await client.setMicMuted(!client.micMuted);
    showToast?.(next ? 'Microphone muted.' : 'Microphone live.', 'info');
  }, [showToast]);

  const toggleSpeaker = useCallback(() => {
    const client = clientRef.current;
    if (!client) return;
    const next = client.setSpeakerMuted(!client.speakerMuted);
    setVoicePrefs({ speakerMuted: next });
  }, []);

  const changeVolume = useCallback((value) => {
    const client = clientRef.current;
    if (!client) return;
    const next = client.setVolume(value);
    setVoicePrefs({ volume: next });
  }, []);

  return {
    voice: snap || { joined: false, status: 'off', speaking: {}, peers: {}, supported: describeVoiceSupport() },
    enable,
    disable,
    toggleMic,
    toggleSpeaker,
    changeVolume,
  };
}
