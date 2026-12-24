import { STATUSES, daysBetween, duplicateKey, isDate, syncProgress, type Status } from '../../functions/api/src/rules';

export const FIELDS = [
  { key: 'project_id', label: 'Project_ID', required: true, also: ['id', 'project no', 'project code'] },
  { key: 'project_name', label: 'Project_Name', required: true, also: ['project'] },
  { key: 'activity_name', label: 'Activity_Name', required: true, also: ['activity', 'task', 'task name'] },
  { key: 'project_type', label: 'Project_Type', required: false, also: ['type', 'category'] },
  { key: 'status', label: 'Status', required: true, also: ['activity status'] },
  { key: 'progress', label: 'Progress %', required: false, also: ['progress', 'completion', '% complete'] },
  { key: 'start_date', label: 'Start_Date', required: false, also: ['start'] },
  { key: 'due_date', label: 'Due_Date', required: false, also: ['due', 'deadline'] },
  { key: 'completed_date', label: 'Completed_Date', required: false, also: ['completed', 'end date', 'finish date'] },
  { key: 'year', label: 'Year', required: false, also: [] },
  { key: 'stakeholder', label: 'Stakeholder', required: false, also: ['stakeholders'] },
  { key: 'remark', label: 'Remark', required: false, also: ['remarks', 'notes', 'comment'] },
] as const;
export type Field = (typeof FIELDS)[number]['key'];
export type Cell = string | number | boolean | Date | null | undefined;
export type Mapping = Partial<Record<Field, number>>;
export type Draft = Record<Field, string>;
export interface Checked { row: number; draft: Draft; errors: Partial<Record<Field, string>>; notes: string[]; duplicate: boolean; payload: Record<string, unknown> }

const simple = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').replace(/\s*%\s*$/, '').trim();

/** Find the header row: the one near the top that matches the most known column names. */
export function findHeader(rows: Cell[][]): number {
  let best = 0, score = 0;
  rows.slice(0, 15).forEach((r, i) => { const n = Object.keys(detect(r)).length; if (n > score) { best = i; score = n; } });
  return best;
}
export function detect(header: Cell[]): Mapping {
  const names = header.map(simple);
  const map: Mapping = {};
  const used = new Set<number>();
  for (const exact of [true, false]) {
    for (const f of FIELDS) {
      if (map[f.key] !== undefined) continue;
      const wanted = exact ? [simple(f.label)] : f.also.map(simple);
      const i = names.findIndex((n, j) => n && !used.has(j) && wanted.includes(n));
      if (i >= 0) { map[f.key] = i; used.add(i); }
    }
  }
  return map;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const iso = (y: number, m: number, d: number) => {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isDate(s) ? s : null;
};
const fullYear = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));

/** Reads Excel dates, 10-Feb-2025, 2025-02-10 and 10/02/2025 (day first). Returns null if it is not a date. */
export function readDate(v: string): { value: string; dayFirst: boolean } | null {
  const s = v.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) { const d = iso(+m[1], +m[2], +m[3]); return d ? { value: d, dayFirst: false } : null; }
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]+(\d{4}|\d{2})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1;
    const d = month ? iso(fullYear(m[3]), month, +m[1]) : null;
    return d ? { value: d, dayFirst: false } : null;
  }
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s);
  if (m) { const d = iso(fullYear(m[3]), +m[2], +m[1]); return d ? { value: d, dayFirst: +m[1] <= 12 && +m[1] !== +m[2] } : null; }
  return null;
}

/** Turn a spreadsheet cell into the text shown in the preview. */
function toText(field: Field, v: Cell): string {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') {
    // Excel stores 100% as the number 1, and may drop the leading zero of 01.
    if (field === 'progress') return String(Math.round((v <= 1 ? v * 100 : v) * 100) / 100);
    if (field === 'project_id') return String(v).padStart(2, '0');
    if (field.endsWith('_date') && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 86_400_000)).toISOString().slice(0, 10);
  }
  return String(v).trim();
}

export function toDrafts(rows: Cell[][], header: number, map: Mapping): { row: number; draft: Draft }[] {
  return rows.slice(header + 1)
    .map((cells, i) => ({
      row: header + i + 2,
      draft: Object.fromEntries(FIELDS.map((f) => [f.key, map[f.key] === undefined ? '' : toText(f.key, cells[map[f.key]!])])) as Draft,
    }))
    .filter(({ draft }) => Object.values(draft).some(Boolean));
}

const ALIASES: Record<string, Status> = {
  completed: 'Done', complete: 'Done', finished: 'Done', closed: 'Done', ongoing: 'In Progress', 'on going': 'In Progress', wip: 'In Progress',
  'not start': 'Not Started', 'to do': 'Not Started', todo: 'Not Started', hold: 'On Hold', canceled: 'Cancelled',
};
function readStatus(v: string): Status | null {
  const s = simple(v);
  return STATUSES.find((x) => simple(x) === s) ?? ALIASES[s] ?? null;
}

