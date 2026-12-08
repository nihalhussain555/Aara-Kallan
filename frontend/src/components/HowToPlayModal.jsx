import React from 'react';
import { X, Crown, Shield, Search, EyeOff, Users } from 'lucide-react';
import { ROLE_UI } from '../utils/constants';

export default function HowToPlayModal({ open, onClose }) {
  if (!open) return null;

  const rolesList = [
    { key: 'RAJA', icon: Crown, color: 'text-amber-300' },
    { key: 'MANTRI', icon: Shield, color: 'text-indigo-300' },
    { key: 'POLICE', icon: Search, color: 'text-cyan-300' },
    { key: 'KALLAN', icon: EyeOff, color: 'text-rose-300' },
    { key: 'PRAJA', icon: Users, color: 'text-emerald-300' },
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
            The Five Royal Roles
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rolesList.map(({ key, icon: Icon, color }) => {
              const r = ROLE_UI[key];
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
              <strong className="text-white">Scratch Your Secret Chit:</strong> Every player is dealt a foiled role card. Scratch the silver coating with your finger or mouse — once enough of it is gone the chit opens and shows your role (4 players = 4 core roles; 5–10 players add Praja citizens). The court waits until everyone has scratched theirs.
            </li>
            <li>
              <strong className="text-white">Raja Takes the Throne:</strong> The Raja is revealed first and summons the court.
            </li>
            <li>
              <strong className="text-white">Secret Court Actions:</strong> The Mantri privately questions one player, while the Raja and every other player hold their alibis.
            </li>
            <li>
              <strong className="text-white">Police Identification:</strong> The Police get one chance to name the Kallan. A correct call ends the round instantly; a wrong call clears that player in public and the Kallan slips away — either way the round is over.
            </li>
            <li>
              <strong className="text-white">Mantri’s Accusation:</strong> Only if the Police let their countdown run out without naming anyone does the Mantri get to point out the Kallan.
            </li>
            <li>
              <strong className="text-white">Grand Reveal &amp; Scoring:</strong> All cards flip open! Catch the Kallan for full royal points—if the court misses, the Kallan steals the reward!
            </li>
          </ol>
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
