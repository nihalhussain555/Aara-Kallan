const DISMISS_KEY = 'aara_kallan_install_dismissed_at';

/** Shared by every action that cannot succeed without the server. */
export const OFFLINE_ACTION_MESSAGE =
  'You appear to be offline. Creating a room, joining a room and starting an AI match all need an internet connection.';

// Chrome only fires `beforeinstallprompt` once per session and hides the in-product
// affordance afterwards, so a dismissal is remembered for a week rather than forever.
const REASK_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function isStandalone() {
  const modes = ['standalone', 'window-controls-overlay', 'minimal-ui'];
  if (typeof window === 'undefined') return false;
  if (modes.some((mode) => window.matchMedia?.(`(display-mode: ${mode})`)?.matches)) return true;
  // iOS Safari before 16.4 has no display-mode media query.
  return Boolean(window.navigator.standalone);
}

/**
 * Service workers need a secure context. `localhost` and `127.0.0.1` count as secure,
 * which is why local testing works over plain http.
 */
export function isServiceWorkerSupported() {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    (window.isSecureContext || ['localhost', '127.0.0.1'].includes(window.location.hostname))
  );
}

export function isInstallDismissed() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < REASK_AFTER_MS;
  } catch {
    return false;
  }
}

export function markInstallDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Ignore
  }
}

export function clearInstallDismissal() {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch {
    // Ignore
  }
}
