import { MONTH_NAMES, STATUSES, bauDelay, bauTiming, completionType, delayDays, durationDays, isOverdue, today } from '../../functions/api/src/rules';
import { showDate } from './format';
import type { ActivityView, BauView, ProjectView } from './types';

/** One description of each report. The screen, Word, PDF, Excel and CSV are all made from it, so they always agree. */
export type Cell = string | number | null;
export interface Series { name: string; color: 'blue' | 'green' | 'red'; values: number[] }
export interface Chart { kind: 'bars' | 'columns'; labels: string[]; series: Series[]; percent?: boolean }
export interface Column { name: string; percent?: boolean; wide?: boolean }
export interface Block { title: string; note?: string; columns: Column[]; rows: Cell[][]; chart?: Chart; empty: string }
export interface Section { key: 'projects' | 'activities' | 'bau'; title: string; note?: string; figures: [string, string][]; blocks: Block[] }
export interface ReportFilters { year: string; month: string; person: string; type: string }

const col = (name: string, x: Partial<Column> = {}): Column => ({ name, ...x });
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const show = (n: number | null, unit = '') => (n === null ? '–' : `${n}${unit}`);
const mean = (list: number[]) => (list.length ? Math.round((list.reduce((s, x) => s + x, 0) / list.length) * 10) / 10 : null);
const days = (n: number | null) => (n === null ? '–' : `${n} ${n === 1 ? 'day' : 'days'}`);

function group<T>(rows: T[], key: (r: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r) || 'Not set'; m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m];
}
const bySize = <T,>(a: [string, T[]], b: [string, T[]]) => b[1].length - a[1].length || a[0].localeCompare(b[0]);
const byName = <T,>(a: [string, T[]], b: [string, T[]]) => a[0].localeCompare(b[0]);
const bars = (labels: string[], name: string, values: number[], percent?: boolean): Chart => ({ kind: 'bars', labels, series: [{ name, color: 'blue', values }], percent });
export const monthLabel = (m: string) => `${MONTH_NAMES[+m.slice(5, 7) - 1].slice(0, 3)} ${m.slice(0, 4)}`;

/** The date that places a record in a month: when it was finished, otherwise when it is due, otherwise when it started. */
const when = (x: { completed_date: string | null; due_date: string | null; start_date: string | null }) => x.completed_date ?? x.due_date ?? x.start_date ?? '';
const inPeriod = (date: string, year: number | null, f: ReportFilters) => {
  if (f.month && date.slice(5, 7) !== f.month) return false;
  if (!f.year) return true;
  return f.month ? date.slice(0, 4) === f.year : year === +f.year;
};
/** Twelve months: the chosen year, or the last twelve. */
function months(year: string, on: string): string[] {
  const [y, m] = year ? [+year, 11] : [+on.slice(0, 4), +on.slice(5, 7) - 1];
  return Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(y, m - 11 + i, 1)).toISOString().slice(0, 7));
}

