/** Shared building blocks in the shadcn/ui style: Radix behaviour with Tailwind classes, kept in the repo so they are easy to change. */
import { clsx, type ClassValue } from 'clsx';
import { AlertDialog, Dialog } from 'radix-ui';
import { Loader2, X } from 'lucide-react';
import { createContext, useCallback, useContext, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';
import { STATUS_VAR } from '../../lib/format';

/** Join classes. When two conflict, such as w-full and w-36, the later one wins. */
const cn = (...c: ClassValue[]) => twMerge(clsx(c));
const control = 'w-full rounded-lg border bg-card px-3 text-sm text-fg placeholder:text-muted-fg disabled:opacity-60 aria-invalid:border-danger';

const variants = {
  primary: 'bg-primary text-primary-fg hover:brightness-95', outline: 'border bg-card hover:bg-muted',
  ghost: 'hover:bg-muted', danger: 'border border-danger/40 text-danger hover:bg-danger/10',
};
export function Button({ variant = 'primary', busy, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={disabled || busy}
      className={cn('inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3.5 font-medium whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-50', variants[variant], className)}>
      {busy && <Loader2 className="size-4 animate-spin" />}{children}
    </button>
  );
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cn(control, 'h-9', className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cn(control, 'py-2', className)} />;
export type Option = string | { value: string; label: string };
export function Select({ options, empty, className, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: readonly Option[]; empty?: string }) {
  return (
    <select {...p} className={cn(control, 'h-9 pr-8', className)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {options.map((o) => (typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
    </select>
  );
}
export function Field({ label, hint, error, children, className }: { label: string; hint?: string; error?: string; className?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1.5 block font-medium">{label}</label>
      {children(id)}
      {error ? <p className="mt-1 text-xs text-danger">{error}</p> : hint && <p className="mt-1 text-xs text-muted-fg">{hint}</p>}
    </div>
  );
}
export const Card = ({ className, children }: { className?: string; children: ReactNode }) => <section className={cn('rounded-xl border bg-card', className)}>{children}</section>;

export const StatusBadge = ({ status, color }: { status: string; color?: string }) => (
  <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap">
    <span className="size-2 rounded-full" style={{ background: color ?? STATUS_VAR[status] }} />{status}
  </span>
);
export const Tag = ({ children, tone }: { children: ReactNode; tone?: 'danger' | 'info' }) => (
  <span className={cn('inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
    tone === 'danger' ? 'bg-danger/10 text-danger' : tone === 'info' ? 'bg-soft text-soft-fg' : 'bg-muted text-muted-fg')}>{children}</span>
);
export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="h-1.5 min-w-14 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progress" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full transition-[width]" style={{ width: `${value}%`, background: value === 100 ? 'var(--done)' : 'var(--progress)' }} />
      </div>
      <span className="w-9 text-right text-xs tabular-nums">{value}%</span>
    </div>
  );
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="px-4 py-12 text-center"><p className="font-medium">{title}</p>{children && <div className="mt-1 text-muted-fg">{children}</div>}</div>
);
export const Loading = ({ label = 'Loading' }: { label?: string }) => (
  <div className="flex items-center justify-center gap-2 py-20 text-muted-fg" role="status"><Loader2 className="size-5 animate-spin" />{label}</div>
);
export const Alert = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2">{children}{action}</div>
);
export function PageHeader({ title, children, sub }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{title}</h1>{sub && <div className="mt-1 text-muted-fg">{sub}</div>}</div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </header>
  );
}

/** A row of headline figures. */
export const Figures = ({ items, className }: { items: [string, string | number, string?][]; className?: string }) => (
  <Card className={cn('mb-4 grid grid-cols-2 gap-px overflow-hidden bg-line md:grid-cols-4', className)}>
    {items.map(([name, value, tone]) => <div key={name} className="bg-card px-4 py-3.5"><p className="text-muted-fg">{name}</p><p className={cn('mt-1 text-2xl font-semibold', tone)}>{value}</p></div>)}
  </Card>
);
export function Segments<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg border bg-card p-0.5">
      {options.map((o) => <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}
        className={cn('h-8 rounded-md px-3 font-medium text-muted-fg hover:text-fg', o === value && 'bg-soft text-soft-fg hover:text-soft-fg')}>{o}</button>)}
    </div>
  );
}

const overlay = 'fixed inset-0 z-40 bg-black/45';
export function Modal({ title, description, onClose, children, wide }: { title: string; description?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content onInteractOutside={(e) => e.preventDefault()} {...(description ? {} : { 'aria-describedby': undefined })}
          className={cn('fixed inset-x-3 top-1/2 z-50 mx-auto flex max-h-[92dvh] -translate-y-1/2 flex-col rounded-xl border bg-card shadow-xl', wide ? 'max-w-3xl' : 'max-w-lg')}>
          <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
            <div><Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>{description && <Dialog.Description className="mt-0.5 text-muted-fg">{description}</Dialog.Description>}</div>
            <Dialog.Close className="rounded-md p-1 text-muted-fg hover:bg-muted" aria-label="Close"><X className="size-5" /></Dialog.Close>
          </div>
          <div className="overflow-y-auto p-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ---------- confirm dialog and short messages ----------
interface Ask { title: string; body: string; action: string }
interface Feedback { confirm(a: Ask): Promise<boolean>; toast(text: string, bad?: boolean): void }
const FeedbackContext = createContext<Feedback>(null!);
export const useFeedback = () => useContext(FeedbackContext);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const answer = useRef<(v: boolean) => void>(() => {});
  const count = useRef(0);
  const confirm = useCallback((a: Ask) => new Promise<boolean>((resolve) => { answer.current = resolve; setAsk(a); }), []);
  const toast = useCallback((text: string, bad?: boolean) => {
    const id = ++count.current;
    setToasts((t) => [...t, { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 8000 : 3500);
  }, []);
  const done = (v: boolean) => { answer.current(v); setAsk(null); };
  const [value] = useState({ confirm, toast });
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <AlertDialog.Root open={!!ask} onOpenChange={(o) => !o && done(false)}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className={cn(overlay, 'z-[60]')} />
          <AlertDialog.Content className="fixed inset-x-3 top-1/2 z-[70] mx-auto max-w-md -translate-y-1/2 rounded-xl border bg-card p-5 shadow-xl">
            <AlertDialog.Title className="text-lg font-semibold">{ask?.title}</AlertDialog.Title>
            <AlertDialog.Description className="mt-2 text-muted-fg">{ask?.body}</AlertDialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <AlertDialog.Cancel asChild><Button variant="outline">Cancel</Button></AlertDialog.Cancel>
              <Button variant="danger" onClick={() => done(true)}>{ask?.action}</Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <div className="fixed right-4 bottom-4 z-[80] grid max-w-[calc(100vw-2rem)] gap-2" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={cn('rounded-lg border bg-card px-4 py-2.5 shadow-lg', t.bad && 'border-danger/50 text-danger')}>{t.text}</div>)}
      </div>
    </FeedbackContext.Provider>
  );
}
