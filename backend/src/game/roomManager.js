import crypto from 'node:crypto';
import {
  AVATARS,
  AI_DIFFICULTIES,
  AI_PLAYER_COUNTS,
  DEFAULT_SETTINGS,
  GAME_PHASES,
  MAX_CUSTOM_ROLES,
  MAX_PLAYERS,
  MIN_HUMAN_PLAYERS,
  MIN_PLAYERS,
} from './constants.js';
import { sanitizeSettings, validateCustomRoleDraft, validateRoundCount } from './gameEngine.js';
import { createBotPlayers } from './aiEngine.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.socketIndex = new Map(); // socketId -> { roomCode, playerId }
  }

  generateRoomCode() {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not generate unique room code.');
  }

  sanitizePlayerName(name) {
    if (typeof name !== 'string') return '';
    return name.trim().replace(/\s+/g, ' ').slice(0, 20);
  }

  pickAvatar(preferred, usedAvatars = []) {
    if (preferred && AVATARS.includes(preferred) && !usedAvatars.includes(preferred)) {
      return preferred;
    }
    const free = AVATARS.find((a) => !usedAvatars.includes(a));
    return free || AVATARS[crypto.randomInt(0, AVATARS.length)];
  }

  createRoom({ playerName, avatar, settings, mode = 'friends', aiConfig = null, socketId }) {
    const cleanName = this.sanitizePlayerName(playerName);
    if (cleanName.length < 2) {
      return { ok: false, error: 'Please enter a player name (at least 2 characters).' };
    }

    if (settings && settings.totalRounds !== undefined) {
      const roundCheck = validateRoundCount(settings.totalRounds);
      if (!roundCheck.ok) {
        return { ok: false, error: roundCheck.error };
      }
    }
    if (settings?.playerCount !== undefined) {
      const requestedCount = Number(settings.playerCount);
      if (
        !Number.isInteger(requestedCount) ||
        requestedCount < MIN_PLAYERS ||
        requestedCount > MAX_PLAYERS
      ) {
        return {
          ok: false,
          error: `Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`,
        };
      }
    }
    if (
      mode === 'ai' &&
      aiConfig?.playerCount !== undefined &&
      !AI_PLAYER_COUNTS.includes(Number(aiConfig.playerCount))
    ) {
      return {
        ok: false,
        error: `AI court size must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`,
      };
    }

    const code = this.generateRoomCode();
    const playerId = `p-${crypto.randomUUID().slice(0, 12)}`;
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    const chosenAvatar = this.pickAvatar(avatar);

    const hostPlayer = {
      id: playerId,
      name: cleanName,
      avatar: chosenAvatar,
      isBot: false,
      ready: true,
      connected: true,
      socketId,
      reconnectToken,
      // Voice chat is opt-in per player; audio itself never passes through this server.
      voiceEnabled: false,
      micMuted: false,
    };

    const players = [hostPlayer];
    let difficulty = null;
    let targetPlayerCount = Number(settings?.playerCount);

    if (mode === 'ai') {
      const targetCount = AI_PLAYER_COUNTS.includes(Number(aiConfig?.playerCount))
        ? Number(aiConfig.playerCount)
        : 4;
      targetPlayerCount = targetCount;
      difficulty = AI_DIFFICULTIES.includes(aiConfig?.difficulty)
        ? aiConfig.difficulty
        : 'medium';
      const bots = createBotPlayers(targetCount - 1, difficulty, [cleanName], [chosenAvatar]);
      players.push(...bots);
    }

    const scores = {};
    for (const p of players) {
      scores[p.id] = 0;
    }

    const room = {
      code,
      mode: mode === 'ai' ? 'ai' : 'friends',
      difficulty,
      hostId: playerId,
      status: 'LOBBY', // LOBBY | IN_GAME | GAME_OVER
      settings: sanitizeSettings({ ...settings, playerCount: targetPlayerCount }),
      players,
      scores,
      // Host-authored roles, keyed to this room. Empty list = the traditional court deck.
      customRoles: [],
      roundState: null,
      roundHistory: [],
      // Filled in by the socket layer when the last round settles.
      gameWinner: null,
      gameWinnerTied: false,
      createdAt: Date.now(),
      timers: {
        phaseTimeout: null,
        deadlineTimeout: null,
        aiTimeouts: [],
        disconnectTimeouts: new Map(),
      },
    };

    this.rooms.set(code, room);
    if (socketId) {
      this.socketIndex.set(socketId, { roomCode: code, playerId });
    }

    return { ok: true, room, player: hostPlayer };
  }

  joinRoom({ roomCode, playerName, avatar, socketId }) {
    const code = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      return { ok: false, error: 'Invalid room code format. Enter a 6-character code.' };
    }

    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Room not found. Double-check the 6-character code.' };
    }
    if (room.mode === 'ai') {
      return { ok: false, error: 'Cannot join a solo AI game room.' };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, error: 'This game has already started. You cannot join mid-game.' };
    }
    if (room.players.length >= room.settings.playerCount) {
      return { ok: false, error: `Room is full (maximum ${room.settings.playerCount} players).` };
    }

    const cleanName = this.sanitizePlayerName(playerName);
    if (cleanName.length < 2) {
      return { ok: false, error: 'Please enter a player name (at least 2 characters).' };
    }

    const duplicate = room.players.some(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: 'That name is already taken in this room. Choose another.' };
    }

    const playerId = `p-${crypto.randomUUID().slice(0, 12)}`;
    const reconnectToken = crypto.randomBytes(16).toString('hex');
    const usedAvatars = room.players.map((p) => p.avatar);
    const chosenAvatar = this.pickAvatar(avatar, usedAvatars);

    const player = {
      id: playerId,
      name: cleanName,
      avatar: chosenAvatar,
      isBot: false,
      ready: false,
      connected: true,
      socketId,
      reconnectToken,
      voiceEnabled: false,
      micMuted: false,
    };

    room.players.push(player);
    room.scores[player.id] = 0;

    if (socketId) {
      this.socketIndex.set(socketId, { roomCode: code, playerId });
    }

    return { ok: true, room, player };
  }

  reconnectPlayer({ roomCode, playerId, reconnectToken, socketId }) {
    const code = typeof roomCode === 'string' ? roomCode.trim().toUpperCase() : '';
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Session expired or room no longer exists.' };
    }

    const player = room.players.find((p) => p.id === playerId && !p.isBot);
    if (!player || player.reconnectToken !== reconnectToken) {
      return { ok: false, error: 'Invalid reconnection credentials.' };
    }

    const graceTimer = room.timers.disconnectTimeouts.get(playerId);
    if (graceTimer) {
      clearTimeout(graceTimer);
      room.timers.disconnectTimeouts.delete(playerId);
    }

    if (player.socketId && player.socketId !== socketId) {
      this.socketIndex.delete(player.socketId);
    }

    player.connected = true;
    player.socketId = socketId;
    if (socketId) {
      this.socketIndex.set(socketId, { roomCode: code, playerId });
    }

    return { ok: true, room, player };
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(String(code).trim().toUpperCase()) || null;
  }

  getBySocket(socketId) {
    const mapping = this.socketIndex.get(socketId);
    if (!mapping) return null;
    const room = this.rooms.get(mapping.roomCode);
    if (!room) {
      this.socketIndex.delete(socketId);
      return null;
    }
    const player = room.players.find((p) => p.id === mapping.playerId);
    if (!player) {
      this.socketIndex.delete(socketId);
      return null;
    }
    return { room, player };
  }

  clearRoomTimers(room) {
    if (room.timers.phaseTimeout) {
      clearTimeout(room.timers.phaseTimeout);
      room.timers.phaseTimeout = null;
    }
    if (room.timers.deadlineTimeout) {
      clearTimeout(room.timers.deadlineTimeout);
      room.timers.deadlineTimeout = null;
    }
    for (const t of room.timers.aiTimeouts) {
      clearTimeout(t);
    }
    room.timers.aiTimeouts = [];
  }

  destroyRoom(code) {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearRoomTimers(room);
    for (const t of room.timers.disconnectTimeouts.values()) {
      clearTimeout(t);
    }
    room.timers.disconnectTimeouts.clear();
    for (const p of room.players) {
      if (p.socketId) this.socketIndex.delete(p.socketId);
    }
    this.rooms.delete(code);
  }

  removePlayer(room, playerId) {
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return { removed: false };

    const [removed] = room.players.splice(idx, 1);
    if (removed.socketId) {
      this.socketIndex.delete(removed.socketId);
    }
    delete room.scores[playerId];

    const graceTimer = room.timers.disconnectTimeouts.get(playerId);
    if (graceTimer) {
      clearTimeout(graceTimer);
      room.timers.disconnectTimeouts.delete(playerId);
    }

    const humanPlayers = room.players.filter((p) => !p.isBot);
    if (humanPlayers.length === 0) {
      this.destroyRoom(room.code);
      return { removed: true, roomDestroyed: true };
    }

    if (room.hostId === playerId) {
      const nextHost = humanPlayers.find((p) => p.connected) || humanPlayers[0];
      room.hostId = nextHost.id;
      nextHost.ready = true;
    }

    return { removed: true, roomDestroyed: false, removedPlayer: removed };
  }

  markDisconnected(socketId, onGraceExpired) {
    const ctx = this.getBySocket(socketId);
    if (!ctx) return null;

    const { room, player } = ctx;
    this.socketIndex.delete(socketId);
    player.connected = false;
    player.socketId = null;
    // A dropped socket must leave the voice mesh immediately; the client re-enables
    // voice itself once its session is back.
    player.voiceEnabled = false;
    player.micMuted = false;

    // Transfer host immediately if host disconnected mid-game so game doesn't stall
    if (room.hostId === player.id && room.status !== 'LOBBY') {
      const nextHost = room.players.find((p) => !p.isBot && p.connected && p.id !== player.id);
      if (nextHost) {
        room.hostId = nextHost.id;
      }
    }

    const graceMs = room.status === 'LOBBY' ? 45000 : 180000;
    const timer = setTimeout(() => {
      room.timers.disconnectTimeouts.delete(player.id);
      if (!player.connected) {
        if (room.status === 'LOBBY') {
          const res = this.removePlayer(room, player.id);
          if (onGraceExpired) onGraceExpired(room, player, res);
        } else {
          // If all humans have been disconnected for the full grace period, clean up room
          const anyConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
          if (!anyConnectedHuman) {
            this.destroyRoom(room.code);
          }
        }
      }
    }, graceMs);

    room.timers.disconnectTimeouts.set(player.id, timer);
    return { room, player };
  }

  /**
   * Custom roles are authored in the lobby and frozen for the whole match. A room only
   * locks them while a game is running, so the host can reshape the court again the
   * moment the match ends.
   */
  canEditCustomRoles(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Only the host can manage custom roles.' };
    }
    if (room.status === 'IN_GAME') {
      return { ok: false, error: 'Custom roles are locked while the match is in progress.' };
    }
    return { ok: true };
  }

  /** Adds a role when `draft.id` is missing, edits the matching one when it is present. */
  saveCustomRole(room, requesterId, draft = {}) {
    const gate = this.canEditCustomRoles(room, requesterId);
    if (!gate.ok) return gate;

    const list = room.customRoles || [];
    const editingId = typeof draft.id === 'string' && draft.id ? draft.id : null;
    if (editingId && !list.some((r) => r.id === editingId)) {
      return { ok: false, error: 'That custom role no longer exists in this room.' };
    }
    if (!editingId && list.length >= MAX_CUSTOM_ROLES) {
      return { ok: false, error: `A room can hold at most ${MAX_CUSTOM_ROLES} custom roles.` };
    }

    const check = validateCustomRoleDraft(draft, list.filter((r) => r.id !== editingId));
    if (!check.ok) return check;

    room.customRoles = editingId
      ? list.map((r) => (r.id === editingId ? check.role : r))
      : [...list, check.role];
    return { ok: true, role: check.role, customRoles: room.customRoles };
  }

  removeCustomRole(room, requesterId, roleId) {
    const gate = this.canEditCustomRoles(room, requesterId);
    if (!gate.ok) return gate;

    const list = room.customRoles || [];
    const next = list.filter((r) => r.id !== roleId);
    if (next.length === list.length) {
      return { ok: false, error: 'That custom role no longer exists in this room.' };
    }
    room.customRoles = next;
    return { ok: true, customRoles: room.customRoles };
  }

  /**
   * The ladder needs four seats to deal Raja, Rani, Police and Kallan. A room short of them
   * gets the missing players as AI, tagged `autoFilled` so the lobby can dismiss them again
   * after the match. Unique ids come from the same bot factory the solo mode uses, and every
   * seated name and avatar is reserved so a mid-match refill can never clone a bot.
   */
  ensureMinimumPlayers(room) {
    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length === 0) return [];
    const targetCount = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, room.settings.playerCount));
    const missing = targetCount - room.players.length;
    if (missing <= 0) return [];

    const bots = createBotPlayers(
      missing,
      room.difficulty || 'medium',
      room.players.map((p) => p.name),
      room.players.map((p) => p.avatar)
    ).map((bot) => ({ ...bot, autoFilled: true, voiceEnabled: false, micMuted: false }));

    for (const bot of bots) {
      room.players.push(bot);
      room.scores[bot.id] = 0;
    }
    return bots;
  }

  canStartGame(room, requesterId) {
    if (room.hostId !== requesterId) {
      return { ok: false, error: 'Only the host can start the game.' };
    }
    if (room.status !== 'LOBBY') {
      return { ok: false, error: 'Game has already started.' };
    }
    if (room.players.length > MAX_PLAYERS) {
      return { ok: false, error: `A court holds at most ${MAX_PLAYERS} players.` };
    }
    // AI seats complete a court; they never substitute for the second real player.
    if (room.mode !== 'ai') {
      const humans = room.players.filter((p) => !p.isBot).length;
      if (humans < MIN_HUMAN_PLAYERS) {
        return {
          ok: false,
          error: `A friends room needs at least ${MIN_HUMAN_PLAYERS} real players to start. Share the code and invite someone — AI only fills the leftover seats.`,
        };
      }
    }
    const unready = room.players.filter((p) => !p.isBot && p.id !== room.hostId && !p.ready);
    if (unready.length > 0) {
      return {
        ok: false,
        error: `Waiting for ${unready.map((p) => p.name).join(', ')} to mark ready.`,
      };
    }
    return { ok: true };
  }

  /**
   * Back to the lobby with the humans intact: the round is abandoned, scores reset and the
   * filler AI that only existed to complete a court are dismissed.
   */
  returnToLobby(room) {
    this.clearRoomTimers(room);
    room.status = 'LOBBY';
    room.roundState = null;
    room.roundHistory = [];
    room.gameWinner = null;
    room.gameWinnerTied = false;
    room.players = room.players.filter((p) => {
      if (!p.isBot || !p.autoFilled) return true;
      delete room.scores[p.id];
      return false;
    });
    for (const p of room.players) {
      room.scores[p.id] = 0;
      p.ready = p.isBot || p.id === room.hostId;
    }
    return { ok: true };
  }

  resetForPlayAgain(room) {
    this.clearRoomTimers(room);
    room.status = 'LOBBY';
    room.roundState = null;
    room.roundHistory = [];
    for (const p of room.players) {
      room.scores[p.id] = 0;
      p.ready = p.isBot || p.id === room.hostId;
    }
  }
}
