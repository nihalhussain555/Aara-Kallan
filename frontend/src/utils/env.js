const rawApiUrl = import.meta.env.VITE_API_URL;
const rawSocketUrl = import.meta.env.VITE_SOCKET_URL;

function normalizeBaseUrl(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
}

export const API_URL = normalizeBaseUrl(rawApiUrl);
export const SOCKET_URL = normalizeBaseUrl(rawSocketUrl) || API_URL;

/**
 * ICE servers for voice chat. Public STUN is enough for most networks; a TURN relay
 * is only needed for peers behind symmetric NAT, and must be self-hosted because
 * neither Vercel nor Render provides one. Credentials here are client-visible by
 * design, so use short-lived/ephemeral TURN credentials if you add a relay.
 */
const turnUrl = typeof import.meta.env.VITE_TURN_URL === 'string'
  ? import.meta.env.VITE_TURN_URL.trim()
  : '';

export const ICE_SERVERS = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ...(turnUrl
    ? [
        {
          urls: turnUrl,
          ...(import.meta.env.VITE_TURN_USERNAME ? { username: String(import.meta.env.VITE_TURN_USERNAME) } : {}),
          ...(import.meta.env.VITE_TURN_CREDENTIAL ? { credential: String(import.meta.env.VITE_TURN_CREDENTIAL) } : {}),
        },
      ]
    : []),
];

export function buildApiUrl(path = '') {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return API_URL ? `${API_URL}${cleanPath}` : cleanPath;
}
