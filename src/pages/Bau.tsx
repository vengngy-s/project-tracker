import { Check, Download, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FREQUENCIES, addDays, bauDelay, bauPeriods, bauTiming, customDates, isDate, periodLabel, today, type Frequency } from '../../functions/api/src/rules';
import { DataTable, type Col } from '../components/DataTable';
import { FilterBar, toOptions, useFilters } from '../components/Filters';
import { DateField, StatusProgress, usePeopleOptions, useSave } from '../components/Forms';
import { Alert, Button, Empty, Field, Figures, Input, Modal, PageHeader, Progress, Segments, Select, StatusBadge, Tag, Textarea, useFeedback } from '../components/ui';
import { call, message } from '../lib/api';
import { useCan, useData, useMe } from '../lib/data';
import { BAU_COLUMNS, exportRows } from '../lib/export';
import { TIMING_VAR, plural, showDate, showTime } from '../lib/format';
import { bauStats } from '../lib/stats';
import type { BauTask, BauView } from '../lib/types';

const TIMINGS = ['On Time', 'Late', 'Overdue', 'Pending', 'Not Started', 'Cancelled'];
const monthName = (m: string) => periodLabel(m);

export function BauTable({ rows, empty, person = true }: { rows: BauView[]; empty: string; person?: boolean }) {
  const { refresh } = useData();
  const { toast } = useFeedback();
  const [open, setOpen] = useState<BauView | null>(null);
  const [busy, setBusy] = useState('');
  const finish = async (b: BauView) => {
    setBusy(b.$id);
    try { await call('bau.update', { id: b.$id, status: 'Done', progress: 100, remark: b.remark }); await refresh(); toast(`${b.taskName}, ${periodLabel(b.period)}: done`); } catch (e) { toast(message(e), true); } finally { setBusy(''); }
  };
  const columns: Col<BauView>[] = [
    { key: 'task', header: 'Task', render: (b) => b.taskName, sort: (b) => b.taskName, className: 'min-w-44 text-left' },
    { key: 'period', header: 'Period', render: (b) => periodLabel(b.period), sort: (b) => b.period },
    { key: 'deadline', header: 'Deadline', render: (b) => showDate(b.deadline), sort: (b) => b.deadline },
    { key: 'result', header: 'Result', render: (b) => <StatusBadge status={bauTiming(b)} color={TIMING_VAR[bauTiming(b)]} />, sort: (b) => TIMINGS.indexOf(bauTiming(b)) },
    { key: 'done', header: '', render: (b) => b.status !== 'Done' && b.status !== 'Cancelled' && <Button variant="outline" className="h-7 px-2 text-xs" busy={busy === b.$id} onClick={(e) => { e.stopPropagation(); void finish(b); }}><Check className="size-3.5" />Mark done</Button> },
    { key: 'delay', header: 'Days late', render: (b) => bauDelay(b) || '', sort: (b) => bauDelay(b) },
    { key: 'progress', header: 'Progress', render: (b) => <Progress value={b.progress} className="w-28" />, sort: (b) => b.progress },
    { key: 'completed', header: 'Completed', render: (b) => (b.completed_at ? showTime(b.completed_at) : ''), sort: (b) => b.completed_at },
    ...(person ? [{ key: 'assigned', header: 'Assigned to', render: (b: BauView) => b.assignedName, sort: (b: BauView) => b.assignedName }] : []),
  ];
  return (
    <>
      <DataTable rows={rows} columns={columns} initialSort={{ key: 'deadline', desc: true }} onOpen={setOpen} empty={<Empty title={empty} />} />
      {open && <RecordDialog record={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export default function Bau() {
  const me = useMe();
  const can = useCan();
  const { bau, tasks, people } = useData();
  const { toast } = useFeedback();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'tasks' ? 'Tasks' : 'Records';
  const [edit, setEdit] = useState<BauTask | 'new' | null>(null);
  const filters = useFilters(['q', 'month', 'result', 'task', 'assigned'] as const);
  const f = filters.values, q = f.q.trim().toLowerCase();
  const rows = bau.filter((b) => (!q || [b.taskName, b.bauId, b.assignedName].some((x) => x.toLowerCase().includes(q))) && (!f.month || b.deadline.startsWith(f.month))
    && (!f.result || bauTiming(b) === f.result) && (!f.task || b.template === f.task) && (!f.assigned || b.assigned_to === f.assigned));
  const s = bauStats(rows);
  const months = [...new Set(bau.map((b) => b.deadline.slice(0, 7)))].sort().reverse();
  const save = (format: 'xlsx' | 'csv') => exportRows('bau', rows, BAU_COLUMNS, format).catch((e) => toast(message(e), true));
  const taskColumns: Col<BauTask>[] = [
    { key: 'id', header: 'BAU ID', render: (t) => t.bau_id, sort: (t) => t.bau_id }, { key: 'name', header: 'Task', render: (t) => <span className="font-medium">{t.name}</span>, sort: (t) => t.name, className: 'min-w-56' },
    { key: 'frequency', header: 'Frequency', render: (t) => t.frequency, sort: (t) => FREQUENCIES.indexOf(t.frequency) }, { key: 'rule', header: 'Deadline', render: ruleText },
    { key: 'assigned', header: 'Assigned to', render: (t) => people.find((p) => p.$id === t.assigned_to)?.name ?? '', sort: (t) => people.find((p) => p.$id === t.assigned_to)?.name ?? '' },
    { key: 'department', header: 'Department', render: (t) => t.department, sort: (t) => t.department }, { key: 'active', header: 'Running', render: (t) => (t.active ? <Tag tone="info">Yes</Tag> : <Tag>Paused</Tag>), sort: (t) => (t.active ? 0 : 1) },
  ];
  return (
    <>
      <PageHeader title="BAU" sub="Recurring work. It is kept separate from your project figures.">
        {tab === 'Records' && <><Button variant="outline" disabled={!rows.length} onClick={() => save('xlsx')}><Download className="size-4" />Excel</Button><Button variant="outline" disabled={!rows.length} onClick={() => save('csv')}><Download className="size-4" />CSV</Button></>}
        {can.add && <Button onClick={() => setEdit('new')}><Plus className="size-4" />New BAU task</Button>}
      </PageHeader>
      <div className="mb-4"><Segments label="View" value={tab} options={['Records', 'Tasks'] as const} onChange={(v) => setParams((p) => { if (v === 'Tasks') p.set('tab', 'tasks'); else p.delete('tab'); return p; }, { replace: true })} /></div>
      {tab === 'Tasks' ? (
        <DataTable rows={tasks} columns={taskColumns} initialSort={{ key: 'id' }} onOpen={(t) => (can.manageBau(t) ? setEdit(t) : setParams({ task: t.$id }))}
          empty={<Empty title="No BAU tasks yet">{can.add ? 'Add one, and its records and deadlines are made for you.' : 'An administrator needs to choose a lead for you first.'}</Empty>} />
      ) : (
        <>
          <Figures items={[['On-time rate', s.rate], ['On time', s.onTime], ['Late', s.late, s.late ? 'text-danger' : ''], ['Overdue', s.overdue, s.overdue ? 'text-danger' : ''], ['Still open', s.open], ['Average delay', s.delay]]} className="md:grid-cols-6" />
          <FilterBar state={filters} filters={[{ key: 'q', label: 'Search BAU', type: 'search' }, { key: 'month', label: 'All months', options: months.map((m) => ({ value: m, label: monthName(m) })) }, { key: 'result', label: 'All results', options: TIMINGS },
            { key: 'task', label: 'All tasks', options: toOptions(tasks) }, ...(me.isStaff ? [{ key: 'assigned' as const, label: 'Everyone', options: toOptions(people) }] : [])]} />
          <BauTable rows={rows} empty={bau.length ? 'No records match these filters' : 'No BAU records yet'} />
        </>
      )}
      {edit && <TaskForm task={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
const ruleText = (t: BauTask) => {
  const n = t.deadline_working_day;
  if (t.frequency === 'Daily') return 'Same day';
  if (t.frequency === 'Custom') return plural(customDates(t.custom_dates).length, 'date');
  if (t.frequency === 'Weekly') return n ? `Working day ${n} of the week` : 'Last working day of the week';
  return `Working day ${n ?? 5} of the ${{ Monthly: 'month', Quarterly: 'quarter', Annually: 'year' }[t.frequency]}`;
};

function RecordDialog({ record: b, onClose }: { record: BauView; onClose: () => void }) {
  const { tasks } = useData();
  const { busy, error, run } = useSave(onClose);
  const [f, setF] = useState({ status: b.status, progress: b.progress, remark: b.remark ?? '' });
  const task = tasks.find((t) => t.$id === b.template);
  const facts = [['Deadline', showDate(b.deadline)], ['Result', bauTiming(b)], ['Days late', bauDelay(b) || ''], ['Completed', b.completed_at ? showTime(b.completed_at) : ''], ['Assigned to', b.assignedName], ['Department', task?.department]].filter(([, v]) => v);
  return (
    <Modal wide title={b.taskName} description={`${b.bauId} · ${periodLabel(b.period)}`} onClose={onClose}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => call('bau.update', { id: b.$id, ...f }), 'BAU record saved'); }}>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-muted px-4 py-3 sm:col-span-2">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-fg">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
        {task?.description && <p className="whitespace-pre-line sm:col-span-2">{task.description}</p>}
        <StatusProgress status={f.status} progress={f.progress} hint="The time is recorded when you choose Done" onChange={(status, progress) => setF({ ...f, status, progress })} />
        <Field label="Remark" className="sm:col-span-2">{(id) => <Textarea id={id} maxLength={5000} value={f.remark} onChange={(e) => setF({ ...f, remark: e.target.value })} />}</Field>
        <div className="grid gap-3 sm:col-span-2">{error && <Alert>{error}</Alert>}<div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Save</Button></div></div>
      </form>
    </Modal>
  );
}

function TaskForm({ task, onClose }: { task?: BauTask; onClose: () => void }) {
  const { days, bau } = useData();
  const me = useMe();
  const can = useCan();
  const { confirm } = useFeedback();
  const people = usePeopleOptions(task?.assigned_to);
  const { busy, error, run } = useSave(onClose);
  const [f, setF] = useState({
    name: task?.name ?? '', description: task?.description ?? '', frequency: task?.frequency ?? 'Monthly' as Frequency, deadline_working_day: String(task?.deadline_working_day ?? ''),
    custom_dates: customDates(task?.custom_dates).join('\n'), assigned_to: task?.assigned_to ?? '', department: task?.department ?? '', start_date: task?.start_date ?? today(), active: task?.active ?? true,
  });
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const wrong = f.frequency === 'Custom' ? customDates(f.custom_dates).find((d) => !isDate(d)) : undefined;
  const now = today();
  const next = wrong ? [] : bauPeriods({ ...f, deadline_working_day: +f.deadline_working_day || null }, now.slice(0, 5) + '01-01', addDays(now, 800), days).filter((p) => p.deadline >= now).slice(0, 4);
  const records = bau.filter((b) => b.template === task?.$id).length;
  const remove = async () => {
    if (await confirm({ title: `Delete ${task!.bau_id}?`, body: `"${task!.name}" and all ${plural(records, 'record')}, including finished ones, will be permanently deleted. To keep the history, pause the task instead.`, action: 'Delete task and history' })) await run(() => call('bau.delete', { id: task!.$id }), 'BAU task deleted');
  };
  return (
    <Modal wide title={task ? `Edit ${task.bau_id}` : 'New BAU task'} description="A new record is made for every period, so past results are always kept." onClose={onClose}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => call('bau.save', { ...f, id: task?.$id }), task ? 'BAU task saved' : 'BAU task created'); }}>
        <Field label="Task name" className="sm:col-span-2">{(id) => <Input id={id} required maxLength={200} value={f.name} onChange={(e) => set('name')(e.target.value)} />}</Field>
        <Field label="Description" className="sm:col-span-2">{(id) => <Textarea id={id} rows={2} maxLength={5000} value={f.description} onChange={(e) => set('description')(e.target.value)} />}</Field>
        <Field label="Frequency">{(id) => <Select id={id} value={f.frequency} options={FREQUENCIES} onChange={(e) => setF((x) => ({ ...x, frequency: e.target.value as Frequency, deadline_working_day: '' }))} />}</Field>
        {f.frequency === 'Custom' ? <Field label="Dates" hint="One date per line, such as 2027-03-31" error={wrong && `${wrong} is not a date. Use the form 2027-03-31`}>{(id) => <Textarea id={id} required value={f.custom_dates} onChange={(e) => set('custom_dates')(e.target.value)} />}</Field>
          : f.frequency === 'Daily' ? <Field label="Deadline">{(id) => <Input id={id} disabled value="The same day" />}</Field>
          : <Field label="Deadline: working day number" hint={f.frequency === 'Weekly' ? 'Leave empty for the last working day of the week' : 'Leave empty for the 5th working day'}>{(id) => <Input id={id} type="number" min={1} max={f.frequency === 'Weekly' ? 7 : 23} placeholder={f.frequency === 'Weekly' ? 'Last' : '5'} value={f.deadline_working_day} onChange={(e) => set('deadline_working_day')(e.target.value)} />}</Field>}
        {me.isStaff && <Field label="Assigned to">{(id) => <Select id={id} empty="Nobody yet" value={f.assigned_to} options={people} onChange={(e) => set('assigned_to')(e.target.value)} />}</Field>}
        <Field label="Responsible department">{(id) => <Input id={id} maxLength={120} value={f.department} onChange={(e) => set('department')(e.target.value)} />}</Field>
        <DateField label="Start date" value={f.start_date} hint="Deadlines before this date are left out" onChange={set('start_date')} />
        <Field label="Running">{(id) => <Select id={id} value={f.active ? 'yes' : 'no'} options={[{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'Paused, no new records' }]} onChange={(e) => setF((x) => ({ ...x, active: e.target.value === 'yes' }))} />}</Field>
        <p className="rounded-lg bg-muted px-4 py-3 sm:col-span-2"><span className="text-muted-fg">Next deadlines: </span>{next.length ? next.map((p) => showDate(p.deadline)).join(', ') : 'none'}</p>
        <div className="grid gap-3 sm:col-span-2">{error && <Alert>{error}</Alert>}
          <div className="flex flex-wrap justify-end gap-2">{task && can.remove(task) && <Button variant="danger" className="mr-auto" disabled={busy} onClick={remove}><Trash2 className="size-4" />Delete</Button>}<Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy} disabled={!!wrong}>{task ? 'Save task' : 'Create task'}</Button></div></div>
      </form>
    </Modal>
  );
}
