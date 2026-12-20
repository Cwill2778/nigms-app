import { useState, useEffect, useCallback, useSyncExternalStore } from 'react';

const DISMISS_KEY = 'nips_pwa_install_dismissed';

// Module-level store so late-mounted components still receive `beforeinstallprompt`
let capturedPrompt = null;
const promptListeners = new Set();

function subscribePrompt(listener) {
  promptListeners.add(listener);
  return () => promptListeners.delete(listener);
}

function getPromptSnapshot() {
  return capturedPrompt;
}

function notifyPromptListeners() {
  for (const fn of promptListeners) {
    fn();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    capturedPrompt = e;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    capturedPrompt = null;
    notifyPromptListeners();
  });
}

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    window.navigator?.standalone === true
  );
}

function detectIosSafari() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;
  const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  return isSafari;
}

function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function usePwaInstall() {
  const deferredPrompt = useSyncExternalStore(subscribePrompt, getPromptSnapshot, () => null);
  const [isStandalone, setIsStandalone] = useState(() => detectStandalone());
  const [dismissed, setDismissed] = useState(() => readDismissed());
  const isIosSafari = detectIosSafari();

  useEffect(() => {
    const mq = window.matchMedia?.('(display-mode: standalone)');
    const onModeChange = () => setIsStandalone(detectStandalone());
    mq?.addEventListener?.('change', onModeChange);

    const onInstalled = () => {
      setIsStandalone(true);
    };
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      mq?.removeEventListener?.('change', onModeChange);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setDismissed(true);
  }, []);

  const promptInstall = useCallback(async () => {
    const promptEvent = deferredPrompt || capturedPrompt;
    if (!promptEvent) {
      return { outcome: isIosSafari ? 'ios-instructions' : 'unavailable' };
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice.catch(() => ({ outcome: 'dismissed' }));
    if (choice?.outcome === 'accepted') {
      capturedPrompt = null;
      notifyPromptListeners();
    }
    return choice || { outcome: 'dismissed' };
  }, [deferredPrompt, isIosSafari]);

  const canInstall = !isStandalone && !dismissed && (Boolean(deferredPrompt) || isIosSafari);

  return {
    isStandalone,
    isIosSafari,
    hasNativePrompt: Boolean(deferredPrompt),
    dismissed,
    canInstall,
    promptInstall,
    dismiss,
  };
}
