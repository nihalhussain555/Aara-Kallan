import { io } from 'socket.io-client';
import { SOCKET_URL } from './env';

const SESSION_KEY = 'aara_kallan_session_v1';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL || undefined, {
      autoConnect: true,
      // WebSocket first, long polling as fallback for restrictive networks/proxies.
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      // A PaaS instance that slept must not leave the page hanging forever.
      timeout: 20000,
    });
  }
  return socketInstance;
}

export function emitAsync(event, payload = {}, timeoutMs = 8000) {
  const socket = getSocket();
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ ok: false, error: 'Server timed out. Please try again.' });
      }
    }, timeoutMs);

    socket.emit(event, payload, (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(response || { ok: false, error: 'Empty server response.' });
    });
  });
}

export function saveSession(session) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function loadSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}
