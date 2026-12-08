import {
  GAME_PHASES,
  MIN_PLAYERS,
} from '../game/constants.js';
import {
  acknowledgeRaja,
  advanceToMantriGuess,
  advanceToPoliceIdentify,
  advanceToRajaReveal,
  advanceToRoundResults,
  canAdvanceToPoliceIdentify,
  createNewRound,
  expirePoliceIdentification,
  getPoliceSuspectIds,
  getValidSuspectIds,
  markRoleRevealed,
  pendingRoleReveals,
  performMantriAction,
  projectRoomForPlayer,
  roleMetaFor,
  sanitizeSettings,
  submitAlibi,
  submitMantriGuess,
  submitPoliceIdentification,
  validateRoundCount,
} from '../game/gameEngine.js';
import {
  chooseMantriGuess,
  chooseMantriInspectTarget,
  choosePoliceTarget,
  getBotDelayMs,
  getBotQuip,
} from '../game/aiEngine.js';
import crypto from 'node:crypto';
import { attachVoiceHandlers } from './voiceHandlers.js';

/** Extra window a player gets if the deal clock runs out while chits stay sealed. */
const ROLE_REVEAL_GRACE_MS = 12000;
/** Beat given to the last player's reveal animation before the Raja is summoned. */
const ROLE_ASSIGNMENT_CLOSING_MS = 1400;

