export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 50;
export const ROUND_PRESETS = [1, 3, 5, 10];

/** Mirrors backend/src/game/constants.js — the ids the engine deals and scores against. */
export const ROLES = {
  RAJA: 'RAJA',
  RANI: 'RANI',
  MANTRI: 'MANTRI',
  POLICE: 'POLICE',
  KALLAN: 'KALLAN',
  PRAJA: 'PRAJA',
};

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

/** Seconds of the phase countdown at which the UI switches to its urgent style. */
export const TIMER_WARNING_SECONDS = 10;

export const PHASE_TIMER_LIMITS = {
  roleAssignmentSeconds: { min: 8, max: 30, default: 15, label: 'Chit Scratch' },
  rajaRevealSeconds: { min: 4, max: 30, default: 10, label: 'Raja Summon' },
  discoverySeconds: { min: 8, max: 60, default: 20, label: 'Each Search' },
  policeIdentifySeconds: { min: 8, max: 90, default: 25, label: 'Police Hunt' },
  revealSeconds: { min: 3, max: 20, default: 5, label: 'Card Reveal' },
  roundResultsSeconds: { min: 3, max: 60, default: 5, label: 'Round Results' },
};

/** Host-facing presets for the two timers that gate a player's decision. */
export const TIMER_CHOICES = [10, 15, 20, 30, 45, 60];

/** How many chits change hands after a wrong pick. */
export const CARD_SWAP_LIMITS = { min: 1, max: 3, default: 1 };
export const CARD_SWAP_CHOICES = [1, 2, 3];

/** A court is dealt between these many seats; AI tops up a friends room to the minimum. */
export const MIN_PLAYERS = 4;
/** Real players a friends room needs before the host may start. Mirrors the server's gate. */
export const MIN_HUMAN_PLAYERS = 2;
export const MAX_PLAYERS = 10;

export const DEFAULT_ROLE_POINTS = {
  RAJA: 1000,
  RANI: 800,
  MANTRI: 600,
  POLICE: 400,
  KALLAN: 0,
  PRAJA: 0,
};
export const ROLE_POINTS_MIN = 0;
export const ROLE_POINTS_MAX = 5000;

/**
 * Points are what a rung pays its finder: the Raja who uncovers the Rani banks RAJA's value.
 * KALLAN is the one exception — it is the thief's prize for surviving the Police's search.
 */
