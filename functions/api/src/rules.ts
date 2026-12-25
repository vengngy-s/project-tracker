/**
 * Business rules shared by the server function and the web app.
 * Dates are plain "YYYY-MM-DD" text, so they never shift between time zones.
 */
export const STATUSES = ['Not Started', 'In Progress', 'Pending', 'On Hold', 'Done', 'Cancelled'] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const ROLES = ['member', 'manager', 'admin'] as const;
export type Role = (typeof ROLES)[number];
export const TIME_ZONE = 'Asia/Phnom_Penh';

export type CompletionType = 'On Time' | 'Late' | 'No Due Date' | 'Overdue' | 'Open';

export const isStatus = (v: unknown): v is Status => STATUSES.includes(v as Status);
export const isPriority = (v: unknown): v is Priority => PRIORITIES.includes(v as Priority);
export const isRole = (v: unknown): v is Role => ROLES.includes(v as Role);

export function isDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Today's date in Cambodia. */
export function today(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/** Whole days from a to b. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

/**
 * Keep progress in step with status.
 * Not Started = 0, Done = 100, In Progress = 1-99, everything else keeps its value.
 */
export function syncProgress(status: Status, progress: number): number {
  const p = Math.round(Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0)));
  if (status === 'Not Started') return 0;
  if (status === 'Done') return 100;
  if (status === 'In Progress') return Math.min(99, Math.max(1, p));
  return p;
}

/** The status that follows when someone moves the progress slider. */
export function statusFromProgress(current: Status, progress: number): Status {
  if (progress >= 100) return 'Done';
  if (progress <= 0) return current === 'In Progress' || current === 'Done' ? 'Not Started' : current;
  return current === 'Not Started' || current === 'Done' ? 'In Progress' : current;
}

/** Average activity progress. Cancelled work is left out. `weight` is ready for weighted progress later. */
export function projectProgress(items: { status: string; progress: number; weight?: number }[]): number {
  const live = items.filter((a) => a.status !== 'Cancelled');
  const total = live.reduce((s, a) => s + (a.weight ?? 1), 0);
  if (!total) return 0;
  return Math.round(live.reduce((s, a) => s + a.progress * (a.weight ?? 1), 0) / total);
}

/** A project's progress: the average of its activities, or the value set by hand while it has none. */
export const progressOf = (status: Status, byHand: number, items: { status: string; progress: number; weight?: number }[]): number =>
  items.length ? projectProgress(items) : syncProgress(status, byHand);

interface Dated { status: string; start_date?: string | null; due_date?: string | null; completed_date?: string | null }

export function isOverdue(a: Dated, on: string = today()): boolean {
  return a.status !== 'Done' && a.status !== 'Cancelled' && !!a.due_date && a.due_date < on;
}

/** Calendar days from start to completion, counting both ends. */
export function durationDays(a: Dated): number | null {
  if (!a.start_date || !a.completed_date) return null;
  return daysBetween(a.start_date, a.completed_date) + 1;
}

export function delayDays(a: Dated, on: string = today()): number {
  if (!a.due_date || a.status === 'Cancelled') return 0;
  const end = a.status === 'Done' ? a.completed_date : on;
  return end ? Math.max(0, daysBetween(a.due_date, end)) : 0;
}

export function completionType(a: Dated, on: string = today()): CompletionType {
  if (a.status === 'Done') {
    if (!a.due_date || !a.completed_date) return 'No Due Date';
    return a.completed_date <= a.due_date ? 'On Time' : 'Late';
  }
  return isOverdue(a, on) ? 'Overdue' : 'Open';
}

export const pad = (n: number, width: number) => String(n).padStart(width, '0');

