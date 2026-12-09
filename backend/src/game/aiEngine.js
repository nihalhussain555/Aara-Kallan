import crypto from 'node:crypto';
import { AI_BOT_PROFILES, ROLES } from './constants.js';
import { getDiscoveryCandidateIds } from './gameEngine.js';

function pickRandom(items) {
  return items[crypto.randomInt(0, items.length)];
}

export function createBotPlayers(count, difficulty = 'medium', excludeNames = [], excludeAvatars = []) {
  const available = AI_BOT_PROFILES.filter(
    (p) => !excludeNames.includes(p.name) && !excludeAvatars.includes(p.avatar)
  );
  const pool = available.length >= count ? available : AI_BOT_PROFILES;

  const bots = [];
  for (let i = 0; i < count; i += 1) {
    const profile = pool[i % pool.length];
    bots.push({
      id: `bot-${crypto.randomUUID().slice(0, 8)}`,
      name: profile.name,
      avatar: profile.avatar,
      isBot: true,
      difficulty,
      personality: profile.personality,
      quips: profile.quips,
      ready: true,
      connected: true,
      reconnectToken: null,
    });
  }
  return bots;
}

export function getBotQuip(bot, contextKey) {
  if (!bot?.quips) return null;
  return bot.quips[contextKey] || null;
}

/**
 * The bot holding the current rung of the ladder picks who to search for.
 * Uses only legal public information (whose chit is still sealed, which seats it has
 * already cleared, the Police warrant clue) — never reads a hidden role.
 */
export function chooseDiscoveryTarget(room, botPlayer) {
  const rs = room.roundState;
  const d = rs?.discovery;
  if (!d || d.complete) return null;

  const candidates = getDiscoveryCandidateIds(rs, room.players);
  if (candidates.length === 0) return null;

  const difficulty = room.difficulty || botPlayer.difficulty || 'medium';
  const clue = rs.policeAction?.publicClue;

  if (difficulty === 'easy') {
    return pickRandom(candidates);
  }

  // The final rung hunts the Kallan with a public warrant naming two seats.
  if (d.targetRole === ROLES.KALLAN && clue?.type === 'WARRANT') {
    const flagged = candidates.filter((id) => clue.suspectIds.includes(id));
    if (flagged.length > 0 && (difficulty === 'hard' || crypto.randomInt(0, 100) < 70)) {
      return pickRandom(flagged);
    }
  }

  // Harder bots never waste a turn on a seat the court already cleared.
  const unsearched = candidates.filter((id) => !d.triedIds.includes(id));
  if (unsearched.length === 0) return pickRandom(candidates);
  if (difficulty === 'medium' && crypto.randomInt(0, 100) < 20) {
    return pickRandom(candidates);
  }
  return pickRandom(unsearched);
}

/**
 * Which line from the bot profile the chooser should say when its rung begins.
 */
export function getChooserQuipKey(role) {
  switch (role) {
    case ROLES.RAJA:
      return 'raja';
    case ROLES.RANI:
      return 'rani';
    case ROLES.MANTRI:
      return 'mantri';
    case ROLES.POLICE:
      return 'police';
    default:
      return 'alibi';
  }
}

export function getBotDelayMs(difficulty = 'medium', minBase = 800, maxBase = 1800) {
  const multiplier = difficulty === 'hard' ? 0.85 : difficulty === 'easy' ? 1.1 : 1.0;
  const span = Math.max(100, maxBase - minBase);
  return Math.round((minBase + crypto.randomInt(0, span)) * multiplier);
}
