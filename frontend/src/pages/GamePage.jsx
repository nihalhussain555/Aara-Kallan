import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Headphones,
  VolumeX,
  Siren,
  Sparkles,
  Bot,
  X,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import RoleCard, { RoleIllustration } from '../components/RoleCard';
import ScratchCard from '../components/ScratchCard';
import ScoreboardPanel from '../components/ScoreboardPanel';
import ConfirmDialog from '../components/ConfirmDialog';
import VoicePanel from '../components/VoicePanel';
import useVoiceChat from '../hooks/useVoiceChat';
import {
  CARD_SWAP_LIMITS,
  DEFAULT_ROLE_POINTS,
  GAME_PHASES,
  PHASE_LABELS,
  ROLES,
  roleUiFor,
  SCRATCH_REVEAL_AT,
  TIMER_WARNING_SECONDS,
} from '../utils/constants';
import {
  ALERT_WINDOW_SECONDS,
  alertStartSeconds,
  getAlertSeconds,
} from '../utils/alertSettings';
import { clearSession, emitAsync, getSocket } from '../utils/socket';
import { formatClock, remainingSeconds, serverNow } from '../utils/serverClock';
import { soundFx } from '../utils/sound';

/** How long the engine freezes a rung after a pick, so one search animates at a time. */
const PICK_LOCK_MS = 1400;
const SWAP_FX_MS = 1500;
const RESULT_FX_MS = 2200;

const FEED_TONES = {
  caught: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200',
  escaped: 'bg-rose-500/10 border-rose-500/30 text-rose-200',
  found: 'bg-emerald-500/10 border-emerald-400/30 text-emerald-100',
  search: 'bg-rose-500/10 border-rose-500/25 text-rose-100',
  turn: 'bg-amber-400/10 border-amber-400/30 text-amber-100',
  police: 'bg-cyan-500/10 border-cyan-400/30 text-cyan-100',
  raja: 'bg-amber-400/10 border-amber-400/30 text-amber-200',
  quip: 'bg-indigo-500/10 border-indigo-400/25 text-indigo-200 italic',
  system: 'bg-white/[0.02] border-white/5 text-slate-300',
};