export const ROLE_POINTS_PRESETS = {
  classic: {
    key: 'classic',
    label: 'Classic Durbar',
    description: 'Traditional ladder: the crown pays best, the thief nothing',
    points: { ...DEFAULT_ROLE_POINTS },
  },
  highStakes: {
    key: 'highStakes',
    label: 'High Stakes',
    description: 'Every rung pays more, and a hidden Kallan is worth 300',
    points: { RAJA: 1200, RANI: 900, MANTRI: 700, POLICE: 500, KALLAN: 300, PRAJA: 0 },
  },
  friendly: {
    key: 'friendly',
    label: 'Friendly Court',
    description: 'The thief and the citizens earn a living too',
    points: { RAJA: 1000, RANI: 700, MANTRI: 500, POLICE: 300, KALLAN: 400, PRAJA: 100 },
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
 * Per-rank styling for the deck. Every chit is the same ivory paper: a rank is
 * told apart by the ink it is printed in, not by a coloured background. So
 * `gradient` is a paper wash carrying the hue, `border`/`badge` are the inked
 * trim, and `accent` is the hex handed to the SVG seals and the scratch coating.
 * The six ranks are spread across the six palette colours, one each.
 */
export const ROLE_UI = {
  RAJA: {
    id: ROLES.RAJA,
    name: 'Raja',
    malayalam: 'രാജാവ്',
    subtitle: 'Sovereign King',
    gradient: 'from-gold-100 via-parchment to-parchment-2',
    border: 'border-gold-600/55',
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
    subtitle: 'Queen of the Court',
    gradient: 'from-burgundy-100 via-parchment to-parchment-2',
    border: 'border-burgundy-500/55',
    badge: 'bg-burgundy-600/12 text-burgundy-700 border-burgundy-500/40',
    accent: '#702f38',
    defaultPoints: DEFAULT_ROLE_POINTS.RANI,
    rewardKind: 'find',
    foundRole: ROLES.MANTRI,
    description:
      'Found by the Raja, then takes the search herself and hunts the next rank down the ladder.',
  },
  MANTRI: {
    id: ROLES.MANTRI,
    name: 'Mantri',
    malayalam: 'മന്ത്രി',
    subtitle: 'Royal Minister',
    gradient: 'from-indigo-50 via-parchment to-parchment-2',
    border: 'border-indigo-400/55',
    badge: 'bg-indigo-500/12 text-indigo-700 border-indigo-400/40',
    accent: '#40465e',
    defaultPoints: DEFAULT_ROLE_POINTS.MANTRI,
    rewardKind: 'find',
    foundRole: ROLES.POLICE,
    description:
      'A middle rung when the court is large enough to seat one: found from above, then searches below.',
  },
  POLICE: {
    id: ROLES.POLICE,
    name: 'Police',
    malayalam: 'പോലീസ്',
    subtitle: 'Royal Investigator',
    gradient: 'from-cyan-50 via-parchment to-parchment-2',
    border: 'border-cyan-500/55',
    badge: 'bg-cyan-500/12 text-cyan-700 border-cyan-500/40',
    accent: '#2a444b',
    defaultPoints: DEFAULT_ROLE_POINTS.POLICE,
    rewardKind: 'find',
    foundRole: ROLES.KALLAN,
    description:
      'The last chooser on the ladder, and the only seat that can end the round by naming the Kallan.',
  },
  KALLAN: {
    id: ROLES.KALLAN,
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    subtitle: 'Phantom Thief',
    gradient: 'from-charcoal-100 via-parchment to-parchment-2',
    border: 'border-charcoal-500/60',
    badge: 'bg-charcoal-600/12 text-charcoal-700 border-charcoal-500/40',
    accent: '#292a27',
    defaultPoints: DEFAULT_ROLE_POINTS.KALLAN,
    rewardKind: 'escape',
    description:
      'Sits at the bottom of the ladder, sealed among the chits. Every wrong search shuffles the court around the thief.',
  },
  PRAJA: {
    id: ROLES.PRAJA,
    name: 'Praja',
    malayalam: 'പ്രജ',
    subtitle: 'Loyal Citizen',
    gradient: 'from-forest-100 via-parchment to-parchment-2',
    border: 'border-forest-500/50',
    badge: 'bg-forest-500/12 text-forest-700 border-forest-500/40',
    accent: '#2f5c48',
    defaultPoints: DEFAULT_ROLE_POINTS.PRAJA,
    rewardKind: 'none',
    description:
      'Not on the ladder at all — an innocent citizen whose sealed chit misleads every chooser.',
  },
};

/** Mirrors the backend's roomManager / gameEngine limits for host-authored roles. */
export const MAX_CUSTOM_ROLES = MAX_PLAYERS - 5;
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
    gradient: 'from-brown-100 via-parchment to-parchment-2',
    border: 'border-brown-500/55',
    badge: 'bg-brown-500/12 text-brown-700 border-brown-500/40',
    accent: '#79583f',
  },
  {
    gradient: 'from-violet-50 via-parchment to-parchment-2',
    border: 'border-violet-400/55',
    badge: 'bg-violet-500/12 text-violet-700 border-violet-400/40',
    accent: '#57414c',
  },
  {
    gradient: 'from-lime-100 via-parchment to-parchment-2',
    border: 'border-lime-500/55',
    badge: 'bg-lime-500/14 text-lime-600 border-lime-500/40',
    accent: '#5d6740',
  },
  {
    gradient: 'from-sky-50 via-parchment to-parchment-2',
    border: 'border-sky-500/55',
    badge: 'bg-sky-500/12 text-sky-700 border-sky-500/40',
    accent: '#38505f',
  },
  {
    gradient: 'from-orange-50 via-parchment to-parchment-2',
    border: 'border-orange-400/55',
    badge: 'bg-orange-400/14 text-orange-600 border-orange-400/40',
    accent: '#866345',
  },
];

/** The room's configured value for a role id, falling back to the classic table. */
export function rolePointsFor(roleId, rolePoints = null, customRoles = []) {
  const custom = customRoles.find((r) => r.id === roleId);
  if (custom) return custom.points;
  const table = rolePoints || DEFAULT_ROLE_POINTS;
  return table[roleId] ?? ROLE_UI[roleId]?.defaultPoints ?? 0;
}

/**
 * Role artwork/pill styling for any dealt role id. Custom ids resolve against the room's
 * own list; anything unknown falls back to the Praja styling so no screen can crash on a
 * role it has never seen.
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
      subtitle: 'Custom Court Role',
      ...CUSTOM_ROLE_SKINS[index % CUSTOM_ROLE_SKINS.length],
      defaultPoints: custom.points,
      rewardKind: 'find',
      pointsLabel: `${points} pts for finding the rank below`,
      description: `A rung authored by the host, seated between the Rani and the Mantri. Finding the rank below it pays ${points}.`,
      isCustom: true,
      points: custom.points,
    };
  }
  const ui = ROLE_UI[roleId];
  if (!ui) return { ...ROLE_UI.PRAJA, pointsLabel: 'No reward' };
  const label =
    ui.rewardKind === 'escape'
      ? points > 0
        ? `${points} pts for evading the Police`
        : 'Nothing — survival is the prize'
      : ui.rewardKind === 'none'
      ? 'Off the ladder'
      : `${points} pts for finding ${ui.foundRole ? ROLE_UI[ui.foundRole]?.name || 'the next rank' : 'the next rank'}`;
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
