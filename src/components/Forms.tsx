import { Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { PRIORITIES, STATUSES, completionType, delayDays, durationDays, statusFromProgress, syncProgress, today, type Status } from '../../functions/api/src/rules';
import { call, message } from '../lib/api';
import { useCan, useData, useMe } from '../lib/data';
import { plural, showDate, showTime } from '../lib/format';
import type { ActivityView, Lookup, ProjectView, Update } from '../lib/types';
import { toOptions } from './Filters';
import { Alert, Button, Field, Input, Modal, Progress, Select, StatusBadge, Textarea, useFeedback } from './ui';

export function useSave(onDone: () => void) {
  const { refresh } = useData();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true); setError('');
    try { await work(); await refresh(); toast(done); onDone(); } catch (e) { setError(message(e)); } finally { setBusy(false); }
  };
  return { busy, error, run };
}
/** People who can be chosen: everyone for administrators, their own group for leads. The current person stays on the list. */
export function usePeopleOptions(current: string | null | undefined) {
  const { people, nameOf } = useData();
  const list = toOptions(people.filter((p) => p.active || p.$id === current));
  return current && !list.some((o) => o.value === current) ? [...list, { value: current, label: nameOf(current) }] : list;
}
/** Active items, plus the one already chosen even if it has since been switched off. */
const choices = (rows: Lookup[], current: string) => toOptions(rows.filter((r) => r.active || r.$id === current));

