import { AVATAR_OPTIONS } from './constants';

// The player identity is the one thing worth remembering between visits: an
// installed app opened from the home screen should not ask for a name again.
const PROFILE_KEY = 'aara_kallan_profile_v1';

const EMPTY = { name: '', avatar: '' };

export function getProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw);
    return {
      name: typeof parsed.name === 'string' ? parsed.name.slice(0, 20) : '',
      avatar: AVATAR_OPTIONS.some((a) => a.id === parsed.avatar) ? parsed.avatar : '',
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveProfile(patch = {}) {
  const next = { ...getProfile(), ...patch };
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    // Private-mode storage failures only cost the remembered name.
  }
  return next;
}
