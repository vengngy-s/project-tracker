import { clsx } from 'clsx';
import { MonitorDown, WifiOff } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { install, installState, watchInstall } from '../install';
import { Button, Card, Modal } from './ui';

const useInstall = () => useSyncExternalStore(watchInstall, installState);
const STEPS = ['Open this website in Safari.', 'Tap the Share button (a square with an arrow pointing up).', 'Scroll down and tap Add to Home Screen, then tap Add.'];
const Steps = () => <ol className="list-decimal space-y-1.5 pl-5">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>;

/** Shown in the left panel only when this device can install the app and has not done so yet. */
export function InstallButton({ slim }: { slim: boolean }) {
  const state = useInstall();
  const [help, setHelp] = useState(false);
  if (state !== 'ready' && state !== 'ios') return null;
  return (
    <>
      <button onClick={() => (state === 'ready' ? install() : setHelp(true))} title="Install app" className="mb-1 flex h-9 w-full items-center gap-3 rounded-lg px-3 font-medium text-muted-fg hover:bg-muted hover:text-fg">
        <MonitorDown className="size-4.5 shrink-0" /><span className={clsx(slim && 'lg:hidden')}>Install app</span></button>
      {help && <Modal title="Install on iPhone or iPad" onClose={() => setHelp(false)}><Steps /></Modal>}
    </>
  );
}

export function InstallCard() {
  const state = useInstall();
  return (
    <Card className="p-5"><h2 className="mb-1 text-lg font-semibold">App on this device</h2>
      {state === 'installed' ? <p className="text-muted-fg">You are using the installed app. It always opens the latest version.</p> : (
        <div className="grid gap-3">
          <p className="text-muted-fg">Install Project Tracker to open it from your desktop or home screen, in its own window. It needs internet.</p>
          {state === 'ready' && <div><Button onClick={install}><MonitorDown className="size-4" />Install app</Button></div>}
          {state === 'ios' && <Steps />}
          {state === 'manual' && <p>Already installed? Open it from your desktop or home screen. If not, open this website in Chrome or Edge, then choose <strong>Install</strong> in the browser's menu. In Safari on a Mac, choose <strong>File</strong>, then <strong>Add to Dock</strong>.</p>}
        </div>
      )}
    </Card>
  );
}

const watchLine = (f: () => void) => { addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; };
export function OfflineNotice() {
  const online = useSyncExternalStore(watchLine, () => navigator.onLine);
  return online ? null : <p role="status" className="flex items-center justify-center gap-2 bg-danger px-4 py-2 text-center font-medium text-white dark:text-black"><WifiOff className="size-4 shrink-0" />You're offline. Changes cannot be saved until your connection is back.</p>;
}
