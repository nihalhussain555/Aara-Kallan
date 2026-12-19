export const ROLE_DEFINITIONS = [
  {
    id: 'RAJA',
    name: 'Raja',
    malayalam: 'രാജാവ്',
    title: 'The Sovereign King',
    description: 'Revealed first each round. Names the player believed to hold the Rani chit.',
    points: 1600,
  },
  {
    id: 'RANI',
    name: 'Rani',
    malayalam: 'റാണി',
    title: 'The Queen of the Court',
    description: 'Found by the Raja and takes the next search when included in the progression.',
    points: 1500,
  },
  {
    id: 'MANTHRI',
    name: 'Manthri',
    malayalam: 'മന്ത്രി',
    title: 'The Royal Minister',
    description: 'A distinct court role that may take a search turn in larger courts.',
    points: 1400,
  },
  {
    id: 'POLICE',
    name: 'Police',
    malayalam: 'പോലീസ്',
    title: 'The Royal Investigator',
    description: 'Makes the final call to identify the Kallan and end the round.',
    points: 1300,
  },
  {
    id: 'KALLAN',
    name: 'Kallan',
    malayalam: 'കള്ളൻ',
    title: 'The Phantom Thief',
    description: 'Stays hidden from the Police. The Kallan never earns points.',
    points: 0,
  },
  {
    id: 'SENATHIPATHI',
    name: 'Senathipathi',
    title: 'The Field Marshal',
    description: 'A senior commander in the royal court.',
    points: 1200,
  },
  {
    id: 'THALAPATHI',
    name: 'Thalapathi',
    title: 'The Commander',
    description: 'A trusted leader of the royal forces.',
    points: 1100,
  },
  {
    id: 'AMAICHAR',
    name: 'Amaichar',
    title: 'The Royal Councillor',
    description: 'A respected adviser in the royal court.',
    points: 1000,
  },
  {
    id: 'COMMANDER',
    name: 'Commander',
    title: 'The Court Commander',
    description: 'A senior officer serving the court.',
    points: 900,
  },
  {
    id: 'SPY',
    name: 'Spy',
    title: 'The Royal Informant',
    description: 'A discreet observer moving through the court.',
    points: 800,
  },
  {
    id: 'MINISTER',
    name: 'Minister',
    title: 'The Royal Minister',
    description: 'A trusted minister serving the kingdom.',
    points: 700,
  },
  {
    id: 'GUARD',
    name: 'Guard',
    title: 'The Palace Guard',
    description: 'A loyal protector of the royal court.',
    points: 600,
  },
  {
    id: 'AMBASSADOR',
    name: 'Ambassador',
    title: 'The Royal Envoy',
    description: 'A diplomatic representative of the kingdom.',
    points: 500,
  },
  {
    id: 'GENERAL',
    name: 'General',
    title: 'The Royal General',
    description: 'A decorated leader of the kingdom’s forces.',
    points: 400,
  },
  {
    id: 'TREASURER',
    name: 'Treasurer',
    title: 'The Keeper of the Treasury',
    description: 'A custodian of the kingdom’s royal accounts.',
    points: 300,
  },
  {
    id: 'COMMANDER_IN_CHIEF',
    name: 'Commander-in-Chief',
    title: 'The Supreme Commander',
    description: 'The highest-ranking officer in the royal court.',
    points: 200,
  },
];

export const ROLE_IDS = ROLE_DEFINITIONS.map((role) => role.id);
export const DEFAULT_ROLE_POINTS = Object.fromEntries(
  ROLE_DEFINITIONS.map((role) => [role.id, role.points])
);

const FIXED_ROLE_IDS = ['RAJA', 'RANI', 'POLICE', 'KALLAN'];
const OPTIONAL_ROLE_IDS = ROLE_IDS.filter((roleId) => !FIXED_ROLE_IDS.includes(roleId));
const BASE_PROGRESSION = ['RAJA', 'RANI', 'MANTHRI', 'POLICE', 'KALLAN'];
const FOUR_PLAYER_PROGRESSION = ['RAJA', 'RANI', 'POLICE', 'KALLAN'];

export const PLAYER_ROLE_CONFIG = Object.fromEntries(
  Array.from({ length: 13 }, (_, index) => {
    const playerCount = index + 4;
    const roles =
      playerCount === 4
        ? FOUR_PLAYER_PROGRESSION
        : [...BASE_PROGRESSION.slice(0, 4), 'KALLAN', ...OPTIONAL_ROLE_IDS.slice(1, playerCount - 4)];
    const progression =
      playerCount === 4 || playerCount === 5
        ? FOUR_PLAYER_PROGRESSION
        : BASE_PROGRESSION;
    return [playerCount, { roles, progression }];
  })
);

/**
 * Host-authored roles replace optional roster roles in order. Only configured progression
 * roles get a search turn; later roles remain unique sealed seats and preserve deduction.
 */
export function roleConfigurationFor(playerCount, customRoles = []) {
  const config = PLAYER_ROLE_CONFIG[playerCount];
  if (!config) return null;

  const optionalRoles = config.roles.filter((roleId) => !FIXED_ROLE_IDS.includes(roleId));
  const custom = customRoles.slice(0, optionalRoles.length);
  const replacements = new Map(
    optionalRoles.map((roleId, index) => [
      roleId,
      custom[index]?.id || roleId,
    ])
  );
  const replace = (roleId) => replacements.get(roleId) || roleId;

  return {
    roles: config.roles.map(replace),
    progression: config.progression.map(replace),
  };
}
