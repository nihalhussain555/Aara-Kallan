import {
  GAME_PHASES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  ROLES,
  AI_THINKING_MS,
} from '../game/constants.js';
import {
  acknowledgeRaja,
  advanceToRajaReveal,
  advanceToRoundResults,
  computeStandings,
  createNewRound,
  expireDiscoveryStep,
  getDiscoveryCandidateIds,
  markRoleRevealed,
  pendingRoleReveals,
  projectRoomForPlayer,
  roleMetaFor,
  sanitizeSettings,
  submitAlibi,
  submitDiscoveryPick,
  validateRoundCount,
  validateRoleHierarchy,
} from '../game/gameEngine.js';
import {
  chooseDiscoveryTarget,
  getAiThinkingDelayMs,
  getBotDelayMs,
  getBotQuip,
  getChooserQuipKey,
} from '../game/aiEngine.js';
import { attachVoiceHandlers } from './voiceHandlers.js';

/** Extra window a player gets if the deal clock runs out while chits stay sealed. */
const ROLE_REVEAL_GRACE_MS = 12000;
/** Beat given to the last player's reveal animation before the Raja is summoned. */
const ROLE_ASSIGNMENT_CLOSING_MS = 1400;

export function registerSocketHandlers(io, roomManager) {
  /**
   * Sends one or more named events and then the authoritative room state, once per human
   * socket. Every client therefore animates from the same ordered event stream and then
   * reconciles against the same server truth.
   *
   * @param {Array<{event: string, payload?: (player: object) => object}>} events
   */
  function broadcast(room, events = []) {
    for (const player of room.players) {
      if (player.isBot || !player.connected || !player.socketId) continue;
      const targetSocket = io.sockets.sockets.get(player.socketId);
      if (!targetSocket) continue;
      for (const entry of events) {
        const payload = entry.payload ? entry.payload(player) : undefined;
        if (payload !== undefined) targetSocket.emit(entry.event, payload);
      }
      targetSocket.emit('room_state', projectRoomForPlayer(room, player.id));
    }
  }

  function emitRoomState(room, extraEventName = null, extraPayloadFn = null) {
    broadcast(room, extraEventName ? [{ event: extraEventName, payload: extraPayloadFn }] : []);
  }

  /**
   * Tells the court that one chit was scratched open. The payload carries the seat and its
   * card id so every client can animate the same card — never what the card showed.
   */
  function announceReveal(room, player) {
    const rs = room.roundState;
    broadcast(room, [
      {
        event: 'role_revealed',
        payload: () => ({
          roundNumber: rs.roundNumber,
          playerId: player.id,
          playerName: player.name,
          cardId: rs.cardByPlayerId?.[player.id]?.id ?? null,
          revealedCount: rs.roleRevealedBy.length,
          required: room.players.length,
        }),
      },
    ]);
  }

  /** Opens a chit for any seat and tells the court, once. */
  function revealChit(room, player) {
    const mark = markRoleRevealed(room.roundState, player.id);
    if (mark.changed) announceReveal(room, player);
    else emitRoomState(room);
    completeRoleAssignment(room);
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
        if (!rs.rajaAcknowledged) startDiscovery(room, { expired: true });
        break;

      case GAME_PHASES.DISCOVERY:
      case GAME_PHASES.POLICE_IDENTIFY:
        if (!rs.discovery.complete) {
          const by = rs.discovery.targetRole === ROLES.KALLAN ? 'POLICE' : 'DISCOVERY';
          expireDiscoveryStep(rs, room.players, room.settings);
          handleRoundResolved(room, { correct: false, by });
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

  /** Closes the match: standings become part of the authoritative room state. */
  function endMatch(room) {
    room.status = 'GAME_OVER';
    if (room.roundState) {
      room.roundState.phase = GAME_PHASES.GAME_OVER;
      room.roundState.phaseDeadline = null;
    }
    const standings = computeStandings(room.players, room.roundHistory);
    const top = standings[0]?.totalScore ?? null;
    room.gameWinner = standings.find((s) => s.totalScore === top) || null;
    room.gameWinnerTied = standings.filter((s) => s.totalScore === top).length > 1;
    broadcast(room, [
      {
        event: 'game_completed',
        payload: () => ({
          totalRounds: room.settings.totalRounds,
          standings,
          winner: room.gameWinner,
          tied: room.gameWinnerTied,
        }),
      },
    ]);
  }

  function finalizeRoundRevealToResults(room) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.REVEAL_ROLES) return;

    if (rs.roundNumber >= room.settings.totalRounds) {
      endMatch(room);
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
      endMatch(room);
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

    const d = rs.discovery;
    const lastChooser = room.players.find((p) => p.id === d.chooserId);
    const kallanPlayer = room.players.find((p) => p.id === rs.kallanId);
    const speakerPlayer =
      [lastChooser, kallanPlayer].find((p) => p?.isBot) || room.players.find((p) => p.isBot);

    if (speakerPlayer) {
      const quip = getBotQuip(speakerPlayer, correct ? 'caught' : 'escaped');
      if (quip) pushEvent(room, `${speakerPlayer.name}: "${quip}"`, 'quip');
    }

    const historyEntry = {
      roundNumber: rs.roundNumber,
      rajaId: rs.rajaId,
      raniId: rs.raniId,
      mantriId: rs.mantriId,
      policeId: rs.policeId,
      kallanId: rs.kallanId,
      accusedId: rs.identification?.targetId ?? null,
      caught: Boolean(rs.resolution?.caught ?? correct),
      caughtBy: by,
      // The deck exactly as this round ended: roles rode on cards, so this is the final
      // seat->role mapping the court played against.
      roles: { ...rs.rolesByPlayerId },
      scores: rs.roundScores,
      ledger: (rs.scoreLedger || []).map((entry) => ({ ...entry })),
      /**
       * Full audit trail of the ladder: every rung's picks (selectionHistory) and every
       * card that changed hands (swapHistory), so results and replays never have to guess.
       */
      discovery: {
        sequence: [...(d.sequence || [])],
        steps: (d.history || []).map((step) => ({ ...step })),
        selectionHistory: (d.history || []).map((step) => ({ ...step })),
        swapHistory: (d.swapLog || []).map((swap) => ({ ...swap })),
        revealedIds: [...(d.revealedIds || [])],
        picks: (d.history || []).length,
        swaps: (d.swapLog || []).length,
        completed: Boolean(rs.resolution?.caught),
        brokenAtRole: rs.resolution?.caught ? null : d.targetRole,
        brokenAtStep: rs.resolution?.caught ? null : d.stepIndex,
      },
    };
    room.roundHistory.push(historyEntry);

    const revealPayload = {
      roundNumber: rs.roundNumber,
      rolesByPlayerId: rs.rolesByPlayerId,
      cards: rs.cards.map((card) => ({ ...card })),
      identification: rs.identification,
      discovery: historyEntry.discovery,
      caught: historyEntry.caught,
      caughtBy: by,
      kallanId: rs.kallanId,
      rajaId: rs.rajaId,
      policeId: rs.policeId,
    };

    broadcast(room, [
      { event: 'role_discovered', payload: () => revealPayload },
      { event: 'reveal_roles', payload: () => revealPayload },
      {
        event: 'score_updated',
        payload: () => ({
          roundNumber: rs.roundNumber,
          roundScores: rs.roundScores,
          ledger: historyEntry.ledger,
          totalScores: { ...room.scores },
          roundHistory: room.roundHistory,
        }),
      },
    ]);

    armPhaseWatchdog(room);
  }

  /** Everything public about the live rung — the same object every client renders. */
  function rungPayload(rs, room) {
    const d = rs.discovery;
    const chooser = room.players.find((p) => p.id === d.chooserId);
    return {
      roundNumber: rs.roundNumber,
      phase: rs.phase,
      stepIndex: d.stepIndex,
      sequence: [...d.sequence],
      targetRole: d.targetRole,
      targetRoleMeta: roleMetaFor(d.targetRole, rs.customRoles),
      chooserId: d.chooserId,
      chooserName: chooser?.name || null,
      chooserIsBot: Boolean(chooser?.isBot),
      candidateIds: getDiscoveryCandidateIds(rs, room.players),
      lockedUntil: d.lockedUntil || null,
      phaseDeadline: rs.phaseDeadline,
      serverTime: Date.now(),
    };
  }

  /**
   * Opens the current rung for the court: who chooses, which rank they hunt, and whether an
   * AI is now on the clock. Arms the watchdog for this rung's deadline and, when the chooser
   * is a bot, schedules its pick inside the same deadline a human would have.
   */
  function beginRung(room) {
    const rs = room.roundState;
    if (!rs?.discovery) return;
    const d = rs.discovery;
    const chooser = room.players.find((p) => p.id === d.chooserId);
    if (chooser?.isBot) {
      const ownRole = d.sequence[d.stepIndex - 1] || null;
      const quip = getBotQuip(chooser, getChooserQuipKey(ownRole));
      if (quip) pushEvent(room, `${chooser.name}: "${quip}"`, 'quip');
    }

    const emissions = [{ event: 'chooser_changed', payload: () => rungPayload(rs, room) }];
    if (chooser?.isBot) {
      emissions.push({
        event: 'ai_turn_started',
        payload: () => ({ ...rungPayload(rs, room), thinking: true }),
      });
    }
    broadcast(room, emissions);
    armPhaseWatchdog(room);
    scheduleBotDiscoveryPick(room);
  }

  /**
   * The Raja's chit is the only rank opened at the start of a round. Acknowledging it puts
   * the crown at the top of the ladder and hands the first search to the Raja.
   */
  function startDiscovery(room, { expired = false } = {}) {
    const rs = room.roundState;
    if (!rs || rs.phase !== GAME_PHASES.RAJA_REVEAL || rs.rajaAcknowledged) return;

    const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
    const ack = acknowledgeRaja(
      rs,
      rs.rajaId,
      rajaPlayer?.name || 'Raja',
      room.settings,
      room.players
    );
    if (!ack.ok) return;
    if (expired) pushEvent(room, 'Time ran out! The Raja takes the crown by default.', 'system');

    beginRung(room);
    scheduleBotAlibis(room);
  }

  /**
   * One rung pick, validated and applied by the engine as a single atomic step. This
   * function only decides what the court is shown and who is on the clock next.
   */
  function applyDiscoveryPick(room, actorPlayer, targetId) {
    const rs = room.roundState;
    if (!rs) return { ok: false, error: 'No active round.' };

    const res = submitDiscoveryPick(rs, room.players, actorPlayer.id, targetId, room.settings);
    if (!res.ok) return res;

    const d = rs.discovery;
    const picked = room.players.find((p) => p.id === targetId);
    const emissions = [
      {
        event: 'selection_submitted',
        payload: () => ({
          roundNumber: rs.roundNumber,
          stepIndex: res.rung,
          chooserId: actorPlayer.id,
          chooserName: actorPlayer.name,
          targetId,
          targetName: picked?.name || null,
          targetRole: res.step.targetRole,
          at: res.at,
        }),
      },
      {
        event: 'selection_result',
        payload: () => ({
          roundNumber: rs.roundNumber,
          stepIndex: res.rung,
          chooserId: actorPlayer.id,
          targetId,
          correct: res.correct,
          // A miss must not name the role behind the selected seat. That role stays
          // private until the round's explicit reveal_roles event.
          foundRole: res.correct ? res.foundRole : null,
          foundRoleMeta: res.correct ? roleMetaFor(res.foundRole, rs.customRoles) : null,
          targetRole: res.step.targetRole,
          targetRoleMeta: roleMetaFor(res.step.targetRole, rs.customRoles),
          award: res.award || null,
          endsRound: Boolean(res.endsRound),
          nextChooserId: res.nextChooserId || null,
          nextChooserName:
            room.players.find((p) => p.id === res.nextChooserId)?.name || null,
          nextChooserIsBot: Boolean(
            room.players.find((p) => p.id === res.nextChooserId)?.isBot
          ),
          at: res.at,
        }),
      },
    ];
    if (res.swaps?.length) {
      emissions.push({
        event: 'card_swapped',
        payload: () => ({
          roundNumber: rs.roundNumber,
          stepIndex: res.rung,
          swaps: res.swaps.map((swap) => ({ ...swap })),
          // Which chits were exchanged is public; what is written on them is not.
          seats: res.swaps.flatMap((swap) => [swap.fromPlayerId, swap.toPlayerId]),
          lockedUntil: d.lockedUntil,
          serverTime: Date.now(),
        }),
      });
    }
    if (res.correct && !res.endsRound) {
      emissions.push({
        event: 'role_discovered',
        payload: () => ({
          roundNumber: rs.roundNumber,
          // A correct pick moves no chit, so the discovered rank still sits on the seat that
          // was searched — and that same seat is handed the hunt for the rung below.
          playerId: targetId,
          playerName: picked?.name || null,
          searchedId: targetId,
          searchedName: picked?.name || null,
          role: res.foundRole,
          revealedIds: [...d.revealedIds],
        }),
      });
    }

    broadcast(room, emissions);

    if (res.endsRound) {
      handleRoundResolved(room, { correct: res.correct, by: 'POLICE' });
      return res;
    }
    // A miss hands the turn to the seat that was searched; a discovery steps the same seat down
    // a rung. Either way `beginRung` announces who hunts next and puts an AI on the clock.
    beginRung(room);
    return res;
  }

  function scheduleBotDiscoveryPick(room) {
    const rs = room.roundState;
    const d = rs?.discovery;
    if (!d || d.complete) return;
    const chooser = room.players.find((p) => p.id === d.chooserId);
    if (!chooser?.isBot) return;

    // A bot's think starts when the rung's own clock starts: during the between-turn
    // transition the engine refuses every pick, the bot's included. `scheduleAiAction`
    // then clamps the total inside the rung's server-owned deadline.
    const transitionLead = Math.max(0, (rs.phaseStartedAt ?? Date.now()) - Date.now()) + 250;
    scheduleAiAction(
      room,
      () => {
        const cur = room.roundState;
        const cd = cur?.discovery;
        if (!cd || cd.complete || cd.chooserId !== chooser.id) return;
        if (cur.phase !== GAME_PHASES.DISCOVERY && cur.phase !== GAME_PHASES.POLICE_IDENTIFY) return;
        if (getDiscoveryCandidateIds(cur, room.players).length === 0) return;
        // The bot proposes; the engine disposes. It never reads a hidden role.
        const targetId = chooseDiscoveryTarget(room, chooser);
        if (!targetId) return;
        applyDiscoveryPick(room, chooser, targetId);
      },
      transitionLead + getAiThinkingDelayMs()
    );
  }

  /** Bots that are not choosing still shuffle the court with alibi claims, as spectators. */
  function scheduleBotAlibis(room) {
    for (const p of room.players) {
      if (!p.isBot) continue;
      scheduleAiAction(
        room,
        () => {
          const rs = room.roundState;
          if (!rs) return;
          if (rs.phase !== GAME_PHASES.DISCOVERY && rs.phase !== GAME_PHASES.POLICE_IDENTIFY) return;
          if (rs.discovery.chooserId === p.id) return;
          if (rs.alibisSubmitted.includes(p.id)) return;
          submitAlibi(rs, p.id);
          emitRoomState(room);
        },
        getBotDelayMs(room.difficulty, 700, 2400)
      );
    }
  }

  function scheduleBotRajaAck(room) {
    const rs = room.roundState;
    if (!rs) return;
    const rajaPlayer = room.players.find((p) => p.id === rs.rajaId);
    if (!rajaPlayer?.isBot) return;
    scheduleAiAction(room, () => startDiscovery(room), getBotDelayMs(room.difficulty, 1200, 2000));
  }

  function startRound(room, roundNumber) {
    // A mid-game exit must not strand the ladder, so empty seats are refilled with AI
    // before the deck is dealt. createNewRound still needs a playable court.
    roomManager.ensureMinimumPlayers(room);
    if (room.players.length < MIN_PLAYERS) {
      pushEvent(room, 'Not enough players remain to deal the next round. Match ended.', 'system');
      endMatch(room);
      return;
    }
    roomManager.clearRoomTimers(room);
    room.status = 'IN_GAME';
    room.roundState = createNewRound(room.players, roundNumber, room.settings, room.customRoles);

    broadcast(room, [
      {
        event: roundNumber === 1 ? 'game_started' : 'round_started',
        payload: () => ({
          roundNumber,
          totalRounds: room.settings.totalRounds,
          sequence: [...room.roundState.discovery.sequence],
          serverTime: Date.now(),
        }),
      },
      {
        event: 'role_assignment',
        payload: (player) => {
          const rs = room.roundState;
          const card = rs.cardByPlayerId[player.id];
          const role = rs.rolesByPlayerId[player.id];
          return {
            roundNumber,
            cardId: card?.id ?? null,
            role,
            roleMeta: roleMetaFor(role, room.customRoles),
            // A client may only ever learn the role written on its own chit.
            phaseDeadline: rs.phaseDeadline,
            serverTime: Date.now(),
          };
        },
      },
    ]);

    armPhaseWatchdog(room);

    // Bots scratch their own chit on their own clock and report only the flag.
    for (const bot of room.players) {
      if (!bot.isBot) continue;
      scheduleAiAction(
        room,
        () => {
          if (room.roundState?.phase !== GAME_PHASES.ROLE_ASSIGNMENT) return;
          revealChit(room, bot);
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
      if (incoming && incoming.playerCount !== undefined) {
        const playerCount = Number(incoming.playerCount);
        if (
          !Number.isInteger(playerCount) ||
          playerCount < MIN_PLAYERS ||
          playerCount > MAX_PLAYERS
        ) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: `Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.` });
          }
          return;
        }
        if (playerCount < room.players.length) {
          if (typeof ack === 'function') {
            ack({ ok: false, error: 'Player count cannot be lower than the number of players already in the room.' });
          }
          return;
        }
      }
      const merged = { ...room.settings, ...incoming };
      // Sub-tables merge key-by-key so a partial update never resets the other settings.
      merged.phaseTimers = {
        ...(room.settings.phaseTimers || {}),
        ...(incoming?.phaseTimers || {}),
      };
      merged.rolePoints = {
        ...(room.settings.rolePoints || {}),
        ...(incoming?.rolePoints || {}),
      };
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
        description: payload.description,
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
      // Four seats is what the ladder needs, so a small court is topped up with AI.
      const filled = roomManager.ensureMinimumPlayers(room);
      const ladder = validateRoleHierarchy(room.players.length, room.customRoles);
      if (!ladder.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: ladder.error });
        return;
      }
      startRound(room, 1);
      if (typeof ack === 'function') {
        ack({
          ok: true,
          addedBots: filled.map((bot) => ({ id: bot.id, name: bot.name, avatar: bot.avatar })),
        });
      }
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
      revealChit(room, player);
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
      startDiscovery(room);
      if (typeof ack === 'function') ack({ ok: true });
    });

    /**
     * A rung pick. The engine alone decides correctness: it re-checks that the actor is the
     * current chooser, that the seat is sealed and eligible, that the rung is open and not
     * locked by a pick still animating, and that the server deadline has not passed.
     */
    socket.on('discovery_pick', (payload = {}, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (!room.roundState) {
        if (typeof ack === 'function') ack({ ok: false, error: 'No active round.' });
        return;
      }
      if (player.isBot) {
        if (typeof ack === 'function') ack({ ok: false, error: 'AI players choose on their own.' });
        return;
      }
      const targetId = typeof payload?.targetId === 'string' ? payload.targetId : null;
      const res = applyDiscoveryPick(room, player, targetId);
      if (typeof ack === 'function') {
        ack({
          ok: res.ok,
          error: res.error,
          locked: Boolean(res.locked),
          expired: Boolean(res.expired),
          correct: res.correct,
          foundRole: res.foundRole,
          award: res.award || null,
          swaps: res.swaps || [],
          // How long the rung stays frozen, so a client can hold its own grid without
          // guessing at a duration the server already owns.
          lockedUntil: res.lockedUntil || room.roundState?.discovery?.lockedUntil || null,
          endsRound: Boolean(res.endsRound),
          // Whose turn it is once the exchange animates: the searched player after a miss,
          // the finder after a discovery.
          nextChooserId: res.nextChooserId || null,
        });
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

    /**
     * Back to the lobby with the roster intact and the filler AI players dismissed, so the
     * host can re-open the room, edit settings and start a fresh match.
     */
    socket.on('return_to_lobby', (_payload, ack) => {
      const ctx = roomManager.getBySocket(socket.id);
      if (!ctx) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Not in a room.' });
        return;
      }
      const { room, player } = ctx;
      if (room.hostId !== player.id) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Only the host can return to the lobby.' });
        return;
      }
      const res = roomManager.returnToLobby(room);
      if (!res.ok) {
        if (typeof ack === 'function') ack({ ok: false, error: res.error });
        return;
      }
      emitRoomState(room);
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
