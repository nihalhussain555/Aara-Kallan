import {
  DEFAULT_ROLE_POINTS as SHARED_DEFAULT_ROLE_POINTS,
  PLAYER_ROLE_CONFIG,
  ROLE_DEFINITIONS,
  ROLE_IDS,
  roleConfigurationFor,
} from '../../../shared/roleConfig.js';

export { ROLE_IDS };

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 50;
export const ROUND_PRESETS = [1, 3, 5, 10];

/** Mirrors backend/src/game/constants.js — the ids the engine deals and scores against. */
export const ROLES = Object.fromEntries(ROLE_IDS.map((roleId) => [roleId, roleId]));
ROLES.MANTRI = ROLES.MANTHRI;

export const GAME_PHASES = {
  LOBBY: 'LOBBY',
  ROLE_ASSIGNMENT: 'ROLE_ASSIGNMENT',
  RAJA_REVEAL: 'RAJA_REVEAL',
  DISCOVERY: 'DISCOVERY',
  POLICE_IDENTIFY: 'POLICE_IDENTIFY',
  REVEAL_ROLES: 'REVEAL_ROLES',
  ROUND_RESULTS: 'ROUND_RESULTS',
  GAME_OVER: 'GAME_OVER',
};

/** Phases where the court owes the server a pick and shows the countdown. */
export const TIMED_ACTION_PHASES = [
  GAME_PHASES.RAJA_REVEAL,
  GAME_PHASES.DISCOVERY,
  GAME_PHASES.POLICE_IDENTIFY,
];

/** Seconds of the phase countdown at which the UI switches to its warning style. */
export const TIMER_WARNING_SECONDS = 10;
/** Seconds of the phase countdown at which the UI switches to its critical alarm style. */
export const TIMER_CRITICAL_SECONDS = 5;

/** Mirrors backend/src/game/constants.js — the freeze after a pick before the next clock starts. */
export const TURN_TRANSITION_MS = 5000;

export const PHASE_TIMER_LIMITS = {
  roleAssignmentSeconds: { min: 8, max: 30, default: 15, label: 'Chit Scratch' },
  rajaRevealSeconds: { min: 4, max: 30, default: 10, label: 'Raja Summon' },
  discoverySeconds: { min: 8, max: 120, default: 45, label: 'Each Search' },
  policeIdentifySeconds: { min: 8, max: 180, default: 60, label: 'Police Hunt' },
  revealSeconds: { min: 3, max: 20, default: 5, label: 'Card Reveal' },
  roundResultsSeconds: { min: 3, max: 60, default: 5, label: 'Round Results' },
};

/** Host-facing presets for the two timers that gate a player's decision. */
export const TIMER_CHOICES = [10, 15, 20, 30, 45, 60];

/** A court is dealt between these many seats; AI tops up a friends room to the minimum. */
export const MIN_PLAYERS = 4;
/** Real players a friends room needs before the host may start. Mirrors the server's gate. */
export const MIN_HUMAN_PLAYERS = 2;
export const MAX_PLAYERS = Object.keys(PLAYER_ROLE_CONFIG).length + 3;

export const DEFAULT_ROLE_POINTS = { ...SHARED_DEFAULT_ROLE_POINTS };
export const ROLE_POINTS_MIN = 0;
export const ROLE_POINTS_MAX = 5000;
export const ROLE_COUNTS = Object.keys(PLAYER_ROLE_CONFIG).map(Number);
export const roleConfigForPlayerCount = roleConfigurationFor;

/**
 * Points are what a rung pays its finder: the Raja who uncovers the Rani banks RAJA's value.
 * The final rung breaks that pattern — POLICE is what the Police bank for naming the Kallan,
 * and KALLAN is fixed at 0 because the thief is never a paid seat.
 */
export const ROLE_POINTS_PRESETS = {
  classic: {
    key: 'classic',
    label: 'Classic Durbar',
    description: 'Traditional ladder: the crown pays best, and the Police are paid for the catch',
    points: { ...DEFAULT_ROLE_POINTS },
  },
  highStakes: {
    key: 'highStakes',
    label: 'High Stakes',
    description: 'Every rung pays more, and so does the catch',
    points: Object.fromEntries(
      ROLE_DEFINITIONS.map((role) => [
        role.id,
        role.id === ROLES.KALLAN ? 0 : role.points + 400,
      ])
    ),
  },
  friendly: {
    key: 'friendly',
    label: 'Friendly Court',
    description: 'A gentler ladder with lower, distinct rewards',
    points: Object.fromEntries(
      ROLE_DEFINITIONS.map((role) => [role.id, Math.round(role.points / 2)])
    ),
  },
};

/**
 * How much of the foil has to be ground away before a chit springs open (0–1), measured as
 * scratchable *surface area* rather than stroke length or pointer distance. Purely a feel
 * parameter: the server only ever learns that the card was opened.
 */
export const SCRATCH_REVEAL_AT = 0.5;

export const DEFAULT_PHASE_TIMERS = Object.fromEntries(
  Object.entries(PHASE_TIMER_LIMITS).map(([k, v]) => [k, v.default])
);

