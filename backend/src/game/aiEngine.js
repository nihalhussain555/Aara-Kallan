import crypto from 'node:crypto';
import { AI_BOT_PROFILES, AI_THINKING_MS, AVATARS, ROLES } from './constants.js';
import { getDiscoveryCandidateIds } from './gameEngine.js';

function pickRandom(items) {
  return items[crypto.randomInt(0, items.length)];
}

/** Suffixes used only when the roster is outrun, so a refilled court never shows two namesakes. */
const BOT_NAME_SUFFIXES = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * Mints `count` AI seats. Names and avatars are drawn from the profile roster but reserved
 * against every player already seated — including bots from an earlier top-up — so the
 * mid-round refill in `ensureMinimumPlayers` can never clone a seat. When the roster runs
 * out, the same personality comes back under a numbered name and a free avatar.
 */
export function createBotPlayers(count, difficulty = 'medium', excludeNames = [], excludeAvatars = []) {
  const takenNames = new Set(excludeNames.map((n) => String(n).toLowerCase()));
  const takenAvatars = new Set(excludeAvatars);
  const bots = [];

  for (let i = 0; i < count; i += 1) {
    // A name is the hard constraint: seating the same personality twice would clone a court.
    const profile =
      AI_BOT_PROFILES.find((p) => !takenNames.has(p.name.toLowerCase())) ||
      AI_BOT_PROFILES[i % AI_BOT_PROFILES.length];

    let name = profile.name;
    for (const suffix of BOT_NAME_SUFFIXES) {
      if (!takenNames.has(name.toLowerCase())) break;
      name = `${profile.name} ${suffix}`;
    }
    if (takenNames.has(name.toLowerCase())) name = `${profile.name} ${bots.length + 1}`;

    // An avatar clash is only cosmetic, so the bot borrows a spare icon instead of the whole
    // profile being skipped — that is what used to push a later bot into a numbered namesake.
    const avatar = takenAvatars.has(profile.avatar)
      ? AVATARS.find((a) => !takenAvatars.has(a)) || profile.avatar
      : profile.avatar;

    takenNames.add(name.toLowerCase());
    takenAvatars.add(avatar);

    bots.push({
      id: `bot-${crypto.randomUUID().slice(0, 8)}`,
      name,
      avatar,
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

  // `candidates` is already the legal, still-sealed set with every seat this rung cleared
  // removed, so there is nothing else for a bot to deduce from: it picks blind inside it.
  return pickRandom(candidates);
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

/**
 * How long an AI chooser spends thinking on its rung: a flat 3–6 second window, identical
 * on every difficulty so the "AI is thinking" beat never leaks how well it will pick.
 * The scheduler adds the between-turn transition on top and the engine clamps the whole
 * thing to the rung's server-owned deadline.
 */
export function getAiThinkingDelayMs() {
  const span = Math.max(100, AI_THINKING_MS.max - AI_THINKING_MS.min);
  return AI_THINKING_MS.min + crypto.randomInt(0, span);
}
