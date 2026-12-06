const rawApiUrl = import.meta.env.VITE_API_URL;
const rawSocketUrl = import.meta.env.VITE_SOCKET_URL;

function normalizeBaseUrl(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
}

export const API_URL = normalizeBaseUrl(rawApiUrl);
export const SOCKET_URL = normalizeBaseUrl(rawSocketUrl) || API_URL;

export function buildApiUrl(path = '') {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return API_URL ? `${API_URL}${cleanPath}` : cleanPath;
}
