import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  Crown,
  Clock,
  Search,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeftRight,
  LogOut,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Siren,
  Sparkles,
  Bot,
  Trophy,
  X,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import RoleCard, { RoleIllustration, RoleCardThumb } from '../components/RoleCard';
import ScratchCard from '../components/ScratchCard';
import ScoreboardPanel from '../components/ScoreboardPanel';
import ConfirmDialog from '../components/ConfirmDialog';
import BottomSheet from '../components/BottomSheet';
import VoicePanel from '../components/VoicePanel';
import useVoiceChat from '../hooks/useVoiceChat';
import {
  DEFAULT_ROLE_POINTS,
  GAME_PHASES,
  PHASE_LABELS,
  ROLES,
  roleUiFor,
  SCRATCH_REVEAL_AT,
  TIMER_WARNING_SECONDS,
  TIMER_CRITICAL_SECONDS,
} from '../utils/constants';
import {
  ALERT_WINDOW_SECONDS,
  alertStartSeconds,
  getAlertSeconds,
} from '../utils/alertSettings';
import { clearSession, emitAsync, getSocket } from '../utils/socket';
import {
  effectiveRemainingSeconds,
  formatClock,
  serverNow,
} from '../utils/serverClock';
import { soundFx } from '../utils/sound';

const SWAP_FX_MS = 1500;
const RESULT_FX_MS = 2200;

/* The feed sits on the cloth rail inside the activity sheet, so its lines are tinted
   cloth rather than paper: forest resolved the rung, burgundy lost it, gold is a
   turn, brown is a bot talking. */
const FEED_TONES = {
  caught: 'bg-forest-500/22 border-forest-400/40 text-forest-100',
  missed: 'bg-burgundy-600/28 border-burgundy-400/45 text-burgundy-100',
  found: 'bg-forest-500/18 border-forest-400/35 text-forest-200',
  search: 'bg-burgundy-600/20 border-burgundy-400/35 text-burgundy-200',
  turn: 'bg-gold-500/14 border-gold-600/40 text-gold-100',
  police: 'bg-charcoal-600/40 border-ivory-400/25 text-ivory-200',
  raja: 'bg-gold-500/18 border-gold-500/50 text-gold-100',
  quip: 'bg-brown-600/30 border-brown-400/35 text-brown-100 italic',
  system: 'bg-forest-950/50 border-gold-600/15 text-ivory-300/80',
};

