import crypto from 'node:crypto';
import { AI_BOT_PROFILES, ROLES } from './constants.js';
import { getValidSuspectIds } from './gameEngine.js';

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
 * Police AI names the player it believes is the Kallan during the identification turn.
 * Uses only legal public information (revealed roles from past rounds, court clues) —
 * never reads another player's hidden role.
 */
export function choosePoliceTarget(room, botPlayer) {
  const rs = room.roundState;
  const difficulty = room.difficulty || botPlayer.difficulty || 'medium';
  const candidates = room.players.filter(
    (p) => p.id !== rs.rajaId && p.id !== rs.policeId
  );
  if (candidates.length === 0) return null;

  if (difficulty === 'easy') {
    return pickRandom(candidates).id;
  }

  // Public history: roles were revealed at the end of every finished round.
  const history = room.roundHistory || [];
  const recentRoles = {};
  for (const hist of history.slice(-3)) {
    for (const [id, role] of Object.entries(hist.roles || {})) {
      (recentRoles[id] ||= []).push(role);
    }
  }
  const escapeCounts = {};
  for (const hist of history) {
    if (!hist.caught && hist.kallanId) {
      escapeCounts[hist.kallanId] = (escapeCounts[hist.kallanId] || 0) + 1;
    }
  }

  if (difficulty === 'hard') {
    // Weighted pick: favour repeat escapees and high scorers, discount players who
    // were publicly the Kallan in the most recent round (roles rotate each deal).
    const weighted = [];
    for (const c of candidates) {
      let weight = 2 + (escapeCounts[c.id] || 0) * 2;
      if ((room.scores[c.id] || 0) > 1500) weight += 1;
      const lastRole = recentRoles[c.id]?.[recentRoles[c.id].length - 1];
      if (lastRole === ROLES.KALLAN || lastRole === ROLES.RAJA) weight = Math.max(1, weight - 1);
      for (let i = 0; i < weight; i += 1) weighted.push(c.id);
    }
    return pickRandom(weighted);
  }

  // Medium: basic clue use — history tells which players escaped suspicion before.
  const escapeWeighted = candidates.filter((c) => (escapeCounts[c.id] || 0) > 0);
  if (escapeWeighted.length > 0 && crypto.randomInt(0, 100) < 55) {
    return pickRandom(escapeWeighted).id;
  }
  return pickRandom(candidates).id;
}

/**
 * Mantri AI uses the Police identification clue during COURT_ACTION (for 5+ players).
 */
export function chooseMantriInspectTarget(room, botPlayer) {
  const rs = room.roundState;
  if (room.players.length < 5) return null;

  const difficulty = room.difficulty || botPlayer.difficulty || 'medium';
  let candidates = room.players.filter(
    (p) => p.id !== rs.rajaId && p.id !== rs.mantriId
  );
  if (candidates.length === 0) return null;

  const clue = rs.policeAction?.publicClue;

  if (difficulty === 'easy') {
    return pickRandom(candidates).id;
  }

  if (clue?.type === 'CLEARED') {
    const filtered = candidates.filter((p) => !clue.suspectIds.includes(p.id));
    if (filtered.length > 0) candidates = filtered;
  }

  if (difficulty === 'hard' && clue?.type === 'WARRANT' && clue.suspectIds.length > 0) {
    // Hard Mantri inspects one of the warrant suspects to deduce the exact Kallan!
    const warrantCandidates = candidates.filter((p) => clue.suspectIds.includes(p.id));
    if (warrantCandidates.length > 0) {
      return pickRandom(warrantCandidates).id;
    }
  }

  return pickRandom(candidates).id;
}

/**
 * Mantri AI chooses who to accuse as Kallan.
 * Strictly uses only information legally available to Mantri.
 */
export function chooseMantriGuess(room, botPlayer) {
  const rs = room.roundState;
  const difficulty = room.difficulty || botPlayer.difficulty || 'medium';
  const validIds = getValidSuspectIds(rs, room.players);
  if (validIds.length === 0) return null;

  if (difficulty === 'easy') {
    // Easy AI mostly guesses randomly, occasionally ignoring clues
    const clue = rs.policeAction?.publicClue;
    if (clue?.type === 'WARRANT' && crypto.randomInt(0, 100) < 35) {
      const inWarrant = validIds.filter((id) => clue.suspectIds.includes(id));
      if (inWarrant.length > 0) return pickRandom(inWarrant);
    }
    return pickRandom(validIds);
  }

  let pool = [...validIds];
  const clue = rs.policeAction?.publicClue;
  const mantriInspect = rs.mantriAction;

  // Apply Police clue
  if (clue?.type === 'CLEARED') {
    const remaining = pool.filter((id) => !clue.suspectIds.includes(id));
    if (remaining.length > 0) pool = remaining;
  } else if (clue?.type === 'WARRANT') {
    const warrantPool = pool.filter((id) => clue.suspectIds.includes(id));
    if (warrantPool.length > 0) {
      if (difficulty === 'hard' || crypto.randomInt(0, 100) < 85) {
        pool = warrantPool;
      }
    }
  }

  // Apply Mantri's own inspection
  if (mantriInspect?.inspectedId) {
    if (mantriInspect.inspectedRoleCategory === 'PRAJA') {
      const remaining = pool.filter((id) => id !== mantriInspect.inspectedId);
      if (remaining.length > 0) pool = remaining;
    } else if (
      mantriInspect.inspectedRoleCategory === 'SUSPECT_OR_POLICE' &&
      pool.includes(mantriInspect.inspectedId)
    ) {
      // In Hard mode with a Police Warrant, a SUSPECT_OR_POLICE inside the warrant is definitely not Police (Police never flags self) -> guaranteed Kallan!
      if (
        difficulty === 'hard' &&
        clue?.type === 'WARRANT' &&
        clue.suspectIds.includes(mantriInspect.inspectedId)
      ) {
        return mantriInspect.inspectedId;
      }
      if (difficulty === 'hard' && crypto.randomInt(0, 100) < 80) {
        return mantriInspect.inspectedId;
      }
      if (difficulty === 'medium' && crypto.randomInt(0, 100) < 65) {
        return mantriInspect.inspectedId;
      }
    }
  }

  if (difficulty === 'hard' && pool.length > 1) {
    // Favor suspects who haven't been Police recently or have higher scores
    const recentPolice = new Set(
      (room.roundHistory || []).slice(-2).map((h) => h.policeId).filter(Boolean)
    );
    const nonRecentPolice = pool.filter((id) => !recentPolice.has(id));
    if (nonRecentPolice.length > 0 && crypto.randomInt(0, 100) < 65) {
      return pickRandom(nonRecentPolice);
    }
  }

  return pickRandom(pool);
}

export function getBotDelayMs(difficulty = 'medium', minBase = 800, maxBase = 1800) {
  const multiplier = difficulty === 'hard' ? 0.85 : difficulty === 'easy' ? 1.1 : 1.0;
  const span = Math.max(100, maxBase - minBase);
  return Math.round((minBase + crypto.randomInt(0, span)) * multiplier);
}
