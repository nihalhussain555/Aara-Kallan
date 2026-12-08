import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CloudOff, Home, RefreshCw, Wifi, XCircle } from 'lucide-react';
import useNetworkStatus from '../hooks/useNetworkStatus';

const OFFLINE_WORKS = [
  'How to Play and the full rules of the Durbar',
  'Your saved guest name, avatar and sound settings',
  'Every screen that was already loaded on this device',
];

const NEEDS_CONNECTION = [
  'Creating or joining a multiplayer room',
  'Starting an AI match',
  'Voice chat and live round timers',
];

export default function OfflinePage() {
  const online = useNetworkStatus();

  return (
    <div className="max-w-2xl mx-auto px-3.5 xs:px-4 sm:px-6 py-8 xs:py-10 sm:py-14">
      <div className="rounded-2xl xs:rounded-3xl bg-gradient-to-b from-[#0d162c]/95 to-[#070c18]/95 kasavu-border p-5 xs:p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center gap-3">
          <span
            className={`w-16 h-16 xs:w-20 xs:h-20 rounded-2xl grid place-items-center border ${
              online
                ? 'bg-emerald-400/10 border-emerald-400/40 text-emerald-300'
                : 'bg-rose-500/10 border-rose-400/40 text-rose-300'
            }`}
          >
            {online ? <Wifi className="w-9 h-9" /> : <CloudOff className="w-9 h-9" />}
          </span>
          <h1 className="font-display t-page font-bold text-white">
            {online ? 'You are back online' : "You're offline"}
          </h1>
          <p className="text-slate-400 text-[13px] xs:text-sm max-w-md">
            {online ? (
              'The connection is restored. Head back to the Durbar whenever you are ready.'
            ) : (
              <>
                <span className="font-ml text-amber-300/80">ആരാ കള്ളൻ?</span> needs the internet to
                deal secret chits and keep every player in sync.
              </>
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <h2 className="font-display text-[13px] font-bold uppercase tracking-widest text-emerald-300">
              Still available
            </h2>
            <ul className="space-y-2">
              {OFFLINE_WORKS.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] text-slate-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
            <h2 className="font-display text-[13px] font-bold uppercase tracking-widest text-rose-300">
              Needs a connection
            </h2>
            <ul className="space-y-2">
              {NEEDS_CONNECTION.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] text-slate-300">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400/80" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 font-extrabold text-[15px] shadow-lg shadow-amber-500/20 active:scale-[0.99] transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Try again
          </button>
          <Link
            to="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[52px] px-5 py-3.5 rounded-2xl bg-white/5 border border-white/15 text-slate-100 font-bold text-[15px] hover:bg-white/10 transition"
          >
            <Home className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