export default function GamePage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [confirmPick, setConfirmPick] = useState(false);
  const [lockMsLeft, setLockMsLeft] = useState(0);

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

  const rs = room?.roundState;
  const players = room?.players || [];
  // The host's custom roles for this room: names, colours and points for any dealt
  // custom role id. Empty list means the traditional four-rung court.
  const customRoles = room?.customRoles || [];
  const rolePoints = room?.settings?.rolePoints || DEFAULT_ROLE_POINTS;
  const cardSwaps = room?.settings?.cardSwaps ?? CARD_SWAP_LIMITS.default;
  const me = players.find((p) => p.id === room?.viewerId);
  const isHost = room?.hostId === room?.viewerId;
  const warningSeconds = room?.timerWarningSeconds ?? TIMER_WARNING_SECONDS;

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
  // local clock offset learned from every room_state / time_sync push.
  useEffect(() => {
    if (!rs?.phaseDeadline) {
      setSecondsLeft(0);
      return undefined;
    }
    const update = () => setSecondsLeft(remainingSeconds(rs.phaseDeadline));
    update();
    const id = setInterval(update, 200);
    return () => clearInterval(id);
  }, [rs?.phaseDeadline, rs?.phase, rs?.roundNumber]);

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

    const remaining = remainingSeconds(rs.phaseDeadline);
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

    const urgent = remaining <= 5;
    soundFx.alertTick(urgent);
    showToast(
      remaining === 1 ? '1 second remaining!' : `${remaining} seconds remaining!`,
      urgent ? 'error' : 'warning'
    );
  }, [secondsLeft, rs?.phaseDeadline, rs?.phase, rs?.roundNumber, rs?.phaseStartedAt, showToast]);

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
      soundFx.cardFlip();
    }

    if (prevPhaseRef.current !== rs.phase) {
      prevPhaseRef.current = rs.phase;
      setSelectedTargetId(null);
      setConfirmPick(false);
      setPickFx(null);

      if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
        soundFx.rajaHorn();
      } else if (rs.phase === GAME_PHASES.POLICE_IDENTIFY) {
        soundFx.identifyTurn();
      } else if (rs.phase === GAME_PHASES.REVEAL_ROLES) {
        if (caughtThisRound) {
          soundFx.caughtFanfare();
          confetti({ particleCount: 75, spread: 65, origin: { y: 0.6 } });
        } else {
          soundFx.escapedSting();
        }
      }
    }

    // A hand-off to the next rung clears the previous chooser's thinking badge.
    const rung = `${rs.roundNumber}-${d?.stepIndex}`;
    if (prevRungRef.current !== rung) {
      prevRungRef.current = rung;
      setAiFx(null);
      setSelectedTargetId(null);
    }
  }, [rs?.phase, rs?.roundNumber, d?.stepIndex, caughtThisRound]);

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
        award: data?.award || null,
        kallanAward: data?.kallanAward || null,
        endsRound: Boolean(data?.endsRound),
      });
      if (data?.correct) soundFx.identifyCorrect();
      else soundFx.identifyWrong();
      clearTimeout(pickFxTimerRef.current);
      pickFxTimerRef.current = setTimeout(() => setPickFx(null), RESULT_FX_MS);
    };
    const onCardSwapped = (data) => {
      const seats = (data?.swaps || []).flatMap((s) => [s.fromPlayerId, s.toPlayerId]);
      if (seats.length === 0) return;
      setSwapFx({ seats: [...new Set(seats)], stepIndex: data?.stepIndex ?? null });
      soundFx.cardFlip();
      clearTimeout(swapFxTimerRef.current);
      swapFxTimerRef.current = setTimeout(() => setSwapFx(null), SWAP_FX_MS);
    };

    socket.on('chooser_changed', onChooserChanged);
    socket.on('ai_turn_started', onAiTurn);
    socket.on('selection_result', onSelectionResult);
    socket.on('card_swapped', onCardSwapped);
    return () => {
      socket.off('chooser_changed', onChooserChanged);
      socket.off('ai_turn_started', onAiTurn);
      socket.off('selection_result', onSelectionResult);
      socket.off('card_swapped', onCardSwapped);
      clearTimeout(pickFxTimerRef.current);
      clearTimeout(swapFxTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (rs?.policeClue) soundFx.cluePing();
  }, [rs?.policeClue?.message]);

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
            ? 'The court reacts — two chits may be changing hands.'
            : chooser?.isBot
            ? 'The AI is weighing the sealed chits...'
            : `Waiting for ${chooser?.name || 'the chooser'} to turn over a chit...`,
        };
      }
      case GAME_PHASES.REVEAL_ROLES:
        return {
          title: caughtThisRound ? 'Kallan Caught!' : 'The Kallan Escaped!',
          subtitle: 'Flipping every sealed chit across the table...',
        };
      case GAME_PHASES.ROUND_RESULTS:
        return {
          title: `Round ${rs.roundNumber} Complete`,
          subtitle: caughtThisRound
            ? 'Justice prevailed in the royal Durbar — the ladder ran to the end!'
            : rs.discovery?.complete
            ? 'The thief was never named before the clock ran out!'
            : `The hunt stalled at the ${roleUiFor(d?.targetRole, customRoles, rolePoints)?.name || 'next rank'}.`,
        };
      default:
        return { title: 'Match Complete', subtitle: 'Proceeding to final podium...' };
    }
  }, [rs, players, room?.viewerId, d?.targetRole, chooser, iAmChooser, chooserMeta, targetMeta, gridFrozen, customRoles, rolePoints]);

  if (!room || !rs) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400 mx-auto" />
        <p className="text-slate-300 text-sm">Loading the royal Durbar...</p>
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

  function seatState(p) {
    const isChooser = p.id === d?.chooserId;
    const found = revealedIds.includes(p.id);
    const searched = triedIds.includes(p.id);
    const eligible = iAmChooser && !gridFrozen && candidateIds.includes(p.id);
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
    if (!selectedTargetId) {
      showToast('Select the sealed chit you want to search first.', 'info');
      return;
    }
    if (gridFrozen) {
      showToast('The court is still reacting to your last search.', 'info');
      return;
    }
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
    const hunted = roleUiFor(res.foundRole, customRoles, rolePoints)?.name || res.foundRole;
    if (res.correct) {
      showToast(
        `Found the ${hunted}!${res.award ? ` +${res.award.amount} pts.` : ''}`,
        'success'
      );
    } else {
      showToast(
        res.swaps?.length
          ? `Not the ${hunted} — ${res.swaps.length} chit${
              res.swaps.length === 1 ? '' : 's'
            } changed hands!`
          : `Not the ${hunted}. Try another sealed chit.`,
        'info'
      );
    }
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

  const timerTone =
    secondsLeft <= 5
      ? 'bg-rose-500/25 border-rose-400/70 text-rose-100 animate-timer-alarm'
      : secondsLeft <= warningSeconds
      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 animate-pulse'
      : 'bg-slate-950/80 border-amber-400/30 text-amber-300';

  return (
    <div className="max-w-7xl mx-auto px-3 xs:px-4 sm:px-6 py-3 xs:py-4 sm:py-6 space-y-4 xs:space-y-5 sm:space-y-6">
      {/* Compact bar pinned under the header: on a phone the round, the live
          countdown and the mic stay reachable while the court is scrolled. */}
      {rs.phaseDeadline && (
        <div className="lg:hidden sticky top-[var(--nav-h)] z-30 -mx-3 xs:-mx-4 px-3 xs:px-4 py-2 border-b border-amber-400/20 bg-[#060a16]/95 backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 rounded-lg bg-amber-400/15 border border-amber-400/40 font-display text-[11px] font-extrabold tracking-widest text-amber-300 whitespace-nowrap shrink-0">
              R{rs.roundNumber}/{room.settings.totalRounds}
            </span>
            <span className="flex-1 min-w-0 text-[13px] font-semibold text-slate-300 truncate">
              {PHASE_LABELS[rs.phase] || 'Royal Durbar'}
            </span>
            <span
              title={`${PHASE_LABELS[rs.phase] || 'Phase'} countdown`}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-display font-bold t-timer tabular-nums shrink-0 ${timerTone}`}
            >
              <Clock className="w-4 h-4" />
              <span>{formatClock(secondsLeft)}</span>
            </span>
            {voice.joined && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleVoiceMic}
                  aria-label={voice.micMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-pressed={!voice.micMuted}
                  className={`w-11 h-11 rounded-xl border grid place-items-center transition ${
                    voice.micMuted
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                      : 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {voice.micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={toggleVoiceSpeaker}
                  aria-label={voice.speakerMuted ? 'Unmute speakers' : 'Mute speakers'}
                  aria-pressed={!voice.speakerMuted}
                  className={`w-11 h-11 rounded-xl border grid place-items-center transition ${
                    voice.speakerMuted
                      ? 'bg-white/5 border-white/15 text-slate-200'
                      : 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                  }`}
                >
                  {voice.speakerMuted ? (
                    <VolumeX className="w-5 h-5" />
                  ) : (
                    <Headphones className="w-5 h-5" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Status Bar */}
      <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-3.5 xs:p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 w-full">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-xl bg-amber-400/15 border border-amber-400/40 font-display text-[11px] xs:text-xs font-extrabold tracking-widest text-amber-300 whitespace-nowrap">
              Round {rs.roundNumber} of {room.settings.totalRounds}
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] xs:text-xs text-slate-300 font-semibold whitespace-nowrap">
              {room.mode === 'ai'
                ? `AI (${(room.difficulty || 'medium').toUpperCase()})`
                : `Room ${room.code}`}
            </span>
          </div>
          <div className="w-full min-w-0">
            <h1 className="font-display t-phase font-bold text-white">{phaseBanner.title}</h1>
            <p className="text-xs xs:text-sm text-slate-400">{phaseBanner.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 xs:gap-3 w-full lg:w-auto justify-between lg:justify-end">
          {rs.phaseDeadline && (
            <div
              title={`${PHASE_LABELS[rs.phase] || 'Phase'} countdown`}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-display font-bold t-timer tabular-nums ${timerTone}`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatClock(secondsLeft)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLeaveMatch}
            className="px-3 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-rose-200 hover:border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {/* The ladder itself: which rung was found, which is being hunted, which is still sealed. */}
      {ladder.length > 0 && (
        <div className="rounded-2xl bg-[#0b1224]/80 border border-white/10 p-3 xs:p-3.5 overflow-x-auto">
          <div className="flex items-center gap-1.5 xs:gap-2 min-w-max">
            {ladder.map((roleId, index) => {
              const ui = roleUiFor(roleId, customRoles, rolePoints);
              const holder = players.find((p) => p.role === roleId) || null;
              const found = index < (d?.stepIndex || 0);
              const hunting = index === d?.stepIndex && isSearching;
              return (
                <React.Fragment key={`${roleId}-${index}`}>
                  {index > 0 && (
                    <ArrowRight className="w-3 h-3 text-slate-600 shrink-0" aria-hidden="true" />
                  )}
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] xs:text-xs font-bold whitespace-nowrap transition ${
                      hunting
                        ? 'bg-amber-400/20 border-amber-400/60 text-amber-100 animate-pulse-gold'
                        : found
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : 'bg-white/[0.03] border-white/10 text-slate-400'
                    }`}
                  >
                    <RoleIllustration
                      role={roleId}
                      customRoles={customRoles}
                      className="w-4 h-4 shrink-0"
                    />
                    <span>{ui?.name || roleId}</span>
                    {found && holder && (
                      <span className="text-[10px] font-semibold text-emerald-300/90">
                        · {holder.name}
                      </span>
                    )}
                    {hunting && <Search className="w-3 h-3" />}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Center Arena */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          {/* Mobile keeps the mic controls within reach at the top of the screen. */}
          <div className={`lg:hidden ${dealPhase ? 'order-3' : ''}`}>
            <VoicePanel
              voice={voice}
              onEnable={enableVoice}
              onDisable={disableVoice}
              onToggleMic={toggleVoiceMic}
              onToggleSpeaker={toggleVoiceSpeaker}
              onVolume={changeVoiceVolume}
            />
          </div>

          {/* Police Patrol Warrant on the final rung */}
          {clue && (
            <div
              className={`rounded-2xl p-3.5 sm:p-4 border flex items-start sm:items-center gap-2.5 sm:gap-3 animate-reveal-pop ${
                clue.type === 'WARRANT'
                  ? 'bg-amber-500/10 border-amber-400/50 text-amber-100'
                  : 'bg-cyan-500/10 border-cyan-400/40 text-cyan-100'
              }`}
            >
              <Search className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="text-[13px] sm:text-sm font-semibold leading-snug">{clue.message}</div>
            </div>
          )}

          {/* Players Court Table */}
          <div
            className={`rounded-2xl xs:rounded-3xl bg-gradient-to-b from-[#0d162c]/95 to-[#070c18]/95 kasavu-border p-3 xs:p-4 sm:p-6 ${
              dealPhase ? 'order-4' : ''
            }`}
          >
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between mb-3 sm:mb-4">
              <h2 className="font-display text-[13px] sm:text-sm font-bold uppercase tracking-widest text-amber-300">
                The Royal Court ({players.length} Players)
              </h2>
              {iAmChooser && !gridFrozen && (
                <span className="text-[11px] sm:text-xs px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/30 animate-pulse">
                  Tap a sealed chit to search it
                </span>
              )}
              {iAmChooser && gridFrozen && (
                <span className="text-[11px] sm:text-xs px-2.5 py-1 rounded-full bg-cyan-400/10 text-cyan-200 border border-cyan-400/30 flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5 animate-spin" />
                  The court reacts...
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 gap-2.5 xs:gap-3 sm:gap-3.5">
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
                const roleMeta = visibleRole
                  ? roleUiFor(visibleRole, customRoles, rolePoints)
                  : null;
                const card = rs.cards?.find((c) => c.holderId === p.id) || null;

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!eligible}
                    onClick={() => eligible && setSelectedTargetId(p.id)}
                    aria-pressed={selected}
                    className={`relative text-left rounded-xl xs:rounded-2xl p-2.5 xs:p-3 border transition-all flex flex-col justify-between gap-2 min-h-[150px] sm:min-h-[168px] overflow-hidden ${
                      swapping ? 'animate-swap-slide' : ''
                      } ${
                      selected
                        ? 'bg-amber-400/20 border-amber-400 ring-2 ring-amber-400/60 scale-[1.02] cursor-pointer'
                        : beingSearched
                        ? 'animate-search-pulse bg-rose-950/40 border-rose-400/70'
                        : eligible
                        ? 'bg-[#101a35] border-amber-400/35 hover:border-amber-300 hover:bg-[#152244] cursor-pointer'
                        : found
                        ? 'bg-emerald-500/10 border-emerald-400/40'
                        : isRaja && !isRevealedPhase
                        ? 'bg-amber-500/10 border-amber-400/50'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-1.5 xs:gap-2">
                      <span
                        className={`relative rounded-2xl ${
                          p.voiceEnabled && voice.speaking?.[p.id] ? 'animate-voice-speaking' : ''
                        }`}
                      >
                        <AvatarBadge avatar={p.avatar} size="sm" isBot={p.isBot} />
                        {!p.isBot && p.voiceEnabled && (
                          <span
                            title={p.micMuted ? 'Microphone muted' : 'Microphone live'}
                            className={`absolute -bottom-1.5 -left-1.5 w-4.5 h-4.5 p-0.5 rounded-md border grid place-items-center ${
                              p.micMuted
                                ? 'bg-slate-900 border-white/15 text-slate-500'
                                : 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                            }`}
                          >
                            {p.micMuted ? (
                              <MicOff className="w-3 h-3" />
                            ) : (
                              <Mic className="w-3 h-3" />
                            )}
                          </span>
                        )}
                      </span>
                      <div className="flex flex-col items-end gap-1 min-w-0">
                        <span className="font-display text-[11px] xs:text-xs font-bold text-amber-300 whitespace-nowrap">
                          {p.score ?? 0} pts
                        </span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 font-bold whitespace-nowrap">
                            YOU
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Player Name */}
                    <div className="min-w-0">
                      <p className="font-bold text-white text-[13px] xs:text-sm truncate flex items-center gap-1">
                        {isRaja && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        <span className="truncate">{p.name}</span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                        {p.isBot ? (
                          <>
                            <Bot className="w-3 h-3" /> AI · {p.personality}
                          </>
                        ) : p.connected ? (
                          'Online'
                        ) : (
                          <span className="text-rose-300 font-semibold">Reconnecting...</span>
                        )}
                      </p>
                    </div>

                    {/* Chit / Status Pill */}
                    <div className="space-y-1.5 min-w-0">
                      {roleMeta ? (
                        <div
                          className={`flex items-center gap-1.5 px-1.5 xs:px-2 py-1 rounded-xl border text-[11px] xs:text-xs font-bold animate-reveal-pop ${roleMeta.badge}`}
                        >
                          <RoleIllustration
                            role={visibleRole}
                            customRoles={customRoles}
                            className="w-5 h-5 shrink-0"
                          />
                          <span className="truncate">{roleMeta.name}</span>
                        </div>
                      ) : isRaja ? (
                        <div className="px-1.5 xs:px-2 py-1 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[10px] xs:text-[11px] font-bold text-center">
                          The Raja
                        </div>
                      ) : (
                        <div
                          className={`px-1.5 xs:px-2 py-1 rounded-xl border text-[10px] xs:text-[11px] text-center ${
                            eligible
                              ? 'bg-amber-400/10 border-amber-400/35 text-amber-100 font-semibold'
                              : 'bg-slate-900/90 border-white/10 text-slate-400'
                          }`}
                        >
                          {isMe
                            ? 'Your Chit'
                            : searched
                            ? 'Already Searched'
                            : eligible
                            ? 'Sealed — Searchable'
                            : 'Identity Hidden'}
                          {/* The chit tag is the server's own card id + seat, so a swap is
                              visibly a different card moving, not a repaint. */}
                          {card && (
                            <span className="block text-[9px] font-mono text-slate-500 truncate">
                              Seat #{card.position + 1} · chit {card.id.slice(-4)}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Live markers */}
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {isChooser && !found && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-400/50 text-amber-100 text-[10px] font-bold flex items-center gap-1">
                            <Search className="w-3 h-3" /> Searching
                          </span>
                        )}
                        {thinking && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-100 text-[10px] font-bold flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" /> Thinking
                          </span>
                        )}
                        {isWarrant && !isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                            Warrant
                          </span>
                        )}
                        {selected && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-amber-400/30 border border-amber-300/60 text-amber-50 text-[10px] font-bold">
                            Selected
                          </span>
                        )}
                        {swapping && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 text-[10px] font-bold">
                            Chit Moved
                          </span>
                        )}
                        {isSearching && !isChooser && p.hasActed && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                            Alibi Set
                          </span>
                        )}
                        {roundScoreEntry && isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 text-[10px] font-bold">
                            +{roundScoreEntry.totalPoints}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Your Secret Card + Interactive Action Console */}
          <div
            className={`rounded-2xl xs:rounded-3xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 sm:gap-6 items-center ${
              dealPhase ? 'order-1' : ''
            }`}
          >
            <div className="md:col-span-5 flex flex-col items-center gap-2">
              {dealPhase ? (
                <ScratchCard
                  key={`chit-${rs.roundNumber}`}
                  role={rs.myRole}
                  revealAt={SCRATCH_REVEAL_AT}
                  initialRevealed={rs.myRoleRevealed}
                  onRevealed={handleRoleRevealed}
                  customRoles={customRoles}
                  rolePoints={rolePoints}
                />
              ) : (
                <RoleCard
                  role={rs.myRole}
                  revealed
                  hiddenLabel="Secret Chit"
                  customRoles={customRoles}
                  rolePoints={rolePoints}
                />
              )}
              {dealPhase && (
                <p className="text-[11px] uppercase tracking-[0.18em] font-bold text-slate-400">
                  {rs.roleRevealCount || 0} / {rs.roleRevealRequired || players.length} chits opened
                </p>
              )}
            </div>

            <div className="md:col-span-7 space-y-4 min-w-0">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                  {dealPhase && !rs.myRoleRevealed ? 'Your Role' : 'Your Role & Action'}
                </span>
                <h3 className="font-display t-card font-bold text-white flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {dealPhase && !rs.myRoleRevealed ? (
                    <span className="font-ml text-lg text-amber-200/80">മുദ്രയിലുള്ള ചീത്ത്</span>
                  ) : (
                    <>
                      <span>{rs.myRoleMeta?.name || 'Player'}</span>
                      <span className="font-ml text-base text-amber-300">
                        {rs.myRoleMeta?.malayalam}
                      </span>
                    </>
                  )}
                </h3>
                <p className="text-[13px] sm:text-sm text-slate-300 leading-relaxed">
                  {dealPhase && !rs.myRoleRevealed
                    ? customRoles.length > 0
                      ? 'Sealed under silver foil. Scratch the card above — this Durbar also deals the host’s custom roles.'
                      : 'Sealed under silver foil. Scratch the card above to find out whether you are the Raja, Rani, Mantri, Police, Kallan or a plain Praja.'
                    : rs.myRoleMeta?.description}
                </p>
              </div>

              {/* Phase Action Buttons */}
              {rs.phase === GAME_PHASES.RAJA_REVEAL && rs.rajaId === room.viewerId && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRajaSummon}
                  className="btn-action bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110 transition animate-pulse-gold cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  Summon Court & Hunt the Rani
                </button>
              )}

              {isSearching && iAmChooser && (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={!selectedTargetId || submitting || gridFrozen}
                    onClick={handleOpenSearch}
                    className="btn-action bg-gradient-to-r from-cyan-400 via-teal-400 to-cyan-300 text-slate-950 hover:brightness-110 disabled:opacity-45 transition shadow-lg shadow-cyan-500/20 cursor-pointer"
                  >
                    {rs.phase === GAME_PHASES.POLICE_IDENTIFY ? (
                      <Siren className="w-4 h-4" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    {selectedTargetId
                      ? `Search ${pickedTarget?.name || 'this chit'} for the ${targetMeta?.name || 'rank'}`
                      : 'Select a Sealed Chit Above'}
                  </button>
                  <p className="text-[11px] text-slate-400 text-center">
                    {candidateIds.length} chit{candidateIds.length === 1 ? '' : 's'} left to search ·
                    a wrong pick shuffles {cardSwaps} chit{cardSwaps === 1 ? '' : 's'} and costs you
                    nothing but time.
                  </p>
                </div>
              )}

              {isSearching && !iAmChooser && (
                <div className="space-y-2.5">
                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs text-center space-y-1">
                    {gridFrozen ? (
                      <p className="flex items-center justify-center gap-2 font-semibold text-cyan-200">
                        <ArrowLeftRight className="w-4 h-4 animate-spin" />
                        Wrong chit — sealed cards are changing hands.
                      </p>
                    ) : chooser?.isBot ? (
                      <p className="flex items-center justify-center gap-2 font-semibold text-indigo-200">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {chooser.name} is searching for the {targetMeta?.name || 'rank'}...
                      </p>
                    ) : (
                      <p>
                        {chooser?.name || 'The chooser'} holds the search for the{' '}
                        {targetMeta?.name || 'next rank'}. Hold your alibi and watch the chits.
                      </p>
                    )}
                  </div>

                  {rs.rajaId !== room.viewerId && !me?.hasActed && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleDeclareAlibi}
                      className="btn-action bg-white/10 border border-amber-400/35 text-amber-200 hover:bg-white/15 transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Hold Poker Face / Declare Alibi
                    </button>
                  )}
                  {me?.hasActed && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs font-semibold text-center">
                      Alibi locked in!
                    </div>
                  )}
                </div>
              )}

              {rs.phase === GAME_PHASES.ROUND_RESULTS && (
                <div className="space-y-3 pt-2 border-t border-white/10">
                  <div
                    className={`p-3.5 rounded-xl border text-sm font-bold ${
                      caughtThisRound
                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                    }`}
                  >
                    {caughtThisRound
                      ? `Round ${rs.roundNumber}: the ladder ran to the bottom and the Kallan was caught!`
                      : `Round ${rs.roundNumber}: the ${
                          roleUiFor(d?.targetRole, customRoles, rolePoints)?.name || 'hunter'
                        } never found the Kallan in time.`}
                  </div>

                  {rs.roundNumber < room.settings.totalRounds && (
                    <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-200 text-xs font-semibold text-center">
                      Round {rs.roundNumber + 1} of {room.settings.totalRounds} starting
                      automatically in {secondsLeft}s...
                    </div>
                  )}

                  {isHost ? (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleNextRound}
                      className="btn-action bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110 transition cursor-pointer"
                    >
                      {rs.roundNumber >= room.settings.totalRounds
                        ? 'View Final Match Results'
                        : `Start Round ${rs.roundNumber + 1} Now`}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <p className="text-xs text-slate-400 text-center">
                      Preparing Round {rs.roundNumber + 1} of {room.settings.totalRounds}...
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* The audit trail of this round's hunt */}
          {(d?.selectionHistory?.length > 0 || isRevealedPhase) && (
            <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 space-y-3">
              <h3 className="font-display text-[13px] xs:text-sm font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                Rank Hunt — Round {rs.roundNumber}
              </h3>
              <div className="space-y-2">
                {(d?.selectionHistory || []).map((step, i) => {
                  const by = players.find((p) => p.id === step.chooserId);
                  const whom = players.find((p) => p.id === step.targetId);
                  const hunted = roleUiFor(step.role, customRoles, rolePoints);
                  return (
                    <div
                      key={`${step.stepIndex}-${step.at}-${i}`}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-[12px]"
                    >
                      <span className="min-w-0 truncate text-slate-300">
                        <span className="font-bold text-white">{by?.name || 'Court'}</span>{' '}
                        searched{' '}
                        <span className="font-bold text-white">{whom?.name || 'a seat'}</span>{' '}
                        for the {hunted?.name || step.role}
                      </span>
                      <span
                        className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          step.correct
                            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                            : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                        }`}
                      >
                        {step.correct ? 'FOUND' : `MISS · ${step.swaps?.length || 0} swap`}
                      </span>
                    </div>
                  );
                })}
                {(d?.selectionHistory || []).length === 0 && (
                  <p className="text-xs text-slate-500">No chit has been turned over yet.</p>
                )}
              </div>
            </div>
          )}

          {/* Detailed Round Score Breakdown during ROUND_RESULTS */}
          {rs.phase === GAME_PHASES.ROUND_RESULTS && rs.roundScores && (
            <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 space-y-3 animate-reveal-pop">
              <h3 className="font-display text-[13px] xs:text-sm font-bold uppercase tracking-wider text-amber-300">
                Round {rs.roundNumber} Score Breakdown
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {players.map((p) => {
                  const entry = rs.roundScores[p.id];
                  if (!entry) return null;
                  const roleUi = roleUiFor(entry.role, customRoles, rolePoints);
                  return (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-white text-[13px] xs:text-sm truncate max-w-[45%]">
                            {p.name}
                          </span>
                          <span
                            className={`text-[10px] xs:text-[11px] px-2 py-0.5 rounded-full border font-bold whitespace-nowrap ${roleUi.badge}`}
                          >
                            {roleUi.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 xs:truncate mt-0.5 leading-snug">
                          {entry.reason}
                        </p>
                      </div>
                      <span className="font-display font-bold text-amber-300 text-sm shrink-0">
                        +{entry.totalPoints}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Voice + Scoreboard + Court Feed */}
        <div className="lg:col-span-4 space-y-5">
          <div className="hidden lg:block">
            <VoicePanel
              voice={voice}
              onEnable={enableVoice}
              onDisable={disableVoice}
              onToggleMic={toggleVoiceMic}
              onToggleSpeaker={toggleVoiceSpeaker}
              onVolume={changeVoiceVolume}
            />
          </div>

          <ScoreboardPanel
            players={players}
            roundHistory={room.roundHistory || []}
            currentViewerId={room.viewerId}
          />

          <div className="rounded-2xl bg-[#0a1020]/90 kasavu-border p-4 space-y-3">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              Durbar Feed
            </h3>
            <div className="space-y-2 max-h-64 xs:max-h-72 lg:max-h-56 overflow-y-auto overscroll-contain pr-1">
              {[...(rs.events || [])].reverse().map((evt) => (
                <div
                  key={evt.id}
                  className={`p-2.5 rounded-xl text-xs leading-relaxed border ${
                    FEED_TONES[evt.type] || FEED_TONES.system
                  }`}
                >
                  {evt.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmPick}
        tone="cyan"
        busy={submitting}
        title={`Search ${pickedTarget?.name || 'this chit'}?`}
        description={
          rs.phase === GAME_PHASES.POLICE_IDENTIFY
            ? 'This names them as the Kallan. A wrong call pays the thief their escape prize and the hunt continues — but the chit you searched can never be searched again.'
            : `If this is not the ${targetMeta?.name || 'rank'}, the chit is locked out for this rung and ${cardSwaps} sealed card${cardSwaps === 1 ? '' : 's'} change hands.`
        }
        confirmLabel={`Name as ${targetMeta?.name || 'the rank'}`}
        cancelLabel="Not yet"
        onConfirm={confirmSearch}
        onCancel={() => setConfirmPick(false)}
      >
        {pickedTarget && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/40">
            <AvatarBadge avatar={pickedTarget.avatar} size="md" isBot={pickedTarget.isBot} />
            <div className="min-w-0">
              <p className="font-bold text-white text-sm truncate">{pickedTarget.name}</p>
              <p className="text-[11px] text-slate-400">
                {pickedTarget.id === room.viewerId ? 'You' : 'Royal court member'}
              </p>
            </div>
          </div>
        )}
      </ConfirmDialog>

      {pickFx && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-4">
          <div
            className={`absolute inset-0 animate-fx-fade ${
              pickFx.correct ? 'bg-emerald-500/15' : 'bg-rose-500/15'
            }`}
          />
          <div
            className={`relative w-full max-w-sm rounded-2xl xs:rounded-3xl border-2 px-5 xs:px-8 py-5 xs:py-6 text-center backdrop-blur-md shadow-2xl animate-identify-pop ${
              pickFx.correct
                ? 'bg-emerald-950/90 border-emerald-400/70'
                : 'bg-rose-950/90 border-rose-400/70'
            }`}
          >
            {pickFx.correct ? (
              <ShieldCheck className="w-11 h-11 mx-auto mb-3 text-emerald-300" />
            ) : (
              <ShieldAlert className="w-11 h-11 mx-auto mb-3 text-rose-300" />
            )}
            <p
              className={`font-display text-xl sm:text-2xl font-black tracking-wide ${
                pickFx.correct ? 'text-emerald-200' : 'text-rose-200'
              }`}
            >
              {pickFx.correct ? 'RANK FOUND!' : 'WRONG CHIT!'}
            </p>
            <p className="text-[13px] sm:text-sm text-slate-200 mt-1.5 mx-auto">
              {pickFx.correct ? (
                <>
                  {fxPicked?.name || 'That player'} is the{' '}
                  {pickFx.foundRoleMeta?.name || pickFx.foundRole}
                  {pickFx.award
                    ? ` — ${fxChooser?.name || 'The hunter'} banks ${pickFx.award.amount} pts!`
                    : '.'}
                </>
              ) : (
                <>
                  {fxPicked?.name || 'That player'} is not the{' '}
                  {pickFx.foundRoleMeta?.name || 'rank'}
                  {pickFx.kallanAward
                    ? ` — the Kallan collects ${pickFx.kallanAward.amount} pts for evading!`
                    : '.'}
                </>
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
