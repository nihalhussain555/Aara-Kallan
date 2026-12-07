import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BellRing, BookOpen, Bot, Crown, Users, Volume2, VolumeX, ArrowRight } from 'lucide-react';
import { ALERT_OPTIONS } from '../utils/alertSettings';

export default function Navbar({
  onOpenRules,
  muted,
  onToggleMute,
  alertSeconds,
  onAlertSecondsChange,
  activeRoom,
}) {
  const location = useLocation();

  const navLinkClass = (path) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
      location.pathname === path
        ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
        : 'text-slate-300 hover:text-amber-200 hover:bg-white/5'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-amber-400/20 bg-[#050814]/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 group shrink-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 shadow-lg shadow-amber-500/20 group-hover:scale-105 transition-transform">
            <div className="w-full h-full rounded-[10px] bg-[#080d1a] flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-400" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-lg font-extrabold tracking-wider text-white whitespace-nowrap">
                AARA KALLAN
              </span>
              <span className="hidden lg:inline font-ml text-xs px-2 py-0.5 rounded-full bg-amber-400/10 text-amber-300 border border-amber-400/25 whitespace-nowrap">
                ആരാ കള്ളൻ?
              </span>
            </div>
            <p className="text-[11px] text-slate-400 -mt-0.5 hidden lg:block whitespace-nowrap">
              Catch the thief if you can!
            </p>
          </div>
        </Link>

        <nav className="hidden lg:flex items-center gap-1.5 whitespace-nowrap">
          <Link to="/" className={navLinkClass('/')}>
            Home
          </Link>
          <Link to="/friends" className={navLinkClass('/friends')}>
            <Users className="w-4 h-4" />
            Play with Friends
          </Link>
          <Link to="/ai" className={navLinkClass('/ai')}>
            <Bot className="w-4 h-4" />
            Play with AI
          </Link>
          <button
            type="button"
            onClick={onOpenRules}
            className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-300 hover:text-amber-200 hover:bg-white/5 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            Rules
          </button>
        </nav>

        <div className="flex items-center gap-2">
          {activeRoom && (
            <Link
              to={
                activeRoom.status === 'LOBBY'
                  ? `/lobby/${activeRoom.code}`
                  : activeRoom.status === 'GAME_OVER'
                  ? `/results/${activeRoom.code}`
                  : `/game/${activeRoom.code}`
              }
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs font-semibold hover:bg-amber-400/25 transition-colors"
            >
              Room {activeRoom.code}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}

          <div className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 text-slate-300">
            <BellRing className="w-4 h-4" aria-hidden="true" />
            <select
              value={alertSeconds}
              onChange={(event) => onAlertSecondsChange(Number(event.target.value))}
              aria-label="Countdown alert interval"
              title="Countdown alerts"
              className="bg-transparent text-xs font-semibold outline-none cursor-pointer text-slate-200"
            >
              {ALERT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} className="bg-[#0b1226]">
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Sound Off' : 'Sound On'}
            className="p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-amber-300 hover:border-amber-400/30 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            className="lg:hidden p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-amber-300 cursor-pointer"
            aria-label="How to Play"
          >
            <BookOpen className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
