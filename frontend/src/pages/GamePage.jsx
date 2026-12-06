import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  Crown,
  Clock,
  Search,
  ShieldAlert,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowRight,
  LogOut,
  Sparkles,
  Loader2,
  MessageSquare,
} from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import RoleCard, { RoleIllustration } from '../components/RoleCard';
import ScoreboardPanel from '../components/ScoreboardPanel';
import { GAME_PHASES, ROLES, ROLE_UI } from '../utils/constants';
import { clearSession, emitAsync } from '../utils/socket';
import { soundFx } from '../utils/sound';

export default function GamePage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [cardVisible, setCardVisible] = useState(true);
  const [selectedTargetId, setSelectedTargetId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const prevPhaseRef = useRef(null);
  const prevRoundRef = useRef(null);

  const rs = room?.roundState;
  const players = room?.players || [];
  const me = players.find((p) => p.id === room?.viewerId);
  const isHost = room?.hostId === room?.viewerId;

  // Countdown timer synced to server deadline
  useEffect(() => {
    if (!rs?.phaseDeadline) {
      setSecondsLeft(0);
      return undefined;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((rs.phaseDeadline - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [rs?.phaseDeadline, rs?.phase, rs?.roundNumber]);

  // Reset target selection on phase/round transitions + trigger audio/confetti cues
  useEffect(() => {
    if (!rs) return;
    if (prevRoundRef.current !== rs.roundNumber) {
      prevRoundRef.current = rs.roundNumber;
      setCardVisible(true);
      setSelectedTargetId(null);
      soundFx.cardFlip();
    }

    if (prevPhaseRef.current !== rs.phase) {
      prevPhaseRef.current = rs.phase;
      setSelectedTargetId(null);

      if (rs.phase === GAME_PHASES.RAJA_REVEAL) {
        soundFx.rajaHorn();
      } else if (rs.phase === GAME_PHASES.REVEAL_ROLES && rs.guess) {
        if (rs.guess.correct) {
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
  }, [rs?.phase, rs?.roundNumber, rs?.guess]);

  useEffect(() => {
    if (rs?.policeClue) {
      soundFx.cluePing();
    }
  }, [rs?.policeClue?.message]);

  const phaseBanner = useMemo(() => {
    if (!rs) return { title: 'Preparing Round', subtitle: 'Shuffling the royal chits...' };
    switch (rs.phase) {
      case GAME_PHASES.ROLE_ASSIGNMENT:
        return {
          title: 'Secret Chits Dealt',
          subtitle: 'Inspect your secret role card. Keep it hidden from other players!',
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
          subtitle: 'Police is patrolling & Mantri is preparing. Everyone else holds their alibi!',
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
          title: rs.guess?.correct ? 'Kallan Caught!' : 'The Kallan Escaped!',
          subtitle: 'Flipping all secret royal chits across the table...',
        };
      case GAME_PHASES.ROUND_RESULTS:
        return {
          title: `Round ${rs.roundNumber} Complete`,
          subtitle: rs.guess?.correct
            ? 'Justice prevailed in the royal Durbar!'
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

  const canSelectPlayer =
    (rs.phase === GAME_PHASES.COURT_ACTION &&
      (rs.canPoliceAct || (rs.canMantriAct && players.length >= 5))) ||
    (rs.phase === GAME_PHASES.MANTRI_GUESS && rs.canMantriGuess);

  function isPlayerSelectable(p) {
    if (!canSelectPlayer) return false;
    if (p.id === room.viewerId) return false;
    if (p.id === rs.rajaId) return false;
    return true;
  }

  async function handleRajaSummon() {
    setSubmitting(true);
    const res = await emitAsync('raja_ack', {});
    setSubmitting(false);
    if (!res.ok) showToast(res.error || 'Failed to summon court.', 'error');
  }

  async function handlePoliceInvestigate() {
    if (!selectedTargetId) {
      showToast('Select a suspect on the table first.', 'info');
      return;
    }
    setSubmitting(true);
    const res = await emitAsync('police_action', { targetId: selectedTargetId });
    setSubmitting(false);
    if (!res.ok) {
      showToast(res.error || 'Could not complete patrol.', 'error');
      return;
    }
    setSelectedTargetId(null);
    showToast(
      res.isKallan
        ? 'Patrol hit! That player IS the Kallan (+Bonus earned)!'
        : 'Patrol report: That player is NOT the Kallan.',
      res.isKallan ? 'success' : 'info'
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
  const warrantIds = clue?.type === 'WARRANT' ? clue.suspectIds : [];
  const clearedIds = clue?.type === 'CLEARED' ? clue.suspectIds : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Status Bar */}
      <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 sm:p-5 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="px-3 py-1 rounded-xl bg-amber-400/15 border border-amber-400/40 font-display text-xs font-extrabold tracking-widest text-amber-300">
            Round {rs.roundNumber} of {room.settings.totalRounds}
          </span>
          <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 font-semibold">
            {room.mode === 'ai'
              ? `AI Mode (${(room.difficulty || 'medium').toUpperCase()})`
              : `Room ${room.code}`}
          </span>
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-white">
              {phaseBanner.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">{phaseBanner.subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
          {rs.phaseDeadline && (
            <div
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border font-display font-bold text-sm ${
                secondsLeft <= 5
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-200 animate-pulse'
                  : 'bg-slate-950/80 border-amber-400/30 text-amber-300'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>{secondsLeft}s</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLeaveMatch}
            className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:text-rose-200 hover:border-rose-500/35 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Exit
          </button>
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Center Arena */}
        <div className="lg:col-span-8 space-y-6">
          {/* Police Public Clue Banner */}
          {clue && (
            <div
              className={`rounded-2xl p-4 border flex items-center gap-3 animate-reveal-pop ${
                clue.type === 'WARRANT'
                  ? 'bg-amber-500/10 border-amber-400/50 text-amber-100'
                  : 'bg-cyan-500/10 border-cyan-400/40 text-cyan-100'
              }`}
            >
              <Search className="w-5 h-5 text-amber-300 shrink-0" />
              <div className="text-sm font-semibold">{clue.message}</div>
            </div>
          )}

          {/* Players Court Table */}
          <div className="rounded-3xl bg-gradient-to-b from-[#0d162c]/95 to-[#070c18]/95 kasavu-border p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-sm font-bold uppercase tracking-widest text-amber-300">
                The Royal Court ({players.length} Players)
              </h2>
              {canSelectPlayer && (
                <span className="text-xs px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/30 animate-pulse">
                  Tap a suspect card to select
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {players.map((p) => {
                const isMe = p.id === room.viewerId;
                const isRaja = p.id === rs.rajaId;
                const isAccused = rs.guess?.suspectId === p.id;
                const selectable = isPlayerSelectable(p);
                const selected = selectedTargetId === p.id;
                const isWarrant = warrantIds.includes(p.id);
                const isCleared = clearedIds.includes(p.id);
                const roundScoreEntry = rs.roundScores?.[p.id];
                const visibleRole = p.role;
                const roleMeta = visibleRole ? ROLE_UI[visibleRole] : null;

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!selectable}
                    onClick={() => selectable && setSelectedTargetId(p.id)}
                    className={`relative text-left rounded-2xl p-3.5 border transition-all flex flex-col justify-between gap-2.5 min-h-[168px] ${
                      selected
                        ? 'bg-amber-400/20 border-amber-400 ring-2 ring-amber-400/60 scale-[1.02] cursor-pointer'
                        : selectable
                        ? 'bg-[#101a35] border-amber-400/35 hover:border-amber-300 hover:bg-[#152244] cursor-pointer'
                        : isAccused && isRevealedPhase
                        ? 'bg-rose-950/40 border-rose-400/60'
                        : isRaja
                        ? 'bg-amber-500/10 border-amber-400/50'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    {/* Top Row */}
                    <div className="flex items-start justify-between gap-2">
                      <AvatarBadge avatar={p.avatar} size="sm" isBot={p.isBot} />
                      <div className="flex flex-col items-end gap-1">
                        <span className="font-display text-xs font-bold text-amber-300">
                          {p.score ?? 0} pts
                        </span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-200 font-bold">
                            YOU
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Player Name */}
                    <div>
                      <p className="font-bold text-white text-sm truncate flex items-center gap-1">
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
                    <div className="space-y-1.5">
                      {isRevealedPhase && roleMeta ? (
                        <div
                          className={`flex items-center gap-1.5 px-2 py-1 rounded-xl border text-xs font-bold animate-reveal-pop ${roleMeta.badge}`}
                        >
                          <RoleIllustration role={visibleRole} className="w-5 h-5 shrink-0" />
                          <span className="truncate">{roleMeta.name}</span>
                        </div>
                      ) : isRaja ? (
                        <div className="px-2 py-1 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[11px] font-bold text-center">
                          Raja Revealed
                        </div>
                      ) : (
                        <div className="px-2 py-1 rounded-xl bg-slate-900/90 border border-white/10 text-slate-400 text-[11px] text-center">
                          {isMe ? 'Secret Held' : 'Identity Hidden'}
                        </div>
                      )}

                      {/* Clue / Action Markers */}
                      <div className="flex flex-wrap gap-1">
                        {isWarrant && !isRevealedPhase && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[10px] font-bold">
                            Warrant
                          </span>
                        )}
                        {isCleared && !isRevealedPhase && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-bold">
                            Cleared
                          </span>
                        )}
                        {!isRevealedPhase &&
                          rs.phase === GAME_PHASES.COURT_ACTION &&
                          p.hasActed && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold">
                              Alibi Set
                            </span>
                          )}
                        {isAccused && isRevealedPhase && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-500/30 border border-rose-400/50 text-rose-100 text-[10px] font-bold">
                            Accused
                          </span>
                        )}
                        {roundScoreEntry && isRevealedPhase && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 text-[10px] font-bold">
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
          <div className="rounded-3xl bg-[#0b1224]/95 kasavu-border p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-5 flex flex-col items-center gap-2.5">
              <RoleCard
                role={rs.myRole}
                revealed={cardVisible || isRevealedPhase}
                hiddenLabel="Tap to Peek"
                peekHint={cardVisible ? 'Tap to hide' : 'Tap to peek'}
                onTogglePeek={() => setCardVisible((v) => !v)}
              />
              <button
                type="button"
                onClick={() => setCardVisible((v) => !v)}
                className="text-xs text-slate-400 hover:text-amber-300 flex items-center gap-1.5 cursor-pointer"
              >
                {cardVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {cardVisible ? 'Hide Secret Card' : 'Peek at Secret Card'}
              </button>
            </div>

            <div className="md:col-span-7 space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
                  Your Role & Action
                </span>
                <h3 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                  <span>{rs.myRoleMeta?.name || 'Player'}</span>
                  <span className="font-ml text-base text-amber-300">
                    {rs.myRoleMeta?.malayalam}
                  </span>
                </h3>
                <p className="text-sm text-slate-300">{rs.myRoleMeta?.description}</p>
              </div>

              {/* Private Intel Boxes */}
              {rs.privatePoliceResult?.targetId && (
                <div
                  className={`p-3.5 rounded-xl border text-sm font-semibold ${
                    rs.privatePoliceResult.targetIsKallan
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-100'
                  }`}
                >
                  Private Patrol Result:{' '}
                  {players.find((p) => p.id === rs.privatePoliceResult.targetId)?.name} is{' '}
                  {rs.privatePoliceResult.targetIsKallan ? 'THE KALLAN!' : 'INNOCENT.'}
                </div>
              )}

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
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition animate-pulse-gold cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  Summon Court & Begin Investigation
                </button>
              )}

              {rs.phase === GAME_PHASES.COURT_ACTION && (
                <div className="space-y-2.5">
                  {rs.canPoliceAct && (
                    <button
                      type="button"
                      disabled={!selectedTargetId || submitting}
                      onClick={handlePoliceInvestigate}
                      className="w-full py-3.5 rounded-xl bg-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
                    >
                      <Search className="w-4 h-4" />
                      {selectedTargetId
                        ? `Investigate ${
                            players.find((p) => p.id === selectedTargetId)?.name || 'Suspect'
                          }`
                        : 'Select a Suspect Above to Investigate'}
                    </button>
                  )}

                  {rs.canMantriAct && (
                    <button
                      type="button"
                      disabled={(players.length >= 5 && !selectedTargetId) || submitting}
                      onClick={handleMantriConsult}
                      className="w-full py-3.5 rounded-xl bg-indigo-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-45 transition cursor-pointer"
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

                  {!rs.canPoliceAct &&
                    !rs.canMantriAct &&
                    rs.rajaId !== room.viewerId &&
                    !me?.hasActed && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleDeclareAlibi}
                        className="w-full py-3 rounded-xl bg-white/10 border border-amber-400/35 text-amber-200 font-bold text-sm flex items-center justify-center gap-2 hover:bg-white/15 transition cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Hold Poker Face / Declare Alibi
                      </button>
                    )}

                  {me?.hasActed && !rs.canPoliceAct && !rs.canMantriAct && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs font-semibold text-center">
                      Action locked in! Waiting for the rest of the court...
                    </div>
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
                      className="w-full py-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-45 transition shadow-lg shadow-amber-500/20 cursor-pointer"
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
                      rs.guess?.correct
                        ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-400/45 text-rose-200'
                    }`}
                  >
                    {rs.guess?.correct
                      ? `Round ${rs.roundNumber}: The Mantri caught the Kallan!`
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
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer"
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
            <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-5 space-y-3 animate-reveal-pop">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                Round {rs.roundNumber} Score Breakdown
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {players.map((p) => {
                  const entry = rs.roundScores[p.id];
                  if (!entry) return null;
                  const roleUi = ROLE_UI[entry.role];
                  return (
                    <div
                      key={p.id}
                      className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white text-sm truncate">{p.name}</span>
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${roleUi.badge}`}
                          >
                            {roleUi.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">{entry.reason}</p>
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

        {/* Right Sidebar: Scoreboard + Court Feed */}
        <div className="lg:col-span-4 space-y-5">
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
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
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
    </div>
  );
}
