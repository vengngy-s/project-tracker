import type { Role } from './rules.js';
import type { Row, Store } from './store.js';

export interface Actor { id: string; name: string; role: Role }

/**
 * Who may see and manage what.
 * A person's work is visible to them and to their lead. Administrators see everything through the table permissions.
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
  group(id: string | null | undefined): string[] {
    if (!id) return [];
    const lead = this.leadOf(id);
    return lead ? [id, lead] : [id];
  }
  /** May this actor manage that person's work? */
  manages(actor: Actor, id: string | null | undefined): boolean {
    if (actor.role === 'admin') return true;
    return actor.role === 'manager' && !!id && (id === actor.id || this.leadOf(id) === actor.id);
  }

  projectOwnerReaders(p: Row): string[] { return p.owner ? this.group(p.owner) : p.created_by ? [p.created_by] : []; }
  activityReaders(a: Row, project: Row | undefined): string[] {
    if (a.assigned_to) return this.group(a.assigned_to);
    return [...(a.created_by ? [a.created_by] : []), ...(project ? this.projectOwnerReaders(project) : [])];
  }
  projectReaders(p: Row, activities: Row[]): string[] {
    return [...new Set([...this.projectOwnerReaders(p), ...activities.flatMap((a) => this.activityReaders(a, p))])];
  }
  bauReaders(t: Row, assigned = t.assigned_to): string[] { return assigned ? this.group(assigned) : t.created_by ? [t.created_by] : []; }

  managesProject(actor: Actor, p: Row): boolean { return actor.role === 'admin' || (p.owner ? this.manages(actor, p.owner) : actor.role === 'manager' && p.created_by === actor.id); }
  managesActivity(actor: Actor, a: Row, project: Row | undefined): boolean {
    if (a.assigned_to) return this.manages(actor, a.assigned_to);
    return actor.role === 'admin' || (actor.role === 'manager' && this.activityReaders(a, project).includes(actor.id));
  }
  managesBau(actor: Actor, t: Row): boolean { return actor.role === 'admin' || (t.assigned_to ? this.manages(actor, t.assigned_to) : actor.role === 'manager' && t.created_by === actor.id); }
}

/** Run a job for each item, a few at a time. */
export async function each<T>(items: T[], job: (item: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += 10) await Promise.all(items.slice(i, i + 10).map(job));
}

/** Rewrite who may read each record. With `who`, only records that involve those people. */
export async function syncAccess(store: Store, who?: Set<string>) {
  const access = await Access.load(store);
  const about = (...ids: unknown[]) => !who || ids.some((id) => who.has(String(id)));
  const [projects, activities, milestones, templates, cycles, courses] = await Promise.all(
    ['projects', 'activities', 'milestones', 'bau_templates', 'bau_cycles', 'courses'].map((t) => store.find(t)));
  const byProject = new Map<string, Row[]>();
  for (const a of activities) byProject.set(a.project, [...(byProject.get(a.project) ?? []), a]);
  const byId = new Map(projects.map((p) => [p.$id, p]));
  const template = new Map(templates.map((t) => [t.$id, t]));

  await each([...access.people.values()].filter((p) => about(p.$id)), (p) => store.update('profiles', p.$id, {}, access.group(p.$id)));
  await each(activities.filter((a) => about(a.assigned_to, byId.get(a.project)?.owner)), (a) => store.update('activities', a.$id, {}, access.activityReaders(a, byId.get(a.project))));
  const touched = projects.filter((p) => about(p.owner, ...(byProject.get(p.$id) ?? []).map((a) => a.assigned_to)));
  const readers = new Map(touched.map((p) => [p.$id, access.projectReaders(p, byProject.get(p.$id) ?? [])]));
  await each(touched, (p) => store.update('projects', p.$id, {}, readers.get(p.$id)));
  await each(milestones.filter((m) => readers.has(m.project)), (m) => store.update('milestones', m.$id, {}, readers.get(m.project)));
  await each(templates.filter((t) => about(t.assigned_to)), (t) => store.update('bau_templates', t.$id, {}, access.bauReaders(t)));
  await each(cycles.filter((c) => about(c.assigned_to)), (c) => store.update('bau_cycles', c.$id, {}, access.bauReaders(template.get(c.template) ?? c, c.assigned_to)));
  await each(courses.filter((c) => about(c.member)), (c) => store.update('courses', c.$id, {}, access.group(c.member)));
}
