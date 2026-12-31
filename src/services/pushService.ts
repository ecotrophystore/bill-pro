// Phone app (PWA) helpers: service worker registration, install prompt and
// push notifications through Firebase Cloud Messaging.
import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { app, db } from '../lib/firebase';

export type PushState = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied';

let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  // The dev server doesn't need offline caching; opt in with ?sw=1 to test it.
  if (import.meta.env.DEV && !location.search.includes('sw=1')) return null;
  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    return swRegistration;
  } catch (err) {
    console.warn('Service worker registration failed', err);
    return null;
  }
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
}

// Chrome/Edge/Android fire beforeinstallprompt; keep it so a button can show it.
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferredPrompt: InstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e as InstallPromptEvent;
    installListeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((fn) => fn());
  });
}

export function canPromptInstall() { return deferredPrompt !== null; }

export function onInstallAvailabilityChange(fn: () => void) {
  installListeners.add(fn);
  return () => { installListeners.delete(fn); };
}

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  await deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice;
  deferredPrompt = null;
  installListeners.forEach((fn) => fn());
  return choice.outcome === 'accepted';
}

export async function getPushState(): Promise<PushState> {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    // iPhone Safari only exposes notifications once the app is on the Home Screen.
    return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  }
  const { isSupported } = await import('firebase/messaging');
  if (!(await isSupported().catch(() => false))) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  return Notification.permission as PushState;
}

async function tokenDocId(token: string) {
  const bytes = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash)).slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Asks permission (must run from a tap), then saves this device's token for the user. */
export async function enablePush(uid: string): Promise<PushState> {
  const state = await getPushState();
  if (state === 'unsupported' || state === 'needs-install') return state;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission as PushState;
  const registration = swRegistration || (await navigator.serviceWorker.getRegistration('/')) || (await registerServiceWorker());
  if (!registration) throw new Error('Service worker is not running');
  const { getMessaging, getToken } = await import('firebase/messaging');
  const messaging = getMessaging(app);
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
  const token = await getToken(messaging, { serviceWorkerRegistration: registration, ...(vapidKey ? { vapidKey } : {}) });
  if (!token) throw new Error('No push token returned');
  await setDoc(doc(db, 'users', uid, 'push_tokens', await tokenDocId(token)), {
    token,
    platform: isIOS() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop',
    standalone: isStandalone(),
    user_agent: navigator.userAgent.slice(0, 200),
    updated_at: serverTimestamp(),
  });
  localStorage.setItem('billpro_push_token', token);
  return 'granted';
}

export async function disablePush(uid: string) {
  const token = localStorage.getItem('billpro_push_token');
  if (!token) return;
  try {
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    await deleteToken(getMessaging(app));
  } catch { /* token may already be gone */ }
  await deleteDoc(doc(db, 'users', uid, 'push_tokens', await tokenDocId(token)));
  localStorage.removeItem('billpro_push_token');
}
