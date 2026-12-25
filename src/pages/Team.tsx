import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ROLES, type Role } from '../../functions/api/src/rules';
import { Button, Card, Input, PageHeader, Select, Tag, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useData, useMe } from '../lib/data';
import { ROLE_NAME, plural } from '../lib/format';
import type { Profile } from '../lib/types';

const roles = ROLES.map((r) => ({ value: r, label: ROLE_NAME[r] }));

export default function Team() {
  const me = useMe();
  const { people } = useData();
  const leads = people.filter((p) => p.role === 'manager');
  const without = people.filter((p) => p.role === 'member' && !p.lead);
  const groups = me.isAdmin
    ? [{ title: 'No lead yet', note: 'Only administrators can see these people. Choose a lead for each one.', rows: without },
      ...leads.map((l) => ({ title: `${l.name}'s group`, note: '', rows: [l, ...people.filter((p) => p.lead === l.$id)] })),
      { title: 'Administrators and anyone reporting to them', note: '', rows: people.filter((p) => p.role === 'admin' || (p.role === 'member' && p.lead && !leads.some((l) => l.$id === p.lead))) }]
    : [{ title: 'Your group', note: '', rows: [...people].sort((a, b) => +(b.$id === me.$id) - +(a.$id === me.$id)) }];
  return (
    <>
      <PageHeader title="Team members" sub="People create their own account on the sign-in page. Click a name to see all of that person's work." />
      {me.isAdmin && !leads.length && <p className="mb-5 rounded-lg bg-soft px-4 py-3 text-soft-fg">To set up a group, give someone the Lead role, then choose that lead for each member.</p>}
      {groups.filter((g) => g.rows.length).map((g) => (
        <section key={g.title} className="mb-6">
          <h2 className="text-lg font-semibold">{g.title} <span className="font-normal text-muted-fg">{plural(g.rows.length, 'person', 'people')}</span></h2>{g.note && <p className="text-muted-fg">{g.note}</p>}
          <Card className="mt-3 overflow-x-auto"><table className="w-full min-w-[820px] table-fixed text-left">
            <thead className="border-b bg-muted/60 text-xs text-muted-fg"><tr>{[['Name', 'w-[23%]'], ['Role', 'w-[14%]'], ['Lead', 'w-[15%]'], ['Department', 'w-[15%]'], ['Open', ''], ['Done', ''], ['Overdue', ''], ['', 'w-[17%]']].map(([h, w], i) => <th key={i} className={`px-3 py-2.5 font-medium ${w}`}>{h}</th>)}</tr></thead>
            <tbody className="divide-y">{g.rows.map((p) => <PersonRow key={p.$id} person={p} />)}</tbody></table></Card>
        </section>
      ))}
    </>
  );
}

function PersonRow({ person: p }: { person: Profile }) {
  const me = useMe();
  const { people, activities, nameOf, refresh } = useData();
  const { confirm, toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState<{ role: Role; department: string; lead: string } | null>(null);
  const self = p.$id === me.$id;
  const mine = activities.filter((a) => a.assigned_to === p.$id && a.status !== 'Cancelled');
  const overdue = mine.filter((a) => a.overdue).length;
  const members = people.filter((x) => x.lead === p.$id).length;
  const save = async (change: object, done: string) => {
    setBusy(true);
    try { await call('user.update', { id: p.$id, role: p.role, department: p.department, lead: p.lead, active: p.active, ...change }); await refresh(); toast(done); setF(null); } catch (e) { toast(message(e), true); } finally { setBusy(false); }
  };
  const submit = async () => {
    if (f!.role === 'member' && p.role !== 'member' && members && !await confirm({ title: `Make ${p.name} a member?`, body: `${plural(members, 'person')} in this group will have no lead until you choose a new one.`, action: 'Change role' })) return;
    if (f!.role === 'admin' && p.role !== 'admin' && !await confirm({ title: `Make ${p.name} an administrator?`, body: 'They will see everyone and everything, and can change roles and delete projects.', action: 'Make administrator' })) return;
    await save(f!, 'Saved');
  };
  const toggle = async () => {
    if (p.active && !await confirm({ title: `Turn off ${p.name}'s account?`, body: 'They will not be able to sign in. Their work stays as it is, and you can turn the account on again later.', action: 'Turn off account' })) return;
    await save({ active: !p.active }, p.active ? 'Account turned off' : 'Account turned on');
  };
  return (
    <tr>
      <td className="px-3 py-3"><Link to={`/team/${p.$id}`} className="font-medium text-primary hover:underline">{p.name}</Link> {!p.active && <Tag>Off</Tag>}<p className="truncate text-muted-fg" title={p.email}>{p.email}</p></td>
      <td className="px-3 py-3">{f && !self ? <Select aria-label="Role" options={roles} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })} /> : ROLE_NAME[p.role]}</td>
      <td className="px-3 py-3">{f && f.role === 'member' ? <Select aria-label="Lead" empty="No lead" options={people.filter((x) => x.role !== 'member' && x.active && x.$id !== p.$id).map((x) => ({ value: x.$id, label: x.name }))} value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })} /> : nameOf(p.lead)}</td>
      <td className="px-3 py-3">{f ? <Input aria-label="Department" maxLength={120} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /> : p.department}</td>
      <td className="px-3 py-3 tabular-nums">{mine.filter((a) => a.status !== 'Done').length}</td><td className="px-3 py-3 tabular-nums">{mine.filter((a) => a.status === 'Done').length}</td><td className={`px-3 py-3 tabular-nums ${overdue ? 'text-danger' : ''}`}>{overdue}</td>
      <td className="px-3 py-3"><div className="flex justify-end gap-1">{me.isAdmin && (f
        ? <><Button variant="outline" className="px-2.5" onClick={() => setF(null)}>Cancel</Button><Button className="px-2.5" busy={busy} onClick={submit}>Save</Button></>
        : <><Button variant="ghost" className="px-2.5" onClick={() => setF({ role: p.role, department: p.department ?? '', lead: p.lead ?? '' })}>Edit</Button>{!self && <Button variant="ghost" className="px-2.5" busy={busy} onClick={toggle}>{p.active ? 'Turn off' : 'Turn on'}</Button>}</>)}</div></td>
    </tr>
  );
}
