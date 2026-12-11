import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  Bot,
  Crown,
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

const STEPS = [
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
    desc: "The Raja hunts the Rani. Every correct search banks the value of the rank you were holding and passes the turn to the seat you just found — the hunt walks down one hand-off at a time.",
  },
  {
    step: '03',
    icon: ShieldCheck,
    title: 'Miss? Chits And Turns Trade',
    desc: 'A wrong search scores nothing: your chit swaps with the seat you named, and that player takes the turn hunting the very same rank.',
  },
  {
    step: '04',
    icon: Coins,
    title: 'Police vs Kallan & Score',
    desc: 'The final rung names the thief once. Call it right and the thief banks the value of your rank; miss and they keep their own bounty and walk. The caller scores nothing either way, then every chit flips open.',
  },
];

const FACTS = [
  { value: '4–10', label: 'Players per room' },
  { value: 'Real-Time', label: '6-char private codes' },
  { value: 'Zero Login', label: 'Instant guest play' },
];

export default function HomePage({ canInstall = false, onInstall }) {
  const [previewRole, setPreviewRole] = useState(ROLES.KALLAN);
  const [cardFlipped, setCardFlipped] = useState(true);

  const roleKeys = [ROLES.RAJA, ROLES.RANI, ROLES.MANTRI, ROLES.POLICE, ROLES.KALLAN, ROLES.PRAJA];

  return (
    <div className="pb-16 sm:pb-20">
      {/* Hero: the table itself, with one chit turned face up on it. */}
      <section className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 pt-8 pb-12 sm:pt-14 sm:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
          <div className="lg:col-span-7 space-y-5 sm:space-y-6">
            <span className="chip chip-felt text-[11px] xs:text-xs">
              Traditional Malayalam Kallan Police • Online Multiplayer &amp; AI
            </span>

            <div className="space-y-2.5 sm:space-y-3">
              <h1 className="t-hero text-ivory-50">
                AARA <span className="text-gold-400">KALLAN</span>
              </h1>
              <p className="font-ml text-lg sm:text-2xl font-bold text-gold-200 leading-snug">
                ആരാ കള്ളൻ? പിടിക്കാമോ നിനക്ക്!
              </p>
              <p className="text-[15px] sm:text-lg text-ivory-200/85 font-medium leading-relaxed max-w-xl">
                Catch the thief if you can! Step into the royal Durbar, guard your secret chit, read
                every clue, and unmask the phantom Kallan before they slip away with the gold.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 pt-1 sm:pt-2">
              <Link
                to="/friends"
                data-tour="play-friends"
                className="btn-action btn-gold w-full sm:w-auto min-h-[52px] px-6 sm:px-7 rounded-xl text-[15px] sm:text-base"
              >
                <Users className="w-5 h-5 shrink-0" />
                Play with Friends
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>

              <Link
                to="/ai"
                className="btn-action btn-ghost-felt w-full sm:w-auto min-h-[52px] px-6 sm:px-7 rounded-xl text-[15px] sm:text-base"
              >
                <Bot className="w-5 h-5 shrink-0 text-gold-300" />
                Play with AI
                <ChevronRight className="w-4 h-4 shrink-0" />
              </Link>
            </div>

            {canInstall && (
              <div className="panel-felt p-3 xs:p-3.5 flex flex-col xs:flex-row xs:items-center gap-2.5 xs:gap-3.5 max-w-xl">
                <span className="w-9 h-9 shrink-0 rounded-lg bg-gold-500/15 border border-gold-600/45 grid place-items-center">
                  <Download className="w-4 h-4 text-gold-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] xs:text-sm font-bold text-gold-100">Install Aara Kallan</p>
                  <p className="text-[11px] xs:text-xs text-ivory-300/80 leading-snug">
                    Keep it on your home screen or desktop for full-screen play, even on a weak
                    connection.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onInstall}
                  className="btn-gold w-full xs:w-auto shrink-0 inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg text-[13px] font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  Install
                </button>
              </div>
            )}

            <dl className="grid grid-cols-3 gap-2.5 xs:gap-4 pt-4 max-w-lg rule-felt">
              {FACTS.map((fact) => (
                <div key={fact.label} className="min-w-0">
                  <dt className="font-display text-base xs:text-lg sm:text-xl font-bold text-gold-300 break-words">
                    {fact.value}
                  </dt>
                  <dd className="text-[11px] xs:text-xs text-ivory-300/75 leading-snug">
                    {fact.label}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          {/* The showcase sits on a felt mat with a wood rim, the way a hand is laid out
              on a table — no glow behind it. */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full flex justify-center" data-tour="role-showcase">
              <div className="rounded-2xl border border-gold-600/30 bg-forest-950/45 p-4 xs:p-5 shadow-[inset_0_1px_0_rgba(244,235,221,0.06)]">
                <RoleCard
                  role={previewRole}
                  revealed={cardFlipped}
                  peekHint="Click card to flip"
                  onTogglePeek={() => setCardFlipped((v) => !v)}
                />
              </div>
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
                  className="btn-choice btn-choice-felt px-3.5 py-2 text-[13px]"
                >
                  {ROLE_UI[rk].name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How to Play */}
      <section id="how-to-play" className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 py-10 sm:py-12">
        <div className="text-center max-w-2xl mx-auto mb-7 sm:mb-9">
          <span className="chip chip-felt font-ml inline-block">എങ്ങനെ കളിക്കാം?</span>
          <h2 className="t-section font-bold text-ivory-50 mt-3">How the Royal Hunt Unfolds</h2>
          <p className="text-ivory-300/80 text-sm sm:text-base mt-2 leading-relaxed">
            Every round brings fresh secret roles, quick deduction, and high-stakes bluffs.
          </p>
        </div>

        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-3.5 xs:gap-4">
          {STEPS.map((item) => (
            <article
              key={item.step}
              className="panel p-4 xs:p-5 flex flex-col gap-2.5 motion-safe:hover:-translate-y-0.5 transition-transform"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="w-10 h-10 shrink-0 rounded-lg bg-gold-500/16 border border-gold-600/40 flex items-center justify-center text-gold-700">
                  <item.icon className="w-5 h-5" />
                </span>
                <span className="font-display text-xl xs:text-2xl font-extrabold text-gold-600/40 tnum">
                  {item.step}
                </span>
              </div>
              <h3 className="font-display text-[15px] xs:text-base font-bold text-ink leading-snug">
                {item.title}
              </h3>
              <p className="text-[13px] xs:text-sm text-ink-soft leading-relaxed">{item.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Game Rules & Scoring — one printed sheet pinned to the table. */}
      <section id="rules" className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 pt-2 sm:pt-6 pb-4">
        <div className="panel p-4 xs:p-6 sm:p-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="kicker flex items-center gap-2">
                <EyeOff className="w-4 h-4 shrink-0" />
                Official Court Rules
              </p>
              <h2 className="font-display text-xl xs:text-2xl lg:text-[1.75rem] font-bold text-ink leading-snug">
                Balanced for 4 to 10 Players
              </h2>
              <p className="text-sm text-ink-soft leading-relaxed">
                With 4 players, every round deals one <strong className="text-ink">Raja</strong>, one{' '}
                <strong className="text-ink">Rani</strong>, one <strong className="text-ink">Police</strong>,
                and one <strong className="text-ink">Kallan</strong>. Larger rooms (5–10 players) add a{' '}
                <strong className="text-ink">Mantri</strong>, sealed <strong className="text-ink">Praja</strong>{' '}
                decoys and any custom ranks the host writes, plus a Police patrol warrant so deduction
                stays sharp and fair.
              </p>
              <div className="panel-inset p-3.5 space-y-1.5 border-l-2 border-l-gold-600/70">
                <p className="kicker">Fair Play Guarantee</p>
                <p className="text-xs text-ink-soft leading-relaxed">
                  All role shuffling, secret clues, turn timers, and score calculations happen
                  strictly on the server. Players only ever receive their own secret role until the
                  reveal phase.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 xs:gap-3">
              {roleKeys.map((rk) => {
                const ui = roleUiFor(rk);
                return (
                  <div
                    key={rk}
                    className="panel-inset p-3.5 xs:p-4 flex flex-col justify-between gap-2 min-w-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <div className="min-w-0">
                        <span className="font-display font-bold text-ink text-[15px] xs:text-base">
                          {ui.name}
                        </span>
                        <span className="ml-2 font-ml text-xs" style={{ color: ui.accent }}>
                          {ui.malayalam}
                        </span>
                      </div>
                      <span className={`chip whitespace-nowrap shrink-0 ${ui.badge}`}>
                        {ui.pointsLabel}
                      </span>
                    </div>
                    <p className="text-[13px] xs:text-sm text-ink-soft leading-relaxed">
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
