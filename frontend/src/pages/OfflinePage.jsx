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
      <div className="panel p-5 xs:p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center gap-3">
          <span
            className={`w-16 h-16 xs:w-20 xs:h-20 rounded-2xl grid place-items-center border ${
              online
                ? 'bg-forest-500/10 border-forest-500/45 text-forest-700'
                : 'bg-burgundy-600/8 border-burgundy-500/40 text-burgundy-700'
            }`}
          >
            {online ? <Wifi className="w-9 h-9" /> : <CloudOff className="w-9 h-9" />}
          </span>
          <h1 className="font-display t-page font-bold text-ink">
            {online ? 'You are back online' : "You're offline"}
          </h1>
          <p className="text-ink-muted text-[13px] xs:text-sm max-w-md">
            {online ? (
              'The connection is restored. Head back to the Durbar whenever you are ready.'
            ) : (
              <>
                <span className="font-ml text-gold-700">ആരാ കള്ളൻ?</span> needs the internet to
                deal secret chits and keep every player in sync.
              </>
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="panel-inset p-4 space-y-2.5">
            <h2 className="font-display text-[13px] font-bold uppercase tracking-widest text-forest-700">
              Still available
            </h2>
            <ul className="space-y-2">
              {OFFLINE_WORKS.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] text-ink-soft">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-forest-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="panel-inset p-4 space-y-2.5">
            <h2 className="font-display text-[13px] font-bold uppercase tracking-widest text-burgundy-700">
              Needs a connection
            </h2>
            <ul className="space-y-2">
              {NEEDS_CONNECTION.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[13px] text-ink-soft">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-burgundy-500" />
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
            className="btn-action btn-gold w-full sm:w-auto gap-2 min-h-[52px] px-5 rounded-xl text-[15px] font-extrabold active:scale-[0.99] cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Try again
          </button>
          <Link
            to="/"
            className="btn-action btn-paper w-full sm:w-auto gap-2 min-h-[52px] px-5 rounded-xl text-[15px] font-bold"
          >
            <Home className="w-4 h-4" />
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