export interface Context { existing: Set<string>; projects: Map<string, { name: string; typeName: string }>; types: string[]; canAddTypes: boolean }

export function check(drafts: { row: number; draft: Draft }[], ctx: Context): Checked[] {
  const seen = new Set(ctx.existing);
  const names = new Map([...ctx.projects].map(([id, p]) => [id, p]));
  return drafts.map(({ row, draft }) => {
    const errors: Checked['errors'] = {};
    const notes: string[] = [];
    for (const f of FIELDS) if (f.required && !draft[f.key]) errors[f.key] = 'Required';

    const id = draft.project_id;
    if (id.length > 36) errors.project_id = 'At most 36 characters';
    if (draft.project_name.length > 200) errors.project_name = 'At most 200 characters';
    if (draft.activity_name.length > 500) errors.activity_name = 'At most 500 characters';

    const dates: Record<string, string | null> = {};
    for (const k of ['start_date', 'due_date', 'completed_date'] as const) {
      dates[k] = null;
      if (!draft[k]) continue;
      const d = readDate(draft[k]);
      if (!d) errors[k] = 'Not a date. Try 10-Feb-2025';
      else { dates[k] = d.value; if (d.dayFirst) notes.push(`${draft[k]} was read as day/month/year`); }
    }
    if (dates.start_date && dates.due_date && dates.due_date < dates.start_date) errors.due_date = 'Before the start date';
    if (dates.start_date && dates.completed_date && daysBetween(dates.start_date, dates.completed_date) < 0) errors.completed_date = 'Before the start date';

    const status = readStatus(draft.status);
    if (draft.status && !status) errors.status = `Use one of: ${STATUSES.join(', ')}`;

    const raw = draft.progress.replace('%', '').trim();
    const given = raw === '' ? null : Number(raw);
    if (given !== null && !(given >= 0 && given <= 100)) errors.progress = 'Use 0 to 100';
    const progress = status ? syncProgress(status, given ?? 0) : 0;
    if (status && given !== null && !errors.progress && Math.round(given) !== progress) notes.push(`Progress ${raw}% becomes ${progress}% to match ${status}`);
    if (status === 'Done' && !draft.completed_date) notes.push('Done, but has no completed date');
    if (status && status !== 'Done' && dates.completed_date) notes.push(`Completed date is left out because the status is ${status}`);

    const year = draft.year ? Number(draft.year) : Number((dates.start_date ?? '').slice(0, 4)) || null;
    if (draft.year && !(Number.isInteger(year) && year! >= 2000 && year! <= 2100)) errors.year = 'Use a year such as 2026';
    else if (year && dates.start_date && year !== Number(dates.start_date.slice(0, 4))) notes.push('Year is different from the start date');

    const type = draft.project_type || 'Other';
    const known = names.get(id);
    if (known) {
      if (draft.project_name && simple(known.name) !== simple(draft.project_name)) notes.push(`Project ${id} is already called "${known.name}". That name is kept`);
      if (draft.project_type && simple(known.typeName) !== simple(type)) notes.push(`Project ${id} already has the type "${known.typeName}". That type is kept`);
    } else {
      if (!ctx.types.some((t) => simple(t) === simple(type))) {
        if (ctx.canAddTypes) notes.push(`"${type}" is added as a new project type`);
        else errors.project_type = 'Not on the list of project types';
      }
      if (id) names.set(id, { name: draft.project_name, typeName: type });
    }

    const key = duplicateKey(id, draft.activity_name, dates.start_date);
    const duplicate = seen.has(key);
    if (!Object.keys(errors).length) seen.add(key);
    return { row, draft, errors, notes, duplicate, payload: {
      row, project_id: id, project_name: draft.project_name, activity_name: draft.activity_name, project_type: type, status, progress,
      ...dates, year, stakeholder: draft.stakeholder, remark: draft.remark,
    } };
  });
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function readFile(file: File): Promise<{ name: string; rows: Cell[][] }[]> {
  if (/\.csv$/i.test(file.name)) {
    // A CSV has no cell types, so put back a leading zero that Excel may have removed from Project_ID.
    const rows: Cell[][] = parseCsv(await file.text());
    const h = findHeader(rows);
    const col = detect(rows[h] ?? []).project_id;
    if (col !== undefined) for (const r of rows.slice(h + 1)) if (/^\d$/.test(String(r[col] ?? ''))) r[col] = '0' + r[col];
    return [{ name: file.name, rows }];
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Please choose an .xlsx or .csv file. Save older .xls files as .xlsx first.');
  const { default: read } = await import('read-excel-file/browser');
  return (await read(file)).map((s) => ({ name: s.sheet, rows: s.data as Cell[][] }));
}
