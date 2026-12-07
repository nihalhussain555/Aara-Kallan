const PREFS_KEY = 'aara_kallan_voice_v1';

const DEFAULTS = { volume: 1, speakerMuted: false };

export function getVoicePrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return {
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : DEFAULTS.volume,
      speakerMuted: Boolean(parsed.speakerMuted),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function setVoicePrefs(patch = {}) {
  const next = { ...getVoicePrefs(), ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Private-mode storage failures only cost the remembered volume.
  }
  return next;
}
