import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  Crown,
  Clock,
  Search,
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  LogOut,
  Sparkles,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Headphones,
  VolumeX,
  Siren,
  ShieldCheck,
  X,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import RoleCard, { RoleIllustration } from '../components/RoleCard';
import ScratchCard from '../components/ScratchCard';
import ScoreboardPanel from '../components/ScoreboardPanel';
import ConfirmDialog from '../components/ConfirmDialog';
import VoicePanel from '../components/VoicePanel';
import useVoiceChat from '../hooks/useVoiceChat';
import { GAME_PHASES, PHASE_LABELS, roleUiFor, SCRATCH_REVEAL_AT, TIMER_WARNING_SECONDS } from '../utils/constants';
import {
  ALERT_WINDOW_SECONDS,
  alertStartSeconds,
  getAlertSeconds,
} from '../utils/alertSettings';
import { clearSession, emitAsync, getSocket } from '../utils/socket';
import { formatClock, remainingSeconds, serverNow } from '../utils/serverClock';
import { soundFx } from '../utils/sound';

export default function GamePage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [confirmIdentify, setConfirmIdentify] = useState(false);
  const [identifyFx, setIdentifyFx] = useState(null); // 'correct' | 'wrong'

  const prevPhaseRef = useRef(null);
  const prevRoundRef = useRef(null);
  const alertsRef = useRef(null);
  const phaseRef = useRef(null);
  const expiredNotifiedRef = useRef(null);
  const fxTimerRef = useRef(null);

  const rs = room?.roundState;
  const players = room?.players || [];
  // The host's custom roles for this room: names, colours and points for any dealt
  // custom role id. Empty list means the traditional five-role court.
  const customRoles = room?.customRoles || [];
  const me = players.find((p) => p.id === room?.viewerId);
  const isHost = room?.hostId === room?.viewerId;
  const warningSeconds = room?.timerWarningSeconds ?? TIMER_WARNING_SECONDS;
  const caughtThisRound = Boolean(rs?.resolution?.caught ?? rs?.guess?.correct);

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

  // Reset target selection on phase/round transitions + trigger audio/confetti cues
  useEffect(() => {
    if (!rs) return;
    if (prevRoundRef.current !== rs.roundNumber) {
      prevRoundRef.current = rs.roundNumber;
      setSelectedTargetId(null);
      setConfirmIdentify(false);
      setIdentifyFx(null);
      soundFx.cardFlip();
    }

    if (prevPhaseRef.current !== rs.phase) {
      prevPhaseRef.current = rs.phase;
      setSelectedTargetId(null);
      setConfirmIdentify(false);

      if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
        soundFx.rajaHorn();
      } else if (rs.phase === GAME_PHASES.POLICE_IDENTIFY) {
        soundFx.identifyTurn();
      } else if (rs.phase === GAME_PHASES.REVEAL_ROLES) {
        if (caughtThisRound) {
          soundFx.caughtFanfare();
          confetti({
            particleCount: 75,
            spread: 65,
            origin: { y: 0.6 },
          });
        } else {
          soundFx.escapedSting();
        }
      }
    }
  }, [rs?.phase, rs?.roundNumber, rs?.guess, rs?.resolution]);

  useEffect(() => {
    if (rs?.policeClue) {
      soundFx.cluePing();
    }
  }, [rs?.policeClue?.message]);

  // The server pushes police_identify to every player at the moment the
  // identification lands, so the reveal animation stays in sync across clients.
  useEffect(() => {
    const socket = getSocket();
    const onIdentify = (data) => {
      const fx = { correct: Boolean(data?.correct), targetId: data?.targetId ?? null };
      setIdentifyFx(fx);
      if (fx.correct) soundFx.identifyCorrect();
      else soundFx.identifyWrong();
      clearTimeout(fxTimerRef.current);
      fxTimerRef.current = setTimeout(() => setIdentifyFx(null), 2600);
    };
    socket.on('police_identify', onIdentify);
    return () => {
      socket.off('police_identify', onIdentify);
      clearTimeout(fxTimerRef.current);
    };
  }, []);

  // Room voice chat: WebRTC mesh, signalled through the existing room socket.
  const {
    voice,
    enable: enableVoice,
    disable: disableVoice,
    toggleMic: toggleVoiceMic,
    toggleSpeaker: toggleVoiceSpeaker,
    changeVolume: changeVoiceVolume,
  } = useVoiceChat({ room, showToast });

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
              ? 'Command the royal court to begin the search!'
              : 'Waiting for the Raja to summon the Mantri and Police...',
        };
      }
      case GAME_PHASES.COURT_ACTION:
        return {
          title: 'Secret Court Actions',
          subtitle: 'The Mantri is preparing the case and everyone else holds their alibi!',
        };
      case GAME_PHASES.POLICE_IDENTIFY:
        return {
          title: rs.canPoliceIdentify
            ? 'Your Turn, Police — Identify the Kallan!'
            : 'Police Identification Turn...',
          subtitle: rs.canPoliceIdentify
            ? 'Select one suspect, confirm your call, and lock it in before the clock runs out.'
            : rs.policeIdentification?.targetId
            ? rs.policeIdentification.correct
              ? 'The Police named the Kallan — the round is decided!'
              : 'The Police named a suspect, but the Kallan is still among you.'
            : 'Waiting for the Police to name the suspect they believe is the Kallan...',
        };
      case GAME_PHASES.MANTRI_GUESS:
        return {
          title: rs.canMantriGuess
            ? 'Your Turn, Mantri — Catch the Kallan!'
            : 'Mantri’s Turn — Identifying the Kallan...',
          subtitle: rs.canMantriGuess
            ? 'Select the suspect you believe is the Kallan and lock in your accusation.'
            : 'The Mantri is weighing the evidence before pointing out the thief.',
        };
      case GAME_PHASES.REVEAL_ROLES:
        return {
          title: caughtThisRound ? 'Kallan Caught!' : 'The Kallan Escaped!',
          subtitle: 'Flipping all secret royal chits across the table...',
        };
      case GAME_PHASES.ROUND_RESULTS:
        return {
          title: `Round ${rs.roundNumber} Complete`,
          subtitle: caughtThisRound
            ? `Justice prevailed in the royal Durbar${
                rs.resolution?.by === 'POLICE' ? ' — the Police made the call!' : '!'
              }`
            : 'The phantom thief outsmarted the court this round!',
        };
      default:
        return { title: 'Match Complete', subtitle: 'Proceeding to final podium...' };
    }
  }, [rs, players, room?.viewerId]);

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

  const isPoliceTurn = rs.phase === GAME_PHASES.POLICE_IDENTIFY && rs.canPoliceIdentify;

  const canSelectPlayer =
    (rs.phase === GAME_PHASES.COURT_ACTION && rs.canMantriAct && players.length >= 5) ||
    isPoliceTurn ||
    (rs.phase === GAME_PHASES.MANTRI_GUESS && rs.canMantriGuess);

  function isPlayerSelectable(p) {
    if (!canSelectPlayer) return false;
    if (p.id === room.viewerId) return false;
    if (p.id === rs.rajaId) return false;
    if (isPoliceTurn) return rs.policeSuspectIds?.includes(p.id);
    return true;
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

  function handlePoliceIdentify() {
    if (!selectedTargetId) {
      showToast('Select the suspect you want to identify first.', 'info');
      return;
    }
    if (rs.expired || remainingSeconds(rs.phaseDeadline) <= 0) {
      showToast("Time's up! The identification window has closed.", 'error');
      return;
    }
    setConfirmIdentify(true);
  }

  async function confirmPoliceIdentify() {
    setSubmitting(true);
    const res = await emitAsync('police_identify', { targetId: selectedTargetId });
    setSubmitting(false);
    setConfirmIdentify(false);
    if (!res.ok) {
      showToast(res.error || 'Could not submit the identification.', 'error');
      return;
    }
    setSelectedTargetId(null);
    showToast(
      res.correct
        ? 'Spot on! You identified the Kallan and the round is decided.'
        : 'That player is NOT the Kallan. Your one chance is spent — the round is over.',
      res.correct ? 'success' : 'info'
    );
  }

  async function handleMantriConsult() {
    if (players.length >= 5 && !selectedTargetId) {
      showToast('Select a citizen to question first.', 'info');
      return;
    }
    setSubmitting(true);
    const res = await emitAsync('mantri_action', {
      targetId: players.length >= 5 ? selectedTargetId : null,
    });
    setSubmitting(false);
    if (!res.ok) {
      showToast(res.error || 'Could not complete consultation.', 'error');
      return;
    }
    setSelectedTargetId(null);
    if (res.inspectedRoleCategory === 'PRAJA') {
      showToast('Questioning complete: They are an innocent Praja (Citizen)!', 'info');
    } else if (res.inspectedRoleCategory === 'SUSPECT_OR_POLICE') {
      showToast('Questioning complete: They hold a key role (Police or Kallan)!', 'info');
    }
  }

  async function handleDeclareAlibi() {
    setSubmitting(true);
    const res = await emitAsync('submit_alibi', {});
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Could not declare alibi.', 'error');
  }

  async function handleSubmitGuess() {
    if (!selectedTargetId) {
      showToast('Select the player you want to accuse!', 'info');
      return;
    }
    setSubmitting(true);
    const res = await emitAsync('submit_guess', { suspectId: selectedTargetId });
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Accusation failed.', 'error');
    setSelectedTargetId(null);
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
  // While the chits are being dealt the secret role card is the only thing a
  // phone player needs, so it leads the column instead of sitting under the court.
  const dealPhase = rs.phase === GAME_PHASES.ROLE_ASSIGNMENT;
  const warrantIds = clue?.type === 'WARRANT' ? clue.suspectIds : [];
  const clearedIds = clue?.type === 'CLEARED' ? clue.suspectIds : [];
  const identifyTarget = players.find((p) => p.id === selectedTargetId);
  const namedTarget = players.find((p) => p.id === identifyFx?.targetId);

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
                      ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                      : 'bg-white/5 border-white/15 text-slate-200'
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

          {/* Police Public Clue Banner */}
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
              {canSelectPlayer && (
                <span className="text-[11px] sm:text-xs px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/30 animate-pulse">
                  Tap a suspect card to select
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 xs:grid-cols-3 sm:grid-cols-3 md:grid-cols-4 gap-2.5 xs:gap-3 sm:gap-3.5">
              {players.map((p) => {
                const isMe = p.id === room.viewerId;
                const isRaja = p.id === rs.rajaId;
                const isAccused = rs.guess?.suspectId === p.id;
                const isNamedByPolice = rs.policeIdentification?.targetId === p.id;
                const selectable = isPlayerSelectable(p);
                const selected = selectedTargetId === p.id;
                const isWarrant = warrantIds.includes(p.id);
                const isCleared = clearedIds.includes(p.id);
                const roundScoreEntry = rs.roundScores?.[p.id];
                const visibleRole = p.role;
                const roleMeta = visibleRole ? roleUiFor(visibleRole, customRoles) : null;

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!selectable}
                    onClick={() => selectable && setSelectedTargetId(p.id)}
                    className={`relative text-left rounded-xl xs:rounded-2xl p-2.5 xs:p-3 border transition-all flex flex-col justify-between gap-2 min-h-[150px] sm:min-h-[168px] overflow-hidden ${
                      selected
                        ? 'bg-amber-400/20 border-amber-400 ring-2 ring-amber-400/60 scale-[1.02] cursor-pointer'
                        : selectable
                        ? 'bg-[#101a35] border-amber-400/35 hover:border-amber-300 hover:bg-[#152244] cursor-pointer'
                        : (isAccused || isNamedByPolice) && isRevealedPhase
                        ? 'bg-rose-950/40 border-rose-400/60'
                        : isRaja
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
                        {p.name}
                        {isRaja && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </p>
                      {p.personality && (
                        <p className="text-[10px] text-slate-400 truncate">{p.personality}</p>
                      )}
                      {!p.connected && (
                        <p className="text-[10px] text-rose-300 font-semibold">Reconnecting...</p>
                      )}
                    </div>

                    {/* Role / Status Pill */}
                    <div className="space-y-1.5 min-w-0">
                      {isRevealedPhase && roleMeta ? (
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
                          Raja Revealed
                        </div>
                      ) : (
                        <div className="px-1.5 xs:px-2 py-1 rounded-xl bg-slate-900/90 border border-white/10 text-slate-400 text-[10px] xs:text-[11px] text-center">
                          {isMe ? 'Secret Held' : 'Identity Hidden'}
                        </div>
                      )}

                      {/* Clue / Action Markers */}
                      <div className="flex flex-wrap gap-1 min-w-0">
                        {isWarrant && !isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                            Warrant
                          </span>
                        )}
                        {isCleared && !isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold">
                            Cleared
                          </span>
                        )}
                        {!isRevealedPhase &&
                          (rs.phase === GAME_PHASES.COURT_ACTION ||
                            rs.phase === GAME_PHASES.POLICE_IDENTIFY) &&
                          p.hasActed && (
                            <span className="status-marker px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                              Alibi Set
                            </span>
                          )}
                        {isAccused && isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-rose-500/30 border border-rose-400/50 text-rose-100 text-[10px] font-bold">
                            Accused
                          </span>
                        )}
                        {isNamedByPolice && isRevealedPhase && (
                          <span className="status-marker px-1.5 py-0.5 rounded bg-cyan-500/25 border border-cyan-400/50 text-cyan-100 text-[10px] font-bold">
                            Named by Police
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
                />
              ) : (
                <RoleCard
                  role={rs.myRole}
                  revealed
                  hiddenLabel="Secret Chit"
                  customRoles={customRoles}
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
                      : 'Sealed under silver foil. Scratch the card above to find out whether you are the Raja, Mantri, Police, Kallan or a plain Praja.'
                    : rs.myRoleMeta?.description}
                </p>
              </div>

              {/* Private Intel Boxes */}
              {rs.privateMantriResult?.inspectedId && (
                <div className="p-3.5 rounded-xl border bg-indigo-500/15 border-indigo-400/45 text-indigo-100 text-sm font-semibold">
                  Private Interrogation:{' '}
                  {players.find((p) => p.id === rs.privateMantriResult.inspectedId)?.name} is{' '}
                  {rs.privateMantriResult.inspectedRoleCategory === 'PRAJA'
                    ? 'an innocent Praja (Citizen).'
                    : 'either Police or Kallan!'}
                </div>
              )}

              {/* Phase Action Buttons */}
              {rs.phase === GAME_PHASES.RAJA_REVEAL && rs.rajaId === room.viewerId && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRajaSummon}
                  className="btn-action bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 hover:brightness-110 transition animate-pulse-gold cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  Summon Court & Begin Investigation
                </button>
              )}

              {rs.phase === GAME_PHASES.COURT_ACTION && (
                <div className="space-y-2.5">
                  {rs.canMantriAct && (
                    <button
                      type="button"
                      disabled={(players.length >= 5 && !selectedTargetId) || submitting}
                      onClick={handleMantriConsult}
                      className="btn-action bg-indigo-400 text-slate-950 hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      {players.length >= 5
                        ? selectedTargetId
                          ? `Question ${
                              players.find((p) => p.id === selectedTargetId)?.name || 'Player'
                            }`
                          : 'Select a Player Above to Question'
                        : 'Ready to Judge the Court'}
                    </button>
                  )}

                  {!rs.canMantriAct && rs.rajaId !== room.viewerId && !me?.hasActed && (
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

                  {me?.hasActed && !rs.canMantriAct && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs font-semibold text-center">
                      Action locked in! Waiting for the rest of the court...
                    </div>
                  )}
                </div>
              )}

              {rs.phase === GAME_PHASES.POLICE_IDENTIFY && (
                <div className="space-y-2.5">
                  {rs.canPoliceIdentify ? (
                    <button
                      type="button"
                      disabled={!selectedTargetId || submitting || rs.expired}
                      onClick={handlePoliceIdentify}
                      className="btn-action bg-gradient-to-r from-cyan-400 via-teal-400 to-cyan-300 text-slate-950 hover:brightness-110 disabled:opacity-45 transition shadow-lg shadow-cyan-500/20 cursor-pointer"
                    >
                      <Siren className="w-4 h-4" />
                      {selectedTargetId
                        ? `Identify ${
                            players.find((p) => p.id === selectedTargetId)?.name || 'Suspect'
                          } as the Kallan!`
                        : 'Select a Suspect Above to Identify'}
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs text-center">
                      {rs.policeIdentification?.targetId
                        ? `${
                            players.find((p) => p.id === rs.policeIdentification.targetId)?.name ||
                            'A suspect'
                          } has been named${
                            rs.policeIdentification.correct ? '' : ' — the search continues.'
                          }`
                        : rs.expired
                        ? "Time's up! No identification was made this round."
                        : 'Hold steady! The Police is naming the suspect they believe is the Kallan...'}
                    </div>
                  )}

                  {rs.canPoliceIdentify && (
                    <p className="text-[11px] text-slate-400 text-center">
                      Your identification is final for this round and is announced to the whole
                      Durbar.
                    </p>
                  )}
                </div>
              )}

              {rs.phase === GAME_PHASES.MANTRI_GUESS && (
                <div>
                  {rs.canMantriGuess ? (
                    <button
                      type="button"
                      disabled={!selectedTargetId || submitting}
                      onClick={handleSubmitGuess}
                      className="btn-action bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 hover:brightness-110 disabled:opacity-45 transition shadow-lg shadow-amber-500/20 cursor-pointer"
                    >
                      <ShieldAlert className="w-4 h-4" />
                      {selectedTargetId
                        ? `Accuse ${
                            players.find((p) => p.id === selectedTargetId)?.name
                          } as the Kallan!`
                        : 'Select a Suspect Above to Accuse'}
                    </button>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs text-center">
                      Hold steady! The Mantri is making the final accusation...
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
                      ? `Round ${rs.roundNumber}: The ${
                          rs.resolution?.by === 'POLICE' ? 'Police' : 'Mantri'
                        } caught the Kallan!`
                      : `Round ${rs.roundNumber}: The Kallan escaped and stole the reward!`}
                  </div>

                  {rs.roundNumber < room.settings.totalRounds && (
                    <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-200 text-xs font-semibold text-center">
                      Round {rs.roundNumber + 1} of {room.settings.totalRounds} starting automatically in{' '}
                      {secondsLeft}s...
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
                  const roleUi = roleUiFor(entry.role, customRoles);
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
                    evt.type === 'caught'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : evt.type === 'escaped'
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                      : evt.type === 'raja'
                      ? 'bg-amber-400/10 border-amber-400/30 text-amber-200'
                      : evt.type === 'quip'
                      ? 'bg-indigo-500/10 border-indigo-400/25 text-indigo-200 italic'
                      : 'bg-white/[0.02] border-white/5 text-slate-300'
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
        open={confirmIdentify}
        tone="cyan"
        busy={submitting}
        title="Identify this suspect?"
        description="The whole Durbar sees your call, and it cannot be changed this round."
        confirmLabel="Name as Kallan"
        cancelLabel="Not yet"
        onConfirm={confirmPoliceIdentify}
        onCancel={() => setConfirmIdentify(false)}
      >
        {identifyTarget && (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-cyan-500/10 border border-cyan-400/40">
            <AvatarBadge avatar={identifyTarget.avatar} size="md" isBot={identifyTarget.isBot} />
            <div className="min-w-0">
              <p className="font-bold text-white text-sm truncate">{identifyTarget.name}</p>
              <p className="text-[11px] text-slate-400">
                {identifyTarget.id === room.viewerId ? 'You' : 'Royal court member'}
              </p>
            </div>
          </div>
        )}
      </ConfirmDialog>

      {identifyFx && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-4">
          <div
            className={`absolute inset-0 animate-fx-fade ${
              identifyFx?.correct ? 'bg-emerald-500/15' : 'bg-rose-500/15'
            }`}
          />
          <div
            className={`relative w-full max-w-sm rounded-2xl xs:rounded-3xl border-2 px-5 xs:px-8 py-5 xs:py-6 text-center backdrop-blur-md shadow-2xl animate-identify-pop ${
              identifyFx?.correct
                ? 'bg-emerald-950/90 border-emerald-400/70'
                : 'bg-rose-950/90 border-rose-400/70'
            }`}
          >
            {identifyFx?.correct ? (
              <ShieldCheck className="w-11 h-11 mx-auto mb-3 text-emerald-300" />
            ) : (
              <X className="w-11 h-11 mx-auto mb-3 text-rose-300" />
            )}
            <p
              className={`font-display text-xl sm:text-2xl font-black tracking-wide ${
                identifyFx?.correct ? 'text-emerald-200' : 'text-rose-200'
              }`}
            >
              {identifyFx?.correct ? 'CORRECT IDENTIFICATION!' : 'WRONG CALL!'}
            </p>
            <p className="text-[13px] sm:text-sm text-slate-200 mt-1.5 mx-auto">
              {identifyFx?.correct
                ? `The Police named ${namedTarget?.name || 'the suspect'} — that IS the Kallan!`
                : `${namedTarget?.name || 'That player'} is NOT the Kallan. The Kallan slips away this round!`}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
