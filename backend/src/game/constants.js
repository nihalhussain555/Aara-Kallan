export const ROLES = {
  RAJA: 'RAJA',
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
    description: 'Revealed first each round. Commands the royal court and always secures the royal treasury.',
  },
  [ROLES.MANTRI]: {
    id: ROLES.MANTRI,
    name: 'Mantri',
    malayalam: 'മന്ത്രി',
    title: 'The Royal Minister',
    description: 'Examines the clues and makes the final accusation to catch the Kallan.',
  },
  [ROLES.POLICE]: {
    id: ROLES.POLICE,
    name: 'Police',
    malayalam: 'പോലീസ്',
    title: 'The Royal Investigator',
    description: 'Patrols the court in secret, investigates one suspect, and issues a clue to guide the Mantri.',
  },
  [ROLES.KALLAN]: {
    id: ROLES.KALLAN,
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    title: 'The Phantom Thief',
    description: 'Blends among the court and avoids detection. Steals the Minister’s reward if wrongly accused!',
  },
  [ROLES.PRAJA]: {
    id: ROLES.PRAJA,
    name: 'Praja',
    malayalam: 'പ്രജ',
    title: 'The Loyal Citizen',
    description: 'An innocent citizen of the kingdom hoping order prevails.',
  },
};

export const GAME_PHASES = {
  LOBBY: 'LOBBY',
  ROLE_ASSIGNMENT: 'ROLE_ASSIGNMENT',
  RAJA_REVEAL: 'RAJA_REVEAL',
  COURT_ACTION: 'COURT_ACTION',
  MANTRI_GUESS: 'MANTRI_GUESS',
  REVEAL_ROLES: 'REVEAL_ROLES',
  ROUND_RESULTS: 'ROUND_RESULTS',
  GAME_OVER: 'GAME_OVER',
};

export const DEFAULT_SCORING = {
  raja: 1000,
  mantriCatch: 800,
  mantriMiss: 0,
  policeCatch: 500,
  policeMiss: 250,
  policePatrolBonus: 100,
  kallanCaught: 0,
  kallanEscape: 800,
  prajaCatch: 300,
  prajaMiss: 200,
};

export const SCORING_PRESETS = {
  classic: {
    label: 'Classic Durbar',
    ...DEFAULT_SCORING,
  },
  highStakes: {
    label: 'High Stakes',
    raja: 1000,
    mantriCatch: 900,
    mantriMiss: 0,
    policeCatch: 600,
    policeMiss: 150,
    policePatrolBonus: 150,
    kallanCaught: 0,
    kallanEscape: 1000,
    prajaCatch: 350,
    prajaMiss: 100,
  },
  friendly: {
    label: 'Friendly Court',
    raja: 1000,
    mantriCatch: 800,
    mantriMiss: 200,
    policeCatch: 500,
    policeMiss: 350,
    policePatrolBonus: 100,
    kallanCaught: 100,
    kallanEscape: 700,
    prajaCatch: 400,
    prajaMiss: 300,
  },
};

export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 50;
export const ROUND_PRESETS = [1, 3, 5, 10];
export const ROUND_RESULTS_AUTO_NEXT_MS = 5000;

export const DEFAULT_SETTINGS = {
  totalRounds: 5,
  turnTimerSeconds: 25,
  actionTimerSeconds: 15,
  scoring: { ...DEFAULT_SCORING },
};

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 10;
export const AI_PLAYER_COUNTS = [4, 6, 8, 10];
export const AI_DIFFICULTIES = ['easy', 'medium', 'hard'];

export const AI_BOT_PROFILES = [
  {
    name: 'Appukuttan',
    avatar: 'elephant',
    personality: 'Impulsive & witty',
    quips: {
      raja: 'Order in the Durbar! Find that rascal at once!',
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
