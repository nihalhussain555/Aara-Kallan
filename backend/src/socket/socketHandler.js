import {
  GAME_PHASES,
  ROLES,
  ROLE_META,
  ROUND_RESULTS_AUTO_NEXT_MS,
} from '../game/constants.js';
import {
  acknowledgeRaja,
  advanceToMantriGuess,
  advanceToRajaReveal,
  advanceToRoundResults,
  canAdvanceToMantriGuess,
  createNewRound,
  getValidSuspectIds,
  performMantriAction,
  performPoliceAction,
  projectRoomForPlayer,
  sanitizeSettings,
  submitAlibi,
  submitMantriGuess,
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

  function scheduleAiTimer(room, fn, delayMs) {
    const timer = setTimeout(() => {
      room.timers.aiTimeouts = room.timers.aiTimeouts.filter((t) => t !== timer);
      if (!roomManager.getRoom(room.code)) return;
      fn();
    }, delayMs);
    room.timers.aiTimeouts.push(timer);
    return timer;
  }

  function schedulePhaseTimer(room, fn, delayMs) {
    if (room.timers.phaseTimeout) {
      clearTimeout(room.timers.phaseTimeout);
      room.timers.phaseTimeout = null;
    }
    room.timers.phaseTimeout = setTimeout(() => {
      room.timers.phaseTimeout = null;
      if (!roomManager.getRoom(room.code)) return;
      fn();
    }, delayMs);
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

    const autoNextDelayMs = ROUND_RESULTS_AUTO_NEXT_MS;
    advanceToRoundResults(rs, autoNextDelayMs);
    emitRoomState(room);

    const nextRoundNumber = rs.roundNumber + 1;
    schedulePhaseTimer(
      room,
      () => {
        if (
          room.status !== 'IN_GAME' ||
          room.roundState?.phase !== GAME_PHASES.ROUND_RESULTS ||
          room.roundState.roundNumber !== rs.roundNumber
        ) {
          return;
        }
        startRound(room, nextRoundNumber);
      },
      autoNextDelayMs
    );
  }

  function handleGuessCompleted(room, result) {
    const rs = room.roundState;
    roomManager.clearRoomTimers(room);

    // Apply round scores to cumulative room scores
    for (const [playerId, scoreObj] of Object.entries(result.roundScores)) {
      room.scores[playerId] = (room.scores[playerId] || 0) + scoreObj.totalPoints;
    }

    const kallanPlayer = room.players.find((p) => p.id === rs.kallanId);
    const mantriPlayer = room.players.find((p) => p.id === rs.mantriId);
    const botQuipPlayer =
      (mantriPlayer?.isBot && mantriPlayer) ||
      (kallanPlayer?.isBot && kallanPlayer) ||
      room.players.find((p) => p.isBot);

    if (botQuipPlayer) {
      const quip = getBotQuip(botQuipPlayer, result.correct ? 'caught' : 'escaped');
      if (quip) {
        rs.events.push({
          id: `evt-${Date.now()}-quip`,
          text: `${botQuipPlayer.name}: "${quip}"`,
          type: 'quip',
          timestamp: Date.now(),
        });
      }
    }

    const historyEntry = {
      roundNumber: rs.roundNumber,
      rajaId: rs.rajaId,
      mantriId: rs.mantriId,
      policeId: rs.policeId,
      kallanId: rs.kallanId,
      accusedId: rs.guess.suspectId,
      caught: result.correct,
      roles: { ...rs.rolesByPlayerId },
      scores: result.roundScores,
    };
    room.roundHistory.push(historyEntry);

    emitRoomState(room, 'reveal_roles', () => ({
      roundNumber: rs.roundNumber,
      rolesByPlayerId: rs.rolesByPlayerId,
      guess: rs.guess,
      caught: result.correct,
      kallanId: rs.kallanId,
      mantriId: rs.mantriId,
    }));

    emitRoomState(room, 'update_scores', () => ({
      roundNumber: rs.roundNumber,
      roundScores: result.roundScores,
      totalScores: { ...room.scores },
      roundHistory: room.roundHistory,
    }));

    schedulePhaseTimer(room, () => finalizeRoundRevealToResults(room), 4200);
  }

  function enterMantriGuessPhase(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.COURT_ACTION) return;

    // Auto-complete any missing actions if timer forced transition
    if (!rs.policeAction.done) {
      const candidates = room.players.filter(
        (p) => p.id !== rs.rajaId && p.id !== rs.policeId
      );
      if (candidates.length > 0) {
        const pick = candidates[crypto.randomInt(0, candidates.length)];
        performPoliceAction(rs, room.players, rs.policeId, pick.id);
      }
    }
    if (!rs.mantriAction.done) {
      performMantriAction(rs, room.players, rs.mantriId, null);
    }

    advanceToMantriGuess(rs, room.settings);
    emitRoomState(room);

    const mantriPlayer = room.players.find((p) => p.id === rs.mantriId);
    if (mantriPlayer?.isBot) {
      const quip = getBotQuip(mantriPlayer, 'mantri');
      if (quip) {
        rs.events.push({
          id: `evt-${Date.now()}-mantri-quip`,
          text: `${mantriPlayer.name}: "${quip}"`,
          type: 'quip',
          timestamp: Date.now(),
        });
      }
      scheduleAiTimer(
        room,
        () => {
          if (room.roundState?.phase !== GAME_PHASES.MANTRI_GUESS) return;
          const suspectId = chooseMantriGuess(room, mantriPlayer);
          if (!suspectId) return;
          const res = submitMantriGuess(
            room.roundState,
            room.players,
            mantriPlayer.id,
            suspectId,
            room.settings
          );
          if (res.ok) handleGuessCompleted(room, res);
        },
        getBotDelayMs(room.difficulty, 1400, 2600)
      );
    }

    const turnMs = (room.settings.turnTimerSeconds || 25) * 1000;
    schedulePhaseTimer(
      room,
      () => {
        if (room.roundState?.phase !== GAME_PHASES.MANTRI_GUESS || room.roundState.guess) return;
        const validIds = getValidSuspectIds(room.roundState, room.players);
        if (validIds.length === 0) return;
        const fallbackId = validIds[crypto.randomInt(0, validIds.length)];
        const res = submitMantriGuess(
          room.roundState,
          room.players,
          room.roundState.mantriId,
          fallbackId,
          room.settings
        );
        if (res.ok) {
          room.roundState.events.push({
            id: `evt-${Date.now()}-timeout`,
            text: 'Time ran out! The royal court forced an accusation.',
            type: 'system',
            timestamp: Date.now(),
          });
          handleGuessCompleted(room, res);
        }
      },
      turnMs + 250
    );
  }

  function enterCourtActionPhase(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.RAJA_REVEAL) return;
    const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
    const ack = acknowledgeRaja(rs, rs.rajaId, rajaPlayer?.name || 'Raja', room.settings);
    if (!ack.ok) return;

    emitRoomState(room);

    const policePlayer = room.players.find((p) => p.id === rs.policeId);
    const mantriPlayer = room.players.find((p) => p.id === rs.mantriId);

    // Schedule AI Police action
    if (policePlayer?.isBot) {
      scheduleAiTimer(
        room,
        () => {
          if (room.roundState?.phase !== GAME_PHASES.COURT_ACTION || room.roundState.policeAction.done) {
            return;
          }
          const targetId = choosePoliceTarget(room, policePlayer);
          if (targetId) {
            performPoliceAction(room.roundState, room.players, policePlayer.id, targetId);
            emitRoomState(room);
            if (canAdvanceToMantriGuess(room.roundState)) {
              scheduleAiTimer(room, () => enterMantriGuessPhase(room), 900);
            }
          }
        },
        getBotDelayMs(room.difficulty, 800, 1500)
      );
    }

    // Schedule AI Mantri action (slightly after Police so Hard AI can use Police's clue)
    if (mantriPlayer?.isBot) {
      scheduleAiTimer(
        room,
        () => {
          if (room.roundState?.phase !== GAME_PHASES.COURT_ACTION || room.roundState.mantriAction.done) {
            return;
          }
          const targetId = chooseMantriInspectTarget(room, mantriPlayer);
          performMantriAction(room.roundState, room.players, mantriPlayer.id, targetId);
          emitRoomState(room);
          if (canAdvanceToMantriGuess(room.roundState)) {
            scheduleAiTimer(room, () => enterMantriGuessPhase(room), 900);
          }
        },
        getBotDelayMs(room.difficulty, 1800, 2600)
      );
    }

    // Schedule decoy alibi clicks from Kallan/Praja bots
    for (const p of room.players) {
      if (p.isBot && p.id !== rs.rajaId) {
        scheduleAiTimer(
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

    const actionMs = (room.settings.actionTimerSeconds || 15) * 1000;
    schedulePhaseTimer(room, () => enterMantriGuessPhase(room), actionMs + 250);
  }

  function startRound(room, roundNumber) {
    roomManager.clearRoomTimers(room);
    room.status = 'IN_GAME';
    room.roundState = createNewRound(room.players, roundNumber, room.settings);

    emitRoomState(room, 'role_assignment', (player) => {
      const role = room.roundState.rolesByPlayerId[player.id];
      return {
        roundNumber,
        role,
        roleMeta: ROLE_META[role],
        phaseDeadline: room.roundState.phaseDeadline,
      };
    });

    // Transition ROLE_ASSIGNMENT -> RAJA_REVEAL
    schedulePhaseTimer(
      room,
      () => {
        const rs = room.roundState;
        if (!rs || rs.phase !== GAME_PHASES.ROLE_ASSIGNMENT) return;
        advanceToRajaReveal(rs);
        emitRoomState(room);

        const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
        if (rajaPlayer?.isBot) {
          scheduleAiTimer(
            room,
            () => enterCourtActionPhase(room),
            getBotDelayMs(room.difficulty, 1200, 2000)
          );
        }

        // Auto-advance if Raja doesn't click within 7.5s
        schedulePhaseTimer(room, () => enterCourtActionPhase(room), 7500);
      },
      2800
    );
  }

  io.on('connection', (socket) => {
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
      room.settings = sanitizeSettings({
        ...room.settings,
        ...(incoming || {}),
      });
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, settings: room.settings });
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

    socket.on('police_action', (payload = {}, ack) => {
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

      const res = performPoliceAction(rs, room.players, player.id, payload.targetId);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }

      submitAlibi(rs, player.id);
      emitRoomState(room);
      if (typeof ack === 'function') ack({ ok: true, isKallan: res.isKallan });

      if (canAdvanceToMantriGuess(rs)) {
        scheduleAiTimer(room, () => enterMantriGuessPhase(room), 900);
      }
    });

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

      if (canAdvanceToMantriGuess(rs)) {
        scheduleAiTimer(room, () => enterMantriGuessPhase(room), 900);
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

      handleGuessCompleted(room, res);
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
