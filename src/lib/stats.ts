import { STATUSES, bauDelay, bauTiming, completionType, today } from '../../functions/api/src/rules';
import type { ActivityView, BauView, ProjectView } from './types';

export interface DashFilters { year: string; type: string; project: string; stakeholder: string; assigned: string; status: string }

export function applyFilters(projects: ProjectView[], activities: ActivityView[], f: DashFilters) {
  const acts = activities.filter((a) => (!f.year || a.year === +f.year) && (!f.type || a.typeId === f.type) && (!f.project || a.project === f.project)
    && (!f.stakeholder || a.stakeholder === f.stakeholder) && (!f.assigned || a.assigned_to === f.assigned) && (!f.status || a.status === f.status));
  const withWork = new Set(acts.map((a) => a.project));
  // A project counts if some of its work matches. One with no activities yet is matched on its own details.
  const projs = projects.filter((p) => withWork.has(p.$id) || (!p.activity_count && (!f.year || p.year === +f.year) && (!f.type || p.type === f.type)
    && (!f.project || p.$id === f.project) && (!f.stakeholder || p.stakeholder === f.stakeholder) && (!f.assigned || p.owner === f.assigned) && (!f.status || p.status === f.status)));
  return { projs, acts };
}

export function kpis(projects: ProjectView[], activities: ActivityView[]) {
  const count = (s: string) => activities.filter((a) => a.status === s).length;
  const live = activities.length - count('Cancelled');
  const liveProjects = projects.filter((p) => p.status !== 'Cancelled');
  return {
    projects: projects.length, activities: activities.length, done: count('Done'), inProgress: count('In Progress'), notStarted: count('Not Started'),
    overdue: activities.filter((a) => a.overdue).length,
    average: liveProjects.length ? Math.round(liveProjects.reduce((s, p) => s + p.progress, 0) / liveProjects.length) : 0,
    rate: live ? Math.round((count('Done') / live) * 100) : 0,
  };
}

export interface Point { name: string; value: number }
export function tally(names: string[], top = 8): Point[] {
  const m = new Map<string, number>();
  for (const n of names) m.set(n || 'Not set', (m.get(n || 'Not set') ?? 0) + 1);
  const all = [...m].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  if (all.length <= top) return all;
  const rest = all.slice(top - 1);
  return [...all.slice(0, top - 1), { name: `${rest.length} others`, value: rest.reduce((s, r) => s + r.value, 0) }];
}
export const byStatus = (acts: ActivityView[]) => STATUSES.map((name) => ({ name, value: acts.filter((a) => a.status === name).length })).filter((x) => x.value);

export function projectsByYear(projects: ProjectView[]): Point[] {
  const years = projects.filter((p) => p.status === 'Done' && p.completed_date).map((p) => +p.completed_date!.slice(0, 4));
  if (!years.length) return [];
  const from = Math.min(...years), to = Math.max(...years);
  return Array.from({ length: to - from + 1 }, (_, i) => ({ name: String(from + i), value: years.filter((y) => y === from + i).length }));
}
/** Twelve months: the chosen year, or the last twelve up to this month. */
export function completedByMonth(acts: ActivityView[], year: string): Point[] {
  const now = today();
  const end = year ? new Date(Date.UTC(+year, 11, 1)) : new Date(Date.UTC(+now.slice(0, 4), +now.slice(5, 7) - 1, 1));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 11 + i, 1));
    const key = d.toISOString().slice(0, 7);
    return { name: d.toLocaleString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }), value: acts.filter((a) => a.status === 'Done' && a.completed_date?.startsWith(key)).length };
  });
}
export function punctuality(acts: ActivityView[]) {
  const done = acts.map((a) => ({ year: a.completed_date?.slice(0, 4) ?? '', type: completionType(a) }));
  const counted = done.filter((d) => d.type === 'On Time' || d.type === 'Late');
  const years = [...new Set(counted.map((d) => d.year))].sort();
  return {
    rows: years.map((name) => ({ name, onTime: counted.filter((d) => d.year === name && d.type === 'On Time').length, late: counted.filter((d) => d.year === name && d.type === 'Late').length })),
    noDueDate: done.filter((d) => d.type === 'No Due Date').length,
  };
}

export function bauStats(rows: BauView[]) {
  const count = (t: string) => rows.filter((r) => bauTiming(r) === t).length;
  const onTime = count('On Time'), late = count('Late');
  const delays = rows.filter((r) => bauTiming(r) === 'Late').map((r) => bauDelay(r));
  return { onTime, late, overdue: count('Overdue'), open: count('Pending') + count('Not Started'),
    rate: onTime + late ? `${Math.round((onTime / (onTime + late)) * 100)}%` : '–',
    delay: delays.length ? `${Math.round((delays.reduce((s, d) => s + d, 0) / delays.length) * 10) / 10} days` : '–' };
}
