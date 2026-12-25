import { clsx } from 'clsx';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MONTH_NAMES, addDays, daysBetween, isOverdue, today, weekday, type Status } from '../../functions/api/src/rules';
import { STATUS_VAR, plural, showDate } from '../lib/format';
import type { ActivityView, Milestone, ProjectView } from '../lib/types';
import { Button, Card, Segments } from './ui';

const ZOOM = { Weeks: 22, Months: 6, Quarters: 2.4 } as const; // pixels per day
type Zoom = keyof typeof ZOOM;
const ROW = 36, HEAD = 34, LANE = 24;

interface Item { id: string; name: string; status: Status; progress: number; start_date: string | null; due_date: string | null; completed_date: string | null }
interface Span { start: string; end: string; open: boolean }

/** Where a bar starts and ends. Finished work ends when it was completed. Work with no due date runs to today and fades out. */
export function spanOf(x: Item, now: string): Span | null {
  if (!x.start_date) return null;
  const end = x.status === 'Done' ? x.completed_date ?? x.due_date ?? x.start_date : x.due_date;
  if (!end) return { start: x.start_date, end: now > addDays(x.start_date, 7) ? now : addDays(x.start_date, 7), open: true };
  return { start: x.start_date, end: end < x.start_date ? x.start_date : end, open: false };
}
const firstOfMonth = (d: string, plus = 0) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + plus, 1)).toISOString().slice(0, 10);