export default function GamePage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [confirmPick, setConfirmPick] = useState(false);
  const [lockMsLeft, setLockMsLeft] = useState(0);
  // Which quick-access sheet is open on the phone layout (scores / activity / voice / my
  // chit). Purely a local view concern — it never travels to the server.
  const [sheet, setSheet] = useState(null);

  // Transient, event-driven animation. Each entry is what the server told the court a
  // moment ago; the authoritative board underneath is always the room_state projection.
  const [pickFx, setPickFx] = useState(null);
  const [swapFx, setSwapFx] = useState(null);
  const [aiFx, setAiFx] = useState(null);

  const prevPhaseRef = useRef(null);
  const prevRoundRef = useRef(null);
  const prevRungRef = useRef(null);
  const alertsRef = useRef(null);
  const phaseRef = useRef(null);
  const expiredNotifiedRef = useRef(null);
  const pickFxTimerRef = useRef(null);
  const swapFxTimerRef = useRef(null);
  const lastPickResultRef = useRef(null);
  // Measures the fixed action bar so its height can be published to --game-actionbar-h, letting
  // the toast clear it and the page pad its own bottom — the bar grows when the primary label
  // wraps on a narrow phone, so a static padding value would either clip or leave a gap.
  const actionBarRef = useRef(null);
  const lastBarHeightRef = useRef(0);

  const rs = room?.roundState;
  const players = room?.players || [];
  // The host's custom roles for this room: names, colours and points for any dealt
  // custom role id. Empty list means the traditional four-rung court.
  const customRoles = room?.customRoles || [];
  const rolePoints = room?.settings?.rolePoints || DEFAULT_ROLE_POINTS;
  const me = players.find((p) => p.id === room?.viewerId);
  const isHost = room?.hostId === room?.viewerId;
  const warningSeconds = room?.timerWarningSeconds ?? TIMER_WARNING_SECONDS;
  const criticalSeconds = room?.timerCriticalSeconds ?? TIMER_CRITICAL_SECONDS;

  const d = rs?.discovery || null;
  const ladder = d?.sequence || [];
  const isSearching =
    rs &&
    (rs.phase === GAME_PHASES.DISCOVERY || rs.phase === GAME_PHASES.POLICE_IDENTIFY) &&
    !d?.complete;
  const chooser = players.find((p) => p.id === d?.chooserId);
  const iAmChooser = Boolean(isSearching && d?.chooserId === room?.viewerId);
  const gridFrozen = lockMsLeft > 0;
  const targetMeta = d?.targetRole ? roleUiFor(d.targetRole, customRoles, rolePoints) : null;
  const chooserMeta =
    d?.chooserId && players.find((p) => p.id === d.chooserId)?.role
      ? roleUiFor(players.find((p) => p.id === d.chooserId).role, customRoles, rolePoints)
      : null;
  const caughtThisRound = Boolean(rs?.resolution?.caught);

  // Countdown driven by the server's absolute phase deadline, corrected for the
  // local clock offset learned from every room_state / time_sync push. A phase may be
  // scheduled to start after the between-turn transition; the displayed clock then holds
  // at the phase's full duration until the server-owned decision clock actually arms.
  useEffect(() => {
    if (!rs?.phaseDeadline) {
      setSecondsLeft(0);
      return undefined;
    }
    const update = () =>
      setSecondsLeft(effectiveRemainingSeconds(rs.phaseDeadline, rs.phaseStartedAt));
    update();
    const id = setInterval(update, 200);
    return () => clearInterval(id);
  }, [rs?.phaseDeadline, rs?.phaseStartedAt, rs?.phase, rs?.roundNumber]);

  // The per-pick freeze is its own shorter deadline. It is read as an absolute timestamp
  // rather than the projection's `unlocked` flag, which is stamped when the server built the
  // state and is not re-sent the moment it lapses.
  useEffect(() => {
    const until = rs?.discovery?.lockedUntil || 0;
    if (!until) {
      setLockMsLeft(0);
      return undefined;
    }
    const tick = () => setLockMsLeft(Math.max(0, until - serverNow()));
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [rs?.discovery?.lockedUntil, rs?.phase, rs?.roundNumber]);

  // Countdown alerts at every configured interval (5s by default), plus one expiry
  // notice per phase. Values come from the shared server deadline, so every player of
  // a room is alerted on the same second, and the last alerted value keeps each one unique.
  // Remaining time is re-read from the deadline rather than taken from the countdown
  // state, which is still the previous phase's value on the render that swaps phases.
  useEffect(() => {
    if (!rs?.phaseDeadline) return;
    const key = `${rs.roundNumber}-${rs.phase}-${rs.phaseDeadline}`;
    const previous = phaseRef.current;
    phaseRef.current = { key, deadline: rs.phaseDeadline };

    const remaining = effectiveRemainingSeconds(rs.phaseDeadline, rs.phaseStartedAt);
    const expiryNotice = "Time's Up! Moving to the next phase.";
    if (remaining <= 0) {
      if (expiredNotifiedRef.current !== key) {
        expiredNotifiedRef.current = key;
        showToast(expiryNotice, 'info');
      }
      return;
    }

    // The watchdog swaps the phase the instant its deadline passes, so this client may
    // never tick to 00:00 — announce the expiry on the transition instead.
    let announcedExpiry = false;
    if (previous && previous.key !== key && expiredNotifiedRef.current !== previous.key
      && serverNow() >= previous.deadline) {
      expiredNotifiedRef.current = previous.key;
      showToast(expiryNotice, 'info');
      announcedExpiry = true;
    }

    const step = getAlertSeconds();
    if (!step) return;
    const duration = rs.phaseStartedAt
      ? Math.round((rs.phaseDeadline - rs.phaseStartedAt) / 1000)
      : ALERT_WINDOW_SECONDS;
    if (remaining > alertStartSeconds(duration, step)) return;
    // Alert exactly on the boundary seconds (30, 25, 20, ...) so the notice always agrees
    // with the clock the player is reading.
    if (remaining % step !== 0) return;

    const alerted = alertsRef.current?.key === key ? alertsRef.current.remaining : null;
    if (alerted !== null && remaining >= alerted) return;
    alertsRef.current = { key, remaining };
    // Showing both on the same tick would let the interval notice hide "Time's Up!".
    if (announcedExpiry) return;

    const urgent = remaining <= criticalSeconds;
    soundFx.alertTick(urgent);
    showToast(
      remaining === 1 ? '1 second remaining!' : `${remaining} seconds remaining!`,
      urgent ? 'error' : 'warning'
    );
  }, [secondsLeft, rs?.phaseDeadline, rs?.phaseStartedAt, rs?.phase, rs?.roundNumber, showToast, criticalSeconds]);

  // Phase/round cues: reset the local selection and play the beat for the new moment.
  useEffect(() => {
    if (!rs) return;
    if (prevRoundRef.current !== rs.roundNumber) {
      prevRoundRef.current = rs.roundNumber;
      setSelectedTargetId(null);
      setConfirmPick(false);
      setPickFx(null);
      setSwapFx(null);
      setAiFx(null);
      setSheet(null);
      soundFx.cardFlip();
    }

    if (prevPhaseRef.current !== rs.phase) {
      const previousPhase = prevPhaseRef.current;
      prevPhaseRef.current = rs.phase;
      setSelectedTargetId(null);
      setConfirmPick(false);
      setSheet(null);

      if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
        soundFx.rajaHorn();
      } else if (rs.phase === GAME_PHASES.POLICE_IDENTIFY) {
        soundFx.identifyTurn();
        if (previousPhase !== null) showToast('Police final round: choose one player you believe is Kallan.', 'warning');
      } else if (rs.phase === GAME_PHASES.REVEAL_ROLES) {
        if (caughtThisRound) {
          soundFx.caughtFanfare();
          confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
        } else {
          soundFx.escapedSting();
        }
      } else if (rs.phase === GAME_PHASES.ROUND_RESULTS && previousPhase !== null) {
        showToast(`Round ${rs.roundNumber} completed. Check the score breakdown.`, 'success');
      }
    }

    // A hand-off to the next rung clears the previous chooser's thinking badge.
    const rung = `${rs.roundNumber}-${d?.stepIndex}`;
    if (prevRungRef.current !== rung) {
      prevRungRef.current = rung;
      setAiFx(null);
      setSelectedTargetId(null);
    }
  }, [rs?.phase, rs?.roundNumber, d?.stepIndex, caughtThisRound, showToast]);

  // Room voice chat: WebRTC mesh, signalled through the existing room socket.
  const {
    voice,
    enable: enableVoice,
    disable: disableVoice,
    toggleMic: toggleVoiceMic,
    toggleSpeaker: toggleVoiceSpeaker,
    changeVolume: changeVoiceVolume,
  } = useVoiceChat({ room, showToast });

  /**
   * The named events carry the animation beats the room_state cannot express: which seat was
   * just turned over, which chits traded hands, and which AI is now on the clock. Every client
   * receives the same payloads in the same order, so the whole Durbar animates one search.
   */
  useEffect(() => {
    const socket = getSocket();

    const onChooserChanged = (data) => {
      if (data?.aiTurn || data?.chooserIsBot !== true) setAiFx(null);
      if (data?.chooserId === room?.viewerId) {
        const rank = data?.targetRoleMeta?.name || 'the next rank';
        showToast(`Your turn started. Search for the ${rank}.`, 'warning');
      }
    };
    const onSelectionSubmitted = (data) => {
      if (!data || data.chooserId === room?.viewerId) return;
      showToast(`${data.chooserName || 'A player'} is choosing a sealed seat.`, 'info');
      soundFx.selection();
    };
    const onAiTurn = (data) => {
      if (!data?.chooserId) return;
      setAiFx({ chooserId: data.chooserId, chooserName: data.chooserName, targetRole: data.targetRole });
    };
    const onSelectionResult = (data) => {
      setAiFx(null);
      setPickFx({
        stepIndex: data?.stepIndex ?? null,
        chooserId: data?.chooserId ?? null,
        targetId: data?.targetId ?? null,
        correct: Boolean(data?.correct),
        foundRole: data?.foundRole ?? null,
        foundRoleMeta: data?.foundRoleMeta || null,
        targetRole: data?.targetRole || null,
        targetRoleMeta: data?.targetRoleMeta || null,
        award: data?.award || null,
        nextChooserName: data?.nextChooserName || null,
        endsRound: Boolean(data?.endsRound),
      });
      lastPickResultRef.current = { stepIndex: data?.stepIndex, correct: Boolean(data?.correct) };
      if (!data?.endsRound && data?.correct) soundFx.scoreAward();
      else if (!data?.endsRound) soundFx.identifyWrong();
      // This timer, not the phase effect, owns the banner's lifetime: the pick that finds the
      // Police enters POLICE_IDENTIFY and the final call enters REVEAL_ROLES in the same tick as
      // selection_result, so clearing on phase change would cut the celebration short.
      clearTimeout(pickFxTimerRef.current);
      pickFxTimerRef.current = setTimeout(() => setPickFx(null), RESULT_FX_MS);
    };
    const onCardSwapped = (data) => {
      const seats = (data?.swaps || []).flatMap((s) => [s.fromPlayerId, s.toPlayerId]);
      if (seats.length === 0) return;
      setSwapFx({ seats: [...new Set(seats)], stepIndex: data?.stepIndex ?? null });
      soundFx.cardExchange();
      const correctPick = lastPickResultRef.current?.stepIndex === data?.stepIndex && lastPickResultRef.current.correct;
      showToast(correctPick
        ? 'Cards moved as the correct rank was revealed.'
        : 'Wrong pick: cards exchanged. The selected player takes the turn.', 'info');
      clearTimeout(swapFxTimerRef.current);
      swapFxTimerRef.current = setTimeout(() => setSwapFx(null), SWAP_FX_MS);
    };

    socket.on('chooser_changed', onChooserChanged);
    socket.on('selection_submitted', onSelectionSubmitted);
    socket.on('ai_turn_started', onAiTurn);
    socket.on('selection_result', onSelectionResult);
    socket.on('card_swapped', onCardSwapped);
    return () => {
      socket.off('chooser_changed', onChooserChanged);
      socket.off('selection_submitted', onSelectionSubmitted);
      socket.off('ai_turn_started', onAiTurn);
      socket.off('selection_result', onSelectionResult);
      socket.off('card_swapped', onCardSwapped);
      clearTimeout(pickFxTimerRef.current);
      clearTimeout(swapFxTimerRef.current);
    };
  }, [room?.viewerId, showToast]);

  useEffect(() => {
    if (rs?.policeClue) soundFx.cluePing();
  }, [rs?.policeClue?.message]);

  // Publish the action bar's real height to --game-actionbar-h so the toast clears it and the
  // page pads its own bottom. Runs on every commit rather than once: the bar grows when the
  // primary label wraps or the "confirm your choice" line appears, and this page already
  // re-renders every 200ms from the countdown, so the value stays in sync without a
  // ResizeObserver (which throttles in a backgrounded tab and can lag behind a layout change).
  useLayoutEffect(() => {
    const el = actionBarRef.current;
    if (!el) return;
    const h = Math.round(el.getBoundingClientRect().height);
    if (h && h !== lastBarHeightRef.current) {
      lastBarHeightRef.current = h;
      document.documentElement.style.setProperty('--game-actionbar-h', `${h}px`);
    }
  });

  useEffect(() => () => document.documentElement.style.removeProperty('--game-actionbar-h'), []);

  const phaseBanner = useMemo(() => {
    if (!rs) return { title: 'Preparing Round', subtitle: 'Shuffling the royal chits...' };
    switch (rs.phase) {
      case GAME_PHASES.ROLE_ASSIGNMENT:
        return {
          title: rs.myRoleRevealed ? 'Your Chit Is Open' : 'Secret Chits Dealt',
          subtitle: rs.myRoleRevealed
            ? 'Read it well and keep your face straight — the court moves once everyone has scratched.'
            : 'Scratch your foil chit to learn your role. Keep it hidden from other players!',
        };
      case GAME_PHASES.RAJA_REVEAL: {
        const raja = players.find((p) => p.id === rs.rajaId);
        return {
          title: `${raja?.name || 'The Raja'} is the Raja!`,
          subtitle:
            rs.rajaId === room.viewerId
              ? 'You are crowned. Summon the court and start hunting for the Rani!'
              : 'Waiting for the Raja to claim the crown...',
        };
      }
      case GAME_PHASES.DISCOVERY:
      case GAME_PHASES.POLICE_IDENTIFY: {
        const rank = targetMeta?.name || d?.targetRole || 'the next rank';
        if (iAmChooser) {
          return {
            title: `Find the ${rank}!`,
            subtitle: `You are the ${chooserMeta?.name || 'court'} — name the sealed chit you believe hides the ${rank}.`,
          };
        }
        return {
          title: `${chooser?.name || 'The chooser'} hunts the ${rank}`,
          subtitle: gridFrozen
            ? 'The court reacts — one search resolves at a time.'
            : chooser?.isBot
            ? 'The AI is weighing the sealed chits...'
            : `Waiting for ${chooser?.name || 'the chooser'} to turn over a chit...`,
        };
      }
      case GAME_PHASES.REVEAL_ROLES:
        return {
          title: caughtThisRound ? 'Police Caught Kallan!' : 'Police Failed to Catch Kallan',
          subtitle: 'Flipping every sealed chit across the table...',
        };
      case GAME_PHASES.ROUND_RESULTS:
        return {
          title: `Round ${rs.roundNumber} Complete`,
          subtitle: caughtThisRound
            ? 'Justice prevailed in the royal Durbar — the ladder ran to the end!'
            : rs.policeIdentification?.expired
            ? "Time's Up! Police failed to catch Kallan — no reward is owed to anyone."
            : rs.policeIdentification
            ? 'The final call named the wrong seat — no reward is owed to anyone.'
            : `The hunt stalled at the ${roleUiFor(d?.targetRole, customRoles, rolePoints)?.name || 'next rank'}.`,
        };
      default:
        return { title: 'Match Complete', subtitle: 'Proceeding to final podium...' };
    }
  }, [rs, players, room?.viewerId, d?.targetRole, chooser, iAmChooser, chooserMeta, targetMeta, gridFrozen, customRoles, rolePoints]);

  if (!room || !rs) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 panel p-6 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-gold-600 mx-auto" />
        <p className="text-ink-soft text-sm">Loading the royal Durbar...</p>
      </div>
    );
  }

  const isRevealedPhase = [
    GAME_PHASES.REVEAL_ROLES,
    GAME_PHASES.ROUND_RESULTS,
    GAME_PHASES.GAME_OVER,
  ].includes(rs.phase);

  const candidateIds = isSearching ? d?.candidateIds || [] : [];
  const revealedIds = d?.revealedIds || [];
  const triedIds = d?.triedIds || [];
  const lastRound = rs.roundNumber >= room.settings.totalRounds;

  function seatState(p) {
    const isChooser = p.id === d?.chooserId;
    const found = revealedIds.includes(p.id);
    const searched = triedIds.includes(p.id);
    // `expired` is the server's own verdict on the deadline: the grid dies the instant the
    // rung's clock runs out, even before the watchdog's next broadcast lands.
    const eligible = iAmChooser && !gridFrozen && !rs?.expired && candidateIds.includes(p.id);
    return { isChooser, found, searched, eligible };
  }

  async function handleRajaSummon() {
    setSubmitting(true);
    const res = await emitAsync('raja_ack', {});
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Failed to summon court.', 'error');
  }

  // The scratch itself is purely local: this only reports the sealed/unsealed flag so
  // the server can hold the deal phase. The role never travels back up — it already
  // lives on the server.
  async function handleRoleRevealed() {
    const res = await emitAsync('role_reveal', {});
    // A chit scratched as the clock expired is legitimately refused; no need to alarm.
    if (!res.ok && res.error !== 'No chit to scratch right now.') {
      showToast(res.error || 'Could not report your reveal.', 'error');
    }
  }

  function handleOpenSearch() {
    if (rs?.expired) {
      showToast("Time's up! This search turn has closed.", 'error');
      return;
    }
    if (!selectedTargetId) {
      showToast('Select the sealed chit you want to search first.', 'info');
      return;
    }
    if (gridFrozen) {
      showToast('The court is still reacting to your last search.', 'info');
      return;
    }
    setSheet(null);
    setConfirmPick(true);
  }

  async function confirmSearch() {
    setSubmitting(true);
    const res = await emitAsync('discovery_pick', { targetId: selectedTargetId });
    setSubmitting(false);
    if (!res.ok) {
      setConfirmPick(false);
      showToast(res.error || 'Could not search that chit.', 'error');
      return;
    }
    setConfirmPick(false);
    setSelectedTargetId(null);
    // The ack reports the raw rank id; only the room's own role list can name it.
    // The authoritative selection_result/card_swapped events drive shared feedback for
    // everyone in the room; don't also show a local acknowledgement toast here.
  }

  async function handleDeclareAlibi() {
    setSubmitting(true);
    const res = await emitAsync('submit_alibi', {});
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Could not declare alibi.', 'error');
  }

  async function handleNextRound() {
    setSubmitting(true);
    const res = await emitAsync('next_round', {});
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Could not advance round.', 'error');
  }

  async function handleLeaveMatch() {
    await emitAsync('leave_room', {});
    clearSession();
    onRoomCleared();
    navigate('/');
  }

  const clue = rs.policeClue;
  const dealPhase = rs.phase === GAME_PHASES.ROLE_ASSIGNMENT;
  const warrantIds = clue?.type === 'WARRANT' ? clue.suspectIds : [];
  const pickedTarget = players.find((p) => p.id === selectedTargetId);
  const fxChooser = players.find((p) => p.id === pickFx?.chooserId);
  const fxPicked = players.find((p) => p.id === pickFx?.targetId);

  // One countdown reads in the turn hero. Gold while there is time, brass at the
  // 10-second warning, and the burgundy alarm inside the last 5 seconds.
  const timerTone =
    secondsLeft <= criticalSeconds
      ? 'bg-burgundy-600/14 border-burgundy-600/60 text-burgundy-800 animate-timer-alarm'
      : secondsLeft <= warningSeconds
      ? 'bg-gold-500/20 border-gold-600/60 text-gold-800'
      : 'bg-parchment-2 border-gold-600/35 text-gold-800';

  // A small always-visible label, independent of the player's toast/sound settings.
  const timerLabel =
    secondsLeft <= 0
      ? "Time's up!"
      : secondsLeft <= criticalSeconds
        ? 'Hurry!'
        : secondsLeft <= warningSeconds
          ? 'Running low'
          : null;

  // The chit tab is only useful once your role is known and the deal is closed.
  const showChitTab = Boolean(rs.myRole) && !dealPhase;

  // The single context-aware CTA in the fixed action bar. It reads the same phase values the
  // old side console did, but keeps "what to do next" one thumb-reach from the seat grid.
  let primary;
  if (rs.phase === GAME_PHASES.ROLE_ASSIGNMENT) {
    primary = {
      label: rs.myRoleRevealed ? 'Chit open — waiting for the court' : 'Scratch your chit above',
      icon: <Sparkles className="w-4 h-4" />,
      disabled: true,
    };
  } else if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
    primary = rs.rajaId === room.viewerId
      ? { label: 'Summon Court & Hunt the Rani', icon: <Crown className="w-4 h-4" />, onClick: handleRajaSummon, disabled: submitting, pulse: true }
      : { label: 'Waiting for the Raja…', icon: <Crown className="w-4 h-4" />, disabled: true };
  } else if (isSearching) {
    if (iAmChooser) {
      primary = {
        label: submitting
          ? 'Sending your call…'
          : selectedTargetId
            ? `Search ${pickedTarget?.name || 'this chit'} for the ${targetMeta?.name || 'rank'}`
            : 'Tap a sealed chit to search',
        icon: submitting
          ? <Loader2 className="w-4 h-4 animate-spin" />
          : rs.phase === GAME_PHASES.POLICE_IDENTIFY
            ? <Siren className="w-4 h-4" />
            : <Search className="w-4 h-4" />,
        onClick: handleOpenSearch,
        disabled: !selectedTargetId || submitting || gridFrozen || rs?.expired,
        // Once a chit is picked, the submit is the one thing to press — make it unmissable.
        pulse: Boolean(selectedTargetId) && !submitting && !gridFrozen && !rs?.expired,
      };
    } else {
      primary = rs.rajaId !== room.viewerId && !me?.hasActed
        ? { label: 'Hold Poker Face / Declare Alibi', icon: <CheckCircle2 className="w-4 h-4" />, onClick: handleDeclareAlibi, disabled: submitting }
        : { label: gridFrozen ? 'The court reacts…' : 'Watching the hunt…', icon: <Search className="w-4 h-4" />, disabled: true };
    }
  } else if (rs.phase === GAME_PHASES.REVEAL_ROLES) {
    primary = { label: 'Revealing the court…', icon: <Sparkles className="w-4 h-4" />, disabled: true };
  } else if (rs.phase === GAME_PHASES.ROUND_RESULTS) {
    primary = isHost
      ? { label: lastRound ? 'View Final Match Results' : `Start Round ${rs.roundNumber + 1} Now`, icon: <ArrowRight className="w-4 h-4" />, onClick: handleNextRound, disabled: submitting }
      : { label: `Round ${rs.roundNumber + 1} of ${room.settings.totalRounds} starting…`, icon: <Clock className="w-4 h-4" />, disabled: true };
  } else {
    primary = { label: 'Proceeding to final podium…', icon: <Trophy className="w-4 h-4" />, disabled: true };
  }

  function pickSeat(id) {
    setSelectedTargetId(id);
    soundFx.selection();
  }

  const tabs = [
    { id: 'scores', label: 'Scores', icon: <Trophy className="w-4 h-4" /> },
    { id: 'feed', label: 'Activity', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'voice', label: 'Voice', icon: voice.joined ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />, on: voice.joined },
    ...(showChitTab ? [{ id: 'chit', label: 'My Chit', icon: <Sparkles className="w-4 h-4" /> }] : []),
  ];

  return (
    <div
      className="max-w-3xl mx-auto px-3 xs:px-4 sm:px-6 pt-3 xs:pt-4 space-y-3 xs:space-y-4"
      style={{ paddingBottom: 'calc(var(--game-actionbar-h, 8.5rem) + 1.25rem)' }}
    >
      {/* Compact round bar: mode/code, phase label and exit — one glance. */}
      <div className="flex items-center gap-2">
        <span className="chip px-2.5 py-1 font-display text-[11px] font-extrabold tracking-widest whitespace-nowrap shrink-0">
          R{rs.roundNumber}/{room.settings.totalRounds}
        </span>
        <span className="chip px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0">
          {room.mode === 'ai' ? `AI ${(room.difficulty || 'medium').toUpperCase()}` : room.code}
        </span>
        <span className="flex-1 min-w-0 text-[12px] font-semibold text-ink-soft truncate">
          {PHASE_LABELS[rs.phase] || 'Royal Durbar'}
        </span>
        <button
          type="button"
          onClick={handleLeaveMatch}
          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-ink/12 bg-parchment-2 text-ink-muted text-xs font-semibold hover:border-burgundy-500/50 hover:text-burgundy-700 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Exit
        </button>
      </div>

      {/* Turn hero: whose seat is on the clock, which rank is hunted, what to do, live timer. */}
      <section
        className={`panel turn-hero ${
          iAmChooser
            ? 'turn-hero-mine'
            : rs.phase === GAME_PHASES.POLICE_IDENTIFY
            ? 'turn-hero-final'
            : isSearching
            ? 'turn-hero-other'
            : ''
        }`}
      >
        <div className="flex items-start gap-3">
          <span
            className="shrink-0 w-12 h-12 rounded-xl grid place-items-center border"
            style={{
              borderColor: `${targetMeta?.accent || '#a67f3f'}55`,
              color: targetMeta?.accent || '#a67f3f',
              background: `${targetMeta?.accent || '#a67f3f'}14`,
            }}
          >
            {rs.phase === GAME_PHASES.POLICE_IDENTIFY || d?.targetRole === ROLES.KALLAN ? (
              <Siren className="w-6 h-6" />
            ) : d?.targetRole ? (
              <RoleIllustration role={d.targetRole} customRoles={customRoles} className="w-6 h-6" />
            ) : (
              <Crown className="w-6 h-6" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display t-card font-bold text-ink leading-tight">{phaseBanner.title}</h1>
            <p className="text-xs xs:text-sm text-ink-soft mt-0.5 leading-snug">{phaseBanner.subtitle}</p>
          </div>
          {rs.phaseDeadline && (
            <div
              title={`${PHASE_LABELS[rs.phase] || 'Phase'} countdown`}
              className={`shrink-0 flex flex-col items-center gap-0.5 px-2.5 py-1.5 rounded-xl border font-display font-bold tnum ${timerTone}`}
            >
              <Clock className="w-4 h-4" />
              <span className="t-timer text-[15px] leading-none">{formatClock(secondsLeft)}</span>
              {timerLabel && (
                <span className="font-sans text-[8px] font-extrabold uppercase tracking-wide opacity-90">{timerLabel}</span>
              )}
            </div>
          )}
        </div>
        {iAmChooser && (
          <p className="mt-3 text-[12px] font-bold uppercase tracking-wider text-gold-700 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5" />
            {candidateIds.length} sealed chit{candidateIds.length === 1 ? '' : 's'} left to search · a wrong pick trades your chit and hands them the turn, but costs no points.
          </p>
        )}
      </section>

      {/* The scratch-to-reveal chit stays mounted here during the deal so scratch progress is
          never lost on scroll; once the deal closes it is reviewed from the My Chit sheet. */}
      {dealPhase && (
        <section className="panel p-4 xs:p-5 flex flex-col items-center gap-3">
          <ScratchCard
            key={`chit-${rs.roundNumber}`}
            role={rs.myRole}
            revealAt={SCRATCH_REVEAL_AT}
            initialRevealed={rs.myRoleRevealed}
            onRevealed={handleRoleRevealed}
            customRoles={customRoles}
            rolePoints={rolePoints}
          />
          <div className="text-center space-y-1">
            {rs.myRoleRevealed ? (
              <>
                <p className="font-display t-card font-bold text-ink">
                  {rs.myRoleMeta?.name}
                  <span className="font-ml text-base text-gold-700 ml-2">{rs.myRoleMeta?.malayalam}</span>
                </p>
                <p className="text-[13px] text-ink-soft leading-relaxed max-w-sm">{rs.myRoleMeta?.description}</p>
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-gold-700">
                  {roleUiFor(rs.myRole, customRoles, rolePoints)?.pointsLabel}
                </p>
              </>
            ) : (
              <>
                <p className="font-display t-card font-bold text-ink">
                  <span className="font-ml text-lg text-gold-600">മുദ്രയിലുള്ള ചീത്ത്</span>
                </p>
                <p className="text-[13px] text-ink-soft leading-relaxed max-w-sm">
                  {customRoles.length > 0
                    ? 'Sealed under silver foil. Scratch the card above — this Durbar also deals the host’s custom roles.'
                    : 'Sealed under silver foil. Scratch the card above to reveal your unique role in this court.'}
                </p>
                <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-gold-700">
                  {rs.roleRevealCount || 0} / {rs.roleRevealRequired || players.length} chits opened
                </p>
              </>
            )}
          </div>
        </section>
      )}

      {/* The ladder itself: which rung was found, which is being hunted, which is sealed. */}
      {ladder.length > 0 && (
        <div className="panel p-2.5 xs:p-3 overflow-x-auto">
          <div className="flex items-center gap-1.5 xs:gap-2 min-w-max">
            {ladder.map((roleId, index) => {
              const ui = roleUiFor(roleId, customRoles, rolePoints);
              const holder = players.find((p) => p.role === roleId) || null;
              const found = index < (d?.stepIndex || 0);
              const hunting = index === d?.stepIndex && isSearching;
              return (
                <React.Fragment key={`${roleId}-${index}`}>
                  {index > 0 && <ArrowRight className="w-3 h-3 text-ink/35 shrink-0" aria-hidden="true" />}
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] xs:text-xs font-bold whitespace-nowrap transition ${
                      hunting
                        ? 'bg-gold-500/20 border-gold-600/60 text-gold-800 animate-pulse-gold'
                        : found
                        ? 'bg-forest-500/12 border-forest-500/45 text-forest-800'
                        : 'bg-parchment-2 border-ink/12 text-ink-muted'
                    }`}
                  >
                    <RoleIllustration role={roleId} customRoles={customRoles} className="w-4 h-4 shrink-0" />
                    <span>{ui?.name || roleId}</span>
                    {found && holder && <span className="text-[10px] font-semibold text-forest-700">· {holder.name}</span>}
                    {hunting && <Search className="w-3 h-3" />}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Police Patrol Warrant / clue on the final rung. */}
      {clue && (
        <div
          className={`panel p-3 sm:p-3.5 flex items-start sm:items-center gap-2.5 animate-reveal-pop ${
            clue.type === 'WARRANT'
              ? 'bg-gold-100 border-gold-600/60 text-gold-900'
              : 'bg-forest-500/10 border-forest-500/45 text-forest-800'
          }`}
        >
          <Search className="w-5 h-5 text-gold-700 shrink-0" />
          <div className="text-[13px] font-semibold leading-snug">{clue.message}</div>
        </div>
      )}

      {/* The court: tap a sealed seat to select it, then confirm from the action bar. */}
      <section data-tour="player-seats" className="rounded-2xl xs:rounded-3xl panel-felt shadow-lift p-3 xs:p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="font-display text-[12px] sm:text-[13px] font-bold uppercase tracking-widest text-gold-300">
            The Royal Court ({players.length})
          </h2>
          {iAmChooser && !gridFrozen && (
            <span className="chip chip-felt text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full font-bold">Tap a sealed chit</span>
          )}
          {iAmChooser && gridFrozen && (
            <span className="chip chip-felt text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full">
              <ArrowLeftRight className="w-3 h-3 animate-spin" /> Reacting…
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-4 gap-2 xs:gap-2.5">
          {players.map((p) => {
            const isMe = p.id === room.viewerId;
            const isRaja = p.id === rs.rajaId;
            const { isChooser, found, searched, eligible } = seatState(p);
            const selected = selectedTargetId === p.id;
            const isWarrant = warrantIds.includes(p.id);
            const swapping = swapFx?.seats?.includes(p.id);
            const beingSearched = pickFx?.targetId === p.id;
            const thinking = aiFx?.chooserId === p.id;
            const roundScoreEntry = rs.roundScores?.[p.id];
            const visibleRole = p.role;
            const roleMeta = visibleRole ? roleUiFor(visibleRole, customRoles, rolePoints) : null;
            const card = rs.cards?.find((c) => c.holderId === p.id) || null;

            return (
              <button
                key={p.id}
                type="button"
                disabled={!eligible}
                onClick={() => { if (eligible) pickSeat(p.id); }}
                aria-pressed={selected}
                className={`seat relative text-left p-2 xs:p-2.5 flex flex-col justify-between gap-1.5 min-h-[128px] xs:min-h-[140px] overflow-hidden ${eligible ? 'seat-searchable' : ''} ${!eligible && !isChooser && !found ? 'seat-locked' : ''} ${
                  swapping ? 'animate-swap-slide' : ''
                } ${
                  selected
                    ? 'seat-picked border-gold-600 ring-2 ring-gold-500/40 scale-[1.02] cursor-pointer'
                    : beingSearched
                    ? 'animate-search-pulse seat-search border-burgundy-600/60'
                    : isChooser
                    ? `${thinking ? 'animate-thinking' : 'animate-turn-glow'} seat-turn border-gold-600/70`
                    : eligible
                    ? 'cursor-pointer border-gold-600/55 hover:border-gold-600 hover:shadow-lift hover:-translate-y-0.5'
                    : found
                    ? 'seat-found border-forest-500/50'
                    : isRaja && !isRevealedPhase
                    ? 'seat-raja border-gold-600/50'
                    : 'seat-quiet'
                }`}
              >
                {/* Top row: avatar (+mic) and score / YOU tag */}
                <div className="flex items-start justify-between gap-1">
                  <span className={`relative rounded-2xl ${p.voiceEnabled && voice.speaking?.[p.id] ? 'animate-voice-speaking' : ''}`}>
                    <AvatarBadge avatar={p.avatar} size="sm" isBot={p.isBot} />
                    {!p.isBot && p.voiceEnabled && (
                      <span
                        title={p.micMuted ? 'Microphone muted' : 'Microphone live'}
                        className={`absolute -bottom-1.5 -left-1.5 w-4 h-4 p-0.5 rounded-md border grid place-items-center ${
                          p.micMuted ? 'bg-ivory-100 border-ink/25 text-ink-muted' : 'bg-forest-500/18 border-forest-500/60 text-forest-800'
                        }`}
                      >
                        {p.micMuted ? <MicOff className="w-2.5 h-2.5" /> : <Mic className="w-2.5 h-2.5" />}
                      </span>
                    )}
                  </span>
                  <div className="flex flex-col items-end gap-0.5 min-w-0">
                    <span className="font-display text-[10px] xs:text-[11px] font-bold text-gold-700 tnum whitespace-nowrap">{p.score ?? 0}</span>
                    {isMe && <span className="text-[9px] px-1 py-0.5 rounded bg-gold-500/22 border border-gold-600/50 text-gold-800 font-bold">YOU</span>}
                  </div>
                </div>

                {/* Name + connection */}
                <div className="min-w-0">
                  <p className="font-bold text-ink text-[12px] xs:text-[13px] truncate flex items-center gap-1">
                    {isRaja && <Crown className="w-3 h-3 text-gold-600 shrink-0" />}
                    <span className="truncate">{p.name}</span>
                  </p>
                  <p className="text-[10px] text-ink-muted truncate flex items-center gap-1">
                    {p.isBot ? (
                      <><Bot className="w-3 h-3" /> AI · {p.personality}</>
                    ) : p.connected ? (
                      'Online'
                    ) : (
                      <span className="text-burgundy-700 font-semibold">Reconnecting…</span>
                    )}
                  </p>
                </div>

                {/* Chit / status pill */}
                <div className="space-y-1 min-w-0">
                  {roleMeta ? (
                    <div className={`flex items-center gap-1 px-1 py-1 rounded-lg border text-[10px] xs:text-[11px] font-bold animate-reveal-pop overflow-hidden ${roleMeta.badge}`}>
                      <RoleCardThumb role={visibleRole} customRoles={customRoles} rolePoints={rolePoints} className="w-5 xs:w-6 h-7 xs:h-8" />
                      <span className="truncate pr-0.5">{roleMeta.name}</span>
                    </div>
                  ) : isRaja ? (
                    <div className="px-1 py-1 rounded-lg bg-gold-500/18 border border-gold-600/50 text-gold-800 text-[10px] font-bold text-center">The Raja</div>
                  ) : (
                    <div className={`px-1 py-1 rounded-lg border text-[10px] text-center ${eligible ? 'bg-gold-500/14 border-gold-600/55 text-gold-800 font-semibold' : 'bg-parchment-2 border-ink/12 text-ink-muted'}`}>
                      {isMe ? 'Your Chit' : searched ? 'Turned Over' : eligible ? 'Sealed — Tap' : 'Hidden'}
                      {card && eligible && (
                        <span className="block text-[9px] font-mono text-ink-muted/80 truncate">chit {card.id.slice(-4)}</span>
                      )}
                    </div>
                  )}

                  {/* Live markers */}
                  <div className="flex flex-wrap gap-1 min-w-0">
                    {isChooser && !found && (
                      <span className="px-1.5 py-0.5 rounded bg-gold-500/22 border border-gold-600/55 text-gold-800 text-[9px] font-bold flex items-center gap-1">
                        <Search className="w-2.5 h-2.5" /> Turn
                      </span>
                    )}
                    {thinking && (
                      <span className="px-1.5 py-0.5 rounded bg-brown-500/12 border border-brown-500/40 text-brown-700 text-[9px] font-bold flex items-center gap-1">
                        <span className="flex items-center gap-[2px]" aria-hidden="true">
                          {[0, 1, 2].map((dot) => (
                            <span key={dot} className="w-1 h-1 rounded-full bg-current animate-dot-pulse" style={{ animationDelay: `${dot * 0.18}s` }} />
                          ))}
                        </span>
                        Thinking
                      </span>
                    )}
                    {isWarrant && !isRevealedPhase && (
                      <span className="px-1.5 py-0.5 rounded bg-burgundy-600/12 border border-burgundy-500/45 text-burgundy-800 text-[9px] font-bold">Warrant</span>
                    )}
                    {selected && (
                      <span className="px-1.5 py-0.5 rounded bg-gold-500/85 border border-gold-600 text-[#211813] text-[9px] font-bold">Selected</span>
                    )}
                    {swapping && (
                      <span className="px-1.5 py-0.5 rounded bg-forest-500/14 border border-forest-500/45 text-forest-800 text-[9px] font-bold">Chit Moved</span>
                    )}
                    {isSearching && !isChooser && p.hasActed && (
                      <span className="px-1.5 py-0.5 rounded bg-forest-500/10 border border-forest-500/35 text-forest-700 text-[9px] font-semibold">Alibi</span>
                    )}
                    {roundScoreEntry && isRevealedPhase && (
                      <span className="px-1.5 py-0.5 rounded bg-gold-500/22 border border-gold-600/50 text-gold-800 text-[9px] font-bold">+{roundScoreEntry.totalPoints}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Rank hunt audit trail for this round. */}
      {(d?.selectionHistory?.length > 0 || isRevealedPhase) && (
        <div className="panel p-3.5 xs:p-4 space-y-2">
          <h3 className="font-display text-[12px] xs:text-[13px] font-bold uppercase tracking-wider text-gold-700 flex items-center gap-2">
            <Sparkles className="w-4 h-4" />
            Rank Hunt — Round {rs.roundNumber}
          </h3>
          <div className="space-y-2">
            {(d?.selectionHistory || []).map((step, i) => {
              const by = players.find((p) => p.id === step.chooserId);
              const whom = players.find((p) => p.id === step.targetId);
              const hunted = roleUiFor(step.role, customRoles, rolePoints);
              return (
                <div key={`${step.stepIndex}-${step.at}-${i}`} className="panel-inset flex items-center justify-between gap-2 p-2.5 text-[12px]">
                  <span className="min-w-0 truncate text-ink-soft">
                    <span className="font-bold text-ink">{by?.name || 'Court'}</span> searched{' '}
                    <span className="font-bold text-ink">{whom?.name || 'a seat'}</span> for the {hunted?.name || step.role}
                  </span>
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${step.correct ? 'bg-forest-500/16 border-forest-500/45 text-forest-800' : 'bg-burgundy-600/12 border-burgundy-500/40 text-burgundy-800'}`}>
                    {step.role === ROLES.KALLAN
                      ? step.correct ? 'CAUGHT' : 'MISSED'
                      : step.correct ? 'FOUND' : 'MISS · TURN PASSED'}
                  </span>
                </div>
              );
            })}
            {(d?.selectionHistory || []).length === 0 && (
              <p className="text-xs text-ink-muted">No chit has been turned over yet.</p>
            )}
          </div>
        </div>
      )}

      {/* Detailed Round Score Breakdown during ROUND_RESULTS. */}
      {rs.phase === GAME_PHASES.ROUND_RESULTS && rs.roundScores && (
        <div className="panel p-3.5 xs:p-4 space-y-2.5 animate-reveal-pop">
          <h3 className="font-display text-[12px] xs:text-[13px] font-bold uppercase tracking-wider text-gold-700">
            Round {rs.roundNumber} Score Breakdown
          </h3>
          <div className={`p-3 rounded-lg border text-sm font-bold ${caughtThisRound ? 'bg-forest-500/12 border-forest-500/50 text-forest-800' : 'bg-burgundy-600/10 border-burgundy-500/45 text-burgundy-800'}`}>
            {caughtThisRound
              ? `Round ${rs.roundNumber}: Police Caught Kallan!`
              : `Round ${rs.roundNumber}: ${
                  rs.policeIdentification && !rs.policeIdentification.expired
                    ? 'the final call named the wrong seat, so no reward is owed.'
                    : "Time's Up! Police failed to catch Kallan, and no reward is owed."
                }`}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {players.map((p) => {
              const entry = rs.roundScores[p.id];
              if (!entry) return null;
              const roleUi = roleUiFor(entry.role, customRoles, rolePoints);
              return (
                <div key={p.id} className="panel-inset p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-ink text-[13px] truncate max-w-[45%]">{p.name}</span>
                      <span className={`text-[10px] xs:text-[11px] px-2 py-0.5 rounded-full border font-bold whitespace-nowrap ${roleUi.badge}`}>{roleUi.name}</span>
                    </div>
                    <p className="text-[11px] text-ink-muted mt-0.5 leading-snug">{entry.reason}</p>
                  </div>
                  <span className="font-display font-bold text-gold-800 tnum text-sm shrink-0">+{entry.totalPoints}</span>
                </div>
              );
            })}
          </div>
          {!lastRound && (
            <p className="text-[11px] text-ink-muted text-center">
              Round {rs.roundNumber + 1} of {room.settings.totalRounds} starting{' '}
              {isHost ? 'when you press the button below' : `automatically in ${secondsLeft}s`}…
            </p>
          )}
        </div>
      )}

      {/* Fixed action bar: quick-access sheets + the one context-aware CTA, always in reach.
          Height is measured (actionBarRef) so the toast and page padding clear it exactly. */}
      <div ref={actionBarRef} className="action-bar">
        <div className="action-bar-inner">
          <div className="flex items-stretch gap-1.5 mb-2 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSheet(tab.id)}
                data-on={tab.on ? 'true' : undefined}
                className="bar-tab"
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
          {/* In-context confirmation so the choice is legible right where you commit it. */}
          {iAmChooser && selectedTargetId && !submitting && !gridFrozen && (
            <p className="mb-2 text-center text-[12px] xs:text-[13px] font-semibold text-gold-100 leading-snug">
              You selected <span className="font-extrabold text-ivory-50">{pickedTarget?.name || 'this chit'}</span>.
              Confirm your choice?
            </p>
          )}
          <button
            type="button"
            disabled={primary.disabled}
            onClick={primary.onClick}
            className={`btn-action btn-gold ${primary.pulse ? 'animate-pulse-gold' : ''} ${primary.disabled ? 'opacity-50 cursor-default' : 'cursor-pointer'}`}
          >
            {primary.icon}
            {primary.label}
          </button>
        </div>
      </div>

      {/* Quick-access sheets */}
      <BottomSheet open={sheet === 'scores'} onClose={() => setSheet(null)} title="Standings" subtitle={`Round ${rs.roundNumber} · highest total wins`} icon={<Trophy className="w-5 h-5 text-gold-700" />}>
        <ScoreboardPanel
          players={players}
          roundHistory={room.roundHistory || []}
          currentViewerId={room.viewerId}
          currentRoundScores={rs?.roundScores}
          currentRoundNumber={rs?.roundNumber}
          customRoles={customRoles}
          rolePoints={rolePoints}
        />
      </BottomSheet>

      <BottomSheet open={sheet === 'feed'} onClose={() => setSheet(null)} title="Durbar Activity" subtitle="This round, newest first" icon={<MessageSquare className="w-5 h-5 text-gold-700" />}>
        <div className="space-y-2">
          {[...(rs.events || [])].reverse().map((evt) => (
            <div key={evt.id} className={`p-2.5 rounded-md text-[13px] leading-relaxed border ${FEED_TONES[evt.type] || FEED_TONES.system}`}>
              {evt.text}
            </div>
          ))}
          {(rs.events || []).length === 0 && (
            <p className="text-sm text-ink-muted text-center py-6">The court is quiet. Your first move will show here.</p>
          )}
        </div>
      </BottomSheet>

      <BottomSheet open={sheet === 'voice'} onClose={() => setSheet(null)} title="Voice Chat" subtitle="Talk with the court" icon={<Mic className="w-5 h-5 text-gold-700" />}>
        <VoicePanel voice={voice} onEnable={enableVoice} onDisable={disableVoice} onToggleMic={toggleVoiceMic} onToggleSpeaker={toggleVoiceSpeaker} onVolume={changeVoiceVolume} />
      </BottomSheet>

      <BottomSheet open={sheet === 'chit'} onClose={() => setSheet(null)} title="Your Secret Chit" subtitle="Keep your face straight" icon={<Sparkles className="w-5 h-5 text-gold-700" />}>
        <div className="flex flex-col items-center gap-3">
          <RoleCard role={rs.myRole} revealed hiddenLabel="Secret Chit" customRoles={customRoles} rolePoints={rolePoints} />
          <div className="text-center space-y-1">
            <p className="font-display t-card font-bold text-ink flex items-center justify-center gap-2">
              <span>{rs.myRoleMeta?.name || 'Player'}</span>
              <span className="font-ml text-base text-gold-700">{rs.myRoleMeta?.malayalam}</span>
            </p>
            <p className="text-[13px] text-ink-soft leading-relaxed max-w-sm">{rs.myRoleMeta?.description}</p>
            <p className="text-[11px] xs:text-[12px] font-bold uppercase tracking-[0.12em] text-gold-700">
              {roleUiFor(rs.myRole, customRoles, rolePoints)?.pointsLabel}
            </p>
          </div>
          <button type="button" onClick={() => setSheet(null)} className="btn-paper inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg text-sm cursor-pointer">
            <X className="w-4 h-4" /> Close
          </button>
        </div>
      </BottomSheet>

      <ConfirmDialog
        open={confirmPick}
        tone="amber"
        busy={submitting}
        title={`Search ${pickedTarget?.name || 'this chit'}?`}
        description={
          rs.phase === GAME_PHASES.POLICE_IDENTIFY
            ? 'This is the final call: name them as the Kallan and you bank the Police value; name anyone else and nobody is paid — the thief never scores either way. Either way the round ends there, with no second search and no chit exchanged.'
            : `If this is not the ${targetMeta?.name || 'rank'}, your chit and theirs are simply exchanged — they take the turn and hunt the same ${targetMeta?.name || 'rank'}. No points move.`
        }
        confirmLabel={`Name as ${targetMeta?.name || 'the rank'}`}
        cancelLabel="Not yet"
        onConfirm={confirmSearch}
        onCancel={() => setConfirmPick(false)}
      >
        {pickedTarget && (
          <div className="panel-inset flex items-center gap-3 p-3">
            <AvatarBadge avatar={pickedTarget.avatar} size="md" isBot={pickedTarget.isBot} />
            <div className="min-w-0">
              <p className="font-bold text-ink text-sm truncate">{pickedTarget.name}</p>
              <p className="text-[11px] text-ink-muted">{pickedTarget.id === room.viewerId ? 'You' : 'Royal court member'}</p>
            </div>
          </div>
        )}
      </ConfirmDialog>

      {pickFx && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-4">
          <div className={`absolute inset-0 animate-fx-fade ${pickFx.correct ? 'bg-forest-500/22' : 'bg-burgundy-600/22'}`} />
          <div className={`panel-felt relative w-full max-w-sm rounded-2xl xs:rounded-3xl border-2 px-5 xs:px-8 py-5 xs:py-6 text-center shadow-lift animate-identify-pop ${pickFx.correct ? 'bg-forest-700/97 border-gold-500/70' : 'bg-burgundy-800/97 border-burgundy-300/55'}`}>
            {pickFx.correct ? (
              <ShieldCheck className="w-11 h-11 mx-auto mb-3 text-gold-300" />
            ) : (
              <ShieldAlert className="w-11 h-11 mx-auto mb-3 text-burgundy-200" />
            )}
            <p className={`font-display text-xl sm:text-2xl font-black tracking-wide ${pickFx.correct ? 'text-gold-200' : 'text-burgundy-100'}`}>
              {pickFx.endsRound
                ? pickFx.correct ? 'POLICE CAUGHT KALLAN!' : 'FINAL CALL MISSED!'
                : pickFx.correct ? 'RANK FOUND!' : 'WRONG CHIT!'}
            </p>
            <p className="text-[13px] sm:text-sm text-ivory-200 mt-1.5 mx-auto">
              {pickFx.correct ? (
                <>
                  {pickFx.endsRound
                    ? `${fxPicked?.name || 'That player'} was the Kallan`
                    : `${fxPicked?.name || 'That player'} held the ${pickFx.foundRoleMeta?.name || pickFx.foundRole}`}
                  {pickFx.award
                    ? pickFx.endsRound
                      ? ` — ${fxChooser?.name || 'The Police'} bank ${pickFx.award.amount} pts!`
                      : ` — ${fxChooser?.name || 'The hunter'} banks ${pickFx.award.amount} pts!`
                    : '.'}
                </>
              ) : (
                <>
                  {fxPicked?.name || 'That player'} is not the {pickFx.targetRoleMeta?.name || 'rank'}
                  {pickFx.endsRound
                    ? ' — the round ends here, and no reward is owed.'
                    : pickFx.nextChooserName
                      ? ` — the two chits swapped and ${pickFx.nextChooserName} takes the turn.`
                      : ' — the two chits changed hands.'}
                </>
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