function StakeholderField({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const can = useCan();
  const { stakeholders, refresh } = useData();
  const { toast } = useFeedback();
  const [name, setName] = useState<string | null>(null);
  const add = async () => {
    if (!name?.trim()) return;
    try { const r = await call<Lookup>('lookup.save', { kind: 'stakeholder', name }); await refresh(); onChange(r.$id); setName(null); }
    catch (e) { toast(message(e), true); }
  };
  if (!can.stakeholders) return null;
  return (
    <Field label="Stakeholder">{(id) => name === null ? (
      <Select id={id} empty="None" value={value} options={[...choices(stakeholders, value), { value: '+', label: 'Add new…' }]}
        onChange={(e) => (e.target.value === '+' ? setName('') : onChange(e.target.value))} />
    ) : (
      <div className="flex gap-2">
        <Input id={id} autoFocus placeholder="Stakeholder name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }} />
        <Button onClick={add}>Add</Button><Button variant="ghost" onClick={() => setName(null)}>Cancel</Button>
      </div>
    )}</Field>
  );
}

export const DateField = ({ label, value, onChange, min, hint }: { label: string; value: string; onChange: (v: string) => void; min?: string; hint?: string }) => (
  <Field label={label} hint={hint} error={value && min && value < min ? 'Before the start date' : undefined}>
    {(id) => <Input id={id} type="date" value={value} min={min || undefined} onChange={(e) => onChange(e.target.value)} />}</Field>
);

export function ProjectForm({ project, onClose }: { project?: ProjectView; onClose: () => void }) {
  const me = useMe();
  const { types } = useData();
  const owners = usePeopleOptions(project?.owner);
  const { busy, error, run } = useSave(onClose);
  const [f, setF] = useState({
    name: project?.name ?? '', description: project?.description ?? '', type: project?.type ?? '', status: project?.status ?? 'Not Started' as Status, progress: project?.progress ?? 0,
    priority: project?.priority ?? 'Medium', start_date: project?.start_date ?? today(), due_date: project?.due_date ?? '',
    completed_date: project?.completed_date ?? '', year: String(project?.year ?? ''), stakeholder: project?.stakeholder ?? '',
    owner: project?.owner ?? '', remark: project?.remark ?? '',
  });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(() => call(project ? 'project.update' : 'project.create', { ...f, id: project?.$id }), project ? 'Project saved' : 'Project created');
  };
  return (
    <Modal wide title={project ? `Edit project ${project.project_id}` : 'New project'} description={project ? undefined : 'The Project_ID is created for you.'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Project name" className="sm:col-span-2">{(id) => <Input id={id} required maxLength={200} value={f.name} onChange={(e) => set('name')(e.target.value)} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <Textarea id={id} maxLength={5000} value={f.description} onChange={(e) => set('description')(e.target.value)} />}</Field>
        <Field label="Project type">{(id) => <Select id={id} required empty="Choose a type" value={f.type} options={choices(types, f.type)} onChange={(e) => set('type')(e.target.value)} />}</Field>
        <StakeholderField value={f.stakeholder} onChange={set('stakeholder')} />
        {project?.activity_count ? (
          <>
            <Field label="Status">{(id) => <Select id={id} value={f.status} options={STATUSES} onChange={(e) => set('status')(e.target.value)} />}</Field>
            <div><p className="mb-1.5 font-medium">Progress</p><Progress value={project.progress} className="h-9" /><p className="mt-1 text-xs text-muted-fg">Average of {plural(project.activity_count, 'activity', 'activities')}</p></div>
          </>
        ) : <StatusProgress status={f.status} progress={f.progress} hint="Calculated for you once the project has activities" onChange={(status, progress) => setF((x) => ({ ...x, status, progress }))} />}
        <Field label="Priority">{(id) => <Select id={id} value={f.priority} options={PRIORITIES} onChange={(e) => set('priority')(e.target.value)} />}</Field>
        <DateField label="Start date" value={f.start_date} onChange={set('start_date')} />
        <DateField label="Due date" value={f.due_date} min={f.start_date} onChange={set('due_date')} />
        {f.status === 'Done' && <DateField label="Completed date" value={f.completed_date} min={f.start_date} hint="Today if left empty" onChange={set('completed_date')} />}
        {me.isStaff && <Field label="Owner">{(id) => <Select id={id} empty="None" value={f.owner} options={owners} onChange={(e) => set('owner')(e.target.value)} />}</Field>}
        <Field label="Year" hint="Taken from the start date if left empty">{(id) => <Input id={id} type="number" min={2000} max={2100} value={f.year} onChange={(e) => set('year')(e.target.value)} />}</Field>
        <Field label="Remark" className="sm:col-span-2">{(id) => <Textarea id={id} maxLength={5000} value={f.remark} onChange={(e) => set('remark')(e.target.value)} />}</Field>
        <div className="grid gap-3 sm:col-span-2">
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>{project ? 'Save project' : 'Create project'}</Button></div>
        </div>
      </form>
    </Modal>
  );
}

/** Status and progress move together, following the same rules the server applies. */
export function StatusProgress({ status, progress, hint, onChange }: { status: Status; progress: number; hint?: string; onChange: (s: Status, p: number) => void }) {
  const move = (value: string) => {
    const p = Math.min(100, Math.max(0, Math.round(Number(value) || 0)));
    const s = statusFromProgress(status, p);
    onChange(s, syncProgress(s, p));
  };
  return (
    <>
      <Field label="Status">{(id) => <Select id={id} value={status} options={STATUSES} onChange={(e) => { const s = e.target.value as Status; onChange(s, syncProgress(s, progress)); }} />}</Field>
      <Field label="Progress %" hint={hint}>{(id) => (
        <div className="flex items-center gap-3">
          <input type="range" aria-label="Progress slider" min={0} max={100} value={progress} className="min-w-0 flex-1 accent-(--primary)" onChange={(e) => move(e.target.value)} />
          <Input id={id} type="number" inputMode="numeric" min={0} max={100} className="w-20" value={String(progress)} onFocus={(e) => e.target.select()} onChange={(e) => move(e.target.value)} />
        </div>
      )}</Field>
    </>
  );
}

export function ActivityDialog({ activity, projectRef, onClose }: { activity?: ActivityView; projectRef?: string; onClose: () => void }) {
  const me = useMe();
  const can = useCan();
  // Full editing for your own work, progress only when you have no lead yet, and reading only for a teammate's work.
  const mode = !activity || can.manageActivity(activity) ? 'full' : activity.assigned_to === me.$id ? 'progress' : 'read';
  const { projects, activities } = useData();
  const assignees = usePeopleOptions(activity?.assigned_to);
  const { confirm } = useFeedback();
  const { busy, error, run } = useSave(onClose);
  const [f, setF] = useState({
    project: activity?.project ?? projectRef ?? '', name: activity?.name ?? '', status: activity?.status ?? 'Not Started' as Status, progress: activity?.progress ?? 0,
    priority: activity?.priority ?? 'Medium', start_date: activity?.start_date ?? today(), due_date: activity?.due_date ?? '', completed_date: activity?.completed_date ?? '',
    year: String(activity?.year ?? ''), stakeholder: activity?.stakeholder ?? '', assigned_to: activity?.assigned_to ?? '', remark: activity?.remark ?? '', note: '', waits_for: activity?.waits_for ?? '',
  });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const action = !activity ? 'activity.create' : mode === 'full' ? 'activity.update' : 'activity.progress';
    void run(() => call(action, { ...f, id: activity?.$id }), activity ? 'Activity saved' : 'Activity created');
  };
  const remove = async () => {
    if (await confirm({ title: 'Delete this activity?', body: `"${activity!.name}" and its update history will be permanently deleted. This cannot be undone.`, action: 'Delete activity' })) {
      await run(() => call('activity.delete', { id: activity!.$id }), 'Activity deleted');
    }
  };
  const projectOptions = [...projects].sort((a, b) => b.project_id.localeCompare(a.project_id, undefined, { numeric: true })).map((p) => ({ value: p.$id, label: `${p.project_id} · ${p.name}` }));

  return (
    <Modal wide title={activity ? activity.activity_id : 'New activity'} description={activity ? `${activity.projectId} · ${activity.projectName}` : undefined} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        {mode === 'full' ? (
          <>
            <Field label="Project" className="sm:col-span-2">{(id) => <Select id={id} required empty="Choose a project" value={f.project} options={projectOptions}
              onChange={(e) => { const p = projects.find((x) => x.$id === e.target.value); setF((x) => ({ ...x, project: e.target.value, waits_for: '', stakeholder: x.stakeholder || p?.stakeholder || '' })); }} />}</Field>
            <Field label="Activity name" className="sm:col-span-2">{(id) => <Textarea id={id} rows={2} required maxLength={500} value={f.name} onChange={(e) => set('name')(e.target.value)} />}</Field>
          </>
        ) : <p className="text-base font-medium sm:col-span-2">{activity?.name}</p>}
        {mode === 'read' ? <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><StatusBadge status={f.status} /><Progress value={f.progress} className="w-48" /><span className="text-muted-fg">{activity?.assignedName || 'Nobody yet'}</span></div>
          : <StatusProgress status={f.status} progress={f.progress} onChange={(status, progress) => setF((x) => ({ ...x, status, progress }))} />}
        {mode !== 'read' && f.status === 'Done' && <DateField label="Completed date" value={f.completed_date} min={f.start_date} hint="Today if left empty" onChange={set('completed_date')} />}
        {mode === 'full' && (
          <>
            {me.isStaff && <Field label="Assigned to">{(id) => <Select id={id} empty="Nobody yet" value={f.assigned_to} options={assignees} onChange={(e) => set('assigned_to')(e.target.value)} />}</Field>}
            <Field label="Priority">{(id) => <Select id={id} value={f.priority} options={PRIORITIES} onChange={(e) => set('priority')(e.target.value)} />}</Field>
            <DateField label="Start date" value={f.start_date} onChange={set('start_date')} />
            <DateField label="Due date" value={f.due_date} min={f.start_date} hint="Needed for on-time and overdue tracking" onChange={set('due_date')} />
            <Field label="Waits for" hint="The activity that must finish first">{(id) => <Select id={id} empty="Nothing" value={f.waits_for}
              options={activities.filter((a) => a.project === f.project && a.$id !== activity?.$id).map((a) => ({ value: a.$id, label: `${a.activity_id} · ${a.name}` }))} onChange={(e) => set('waits_for')(e.target.value)} />}</Field>
            <StakeholderField value={f.stakeholder} onChange={set('stakeholder')} />
            <Field label="Year" hint="Taken from the start date if left empty">{(id) => <Input id={id} type="number" min={2000} max={2100} value={f.year} onChange={(e) => set('year')(e.target.value)} />}</Field>
          </>
        )}
        {activity && <Facts a={activity} />}
        {mode === 'read' ? f.remark && <p className="whitespace-pre-line sm:col-span-2"><span className="text-muted-fg">Remark: </span>{f.remark}</p>
          : <Field label="Remark" className="sm:col-span-2">{(id) => <Textarea id={id} maxLength={5000} value={f.remark} onChange={(e) => set('remark')(e.target.value)} />}</Field>}
        {activity && mode !== 'read' && <Field label="Note for this update" hint="Saved in the history below" className="sm:col-span-2">{(id) => <Input id={id} maxLength={2000} value={f.note} onChange={(e) => set('note')(e.target.value)} />}</Field>}
        <div className="grid gap-3 sm:col-span-2">
          {error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">
            {activity && mode === 'full' && can.remove(activity) && <Button variant="danger" className="mr-auto" disabled={busy} onClick={remove}><Trash2 className="size-4" />Delete</Button>}
            <Button variant="outline" onClick={onClose}>{mode === 'read' ? 'Close' : 'Cancel'}</Button>{mode !== 'read' && <Button type="submit" busy={busy}>{activity ? 'Save activity' : 'Create activity'}</Button>}
          </div>
        </div>
      </form>
      {activity && <History id={activity.$id} />}
    </Modal>
  );
}

function Facts({ a }: { a: ActivityView }) {
  const days = durationDays(a), delay = delayDays(a);
  const facts = [
    ['Start', showDate(a.start_date)], ['Due', showDate(a.due_date)], ['Completion', completionType(a)],
    ['Duration', days ? plural(days, 'day') : ''], ['Delay', a.due_date ? plural(delay, 'day') : ''],
  ].filter(([, v]) => v);
  return <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-muted px-4 py-3 sm:col-span-2">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-fg">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>;
}

function History({ id }: { id: string }) {
  const [rows, setRows] = useState<Update[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { call<Update[]>('activity.history', { id }).then(setRows, (e) => setError(message(e))); }, [id]);
  return (
    <section className="mt-6 border-t pt-4">
      <h3 className="mb-3 font-semibold">History</h3>
      {error ? <p className="text-danger">{error}</p> : !rows ? <p className="text-muted-fg">Loading history…</p> : (
        <ol className="grid gap-3">{rows.map((u) => (
          <li key={u.$id} className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2"><StatusBadge status={u.new_status} /><Progress value={u.new_progress} className="w-32" /><span className="text-xs text-muted-fg">{u.user_name}, {showTime(u.$createdAt)}</span></div>
            {u.note && <p className="whitespace-pre-line">{u.note}</p>}
          </li>
        ))}</ol>
      )}
    </section>
  );
}
