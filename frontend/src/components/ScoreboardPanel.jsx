import React from 'react';
import { Trophy, Crown, History } from 'lucide-react';
import AvatarBadge from './AvatarBadge';

export default function ScoreboardPanel({ players = [], roundHistory = [], currentViewerId }) {
  const sorted = [...players].sort((a, b) => (b.score || 0) - (a.score || 0));

  return (
    <div className="rounded-2xl bg-[#0a1020]/90 kasavu-border p-3.5 xs:p-4 space-y-5">
      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="font-display text-sm font-bold tracking-wider text-amber-300 uppercase flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 shrink-0" />
            <span className="truncate">Royal Standings</span>
          </h3>
          <span className="text-[11px] text-slate-400 shrink-0">{players.length} Players</span>
        </div>

        <div className="space-y-2">
          {sorted.map((p, idx) => {
            const isMe = p.id === currentViewerId;
            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition ${
                  isMe
                    ? 'bg-amber-400/10 border-amber-400/40'
                    : 'bg-white/[0.02] border-white/5'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-5 text-center text-xs font-bold ${
                      idx === 0 ? 'text-amber-300' : idx === 1 ? 'text-slate-300' : 'text-slate-500'
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  <AvatarBadge avatar={p.avatar} size="xs" isBot={p.isBot} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-semibold text-white truncate min-w-0">
                        {p.name}
                      </span>
                      {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200 font-semibold shrink-0">
                          You
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="font-display font-bold text-amber-300 text-sm shrink-0">
                  {p.score ?? 0}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {roundHistory.length > 0 && (
        <div className="pt-3 border-t border-white/10">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-2.5">
            <History className="w-3.5 h-3.5 text-amber-400/80" />
            Round Log
          </h4>
          <div className="space-y-2 max-h-48 overflow-y-auto overscroll-contain pr-1">
            {[...roundHistory].reverse().map((r) => {
              const kallan = players.find((p) => p.id === r.kallanId);
              const police = players.find((p) => p.id === r.policeId);
              return (
                <div
                  key={r.roundNumber}
                  className="p-2.5 rounded-xl bg-white/[0.025] border border-white/5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-200 shrink-0">Round {r.roundNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                        r.caught
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {r.caught ? 'Kallan Caught' : 'Kallan Escaped'}
                    </span>
                  </div>
                  <p className="text-slate-400 break-words">
                    {r.caught ? (
                      <>
                        <span className="text-cyan-300">{police?.name || 'Police'}</span> named{' '}
                        <span className="text-rose-300">{kallan?.name || 'the Kallan'}</span>
                      </>
                    ) : (
                      <>
                        <span className="text-rose-300">{kallan?.name || 'The Kallan'}</span> stayed
                        sealed
                      </>
                    )}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {r.discovery?.picks ?? (r.discovery?.steps || []).length} searches •{' '}
                    {r.discovery?.swaps ?? (r.discovery?.swapHistory || []).length} chits swapped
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