export function Timeline({ projects, activities, milestones }: { projects: ProjectView[]; activities: ActivityView[]; milestones: Milestone[] }) {
  const go = useNavigate();
  const now = today();
  const [zoom, setZoom] = useState<Zoom>('Months');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const px = ZOOM[zoom];

  const { rows, undated, more } = useMemo(() => {
    // Current work first, in the order it starts. Finished work follows, latest first.
    const over = (p: ProjectView) => p.status === 'Done' || p.status === 'Cancelled';
    const dated = projects.filter((p) => p.start_date).sort((a, b) => +over(a) - +over(b) || a.start_date!.localeCompare(b.start_date!) * (over(a) ? -1 : 1) || a.name.localeCompare(b.name));
    const shown = all ? dated : dated.slice(0, 25);
    const list: { item: Item; project: ProjectView; child: boolean; count: number }[] = [];
    for (const p of shown) {
      const own = activities.filter((a) => a.project === p.$id && a.start_date).sort((a, b) => a.start_date!.localeCompare(b.start_date!) || a.activity_id.localeCompare(b.activity_id));
      list.push({ item: { ...p, id: p.$id }, project: p, child: false, count: own.length });
      if (open.has(p.$id)) for (const a of own) list.push({ item: { ...a, id: a.$id }, project: p, child: true, count: 0 });
    }
    return { rows: list, undated: projects.filter((p) => !p.start_date), more: dated.length - shown.length };
  }, [projects, activities, open, all]);

  const visible = new Set(rows.map((r) => r.project.$id));
  const dots = milestones.filter((m) => visible.has(m.project)).sort((a, b) => a.date.localeCompare(b.date));
  const spans = rows.map((r) => spanOf(r.item, now)!);
  const from = firstOfMonth([now, ...spans.map((s) => s.start), ...dots.map((d) => d.date)].reduce((a, b) => (a < b ? a : b)));
  const last = [addDays(now, 30), ...spans.map((s) => s.end), ...dots.map((d) => d.date)].reduce((a, b) => (a > b ? a : b));
  const to = [firstOfMonth(last, 2), addDays(from, Math.ceil(1500 / px))].reduce((a, b) => (a > b ? a : b));
  const x = (d: string) => daysBetween(from, d) * px;
  const width = x(to);

  const ticks: { at: string; label: string }[] = [];
  if (zoom === 'Weeks') for (let d = addDays(from, (7 - weekday(from)) % 7); d < to; d = addDays(d, 7)) ticks.push({ at: d, label: showDate(d).replace(/ \d{4}$/, (y) => (d.slice(5) < '01-08' ? y : '')) });
  else for (let d = from; d < to; d = firstOfMonth(d, 1)) {
    const m = +d.slice(5, 7) - 1;
    if (zoom === 'Months') ticks.push({ at: d, label: `${MONTH_NAMES[m].slice(0, 3)}${m === 0 || d === from ? ` ${d.slice(0, 4)}` : ''}` });
    else if (m % 3 === 0 || d === from) ticks.push({ at: d, label: `Q${Math.floor(m / 3) + 1} ${d.slice(0, 4)}` });
  }

  // Put key dates on as many lines as needed so their names do not overlap.
  const ends: number[] = [];
  const lanes = dots.map((d) => {
    const left = x(d.date), right = left + 26 + d.name.length * 7;
    let lane = ends.findIndex((e) => e < left);
    if (lane < 0) lane = ends.push(0) - 1;
    ends[lane] = right;
    return lane;
  });
  const top = HEAD + ends.length * LANE;
  const height = top + rows.length * ROW;

  const toToday = () => { const b = box.current; if (b) b.scrollLeft = Math.max(0, x(now) - (b.clientWidth - 200) / 2); };
  useEffect(toToday, [zoom, from]);

  const line = new Map(rows.map((r, i) => [r.item.id, i]));
  const waits = activities.filter((a) => a.waits_for && line.has(a.$id) && line.has(a.waits_for));
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="mr-auto"><h2 className="font-semibold">Project timeline</h2><p className="text-xs text-muted-fg">Click a project to see its activities</p></div>
        <Button variant="outline" onClick={toToday}>Today</Button>
        <Segments label="Zoom" value={zoom} options={['Weeks', 'Months', 'Quarters'] as const} onChange={setZoom} />
      </div>
      {!rows.length ? <p className="px-4 pb-10 text-center text-muted-fg">No projects with a start date match these filters</p> : (
        <div ref={box} className="relative max-h-[480px] overflow-auto border-t" tabIndex={0} role="region" aria-label="Project timeline">
          <div className="relative flex w-max" style={{ height }}>
            <div className="sticky left-0 z-20 w-36 shrink-0 border-r bg-card sm:w-56">
              <div className="sticky top-0 z-10 border-b bg-card" style={{ height: top }} />
              {rows.map((r, i) => (
                <div key={r.item.id} className={clsx('absolute inset-x-0 flex items-center gap-1 pr-2', i % 2 && 'bg-muted/50')} style={{ top: top + i * ROW, height: ROW }}>
                  {r.child ? <span className="w-9 shrink-0" /> : <button className="grid h-full w-7 shrink-0 place-items-center text-muted-fg disabled:opacity-0" disabled={!r.count} aria-expanded={open.has(r.item.id)} aria-label={`Activities of ${r.item.name}`} onClick={() => toggle(r.item.id)}>
                    {open.has(r.item.id) ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button>}
                  <button className={clsx('truncate text-left hover:text-primary hover:underline', r.child ? 'text-xs text-muted-fg' : 'font-medium')} title={r.item.name}
                    onClick={() => go(r.child ? `/activities?open=${r.item.id}` : `/projects/${r.item.id}`)}>{r.item.name}</button>
                </div>
              ))}
            </div>
            <div className="relative shrink-0" style={{ width }}>
              {rows.map((r, i) => i % 2 === 1 && <div key={r.item.id} className="absolute inset-x-0 bg-muted/50" style={{ top: top + i * ROW, height: ROW }} />)}
              {ticks.map((t) => <div key={t.at} className="absolute inset-y-0 border-l" style={{ left: x(t.at) }} />)}
              <svg className="pointer-events-none absolute inset-0" width={width} height={height} aria-hidden="true">
                {waits.map((a) => {
                  const i = line.get(a.waits_for!)!, j = line.get(a.$id)!;
                  const x1 = x(addDays(spans[i].end, 1)), y1 = top + i * ROW + ROW / 2, x2 = x(spans[j].start), y2 = top + j * ROW + ROW / 2;
                  const bend = Math.max(16, Math.abs(x2 - x1) / 3);
                  return <g key={a.$id}><path d={`M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2 - 5},${y2}`} fill="none" stroke="var(--muted-fg)" strokeWidth={1.5} /><path d={`M${x2},${y2} l-6,-4 v8 z`} fill="var(--muted-fg)" /></g>;
                })}
              </svg>
              {rows.map((r, i) => <Bar key={r.item.id} item={r.item} span={spans[i]} child={r.child} late={isOverdue(r.item)} left={x(spans[i].start)} width={Math.max(8, (daysBetween(spans[i].start, spans[i].end) + 1) * px)} top={top + i * ROW}
                onClick={() => (r.child ? go(`/activities?open=${r.item.id}`) : r.count ? toggle(r.item.id) : go(`/projects/${r.item.id}`))} />)}
              <div className="pointer-events-none sticky top-0 z-10 border-b bg-card" style={{ height: top }}>
                {ticks.map((t) => <span key={t.at} className="absolute top-2 pl-2 text-xs font-medium whitespace-nowrap text-muted-fg" style={{ left: x(t.at) }}>{t.label}</span>)}
                {dots.map((d, i) => <button key={d.$id} className="pointer-events-auto absolute flex items-center gap-1.5 text-xs font-medium whitespace-nowrap" title={`${d.name}, ${showDate(d.date)}`} onClick={() => go(`/projects/${d.project}`)}
                  style={{ left: x(d.date) + px / 2 - 6, top: HEAD + lanes[i] * LANE }}><span className="size-3 rounded-full bg-primary" />{d.name}</button>)}
              </div>
              <div className="pointer-events-none absolute bottom-0 z-[5] w-0.5" style={{ left: x(now) + px / 2, top, background: 'var(--today)' }} title="Today"><span className="absolute -top-1 -left-1 size-2.5 rounded-full" style={{ background: 'var(--today)' }} /></div>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t px-4 py-3 text-xs text-muted-fg">
        {[...new Set(rows.map((r) => r.item.status))].map((s) => <span key={s} className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: STATUS_VAR[s] }} />{s}</span>)}
        {rows.some((r) => isOverdue(r.item)) && <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm outline-2 outline-(--late)" />Overdue</span>}
        <span className="flex items-center gap-1.5"><span className="h-3 w-0.5" style={{ background: 'var(--today)' }} />Today</span>
        <span>The darker part of a bar is its progress</span>
        {more > 0 && <button className="font-medium text-primary hover:underline" onClick={() => setAll(true)}>Show {plural(more, 'more project')}</button>}
      </div>
      {undated.length > 0 && <p className="border-t px-4 py-3 text-xs text-muted-fg">Not shown, because there is no start date: {undated.map((p) => p.name).join(', ')}</p>}
    </Card>
  );
}

function Bar({ item, span, child, late, left, width, top, onClick }: { item: Item; span: Span; child: boolean; late: boolean; left: number; width: number; top: number; onClick: () => void }) {
  const color = STATUS_VAR[item.status];
  const label = `${item.name}: ${item.status}, ${item.progress}%, ${showDate(span.start)} to ${span.open ? 'no due date' : showDate(span.end)}${late ? ', overdue' : ''}`;
  return (
    <button aria-label={label} title={label} onClick={onClick} className={clsx('absolute overflow-hidden rounded transition hover:brightness-110', late && 'outline-2 outline-offset-1 outline-(--late)')}
      style={{ left, width, top: top + (child ? 10 : 7), height: child ? ROW - 20 : ROW - 14, background: span.open ? `linear-gradient(90deg, ${color} 55%, transparent)` : color }}>
      <span className="absolute inset-y-0 left-0 bg-black/25" style={{ width: `${item.progress}%` }} />
    </button>
  );
}
