// Player-side countdown alert cadence. Alerts are derived from the server's absolute
// phase deadline, so every player of a room hears/sees them at the same moment while
// each client keeps its own preference.
const ALERT_KEY = 'aara_kallan_alert_interval';

export const DEFAULT_ALERT_SECONDS = 5;

/** Only the tail of a long phase is alerted, counting down from here. */
export const ALERT_WINDOW_SECONDS = 30;

export const ALERT_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 5, label: 'Every 5s' },
  { value: 10, label: 'Every 10s' },
  { value: 15, label: 'Every 15s' },
];

export function getAlertSeconds() {
  let raw = null;
  try {
    raw = localStorage.getItem(ALERT_KEY);
  } catch {
    return DEFAULT_ALERT_SECONDS;
  }
  if (raw === null) return DEFAULT_ALERT_SECONDS;
  const parsed = Number(raw);
  return ALERT_OPTIONS.some((o) => o.value === parsed) ? parsed : DEFAULT_ALERT_SECONDS;
}

export function setAlertSeconds(value) {
  const next = ALERT_OPTIONS.some((o) => o.value === value) ? value : DEFAULT_ALERT_SECONDS;
  try {
    localStorage.setItem(ALERT_KEY, String(next));
  } catch {
    // Ignore
  }
  return next;
}

/**
 * The first second of a phase worth alerting on: the largest multiple of `step`
 * inside the alert window that the phase actually has.
 */
export function alertStartSeconds(phaseDurationSeconds, step) {
  if (!step || phaseDurationSeconds <= 0) return 0;
  const window = Math.min(ALERT_WINDOW_SECONDS, phaseDurationSeconds);
  return Math.floor(window / step) * step;
}
