import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { DAY_NAMES, MONTH_NAMES, addDays, bauPeriods, isDate, isWorkingDay, periodLabel, today, weekday } from '../../functions/api/src/rules';
import { useSave } from '../components/Forms';
import { Alert, Button, Card, Field, Input, PageHeader, Segments, Select, Tag } from '../components/ui';
import { call } from '../lib/api';
import { useData, useMe } from '../lib/data';
import { showDate } from '../lib/format';

const KINDS = { project: ['Project due', 'var(--hold)'], activity: ['Activity due', 'var(--progress)'], bau: ['BAU deadline', 'var(--pending)'], key: ['Key date', 'var(--late)'] } as const;
type Kind = keyof typeof KINDS;
interface Event { kind: Kind; label: string; to: string; done: boolean }
const VIEWS = ['Month', 'Week', 'Day'] as const;

export default function Calendar() {
  const me = useMe();
  const go = useNavigate();
  const { projects, activities, milestones, bau, tasks, calendar, days } = useData();
  const [params, setParams] = useSearchParams();
  const now = today();
  const view = VIEWS.find((v) => v === params.get('view')) ?? 'Month';
  const at = isDate(params.get('date')) ? params.get('date')! : now;
  const [hidden, setHidden] = useState<Set<Kind>>(new Set());
  const show = (date: string, v: (typeof VIEWS)[number] = view) => setParams({ view: v, date }, { replace: true });

  const first = at.slice(0, 8) + '01';
  const start = view === 'Month' ? addDays(first, -weekday(first)) : view === 'Week' ? addDays(at, -weekday(at)) : at;
  const count = view === 'Month' ? 42 : view === 'Week' ? 7 : 1;
  const dates = Array.from({ length: count }, (_, i) => addDays(start, i));
  const end = dates[count - 1];
  const special = useMemo(() => new Map(calendar.map((c) => [c.date, c])), [calendar]);

  const events = useMemo(() => {
    const map = new Map<string, Event[]>();
    const add = (date: string | null, e: Event) => { if (date && date >= start && date <= end && !hidden.has(e.kind)) map.set(date, [...(map.get(date) ?? []), e]); };
    for (const m of milestones) add(m.date, { kind: 'key', label: m.name, to: `/projects/${m.project}`, done: false });
    for (const p of projects) if (p.status !== 'Cancelled') add(p.due_date, { kind: 'project', label: p.name, to: `/projects/${p.$id}`, done: p.status === 'Done' });
    for (const a of activities) if (a.status !== 'Cancelled') add(a.due_date, { kind: 'activity', label: a.name, to: `/activities?open=${a.$id}`, done: a.status === 'Done' });
    const have = new Set(bau.map((b) => b.template + b.period));
    for (const b of bau) if (b.status !== 'Cancelled') add(b.deadline, { kind: 'bau', label: `${b.taskName}, ${periodLabel(b.period)}`, to: `/bau?task=${b.template}`, done: b.status === 'Done' });
    // Later periods have no record yet, but their deadline is already known.
    for (const t of tasks) if (t.active) for (const p of bauPeriods(t, start.slice(0, 5) + '01-01', end, days)) {
      if (p.deadline >= now && !have.has(t.$id + p.period)) add(p.deadline, { kind: 'bau', label: `${t.name}, ${periodLabel(p.period)}`, to: '/bau?tab=tasks', done: false });
    }
    return map;
  }, [projects, activities, milestones, bau, tasks, days, start, end, hidden, now]);

  const move = (by: number) => {
    if (view !== 'Month') return show(addDays(at, by * count));
    show(new Date(Date.UTC(+at.slice(0, 4), +at.slice(5, 7) - 1 + by, 1)).toISOString().slice(0, 10));
  };
  const title = view === 'Month' ? `${MONTH_NAMES[+at.slice(5, 7) - 1]} ${at.slice(0, 4)}` : view === 'Week' ? `${showDate(start)} to ${showDate(end)}` : `${DAY_NAMES[weekday(at)]}, ${showDate(at)}`;
  const chip = (e: Event, i: number) => (
    <button key={i} title={`${KINDS[e.kind][0]}: ${e.label}`} onClick={() => go(e.to)} className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs hover:bg-muted">
      <span className="size-2 shrink-0 rounded-full" style={{ background: KINDS[e.kind][1] }} /><span className={clsx(view === 'Month' && 'truncate', e.done && 'text-muted-fg line-through')}>{e.label}</span></button>
  );
  const holiday = (d: string) => special.get(d)?.holiday_name || '';
  const workdays = dates.filter((d) => (view === 'Month' ? d.slice(0, 7) === at.slice(0, 7) : true) && isWorkingDay(d, days)).length;

  return (
    <>
      <PageHeader title="Calendar" sub="Working days, holidays and deadlines. BAU deadlines are worked out from this calendar." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button variant="outline" aria-label="Previous" className="px-2" onClick={() => move(-1)}><ChevronLeft className="size-4" /></Button>
        <Button variant="outline" aria-label="Next" className="px-2" onClick={() => move(1)}><ChevronRight className="size-4" /></Button>
        <Button variant="outline" onClick={() => show(now)}>Today</Button>
        <h2 className="mx-2 text-lg font-semibold">{title}</h2>{view !== 'Day' && <span className="text-muted-fg">{workdays} working days</span>}
        <div className="ml-auto"><Segments label="View" value={view} options={VIEWS} onChange={(v) => show(at, v)} /></div>
      </div>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2">{(Object.keys(KINDS) as Kind[]).map((k) => (
        <label key={k} className="flex items-center gap-1.5"><input type="checkbox" className="accent-(--primary)" checked={!hidden.has(k)} onChange={() => setHidden((h) => { const n = new Set(h); if (!n.delete(k)) n.add(k); return n; })} />
          <span className="size-2 rounded-full" style={{ background: KINDS[k][1] }} />{KINDS[k][0]}</label>))}</div>

      {view === 'Day' ? (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card className="p-5"><div className="mb-3 flex items-center gap-2"><Tag tone={isWorkingDay(at, days) ? 'info' : undefined}>{isWorkingDay(at, days) ? 'Working day' : 'Day off'}</Tag>{holiday(at) && <span className="font-medium">{holiday(at)}</span>}</div>
            {special.get(at)?.remark && <p className="mb-3 text-muted-fg">{special.get(at)!.remark}</p>}
            <div className="grid gap-1">{events.get(at)?.map(chip) ?? <p className="text-muted-fg">No deadlines on this day.</p>}</div></Card>
          {me.isAdmin && <DayForm key={at + (special.get(at)?.$updatedAt ?? '')} date={at} />}
        </div>
      ) : (
        <Card className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-7 border-b bg-muted/60 text-xs font-medium text-muted-fg">{DAY_NAMES.map((d) => <div key={d} className="px-2 py-2">{d.slice(0, 3)}</div>)}</div>
            <div className="grid grid-cols-7 gap-px bg-line">{dates.map((d) => {
              const list = events.get(d) ?? [], off = !isWorkingDay(d, days), most = view === 'Month' ? 3 : 50;
              return (
                <div key={d} className={clsx('bg-card p-1.5', view === 'Month' ? 'min-h-28' : 'min-h-80')}>
                  <div className={clsx('-m-1.5 h-[calc(100%+0.75rem)] p-1.5', off && 'bg-muted/70', view === 'Month' && d.slice(0, 7) !== at.slice(0, 7) && 'opacity-50')}>
                    <button className="flex w-full items-center justify-between gap-1 rounded text-left hover:text-primary" aria-label={`${showDate(d)}, ${off ? 'day off' : 'working day'}`} onClick={() => show(d, 'Day')}>
                      <span className={clsx('grid size-6 place-items-center rounded-full tabular-nums', d === now && 'bg-primary font-semibold text-primary-fg')}>{+d.slice(8)}</span>
                      <span className="text-[11px] text-muted-fg">{off ? 'OFF' : special.has(d) ? 'WD' : ''}</span></button>
                    {holiday(d) && <p className="px-1 text-xs font-medium text-danger">{holiday(d)}</p>}
                    {list.slice(0, most).map(chip)}
                    {list.length > most && <button className="px-1 text-xs font-medium text-primary hover:underline" onClick={() => show(d, 'Day')}>{list.length - most} more</button>}
                  </div>
                </div>
              );
            })}</div>
          </div>
        </Card>
      )}
    </>
  );
}

