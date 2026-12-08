export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 50;
export const ROUND_PRESETS = [1, 3, 5, 10];

export const ROLES = {
  RAJA: 'RAJA',
  MANTRI: 'MANTRI',
  POLICE: 'POLICE',
  KALLAN: 'KALLAN',
  PRAJA: 'PRAJA',
};

export const GAME_PHASES = {
  LOBBY: 'LOBBY',
  ROLE_ASSIGNMENT: 'ROLE_ASSIGNMENT',
  RAJA_REVEAL: 'RAJA_REVEAL',
  COURT_ACTION: 'COURT_ACTION',
  POLICE_IDENTIFY: 'POLICE_IDENTIFY',
  MANTRI_GUESS: 'MANTRI_GUESS',
  REVEAL_ROLES: 'REVEAL_ROLES',
  ROUND_RESULTS: 'ROUND_RESULTS',
  GAME_OVER: 'GAME_OVER',
};

/** Seconds of the phase countdown at which the UI switches to its urgent style. */
export const TIMER_WARNING_SECONDS = 10;

export const PHASE_TIMER_LIMITS = {
  roleAssignmentSeconds: { min: 8, max: 30, default: 15, label: 'Chit Scratch' },
  rajaRevealSeconds: { min: 4, max: 30, default: 10, label: 'Raja Summon' },
  courtActionSeconds: { min: 8, max: 60, default: 15, label: 'Court Actions' },
  policeIdentifySeconds: { min: 8, max: 90, default: 25, label: 'Police Identify' },
  mantriGuessSeconds: { min: 10, max: 90, default: 25, label: 'Mantri Accuse' },
  revealSeconds: { min: 3, max: 20, default: 5, label: 'Card Reveal' },
  roundResultsSeconds: { min: 3, max: 60, default: 5, label: 'Round Results' },
};

/** Host-facing presets for the two timers that gate a player's decision. */
export const TIMER_CHOICES = [15, 25, 35, 45, 60];

/**
 * How much of the foil has to be ground away before a chit springs open (0–1).
 * Purely a feel parameter: the server only ever learns that the card was opened.
 */
export const SCRATCH_REVEAL_AT = 0.6;

export const DEFAULT_PHASE_TIMERS = Object.fromEntries(
  Object.entries(PHASE_TIMER_LIMITS).map(([k, v]) => [k, v.default])
);

export const PHASE_LABELS = {
  ROLE_ASSIGNMENT: 'Secret Chits Dealt',
  RAJA_REVEAL: 'Raja Revealed',
  COURT_ACTION: 'Secret Court Actions',
  POLICE_IDENTIFY: 'Police Identification',
  MANTRI_GUESS: 'Mantri’s Accusation',
  REVEAL_ROLES: 'Role Reveal',
  ROUND_RESULTS: 'Round Results',
  GAME_OVER: 'Match Complete',
};

