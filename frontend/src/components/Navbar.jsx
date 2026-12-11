import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BellRing,
  BookOpen,
  Bot,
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
  onOpenHelp,
  soundVolume = 0.7,
  onSoundVolumeChange,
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
    `flex items-center gap-3 px-3.5 py-3.5 rounded-lg text-base font-semibold transition-colors ${
      location.pathname === path
        ? 'bg-gold-500/14 text-gold-200 border border-gold-600/40'
        : 'text-ivory-200 border border-transparent hover:bg-forest-700/60'
    }`;

  const navLinkClass = (path) =>
    `px-3 py-1.5 rounded-md text-sm font-semibold transition-colors flex items-center gap-1.5 ${
      location.pathname === path
        ? 'bg-gold-500/14 text-gold-200 border border-gold-600/40'
        : 'text-ivory-300/80 border border-transparent hover:text-gold-200 hover:bg-forest-700/50'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-forest-900 pt-[env(safe-area-inset-top,0px)]">
      <div className="max-w-7xl mx-auto px-3 xs:px-4 sm:px-6 h-[var(--nav-bar)] flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2.5 group shrink-0 min-w-0">
          {/* Brand mark: the same crown silhouette the boot splash prints, laid on
              a felt tile with a brass edge — not a gradient app icon. */}
          <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[9px] bg-forest-950 border border-gold-600/55 grid place-items-center shrink-0 group-hover:border-gold-500/80 transition-colors">
            <svg viewBox="0 0 64 64" className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true">
              <defs>
                <linearGradient id="nav-brass" x1="0" y1="0" x2="0.8" y2="1">
                  <stop offset="0" stopColor="#e0c287" />
                  <stop offset="0.55" stopColor="#c19a55" />
                  <stop offset="1" stopColor="#856230" />
                </linearGradient>
              </defs>
              <path
                d="M12 44L16 20L26 30L32 14L38 30L48 20L52 44H12Z"
                fill="url(#nav-brass)"
                stroke="#856230"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <rect x="12" y="46.5" width="40" height="4" rx="1" fill="#856230" />
            </svg>
          </span>
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="font-display text-base sm:text-lg font-bold tracking-[0.13em] text-ivory-100 whitespace-nowrap">
                AARA KALLAN
              </span>
              <span className="hidden lg:inline font-ml text-xs px-2 py-0.5 rounded-md bg-forest-800 text-gold-300 border border-gold-600/30 whitespace-nowrap">
                ആരാ കള്ളൻ?
              </span>
            </span>
            <p className="text-[11px] text-ivory-300/60 -mt-0.5 hidden lg:block whitespace-nowrap">
              Catch the thief if you can!
            </p>
          </span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1 whitespace-nowrap">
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
            className="px-3 py-1.5 rounded-md text-sm font-semibold text-ivory-300/80 border border-transparent hover:text-gold-200 hover:bg-forest-700/50 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            How to Play
          </button>
          <label className="hidden xl:flex items-center gap-2 px-2 py-1.5 rounded-md border border-gold-600/25 text-ivory-300" title="Sound volume">
            <span className="text-[11px] font-semibold">Vol</span>
            <input type="range" min="0" max="1" step="0.05" value={soundVolume} onChange={(event) => onSoundVolumeChange(Number(event.target.value))} aria-label="Sound volume" className="w-20 accent-gold-500" />
          </label>
          <button type="button" data-tour="help" onClick={onOpenHelp} className="px-3 py-1.5 rounded-md text-sm font-semibold text-ivory-300/80 hover:text-gold-200 hover:bg-forest-700/50 flex items-center gap-1.5"><BookOpen className="w-4 h-4"/>Help</button>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Desktop keeps the live-room shortcut and alert picker inline. */}
          {activeRoom && (
            <Link
              to={roomHref}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gold-500/16 border border-gold-600/45 text-gold-200 text-xs font-bold hover:bg-gold-500/26 transition-colors whitespace-nowrap"
            >
              Room {activeRoom.code}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}

          <div className="hidden lg:flex items-center gap-1.5 px-2 py-1.5 rounded-md border border-gold-600/30 bg-forest-800 text-ivory-200">
            <BellRing className="w-4 h-4 text-gold-400" aria-hidden="true" />
            <select
              value={alertSeconds}
              onChange={(event) => onAlertSecondsChange(Number(event.target.value))}
              aria-label="Countdown alert interval"
              title="Countdown alerts"
              className="bg-transparent text-sm font-semibold outline-none cursor-pointer text-ivory-100"
            >
              {ALERT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} className="bg-forest-800">
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onInstall}
            hidden={!canInstall}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gold-500/16 border border-gold-600/45 text-gold-200 text-xs font-bold hover:bg-gold-500/26 transition-colors cursor-pointer whitespace-nowrap"
            title="Install Aara Kallan as an app"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="hidden xl:inline">Install app</span>
          </button>

          {/* Phones get the full-width offline banner instead, so the header stays clear. */}
          <span
            className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-bold whitespace-nowrap ${
              online
                ? 'border-forest-500/50 bg-forest-500/20 text-forest-200'
                : 'border-burgundy-500/55 bg-burgundy-600/25 text-burgundy-200'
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
            className="w-11 h-11 sm:w-10 sm:h-10 p-2 rounded-md btn-ghost-felt text-ivory-200 hover:text-gold-200 transition-colors cursor-pointer grid place-items-center"
          >
            {muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="lg:hidden w-11 h-11 p-2 rounded-md btn-ghost-felt text-ivory-100 hover:text-gold-200 transition-colors cursor-pointer grid place-items-center"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* The rim of the table, drawn under the chrome. */}
      <div className="h-[3px] wood-rail" />

      {menuOpen && (
        <>
          <div
            className="lg:hidden fixed inset-x-0 top-[var(--nav-h)] bottom-0 bg-forest-950/75"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-nav"
            className="lg:hidden absolute inset-x-0 top-[calc(var(--nav-h)+3px)] z-50 animate-menu-in"
          >
            <div className="mx-2 xs:mx-3 panel-felt p-2.5 space-y-1.5 shadow-lift max-h-[calc(100dvh-var(--nav-h)-1.5rem)] overflow-y-auto overscroll-contain">
              {roomHref && (
                <Link to={roomHref} className={drawerLinkClass(location.pathname)}>
                  <span className="w-8 h-8 rounded-md bg-gold-500/16 border border-gold-600/45 grid place-items-center shrink-0">
                    <ArrowRight className="w-4 h-4 text-gold-300" />
                  </span>
                  <span className="flex-1 min-w-0">
                    Back to Room
                    <span className="block font-display text-xs tracking-[0.2em] text-gold-300/90">
                      {activeRoom.code}
                    </span>
                  </span>
                </Link>
              )}

              <Link to="/" className={drawerLinkClass('/')}>
                <span className="w-8 h-8 rounded-md bg-forest-800 border border-gold-600/25 grid place-items-center shrink-0">
                  <Home className="w-4 h-4 text-gold-300" />
                </span>
                Home
              </Link>
              <Link to="/friends" className={drawerLinkClass('/friends')}>
                <span className="w-8 h-8 rounded-md bg-forest-800 border border-gold-600/25 grid place-items-center shrink-0">
                  <Users className="w-4 h-4 text-gold-300" />
                </span>
                Play with Friends
              </Link>
              <Link to="/ai" className={drawerLinkClass('/ai')}>
                <span className="w-8 h-8 rounded-md bg-forest-800 border border-gold-600/25 grid place-items-center shrink-0">
                  <Bot className="w-4 h-4 text-gold-300" />
                </span>
                Play with AI
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRules();
                }}
                className="w-full flex items-center gap-3 px-3.5 py-3.5 rounded-lg text-base font-semibold text-ivory-200 border border-transparent hover:bg-forest-700/60 transition-colors cursor-pointer text-left"
              >
                <span className="w-8 h-8 rounded-md bg-forest-800 border border-gold-600/25 grid place-items-center shrink-0">
                  <BookOpen className="w-4 h-4 text-gold-300" />
                </span>
                How to Play
              </button>
              <button type="button" data-tour="help" onClick={() => { setMenuOpen(false); onOpenHelp?.(); }} className="w-full flex items-center gap-3 px-3.5 py-3.5 rounded-lg text-base font-semibold text-ivory-200 hover:bg-forest-700/60 text-left"><span className="w-8 h-8 rounded-md bg-forest-800 border border-gold-600/25 grid place-items-center"><BookOpen className="w-4 h-4 text-gold-300"/></span>Help & updates</button>

              {canInstall && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onInstall();
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-3.5 rounded-lg text-base font-semibold text-gold-200 bg-gold-500/12 border border-gold-600/35 hover:bg-gold-500/22 transition-colors cursor-pointer text-left"
                >
                  <span className="w-8 h-8 rounded-md bg-gold-500/16 border border-gold-600/45 grid place-items-center shrink-0">
                    <Download className="w-4 h-4 text-gold-300" />
                  </span>
                  Install app
                </button>
              )}

              <div className="pt-2 mt-2 border-t border-gold-600/25 flex items-center justify-between gap-3 px-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-ivory-200 min-w-0">
                  <BellRing className="w-4 h-4 text-gold-400 shrink-0" aria-hidden="true" />
                  Countdown alerts
                </span>
                <select
                  value={alertSeconds}
                  onChange={(event) => onAlertSecondsChange(Number(event.target.value))}
                  aria-label="Countdown alert interval"
                  className="rounded-md bg-forest-950 border border-gold-600/35 px-3 py-2 text-base font-semibold text-gold-200 outline-none cursor-pointer"
                >
                  {ALERT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value} className="bg-forest-800">
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pt-2 flex items-center justify-between gap-3 px-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-ivory-200"><Volume2 className="w-4 h-4 text-gold-400"/>Sound volume</span>
                <input type="range" min="0" max="1" step="0.05" value={soundVolume} onChange={(event) => onSoundVolumeChange(Number(event.target.value))} aria-label="Sound volume" className="w-28 accent-gold-500" />
              </div>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