export function registerSocketHandlers(io, roomManager) {
  function emitRoomState(room, extraEventName = null, extraPayloadFn = null) {
    for (const player of room.players) {
      if (player.isBot || !player.connected || !player.socketId) continue;
      const targetSocket = io.sockets.sockets.get(player.socketId);
      if (!targetSocket) continue;
      if (extraEventName && extraPayloadFn) {
        const payload = extraPayloadFn(player);
        if (payload !== undefined) {
          targetSocket.emit(extraEventName, payload);
        }
      }
      targetSocket.emit('room_state', projectRoomForPlayer(room, player.id));
    }
  }

  /**
   * AI actions are scheduled inside the same server-owned phase deadline as human
   * actions, so bots can never act after the clock has run out.
   */
  function scheduleAiAction(room, fn, delayMs) {
    const deadline = room.roundState?.phaseDeadline;
    let clamped = delayMs;
    if (deadline) {
      clamped = Math.max(250, Math.min(delayMs, deadline - Date.now() - 400));
    }
    const timer = setTimeout(() => {
      room.timers.aiTimeouts = room.timers.aiTimeouts.filter((t) => t !== timer);
      if (!roomManager.getRoom(room.code)) return;
      fn();
    }, clamped);
    room.timers.aiTimeouts.push(timer);
    return timer;
  }

  /**
   * One watchdog per room, armed on the server-owned phaseDeadline. When the countdown
   * reaches zero the phase advances automatically for every player in the room.
   */
  function armPhaseWatchdog(room) {
    if (room.timers.deadlineTimeout) {
      clearTimeout(room.timers.deadlineTimeout);
      room.timers.deadlineTimeout = null;
    }
    const rs = room.roundState;
    if (!rs || !rs.phaseDeadline) return;
    const delay = Math.max(0, rs.phaseDeadline - Date.now());
    room.timers.deadlineTimeout = setTimeout(() => {
      room.timers.deadlineTimeout = null;
      if (!roomManager.getRoom(room.code)) return;
      handlePhaseDeadline(room);
    }, delay);
  }

  function pushEvent(room, text, type) {
    room.roundState?.events.push({
      id: `evt-${Date.now()}-${type}-${room.roundState.events.length}`,
      text,
      type,
      timestamp: Date.now(),
    });
  }

  /**
   * The deal phase holds until every chit in the room has been scratched open.
   * Called by the player event and by the bots' own reveals; whoever is last
   * triggers the advance after a short beat so their animation is not cut off.
   */
  function completeRoleAssignment(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) return;
    if (pendingRoleReveals(rs, room.players).length > 0) return;
    scheduleAiAction(room, () => {
      if (room.roundState?.phase !== GAME_PHASES.ROLE_ASSIGNMENT) return;
      advanceToRajaReveal(rs, room.settings);
      emitRoomState(room);
      armPhaseWatchdog(room);
      scheduleBotRajaAck(room);
    }, ROLE_ASSIGNMENT_CLOSING_MS);
  }

  function handlePhaseDeadline(room) {
    const rs = room.roundState;
    if (!rs || room.status !== 'IN_GAME') return;
    if (rs.phaseDeadline && Date.now() < rs.phaseDeadline - 50) {
      // Stale watchdog from a previous phase; the current one is already armed.
      return;
    }

    switch (rs.phase) {
      case GAME_PHASES.ROLE_ASSIGNMENT: {
        const sealed = pendingRoleReveals(rs, room.players);
        if (sealed.length > 0 && !rs.roleRevealGraceUsed) {
          // The match waits for every chit: give slow hands one bounded extension.
          rs.roleRevealGraceUsed = true;
          rs.phaseDeadline = Date.now() + ROLE_REVEAL_GRACE_MS;
          pushEvent(
            room,
            `Waiting for ${sealed.length} player${sealed.length === 1 ? '' : 's'} to scratch their chit!`,
            'system'
          );
          emitRoomState(room);
          armPhaseWatchdog(room);
          break;
        }
        // Grace spent (or a player left mid-deal): open the sealed chits and move on.
        sealed.forEach((id) => rs.roleRevealedBy.push(id));
        advanceToRajaReveal(rs, room.settings);
        emitRoomState(room);
        armPhaseWatchdog(room);
        scheduleBotRajaAck(room);
        break;
      }

      case GAME_PHASES.RAJA_REVEAL:
        if (!rs.rajaAcknowledged) enterCourtActionPhase(room);
        break;

      case GAME_PHASES.COURT_ACTION:
        if (!rs.mantriAction.done) {
          performMantriAction(rs, room.players, rs.mantriId, null, { force: true });
        }
        enterPoliceIdentifyPhase(room);
        break;

      case GAME_PHASES.POLICE_IDENTIFY:
        if (!rs.policeAction.done) expirePoliceIdentification(rs);
        enterMantriGuessPhase(room);
        break;

      case GAME_PHASES.MANTRI_GUESS:
        if (!rs.guess) {
          const validIds = getValidSuspectIds(rs, room.players);
          if (validIds.length === 0) return;
          const fallbackId = validIds[crypto.randomInt(0, validIds.length)];
          pushEvent(room, 'Time ran out! The royal court forced an accusation.', 'system');
          const res = submitMantriGuess(rs, room.players, rs.mantriId, fallbackId, room.settings, {
            force: true,
          });
          if (res.ok) {
            handleRoundResolved(room, { correct: res.correct, by: 'MANTRI' });
          } else {
            // Never leave a round stranded at an expired deadline.
            armPhaseWatchdog(room);
          }
        }
        break;

      case GAME_PHASES.REVEAL_ROLES:
        finalizeRoundRevealToResults(room);
        break;

      case GAME_PHASES.ROUND_RESULTS:
        advanceAfterResults(room);
        break;

      default:
        break;
    }
  }

  function finalizeRoundRevealToResults(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.REVEAL_ROLES) return;

    if (rs.roundNumber >= room.settings.totalRounds) {
      room.status = 'GAME_OVER';
      rs.phase = GAME_PHASES.GAME_OVER;
      rs.phaseDeadline = null;
      emitRoomState(room);
      return;
    }

    advanceToRoundResults(rs, room.settings);
    emitRoomState(room);
    armPhaseWatchdog(room);
  }

  function advanceAfterResults(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.ROUND_RESULTS) return;
    const nextRoundNumber = rs.roundNumber + 1;
    if (nextRoundNumber > room.settings.totalRounds) {
      room.status = 'GAME_OVER';
      rs.phase = GAME_PHASES.GAME_OVER;
      rs.phaseDeadline = null;
      emitRoomState(room);
      return;
    }
    startRound(room, nextRoundNumber);
  }

  function handleRoundResolved(room, { correct, by }) {
    const rs = room.roundState;
    if (!rs?.roundScores) return;
    roomManager.clearRoomTimers(room);

    for (const [playerId, scoreObj] of Object.entries(rs.roundScores)) {
      room.scores[playerId] = (room.scores[playerId] || 0) + scoreObj.totalPoints;
    }

    const kallanPlayer = room.players.find((p) => p.id === rs.kallanId);
    const speakerPlayer =
      (rs.policeId && by === 'POLICE' && room.players.find((p) => p.id === rs.policeId)?.isBot
        ? room.players.find((p) => p.id === rs.policeId)
        : null) ||
      (room.players.find((p) => p.id === rs.mantriId)?.isBot
        ? room.players.find((p) => p.id === rs.mantriId)
        : null) ||
      (kallanPlayer?.isBot ? kallanPlayer : null) ||
      room.players.find((p) => p.isBot);

    if (speakerPlayer) {
      const quip = getBotQuip(speakerPlayer, correct ? 'caught' : 'escaped');
      if (quip) pushEvent(room, `${speakerPlayer.name}: "${quip}"`, 'quip');
    }

    const accusedId = by === 'POLICE' ? rs.identification?.targetId : rs.guess?.suspectId;
    const historyEntry = {
      roundNumber: rs.roundNumber,
      rajaId: rs.rajaId,
      mantriId: rs.mantriId,
      policeId: rs.policeId,
      kallanId: rs.kallanId,
      accusedId: accusedId ?? rs.guess?.suspectId ?? null,
      caught: Boolean(rs.resolution?.caught ?? correct),
      caughtBy: by,
      roles: { ...rs.rolesByPlayerId },
      scores: rs.roundScores,
    };
    room.roundHistory.push(historyEntry);

    emitRoomState(room, 'reveal_roles', () => ({
      roundNumber: rs.roundNumber,
      rolesByPlayerId: rs.rolesByPlayerId,
      guess: rs.guess,
      identification: rs.identification,
      caught: historyEntry.caught,
      caughtBy: by,
      kallanId: rs.kallanId,
      mantriId: rs.mantriId,
      policeId: rs.policeId,
    }));

    emitRoomState(room, 'update_scores', () => ({
      roundNumber: rs.roundNumber,
      roundScores: rs.roundScores,
      totalScores: { ...room.scores },
      roundHistory: room.roundHistory,
    }));

    armPhaseWatchdog(room);
  }

  function enterPoliceIdentifyPhase(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.COURT_ACTION) return;

    const moved = advanceToPoliceIdentify(rs, room.settings);
    if (!moved.changed) return;

    emitRoomState(room);
    armPhaseWatchdog(room);
    scheduleBotPoliceIdentify(room);
  }

  function resolvePoliceIdentification(room, policePlayer, targetId) {
    const rs = room.roundState;
    const res = submitPoliceIdentification(rs, room.players, policePlayer.id, targetId, room.settings);
    if (!res.ok) {
      emitRoomState(room);
      return res;
    }

    submitAlibi(rs, policePlayer.id);

    emitRoomState(room, 'police_identify', () => ({
      roundNumber: rs.roundNumber,
      targetId: rs.identification.targetId,
      correct: rs.identification.correct,
      policeId: rs.policeId,
      policeName: policePlayer.name,
      endsRound: res.endsRound,
    }));

    if (res.endsRound) {
      handleRoundResolved(room, { correct: res.correct, by: 'POLICE' });
    }
    return res;
  }

  function enterMantriGuessPhase(room) {
    const rs = room.roundState;
    if (!rs) return;
    if (rs.phase === GAME_PHASES.COURT_ACTION) {
      // Defensive: COURT_ACTION should already have routed through POLICE_IDENTIFY.
      if (!rs.mantriAction.done) {
        performMantriAction(rs, room.players, rs.mantriId, null, { force: true });
      }
      const moved = advanceToPoliceIdentify(rs, room.settings);
      if (!moved.changed) return;
      emitRoomState(room);
      armPhaseWatchdog(room);
      scheduleBotPoliceIdentify(room);
      return;
    }
    if (rs.phase !== GAME_PHASES.POLICE_IDENTIFY) return;

    advanceToMantriGuess(rs, room.settings);
    emitRoomState(room);
    armPhaseWatchdog(room);

    const mantriPlayer = room.players.find((p) => p.id === rs.mantriId);
    if (mantriPlayer?.isBot) {
      const quip = getBotQuip(mantriPlayer, 'mantri');
      if (quip) pushEvent(room, `${mantriPlayer.name}: "${quip}"`, 'quip');

      scheduleAiAction(
        room,
        () => {
          if (room.roundState?.phase !== GAME_PHASES.MANTRI_GUESS || room.roundState.guess) return;
          const suspectId = chooseMantriGuess(room, mantriPlayer);
          if (!suspectId) return;
          const res = submitMantriGuess(
            room.roundState,
            room.players,
            mantriPlayer.id,
            suspectId,
            room.settings
          );
          if (res.ok) handleRoundResolved(room, { correct: res.correct, by: 'MANTRI' });
        },
        getBotDelayMs(room.difficulty, 1400, 2600)
      );
    }
  }

  function scheduleBotPoliceIdentify(room) {
    const rs = room.roundState;
    const policePlayer = room.players.find((p) => p.id === rs.policeId);
    if (!policePlayer?.isBot) return;
    scheduleAiAction(
      room,
      () => {
        if (
          room.roundState?.phase !== GAME_PHASES.POLICE_IDENTIFY ||
          room.roundState.policeAction.done
        ) {
          return;
        }
        const targetId = choosePoliceTarget(room, policePlayer);
        if (!targetId) return;
        resolvePoliceIdentification(room, policePlayer, targetId);
      },
      getBotDelayMs(room.difficulty, 1200, 3000)
    );
  }

  function scheduleBotRajaAck(room) {
    const rs = room.roundState;
    if (!rs) return;
    const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
    if (!rajaPlayer?.isBot) return;
    scheduleAiAction(room, () => enterCourtActionPhase(room), getBotDelayMs(room.difficulty, 1200, 2000));
  }

  function enterCourtActionPhase(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.RAJA_REVEAL) return;
    const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
    const ack = acknowledgeRaja(rs, rs.rajaId, rajaPlayer?.name || 'Raja', room.settings);
    if (!ack.ok) return;

    emitRoomState(room);
    armPhaseWatchdog(room);

    const mantriPlayer = room.players.find((p) => p.id === rs.mantriId);

    // Schedule AI Mantri action during the court window
    if (mantriPlayer?.isBot) {
      scheduleAiAction(
        room,
        () => {
          if (
            room.roundState?.phase !== GAME_PHASES.COURT_ACTION ||
            room.roundState.mantriAction.done
          ) {
            return;
          }
          const targetId = chooseMantriInspectTarget(room, mantriPlayer);
          const res = performMantriAction(room.roundState, room.players, mantriPlayer.id, targetId);
          emitRoomState(room);
          if (res.ok && canAdvanceToPoliceIdentify(room.roundState)) {
            scheduleAiAction(room, () => enterPoliceIdentifyPhase(room), 900);
          }
        },
        getBotDelayMs(room.difficulty, 1500, 2600)
      );
    }

    // Decoy alibi clicks from Kallan/Praja bots
    for (const p of room.players) {
      if (p.isBot && p.id !== rs.rajaId) {
        scheduleAiAction(
          room,
          () => {
            if (room.roundState?.phase !== GAME_PHASES.COURT_ACTION) return;
            submitAlibi(room.roundState, p.id);
            emitRoomState(room);
          },
          getBotDelayMs(room.difficulty, 700, 2200)
        );
      }
    }
  }

  function startRound(room, roundNumber) {
    if (room.players.length < MIN_PLAYERS) {
      // A mid-game exit can leave the room below the playable minimum. createNewRound
      // rejects that, and this runs from the phase watchdog where a throw would take the
      // whole server down, so close the match instead.
      pushEvent(room, 'Not enough players remain to deal the next round. Match ended.', 'system');
      room.status = 'GAME_OVER';
      if (room.roundState) {
        room.roundState.phase = GAME_PHASES.GAME_OVER;
        room.roundState.phaseDeadline = null;
      }
      emitRoomState(room);
      return;
    }
    roomManager.clearRoomTimers(room);
    room.status = 'IN_GAME';
    room.roundState = createNewRound(room.players, roundNumber, room.settings, room.customRoles);

    emitRoomState(room, 'role_assignment', (player) => {
      const role = room.roundState.rolesByPlayerId[player.id];
      return {
        roundNumber,
        role,
        roleMeta: roleMetaFor(role, room.customRoles),
        phaseDeadline: room.roundState.phaseDeadline,
        serverTime: Date.now(),
      };
    });

    armPhaseWatchdog(room);

    // Bots scratch their own chit on their own clock and report only the flag.
    for (const bot of room.players) {
      if (!bot.isBot) continue;
      scheduleAiAction(
        room,
        () => {
          markRoleRevealed(room.roundState, bot.id);
          emitRoomState(room);
          completeRoleAssignment(room);
        },
        getBotDelayMs(room.difficulty, 1400, 3600)
      );
    }
  }

  // Heartbeat: keeps every client's countdown aligned to the server clock
  // even during phases where nothing else is emitted.
  const timeSyncInterval = setInterval(() => {
    for (const room of roomManager.rooms.values()) {
      if (room.status !== 'IN_GAME' || !room.roundState?.phaseDeadline) continue;
      io.to(room.code).emit('time_sync', {
        serverTime: Date.now(),
        phase: room.roundState.phase,
        phaseDeadline: room.roundState.phaseDeadline,
        roundNumber: room.roundState.roundNumber,
      });
    }
  }, 2000);
  if (typeof timeSyncInterval.unref === 'function') timeSyncInterval.unref();

  io.on('connection', (socket) => {
    attachVoiceHandlers({ socket, io, roomManager, emitRoomState });

    socket.on('create_room', (payload = {}, ack) => {
      const result = roomManager.createRoom({
        playerName: payload.playerName,
        avatar: payload.avatar,
        settings: payload.settings,
        mode: payload.mode || 'friends',
        aiConfig: payload.aiConfig || null,
        socketId: socket.id,
      });

      if (!result.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        return;
      }

      const { room, player } = result;
      socket.join(room.code);

      const response = {
        ok: true,
        roomCode: room.code,
        playerId: player.id,
        reconnectToken: player.reconnectToken,
        room: projectRoomForPlayer(room, player.id),
      };
      if (typeof ack === 'function') ack(response);
      emitRoomState(room);
    });

    socket.on('join_room', (payload = {}, ack) => {
      const result = roomManager.joinRoom({
        roomCode: payload.roomCode,
        playerName: payload.playerName,
        avatar: payload.avatar,
        socketId: socket.id,
      });

      if (!result.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        return;
      }

      const { room, player } = result;
      socket.join(room.code);

      const response = {
        ok: true,
        roomCode: room.code,
        playerId: player.id,
        reconnectToken: player.reconnectToken,
        room: projectRoomForPlayer(room, player.id),
      };
      if (typeof ack === 'function') ack(response);
      emitRoomState(room);
    });

    socket.on('reconnect', (payload = {}, ack) => {
      const result = roomManager.reconnectPlayer({
        roomCode: payload.roomCode,
        playerId: payload.playerId,
        reconnectToken: payload.reconnectToken,
        socketId: socket.id,
      });

      if (!result.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: result.error });
        return;
      }

      const { room, player } = result;
      socket.join(room.code);

      const projected = projectRoomForPlayer(room, player.id);
      if (typeof ack === 'function') {
        ack({
          ok: true,
          roomCode: room.code,
          playerId: player.id,
          reconnectToken: player.reconnectToken,
          room: projected,
        });
      }
      emitRoomState(room);
    });

    socket.on('leave_room', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: true });
        return;
      }
      const { room, player } = ctx;
      socket.leave(room.code);
      const res = roomManager.removePlayer(room, player.id);
      if (!res.roomDestroyed) {
        if (room.roundState?.events) {
          room.roundState.events.push({
            id: `evt-${Date.now()}-leave`,
            text: `${player.name} left the court.`,
            type: 'system',
            timestamp: Date.now(),
          });
        }
        emitRoomState(room);
      }
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('player_ready', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (room.status !== 'LOBBY') {
        if (typeof ack === 'function') ack({ ok: false, error: 'Game has already started.' });
        return;
      }
      player.ready = typeof payload.ready === 'boolean' ? payload.ready : !player.ready;
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, ready: player.ready });
    });

    socket.on('update_settings', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (room.hostId !== player.id) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Only the host can change settings.' });
        return;
      }
      if (room.status !== 'LOBBY') {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'Cannot change round count or settings after the game has started.' });
        }
        return;
      }
      const incoming = payload.settings || payload;
      if (incoming && incoming.totalRounds !== undefined) {
        const roundCheck = validateRoundCount(incoming.totalRounds);
        if (!roundCheck.ok) {
          if (typeof ack === 'function') ack({ ok: false, error: roundCheck.error });
          return;
        }
      }
      const merged = { ...room.settings, ...incoming };
      // Phase timers merge key-by-key so a partial update never resets the others.
      merged.phaseTimers = {
        ...(room.settings.phaseTimers || {}),
        ...(incoming?.phaseTimers || {}),
      };
      if (incoming?.turnTimerSeconds !== undefined) {
        merged.phaseTimers.mantriGuessSeconds = incoming.turnTimerSeconds;
      }
      if (incoming?.actionTimerSeconds !== undefined) {
        merged.phaseTimers.courtActionSeconds = incoming.actionTimerSeconds;
      }
      room.settings = sanitizeSettings(merged);
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, settings: room.settings });
    });

    /**
     * Custom roles belong to the room and to the host alone. Every accepted change is
     * pushed out with the standard room_state broadcast, so the whole lobby re-renders
     * the same roster without a second event type.
     */
    socket.on('custom_role_save', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const res = roomManager.saveCustomRole(room, player.id, {
        id: payload.id,
        name: payload.name,
        points: payload.points,
      });
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }
      emitRoomState(room);
      if (typeof ack === 'function') {
        ack({ ok: true, role: res.role, customRoles: res.customRoles });
      }
    });

    socket.on('custom_role_remove', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const res = roomManager.removeCustomRole(room, player.id, payload.roleId);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, customRoles: res.customRoles });
    });

    socket.on('start_game', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const check = roomManager.canStartGame(room, player.id);
      if (!check.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: check.error });
        return;
      }
      startRound(room, 1);
      if (typeof ack === 'function') ack({ ok: true });
    });

    /**
     * A player has scratched their chit open. The payload carries nothing: the server
     * already knows the role behind this socket's identity, and the room is only ever
     * told that the card was opened, never what it showed.
     */
    socket.on('role_reveal', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (player.isBot) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Bots reveal on their own.' });
        return;
      }
      if (!rs || rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) {
        // The deal window already closed (grace ran out); the card is open either way.
        if (typeof ack === 'function') ack({ ok: false, error: 'No chit to scratch right now.' });
        return;
      }
      markRoleRevealed(rs, player.id);
      emitRoomState(room);
      completeRoleAssignment(room);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('raja_ack', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (!rs || rs.phase !== GAME_PHASES.RAJA_REVEAL) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Raja reveal is not active.' });
        return;
      }
      if (player.id !== rs.rajaId) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Only the Raja can summon the court.' });
        return;
      }
      enterCourtActionPhase(room);
      if (typeof ack === 'function') ack({ ok: true });
    });

    /**
     * Police identification. Accepted only from the player holding the Police role,
     * only during the Police turn, only once, and only before the server deadline.
     */
    function handlePoliceIdentify(payload, socket, ack) {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (!rs) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No active round.' });
        return;
      }

      // The Police acts on their own timed turn, never during the general court window.
      if (rs.phase !== GAME_PHASES.POLICE_IDENTIFY) {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'Wait for the Police identification turn.' });
        }
        return;
      }

      const suspectIds = getPoliceSuspectIds(rs, room.players);
      if (!suspectIds.includes(payload?.targetId)) {
        if (typeof ack === 'function') {
          ack({ ok: false, error: 'You cannot identify that player as the Kallan.' });
        }
        return;
      }

      const res = resolvePoliceIdentification(room, player, payload.targetId);
      if (typeof ack === 'function') {
        ack({
          ok: res.ok,
          error: res.error,
          expired: res.expired,
          correct: res.correct,
          endsRound: res.endsRound,
        });
      }
    }

    socket.on('police_identify', (payload = {}, ack) => handlePoliceIdentify(payload, socket, ack));
    socket.on('police_action', (payload = {}, ack) => handlePoliceIdentify(payload, socket, ack));

    socket.on('mantri_action', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (!rs) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No active round.' });
        return;
      }

      const res = performMantriAction(rs, room.players, player.id, payload.targetId || null);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }

      submitAlibi(rs, player.id);
      emitRoomState(room);
      if (typeof ack === 'function') {
        ack({ ok: true, inspectedRoleCategory: res.inspectedRoleCategory });
      }

      if (canAdvanceToPoliceIdentify(rs)) {
        scheduleAiAction(room, () => enterPoliceIdentifyPhase(room), 900);
      }
    });

    socket.on('submit_alibi', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (!rs) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No active round.' });
        return;
      }
      const res = submitAlibi(rs, player.id);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('submit_guess', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      const rs = room.roundState;
      if (!rs) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No active round.' });
        return;
      }

      const res = submitMantriGuess(rs, room.players, player.id, payload.suspectId, room.settings);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }

      handleRoundResolved(room, { correct: res.correct, by: 'MANTRI' });
      if (typeof ack === 'function') ack({ ok: true, correct: res.correct });
    });

    socket.on('next_round', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (room.hostId !== player.id) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Only the host can start the next round.' });
        return;
      }
      const rs = room.roundState;
      if (!rs || rs.phase !== GAME_PHASES.ROUND_RESULTS) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Current round is not finished yet.' });
        return;
      }

      const nextNum = rs.roundNumber + 1;
      if (nextNum > room.settings.totalRounds) {
        room.status = 'GAME_OVER';
        rs.phase = GAME_PHASES.GAME_OVER;
        emitRoomState(room);
        if (typeof ack === 'function') ack({ ok: true, gameOver: true });
        return;
      }

      startRound(room, nextNum);
      if (typeof ack === 'function') ack({ ok: true, roundNumber: nextNum });
    });

    socket.on('play_again', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (room.hostId !== player.id) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Only the host can restart the match.' });
        return;
      }
      roomManager.resetForPlayAgain(room);
      if (room.mode === 'ai') {
        startRound(room, 1);
      } else {
        emitRoomState(room);
      }
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('disconnect', () => {
      const res = roomManager.markDisconnected(socket.id, (room, leftPlayer, removeRes) => {
        if (!removeRes.roomDestroyed) {
          emitRoomState(room);
        }
      });
      if (res) {
        emitRoomState(res.room);
      }
    });
  });
}
