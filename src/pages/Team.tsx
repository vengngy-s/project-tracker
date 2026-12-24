import { useState } from 'react';
import { ROLES, type Role } from '../../functions/api/src/rules';
import { Button, Card, Input, PageHeader, Select, Tag, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useData, useMe } from '../lib/data';
import type { Profile } from '../lib/types';

export default function Team() {
  const me = useMe();
  const { people, activities } = useData();
  const waiting = people.filter((p) => !p.approved);
  const rest = people.filter((p) => p.approved);
  const load = (id: string) => {
    const mine = activities.filter((a) => a.assigned_to === id && a.status !== 'Cancelled');
    return { open: mine.filter((a) => a.status !== 'Done').length, done: mine.filter((a) => a.status === 'Done').length, overdue: mine.filter((a) => a.overdue).length };
  };
  return (
    <>
      <PageHeader title="Team members" sub="People create their own account on the sign-in page, then an administrator approves it here." />
      {waiting.length > 0 && <Card className="mb-5 p-5"><h2 className="mb-3 text-lg font-semibold">Waiting for approval</h2><div className="grid gap-3">{waiting.map((p) => <Approve key={p.$id} person={p} allowed={me.isAdmin} />)}</div></Card>}
      <Card className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b bg-muted/60 text-xs text-muted-fg"><tr>{['Name', 'Role', 'Department', 'Open', 'Done', 'Overdue', 'Account', ''].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y">{rest.map((p) => <PersonRow key={p.$id} person={p} work={load(p.$id)} editable={me.isAdmin} self={p.$id === me.$id} />)}</tbody>
        </table>
      </Card>
    </>
  );
}
const roles = ROLES.map((r) => ({ value: r, label: r[0].toUpperCase() + r.slice(1) }));

function useUserSave() {
  const { refresh } = useData();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  return { busy, save: async (p: Profile, change: { role: Role; active: boolean; department?: string | null }, done: string) => {
    setBusy(true);
    try { await call('user.update', { id: p.$id, department: p.department, ...change }); await refresh(); toast(done); return true; }
    catch (e) { toast(message(e), true); return false; } finally { setBusy(false); }
  } };
}
function Approve({ person, allowed }: { person: Profile; allowed: boolean }) {
  const [role, setRole] = useState<Role>('member');
  const { busy, save } = useUserSave();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-48 flex-1"><p className="font-medium">{person.name}</p><p className="text-muted-fg">{person.email}</p></div>
      {allowed ? <><Select aria-label={`Role for ${person.name}`} className="w-36" options={roles} value={role} onChange={(e) => setRole(e.target.value as Role)} />
        <Button busy={busy} onClick={() => save(person, { role, active: true }, `${person.name} can now sign in`)}>Approve</Button></> : <span className="text-muted-fg">An administrator needs to approve this</span>}
    </div>
  );
}
function PersonRow({ person: p, work, editable, self }: { person: Profile; work: { open: number; done: number; overdue: number }; editable: boolean; self: boolean }) {
  const { confirm } = useFeedback();
  const { busy, save } = useUserSave();
  const [f, setF] = useState<{ role: Role; department: string } | null>(null);
  const toggle = async () => {
    if (p.active && !await confirm({ title: `Turn off ${p.name}'s account?`, body: 'They will not be able to sign in. Their projects and activities stay as they are, and you can turn the account on again later.', action: 'Turn off account' })) return;
    await save(p, { role: p.role, active: !p.active }, p.active ? 'Account turned off' : 'Account turned on');
  };
  return (
    <tr>
      <td className="px-4 py-3"><p className="font-medium">{p.name}</p><p className="text-muted-fg">{p.email}</p></td>
      <td className="px-4 py-3 capitalize">{f && !self ? <Select aria-label="Role" className="w-32" options={roles} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} /> : p.role}</td>
      <td className="px-4 py-3">{f ? <Input aria-label="Department" className="w-44" maxLength={120} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /> : p.department}</td>
      <td className="px-4 py-3 tabular-nums">{work.open}</td><td className="px-4 py-3 tabular-nums">{work.done}</td><td className={`px-4 py-3 tabular-nums ${work.overdue ? 'text-danger' : ''}`}>{work.overdue}</td>
      <td className="px-4 py-3">{p.active ? <Tag tone="info">On</Tag> : <Tag>Off</Tag>}</td>
      <td className="px-4 py-3"><div className="flex justify-end gap-2">{editable && (f
        ? <><Button variant="outline" onClick={() => setF(null)}>Cancel</Button><Button busy={busy} onClick={async () => { if (await save(p, { ...f, active: p.active }, 'Saved')) setF(null); }}>Save</Button></>
        : <><Button variant="ghost" onClick={() => setF({ role: p.role, department: p.department ?? '' })}>Edit</Button>{!self && <Button variant="ghost" busy={busy} onClick={toggle}>{p.active ? 'Turn off' : 'Turn on'}</Button>}</>)}</div></td>
    </tr>
  );
}