export function buildReport(all: { projects: ProjectView[]; activities: ActivityView[]; bau: BauView[] }, f: ReportFilters, on: string = today()): Section[] {
  // ---------- projects ----------
  const theirs = new Set(all.activities.filter((a) => a.assigned_to === f.person).map((a) => a.project));
  const projects = all.projects.filter((p) => (!f.type || p.type === f.type) && (!f.person || p.owner === f.person || theirs.has(p.$id)) && inPeriod(when(p), p.year, f));
  const pDone = projects.filter((p) => p.status === 'Done'), pLive = projects.filter((p) => p.status !== 'Cancelled');
  const years = group(projects, (p) => String(p.year)).sort(byName);
  const status = STATUSES.map((s) => [s, projects.filter((p) => p.status === s).length] as const).filter(([, n]) => n);
  const types = group(pLive, (p) => p.typeName).sort(bySize), holders = group(projects, (p) => p.stakeholderName).sort(bySize);
  const progress = (rows: ProjectView[]) => Math.round(mean(rows.map((p) => p.progress)) ?? 0);
  const noProjects = 'No projects match these filters';
  const projectSection: Section = {
    key: 'projects', title: 'Projects',
    figures: [['Total projects', String(projects.length)], ['Done', String(pDone.length)], ['Completion rate', show(pct(pDone.length, pLive.length), '%')],
      ['Average progress', pLive.length ? `${progress(pLive)}%` : '–'], ['Average duration', days(mean(pDone.map(durationDays).filter((d) => d !== null)))]],
    blocks: [
      { title: 'Projects by year', empty: noProjects, columns: [col('Year'), col('Projects'), col('Done'), col('Completion rate', { percent: true })],
        rows: years.map(([y, r]) => { const d = r.filter((p) => p.status === 'Done').length; return [y, r.length, d, pct(d, r.filter((p) => p.status !== 'Cancelled').length)]; }),
        chart: { kind: 'columns', labels: years.map(([y]) => y), series: [{ name: 'Projects', color: 'blue', values: years.map(([, r]) => r.length) }, { name: 'Done', color: 'green', values: years.map(([, r]) => r.filter((p) => p.status === 'Done').length) }] } },
      { title: 'Projects by status', empty: noProjects, columns: [col('Status'), col('Projects'), col('Share', { percent: true })], rows: status.map(([s, n]) => [s, n, pct(n, projects.length)]), chart: bars(status.map(([s]) => s), 'Projects', status.map(([, n]) => n)) },
      { title: 'Average progress by type', note: 'Without cancelled projects', empty: noProjects, columns: [col('Type', { wide: true }), col('Projects'), col('Average progress', { percent: true })],
        rows: types.map(([t, r]) => [t, r.length, progress(r)]), chart: bars(types.map(([t]) => t), 'Average progress', types.map(([, r]) => progress(r)), true) },
      { title: 'Projects by stakeholder', empty: noProjects, columns: [col('Stakeholder', { wide: true }), col('Projects'), col('Done')], rows: holders.map(([h, r]) => [h, r.length, r.filter((p) => p.status === 'Done').length]), chart: bars(holders.map(([h]) => h), 'Projects', holders.map(([, r]) => r.length)) },
      { title: 'Project list', empty: noProjects, columns: [col('ID'), col('Project', { wide: true }), col('Status'), col('Progress', { percent: true }), col('Start'), col('Due'), col('Completed'), col('Owner')],
        rows: [...projects].sort((a, b) => a.project_id.localeCompare(b.project_id, undefined, { numeric: true })).map((p) => [p.project_id, p.name, p.status, p.progress, showDate(p.start_date), showDate(p.due_date), showDate(p.completed_date), p.ownerName]) },
    ],
  };

  // ---------- activities ----------
  const acts = all.activities.filter((a) => (!f.type || a.typeId === f.type) && (!f.person || a.assigned_to === f.person) && inPeriod(when(a), a.year, f));
  const done = acts.filter((a) => a.status === 'Done'), live = acts.filter((a) => a.status !== 'Cancelled');
  const kind = (r: ActivityView[], k: string) => r.filter((a) => completionType(a, on) === k).length;
  // Completed work is counted in the month and year it was finished, whatever year the record belongs to.
  const finished = all.activities.filter((a) => a.status === 'Done' && a.completed_date && (!f.type || a.typeId === f.type) && (!f.person || a.assigned_to === f.person));
  const span = f.month && f.year ? [`${f.year}-${f.month}`] : months(f.year, on).filter((m) => !f.month || m.endsWith(f.month));
  const perMonth = span.map((m) => finished.filter((a) => a.completed_date!.startsWith(m)).length);
  const perYear = group(finished.filter((a) => (!f.year || a.completed_date!.startsWith(f.year)) && (!f.month || a.completed_date!.slice(5, 7) === f.month)), (a) => a.completed_date!.slice(0, 4)).sort(byName);
  const people = group(live, (a) => a.assignedName).sort(bySize);
  const timed = group(done.filter((a) => completionType(a) !== 'No Due Date'), (a) => a.completed_date!.slice(0, 4)).sort(byName);
  const late = acts.filter((a) => isOverdue(a, on)).sort((a, b) => a.due_date!.localeCompare(b.due_date!));
  const rate = (r: ActivityView[]) => pct(kind(r, 'On Time'), kind(r, 'On Time') + kind(r, 'Late'));
  const noDue = kind(done, 'No Due Date');
  const activitySection: Section = {
    key: 'activities', title: 'Activities',
    figures: [['Total activities', String(acts.length)], ['Done', String(done.length)], ['Completion rate', show(pct(done.length, live.length), '%')], ['Overdue', String(late.length)],
      ['On-time rate', show(rate(done), '%')], ['Average duration', days(mean(done.map(durationDays).filter((d) => d !== null)))]],
    blocks: [
      { title: 'Completed by month', note: f.year ? undefined : 'The last 12 months', empty: 'Nothing was completed in this period', columns: [col('Month'), col('Completed')], rows: perMonth.some(Boolean) ? span.map((m, i) => [monthLabel(m), perMonth[i]]) : [],
        chart: { kind: 'columns', labels: span.map(monthLabel), series: [{ name: 'Completed', color: 'blue', values: perMonth }] } },
      { title: 'Completed by year', empty: 'Nothing was completed in this period', columns: [col('Year'), col('Completed')], rows: perYear.map(([y, r]) => [y, r.length]), chart: { kind: 'columns', labels: perYear.map(([y]) => y), series: [{ name: 'Completed', color: 'blue', values: perYear.map(([, r]) => r.length) }] } },
      { title: 'Work by person', note: 'Without cancelled activities', empty: 'No activities match these filters', columns: [col('Person', { wide: true }), col('Activities'), col('Done'), col('Open'), col('Overdue'), col('On-time rate', { percent: true })],
        rows: people.map(([n, r]) => { const d = r.filter((a) => a.status === 'Done').length; return [n, r.length, d, r.length - d, r.filter((a) => isOverdue(a, on)).length, rate(r)]; }), chart: bars(people.map(([n]) => n), 'Activities', people.map(([, r]) => r.length)) },
      { title: 'On time and late', note: noDue ? `Leaves out ${noDue} completed ${noDue === 1 ? 'activity' : 'activities'} without the dates needed` : undefined, empty: 'No completed activities with a due date', columns: [col('Year completed'), col('On time'), col('Late'), col('On-time rate', { percent: true })],
        rows: timed.map(([y, r]) => [y, kind(r, 'On Time'), kind(r, 'Late'), rate(r)]),
        chart: { kind: 'columns', labels: timed.map(([y]) => y), series: [{ name: 'On time', color: 'green', values: timed.map(([, r]) => kind(r, 'On Time')) }, { name: 'Late', color: 'red', values: timed.map(([, r]) => kind(r, 'Late')) }] } },
      { title: 'Overdue activities', empty: 'Nothing is overdue', columns: [col('ID'), col('Activity', { wide: true }), col('Project', { wide: true }), col('Assigned to'), col('Due'), col('Days late')], rows: late.map((a) => [a.activity_id, a.name, a.projectName, a.assignedName, showDate(a.due_date), delayDays(a, on)]) },
    ],
  };

  // ---------- BAU ----------
  // Records that are not due yet say nothing about performance, so they are left out until they are done or due.
  const bau = all.bau.filter((b) => b.status !== 'Cancelled' && (b.status === 'Done' || b.deadline <= on) && (!f.person || b.assigned_to === f.person) && (!f.year || b.deadline.startsWith(f.year)) && (!f.month || b.deadline.slice(5, 7) === f.month));
  const n = (r: BauView[], t: string) => r.filter((b) => bauTiming(b, on) === t).length;
  const bRate = (r: BauView[]) => pct(n(r, 'On Time'), n(r, 'On Time') + n(r, 'Late'));
  const bDone = (r: BauView[]) => r.filter((b) => b.status === 'Done').length;
  const delay = (r: BauView[]) => mean(r.filter((b) => bauTiming(b, on) === 'Late').map((b) => bauDelay(b, on)));
  const bMonths = group(bau, (b) => b.deadline.slice(0, 7)).sort(byName);
  const table = (rows: [string, BauView[]][]) => rows.map(([name, r]) => [name, r.length, bDone(r), n(r, 'On Time'), n(r, 'Late'), n(r, 'Overdue'), bRate(r), delay(r)] as Cell[]);
  const columns = (first: string) => [col(first, { wide: true }), col('Due'), col('Done'), col('On time'), col('Late'), col('Overdue'), col('On-time rate', { percent: true }), col('Average days late')];
  const tasks = group(bau, (b) => b.taskName).sort(bySize), owners = group(bau, (b) => b.assignedName).sort(bySize);
  const noBau = 'No BAU records are done or due in this period';
  const rated = (rows: [string, BauView[]][]) => rows.filter(([, r]) => bRate(r) !== null);
  const bauSection: Section = {
    key: 'bau', title: 'BAU', note: `Records that are done or due.${f.type ? ' The project type filter does not apply to BAU.' : ''}`,
    figures: [['Records due', String(bau.length)], ['Completion rate', show(pct(bDone(bau), bau.length), '%')], ['On-time rate', show(bRate(bau), '%')], ['Late', String(n(bau, 'Late'))], ['Overdue', String(n(bau, 'Overdue'))], ['Average days late', show(delay(bau))]],
    blocks: [
      { title: 'BAU by month', empty: noBau, columns: [col('Month'), col('Due'), col('Done'), col('Completion rate', { percent: true }), col('On time'), col('Late'), col('On-time rate', { percent: true })],
        rows: bMonths.map(([m, r]) => [monthLabel(m), r.length, bDone(r), pct(bDone(r), r.length), n(r, 'On Time'), n(r, 'Late'), bRate(r)]),
        chart: { kind: 'columns', labels: bMonths.slice(-12).map(([m]) => monthLabel(m)), series: [{ name: 'On time', color: 'green', values: bMonths.slice(-12).map(([, r]) => n(r, 'On Time')) }, { name: 'Late', color: 'red', values: bMonths.slice(-12).map(([, r]) => n(r, 'Late')) }] } },
      { title: 'On-time rate by task', empty: noBau, columns: columns('Task'), rows: table(tasks), chart: bars(rated(tasks).map(([t]) => t), 'On-time rate', rated(tasks).map(([, r]) => bRate(r)!), true) },
      { title: 'On-time rate by person', empty: noBau, columns: columns('Person'), rows: table(owners), chart: bars(rated(owners).map(([t]) => t), 'On-time rate', rated(owners).map(([, r]) => bRate(r)!), true) },
    ],
  };
  return [projectSection, activitySection, bauSection];
}

export const cellText = (v: Cell, c: Column) => (v === null || v === '' ? '' : c.percent ? `${v}%` : String(v));
/** Long bar charts keep the largest ten. The table beside them always has every row. */
export function trimChart(chart: Chart): Chart {
  if (chart.kind !== 'bars' || chart.labels.length <= 10) return chart;
  return { ...chart, labels: chart.labels.slice(0, 10), series: chart.series.map((s) => ({ ...s, values: s.values.slice(0, 10) })) };
}
export const hasChart = (b: Block): b is Block & { chart: Chart } => !!b.chart && b.rows.length > 0 && b.chart.labels.length > 0;
