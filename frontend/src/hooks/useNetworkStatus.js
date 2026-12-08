import { useEffect, useState } from 'react';

/**
 * `navigator.onLine` only reports "no network interface", not server reachability, so
 * the UI uses it to set expectations rather than to decide whether an action can succeed.
 */
export default function useNetworkStatus() {
  const [online, setOnline] = useState(() => navigator.onLine !== false);

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  return online;
}
