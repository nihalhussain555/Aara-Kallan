import React from 'react';
import { X, Crown, Users, Gem, Search, EyeOff, ScrollText } from 'lucide-react';
import { ROLES, roleUiFor } from '../utils/constants';

/**
 * The house rules, printed as a paper sheet laid on the table rather than a dark modal:
 * headings are engraved caps, ranks carry their chit's own ink.
 */
export default function HowToPlayModal({ open, onClose }) {
  if (!open) return null;

  const rolesList = [
    { key: ROLES.RAJA, icon: Crown },
    { key: ROLES.RANI, icon: Gem },
    { key: ROLES.MANTRI, icon: ScrollText },
    { key: ROLES.POLICE, icon: Search },
    { key: ROLES.KALLAN, icon: EyeOff },
    { key: ROLES.PRAJA, icon: Users },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-forest-950/80">
      {/* Sheet rises from the bottom on phones so it is reachable one-handed. */}
      <div className="panel relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-xl shadow-lift pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] px-4 xs:px-5 sm:p-8 animate-sheet-up">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 w-11 h-11 grid place-items-center rounded-lg text-ink-muted hover:text-ink hover:bg-ink/5 cursor-pointer"
          aria-label="Close rules"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-2 pr-12">
          <span className="chip font-ml">කളി නിയමങ്ങൾ</span>
          <h2 className="t-section font-bold text-ink">How to Play Aara Kallan</h2>
        </div>
        <p className="text-sm text-ink-soft mb-6 leading-relaxed">
          A modern online adaptation of the beloved Malayalam parlor game{' '}
          <strong className="text-ink">Kallan Police</strong>. Each round deals a secret foiled chit.
          Scratch it open yourself — only you see your role until the grand reveal!
        </p>

        <div className="space-y-3 mb-6">
          <h3 className="kicker">The Royal Ladder</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rolesList.map(({ key, icon: Icon }) => {
              const r = roleUiFor(key);
              return (
                <div key={key} className="panel-inset p-3 flex gap-2.5 items-start">
                  <span
                    className="w-8 h-8 shrink-0 grid place-items-center rounded-md border"
                    style={{
                      color: r.accent,
                      borderColor: `${r.accent}55`,
                      backgroundColor: `${r.accent}14`,
                    }}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-sm font-bold text-ink">{r.name}</span>
                      <span className="font-ml text-[11px]" style={{ color: r.accent }}>
                        {r.malayalam}
                      </span>
                    </div>
                    <p className="text-xs text-ink-soft mt-0.5 leading-relaxed">{r.description}</p>
                    <span className="inline-block mt-1 text-[11px] font-bold text-gold-800">
                      {r.pointsLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="kicker">Round Flow (Steps 1–6)</h3>
          <ol className="space-y-2 text-sm text-ink-soft list-decimal list-inside marker:font-display marker:font-bold marker:text-gold-700">
            <li>
              <strong className="text-ink">Scratch Your Secret Chit:</strong> Every seat is dealt a
              foiled role card. Scratch the silver coating with your finger or mouse — half of it is
              enough, and the chit flips open the moment you get there. Only you see what is written
              on it. A four-seat court holds the Raja, Rani, Police and Kallan; bigger courts add the
              Mantri and sealed Praja decoys. The hunt begins once every chit is open.
            </li>
            <li>
              <strong className="text-ink">The Raja Is Crowned:</strong> The Raja is the one public
              seat. He confirms the throne and takes the very first search.
            </li>
            <li>
              <strong className="text-ink">Climb The Ladder:</strong> The Raja starts by hunting the
              Rani. Name the right seat and that rank&rsquo;s chit moves onto your seat, you bank the
              value of the rank you were holding, and you go straight on down the ladder &mdash; one
              hunter can clear the whole court. Only the current chooser may search, and only sealed
              chits are offered.
            </li>
            <li>
              <strong className="text-ink">A Miss Trades Chits And Turns:</strong> A wrong search
              reveals nothing and scores nothing. Your chit and theirs are simply exchanged, so the
              player you searched now holds the hunter&rsquo;s rank, takes the turn, and hunts the very
              same target. Only those two cards ever move.
            </li>
            <li>
              <strong className="text-ink">The Police Ends The Round:</strong> On the final rung the
              Police names one seat and the round closes there. Correct &mdash; &ldquo;Police Caught
              Kallan!&rdquo; and the Police banks their rank&rsquo;s points. Wrong &mdash;
              &ldquo;Kallan Escaped!&rdquo; and nobody is paid for the call. No chit is exchanged on
              that miss and there is no second guess.
            </li>
            <li>
              <strong className="text-ink">Grand Reveal &amp; Scoring:</strong> Every chit flips open,
              the server&rsquo;s award ledger is shown and the match standings update.
            </li>
          </ol>
        </div>

        <div className="mt-5 space-y-2">
          <h3 className="kicker">Who Earns What</h3>
          <p className="text-sm text-ink-soft leading-relaxed">
            A rank&rsquo;s points are paid to the player who <em>found</em> it, not to the player who
            held it. The host prices every rank before the match, so the Raja&rsquo;s crown may be
            worth 1,000 in one room and 1,200 in another. The Kallan is the exception in both
            directions: it is never priced, never paid, and scores nothing whether it is caught or
            escapes.
          </p>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="btn-action btn-gold w-auto px-5"
          >
            Got It, Let’s Play!
          </button>
        </div>
      </div>
    </div>
  );
}
