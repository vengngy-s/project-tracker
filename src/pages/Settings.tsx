import { useState, useSyncExternalStore, type FormEvent } from 'react';
import { Button, Card, Field, Input, PageHeader, Select, Tag, useFeedback } from '../components/ui';
import { InstallCard } from '../components/Install';
import { account, call, message } from '../lib/api';
import { useAuth, useData, useMe } from '../lib/data';
import type { Lookup } from '../lib/types';
import { currentTheme, setTheme, watchTheme, type Theme } from '../theme';

export default function Settings() {
  const me = useMe();
  const { reload } = useAuth();
  const { types, stakeholders, refresh } = useData();
  const { toast } = useFeedback();
  const [name, setName] = useState(me.name); const [department, setDepartment] = useState(me.department ?? '');
  const [old, setOld] = useState(''); const [password, setPassword] = useState('');
  const theme = useSyncExternalStore(watchTheme, currentTheme);
  const [busy, setBusy] = useState('');
  const run = (key: string, work: () => Promise<unknown>, done: string) => async (e: FormEvent) => {
    e.preventDefault(); setBusy(key);
    try { await work(); toast(done); } catch (x) { toast(message(x), true); } finally { setBusy(''); }
  };
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="p-5"><h2 className="mb-4 text-lg font-semibold">Profile</h2>
          <form className="grid gap-4" onSubmit={run('profile', async () => { await call('profile.update', { name, department }); await account.updateName({ name }); await Promise.all([reload(), refresh()]); }, 'Profile saved')}>
            <Field label="Name">{(id) => <Input id={id} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <Field label="Email">{(id) => <Input id={id} disabled value={me.email} />}</Field>
            <Field label="Department">{(id) => <Input id={id} maxLength={120} value={department} onChange={(e) => setDepartment(e.target.value)} />}</Field>
            <div><Button type="submit" busy={busy === 'profile'}>Save profile</Button></div>
          </form></Card>
        <div className="grid gap-5">
          <Card className="p-5"><h2 className="mb-4 text-lg font-semibold">Appearance</h2>
            <Field label="Theme" className="max-w-xs">{(id) => <Select id={id} value={theme} options={[{ value: 'system', label: 'Same as my device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
              onChange={(e) => setTheme(e.target.value as Theme)} />}</Field></Card>
          <InstallCard />
          <Card className="p-5"><h2 className="mb-4 text-lg font-semibold">Password</h2>
            <form className="grid gap-4" onSubmit={run('password', async () => { await account.updatePassword({ password, oldPassword: old }); setOld(''); setPassword(''); }, 'Password changed')}>
              <Field label="Current password">{(id) => <Input id={id} type="password" required autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} />}</Field>
              <Field label="New password" hint="At least 8 characters">{(id) => <Input id={id} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
              <div><Button type="submit" busy={busy === 'password'}>Change password</Button></div>
            </form></Card>
        </div>
        {me.isAdmin && <><List title="Project types" kind="type" rows={types} /><List title="Stakeholders" kind="stakeholder" rows={stakeholders} /></>}
      </div>
    </>
  );
}
function List({ title, kind, rows }: { title: string; kind: 'type' | 'stakeholder'; rows: Lookup[] }) {
  const { refresh } = useData();
  const { toast } = useFeedback();
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<{ id: string; name: string } | null>(null);
  const save = async (p: { id?: string; name: string; active?: boolean }) => {
    try { await call('lookup.save', { kind, ...p }); await refresh(); return true; } catch (e) { toast(message(e), true); return false; }
  };
  return (
    <Card className="p-5"><h2 className="text-lg font-semibold">{title}</h2><p className="mb-4 text-muted-fg">Renaming updates every record. Hidden items stay on old records but cannot be chosen for new ones.</p>
      <form className="mb-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await save({ name })) setName(''); }}>
        <Input required maxLength={120} aria-label={`New item for ${title}`} placeholder="Add a name" value={name} onChange={(e) => setName(e.target.value)} /><Button type="submit">Add</Button></form>
      <ul className="divide-y">{rows.map((r) => (
        <li key={r.$id} className="flex min-h-12 items-center gap-2 py-1.5">{edit?.id === r.$id ? (
          <form className="flex w-full gap-2" onSubmit={async (e) => { e.preventDefault(); if (await save({ id: r.$id, name: edit.name, active: r.active })) setEdit(null); }}>
            <Input autoFocus required maxLength={120} aria-label="Name" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /><Button type="submit">Save</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></form>
        ) : <><span className="min-w-0 flex-1 truncate">{r.name}</span>{!r.active && <Tag>Hidden</Tag>}
          <Button variant="ghost" onClick={() => setEdit({ id: r.$id, name: r.name })}>Rename</Button><Button variant="ghost" onClick={() => save({ id: r.$id, name: r.name, active: !r.active })}>{r.active ? 'Hide' : 'Show'}</Button></>}</li>))}</ul>
    </Card>
  );
}