export const ROLE_UI = {
  RAJA: {
    id: 'RAJA',
    name: 'Raja',
    malayalam: 'രാജാവ്',
    subtitle: 'Sovereign King',
    gradient: 'from-amber-500/25 via-yellow-600/15 to-slate-900',
    border: 'border-amber-400/60',
    badge: 'bg-amber-400/20 text-amber-300 border-amber-400/40',
    accent: '#f5c542',
    pointsLabel: '1000 pts',
    description: 'Revealed first. Commands the royal court and always keeps the crown’s treasury.',
  },
  MANTRI: {
    id: 'MANTRI',
    name: 'Mantri',
    malayalam: 'മന്ത്രി',
    subtitle: 'Royal Minister',
    gradient: 'from-indigo-500/25 via-blue-700/15 to-slate-900',
    border: 'border-indigo-400/60',
    badge: 'bg-indigo-400/20 text-indigo-300 border-indigo-400/40',
    accent: '#818cf8',
    pointsLabel: '800 pts on catch',
    description: 'Studies court clues and makes the decisive accusation to catch the Kallan.',
  },
  POLICE: {
    id: 'POLICE',
    name: 'Police',
    malayalam: 'പോലീസ്',
    subtitle: 'Royal Investigator',
    gradient: 'from-cyan-500/25 via-teal-700/15 to-slate-900',
    border: 'border-cyan-400/60',
    badge: 'bg-cyan-400/20 text-cyan-300 border-cyan-400/40',
    accent: '#22d3ee',
    pointsLabel: '500 pts + identify bonus',
    description: 'Owns the Police identification turn — name the Kallan before the timer runs out.',
  },
  KALLAN: {
    id: 'KALLAN',
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    subtitle: 'Phantom Thief',
    gradient: 'from-rose-600/30 via-red-900/20 to-slate-950',
    border: 'border-rose-500/60',
    badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    accent: '#fb7185',
    pointsLabel: '800 pts if escaped',
    description: 'Blends into the Durbar. If the Mantri accuses someone else, you steal the reward!',
  },
  PRAJA: {
    id: 'PRAJA',
    name: 'Praja',
    malayalam: 'പ്രജ',
    subtitle: 'Loyal Citizen',
    gradient: 'from-emerald-500/25 via-emerald-800/15 to-slate-900',
    border: 'border-emerald-400/50',
    badge: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/40',
    accent: '#34d399',
    pointsLabel: '300 pts on catch',
    description: 'An innocent citizen standing in court for larger 5–10 player matches.',
  },
};

/** Mirrors the backend's roomManager / gameEngine limits for host-authored roles. */
export const MAX_CUSTOM_ROLES = 6;
export const CUSTOM_ROLE_NAME_MIN = 2;
export const CUSTOM_ROLE_NAME_MAX = 16;
export const CUSTOM_ROLE_POINTS_MIN = 0;
export const CUSTOM_ROLE_POINTS_MAX = 5000;

/** The royal roles the rules are written around — a custom role may not reuse them. */
export const RESERVED_ROLE_NAMES = new Set([
  ...Object.keys(ROLE_UI),
  ...Object.values(ROLE_UI).map((ui) => ui.name),
].map((value) => value.toLowerCase()));

/**
 * Skins for host-authored roles, keyed to the role's position in the room's list. Both
 * tiers walk the same list, so every player sees the same colours for the same role.
 */
const CUSTOM_ROLE_SKINS = [
  {
    gradient: 'from-violet-600/30 via-purple-900/20 to-slate-950',
    border: 'border-violet-400/60',
    badge: 'bg-violet-500/20 text-violet-200 border-violet-400/40',
    accent: '#a78bfa',
  },
  {
    gradient: 'from-fuchsia-600/25 via-pink-900/20 to-slate-950',
    border: 'border-fuchsia-400/60',
    badge: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/40',
    accent: '#e879f9',
  },
  {
    gradient: 'from-orange-500/25 via-amber-800/20 to-slate-950',
    border: 'border-orange-400/60',
    badge: 'bg-orange-500/20 text-orange-200 border-orange-400/40',
    accent: '#fb923c',
  },
  {
    gradient: 'from-sky-500/25 via-blue-900/20 to-slate-950',
    border: 'border-sky-400/60',
    badge: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
    accent: '#38bdf8',
  },
  {
    gradient: 'from-lime-500/25 via-green-900/20 to-slate-950',
    border: 'border-lime-400/60',
    badge: 'bg-lime-500/20 text-lime-200 border-lime-400/40',
    accent: '#a3e635',
  },
  {
    gradient: 'from-red-600/25 via-rose-950/25 to-slate-950',
    border: 'border-red-400/60',
    badge: 'bg-red-500/20 text-red-200 border-red-400/40',
    accent: '#f87171',
  },
];

/**
 * Role artwork/pill styling for any dealt role id. Custom ids resolve against the room's
 * own list; anything unknown falls back to the Praja styling so no screen can crash on a
 * role it has never seen.
 */
