// Derives the server wall-clock from every state push the backend sends, so all
// clients count down against the same authoritative deadline regardless of the
// clock on the visitor's machine.
let offsetMs = 0;
let synced = false;

export function syncServerTime(serverTime) {
  if (typeof serverTime !== 'number' || !Number.isFinite(serverTime)) return;
  offsetMs = serverTime - Date.now();
  synced = true;
}

export function isSynced() {
  return synced;
}

export function serverNow() {
  return Date.now() + offsetMs;
}

export function remainingSeconds(deadline) {
  if (!deadline) return 0;
  return Math.max(0, Math.ceil((deadline - serverNow()) / 1000));
}

/**
 * Remaining seconds of the decision clock itself. A phase may be scheduled to *start* in
 * the future (the between-turn transition), and the chooser's clock should read its full
 * duration during that freeze rather than counting the pause down.
 */
export function effectiveRemainingSeconds(deadline, startedAt) {
  if (!deadline) return 0;
  const tickFrom = Math.max(serverNow(), startedAt || 0);
  return Math.max(0, Math.ceil((deadline - tickFrom) / 1000));
}

export function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
