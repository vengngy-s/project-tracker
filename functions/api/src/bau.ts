import { Access, each } from './access.js';
import { addDays, bauHorizon, bauPeriods, dayMap, today, type BauPlan, type DayMap } from './rules.js';
import { ConflictError, type Row, type Store } from './store.js';

const MOST_NEW = 60; // per task and run, so one run always finishes in time
const open = (c: Row) => c.status !== 'Done' && c.status !== 'Cancelled';

/**
 * Bring a task's records in line with its plan and the working calendar.
 * Finished records are never changed. Work already started is never removed.
 */
export async function syncTask(store: Store, task: Row, days: DayMap, access: Access): Promise<number> {
  const plan = task as unknown as BauPlan;
  const now = today();
  const start: string = task.start_date ?? now;
  const horizon = bauHorizon(plan.frequency, now);
  const valid = new Map((task.active ? bauPeriods(plan, start, horizon, days) : []).map((p) => [p.period, p.deadline]));
  const existing = await store.find('bau_cycles', { template: task.$id });
  const have = new Set(existing.map((c) => c.period));
  const readers = access.bauReaders(task);

  // Fill in past periods, but not endlessly: a month for daily work and a year for the rest.
  const oldest = addDays(now, plan.frequency === 'Daily' ? -31 : -366);
  const missing = [...valid].filter(([period, deadline]) => !have.has(period) && deadline >= oldest).slice(0, MOST_NEW);
  await each(missing, async ([period, deadline]) => {
    try {
      await store.create('bau_cycles', { template: task.$id, period, deadline, assigned_to: task.assigned_to ?? null,
        status: 'Not Started', progress: 0, completed_at: null, delay_days: null, remark: '' }, readers);
    } catch (e) { if (!(e instanceof ConflictError)) throw e; } // another run made it first
  });

  await each(existing.filter(open), async (c) => {
    const deadline = valid.get(c.period);
    if (!deadline) {
      if (c.status === 'Not Started' && (task.active || c.deadline >= now)) await store.remove('bau_cycles', c.$id);
      return;
    }
    if (deadline !== c.deadline || (task.assigned_to ?? null) !== (c.assigned_to ?? null)) {
      await store.update('bau_cycles', c.$id, { deadline, assigned_to: task.assigned_to ?? null }, readers);
    }
  });
  return missing.length;
}

export const loadDays = async (store: Store) => dayMap((await store.find('working_calendar')) as any);

export async function syncAllTasks(store: Store): Promise<number> {
  const [days, access, tasks] = await Promise.all([loadDays(store), Access.load(store), store.find('bau_templates', { active: true })]);
  let made = 0;
  for (const t of tasks) made += await syncTask(store, t, days, access);
  return made;
}
