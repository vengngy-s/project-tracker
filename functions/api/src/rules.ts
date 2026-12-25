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
