import { Access, each, syncAccess, type Actor } from './access.js';
import { loadDays, syncAllTasks, syncTask } from './bau.js';
import {
  DAY_NAMES, bauDelay, customDates, duplicateKey, idNumber, isDate, isFrequency, isPriority, isRole, isStatus, pad, progressOf, sameText, syncProgress, today, weekday,
  type Role, type Status,
} from './rules.js';
import { ConflictError, type Data, type Row, type Store } from './store.js';

export class ApiError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

type Payload = Record<string, any>;
type Handler = (p: Payload, actor: Actor, store: Store) => Promise<unknown>;

const LOOKUPS = { type: 'project_types', stakeholder: 'stakeholders' } as const;
export const IMPORT_LIMIT = 25;

// ---------- reading and checking input ----------

function text(p: Payload, key: string, label: string, max: number, required = false): string {
  const v = p[key] == null ? '' : String(p[key]).trim();
  if (required && !v) throw new ApiError(`${label} is required.`);
  if (v.length > max) throw new ApiError(`${label} is too long (${max} characters at most).`);
  return v;
}
function date(p: Payload, key: string, label: string): string | null {
  const v = p[key];
  if (v == null || v === '') return null;
  if (!isDate(v)) throw new ApiError(`${label} is not a valid date.`);
  return v;
}
function year(p: Payload, start: string | null): number {
  const y = p.year == null || p.year === '' ? Number((start ?? today()).slice(0, 4)) : Number(p.year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new ApiError('Year must be between 2000 and 2100.');
  return y;
}
function status(p: Payload): Status {
  const v = p.status ?? 'Not Started';
  if (!isStatus(v)) throw new ApiError('Status is not one of the allowed values.');
  return v;
}
function priority(p: Payload) {
  const v = p.priority ?? 'Medium';
  if (!isPriority(v)) throw new ApiError('Priority is not one of the allowed values.');
  return v;
}
function progress(p: Payload): number {
  const v = Number(p.progress ?? 0);
  if (!Number.isFinite(v) || v < 0 || v > 100) throw new ApiError('Progress must be between 0 and 100.');
  return v;
}
function checkOrder(start: string | null, due: string | null, completed: string | null) {
  if (start && due && due < start) throw new ApiError('Due date is before the start date.');
  if (start && completed && completed < start) throw new ApiError('Completed date is before the start date.');
}
function need(actor: Actor, ...roles: Role[]) {
  if (!roles.includes(actor.role)) throw new ApiError('Your role does not allow this.', 403);
}
/** Everyone may add their own work. Until an administrator has chosen a lead for someone, only up to these limits. */
export const LIMITS = { projects: [20, 'projects'], activities: [100, 'activities'], bau_templates: [20, 'BAU tasks'] } as const;
async function checkLimit(store: Store, access: Access, actor: Actor, table: keyof typeof LIMITS, adding = 1) {
  if (access.known(actor)) return;
  const [most, name] = LIMITS[table];
  if ((await store.find(table, { created_by: actor.id })).length + adding > most) {
    throw new ApiError(`You can add up to ${most} ${name} until an administrator chooses a lead for you.`, 403);
  }
}
async function mustGet(store: Store, table: string, id: unknown, label: string): Promise<Row> {
  const row = typeof id === 'string' && id ? await store.get(table, id) : null;
  if (!row) throw new ApiError(`${label} was not found. It may have been deleted.`, 404);
  return row;
}
async function ref(store: Store, table: string, id: unknown, label: string, required = false): Promise<string | null> {
  if (!id) {
    if (required) throw new ApiError(`${label} is required.`);
    return null;
  }
  return (await mustGet(store, table, id, label)).$id;
}
/** Check a chosen person. A lead can only choose themselves and their own members. The current choice may always stay. */
function person(access: Access, actor: Actor, id: unknown, label: string, current?: string | null): string | null {
  if (!id) return null;
  if (id === current) return current!;
  const row = access.people.get(String(id));
  if (!row) throw new ApiError(`${label} was not found. It may have been deleted.`, 404);
  if (!access.manages(actor, row.$id)) throw new ApiError(actor.role === 'member' ? 'You can only choose yourself.' : 'You can only choose yourself and your own members.', 403);
  if (!row.active) throw new ApiError(`${row.name} does not have an active account.`);
  return row.$id;
}
const OUTSIDE = 'This is not yours to change. Ask the person it belongs to, their lead or an administrator.';
/** A member's work is always their own. */
const own = (p: Payload, actor: Actor, key: string): Payload => (actor.role === 'member' ? { ...p, [key]: actor.id } : p);

// ---------- shared steps ----------

/** Recalculate a project's progress, and who may see it, from its activities. */
async function refreshProject(store: Store, projectRef: string, access: Access) {
  const project = await store.get('projects', projectRef);
  if (!project) return;
  const activities = await store.find('activities', { project: projectRef });
  const readers = access.projectReaders(project, activities);
  // Work that nobody has yet is visible to the project owner's group, so it follows the owner.
  await each(activities.filter((a) => !a.assigned_to), (a) => store.update('activities', a.$id, {}, access.activityReaders(a, project)));
  await each(await store.find('milestones', { project: projectRef }), (m) => store.update('milestones', m.$id, {}, readers));
  await store.update('projects', projectRef,
    { progress: progressOf(project.status, project.progress ?? 0, activities as any), activity_count: activities.length }, readers);
}

/** Create a row with the next number. If someone else took that number first, try the next one. */
async function createNumbered(
  store: Store, table: string, column: string, format: (n: number) => string, data: Data, readers: string[],
) {
  let n = (await store.max(table, 'seq')) + 1;
  for (let attempt = 0; attempt < 8; attempt++, n++) {
    try {
      return await store.create(table, { ...data, [column]: format(n), seq: n }, readers);
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
    }
  }
  throw new ApiError('Could not create a new ID. Please try again.', 409);
}
const newActivity = (store: Store, data: Data, project: Row, access: Access) =>
  createNumbered(store, 'activities', 'activity_id', (n) => `ACT-${pad(n, 4)}`, data, access.activityReaders(data as Row, project));

/** The activity that has to finish first. It must be in the same project, and the chain must not loop back. */
async function waitsFor(store: Store, id: unknown, project: string, self?: string): Promise<string | null> {
  if (!id) return null;
  const others = new Map((await store.find('activities', { project })).map((a) => [a.$id, a]));
  if (!others.has(String(id))) throw new ApiError('"Waits for" must be another activity in the same project.');
  for (let next: string | null = String(id), steps = 0; next && steps <= others.size; steps++) {
    if (next === self) throw new ApiError('These activities would be waiting for each other.');
    next = others.get(next)?.waits_for ?? null;
  }
  return String(id);
}
async function release(store: Store, id: string) {
  await each(await store.find('activities', { waits_for: id }), (a) => store.update('activities', a.$id, { waits_for: null }));
}

function record(store: Store, activity: Row, actor: Actor, before: Partial<Row>, note: string) {
  return store.create('activity_updates', {
    activity: activity.$id, project: activity.project, user: actor.id, user_name: actor.name,
    old_status: before.status ?? null, new_status: activity.status,
    old_progress: before.progress ?? null, new_progress: activity.progress, note,
  });
}

/** Done always has a completed date. Anything else never has one. */
const completedDate = (s: Status, given: string | null) => (s === 'Done' ? given ?? today() : null);

async function projectData(p: Payload, store: Store, actor: Actor, access: Access, old?: Row): Promise<Data> {
  const s = status(p);
  const start = date(p, 'start_date', 'Start date');
  const due = date(p, 'due_date', 'Due date');
  const completed = completedDate(s, date(p, 'completed_date', 'Completed date'));
  checkOrder(start, due, completed);
  return {
    name: text(p, 'name', 'Project name', 200, true),
    description: text(p, 'description', 'Description', 5000),
    type: await ref(store, 'project_types', p.type, 'Project type', true),
    // Used while the project has no activities. After that, refreshProject replaces it with their average.
    status: s, progress: syncProgress(s, progress(p)), priority: priority(p), start_date: start, due_date: due, completed_date: completed,
    year: year(p, start),
    stakeholder: await ref(store, 'stakeholders', p.stakeholder, 'Stakeholder'),
    owner: person(access, actor, p.owner, 'Project owner', old?.owner),
    remark: text(p, 'remark', 'Remark', 5000),
  };
}

async function activityData(p: Payload, store: Store, actor: Actor, access: Access, old?: Row): Promise<Data> {
  const s = status(p);
  const start = date(p, 'start_date', 'Start date');
  const due = date(p, 'due_date', 'Due date');
  const completed = completedDate(s, date(p, 'completed_date', 'Completed date'));
  checkOrder(start, due, completed);
  return {
    project: (await mustGet(store, 'projects', p.project, 'Project')).$id,
    name: text(p, 'name', 'Activity name', 500, true),
    status: s, progress: syncProgress(s, progress(p)), priority: priority(p),
    start_date: start, due_date: due, completed_date: completed, year: year(p, start),
    stakeholder: await ref(store, 'stakeholders', p.stakeholder, 'Stakeholder'),
    assigned_to: person(access, actor, p.assigned_to, 'Assigned person', old?.assigned_to),
    waits_for: await waitsFor(store, p.waits_for, String(p.project), old?.$id),
    remark: text(p, 'remark', 'Remark', 5000),
  };
}

/** Plain words for changes that others on the project should be able to look up later. */
function changes(old: Row, row: Row, access: Access): string {
  const name = (id: unknown) => (id ? access.people.get(String(id))?.name ?? 'someone' : 'nobody');
  const list = [['Start date', old.start_date, row.start_date], ['Due date', old.due_date, row.due_date], ['Name', old.name, row.name],
    ['Assigned to', old.assigned_to && name(old.assigned_to), row.assigned_to && name(row.assigned_to)]] as const;
  return list.filter(([, a, b]) => (a || null) !== (b || null)).map(([what, a, b]) => `${what} changed from ${a || 'none'} to ${b || 'none'}.`).join(' ').slice(0, 3000);
}

async function removeActivity(store: Store, id: string) {
  for (const u of await store.find('activity_updates', { activity: id })) await store.remove('activity_updates', u.$id);
  await release(store, id);
  await store.remove('activities', id);
}

// ---------- actions ----------

const actions: Record<string, Handler> = {
  async 'profile.update'(p, actor, store) {
    return store.update('profiles', actor.id, {
      name: text(p, 'name', 'Name', 120, true), department: text(p, 'department', 'Department', 120),
    });
  },

  async 'user.update'(p, actor, store) {
    need(actor, 'admin');
    const profile = await mustGet(store, 'profiles', p.id, 'User');
    if (!isRole(p.role)) throw new ApiError('Role is not one of the allowed values.');
    const active = p.active === true;
    if (profile.$id === actor.id && (!active || p.role !== 'admin')) {
      throw new ApiError('You cannot remove your own administrator access. Ask another administrator.');
    }
    // Only members report to a lead.
    let lead: string | null = null;
    if (p.role === 'member' && p.lead) {
      const l = await mustGet(store, 'profiles', p.lead, 'Lead');
      if (l.$id === profile.$id || l.role === 'member') throw new ApiError(`${l.name} is not a lead.`);
      lead = l.$id;
    }
    const before = await Access.load(store);
    await store.setLabels(profile.$id, active ? [p.role] : []);
    await store.setBlocked(profile.$id, !active);
    const members = await store.find('profiles', { lead: profile.$id });
    if (p.role === 'member') await each(members, (m) => store.update('profiles', m.$id, { lead: null }));
    await store.update('profiles', profile.$id, { role: p.role, active, approved: true, lead, department: text(p, 'department', 'Department', 120) });
    if (profile.role !== p.role || !!profile.active !== active || (profile.lead ?? null) !== lead) {
      // Everyone in the old and the new group sees a different set of projects now.
      const after = await Access.load(store);
      await syncAccess(store, new Set([...before.circle(profile.$id), ...after.circle(profile.$id), ...members.map((m) => m.$id)]));
    }
    return store.get('profiles', profile.$id);
  },

  /** Names for people and stakeholders that appear on a record the caller can see, but whose own record they cannot open. */
  async names(p, _actor, store) {
    const ids = [...new Set((Array.isArray(p.ids) ? p.ids : []).map(String))].slice(0, 100);
    const rows = [...await store.find('profiles', { $id: ids }), ...await store.find('stakeholders', { $id: ids })];
    return Object.fromEntries(rows.map((r) => [r.$id, r.name]));
  },

  /** Members cannot open the table itself, because sign-up is open to anyone. Those with a lead get the list here. */
  async stakeholders(_p, actor, store) { return (await Access.load(store)).known(actor) ? store.find('stakeholders') : []; },

  async 'project.create'(p, actor, store) {
    const access = await Access.load(store);
    await checkLimit(store, access, actor, 'projects');
    const data: Data = { ...await projectData(own(p, actor, 'owner'), store, actor, access), activity_count: 0, created_by: actor.id };
    return createNumbered(store, 'projects', 'project_id', (n) => pad(n, 2), data, access.projectOwnerReaders(data as Row));
  },

  async 'project.update'(p, actor, store) {
    const old = await mustGet(store, 'projects', p.id, 'Project');
    const access = await Access.load(store);
    if (!access.managesProject(actor, old)) throw new ApiError(OUTSIDE, 403);
    const data = await projectData(own({ ...p, progress: p.progress ?? old.progress }, actor, 'owner'), store, actor, access, old);
    if (!data.owner && !old.created_by) data.created_by = actor.id;
    await store.update('projects', old.$id, data);
    await refreshProject(store, old.$id, access);
    return store.get('projects', old.$id);
  },

  async 'project.delete'(p, actor, store) {
    need(actor, 'admin');
    const project = await mustGet(store, 'projects', p.id, 'Project');
    // Activities first: if this stops halfway, the project is still there to delete again.
    const activities = await store.find('activities', { project: project.$id });
    for (const a of activities) await removeActivity(store, a.$id);
    for (const m of await store.find('milestones', { project: project.$id })) await store.remove('milestones', m.$id);
    await store.remove('projects', project.$id);
    return { deleted: activities.length + 1 };
  },

  async 'milestone.save'(p, actor, store) {
    const project = await mustGet(store, 'projects', p.project, 'Project');
    const access = await Access.load(store);
    if (!access.managesProject(actor, project)) throw new ApiError(OUTSIDE, 403);
    const when = date(p, 'date', 'Date');
    if (!when) throw new ApiError('Date is required.');
    const data = { project: project.$id, name: text(p, 'name', 'Name', 120, true), date: when };
    return store.create('milestones', data, access.projectReaders(project, await store.find('activities', { project: project.$id })));
  },
  async 'milestone.delete'(p, actor, store) {
    const row = await mustGet(store, 'milestones', p.id, 'Key date');
    const project = await mustGet(store, 'projects', row.project, 'Project');
    if (!(await Access.load(store)).managesProject(actor, project)) throw new ApiError(OUTSIDE, 403);
    await store.remove('milestones', row.$id);
    return { deleted: 1 };
  },

  async 'activity.create'(p, actor, store) {
    const access = await Access.load(store);
    await checkLimit(store, access, actor, 'activities');
    const project = await mustGet(store, 'projects', p.project, 'Project');
    const others = await store.find('activities', { project: project.$id });
    if (actor.role !== 'admin' && !access.projectReaders(project, others).includes(actor.id)) throw new ApiError(OUTSIDE, 403);
    const data: Data = { ...await activityData(own(p, actor, 'assigned_to'), store, actor, access), created_by: actor.id };
    if (others.some((a) => sameText(a.name, String(data.name)) && (a.start_date ?? null) === data.start_date)) {
      throw new ApiError('This project already has an activity with the same name and start date.', 409);
    }
    const row = await newActivity(store, data, project, access);
    await record(store, row, actor, {}, 'Created');
    await refreshProject(store, row.project, access);
    return row;
  },

  async 'activity.update'(p, actor, store) {
    const old = await mustGet(store, 'activities', p.id, 'Activity');
    const access = await Access.load(store);
    if (!access.managesActivity(actor, old, await store.get('projects', old.project) ?? undefined)) throw new ApiError(OUTSIDE, 403);
    const data = await activityData(own(p, actor, 'assigned_to'), store, actor, access, old);
    const project = await mustGet(store, 'projects', data.project, 'Project');
    if (project.$id !== old.project && actor.role !== 'admin'
      && !access.projectReaders(project, await store.find('activities', { project: project.$id })).includes(actor.id)) throw new ApiError(OUTSIDE, 403);
    if (project.$id !== old.project) await release(store, old.$id);
    const row = await store.update('activities', old.$id, data, access.activityReaders({ ...old, ...data } as Row, project));
    await record(store, row, actor, old, [text(p, 'note', 'Note', 2000), changes(old, row, access)].filter(Boolean).join('\n') || 'Edited');
    await refreshProject(store, row.project, access);
    if (old.project !== row.project) await refreshProject(store, old.project, access);
    return row;
  },

  /** What a member may change on their own activity: status, progress, completion date and remark. */
  async 'activity.progress'(p, actor, store) {
    const old = await mustGet(store, 'activities', p.id, 'Activity');
    const access = await Access.load(store);
    if (old.assigned_to !== actor.id && !access.managesActivity(actor, old, await store.get('projects', old.project) ?? undefined)) {
      throw new ApiError('You can only update activities assigned to you.', 403);
    }
    const s = status(p);
    const completed = completedDate(s, date(p, 'completed_date', 'Completed date'));
    checkOrder(old.start_date, null, completed);
    const row = await store.update('activities', old.$id, {
      status: s, progress: syncProgress(s, progress(p)), completed_date: completed,
      remark: 'remark' in p ? text(p, 'remark', 'Remark', 5000) : old.remark,
    });
    await record(store, row, actor, old, text(p, 'note', 'Note', 2000));
    await refreshProject(store, row.project, access);
    return row;
  },

  async 'activity.delete'(p, actor, store) {
    const row = await mustGet(store, 'activities', p.id, 'Activity');
    const access = await Access.load(store);
    if (!access.managesActivity(actor, row, await store.get('projects', row.project) ?? undefined)) throw new ApiError(OUTSIDE, 403);
    if (!access.mayDelete(actor, row)) throw new ApiError('You can only delete activities you created. Ask your lead.', 403);
    await removeActivity(store, row.$id);
    await refreshProject(store, row.project, access);
    return { deleted: 1 };
  },

  // ---------- BAU ----------
  async 'bau.save'(input, actor, store) {
    const access = await Access.load(store);
    const p = own(input, actor, 'assigned_to');
    const old = p.id ? await mustGet(store, 'bau_templates', p.id, 'BAU task') : undefined;
    if (old && !access.managesBau(actor, old)) throw new ApiError(OUTSIDE, 403);
    if (!old) await checkLimit(store, access, actor, 'bau_templates');
    if (!isFrequency(p.frequency)) throw new ApiError('Choose how often the task runs.');
    const day = p.deadline_working_day ? Number(p.deadline_working_day) : null;
    if (day !== null && (!Number.isInteger(day) || day < 1 || day > 23)) throw new ApiError('The deadline must be working day 1 to 23.');
    const dates = p.frequency === 'Custom' ? customDates(p.custom_dates) : [];
    if (p.frequency === 'Custom' && !dates.length) throw new ApiError('Add at least one date.');
    if (dates.length > 60) throw new ApiError('Add at most 60 dates.');
    const wrong = dates.find((d) => !isDate(d));
    if (wrong) throw new ApiError(`${wrong} is not a valid date.`);
    const data: Data = {
      name: text(p, 'name', 'Task name', 200, true), description: text(p, 'description', 'Description', 5000), frequency: p.frequency,
      deadline_working_day: p.frequency === 'Daily' || p.frequency === 'Custom' ? null : day, custom_dates: dates.join(','),
      assigned_to: person(access, actor, p.assigned_to, 'Assigned person', old?.assigned_to), department: text(p, 'department', 'Department', 120),
      start_date: date(p, 'start_date', 'Start date') ?? today(), active: p.active !== false,
    };
    const row = old ? await store.update('bau_templates', old.$id, data, access.bauReaders({ ...old, ...data } as Row))
      : await createNumbered(store, 'bau_templates', 'bau_id', (n) => `BAU-${pad(n, 2)}`, { ...data, created_by: actor.id }, access.bauReaders({ ...data, created_by: actor.id } as unknown as Row));
    await syncTask(store, row, await loadDays(store), access);
    return row;
  },
  async 'bau.delete'(p, actor, store) {
    const task = await mustGet(store, 'bau_templates', p.id, 'BAU task');
    const access = await Access.load(store);
    if (!access.managesBau(actor, task)) throw new ApiError(OUTSIDE, 403);
    if (!access.mayDelete(actor, task)) throw new ApiError('You can only delete BAU tasks you created. Ask your lead.', 403);
    const cycles = await store.find('bau_cycles', { template: task.$id });
    await each(cycles, async (c) => {
      for (const l of await store.find('bau_completions', { cycle: c.$id })) await store.remove('bau_completions', l.$id);
      await store.remove('bau_cycles', c.$id);
    });
    await store.remove('bau_templates', task.$id);
    return { deleted: cycles.length + 1 };
  },
  /** Update one period. The completion time is always the server's clock. */
  async 'bau.update'(p, actor, store) {
    const old = await mustGet(store, 'bau_cycles', p.id, 'BAU record');
    const access = await Access.load(store);
    const task = await mustGet(store, 'bau_templates', old.template, 'BAU task');
    if (old.assigned_to !== actor.id && !access.managesBau(actor, { ...task, assigned_to: old.assigned_to } as Row)) {
      throw new ApiError('You can only update BAU tasks assigned to you.', 403);
    }
    const s = status(p);
    const completed = s === 'Done' ? old.completed_at ?? new Date().toISOString() : null;
    const row = await store.update('bau_cycles', old.$id, {
      status: s, progress: syncProgress(s, progress(p)), remark: text(p, 'remark', 'Remark', 5000), completed_at: completed,
      delay_days: s === 'Done' ? bauDelay({ status: s, deadline: old.deadline, completed_at: completed }) : null,
    });
    if (old.status !== s) await store.create('bau_completions', { cycle: old.$id, user: actor.id, action: s, at: new Date().toISOString(), note: '' });
    return row;
  },
  /** Make any record that is due but missing. The hourly run does the same. */
  async 'bau.sync'(_p, _actor, store) { return { created: await syncAllTasks(store) }; },

  // ---------- working calendar ----------
  async 'calendar.save'(p, actor, store) {
    need(actor, 'admin');
    const day = date(p, 'date', 'Date');
    if (!day) throw new ApiError('Date is required.');
    if (p.working_status !== 'WD' && p.working_status !== 'OFF') throw new ApiError('Choose working day or day off.');
    const data = { date: day, day_name: DAY_NAMES[weekday(day)], working_status: p.working_status as string,
      holiday_name: text(p, 'holiday_name', 'Holiday name', 200), remark: text(p, 'remark', 'Remark', 500) };
    const [old] = await store.find('working_calendar', { date: day });
    // Only exceptions are stored. An ordinary day needs no record.
    const ordinary = data.working_status === (weekday(day) < 5 ? 'WD' : 'OFF') && !data.holiday_name && !data.remark;
    if (ordinary) { if (old) await store.remove('working_calendar', old.$id); }
    else if (old) await store.update('working_calendar', old.$id, data);
    else await store.create('working_calendar', data);
    await syncAllTasks(store);
    return { saved: true };
  },

  // ---------- self-learning ----------
  async 'course.save'(p, actor, store) {
    const access = await Access.load(store);
    const old = p.id ? await mustGet(store, 'courses', p.id, 'Course') : undefined;
    const mine = (id: unknown) => id === actor.id || access.manages(actor, id as string);
    if (old && !mine(old.member)) throw new ApiError('You can only change your own courses.', 403);
    const member = actor.role === 'member' ? actor.id : person(access, actor, p.member, 'Member', old?.member);
    if (!member) throw new ApiError('Member is required.');
    const done = date(p, 'completed_date', 'Completed date');
    if (done && done > today()) throw new ApiError('Completed date is in the future. Leave it empty until the course is finished.');
    const link = text(p, 'link', 'Link', 2000);
    if (link && !/^https?:\/\/\S+$/i.test(link)) throw new ApiError('The link must start with https://');
    const data = { course: text(p, 'course', 'Course', 120, true), title: text(p, 'title', 'Title', 300, true), completed_date: done, member, link };
    if (old) return store.update('courses', old.$id, data, access.group(member));
    if ((await store.find('courses', { member })).length >= 500) throw new ApiError('This person already has 500 courses, which is the most the page can hold.');
    return store.create('courses', data, access.group(member));
  },
  async 'course.delete'(p, actor, store) {
    const row = await mustGet(store, 'courses', p.id, 'Course');
    if (row.member !== actor.id && !(await Access.load(store)).manages(actor, row.member)) throw new ApiError('You can only delete your own courses.', 403);
    await store.remove('courses', row.$id);
    return { deleted: 1 };
  },

  async 'activity.history'(p, actor, store) {
    const row = await mustGet(store, 'activities', p.id, 'Activity');
    if (actor.role !== 'admin' && row.assigned_to !== actor.id && !(await Access.load(store)).activityReaders(row, await store.get('projects', row.project) ?? undefined).includes(actor.id)) {
      throw new ApiError('Your role does not allow this.', 403);
    }
    return (await store.find('activity_updates', { activity: row.$id }))
      .sort((a, b) => b.$createdAt.localeCompare(a.$createdAt));
  },

  async 'lookup.save'(p, actor, store) {
    const table = LOOKUPS[p.kind as keyof typeof LOOKUPS];
    if (!table) throw new ApiError('Unknown list.');
    if (p.kind === 'type' || p.id) need(actor, 'admin');
    else if (!(await Access.load(store)).known(actor)) throw new ApiError('You can add stakeholders after an administrator chooses a lead for you.', 403);
    const name = text(p, 'name', 'Name', 120, true);
    const clash = (await store.find(table)).find((r) => sameText(r.name, name) && r.$id !== p.id);
    if (clash) throw new ApiError(`"${clash.name}" is already on the list.`, 409);
    const data = { name, active: p.active !== false };
    return p.id ? store.update(table, (await mustGet(store, table, p.id, 'Item')).$id, data) : store.create(table, data);
  },

  /** Import up to IMPORT_LIMIT activities. Creates missing projects and stakeholders, and skips duplicates. */
  async 'import.commit'(input, actor, store) {
    const access = await Access.load(store);
    const p = own(input, actor, 'assigned_to');
    const rows: Payload[] = Array.isArray(p.rows) ? p.rows : [];
    if (!rows.length) throw new ApiError('There are no rows to import.');
    if (rows.length > IMPORT_LIMIT) throw new ApiError(`Send at most ${IMPORT_LIMIT} rows at a time.`);
    await checkLimit(store, access, actor, 'activities', rows.length);

    const result = { created: 0, skipped: 0, projects: 0, errors: [] as { row: number; message: string }[] };
    const lists = {
      project_types: await store.find('project_types'), stakeholders: await store.find('stakeholders'),
    };
    const lookup = async (table: keyof typeof lists, name: string, mayCreate: boolean): Promise<string | null> => {
      if (!name) return null;
      const hit = lists[table].find((r) => sameText(r.name, name));
      if (hit) return hit.$id;
      if (!mayCreate) throw new ApiError(`"${name}" is not a project type yet. Ask an administrator to add it.`);
      const made = await store.create(table, { name, active: true });
      lists[table].push(made);
      return made.$id;
    };

    const ids = [...new Set(rows.map((r) => String(r.project_id ?? '').trim()).filter(Boolean))];
    const projects = new Map((await store.find('projects', { project_id: ids })).map((r) => [String(r.project_id), r]));
    const existing = await store.find('activities', { project: [...projects.values()].map((r) => r.$id) });
    const idOf = new Map([...projects.values()].map((r) => [r.$id, String(r.project_id)]));
    const seen = new Set(existing.map((a) => duplicateKey(idOf.get(a.project) ?? '', a.name, a.start_date)));
    const assignee = person(access, actor, p.assigned_to, 'Default person');
    const visible = (project: Row) => actor.role === 'admin' || access.projectReaders(project, existing.filter((a) => a.project === project.$id)).includes(actor.id);
    const closed = new Set([...projects.values()].filter((x) => !visible(x)).map((x) => String(x.project_id)));
    const touched = new Set<string>();

    for (const r of rows) {
      try {
        const projectId = text(r, 'project_id', 'Project_ID', 36, true);
        const name = text(r, 'activity_name', 'Activity_Name', 500, true);
        if (closed.has(projectId)) throw new ApiError(`Project_ID ${projectId} is used by another group. Ask an administrator.`);
        const start = date(r, 'start_date', 'Start_Date');
        const due = date(r, 'due_date', 'Due_Date');
        const s = status(r);
        // Old records may be Done without a date. Leave the gap rather than invent today's date.
        const completed = s === 'Done' ? date(r, 'completed_date', 'Completed_Date') : null;
        checkOrder(start, due, completed);
        const y = year(r, start);
        const key = duplicateKey(projectId, name, start);
        if (seen.has(key)) { result.skipped++; continue; }

        const activity: Data = {
          name, status: s, progress: syncProgress(s, progress(r)), priority: priority(r),
          start_date: start, due_date: due, completed_date: completed, year: y,
          assigned_to: assignee, created_by: actor.id, remark: text(r, 'remark', 'Remark', 5000),
        };
        // Shared lists stay closed to people without a lead, so their stakeholder column is left out.
        activity.stakeholder = !access.known(actor) ? null : await lookup('stakeholders', text(r, 'stakeholder', 'Stakeholder', 120), true);

        let project = projects.get(projectId);
        if (!project) {
          await checkLimit(store, access, actor, 'projects');
          const projectName = text(r, 'project_name', 'Project_Name', 200, true);
          const type = await lookup('project_types', text(r, 'project_type', 'Project_Type', 120) || 'Other', actor.role === 'admin');
          project = await store.create('projects', {
            project_id: projectId, seq: idNumber(projectId), name: projectName, description: '', type,
            status: s, priority: 'Medium', start_date: start, due_date: null, completed_date: completed, year: y,
            stakeholder: activity.stakeholder, owner: assignee, remark: '', progress: 0, activity_count: 0, imported: true, created_by: actor.id,
          }, access.circle(assignee ?? actor.id));
          projects.set(projectId, project);
          result.projects++;
        }
        const row = await newActivity(store, { ...activity, project: project.$id }, project, access);
        await record(store, row, actor, {}, 'Imported from Excel');
        seen.add(key);
        touched.add(project.$id);
        result.created++;
      } catch (e) {
        if (!(e instanceof ApiError) && !(e instanceof ConflictError)) throw e;
        result.errors.push({ row: Number(r.row ?? 0), message: e.message });
      }
    }
    for (const id of touched) await summariseImported(store, id, access);
    return result;
  },
};

/** Work out an imported project's dates and status from its activities. */
async function summariseImported(store: Store, id: string, access: Access) {
  const project = await store.get('projects', id);
  if (project?.imported) {
    const acts = await store.find('activities', { project: id });
    const live = acts.filter((a) => a.status !== 'Cancelled');
    const all = (s: Status) => live.length > 0 && live.every((a) => a.status === s);
    const s: Status = !live.length ? 'Cancelled' : all('Done') ? 'Done' : all('Not Started') ? 'Not Started' : 'In Progress';
    const starts = acts.map((a) => a.start_date).filter(Boolean).sort();
    const ends = live.map((a) => a.completed_date).filter(Boolean).sort();
    await store.update('projects', id, {
      status: s, start_date: starts[0] ?? null,
      completed_date: s === 'Done' ? ends[ends.length - 1] ?? null : null,
      year: starts[0] ? Number(starts[0].slice(0, 4)) : project.year,
    });
  }
  await refreshProject(store, id, access);
}

export async function handle(action: string, payload: Payload, userId: string, store: Store): Promise<unknown> {
  const user = await store.user(userId);
  if (!user) throw new ApiError('Please sign in again.', 401);

  let profile = await store.get('profiles', userId);
  if (action === 'profile.ensure') {
    // Sign-up is open. New accounts start as members, who see nothing until work is assigned to them.
    if (!profile || !profile.approved) {
      await store.setLabels(userId, ['member']);
      const start = { role: 'member', active: true, approved: true };
      profile = profile ? await store.update('profiles', userId, start, [userId])
        : await store.create('profiles', { name: user.name || user.email, email: user.email, department: '', lead: null, ...start }, [userId], userId);
    }
    return profile;
  }
  // The label is what database permissions use, so the profile and the label must agree.
  if (!profile?.active || !isRole(profile.role) || !user.labels.includes(profile.role)) {
    throw new ApiError('This account is turned off. Ask an administrator.', 403);
  }
  const run = Object.hasOwn(actions, action) ? actions[action] : undefined;
  if (!run) throw new ApiError('Unknown action.', 404);
  try {
    return await run(payload, { id: userId, name: String(profile.name), role: profile.role }, store);
  } catch (e) {
    if (e instanceof ConflictError) throw new ApiError(e.message, 409);
    throw e;
  }
}
