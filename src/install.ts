/** Installing the site as an app. Loaded early, because the browser offers the install only once and may do so before the page is ready. */
interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
export type InstallState = 'installed' | 'ready' | 'ios' | 'manual';

let offer: InstallPrompt | null = null;
let installed = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

export const watchInstall = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const installState = (): InstallState => (installed ? 'installed' : offer ? 'ready' : ios ? 'ios' : 'manual');
export async function install() {
  const o = offer;
  if (!o) return;
  await o.prompt();
  await o.userChoice;
  offer = null; // the browser allows each offer to be used once
  changed();
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallPrompt; changed(); });
addEventListener('appinstalled', () => { installed = true; offer = null; changed(); });

if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => { /* the site works without it */ });

// An app left open for days may ask for a file that a newer version has replaced. Load the new version, once.
addEventListener('vite:preloadError', (e) => {
  let last = 0;
  try { last = Number(sessionStorage.getItem('project-tracker-reloaded')); sessionStorage.setItem('project-tracker-reloaded', String(Date.now())); } catch { return; }
  if (navigator.onLine && Date.now() - last > 60_000) { e.preventDefault(); location.reload(); }
});
