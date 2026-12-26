import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, Field, Input } from '../components/ui';
import { account, isDemo, message } from '../lib/api';
import { useAuth } from '../lib/data';

export function Frame({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5"><img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-10 w-auto" /><span className="font-semibold">Project Tracker</span></div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <div className="mt-1 text-muted-fg">{sub}</div>}
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
function useSubmit(work: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return { busy, error, submit: async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await work(); } catch (x) { setError(message(x)); } finally { setBusy(false); }
  } };
}
const link = 'font-medium text-primary hover:underline';

export function SignIn() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(() => signIn(email, password));
  return (
    <Frame title="Sign in">
      <form onSubmit={submit} className="grid gap-4">
        {isDemo && <p className="rounded-lg bg-soft px-3 py-2 text-soft-fg">Demo accounts: admin@example.com, lead@example.com or member@example.com. The password is demo-password.</p>}
        <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="Password">{(id) => <Input id={id} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" busy={busy}>Sign in</Button>
        <div className="flex justify-between"><Link className={link} to="/forgot">Forgot password?</Link><Link className={link} to="/register">Create an account</Link></div>
      </form>
    </Frame>
  );
}
export function Register() {
  const { register } = useAuth();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const { busy, error, submit } = useSubmit(() => register(f.name.trim(), f.email, f.password));
  return (
    <Frame title="Create an account" sub="You can add your own projects right away. An administrator then connects you to your group.">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="Full name">{(id) => <Input id={id} required maxLength={120} autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
        <Field label="Password" hint="At least 8 characters">{(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />}</Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" busy={busy}>Create account</Button>
        <p>Already have an account? <Link className={link} to="/">Sign in</Link></p>
      </form>
    </Frame>
  );
}
export function Forgot() {
  const [email, setEmail] = useState(''); const [sent, setSent] = useState(false);
  const { busy, error, submit } = useSubmit(async () => { await account.createRecovery({ email, url: `${location.origin}${import.meta.env.BASE_URL}reset` }); setSent(true); });
  return (
    <Frame title="Reset your password">
      {sent ? (
        <div className="grid gap-3">
          <p className="break-words">If <strong>{email}</strong> has an account, we sent it a link to choose a new password. It works for one hour.</p>
          <p><strong>No email after a few minutes?</strong> Check your spam folder. This email may not have an account yet. You can <Link className={link} to="/register">create an account</Link> or <button type="button" className={link} onClick={() => setSent(false)}>try another email</button>.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Email">{(id) => <Input id={id} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          {error && <Alert>{error}</Alert>}
          <Button type="submit" busy={busy}>Send reset link</Button>
        </form>
      )}
      <p className="mt-4"><Link className={link} to="/">Back to sign in</Link></p>
    </Frame>
  );
}
export function Reset() {
  const [params] = useSearchParams();
  const go = useNavigate();
  const [password, setPassword] = useState('');
  const userId = params.get('userId'), secret = params.get('secret');
  const { busy, error, submit } = useSubmit(async () => { await account.updateRecovery({ userId: userId!, secret: secret!, password }); go('/'); });
  if (!userId || !secret) return <Frame title="This link is not complete"><Link className={link} to="/forgot">Ask for a new reset link</Link></Frame>;
  return (
    <Frame title="Choose a new password">
      <form onSubmit={submit} className="grid gap-4">
        <Field label="New password" hint="At least 8 characters">{(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" busy={busy}>Save new password</Button>
      </form>
    </Frame>
  );
}
export function TurnedOff() {
  const { profile, signOut, reload } = useAuth();
  return (
    <Frame title="This account is turned off" sub={`${profile!.email} cannot be used at the moment. Ask an administrator to turn it on.`}>
      <div className="flex gap-2"><Button onClick={reload}>Check again</Button><Button variant="outline" onClick={signOut}>Sign out</Button></div>
    </Frame>
  );
}
