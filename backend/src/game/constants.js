export const ROLES = {
  RAJA: 'RAJA',
  RANI: 'RANI',
  MANTRI: 'MANTRI',
  POLICE: 'POLICE',
  KALLAN: 'KALLAN',
  PRAJA: 'PRAJA',
};

export const ROLE_META = {
  [ROLES.RAJA]: {
    id: ROLES.RAJA,
    name: 'Raja',
    malayalam: 'രാജാവ്',
    title: 'The Sovereign King',
    description: 'Revealed first each round. Names the player he believes holds the Rani chit.',
  },
  [ROLES.RANI]: {
    id: ROLES.RANI,
    name: 'Rani',
    malayalam: 'റാണി',
    title: 'The Queen of the Court',
    description: 'Found by the Raja, then takes the search herself and hunts the next rank down.',
  },
  [ROLES.MANTRI]: {
    id: ROLES.MANTRI,
    name: 'Mantri',
    malayalam: 'മന്ത്രി',
    title: 'The Royal Minister',
    description: 'A mid-court rank in the ladder: found by the player above, then searches below.',
  },
  [ROLES.POLICE]: {
    id: ROLES.POLICE,
    name: 'Police',
    malayalam: 'പോലീസ്',
    title: 'The Royal Investigator',
    description: 'Last chooser in the ladder, and the only player who can end the round by naming the Kallan.',
  },
  [ROLES.KALLAN]: {
    id: ROLES.KALLAN,
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    title: 'The Phantom Thief',
    description: 'Sits at the bottom of the ladder, hidden among the sealed chits. The thief never scores: the whole round hangs on whether the Police names them.',
  },
  [ROLES.PRAJA]: {
    id: ROLES.PRAJA,
    name: 'Praja',
    malayalam: 'പ്രജ',
    title: 'The Loyal Citizen',
    description: 'Not on the ladder at all — an innocent citizen whose sealed chit misleads every chooser.',
  },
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

/** Phases where a player owes the court an action and shows the countdown timer. */
export const TIMED_ACTION_PHASES = [
  GAME_PHASES.RAJA_REVEAL,
  GAME_PHASES.DISCOVERY,
  GAME_PHASES.POLICE_IDENTIFY,
];

/** Remaining seconds at which every client flags the countdown as a warning. */
export const TIMER_WARNING_SECONDS = 10;
/** Remaining seconds at which the countdown switches to its critical alarm style. */
export const TIMER_CRITICAL_SECONDS = 5;

/**
 * The discovery ladder, highest rank first. The host's custom roles slot in below the
 * Rani and above the Mantri in the order they were authored, so the sequence is derived
 * from the room's configuration instead of being hardcoded per player count.
 */
export const TOP_OF_THE_LADDER = ROLES.RAJA;
/** Every ladder step ends here: the Police is always the final chooser. */
export const BOTTOM_OF_THE_LADDER = ROLES.KALLAN;

/**
 * Seats these roles always take in the deal. Four is exactly MIN_PLAYERS, so a four-seat
 * court deals the traditional Raja → Rani → Police → Kallan ladder with nothing else.
 */
export const ALWAYS_DEALT_ROLES = [ROLES.RAJA, ROLES.RANI, ROLES.POLICE, ROLES.KALLAN];

/**
 * Configurable points per rank. A rung's value is what its holder earns for discovering
 * the rank below them, so the ladder pays out top-down: the Raja who finds the Rani banks
 * `rolePoints.RAJA`. The POLICE value is the exception: it is what the Police earns for
 * naming the Kallan on the final call. The Kallan is pinned to 0 and is never a paid rank —
 * see `sanitizeRolePoints`.
 * Custom roles carry their own `points` on the role definition and are not listed here.
 */
export const CORE_ROLE_IDS = [
  ROLES.RAJA,
  ROLES.RANI,
  ROLES.MANTRI,
  ROLES.POLICE,
  ROLES.KALLAN,
  ROLES.PRAJA,
];

/** Ranks the scoring rules refuse to pay, whatever the host types into the pricing table. */
export const ALWAYS_ZERO_ROLES = [ROLES.KALLAN];

export const ROLE_POINTS_MIN = 0;
export const ROLE_POINTS_MAX = 5000;

export const DEFAULT_ROLE_POINTS = {
  [ROLES.RAJA]: 1000,
  [ROLES.RANI]: 800,
  [ROLES.MANTRI]: 600,
  // Paid to the Police for naming the thief on the final call.
  [ROLES.POLICE]: 400,
  // The thief never scores. Pinned here and in sanitizeRolePoints.
  [ROLES.KALLAN]: 0,
  [ROLES.PRAJA]: 0,
};

export const ROLE_POINTS_PRESETS = {
  classic: {
    label: 'Classic Durbar',
    points: { ...DEFAULT_ROLE_POINTS },
  },
  highStakes: {
    label: 'High Stakes',
    points: {
      [ROLES.RAJA]: 1200,
      [ROLES.RANI]: 900,
      [ROLES.MANTRI]: 700,
      [ROLES.POLICE]: 500,
      [ROLES.KALLAN]: 0,
      [ROLES.PRAJA]: 0,
    },
  },
  friendly: {
    label: 'Friendly Court',
    points: {
      [ROLES.RAJA]: 1000,
      [ROLES.RANI]: 700,
      [ROLES.MANTRI]: 500,
      [ROLES.POLICE]: 300,
      [ROLES.KALLAN]: 0,
      [ROLES.PRAJA]: 100,
    },
  },
};

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 50;
export const ROUND_PRESETS = [1, 3, 5, 10];
export const ROUND_RESULTS_AUTO_NEXT_MS = 5000;

/**
 * Server-side phase durations. `discoverySeconds` is the clock a single chooser gets to
 * find the rank below them; every hand-off of the search — to the player who stole the
 * chooser's card, or down to the next rung — re-arms it after TURN_TRANSITION_MS, so a
 * longer ladder simply means more timed turns rather than a longer one.
 */
export const PHASE_TIMER_LIMITS = {
  // The deal window is how long players get to scratch their chit, so it stays wide
  // and generous; the phase still ends early the moment everyone has revealed.
  roleAssignmentSeconds: { min: 8, max: 30, default: 15 },
  rajaRevealSeconds: { min: 4, max: 30, default: 10 },
  discoverySeconds: { min: 8, max: 120, default: 45 },
  policeIdentifySeconds: { min: 8, max: 180, default: 60 },
  revealSeconds: { min: 3, max: 20, default: 5 },
  roundResultsSeconds: { min: 3, max: 60, default: 5 },
};

/**
 * After any accepted pick the rung is frozen for this long, so the court can render the
 * exchange and the turn passing before the next one lands. The next chooser's decision
 * clock only starts once this transition ends, so nobody loses thinking time to the
 * animation. A second pick inside the window is refused by the engine, which is what
 * makes an exchange atomic across all clients.
 */
export const TURN_TRANSITION_MS = 5000;

/** How long an AI chooser takes to act on a rung: a random 3–6 second think. */
export const AI_THINKING_MS = { min: 3000, max: 6000 };

export const DEFAULT_SETTINGS = {
  totalRounds: 5,
  phaseTimers: Object.fromEntries(
    Object.entries(PHASE_TIMER_LIMITS).map(([k, v]) => [k, v.default])
  ),
  rolePoints: { ...DEFAULT_ROLE_POINTS },
};

/**
 * A court needs these many seats to deal the ladder. A friends room with fewer humans is
 * topped up with AI players on start, so the minimum is never a reason the host cannot
 * begin a match.
 */
export const MIN_PLAYERS = 4;
/**
 * AI seats fill the court but never *are* the court: a friends room is multiplayer, so the
 * host cannot start until this many real players have joined. Solo play is a separate mode.
 */
export const MIN_HUMAN_PLAYERS = 2;
export const MAX_PLAYERS = 10;
export const AI_PLAYER_COUNTS = [4, 6, 8, 10];
export const AI_DIFFICULTIES = ['easy', 'medium', 'hard'];

/**
 * Host-authored roles for a friends room. Only the seats between the Rani and the Police
 * can ever hold one — Raja, Rani, Police and Kallan are the ladder's fixed rungs — and a
 * full court still keeps one sealed Praja so the final search is a deduction, so the
 * largest ladder any room can deal is five rungs wide below its fixed four.
 */
export const MAX_CUSTOM_ROLES = MAX_PLAYERS - 5;
export const CUSTOM_ROLE_ID_PREFIX = 'cr';
export const CUSTOM_ROLE_NAME_MIN = 2;
export const CUSTOM_ROLE_NAME_MAX = 16;
export const CUSTOM_ROLE_DESCRIPTION_MAX = 180;
export const CUSTOM_ROLE_POINTS_MIN = 0;
export const CUSTOM_ROLE_POINTS_MAX = 5000;

export const AI_BOT_PROFILES = [
  {
    name: 'Appukuttan',
    avatar: 'elephant',
    personality: 'Impulsive & witty',
    quips: {
      raja: 'Order in the Durbar! Find that rascal at once!',
      rani: 'The Rani sits nearest the throne — look there!',
      police: 'My keen eyes missed nothing on patrol.',
      mantri: 'Trust my gut—this one looks terribly guilty!',
      caught: 'Aha! Caught red-handed with the royal mangoes!',
      escaped: 'Ayyo! How did the Kallan slip right past us?!',
      alibi: 'I was only checking the temple lamp, honest!',
    },
  },
  {
    name: 'Meenakshi',
    avatar: 'lotus',
    personality: 'Sharp & observant',
    quips: {
      raja: 'Let justice shine brighter than gold today.',
      rani: 'A queen cannot hide the way she stands.',
      police: 'Follow the trail carefully, Minister.',
      mantri: 'Every clue points in one direction.',
      caught: 'The truth always surfaces in the royal court.',
      escaped: 'A clever disguise, I must admit.',
      alibi: 'Look at the calmest face—that is where the thief hides.',
    },
  },
  {
    name: 'Kochumon',
    avatar: 'tiger',
    personality: 'Analytical strategist',
    quips: {
      raja: 'Let us weigh every alibi with precision.',
      rani: 'Rank two is always the second most nervous.',
      police: 'Eliminating suspects systematically.',
      mantri: 'By pure deduction, the thief stands revealed.',
      caught: 'The math never lies!',
      escaped: 'Interesting... someone bluffed well this round.',
      alibi: 'My movements are completely accounted for.',
    },
  },
  {
    name: 'Kalyani',
    avatar: 'peacock',
    personality: 'Bold & theatrical',
    quips: {
      raja: 'Bow before the crown, citizens!',
      rani: 'Crown her or clear her — let us see!',
      police: 'I have marked a suspicious shadow!',
      mantri: 'Dramatic pause... and the culprit is YOU!',
      caught: 'Bravo! Justice served in grand style!',
      escaped: 'What a plot twist!',
      alibi: 'Could someone this regal ever be a thief?',
    },
  },
  {
    name: 'Unnikrishnan',
    avatar: 'lamp',
    personality: 'Calm & cautious',
    quips: {
      raja: 'Peace in the realm comes first.',
      rani: 'Carefully now. The Rani chooses after me.',
      police: 'Patrol complete. Proceed wisely.',
      mantri: 'Let me deliberate carefully before accusing.',
      caught: 'Harmony returns to the kingdom.',
      escaped: 'We must be even more vigilant next round.',
      alibi: 'I keep to myself and pay my taxes.',
    },
  },
  {
    name: 'Shobha',
    avatar: 'crown',
    personality: 'Intuitive & playful',
    quips: {
      raja: 'Who dares steal from my treasury?',
      rani: 'My gut says the Rani is smiling too wide!',
      police: 'Hmm, someone is sweating!',
      mantri: 'My sixth sense is tingling!',
      caught: 'Kallan pidichu! Gotcha!',
      escaped: 'Oh no, they fooled us all!',
      alibi: 'Not me! Look at the others whispering!',
    },
  },
  {
    name: 'Damodaran',
    avatar: 'mask',
    personality: 'Stoic & unreadable',
    quips: {
      raja: 'Speak only the truth in this hall.',
      rani: 'Find the Rani. Then she hunts.',
      police: 'Evidence logged.',
      mantri: 'My verdict is final.',
      caught: 'As expected.',
      escaped: 'An error in judgment.',
      alibi: 'Silence is not guilt.',
    },
  },
  {
    name: 'Thangappan',
    avatar: 'boat',
    personality: 'Lucky & spirited',
    quips: {
      raja: 'Row the royal boat straight to the thief!',
      rani: 'Let fortune point at the Rani!',
      police: 'Spotted footprints by the backwater!',
      mantri: 'Here goes nothing—let us catch a Kallan!',
      caught: 'Jackpot! Straight into the net!',
      escaped: 'Swam right out of our hands!',
      alibi: 'Just fishing by the ghats, nothing suspicious!',
    },
  },
  {
    name: 'Devika',
    avatar: 'gem',
    personality: 'Clever & perceptive',
    quips: {
      raja: 'A wise court fears no shadow.',
      rani: 'The Rani holds the next clue — find her.',
      police: 'One suspect stands out from the crowd.',
      mantri: 'Notice the hesitation—there is your thief.',
      caught: 'Checkmate, Kallan!',
      escaped: 'Well played, shadow.',
      alibi: 'Check anyone else, my hands are clean.',
    },
  },
];

export const AVATARS = [
  'crown',
  'tiger',
  'peacock',
  'elephant',
  'lotus',
  'lamp',
  'boat',
  'mask',
  'gem',
  'shield',
];