/** The number at the end of an ID: "07" -> 7, "ACT-0012" -> 12. */
export function idNumber(id: string): number {
  const m = /(\d{1,9})$/.exec(id);
  return m ? Number(m[1]) : 0;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Two activities are the same record when Project_ID, name and start date all match. */
export const duplicateKey = (projectId: string, name: string, start: string | null | undefined) =>
  [norm(projectId), norm(name), start ?? ''].join('|');
export const sameText = (a: string, b: string) => norm(a) === norm(b);

// ---------- working days and BAU deadlines ----------
export const FREQUENCIES = ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Annually', 'Custom'] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const isFrequency = (v: unknown): v is Frequency => FREQUENCIES.includes(v as Frequency);

/** Exceptions to the normal week: true is a working day, false is off. Every other date follows Monday to Friday. */
export type DayMap = ReadonlyMap<string, boolean>;
export const dayMap = (rows: { date: string; working_status: string }[]): DayMap => new Map(rows.map((r) => [r.date, r.working_status === 'WD']));

export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
/** 0 is Monday, 6 is Sunday. */
export const weekday = (date: string) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const isWorkingDay = (date: string, days: DayMap) => days.get(date) ?? weekday(date) < 5;

/** The nth working day from `from` to `to`. If there are fewer, the last one. Null if there are none. */
export function nthWorkingDay(from: string, to: string, n: number, days: DayMap): string | null {
  let last: string | null = null;
  for (let d = from, seen = 0; d <= to; d = addDays(d, 1)) {
    if (!isWorkingDay(d, days)) continue;
    last = d;
    if (++seen === n) return d;
  }
  return last;
}

export interface BauPlan { frequency: Frequency; deadline_working_day?: number | null; custom_dates?: string | null; start_date?: string | null }
export interface BauPeriod { period: string; deadline: string }
const STEP: Partial<Record<Frequency, number>> = { Monthly: 1, Quarterly: 3, Annually: 12 };
const monthStart = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
export const customDates = (text: string | null | undefined) => [...new Set((text ?? '').split(/[\s,;]+/).filter(Boolean))].sort();

/** Every period of a task that starts between two dates, with its deadline. Nothing due before the task's start date is included. */
export function bauPeriods(plan: BauPlan, from: string, to: string, days: DayMap): BauPeriod[] {
  const out: BauPeriod[] = [];
  const add = (period: string, deadline: string | null) => { if (deadline && (!plan.start_date || deadline >= plan.start_date)) out.push({ period, deadline }); };
  const step = STEP[plan.frequency];
  if (step) {
    let y = Number(from.slice(0, 4)), m = Math.floor((Number(from.slice(5, 7)) - 1) / step) * step;
    for (;; m += step) {
      if (m > 11) { y++; m = 0; }
      const first = monthStart(y, m);
      if (first > to) return out;
      const period = step === 1 ? first.slice(0, 7) : step === 3 ? `${y}-Q${m / 3 + 1}` : String(y);
      add(period, nthWorkingDay(first, addDays(monthStart(y, m + step), -1), plan.deadline_working_day || 5, days));
    }
  }
  if (plan.frequency === 'Weekly') {
    for (let mon = addDays(from, -weekday(from)); mon <= to; mon = addDays(mon, 7)) {
      add(isoWeek(mon), nthWorkingDay(mon, addDays(mon, 6), plan.deadline_working_day || 7, days));
    }
  } else if (plan.frequency === 'Daily') {
    for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkingDay(d, days)) add(d, d);
  } else for (const d of customDates(plan.custom_dates)) if (d >= from && d <= to) add(d, d);
  return out;
}
function isoWeek(monday: string): string {
  const year = addDays(monday, 3).slice(0, 4); // a week belongs to the year of its Thursday
  const first = addDays(`${year}-01-04`, -weekday(`${year}-01-04`));
  return `${year}-W${pad(daysBetween(first, monday) / 7 + 1, 2)}`;
}
/** How far ahead records are made: this period and the next one. Daily work is made on the day. */
export function bauHorizon(frequency: Frequency, on: string): string {
  const y = Number(on.slice(0, 4)), m = Number(on.slice(5, 7)) - 1;
  if (frequency === 'Daily') return on;
  if (frequency === 'Weekly') return addDays(on, 7 - weekday(on));
  if (frequency === 'Custom') return '2100-12-31';
  const step = STEP[frequency]!;
  return monthStart(y, Math.floor(m / step) * step + step);
}
export function periodLabel(period: string): string {
  let x = /^(\d{4})-(\d{2})$/.exec(period);
  if (x) return `${MONTH_NAMES[Number(x[2]) - 1]} ${x[1]}`;
  x = /^(\d{4})-W(\d{2})$/.exec(period);
  if (x) return `Week ${Number(x[2])}, ${x[1]}`;
  x = /^(\d{4})-Q(\d)$/.exec(period);
  if (x) return `Q${x[2]} ${x[1]}`;
  x = /^(\d{4})-(\d{2})-(\d{2})$/.exec(period);
  return x ? `${Number(x[3])} ${MONTH_NAMES[Number(x[2]) - 1].slice(0, 3)} ${x[1]}` : period;
}

export type BauTiming = 'On Time' | 'Late' | 'Overdue' | 'Pending' | 'Not Started' | 'Cancelled';
interface Cycle { status: string; deadline: string; completed_at?: string | null }
export function bauTiming(c: Cycle, on: string = today()): BauTiming {
  if (c.status === 'Cancelled') return 'Cancelled';
  if (c.status === 'Done') return bauDelay(c, on) ? 'Late' : 'On Time';
  if (c.deadline < on) return 'Overdue';
  return c.status === 'Not Started' ? 'Not Started' : 'Pending';
}
/** Calendar days after the deadline, using the date in Cambodia. */
export function bauDelay(c: Cycle, on: string = today()): number {
  if (c.status === 'Cancelled') return 0;
  const end = c.status === 'Done' ? (c.completed_at ? today(new Date(c.completed_at)) : c.deadline) : on;
  return Math.max(0, daysBetween(c.deadline, end));
}
