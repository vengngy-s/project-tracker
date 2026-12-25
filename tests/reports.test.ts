import { describe, expect, it } from 'vitest';
import { blockCsv } from '../src/lib/report-files';
import { buildReport, type ReportFilters } from '../src/lib/reports';

const none: ReportFilters = { year: '', month: '', person: '', type: '' };
const project = (x: object) => ({ $id: 'p1', project_id: '01', name: 'P', status: 'Done', progress: 100, type: 't1', typeName: 'General', stakeholderName: 'S', owner: 'u1', ownerName: 'Sean', year: 2026, start_date: '2026-01-01', due_date: null, completed_date: '2026-01-10', ...x }) as any;
const activity = (x: object) => ({ $id: 'a', activity_id: 'ACT-1', name: 'A', project: 'p1', projectName: 'P', typeId: 't1', status: 'Done', progress: 100, assigned_to: 'u1', assignedName: 'Sean', year: 2026, start_date: '2026-03-01', due_date: '2026-03-05', completed_date: '2026-03-04', ...x }) as any;
const bau = (x: object) => ({ $id: 'b', taskName: 'Report', assigned_to: 'u1', assignedName: 'Sean', status: 'Done', deadline: '2026-05-08', completed_at: '2026-05-08T03:00:00Z', ...x }) as any;
const data = {
  projects: [project({}), project({ $id: 'p2', status: 'In Progress', progress: 40, type: 't2', typeName: 'Other', owner: 'u2', year: 2027, completed_date: null, start_date: '2026-12-20' }), project({ $id: 'p3', status: 'Cancelled', progress: 10, year: 2027 })],
  activities: [activity({}), activity({ completed_date: '2026-03-09' }), activity({ status: 'In Progress', progress: 50, completed_date: null, due_date: '2026-06-01', assigned_to: 'u2', assignedName: 'Dara' }), activity({ due_date: null, completed_date: '2025-12-30', year: 2025 })],
  bau: [bau({}), bau({ completed_at: '2026-05-11T03:00:00Z' }), bau({ status: 'Not Started', completed_at: null }), bau({ status: 'Not Started', completed_at: null, deadline: '2027-01-11' })],
};
const on = '2026-12-25';
const get = (f: Partial<ReportFilters> = {}) => buildReport(data, { ...none, ...f }, on);
const figures = (i: number, f = {}) => Object.fromEntries(get(f)[i].figures);
const block = (i: number, title: string, f = {}) => get(f)[i].blocks.find((b) => b.title === title)!;

describe('reports', () => {
  it('sums up projects without counting cancelled ones against the rate', () => {
    expect(figures(0)).toEqual({ 'Total projects': '3', Done: '1', 'Completion rate': '50%', 'Average progress': '70%', 'Average duration': '10 days' });
    expect(block(0, 'Projects by year').rows).toEqual([['2026', 1, 1, 100], ['2027', 2, 0, 0]]);
  });
  it('sums up activities', () => {
    expect(figures(1)).toMatchObject({ 'Total activities': '4', Done: '3', 'Completion rate': '75%', Overdue: '1', 'On-time rate': '50%' });
    expect(block(1, 'On time and late').rows).toEqual([['2026', 1, 1, 50]]);
    expect(block(1, 'On time and late').note).toMatch(/1 completed activity/);
    expect(block(1, 'Completed by month').rows.find((r) => r[0] === 'Mar 2026')).toEqual(['Mar 2026', 2]);
    expect(block(1, 'Overdue activities').rows[0].at(-1)).toBe(207);
  });
  it('leaves BAU records out until they are due', () => {
    expect(figures(2)).toEqual({ 'Records due': '3', 'Completion rate': '67%', 'On-time rate': '50%', Late: '1', Overdue: '1', 'Average days late': '3' });
  });
  it('follows the filters', () => {
    expect(figures(0, { person: 'u2' })['Total projects']).toBe('2'); // owns one and works on another
    expect(figures(0, { type: 't2' })['Total projects']).toBe('1');
    expect(figures(1, { year: '2025' })['Total activities']).toBe('1');
    expect(figures(1, { year: '2026', month: '06' })['Total activities']).toBe('1');
    expect(block(1, 'Completed by month', { year: '2026', month: '03' }).rows).toEqual([['Mar 2026', 2]]);
    expect(figures(2, { year: '2027' })['Records due']).toBe('0');
  });
  it('handles having no records at all', () => {
    const empty = buildReport({ projects: [], activities: [], bau: [] }, none, on);
    expect(empty.flatMap((s) => s.blocks).every((b) => !b.rows.length)).toBe(true);
    expect(Object.fromEntries(empty[0].figures)['Completion rate']).toBe('–');
  });
  it('writes safe CSV', () => {
    expect(blockCsv({ title: 'x', empty: '', columns: [{ name: 'A' }, { name: 'B', percent: true }], rows: [['=1+1', 50], ['a, "b"', null]] })).toBe('\uFEFFA,B\r\n\'=1+1,50%\r\n"a, ""b""",');
  });
});
