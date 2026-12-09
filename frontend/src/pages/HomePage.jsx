import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Bot,
  Crown,
  Sparkles,
  ShieldCheck,
  Search,
  EyeOff,
  Coins,
  ArrowRight,
  ChevronRight,
  Download,
} from 'lucide-react';
import RoleCard from '../components/RoleCard';
import { ROLES, ROLE_UI, roleUiFor } from '../utils/constants';

export default function HomePage({ canInstall = false, onInstall }) {
  const [previewRole, setPreviewRole] = useState(ROLES.KALLAN);
  const [cardFlipped, setCardFlipped] = useState(true);

  const roleKeys = [ROLES.RAJA, ROLES.RANI, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN, ROLES.PRAJA];

  return (
    <div className="pb-20">
      {/* Hero Section */}
      <section className="relative overflow-hidden pt-7 pb-12 sm:pt-16 sm:pb-24">
        <div className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5 sm:space-y-6">
            <div className="inline-flex items-start gap-2 px-3 py-2 xs:px-3.5 xs:py-1.5 rounded-xl xs:rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-[11px] xs:text-xs font-semibold tracking-wide">
              <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 xs:mt-0" />
              <span className="min-w-0 leading-snug">
                Traditional Malayalam Kallan Police • Online Multiplayer &amp; AI
              </span>
            </div>

            <div className="space-y-2.5 sm:space-y-3">
              <h1 className="font-display t-hero font-extrabold tracking-tight text-white">
                AARA{' '}
                <span className="bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500 bg-clip-text text-transparent">
                  KALLAN
                </span>
              </h1>
              <p className="font-ml text-lg sm:text-2xl font-bold text-amber-300/95 leading-snug">
                ആരാ കള്ളൻ? പിടിക്കാമോ നിനക്ക്!
              </p>
              <p className="text-[15px] sm:text-xl text-slate-300 font-medium leading-relaxed max-w-xl">
                Catch the thief if you can! Step into the royal Durbar, guard your secret chit,
                read every clue, and unmask the phantom Kallan before they slip away with the gold.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 pt-1 sm:pt-2">
              <Link
                to="/friends"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[52px] px-5 sm:px-7 py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 font-extrabold text-[15px] sm:text-base text-center shadow-xl shadow-amber-500/20 hover:brightness-110 active:scale-[0.99] transition"
              >
                <Users className="w-5 h-5 shrink-0" />
                Play with Friends
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>

              <Link
                to="/ai"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[52px] px-5 sm:px-7 py-3.5 sm:py-4 rounded-2xl bg-[#0e172e] border border-amber-400/40 text-amber-200 font-bold text-[15px] sm:text-base text-center hover:bg-amber-400/10 hover:border-amber-300 transition"
              >
                <Bot className="w-5 h-5 shrink-0 text-amber-300" />
                Play with AI
                <ChevronRight className="w-4 h-4 shrink-0" />
              </Link>
            </div>

            {canInstall && (
              <div className="flex flex-col xs:flex-row xs:items-center gap-2.5 xs:gap-3.5 max-w-xl rounded-2xl bg-amber-400/[0.07] border border-amber-400/25 p-3 xs:p-3.5">
                <span className="w-9 h-9 shrink-0 rounded-xl bg-amber-400/15 border border-amber-400/35 grid place-items-center">
                  <Download className="w-4 h-4 text-amber-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] xs:text-sm font-bold text-amber-200">
                    Install Aara Kallan
                  </p>
                  <p className="text-[11px] xs:text-xs text-slate-400 leading-snug">
                    Keep it on your home screen or desktop for full-screen play, even on a weak
                    connection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onInstall}
                  className="w-full xs:w-auto shrink-0 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-[13px] font-extrabold hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  Install
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5 xs:gap-4 pt-4 max-w-lg border-t border-white/10">
              <div className="min-w-0">
                <p className="font-display text-base xs:text-lg sm:text-xl font-bold text-amber-300 break-words">
                  4–10
                </p>
                <p className="text-[11px] xs:text-xs text-slate-400 leading-snug">
                  Players per room
                </p>
              </div>
              <div className="min-w-0">
                <p className="font-display text-base xs:text-lg sm:text-xl font-bold text-amber-300 break-words">
                  Real-Time
                </p>
                <p className="text-[11px] xs:text-xs text-slate-400 leading-snug">
                  6-char private codes
                </p>
              </div>
              <div className="min-w-0">
                <p className="font-display text-base xs:text-lg sm:text-xl font-bold text-amber-300 break-words">
                  Zero Login
                </p>
                <p className="text-[11px] xs:text-xs text-slate-400 leading-snug">
                  Instant guest play
                </p>
              </div>
            </div>
          </div>

          {/* Interactive Royal Card Showcase */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="relative w-full flex justify-center">
              <div className="absolute -inset-6 bg-amber-500/15 blur-3xl rounded-full pointer-events-none" />
              <RoleCard
                role={previewRole}
                revealed={cardFlipped}
                peekHint="Click card to flip"
                onTogglePeek={() => setCardFlipped((v) => !v)}
              />
            </div>

            <div className="flex flex-wrap justify-center gap-2 mt-5">
              {roleKeys.map((rk) => (
                <button
                  key={rk}
                  type="button"
                  aria-pressed={previewRole === rk}
                  onClick={() => {
                    setPreviewRole(rk);
                    setCardFlipped(true);
                  }}
                  className={`px-3.5 py-2 min-h-[40px] rounded-xl border text-[13px] font-bold transition cursor-pointer ${
                    previewRole === rk
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {ROLE_UI[rk].name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How to Play Section */}
      <section id="how-to-play" className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 py-10 sm:py-12">
        <div className="text-center max-w-2xl mx-auto mb-8 sm:mb-10">
          <span className="font-ml text-xs font-bold px-3 py-1 rounded-full bg-amber-400/10 text-amber-300 border border-amber-400/25 inline-block">
            എങ്ങനെ കളിക്കാം?
          </span>
          <h2 className="font-display t-section font-bold text-white mt-3">
            How the Royal Hunt Unfolds
          </h2>
          <p className="text-slate-400 text-sm sm:text-base mt-2 leading-relaxed">
            Every round brings fresh secret roles, quick deduction, and high-stakes bluffs.
          </p>
        </div>

        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-3.5 xs:gap-4 sm:gap-5">
          {[
            {
              step: '01',
              icon: Crown,
              title: 'Scratch & Crown the Raja',
              desc: 'Secret chits are dealt privately and everyone scratches theirs open. The Raja is the one public seat and starts the hunt.',
            },
            {
              step: '02',
              icon: Search,
              title: 'Climb the Ladder',
              desc: "Raja finds the Rani, the Rani finds the rank below, and each finder banks their own rank's points and takes the next search.",
            },
            {
              step: '03',
              icon: ShieldCheck,
              title: 'Miss? The Court Really Shuffles',
              desc: 'A wrong search scores nothing and swaps two sealed chits for real on the server, so the next deduction is genuinely harder.',
            },
            {
              step: '04',
              icon: Coins,
              title: 'Police vs Kallan & Score',
              desc: 'The final rung names the thief. Call it right and the Police is paid; miss and the Kallan keeps the escape prize. Then every chit flips open.',
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-2xl bg-[#0a1124]/90 kasavu-border p-4 xs:p-5 sm:p-6 flex flex-col gap-3 motion-safe:hover:-translate-y-1 transition-transform"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="w-11 h-11 shrink-0 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                  <item.icon className="w-5 h-5" />
                </div>
                <span className="font-display text-xl xs:text-2xl font-extrabold text-amber-400/30">
                  {item.step}
                </span>
              </div>
              <h3 className="font-display text-base xs:text-lg font-bold text-white leading-snug">
                {item.title}
              </h3>
              <p className="text-[13px] xs:text-sm text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Game Rules & Scoring */}
      <section id="rules" className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 pt-4 sm:pt-8">
        <div className="rounded-2xl xs:rounded-3xl bg-gradient-to-br from-[#0d152b] via-[#090f20] to-[#060914] kasavu-border p-4 xs:p-6 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-widest">
                <EyeOff className="w-4 h-4 shrink-0" />
                <span>Official Court Rules</span>
              </div>
              <h2 className="font-display text-xl xs:text-2xl lg:text-3xl font-bold text-white leading-snug">
                Balanced for 4 to 10 Players
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                With 4 players, every round deals one <strong>Raja</strong>, one <strong>Rani</strong>,
                one <strong>Police</strong>, and one <strong>Kallan</strong>. Larger rooms (5–10
                players) add a <strong>Mantri</strong>, sealed <strong>Praja</strong> decoys and any
                custom ranks the host writes, plus a Police patrol warrant so deduction stays sharp
                and fair.
              </p>
              <div className="p-4 rounded-2xl bg-amber-400/5 border border-amber-400/20 text-xs text-amber-200/90 space-y-1.5">
                <p className="font-bold text-amber-300">Fair Play Guarantee</p>
                <p>
                  All role shuffling, secret clues, turn timers, and score calculations happen
                  strictly on the server. Players only ever receive their own secret role until
                  the reveal phase.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3 xs:gap-3.5">
              {roleKeys.map((rk) => {
                const ui = roleUiFor(rk);
                return (
                  <div
                    key={rk}
                    className="p-3.5 xs:p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-2 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="min-w-0">
                        <span className="font-display font-bold text-white text-[15px] xs:text-base">
                          {ui.name}
                        </span>
                        <span className="ml-2 font-ml text-xs text-amber-300/90">
                          {ui.malayalam}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 ${ui.badge}`}
                      >
                        {ui.pointsLabel}
                      </span>
                    </div>
                    <p className="text-[13px] xs:text-sm text-slate-400 leading-relaxed">
                      {ui.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
