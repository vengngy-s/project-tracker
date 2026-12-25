import type { Role } from './rules.js';
import type { Row, Store } from './store.js';

export interface Actor { id: string; name: string; role: Role }

/**
 * Who may see and manage what.
 * Projects and activities are visible to the whole group: a lead and that lead's members.
 * BAU tasks, courses and profiles are visible to the person and their lead only.
 * Everyone changes only their own work, except leads, who also manage their members' work.
 * Administrators see everything through the table permissions.
 */
export class Access {
  readonly people: Map<string, Row>;
  constructor(profiles: Row[]) { this.people = new Map(profiles.map((p) => [p.$id, p])); }
  static async load(store: Store) { return new Access(await store.find('profiles')); }

  leadOf(id: string): string | null {
    const p = this.people.get(id);
    const lead = p?.role === 'member' && p.lead ? this.people.get(p.lead) : undefined;
    return lead?.active && lead.role !== 'member' ? lead.$id : null;
  }
  /** The person and their lead. */
  group(id: string | null | undefined): string[] {
    if (!id) return [];
    const lead = this.leadOf(id);
    return lead ? [id, lead] : [id];
  }
  /** The person's whole group: the lead and every member who reports to them. */
  circle(id: string | null | undefined): string[] {
    if (!id) return [];
    const lead = this.leadOf(id) ?? id;
    return [...new Set([id, lead, ...[...this.people.keys()].filter((m) => this.leadOf(m) === lead)])];
  }
  /** Sign-up is open, so a member may add work only after an administrator has given them a lead. */
  canWork(actor: Actor): boolean { return actor.role !== 'member' || !!this.leadOf(actor.id); }
  /** May this actor manage that person's work? */
  manages(actor: Actor, id: string | null | undefined): boolean {
    if (actor.role === 'admin') return true;
    if (!id || !this.canWork(actor)) return false;
    return id === actor.id || (actor.role === 'manager' && this.leadOf(id) === actor.id);
  }

  projectOwnerReaders(p: Row): string[] { return this.circle(p.owner ?? p.created_by); }
  activityReaders(a: Row, project: Row | undefined): string[] {
    if (a.assigned_to) return this.circle(a.assigned_to);
    return [...new Set([...this.circle(a.created_by), ...(project ? this.projectOwnerReaders(project) : [])])];
  }
  projectReaders(p: Row, activities: Row[]): string[] {
    return [...new Set([...this.projectOwnerReaders(p), ...activities.flatMap((a) => this.activityReaders(a, p))])];
  }
  bauReaders(t: Row, assigned = t.assigned_to): string[] { return assigned ? this.group(assigned) : t.created_by ? [t.created_by] : []; }

  managesProject(actor: Actor, p: Row): boolean { return this.manages(actor, p.owner ?? p.created_by); }
  managesActivity(actor: Actor, a: Row, project: Row | undefined): boolean {
    return this.manages(actor, a.assigned_to ?? a.created_by) || (!a.assigned_to && actor.role === 'manager' && this.activityReaders(a, project).includes(actor.id));
  }
  managesBau(actor: Actor, t: Row): boolean { return this.manages(actor, t.assigned_to ?? t.created_by); }
  /** Members may delete only what they made themselves. */
  mayDelete(actor: Actor, row: Row): boolean { return actor.role !== 'member' || row.created_by === actor.id; }
}

/** Run a job for each item, a few at a time. */
export async function each<T>(items: T[], job: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(job));
}

const readersOf = (row: Row) => (row.$permissions ?? []).map((p) => /user:([^"]+)/.exec(p)?.[1] ?? p).sort().join();

/** Correct who may read each record, writing only those that are out of date. With `who`, only records that involve those people. */
export async function syncAccess(store: Store, who?: Set<string>) {
  const access = await Access.load(store);
  const about = (...ids: unknown[]) => !who || ids.some((id) => who.has(String(id)));
  const [projects, activities, milestones, templates, cycles, courses] = await Promise.all(
    ['projects', 'activities', 'milestones', 'bau_templates', 'bau_cycles', 'courses'].map((t) => store.find(t)));
  const byProject = new Map<string, Row[]>();
  for (const a of activities) byProject.set(a.project, [...(byProject.get(a.project) ?? []), a]);
  const byId = new Map(projects.map((p) => [p.$id, p]));
  const template = new Map(templates.map((t) => [t.$id, t]));

  const set = (table: string, rows: Row[], readers: (row: Row) => string[]) =>
    each(rows.filter((r) => readersOf(r) !== [...new Set(readers(r))].sort().join()), (r) => store.update(table, r.$id, {}, readers(r)));

  await set('profiles', [...access.people.values()].filter((p) => about(p.$id)), (p) => access.group(p.$id));
  await set('activities', activities.filter((a) => {
    const p = byId.get(a.project);
    return about(a.assigned_to, a.created_by, p?.owner, p?.created_by);
  }), (a) => access.activityReaders(a, byId.get(a.project)));
  const touched = projects.filter((p) => about(p.owner, p.created_by, ...(byProject.get(p.$id) ?? []).flatMap((a) => [a.assigned_to, a.created_by])));
  const readers = new Map(touched.map((p) => [p.$id, access.projectReaders(p, byProject.get(p.$id) ?? [])]));
  await set('projects', touched, (p) => readers.get(p.$id)!);
  await set('milestones', milestones.filter((m) => readers.has(m.project)), (m) => readers.get(m.project)!);
  await set('bau_templates', templates.filter((t) => about(t.assigned_to, t.created_by)), (t) => access.bauReaders(t));
  await set('bau_cycles', cycles.filter((c) => about(c.assigned_to, template.get(c.template)?.created_by)), (c) => access.bauReaders(template.get(c.template) ?? c, c.assigned_to));
  await set('courses', courses.filter((c) => about(c.member)), (c) => access.group(c.member));
}
