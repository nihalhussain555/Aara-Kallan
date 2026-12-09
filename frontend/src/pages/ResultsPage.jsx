import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { Trophy, RotateCcw, Home, Crown, Users, Sparkles, Loader2 } from 'lucide-react';
import AvatarBadge from '../components/AvatarBadge';
import { roleUiFor } from '../utils/constants';
import { clearSession, emitAsync } from '../utils/socket';

export default function ResultsPage({ room, onRoomCleared, showToast }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (room?.standings?.length) {
      confetti({
        particleCount: 110,
        spread: 80,
        origin: { y: 0.55 },
      });
    }
  }, [room?.code]);

  if (!room) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 sm:py-20 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-amber-400 mx-auto" />
        <p className="text-slate-300 text-sm">Loading final match standings...</p>
      </div>
    );
  }

  const standings = room.standings || [];
  const topScore = standings[0]?.totalScore ?? 0;
  const winners = standings.filter((entry) => entry.totalScore === topScore);
  const winner = winners[0];
  const isTie = winners.length > 1;
  const isHost = room.hostId === room.viewerId;
  const lastRound = room.roundHistory?.[room.roundHistory.length - 1];
  const playedRounds = room.roundHistory?.length || 0;
  const caughtRounds = (room.roundHistory || []).filter((r) => r.caught).length;
  // Names are snapshotted into every round's score entry, so editing the roster after the
  // match still reports what each player actually held.
  const customRoles = room.customRoles || [];

  async function handlePlayAgain() {
    setBusy(true);
    const res = await emitAsync('play_again', {});
    setBusy(false);
    if (!res.ok) {
      showToast(res.error || 'Could not restart match.', 'error');
    }
  }

  async function handleReturnHome() {
    await emitAsync('leave_room', {});
    clearSession();
    onRoomCleared();
    navigate('/');
  }

  async function handleReturnToLobby() {
    setBusy(true);
    const res = await emitAsync('return_to_lobby', {});
    setBusy(false);
    if (!res.ok) {
      showToast(res.error || 'Could not return to the lobby.', 'error');
      return;
    }
    navigate(`/lobby/${room.code}`);
  }

  const nameOf = (playerId) =>
    room.players.find((p) => p.id === playerId)?.name || 'a departed player';

  return (
    <div className="max-w-5xl mx-auto px-3.5 xs:px-4 sm:px-6 py-5 xs:py-8 sm:py-10 space-y-5 xs:space-y-6 sm:space-y-8">
      {/* Winner Hero */}
      <div className="rounded-2xl xs:rounded-3xl bg-gradient-to-br from-amber-500/20 via-[#0e162e] to-[#070b18] kasavu-border p-5 xs:p-6 sm:p-8 text-center space-y-3.5 sm:space-y-4">
        <div className="inline-flex items-center gap-2 max-w-full px-3 py-1.5 xs:px-3.5 xs:py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-200 text-[11px] xs:text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="min-w-0 leading-snug">
            Match Complete • {room.settings.totalRounds}{' '}
            {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'} Played
          </span>
        </div>

        {winner && (
          <div className="flex flex-col items-center gap-2.5 sm:gap-3 pt-1 sm:pt-2">
            <div className="relative">
              <AvatarBadge avatar={winner.avatar} size="xl" isBot={winner.isBot} />
              <div className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg">
                <Crown className="w-5 h-5" />
              </div>
            </div>
            <h1 className="font-display t-page font-extrabold text-white break-words max-w-full">
              {isTie
                ? `Co-Winners: ${winners.map((w) => w.name).join(' & ')}!`
                : `${winner.name} Wins!`}
            </h1>
            <p className="font-ml text-sm xs:text-base sm:text-lg text-amber-300 font-bold leading-snug">
              രാജസഭയിലെ വിജയി • {winner.totalScore} Total Points
            </p>
          </div>
        )}

        {playedRounds > 0 && (
          <p className="text-[11px] xs:text-xs text-slate-400">
            <span className={caughtRounds === playedRounds ? 'text-emerald-300 font-bold' : 'font-bold text-amber-200'}>
              {caughtRounds} of {playedRounds}
            </span>{' '}
            {playedRounds === 1 ? 'round' : 'rounds'} ended with the Kallan caught
            {caughtRounds < playedRounds &&
              ` · the thief slipped away in ${playedRounds - caughtRounds}`}
          </p>
        )}

        <div className="flex flex-col sm:flex-row justify-center gap-2.5 sm:gap-3 pt-3 sm:pt-4">
          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={handlePlayAgain}
              className="w-full sm:w-auto min-h-[52px] px-5 sm:px-7 py-3 sm:py-3.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-60 transition cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              Play Again ({room.settings.totalRounds}{' '}
              {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'})
            </button>
          ) : (
            <div className="w-full sm:w-auto min-h-[48px] px-4 sm:px-5 py-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 flex items-center justify-center text-center leading-snug">
              Waiting for host to start a rematch ({room.settings.totalRounds}{' '}
              {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'})...
            </div>
          )}

          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleReturnToLobby}
              className="w-full sm:w-auto min-h-[52px] px-5 sm:px-7 py-3 sm:py-3.5 rounded-xl bg-cyan-400/15 border border-cyan-400/40 text-cyan-100 font-bold text-sm flex items-center justify-center gap-2 hover:bg-cyan-400/25 disabled:opacity-60 transition cursor-pointer"
            >
              <Users className="w-4 h-4" />
              Return to Lobby
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleReturnHome}
            className="w-full sm:w-auto min-h-[52px] px-5 sm:px-7 py-3 sm:py-3.5 rounded-xl bg-white/5 border border-white/15 text-slate-200 font-bold text-sm flex items-center justify-center gap-2 hover:bg-white/10 transition cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Return to Home
          </button>
        </div>
      </div>

      {/* Full Leaderboard + Individual Round Scores */}
      <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg xs:text-xl font-bold text-white flex items-center gap-2 min-w-0">
            <Trophy className="w-5 h-5 shrink-0 text-amber-400" />
            <span>Final Standings &amp; Role Summary</span>
          </h2>
        </div>

        <div className="space-y-3">
          {standings.map((entry, idx) => {
            const lastScore = lastRound?.scores?.[entry.playerId];
            const lastRole = lastRound?.roles?.[entry.playerId];
            const lastRoundScore = lastScore?.totalPoints ?? 0;
            const roleUi = lastRole ? roleUiFor(lastRole, customRoles) : null;
            const finalRoleName = lastScore?.roleName || roleUi?.name;
            const isMe = entry.playerId === room.viewerId;

            return (
              <div
                key={entry.playerId}
                className={`p-3.5 xs:p-4 rounded-2xl border sm:flex sm:items-center sm:justify-between sm:gap-4 ${
                  idx === 0
                    ? 'bg-amber-400/10 border-amber-400/50'
                    : isMe
                    ? 'bg-indigo-500/10 border-indigo-400/40'
                    : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div className="min-w-0 sm:flex-1">
                  <div className="flex items-center gap-2.5 xs:gap-3.5 min-w-0">
                    <div
                      className={`w-8 h-8 xs:w-9 xs:h-9 shrink-0 rounded-xl flex items-center justify-center font-display font-extrabold text-sm ${
                        idx === 0
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1
                          ? 'bg-slate-300 text-slate-950'
                          : idx === 2
                          ? 'bg-amber-700 text-amber-100'
                          : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      #{idx + 1}
                    </div>
                    <AvatarBadge avatar={entry.avatar} size="md" isBot={entry.isBot} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
                      <span className="font-bold text-white text-[15px] xs:text-base break-words min-w-0">
                        {entry.name}
                      </span>
                      {isMe && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-400/20 text-amber-200 font-bold shrink-0">
                          You
                        </span>
                      )}
                      {roleUi && (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full border font-bold whitespace-nowrap shrink-0 ${roleUi.badge}`}
                        >
                          Final Role: {finalRoleName}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Full-width so the four counters pair up instead of stacking one per line. */}
                  <div className="mt-2 flex flex-wrap gap-x-2.5 xs:gap-x-3 gap-y-0.5 text-[11px] xs:text-xs text-slate-400 min-w-0">
                    <span className="text-amber-200/90 font-semibold">
                      Discovery: {entry.stats?.discoveryPoints || 0} pts
                    </span>
                    {Boolean(entry.stats?.prizePoints) && (
                      <span className="text-emerald-300/90 font-semibold">
                        Thief prize: {entry.stats.prizePoints} pts
                      </span>
                    )}
                    <span>Raja: {entry.stats?.timesRaja || 0}</span>
                    <span>Rani: {entry.stats?.timesRani || 0}</span>
                    <span>Police: {entry.stats?.timesPolice || 0}</span>
                    <span>Kallan: {entry.stats?.timesKallan || 0}</span>
                    <span>Escapes: {entry.stats?.kallanEscapes || 0}</span>
                    <span>
                      Searches: {entry.stats?.correctSearches || 0}/{entry.stats?.searchesMade || 0}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 sm:mt-0 sm:pl-2 flex items-baseline justify-between gap-x-3 sm:flex-col sm:items-end sm:gap-1 shrink-0">
                  <div className="font-display text-xl xs:text-2xl font-extrabold text-amber-300 whitespace-nowrap">
                    {entry.totalScore} pts
                  </div>
                  <div className="text-[11px] xs:text-xs text-emerald-300 font-semibold text-right">
                    Final Round: +{lastRoundScore}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Round-by-Round Table */}
      {room.roundHistory?.length > 0 && (
        <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-6 space-y-3 sm:space-y-4">
          <h3 className="font-display text-base xs:text-lg font-bold text-white">
            Round-by-Round Breakdown
          </h3>
          <p className="sm:hidden text-[11px] text-slate-500 -mt-1">
            Swipe sideways to see every player’s scores.
          </p>
          <div className="overflow-x-auto overflow-y-auto max-h-[60dvh] sm:max-h-96 overscroll-x-contain">
            <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[560px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2.5 pr-4">Round</th>
                <th className="py-2.5 pr-4">Outcome</th>
                {standings.map((s) => (
                  <th key={s.playerId} className="py-2.5 px-2 text-center text-white">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {room.roundHistory.map((r) => (
                <tr key={r.roundNumber} className="border-b border-white/5">
                  <td className="py-3 pr-4 font-bold text-amber-300">R{r.roundNumber}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        r.caught
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.caught ? 'Caught' : 'Escaped'}
                    </span>
                    <div className="mt-1 text-[10px] xs:text-[11px] text-slate-400 leading-snug whitespace-normal max-w-[13rem]">
                      {r.caught
                        ? `${nameOf(r.policeId)} named ${nameOf(r.accusedId ?? r.kallanId)}`
                        : `${nameOf(r.kallanId)} was never named`}
                    </div>
                  </td>
                  {standings.map((s) => {
                    const sc = r.scores?.[s.playerId];
                    const rUi = sc?.role ? roleUiFor(sc.role, customRoles) : null;
                    return (
                      <td key={s.playerId} className="py-3 px-2 text-center">
                        <div className="font-bold text-white">+{sc?.totalPoints ?? 0}</div>
                        <div className="text-[10px] text-slate-400">
                          {sc?.roleName || rUi?.name || ''}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Ladder audit trail: every search and every real chit swap the server performed. */}
      {room.roundHistory?.length > 0 && (
        <div className="rounded-2xl bg-[#0b1224]/95 kasavu-border p-4 xs:p-5 sm:p-6 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base xs:text-lg font-bold text-white">
              Search &amp; Swap Trail
            </h3>
            <span className="text-[11px] text-slate-400">
              {room.roundHistory.reduce((sum, r) => sum + (r.discovery?.picks || 0), 0)} searches •{' '}
              {room.roundHistory.reduce((sum, r) => sum + (r.discovery?.swaps || 0), 0)} chits swapped
            </span>
          </div>

          <div className="space-y-3">
            {room.roundHistory.map((r) => (
              <div key={`trail-${r.roundNumber}`} className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] xs:text-xs">
                  <span className="font-bold text-amber-300">Round {r.roundNumber}</span>
                  <span className="text-slate-400">
                    Ladder: {(r.discovery?.sequence || []).join(' → ') || '—'}
                  </span>
                </div>
                <ol className="space-y-1.5">
                  {(r.discovery?.steps || []).map((step, i) => (
                    <li
                      // A rung can be searched several times, so the index is the only stable key.
                      key={`step-${r.roundNumber}-${i}`}
                      className="text-[11px] xs:text-xs leading-snug flex flex-wrap items-center gap-x-2 gap-y-1"
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                          step.correct ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {step.correct ? 'FOUND' : 'MISS'}
                      </span>
                      <span className="text-slate-300">
                        {nameOf(step.chooserId)} searched {nameOf(step.targetId)} for the{' '}
                        {roleUiFor(step.role, customRoles)?.name || step.role}
                      </span>
                      {(step.swaps || []).length > 0 && (
                        <span className="text-violet-300 font-semibold">
                          {step.swaps.length} chit{(step.swaps.length === 1 ? '' : 's')} swapped
                        </span>
                      )}
                    </li>
                  ))}
                  {!r.discovery?.complete && r.discovery?.brokenAtRole && (
                    <li className="text-[11px] xs:text-xs text-rose-300">
                      The clock ran out while hunting the {roleUiFor(r.discovery.brokenAtRole, customRoles)?.name}.
                    </li>
                  )}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
