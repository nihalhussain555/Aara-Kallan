import React from 'react';
import { X, Crown, Users, Gem, Search, EyeOff, ScrollText } from 'lucide-react';
import { ROLES, roleUiFor } from '../utils/constants';

export default function HowToPlayModal({ open, onClose }) {
  if (!open) return null;

  const rolesList = [
    { key: ROLES.RAJA, icon: Crown, color: 'text-amber-300' },
    { key: ROLES.RANI, icon: Gem, color: 'text-pink-300' },
    { key: ROLES.MANTRI, icon: ScrollText, color: 'text-indigo-300' },
    { key: ROLES.POLICE, icon: Search, color: 'text-cyan-300' },
    { key: ROLES.KALLAN, icon: EyeOff, color: 'text-rose-300' },
    { key: ROLES.PRAJA, icon: Users, color: 'text-emerald-300' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm">
      {/* Sheet rises from the bottom on phones so it is reachable one-handed. */}
      <div className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl bg-[#0b1122] kasavu-border pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] px-4 xs:px-5 sm:p-8 shadow-2xl animate-sheet-up">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-11 h-11 grid place-items-center rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close rules"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2 pr-12">
          <span className="font-ml text-xs px-2.5 py-1 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30">
            കളി നിയമങ്ങൾ
          </span>
          <h2 className="font-display t-section font-bold text-white">How to Play Aara Kallan</h2>
        </div>
        <p className="text-sm text-slate-300 mb-6">
          A modern online adaptation of the beloved Malayalam parlor game <strong>Kallan Police</strong>.
          Each round deals a secret foiled chit. Scratch it open yourself — only you see your role until the grand reveal!
        </p>

        <div className="space-y-4 mb-6">
          <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
            The Royal Ladder
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rolesList.map(({ key, icon: Icon, color }) => {
              const r = roleUiFor(key);
              return (
                <div
                  key={key}
                  className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex gap-3 items-start"
                >
                  <div className={`p-2 rounded-lg bg-white/5 ${color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-sm">{r.name}</span>
                      <span className="font-ml text-xs text-amber-300/80">{r.malayalam}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{r.description}</p>
                    <span className="inline-block mt-1 text-[11px] font-semibold text-amber-300">
                      {r.pointsLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Round Flow (Steps 1–6)
          </h3>
          <ol className="space-y-2 text-sm text-slate-300 list-decimal list-inside">
            <li>
              <strong className="text-white">Scratch Your Secret Chit:</strong> Every seat is dealt a foiled role card. Scratch the silver coating with your finger or mouse — once enough of it is gone the chit opens, and only you see what is written on it. A four-seat court holds the Raja, Rani, Police and Kallan; bigger courts add the Mantri and sealed Praja decoys. The hunt begins once every chit is open.
            </li>
            <li>
              <strong className="text-white">The Raja Is Crowned:</strong> The Raja is the one public seat. He confirms the throne and takes the very first search.
            </li>
            <li>
              <strong className="text-white">Climb The Ladder:</strong> The Raja hunts the Rani, the Rani hunts the next rank down, and so on until the Police. Only the current chooser may search, and only sealed chits are offered.
            </li>
            <li>
              <strong className="text-white">A Miss Really Shuffles The Court:</strong> A wrong search reveals nothing, scores nothing, and swaps two players&rsquo; real chits on the server. Already-discovered ranks never move, so the hunt keeps narrowing.
            </li>
            <li>
              <strong className="text-white">The Police Ends The Round:</strong> On the final rung the Police names the Kallan. Correct — the Police banks their rank&rsquo;s points. Wrong — the Kallan banks the escape prize instead. Either way the round is over.
            </li>
            <li>
              <strong className="text-white">Grand Reveal &amp; Scoring:</strong> Every chit flips open, the server&rsquo;s award ledger is shown and the match standings update.
            </li>
          </ol>
        </div>

        <div className="mt-5 space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300">
            Who Earns What
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            A rank&rsquo;s points are paid to the player who <em>found</em> it, not to the player who
            held it. The host prices every rank before the match, so the Raja&rsquo;s crown may be
            worth 1,000 in one room and 1,200 in another. The Kallan is the exception — its value is
            the prize the thief keeps for surviving the Police&rsquo;s search.
          </p>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 font-bold text-sm hover:brightness-110 transition cursor-pointer"
          >
            Got It, Let’s Play!
          </button>
        </div>
      </div>
    </div>
  );
}
