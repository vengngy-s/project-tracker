import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STATUSES } from '../../functions/api/src/rules';
import { FilterBar, toOptions, useFilters, yearsOf } from '../components/Filters';
import { Timeline } from '../components/Timeline';
import { Card, Empty, Figures, PageHeader } from '../components/ui';
import { useData, useMe, usePersonOptions } from '../lib/data';
import { STATUS_VAR, plural } from '../lib/format';
import { applyFilters, byStatus, completedByMonth, kpis, projectsByYear, punctuality, tally, type Point } from '../lib/stats';

const KEYS = ['year', 'type', 'project', 'stakeholder', 'assigned', 'status'] as const;
const tick = { fill: 'var(--muted-fg)', fontSize: 12 };
const tip = { contentStyle: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8, color: 'var(--fg)' }, itemStyle: { color: 'var(--fg)' }, labelStyle: { color: 'var(--fg)', fontWeight: 600 } };
const label = { fill: 'var(--fg)', fontSize: 12 };
const short = (s: string) => (s.length > 22 ? s.slice(0, 21) + '…' : s);

export default function Dashboard() {
  const me = useMe();
  const { projects, activities, types, stakeholders, milestones } = useData();
  const persons = usePersonOptions();
  const filters = useFilters(KEYS);
  const f = filters.values;
  const { projs, acts } = useMemo(() => applyFilters(projects, activities, f), [projects, activities, JSON.stringify(f)]);
  const k = kpis(projs, acts);
  const status = byStatus(acts), punctual = punctuality(acts), years = projectsByYear(projs), months = completedByMonth(acts, f.year);
  const progress = projs.filter((p) => p.status !== 'Cancelled').sort((a, b) => a.progress - b.progress || a.name.localeCompare(b.name)).slice(0, 10)
    .map((p) => ({ name: `${p.project_id} ${p.name}`, value: p.progress, id: p.$id }));
  const go = useNavigate();

  const alone = !me.isStaff && !me.lead && <p className="mb-4 rounded-lg bg-soft px-4 py-3 text-soft-fg">You have no lead yet, so only you and administrators can see your work. Ask an administrator to choose a lead for you to share it with your group.</p>;

  if (!projects.length) return (
    <><PageHeader title="Dashboard" />{alone}<Card><Empty title="No projects yet"><Link className="text-primary hover:underline" to="/import">Import your Excel file</Link> or <Link className="text-primary hover:underline" to="/projects">create a project</Link>.</Empty></Card></>
  );
  const cards: [string, string | number, string?][] = [
    ['Total projects', k.projects], ['Total activities', k.activities], ['Completed', k.done], ['In progress', k.inProgress],
    ['Not started', k.notStarted], ['Overdue', k.overdue, k.overdue ? 'text-danger' : ''], ['Average project progress', `${k.average}%`], ['Completion rate', `${k.rate}%`],
  ];
  return (
    <>
      <PageHeader title="Dashboard" sub={me.isAdmin ? undefined : alone ? 'Your work' : 'Your group’s work'} />
      {alone}
      <FilterBar state={filters} filters={[
        { key: 'year', label: 'All years', options: yearsOf([...projects, ...activities]) }, { key: 'type', label: 'All types', options: toOptions(types) },
        { key: 'project', label: 'All projects', options: projects.map((p) => ({ value: p.$id, label: `${p.project_id} · ${p.name}` })) },
        { key: 'stakeholder', label: 'All stakeholders', options: toOptions(stakeholders) },
        { key: 'assigned', label: 'Everyone', options: persons }, { key: 'status', label: 'All statuses', options: STATUSES },
      ]} />
      <Figures items={cards} />
      <Timeline projects={projs} activities={acts} milestones={milestones} />
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Chart title="Project progress" sub="The 10 least complete projects" empty={!progress.length} className="xl:col-span-2" height={320}>
          <BarChart data={progress} layout="vertical" margin={{ right: 44 }}>
            <XAxis type="number" domain={[0, 100]} hide /><YAxis type="category" dataKey="name" width={170} tick={tick} tickFormatter={short} axisLine={false} tickLine={false} interval={0} />
            <Tooltip {...tip} cursor={{ fill: 'var(--muted)' }} formatter={(v) => [`${v}%`, 'Progress']} />
            <Bar dataKey="value" fill="var(--progress)" radius={[0, 4, 4, 0]} maxBarSize={18} background={{ fill: 'var(--muted)' }} className="cursor-pointer" onClick={(d: any) => go(`/projects/${d.payload?.id ?? d.id}`)}>
              <LabelList dataKey="value" position="right" formatter={(v) => `${v}%`} {...label} /></Bar>
          </BarChart>
        </Chart>
        <Card className="p-4">
          <h2 className="font-semibold">Activity status</h2>
          {!status.length ? <NoData /> : <>
            <div className="h-48"><ResponsiveContainer><PieChart>
              <Pie isAnimationActive={false} data={status} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="95%" stroke="var(--card)" strokeWidth={2} startAngle={90} endAngle={-270}>{status.map((s) => <Cell key={s.name} fill={STATUS_VAR[s.name]} />)}</Pie>
              <Tooltip {...tip} /></PieChart></ResponsiveContainer></div>
            <ul className="mt-3 grid gap-1.5">{status.map((s) => (
              <li key={s.name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: STATUS_VAR[s.name] }} />{s.name}
                <span className="ml-auto tabular-nums">{s.value}</span><span className="w-10 text-right text-muted-fg tabular-nums">{Math.round((s.value / acts.length) * 100)}%</span></li>))}</ul>
          </>}
        </Card>
        <Bars title="Activities by project type" data={tally(acts.map((a) => a.typeName))} />
        <Bars title="Activities by stakeholder" data={tally(acts.map((a) => a.stakeholderName))} />
        <Chart title="On time or late" empty={!punctual.rows.length} emptyText="No completed activities with a due date yet"
          sub={punctual.noDueDate ? `Leaves out ${plural(punctual.noDueDate, 'completed activity', 'completed activities')} without the dates needed` : 'Completed activities by year'}>
          <BarChart data={punctual.rows} barGap={2} margin={{ top: 16 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="name" tick={tick} axisLine={false} tickLine={false} /><YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={28} />
            <Tooltip {...tip} cursor={{ fill: 'var(--muted)' }} /><Legend itemSorter={null} iconType="square" iconSize={10} formatter={(v) => <span style={{ color: 'var(--fg)' }}>{v}</span>} />
            <Bar dataKey="onTime" name="On time" fill="var(--done)" radius={[4, 4, 0, 0]} maxBarSize={32}><LabelList dataKey="onTime" position="top" {...label} /></Bar>
            <Bar dataKey="late" name="Late" fill="var(--late)" radius={[4, 4, 0, 0]} maxBarSize={32}><LabelList dataKey="late" position="top" {...label} /></Bar>
          </BarChart>
        </Chart>
        <Lines title="Activities completed by month" sub={f.year ? `January to December ${f.year}` : 'Last 12 months'} data={months} name="Activities" className="xl:col-span-2" />
        <Lines title="Projects completed by year" data={years} name="Projects" />
      </div>
    </>
  );
}
const NoData = ({ text = 'Nothing to show for these filters' }: { text?: string }) => <p className="grid h-48 place-items-center text-center text-muted-fg">{text}</p>;

function Chart({ title, sub, empty, emptyText, className, height = 250, children }: { title: string; sub?: string; empty: boolean; emptyText?: string; className?: string; height?: number; children: ReactNode }) {
  return (
    <Card className={`min-w-0 p-4 ${className ?? ''}`}>
      <h2 className="font-semibold">{title}</h2>{sub && <p className="text-xs text-muted-fg">{sub}</p>}
      {empty ? <NoData text={emptyText} /> : <div className="mt-3" style={{ height }}><ResponsiveContainer>{children as any}</ResponsiveContainer></div>}
    </Card>
  );
}
const Bars = ({ title, data }: { title: string; data: Point[] }) => (
  <Chart title={title} empty={!data.length}>
    <BarChart data={data} layout="vertical" margin={{ right: 34 }}>
      <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={140} tick={tick} tickFormatter={short} axisLine={false} tickLine={false} interval={0} />
      <Tooltip {...tip} cursor={{ fill: 'var(--muted)' }} formatter={(v) => [v, 'Activities']} />
      <Bar dataKey="value" fill="var(--progress)" radius={[0, 4, 4, 0]} maxBarSize={18}><LabelList dataKey="value" position="right" {...label} /></Bar>
    </BarChart>
  </Chart>
);
const Lines = ({ title, sub, data, name, className }: { title: string; sub?: string; data: Point[]; name: string; className?: string }) => (
  <Chart title={title} sub={sub} empty={!data.some((d) => d.value)} className={className}>
    <LineChart data={data} margin={{ top: 8, right: 16 }}>
      <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="name" tick={tick} axisLine={false} tickLine={false} padding={{ left: 12, right: 12 }} /><YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={28} />
      <Tooltip {...tip} /><Line dataKey="value" name={name} stroke="var(--progress)" strokeWidth={2} dot={{ r: 4, fill: 'var(--progress)', stroke: 'var(--card)', strokeWidth: 2 }} activeDot={{ r: 5 }} />
    </LineChart>
  </Chart>
);
