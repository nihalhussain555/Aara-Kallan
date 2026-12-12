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
      <div className="max-w-xl mx-auto px-4 py-16 sm:py-20 panel p-6 text-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-gold-600 mx-auto" />
        <p className="text-ink-soft text-sm">Loading final match standings...</p>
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
  const totalPicks = (room.roundHistory || []).reduce((sum, r) => sum + (r.discovery?.picks || 0), 0);
  const totalSwaps = (room.roundHistory || []).reduce((sum, r) => sum + (r.discovery?.swaps || 0), 0);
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
      <div className="panel p-5 xs:p-6 sm:p-8 text-center space-y-3.5 sm:space-y-4">
        <div className="chip text-[11px] xs:text-xs bg-gold-500/16 border-gold-600/45 text-gold-800 max-w-full">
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
              <div className="absolute -top-3 -right-3 w-9 h-9 rounded-full bg-gold-500 text-[#211813] flex items-center justify-center shadow-card">
                <Crown className="w-5 h-5" />
              </div>
            </div>
            <h1 className="font-display t-page font-extrabold text-ink break-words max-w-full">
              {isTie
                ? `Co-Winners: ${winners.map((w) => w.name).join(' & ')}!`
                : `${winner.name} Wins!`}
            </h1>
            <p className="font-ml text-sm xs:text-base sm:text-lg text-gold-700 font-bold leading-snug">
              രാജസഭയിലെ വിജയി • {winner.totalScore} Total Points
            </p>
          </div>
        )}

        {playedRounds > 0 && (
          <p className="text-[11px] xs:text-xs text-ink-muted">
            <span className={caughtRounds === playedRounds ? 'text-forest-700 font-bold' : 'font-bold text-gold-800'}>
              {caughtRounds} of {playedRounds}
            </span>{' '}
            {playedRounds === 1 ? 'round' : 'rounds'} ended with the Kallan caught
            {caughtRounds < playedRounds &&
              ` · the final call missed in ${playedRounds - caughtRounds}`}
          </p>
        )}

        <div className="flex flex-col sm:flex-row justify-center gap-2.5 sm:gap-3 pt-3 sm:pt-4">
          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={handlePlayAgain}
              className="btn-action btn-gold w-full sm:w-auto min-h-[52px] px-5 sm:px-7 rounded-xl text-sm cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              Play Again ({room.settings.totalRounds}{' '}
              {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'})
            </button>
          ) : (
            <div className="w-full sm:w-auto min-h-[48px] px-4 sm:px-5 rounded-xl panel-inset text-xs text-ink-soft flex items-center justify-center text-center leading-snug">
              Waiting for host to start a rematch ({room.settings.totalRounds}{' '}
              {room.settings.totalRounds === 1 ? 'Round' : 'Rounds'})...
            </div>
          )}

          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleReturnToLobby}
              className="btn-action bg-forest-500/12 border border-forest-500/50 text-forest-800 w-full sm:w-auto min-h-[52px] px-5 sm:px-7 rounded-xl text-sm cursor-pointer disabled:opacity-60"
            >
              <Users className="w-4 h-4" />
              Return to Lobby
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleReturnHome}
            className="btn-action btn-paper w-full sm:w-auto min-h-[52px] px-5 sm:px-7 rounded-xl text-sm cursor-pointer"
          >
            <Home className="w-4 h-4" />
            Return to Home
          </button>
        </div>
      </div>

      {/* Full Leaderboard + Individual Round Scores */}
      <div className="panel p-4 xs:p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg xs:text-xl font-bold text-ink flex items-center gap-2 min-w-0">
            <Trophy className="w-5 h-5 shrink-0 text-gold-600" />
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
                className={`seat p-3.5 xs:p-4 sm:flex sm:items-center sm:justify-between sm:gap-4 ${
                  idx === 0
                    ? 'bg-gold-500/18 border-gold-600/60'
                    : isMe
                    ? 'bg-forest-500/10 border-forest-500/45'
                    : ''
                }`}
              >
                <div className="min-w-0 sm:flex-1">
                  <div className="flex items-center gap-2.5 xs:gap-3.5 min-w-0">
                    <div
                      className={`w-8 h-8 xs:w-9 xs:h-9 shrink-0 rounded-xl flex items-center justify-center font-display font-extrabold text-sm ${
                        idx === 0
                          ? 'bg-gold-500 text-[#211813]'
                          : idx === 1
                          ? 'bg-ivory-300 text-charcoal-700'
                          : idx === 2
                          ? 'bg-brown-600 text-ivory-100'
                          : 'bg-ink/10 text-ink-soft'
                      }`}
                    >
                      #{idx + 1}
                    </div>
                    <AvatarBadge avatar={entry.avatar} size="md" isBot={entry.isBot} />
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 flex-1">
                      <span className="font-bold text-ink text-[15px] xs:text-base break-words min-w-0">
                        {entry.name}
                      </span>
                      {isMe && (
                        <span className="chip text-[10px] bg-gold-500/22 text-gold-800 border-gold-600/50 font-bold shrink-0">
                          You
                        </span>
                      )}
                      {roleUi && (
                        <span
                          className={`chip text-[10px] font-bold whitespace-nowrap shrink-0 ${roleUi.badge}`}
                        >
                          Final Role: {finalRoleName}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Full-width so the four counters pair up instead of stacking one per line. */}
                  <div
                    className="mt-2 flex flex-wrap gap-x-2.5 xs:gap-x-3 gap-y-0.5 text-[11px] xs:text-xs text-ink-muted min-w-0"
                    title="Counts below are rounds that seat held each chit — never points"
                  >
                    <span className="text-gold-800 font-semibold">
                      Discovery: {entry.stats?.discoveryPoints || 0} pts
                    </span>
                    <span className="text-ink-soft font-semibold">Rounds as:</span>
                    <span>Raja ×{entry.stats?.timesRaja || 0}</span>
                    <span>Rani ×{entry.stats?.timesRani || 0}</span>
                    <span>Police ×{entry.stats?.timesPolice || 0}</span>
                    <span>Kallan ×{entry.stats?.timesKallan || 0}</span>
                    <span>Missed the call ×{entry.stats?.kallanEscapes || 0}</span>
                    <span>
                      Searches: {entry.stats?.correctSearches || 0}/{entry.stats?.searchesMade || 0}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 sm:mt-0 sm:pl-2 flex items-baseline justify-between gap-x-3 sm:flex-col sm:items-end sm:gap-1 shrink-0">
                  <div className="font-display text-xl xs:text-2xl font-extrabold text-gold-800 whitespace-nowrap">
                    {entry.totalScore} pts
                  </div>
                  <div className="text-[11px] xs:text-xs text-forest-700 font-semibold text-right">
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
        <div className="panel p-4 xs:p-5 sm:p-6 space-y-3 sm:space-y-4">
          <h3 className="font-display text-base xs:text-lg font-bold text-ink">
            Round-by-Round Breakdown
          </h3>
          <p className="sm:hidden text-[11px] text-ink-muted -mt-1">
            Swipe sideways to see every player’s scores.
          </p>
          <div className="overflow-x-auto overflow-y-auto max-h-[60dvh] sm:max-h-96 overscroll-x-contain">
            <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[560px]">
            <thead>
              <tr className="border-b border-ink/15 text-ink-muted">
                <th className="py-2.5 pr-4">Round</th>
                <th className="py-2.5 pr-4">Outcome</th>
                {standings.map((s) => (
                  <th key={s.playerId} className="py-2.5 px-2 text-center text-ink">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {room.roundHistory.map((r) => (
                <tr key={r.roundNumber} className="border-b border-ink/10">
                  <td className="py-3 pr-4 font-bold text-gold-800 tnum">R{r.roundNumber}</td>
                  <td className="py-3 pr-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        r.caught
                          ? 'bg-forest-500/16 text-forest-800 border border-forest-500/40'
                          : 'bg-burgundy-600/12 text-burgundy-800 border border-burgundy-500/40'
                      }`}
                    >
                      {r.caught ? 'Caught' : 'Missed'}
                    </span>
                    <div className="mt-1 text-[10px] xs:text-[11px] text-ink-muted leading-snug whitespace-normal max-w-[13rem]">
                      {r.caught
                        ? `Police Caught Kallan! ${nameOf(r.policeId)} named ${nameOf(r.kallanId)}`
                        : r.accusedId && r.accusedId !== r.kallanId
                          ? `${nameOf(r.accusedId)} was named, but the Kallan sat on ${nameOf(r.kallanId)}'s chit`
                          : `${nameOf(r.kallanId)} was never named`}
                    </div>
                  </td>
                  {standings.map((s) => {
                    const sc = r.scores?.[s.playerId];
                    const rUi = sc?.role ? roleUiFor(sc.role, customRoles) : null;
                    return (
                      <td key={s.playerId} className="py-3 px-2 text-center">
                        <div className="font-bold text-ink tnum">+{sc?.totalPoints ?? 0}</div>
                        <div className="text-[10px] text-ink-muted">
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
        <div className="panel p-4 xs:p-5 sm:p-6 space-y-3 sm:space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base xs:text-lg font-bold text-ink">
              Search &amp; Swap Trail
            </h3>
            <span className="text-[11px] text-ink-muted tnum">
              {totalPicks} {totalPicks === 1 ? 'search' : 'searches'} • {totalSwaps}{' '}
              {totalSwaps === 1 ? 'chit' : 'chits'} swapped
            </span>
          </div>

          <div className="space-y-3">
            {room.roundHistory.map((r) => (
              <div key={`trail-${r.roundNumber}`} className="panel-inset p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] xs:text-xs">
                  <span className="font-bold text-gold-800">Round {r.roundNumber}</span>
                  <span className="text-ink-muted">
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
                          step.correct ? 'bg-forest-500/16 text-forest-800' : 'bg-burgundy-600/12 text-burgundy-800'
                        }`}
                      >
                        {step.correct ? 'FOUND' : 'MISS'}
                      </span>
                      <span className="text-ink-soft">
                        {nameOf(step.chooserId)} searched {nameOf(step.targetId)} for the{' '}
                        {roleUiFor(step.role, customRoles)?.name || step.role}
                      </span>
                      {(step.swaps || []).length > 0 && (
                        <span className="text-brown-700 font-semibold">
                          {step.swaps.length} chit{(step.swaps.length === 1 ? '' : 's')} swapped
                        </span>
                      )}
                    </li>
                  ))}
                  {!r.discovery?.complete && r.discovery?.brokenAtRole && (
                    <li className="text-[11px] xs:text-xs text-burgundy-700">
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
