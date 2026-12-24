import { describe, expect, it } from 'vitest';
import { check, detect, findHeader, parseCsv, readDate, toDrafts, type Cell, type Context } from '../src/lib/importer';
import { toCsv } from '../src/lib/export';

const header = ['Project_ID', 'Project_Name', 'Activity_Name', 'Project_Type', 'Status', 'Progress %', 'Start_Date', 'Completed_Date', 'Year', 'Stakeholder', 'Remark'];
const row: Cell[] = [1, 'Business Understaing', 'First study', 'General', 'Done', 1, new Date('2025-02-10T00:00:00Z'), new Date('2025-02-20T00:00:00Z'), 2025, 'For Advanced Analytics', null];
const ctx = (x: Partial<Context> = {}): Context => ({ existing: new Set(), projects: new Map(), types: ['General', 'Other'], canAddTypes: true, ...x });
const run = (rows: Cell[][], c = ctx()) => check(toDrafts([header, ...rows], 0, detect(header)), c);
const edit = (i: number, v: Cell) => row.map((x, j) => (j === i ? v : x));

describe('reading the workbook', () => {
  it('matches every one of the 11 columns', () => {
    expect(Object.keys(detect(header))).toHaveLength(11);
    expect(findHeader([['My tracker'], [], header, row])).toBe(2);
  });
  it('restores 01, 100% and dates from Excel numbers', () => {
    const [r] = run([row]);
    expect(r.errors).toEqual({});
    expect(r.payload).toMatchObject({ project_id: '01', progress: 100, start_date: '2025-02-10', completed_date: '2025-02-20', year: 2025, status: 'Done' });
  });
  it('reads the date styles people type', () => {
    expect(readDate('10-Feb-2025')).toEqual({ value: '2025-02-10', dayFirst: false });
    expect(readDate('3-Mar-25')?.value).toBe('2025-03-03');
    expect(readDate('10/02/2025')).toEqual({ value: '2025-02-10', dayFirst: true });
    expect(readDate('30-Feb-2025')).toBeNull();
    expect(readDate('soon')).toBeNull();
  });
  it('reads CSV with quotes, commas and line breaks', () => {
    expect(parseCsv('a,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([['a', 'b'], ['x, "y"', '1\n2']]);
  });
});
describe('checking rows', () => {
  it('finds errors', () => {
    expect(run([edit(6, 'soon')])[0].errors).toHaveProperty('start_date');
    expect(run([edit(7, '1-Jan-2025')])[0].errors).toHaveProperty('completed_date');
    expect(run([edit(4, 'Maybe')])[0].errors).toHaveProperty('status');
    expect(run([edit(2, '')])[0].errors).toHaveProperty('activity_name');
  });
  it('marks repeats and explains adjustments', () => {
    const [a, b] = run([row, row]);
    expect([a.duplicate, b.duplicate]).toEqual([false, true]);
    expect(run([edit(3, 'Ad-Hoc')])[0].notes[0]).toMatch(/new project type/);
    expect(run([edit(3, 'Ad-Hoc')], ctx({ canAddTypes: false }))[0].errors).toHaveProperty('project_type');
    expect(run([edit(5, 0.5)])[0].notes[0]).toMatch(/becomes 100%/);
  });
});
it('stops exported text from running as a formula', () => {
  expect(toCsv([{ n: '=1+1' }], [{ header: 'n', value: (r) => r.n }])).toContain("'=1+1");
});