export function roleUiFor(roleId, customRoles = []) {
  if (!roleId) return null;
  if (ROLE_UI[roleId]) return ROLE_UI[roleId];
  const index = customRoles.findIndex((r) => r.id === roleId);
  if (index === -1) return ROLE_UI.PRAJA;
  const role = customRoles[index];
  return {
    id: role.id,
    name: role.name,
    malayalam: null,
    subtitle: 'Custom Court Role',
    ...CUSTOM_ROLE_SKINS[index % CUSTOM_ROLE_SKINS.length],
    pointsLabel: `${role.points} pts`,
    description: `A role devised by the host: a flat ${role.points} points whenever it is dealt.`,
    isCustom: true,
    points: role.points,
  };
}

export const AVATAR_OPTIONS = [
  { id: 'crown', label: 'Crown', bg: 'from-amber-500/30 to-yellow-700/30', ring: 'ring-amber-400/50' },
  { id: 'tiger', label: 'Royal Tiger', bg: 'from-orange-500/30 to-amber-800/30', ring: 'ring-orange-400/50' },
  { id: 'peacock', label: 'Peacock', bg: 'from-cyan-500/30 to-blue-800/30', ring: 'ring-cyan-400/50' },
  { id: 'elephant', label: 'Tusker', bg: 'from-purple-500/30 to-indigo-900/30', ring: 'ring-purple-400/50' },
  { id: 'lotus', label: 'Lotus', bg: 'from-pink-500/30 to-rose-800/30', ring: 'ring-pink-400/50' },
  { id: 'lamp', label: 'Nilavilakku', bg: 'from-yellow-400/30 to-orange-700/30', ring: 'ring-yellow-400/50' },
  { id: 'boat', label: 'Vallam', bg: 'from-teal-500/30 to-emerald-800/30', ring: 'ring-teal-400/50' },
  { id: 'mask', label: 'Theyyam', bg: 'from-red-500/30 to-rose-900/30', ring: 'ring-red-400/50' },
  { id: 'gem', label: 'Navaratna', bg: 'from-sky-500/30 to-indigo-800/30', ring: 'ring-sky-400/50' },
  { id: 'shield', label: 'Vajra', bg: 'from-slate-400/30 to-slate-700/30', ring: 'ring-slate-300/50' },
];

export const SCORING_PRESETS = {
  classic: {
    key: 'classic',
    label: 'Classic Durbar',
    description: 'Traditional Kallan Police balance',
    scoring: {
      raja: 1000,
      mantriCatch: 800,
      mantriMiss: 0,
      mantriAssist: 400,
      policeCatch: 500,
      policeMiss: 250,
      policePatrolBonus: 100,
      policeIdentifyMiss: 0,
      kallanCaught: 0,
      kallanEscape: 800,
      prajaCatch: 300,
      prajaMiss: 200,
    },
  },
  highStakes: {
    key: 'highStakes',
    label: 'High Stakes',
    description: 'Kallan steals 1000 pts if undetected',
    scoring: {
      raja: 1000,
      mantriCatch: 900,
      mantriMiss: 0,
      mantriAssist: 450,
      policeCatch: 600,
      policeMiss: 150,
      policePatrolBonus: 150,
      policeIdentifyMiss: 0,
      kallanCaught: 0,
      kallanEscape: 1000,
      prajaCatch: 350,
      prajaMiss: 100,
    },
  },
  friendly: {
    key: 'friendly',
    label: 'Friendly Court',
    description: 'Softer penalties for casual rounds',
    scoring: {
      raja: 1000,
      mantriCatch: 800,
      mantriMiss: 200,
      mantriAssist: 500,
      policeCatch: 500,
      policeMiss: 350,
      policePatrolBonus: 100,
      policeIdentifyMiss: 100,
      kallanCaught: 100,
      kallanEscape: 700,
      prajaCatch: 400,
      prajaMiss: 300,
    },
  },
};
