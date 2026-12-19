import React from 'react';
import { Trophy, Crown, History } from 'lucide-react';
import AvatarBadge from './AvatarBadge';
import { roleUiFor } from '../utils/constants';

export default function ScoreboardPanel({
  players = [],
  roundHistory = [],
  currentViewerId,
  currentRoundScores = null,
  currentRoundNumber = null,
  customRoles = [],
  rolePoints = null,
  ...props
}) {
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));

  return (
    <div data-tour="standings" {...props} className="panel-felt p-3.5 xs:p-4 space-y-4">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="kicker-felt text-sm flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 shrink-0" />
            <span className="truncate">Royal Standings</span>
          </h3>
          <span className="text-[11px] text-ivory-300/60 shrink-0">{players.length} Players</span>
        </div>

        <div className="space-y-1.5">
          {sorted.map((p, idx) => {
            const isMe = p.id === currentViewerId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border transition ${
                  isMe
                    ? 'bg-gold-500/12 border-gold-600/45'
                    : 'bg-forest-800/70 border-gold-600/15'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-5 text-center font-display text-xs font-bold tnum ${
                      idx === 0 ? 'text-gold-300' : idx === 1 ? 'text-ivory-200' : 'text-ivory-300/50'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <AvatarBadge avatar={p.avatar} size="xs" isBot={p.isBot} />
                  <div className="min-w-0 flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-ivory-100 truncate min-w-0">
                      {p.name}
                    </span>
                    {p.isHost && <Crown className="w-3.5 h-3.5 text-gold-400 shrink-0" />}
                    {isMe && <span className="chip chip-felt text-[9px] shrink-0">You</span>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {p.role && (
                    <span className="block text-[10px] text-ivory-300/70">
                      {roleUiFor(p.role, customRoles, rolePoints)?.name || p.role}
                    </span>
                  )}
                  <span className="font-display font-bold text-gold-300 text-sm tnum">
                    {p.score ?? 0} total
                  </span>
                  {currentRoundScores?.[p.id] && (
                    <span className="block text-[10px] text-ivory-300/60 tnum">
                      Round {currentRoundNumber}: +{currentRoundScores[p.id].totalPoints}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {roundHistory.length > 0 && (
        <div className="pt-3 rule-felt">
          <h4 className="kicker-felt text-[0.66rem] flex items-center gap-1.5 mb-2.5">
            <History className="w-3.5 h-3.5 text-gold-500/80" />
            Round Log
          </h4>
          <div className="space-y-2 max-h-48 overflow-y-auto overscroll-contain pr-1">
            {[...roundHistory].reverse().map((r) => {
              const kallan = players.find((p) => p.id === r.kallanId);
              const police = players.find((p) => p.id === r.policeId);
              const picks = r.discovery?.picks ?? (r.discovery?.steps || []).length;
              const swaps = r.discovery?.swaps ?? (r.discovery?.swapHistory || []).length;
              return (
                <div
                  key={r.roundNumber}
                  className="p-2.5 rounded-md bg-forest-800/70 border border-gold-600/15 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ivory-100 shrink-0">Round {r.roundNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap border ${
                        r.caught
                          ? 'bg-forest-500/25 border-forest-400/45 text-forest-100'
                          : 'bg-burgundy-600/30 border-burgundy-400/45 text-burgundy-100'
                      }`}
                    >
                      {r.caught ? 'Kallan Caught' : 'Call Missed'}
                    </span>
                  </div>
                  <p className="text-ivory-300/75 break-words">
                    {r.caught ? (
                      <>
                        <span className="text-gold-300">{police?.name || 'Police'}</span> named{' '}
                        <span className="text-burgundy-200">{kallan?.name || 'the Kallan'}</span>
                      </>
                    ) : (
                      <>
                        <span className="text-burgundy-200">{kallan?.name || 'The Kallan'}</span> stayed
                        sealed
                      </>
                    )}
                  </p>
                  <p className="text-[10px] text-ivory-300/45 tnum">
                    {picks} searches • {swaps} {swaps === 1 ? 'chit' : 'chits'} swapped
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