function DayForm({ date }: { date: string }) {
  const { calendar, days } = useData();
  const { busy, error, run } = useSave(() => {});
  const old = calendar.find((c) => c.date === date);
  const [f, setF] = useState({ working_status: isWorkingDay(date, days) ? 'WD' : 'OFF', holiday_name: old?.holiday_name ?? '', remark: old?.remark ?? '' });
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">Change this day</h2><p className="mb-4 text-muted-fg">BAU deadlines that are still open move to match.</p>
      <form className="grid gap-4" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => call('calendar.save', { date, ...f }), 'Calendar saved'); }}>
        <Field label="This day is">{(id) => <Select id={id} value={f.working_status} options={[{ value: 'WD', label: 'A working day' }, { value: 'OFF', label: 'A day off' }]} onChange={(e) => setF({ ...f, working_status: e.target.value })} />}</Field>
        <Field label="Holiday name" hint="Leave empty if it is not a holiday">{(id) => <Input id={id} maxLength={200} value={f.holiday_name} onChange={(e) => setF({ ...f, holiday_name: e.target.value })} />}</Field>
        <Field label="Remark">{(id) => <Input id={id} maxLength={500} value={f.remark} onChange={(e) => setF({ ...f, remark: e.target.value })} />}</Field>
        {error && <Alert>{error}</Alert>}<div><Button type="submit" busy={busy}>Save day</Button></div>
      </form>
    </Card>
  );
}
