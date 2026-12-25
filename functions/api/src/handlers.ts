import {
  duplicateKey, idNumber, isDate, isPriority, isRole, isStatus, pad, progressOf, sameText, syncProgress, today,
  type Role, type Status,
} from './rules.js';
import { ConflictError, type Data, type Row, type Store } from './store.js';

export class ApiError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

interface Actor { id: string; name: string; role: Role }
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
async function person(store: Store, id: unknown, label: string): Promise<string | null> {
  if (!id) return null;
  const row = await mustGet(store, 'profiles', id, label);
  if (!row.active) throw new ApiError(`${row.name} does not have an active account.`);
  return row.$id;
}

// ---------- shared steps ----------

/** Recalculate a project's progress, and who may see it, from its activities. */
async function refreshProject(store: Store, projectRef: string) {
  const project = await store.get('projects', projectRef);
  if (!project) return;
  const activities = await store.find('activities', { project: projectRef });
  const readers = [project.owner, ...activities.map((a) => a.assigned_to)].filter(Boolean) as string[];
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
const newActivity = (store: Store, data: Data) =>
  createNumbered(store, 'activities', 'activity_id', (n) => `ACT-${pad(n, 4)}`, data,
    data.assigned_to ? [String(data.assigned_to)] : []);

function record(store: Store, activity: Row, actor: Actor, before: Partial<Row>, note: string) {
  return store.create('activity_updates', {
    activity: activity.$id, project: activity.project, user: actor.id, user_name: actor.name,
    old_status: before.status ?? null, new_status: activity.status,
    old_progress: before.progress ?? null, new_progress: activity.progress, note,
  });
}

/** Done always has a completed date. Anything else never has one. */
const completedDate = (s: Status, given: string | null) => (s === 'Done' ? given ?? today() : null);

async function projectData(p: Payload, store: Store): Promise<Data> {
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
    owner: await person(store, p.owner, 'Project owner'),
    remark: text(p, 'remark', 'Remark', 5000),
  };
}

async function activityData(p: Payload, store: Store): Promise<Data> {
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
    assigned_to: await person(store, p.assigned_to, 'Assigned person'),
    remark: text(p, 'remark', 'Remark', 5000),
  };
}

async function removeActivity(store: Store, id: string) {
  for (const u of await store.find('activity_updates', { activity: id })) await store.remove('activity_updates', u.$id);
  await store.remove('activities', id);
}