export const PHASE_LABELS = {
  ROLE_ASSIGNMENT: 'Secret Chits Dealt',
  RAJA_REVEAL: 'The Raja Is Crowned',
  DISCOVERY: 'The Rank Hunt',
  POLICE_IDENTIFY: 'Police Hunt the Kallan',
  REVEAL_ROLES: 'Every Chit Revealed',
  ROUND_RESULTS: 'Round Results',
  GAME_OVER: 'Match Complete',
};

/**
 * Per-rank styling for the deck. `badge` is the inked pill used beside a seat and in
 * the trail, and `accent` is the hex handed to the card's plate rule, the SVG seals and
 * the scratch coating. The six ranks are spread across the six palette colours, one each.
 */
export const ROLE_UI = {
  RAJA: {
    id: ROLES.RAJA,
    name: 'Raja',
    malayalam: 'രാജാവ്',
    badge: 'bg-gold-500/15 text-gold-800 border-gold-600/45',
    accent: '#a67f3f',
    defaultPoints: DEFAULT_ROLE_POINTS.RAJA,
    rewardKind: 'find',
    foundRole: ROLES.RANI,
    description:
      'Opened first every round. The Raja starts the hunt by naming the sealed chit he believes hides the Rani.',
  },
  RANI: {
    id: ROLES.RANI,
    name: 'Rani',
    malayalam: 'റാണി',
    title: 'Queen of the Court',
    badge: 'bg-burgundy-600/12 text-burgundy-700 border-burgundy-500/40',
    accent: '#702f38',
    defaultPoints: DEFAULT_ROLE_POINTS.RANI,
    rewardKind: 'find',
    foundRole: ROLES.POLICE,
    description:
      'Found by the hunter above. The chit never moves when it is uncovered: the seat that was found takes the turn and hunts the next rung down.',
  },
  MANTHRI: {
    id: ROLES.MANTRI,
    name: 'Manthri',
    malayalam: 'മന്ത്രി',
    badge: 'bg-indigo-500/12 text-indigo-700 border-indigo-400/40',
    accent: '#40465e',
    defaultPoints: DEFAULT_ROLE_POINTS.MANTHRI,
    rewardKind: 'find',
    foundRole: ROLES.POLICE,
    description:
      'A middle rung in larger courts: a wrong search moves the hunter chit onto the seat that was named, and that player takes the turn.',
  },
  POLICE: {
    id: ROLES.POLICE,
    name: 'Police',
    malayalam: 'പോലീസ്',
    badge: 'bg-cyan-500/12 text-cyan-700 border-cyan-500/40',
    accent: '#2a444b',
    defaultPoints: DEFAULT_ROLE_POINTS.POLICE,
    rewardKind: 'find',
    foundRole: ROLES.KALLAN,
    description:
      'The last chooser on the ladder, and the only seat that can end the round by naming the Kallan. Name the thief and this rank’s value is yours.',
  },
  KALLAN: {
    id: ROLES.KALLAN,
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    badge: 'bg-charcoal-600/12 text-charcoal-700 border-charcoal-500/40',
    accent: '#292a27',
    defaultPoints: DEFAULT_ROLE_POINTS.KALLAN,
    rewardKind: 'thief',
    description:
      'Sits at the bottom of the ladder, sealed among the chits. The Police names one seat and the round ends there. The thief never scores — caught or not, the Kallan sits on 0.',
  },
};

const ADDITIONAL_ROLE_SKINS = [
  ['bg-brown-500/12 text-brown-700 border-brown-500/40', '#79583f'],
  ['bg-violet-500/12 text-violet-700 border-violet-400/40', '#57414c'],
  ['bg-lime-500/14 text-lime-600 border-lime-500/40', '#5d6740'],
  ['bg-sky-500/12 text-sky-700 border-sky-500/40', '#38505f'],
  ['bg-orange-400/14 text-orange-600 border-orange-400/40', '#866345'],
  ['bg-teal-500/12 text-teal-700 border-teal-500/40', '#2a444b'],
  ['bg-rose-500/12 text-rose-700 border-rose-500/40', '#702f38'],
  ['bg-emerald-500/12 text-emerald-700 border-emerald-500/40', '#24463a'],
  ['bg-indigo-500/12 text-indigo-700 border-indigo-400/40', '#40465e'],
  ['bg-gold-500/12 text-gold-800 border-gold-500/40', '#856230'],
  ['bg-charcoal-500/12 text-charcoal-700 border-charcoal-500/40', '#292a27'],
];

let additionalSkinIndex = 0;
for (const role of ROLE_DEFINITIONS) {
  if (ROLE_UI[role.id]) continue;
  const [badge, accent] = ADDITIONAL_ROLE_SKINS[additionalSkinIndex % ADDITIONAL_ROLE_SKINS.length];
  ROLE_UI[role.id] = {
    ...role,
    badge,
    accent,
    defaultPoints: role.points,
    rewardKind: role.id === ROLES.KALLAN ? 'thief' : 'find',
    description: role.description,
  };
  additionalSkinIndex += 1;
}

