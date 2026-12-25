import { handle } from '../functions/api/src/handlers';
import { today } from '../functions/api/src/rules';
import type { MemoryStore } from './memory-store';

const shift = (days: number) => new Date(Date.parse(today() + 'T00:00:00Z') + days * 86_400_000).toISOString().slice(0, 10);

/** Made-up sample data for the demo. */
export async function seed(store: MemoryStore) {
  const run = (action: string, payload: object) => handle(action, payload, 'admin', store) as Promise<any>;
  const id: Record<string, string> = {};
  for (const name of ['Demo Analytics', 'Demo Marketing', 'Demo Operations', 'Demo Risk']) id[name] = (await run('lookup.save', { kind: 'stakeholder', name })).$id;
  const types = Object.fromEntries((await store.find('project_types')).map((t) => [t.name, t.$id]));
  const people = ['lead', 'member', 'member2'];
  const plan: [string, string, string, number, number][] = [
    ['Sample data dictionary', 'General', 'Demo Analytics', -640, 4], ['Sample sales exploration', 'Data Analysis', 'Demo Marketing', -560, 5],
    ['Sample churn model', 'Machine Learning', 'Demo Marketing', -420, 5], ['Sample offer propensity', 'Propensity Modeling', 'Demo Marketing', -300, 6],
    ['Sample daily load', 'Data Engineering', 'Demo Operations', -210, 4], ['Sample report automation', 'Automation', 'Demo Operations', -130, 5],
    ['Sample risk review', 'Ad-Hoc', 'Demo Risk', -70, 4], ['Sample segment refresh', 'Data Science', 'Demo Marketing', -30, 5],
  ];
  const steps = ['Agree scope', 'Collect data', 'Clean data', 'Build first version', 'Review results', 'Hand over'];
  for (const [pi, [name, type, holder, offset, count]] of plan.entries()) {
    const finished = pi < 5;
    const p = await run('project.create', {
      name, type: types[type], stakeholder: id[holder], owner: people[pi % 2], description: 'Sample project for the demo.',
      priority: (['Medium', 'High', 'Low'] as const)[pi % 3], start_date: shift(offset), due_date: shift(offset + count * 15 + 10),
      status: finished ? 'Done' : 'In Progress', completed_date: finished ? shift(offset + count * 15) : null,
    });
    let before: string | null = null;
    for (let i = 0; i < count; i++) {
      const start = offset + i * 15;
      const done = finished || i < 2;
      const status = done ? 'Done' : (['In Progress', 'On Hold', 'Not Started', 'Pending'] as const)[(i + pi) % 4];
      const made: any = await run('activity.create', {
        waits_for: pi > 4 ? before : null,
        project: p.$id, name: steps[i], status, progress: status === 'Not Started' ? 0 : 45, stakeholder: id[holder],
        assigned_to: people[(i + pi) % 3], priority: (['Medium', 'High', 'Low'] as const)[i % 3],
        start_date: shift(start), due_date: shift(start + 12), completed_date: done ? shift(start + 9 + ((i * 3 + pi) % 6)) : null,
      });
      before = made.$id;
    }
  }
  const all = await store.find('projects');
  await run('milestone.save', { project: all[7].$id, name: 'Sample launch', date: shift(20) });
  await run('milestone.save', { project: all[6].$id, name: 'Sample review', date: shift(-5) });
  for (const [name, frequency, who, day] of [['Sample monthly report', 'Monthly', 'member', null], ['Sample weekly check', 'Weekly', 'lead', null], ['Sample quarterly review', 'Quarterly', 'member2', 10]] as const) {
    await run('bau.save', { name, frequency, assigned_to: who, deadline_working_day: day, start_date: shift(-120), department: 'Demo Analytics' });
  }
  for (const [i, c] of (await store.find('bau_cycles')).filter((c) => c.deadline < today()).entries()) if (i % 5) {
    await run('bau.update', { id: c.$id, status: 'Done' });
    // Sample history needs past completion times, which the app itself never lets anyone type.
    await store.update('bau_cycles', c.$id, { completed_at: `${i % 4 ? c.deadline : new Date(Date.parse(c.deadline) + 2 * 86_400_000).toISOString().slice(0, 10)}T03:00:00.000Z` });
  }
  for (const [course, title, member, done] of [['Coursera', 'Sample Machine Learning Course', 'member', -40], ['Udemy', 'Sample SQL Course', 'member', -200], ['Coursera', 'Sample Statistics Course', 'lead', null]] as const) {
    await run('course.save', { course, title, member, completed_date: done === null ? '' : shift(done), link: done === null ? '' : 'https://example.com/certificate' });
  }
}