/** Keep people who already have the record from blocking an edit once their account is off. */
const keepPerson = (p: Payload, key: string, old: Row): Payload =>
  p[key] && p[key] === old[key] ? { ...p, [key]: null } : p;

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
    await store.setLabels(profile.$id, active ? [p.role] : []);
    // Someone still waiting for approval stays able to sign in and see the waiting page.
    if (active || profile.active) await store.setBlocked(profile.$id, !active);
    return store.update('profiles', profile.$id, {
      role: p.role, active, approved: profile.approved || active,
      department: text(p, 'department', 'Department', 120),
    });
  },

  async 'project.create'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const data = await projectData(p, store);
    return createNumbered(store, 'projects', 'project_id', (n) => pad(n, 2),
      { ...data, activity_count: 0 }, data.owner ? [String(data.owner)] : []);
  },

  async 'project.update'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const old = await mustGet(store, 'projects', p.id, 'Project');
    const kept = keepPerson(p, 'owner', old);
    const data = await projectData({ ...kept, progress: kept.progress ?? old.progress }, store);
    if (kept !== p) data.owner = old.owner;
    await store.update('projects', old.$id, data);
    await refreshProject(store, old.$id);
    return store.get('projects', old.$id);
  },

  async 'project.delete'(p, actor, store) {
    need(actor, 'admin');
    const project = await mustGet(store, 'projects', p.id, 'Project');
    // Activities first: if this stops halfway, the project is still there to delete again.
    const activities = await store.find('activities', { project: project.$id });
    for (const a of activities) await removeActivity(store, a.$id);
    await store.remove('projects', project.$id);
    return { deleted: activities.length + 1 };
  },

  async 'activity.create'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const data = await activityData(p, store);
    const same = (await store.find('activities', { project: String(data.project) }))
      .some((a) => sameText(a.name, String(data.name)) && (a.start_date ?? null) === data.start_date);
    if (same) throw new ApiError('This project already has an activity with the same name and start date.', 409);
    const row = await newActivity(store, data);
    await record(store, row, actor, {}, 'Created');
    await refreshProject(store, row.project);
    return row;
  },

  async 'activity.update'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const old = await mustGet(store, 'activities', p.id, 'Activity');
    const kept = keepPerson(p, 'assigned_to', old);
    const data = await activityData(kept, store);
    if (kept !== p) data.assigned_to = old.assigned_to;
    const row = await store.update('activities', old.$id, data, data.assigned_to ? [String(data.assigned_to)] : []);
    await record(store, row, actor, old, text(p, 'note', 'Note', 2000) || 'Edited');
    await refreshProject(store, row.project);
    if (old.project !== row.project) await refreshProject(store, old.project);
    return row;
  },

  /** What a member may change on their own activity: status, progress, completion date and remark. */
  async 'activity.progress'(p, actor, store) {
    const old = await mustGet(store, 'activities', p.id, 'Activity');
    if (actor.role === 'member' && old.assigned_to !== actor.id) {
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
    await refreshProject(store, row.project);
    return row;
  },

  async 'activity.delete'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const row = await mustGet(store, 'activities', p.id, 'Activity');
    await removeActivity(store, row.$id);
    await refreshProject(store, row.project);
    return { deleted: 1 };
  },

  async 'activity.history'(p, actor, store) {
    const row = await mustGet(store, 'activities', p.id, 'Activity');
    if (actor.role === 'member' && row.assigned_to !== actor.id) throw new ApiError('Your role does not allow this.', 403);
    return (await store.find('activity_updates', { activity: row.$id }))
      .sort((a, b) => b.$createdAt.localeCompare(a.$createdAt));
  },

  async 'lookup.save'(p, actor, store) {
    const table = LOOKUPS[p.kind as keyof typeof LOOKUPS];
    if (!table) throw new ApiError('Unknown list.');
    if (p.kind === 'type' || p.id) need(actor, 'admin'); else need(actor, 'admin', 'manager');
    const name = text(p, 'name', 'Name', 120, true);
    const clash = (await store.find(table)).find((r) => sameText(r.name, name) && r.$id !== p.id);
    if (clash) throw new ApiError(`"${clash.name}" is already on the list.`, 409);
    const data = { name, active: p.active !== false };
    return p.id ? store.update(table, (await mustGet(store, table, p.id, 'Item')).$id, data) : store.create(table, data);
  },

  /** Import up to IMPORT_LIMIT activities. Creates missing projects and stakeholders, and skips duplicates. */
  async 'import.commit'(p, actor, store) {
    need(actor, 'admin', 'manager');
    const rows: Payload[] = Array.isArray(p.rows) ? p.rows : [];
    if (!rows.length) throw new ApiError('There are no rows to import.');
    if (rows.length > IMPORT_LIMIT) throw new ApiError(`Send at most ${IMPORT_LIMIT} rows at a time.`);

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
    const assignee = await person(store, p.assigned_to, 'Default person');
    const touched = new Set<string>();

    for (const r of rows) {
      try {
        const projectId = text(r, 'project_id', 'Project_ID', 36, true);
        const name = text(r, 'activity_name', 'Activity_Name', 500, true);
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
          assigned_to: assignee, remark: text(r, 'remark', 'Remark', 5000),
        };
        activity.stakeholder = await lookup('stakeholders', text(r, 'stakeholder', 'Stakeholder', 120), true);

        let project = projects.get(projectId);
        if (!project) {
          const projectName = text(r, 'project_name', 'Project_Name', 200, true);
          const type = await lookup('project_types', text(r, 'project_type', 'Project_Type', 120) || 'Other', actor.role === 'admin');
          project = await store.create('projects', {
            project_id: projectId, seq: idNumber(projectId), name: projectName, description: '', type,
            status: s, priority: 'Medium', start_date: start, due_date: null, completed_date: completed, year: y,
            stakeholder: activity.stakeholder, owner: assignee, remark: '', progress: 0, activity_count: 0, imported: true,
          }, assignee ? [assignee] : []);
          projects.set(projectId, project);
          result.projects++;
        }
        const row = await newActivity(store, { ...activity, project: project.$id });
        await record(store, row, actor, {}, 'Imported from Excel');
        seen.add(key);
        touched.add(project.$id);
        result.created++;
      } catch (e) {
        if (!(e instanceof ApiError) && !(e instanceof ConflictError)) throw e;
        result.errors.push({ row: Number(r.row ?? 0), message: e.message });
      }
    }
    for (const id of touched) await summariseImported(store, id);
    return result;
  },
};

/** Work out an imported project's dates and status from its activities. */
async function summariseImported(store: Store, id: string) {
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
  await refreshProject(store, id);
}

export async function handle(action: string, payload: Payload, userId: string, store: Store): Promise<unknown> {
  const user = await store.user(userId);
  if (!user) throw new ApiError('Please sign in again.', 401);

  let profile = await store.get('profiles', userId);
  if (action === 'profile.ensure') {
    // A new account waits for an administrator before it can see anything.
    profile ??= await store.create('profiles', {
      name: user.name || user.email, email: user.email, role: 'member', department: '', active: false, approved: false,
    }, [userId], userId);
    return profile;
  }
  // The label is what database permissions use, so the profile and the label must agree.
  if (!profile?.active || !isRole(profile.role) || !user.labels.includes(profile.role)) {
    throw new ApiError('An administrator needs to approve your account first.', 403);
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