/** Mirrors the backend's roomManager / gameEngine limits for host-authored roles. */
export const MAX_CUSTOM_ROLES = MAX_PLAYERS - 4;
export const CUSTOM_ROLE_NAME_MIN = 2;
export const CUSTOM_ROLE_NAME_MAX = 16;
export const CUSTOM_ROLE_DESCRIPTION_MAX = 180;
export const CUSTOM_ROLE_POINTS_MIN = 0;
export const CUSTOM_ROLE_POINTS_MAX = 5000;

/** The royal roles the rules are written around — a custom role may not reuse them. */
export const RESERVED_ROLE_NAMES = new Set([
  ...ROLE_IDS,
  ...Object.values(ROLE_UI).map((ui) => ui.name),
].map((value) => value.toLowerCase()));

/**
 * Skins for host-authored roles, keyed to the role's position in the room's list. Both
 * tiers walk the same list, so every player sees the same colours for the same role.
 */
const CUSTOM_ROLE_SKINS = [
  {
    badge: 'bg-brown-500/12 text-brown-700 border-brown-500/40',
    accent: '#79583f',
  },
  {
    badge: 'bg-violet-500/12 text-violet-700 border-violet-400/40',
    accent: '#57414c',
  },
  {
    badge: 'bg-lime-500/14 text-lime-600 border-lime-500/40',
    accent: '#5d6740',
  },
  {
    badge: 'bg-sky-500/12 text-sky-700 border-sky-500/40',
    accent: '#38505f',
  },
  {
    badge: 'bg-orange-400/14 text-orange-600 border-orange-400/40',
    accent: '#866345',
  },
];

/** The room's configured value for a role id, falling back to the classic table. */
export function rolePointsFor(roleId, rolePoints = null, customRoles = []) {
  if (roleId === ROLES.KALLAN) return 0;
  const custom = customRoles.find((r) => r.id === roleId);
  if (custom) return custom.points;
  const table = rolePoints || DEFAULT_ROLE_POINTS;
  return table[roleId] ?? ROLE_UI[roleId]?.defaultPoints ?? 0;
}

/**
 * Role artwork/pill styling for any configured or host-authored role id.
 *
 * `rolePoints` is the room's own configuration, so a card always quotes the value the
 * host actually set rather than the classic default baked into the artwork.
 */
export function roleUiFor(roleId, customRoles = [], rolePoints = null) {
  if (!roleId) return null;
  const points = rolePointsFor(roleId, rolePoints, customRoles);
  const custom = customRoles.find((r) => r.id === roleId);
  if (custom) {
    const index = customRoles.findIndex((r) => r.id === roleId);
    return {
      id: custom.id,
      name: custom.name,
      malayalam: null,
      ...CUSTOM_ROLE_SKINS[index % CUSTOM_ROLE_SKINS.length],
      defaultPoints: custom.points,
      rewardKind: 'find',
      pointsLabel: `${points} pts for finding the rank below`,
      description: custom.description || `A host-created rank between the Rani and Mantri. Find the next rank below it to earn ${points} points.`,
      isCustom: true,
      points: custom.points,
    };
  }
  const ui = ROLE_UI[roleId];
  if (!ui) return null;
  const label =
    ui.rewardKind === 'thief'
      ? 'Never scores — 0 pts, caught or free'
      : roleId === ROLES.POLICE
        ? `${points} pts for correctly naming the Kallan`
        : `${points} pts for a correct search`;
  return { ...ui, points: points, pointsLabel: label };
}

export const AVATAR_OPTIONS = [
  { id: 'crown', label: 'Crown', bg: 'from-gold-100 to-gold-200', ring: 'ring-gold-600/45', ink: '#856230' },
  { id: 'tiger', label: 'Royal Tiger', bg: 'from-brown-100 to-brown-200', ring: 'ring-brown-500/45', ink: '#624635' },
  { id: 'peacock', label: 'Peacock', bg: 'from-teal-50 to-teal-200', ring: 'ring-teal-500/40', ink: '#2a444b' },
  { id: 'elephant', label: 'Tusker', bg: 'from-violet-50 to-violet-200', ring: 'ring-violet-400/40', ink: '#57414c' },
  { id: 'lotus', label: 'Lotus', bg: 'from-burgundy-100 to-burgundy-200', ring: 'ring-burgundy-400/40', ink: '#702f38' },
  { id: 'lamp', label: 'Nilavilakku', bg: 'from-amber-50 to-amber-200', ring: 'ring-amber-500/45', ink: '#a67f3f' },
  { id: 'boat', label: 'Vallam', bg: 'from-emerald-50 to-emerald-200', ring: 'ring-emerald-500/40', ink: '#24463a' },
  { id: 'mask', label: 'Theyyam', bg: 'from-orange-50 to-orange-200', ring: 'ring-orange-500/40', ink: '#866345' },
  { id: 'gem', label: 'Navaratna', bg: 'from-sky-50 to-sky-200', ring: 'ring-sky-500/40', ink: '#38505f' },
  { id: 'shield', label: 'Vajra', bg: 'from-charcoal-100 to-charcoal-200', ring: 'ring-charcoal-400/45', ink: '#292a27' },
];
