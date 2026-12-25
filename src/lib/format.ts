const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const showDate = (d: string | null | undefined) => (d ? fmt.format(new Date(d + 'T00:00:00Z')) : '');
export const showTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
export const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
export const STATUS_VAR: Record<string, string> = {
  Done: 'var(--done)', 'In Progress': 'var(--progress)', Pending: 'var(--pending)', 'On Hold': 'var(--hold)', 'Not Started': 'var(--idle)', Cancelled: 'var(--cancelled)',
};
export const ROLE_NAME: Record<string, string> = { member: 'Member', manager: 'Lead', admin: 'Administrator' };
export const TIMING_VAR: Record<string, string> = {
  'On Time': 'var(--done)', Late: 'var(--late)', Overdue: 'var(--late)', Pending: 'var(--progress)', 'Not Started': 'var(--idle)', Cancelled: 'var(--cancelled)',
};
