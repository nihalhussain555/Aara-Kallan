import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BellRing,
  BookOpen,
  Bot,
  Crown,
  Download,
  Menu,
  Users,
  Volume2,
  VolumeX,
  X,
  ArrowRight,
  Home,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ALERT_OPTIONS } from '../utils/alertSettings';

const ROOM_PATH = (room) =>
  room.status === 'LOBBY'
    ? `/lobby/${room.code}`
    : room.status === 'GAME_OVER'
      ? `/results/${room.code}`
      : `/game/${room.code}`;

export default function Navbar({
  onOpenRules,
  muted,
  onToggleMute,
  alertSeconds,
  onAlertSecondsChange,
  activeRoom,
  online = true,
  canInstall = false,
  onInstall,
}) {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // The drawer is a full-screen-ish overlay: freeze the page behind it and let
  // Escape / any navigation close it, so it can never strand the player.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const roomHref = activeRoom ? ROOM_PATH(activeRoom) : null;

  const drawerLinkClass = (path) =>
    `flex items-center gap-3 px-4 py-3.5 rounded-xl text-base font-semibold transition-colors ${
      location.pathname === path
        ? 'bg-amber-400/15 text-amber-200 border border-amber-400/35'
        : 'text-slate-200 border border-transparent hover:bg-white/5'
    }`;

  const navLinkClass = (path) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
      location.pathname === path
        ? 'bg-amber-400/15 text-amber-300 border border-amber-400/35'
        : 'text-slate-300 hover:text-amber-200 hover:bg-white/5'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-amber-400/20 bg-[#050814] sm:bg-[#050814]/90 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)]">
      <div className="max-w-7xl mx-auto px-3 xs:px-4 sm:px-6 h-[var(--nav-bar)] flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2 group shrink-0 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 shadow-lg shadow-amber-500/20 group-hover:scale-105 transition-transform shrink-0">
            <div className="w-full h-full rounded-[10px] bg-[#080d1a] flex items-center justify-center">
              <Crown className="w-5 h-5 text-amber-400" />
            </div>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display text-base sm:text-lg font-extrabold tracking-wider text-white whitespace-nowrap">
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

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop keeps the live-room shortcut and alert picker inline. */}
          {activeRoom && (
            <Link
              to={roomHref}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs font-semibold hover:bg-amber-400/25 transition-colors whitespace-nowrap"
            >
              Room {activeRoom.code}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}

          <div className="hidden lg:flex items-center gap-1.5 px-2 py-1.5 rounded-lg border border-white/10 bg-white/5 text-slate-300">
            <BellRing className="w-4 h-4" aria-hidden="true" />
            <select
              value={alertSeconds}
              onChange={(event) => onAlertSecondsChange(Number(event.target.value))}
              aria-label="Countdown alert interval"
              title="Countdown alerts"
              className="bg-transparent text-sm font-semibold outline-none cursor-pointer text-slate-200"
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
            onClick={onInstall}
            hidden={!canInstall}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-200 text-xs font-bold hover:bg-amber-400/25 transition-colors cursor-pointer whitespace-nowrap"
            title="Install Aara Kallan as an app"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline">Install app</span>
          </button>

          {/* Phones get the full-width offline banner instead, so the header stays clear. */}
          <span
            className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${
              online
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
            }`}
            title={online ? 'Connected' : 'No internet connection'}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">{online ? 'Online' : 'Offline'}</span>
          </span>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Sound Off' : 'Sound On'}
            className="w-11 h-11 sm:w-auto sm:h-auto p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-amber-300 hover:border-amber-400/30 transition-colors cursor-pointer grid place-items-center"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="lg:hidden w-11 h-11 p-2 rounded-lg border border-white/10 bg-white/5 text-slate-200 hover:text-amber-300 hover:border-amber-400/30 transition-colors cursor-pointer grid place-items-center"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-x-0 top-[var(--nav-h)] bottom-0 bg-slate-950/70 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-nav"
            className="lg:hidden absolute inset-x-0 top-[var(--nav-h)] z-50 animate-menu-in"
          >
            <div className="mx-2 xs:mx-3 rounded-2xl bg-[#0a1124] kasavu-border p-2.5 space-y-1.5 shadow-2xl max-h-[calc(100dvh-var(--nav-h)-1rem)] overflow-y-auto overscroll-contain">
              {roomHref && (
                <Link to={roomHref} className={drawerLinkClass(location.pathname)}>
                  <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 grid place-items-center shrink-0">
                    <ArrowRight className="w-4 h-4 text-amber-300" />
                  </span>
                  <span className="flex-1 min-w-0">
                    Back to Room
                    <span className="block font-display text-xs tracking-[0.2em] text-amber-300/90">
                      {activeRoom.code}
                    </span>
                  </span>
                </Link>
              )}

              <Link to="/" className={drawerLinkClass('/')}>
                <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 grid place-items-center shrink-0">
                  <Home className="w-4 h-4 text-amber-300" />
                </span>
                Home
              </Link>
              <Link to="/friends" className={drawerLinkClass('/friends')}>
                <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 grid place-items-center shrink-0">
                  <Users className="w-4 h-4 text-amber-300" />
                </span>
                Play with Friends
              </Link>
              <Link to="/ai" className={drawerLinkClass('/ai')}>
                <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 grid place-items-center shrink-0">
                  <Bot className="w-4 h-4 text-amber-300" />
                </span>
                Play with AI
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRules();
                }}
                className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-base font-semibold text-slate-200 border border-transparent hover:bg-white/5 transition-colors cursor-pointer text-left"
              >
                <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 grid place-items-center shrink-0">
                  <BookOpen className="w-4 h-4 text-amber-300" />
                </span>
                How to Play
              </button>

              {canInstall && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onInstall();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3.5 rounded-xl text-base font-semibold text-amber-200 bg-amber-400/10 border border-amber-400/35 hover:bg-amber-400/20 transition-colors cursor-pointer text-left"
                >
                  <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 grid place-items-center shrink-0">
                    <Download className="w-4 h-4 text-amber-300" />
                  </span>
                  Install app
                </button>
              )}

              <div className="pt-1.5 mt-1.5 border-t border-white/10 flex items-center justify-between gap-3 px-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-300 min-w-0">
                  <BellRing className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  Countdown alerts
                </span>
                <select
                  value={alertSeconds}
                  onChange={(event) => onAlertSecondsChange(Number(event.target.value))}
                  aria-label="Countdown alert interval"
                  className="rounded-xl bg-slate-950 border border-amber-400/30 px-3 py-2 text-base font-semibold text-amber-200 outline-none cursor-pointer"
                >
                  {ALERT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} className="bg-[#0b1226]">
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
