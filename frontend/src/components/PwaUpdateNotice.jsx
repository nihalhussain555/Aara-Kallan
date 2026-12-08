import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

// How often a long-lived tab asks the server whether a newer build exists.
const VERSION_POLL_MS = 60 * 60 * 1000;

/**
 * Registers the service worker and surfaces two moments to the player: the app is
 * ready to work offline, or a newer version is waiting. An update is never applied
 * on its own — while a match is running the notice stays informational so the
 * page reload cannot drop the player out of a live round.
 */
export default function PwaUpdateNotice({ inActiveMatch }) {
  const registrationRef = useRef(null);
  const [dismissed, setDismissed] = useState(false);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedRefresh() {
      setDismissed(false);
    },
    onOfflineReady() {
      setDismissed(false);
    },
    onRegisteredSW(_swUrl, registration) {
      registrationRef.current = registration;
    },
    onRegisterError(error) {
      console.warn('[pwa] service worker registration failed', error);
    },
  });

  useEffect(() => {
    const registration = registrationRef.current;
    if (!registration) return undefined;
    const timer = setInterval(() => {
      registration.update().catch(() => {});
    }, VERSION_POLL_MS);
    return () => clearInterval(timer);
  }, []);

  if (dismissed) return null;

  if (needRefresh) {
    return (
      <div className="border-b border-amber-400/30 bg-amber-500/15 text-amber-100">
        <div className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="flex items-center gap-2 text-[12px] xs:text-[13px] font-semibold min-w-0">
            <Download className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              {inActiveMatch
                ? 'A new version is ready. It will apply once your match ends.'
                : 'A new version of Aara Kallan is ready to load.'}
            </span>
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => updateServiceWorker(true)}
              disabled={inActiveMatch}
              title={inActiveMatch ? 'Finish or leave your match first' : 'Reload with the new version'}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-[12px] xs:text-[13px] font-extrabold hover:brightness-110 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Update Now
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                setNeedRefresh(false);
              }}
              aria-label="Dismiss update notice"
              className="w-9 h-9 grid place-items-center rounded-lg text-amber-200/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (offlineReady) {
    return (
      <div className="border-b border-emerald-400/30 bg-emerald-500/15 text-emerald-100">
        <div className="max-w-7xl mx-auto px-3.5 xs:px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-[12px] xs:text-[13px] font-semibold min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" aria-hidden="true" />
            <span>Aara Kallan is cached and ready to open without a connection.</span>
          </p>
          <button
            type="button"
            onClick={() => {
              setDismissed(true);
              setOfflineReady(false);
            }}
            aria-label="Dismiss offline notice"
            className="w-9 h-9 grid place-items-center rounded-lg text-emerald-200/70 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
