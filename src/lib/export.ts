import { completionType, delayDays, durationDays, today } from '../../functions/api/src/rules';
import { bauDelay, bauTiming, periodLabel, MONTH_NAMES } from '../../functions/api/src/rules';
import type { ActivityView, BauView, CourseView, ProjectView } from './types';

type Value = string | number | null;
interface Column<T> { header: string; value: (row: T) => Value; kind?: 'date' | 'percent'; width?: number }

/** Your 11 Excel columns come first and in the same order, then the extra ones. */
export const ACTIVITY_COLUMNS: Column<ActivityView>[] = [
  { header: 'Project_ID', value: (a) => a.projectId, width: 11 }, { header: 'Project_Name', value: (a) => a.projectName, width: 32 },
  { header: 'Activity_Name', value: (a) => a.name, width: 48 }, { header: 'Project_Type', value: (a) => a.typeName, width: 18 },
  { header: 'Status', value: (a) => a.status, width: 13 }, { header: 'Progress %', value: (a) => a.progress, kind: 'percent', width: 11 },
  { header: 'Start_Date', value: (a) => a.start_date, kind: 'date', width: 13 }, { header: 'Completed_Date', value: (a) => a.completed_date, kind: 'date', width: 16 },
  { header: 'Year', value: (a) => a.year, width: 7 }, { header: 'Stakeholder', value: (a) => a.stakeholderName, width: 24 },
  { header: 'Remark', value: (a) => a.remark, width: 36 },
  { header: 'Activity_ID', value: (a) => a.activity_id, width: 12 }, { header: 'Due_Date', value: (a) => a.due_date, kind: 'date', width: 13 },
  { header: 'Assigned_To', value: (a) => a.assignedName, width: 20 }, { header: 'Priority', value: (a) => a.priority, width: 10 },
  { header: 'Duration_Days', value: durationDays, width: 14 }, { header: 'Delay_Days', value: (a) => delayDays(a), width: 11 },
  { header: 'Completion_Type', value: (a) => completionType(a), width: 16 },
];
export const PROJECT_COLUMNS: Column<ProjectView>[] = [
  { header: 'Project_ID', value: (p) => p.project_id, width: 11 }, { header: 'Project_Name', value: (p) => p.name, width: 32 },
  { header: 'Project_Description', value: (p) => p.description, width: 40 }, { header: 'Project_Type', value: (p) => p.typeName, width: 18 },
  { header: 'Project_Status', value: (p) => p.status, width: 14 }, { header: 'Progress %', value: (p) => p.progress, kind: 'percent', width: 11 },
  { header: 'Activities', value: (p) => p.activity_count, width: 10 }, { header: 'Priority', value: (p) => p.priority, width: 10 },
  { header: 'Start_Date', value: (p) => p.start_date, kind: 'date', width: 13 }, { header: 'Due_Date', value: (p) => p.due_date, kind: 'date', width: 13 },
  { header: 'Completed_Date', value: (p) => p.completed_date, kind: 'date', width: 16 }, { header: 'Year', value: (p) => p.year, width: 7 },
  { header: 'Stakeholder', value: (p) => p.stakeholderName, width: 24 }, { header: 'Project_Owner', value: (p) => p.ownerName, width: 20 },
  { header: 'Remark', value: (p) => p.remark, width: 36 },
];

export const COURSE_COLUMNS: Column<CourseView>[] = [
  { header: 'No', value: (c) => c.no, width: 6 }, { header: 'Course', value: (c) => c.course, width: 18 }, { header: 'Title', value: (c) => c.title, width: 48 },
  { header: 'Completed date', value: (c) => c.completed_date, kind: 'date', width: 16 }, { header: 'Member', value: (c) => c.memberName, width: 24 },
  { header: 'Link', value: (c) => c.link, width: 48 }, { header: 'Month', value: (c) => courseMonth(c), width: 12 }, { header: 'Year', value: (c) => courseYear(c), width: 8 },
];
export const courseMonth = (c: { completed_date: string | null }) => (c.completed_date ? MONTH_NAMES[Number(c.completed_date.slice(5, 7)) - 1] : '');
export const courseYear = (c: { completed_date: string | null }) => (c.completed_date ? Number(c.completed_date.slice(0, 4)) : null);
export const BAU_COLUMNS: Column<BauView>[] = [
  { header: 'BAU_ID', value: (b) => b.bauId, width: 10 }, { header: 'BAU_Name', value: (b) => b.taskName, width: 36 }, { header: 'Period', value: (b) => periodLabel(b.period), width: 18 },
  { header: 'Deadline', value: (b) => b.deadline, kind: 'date', width: 13 }, { header: 'Assigned_To', value: (b) => b.assignedName, width: 22 }, { header: 'Status', value: (b) => b.status, width: 13 },
  { header: 'Progress %', value: (b) => b.progress, kind: 'percent', width: 11 }, { header: 'Completed_Date', value: (b) => (b.completed_at ? today(new Date(b.completed_at)) : null), kind: 'date', width: 16 },
  { header: 'Result', value: (b) => bauTiming(b), width: 13 }, { header: 'Delay_Days', value: (b) => bauDelay(b), width: 11 }, { header: 'Remark', value: (b) => b.remark, width: 36 },
];

/** Text that starts like a formula gets a leading quote, so a spreadsheet never runs it. */
const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const cell = (v: Value) => {
    const s = typeof v === 'string' ? safe(v) : String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = rows.map((r) => columns.map((c) => cell(c.kind === 'percent' ? `${c.value(r)}%` : c.value(r))).join(','));
  return '\uFEFF' + [columns.map((c) => c.header).join(','), ...lines].join('\r\n');
}

export async function exportRows<T>(name: string, rows: T[], columns: Column<T>[], format: 'xlsx' | 'csv') {
  let blob: Blob;
  if (format === 'csv') blob = new Blob([toCsv(rows, columns)], { type: 'text/csv;charset=utf-8' });
  else {
    const { default: write } = await import('write-excel-file/browser');
    const header = columns.map((c) => ({ value: c.header, fontWeight: 'bold' as const }));
    const body = rows.map((r) => columns.map((c) => {
      const v = c.value(r);
      if (v == null || v === '') return null;
      if (c.kind === 'date') return { value: new Date(v + 'T00:00:00Z'), type: Date, format: 'dd-mmm-yyyy' };
      if (c.kind === 'percent') return { value: Number(v) / 100, type: Number, format: '0%' };
      return typeof v === 'number' ? { value: v, type: Number } : { value: v, type: String };
    }));
    blob = await write([header, ...body] as any, { columns: columns.map((c) => ({ width: c.width })), stickyRowsCount: 1 } as any).toBlob();
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${name}_${today()}.${format}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
