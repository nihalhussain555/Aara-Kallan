import { useCallback, useEffect, useState } from 'react';
import {
  isInstallDismissed,
  isServiceWorkerSupported,
  isStandalone,
  markInstallDismissed,
} from '../utils/pwa';

/**
 * Owns the `beforeinstallprompt` event. Only one component may hold it, so this hook is
 * used once in App and the result is passed down to the buttons that offer installation.
 */
export default function useInstallPrompt() {
  const [deferredEvent, setDeferredEvent] = useState(null);
  const [installed, setInstalled] = useState(() => isStandalone());

  useEffect(() => {
    const onBeforeInstallPrompt = (event) => {
      // Preventing the default keeps the browser's own install UI from firing and
      // hands us the event so an in-app button can trigger it later.
      event.preventDefault();
      setDeferredEvent(event);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredEvent) return 'unavailable';
    deferredEvent.prompt();
    const choice = await deferredEvent.userChoice.catch(() => ({ outcome: 'failed' }));
    if (choice?.outcome !== 'accepted') markInstallDismissed();
    setDeferredEvent(null);
    return choice?.outcome || 'failed';
  }, [deferredEvent]);

  const dismissInstall = useCallback(() => {
    markInstallDismissed();
    setDeferredEvent(null);
  }, []);

  return {
    canInstall: Boolean(deferredEvent) && !installed && !isInstallDismissed(),
    installed,
    // Surfaced so the UI can explain why install is unavailable (e.g. plain http).
    swSupported: isServiceWorkerSupported(),
    promptInstall,
    dismissInstall,
  };
}
