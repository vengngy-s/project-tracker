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
  const people = ['admin', 'manager', 'member'];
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
    for (let i = 0; i < count; i++) {
      const start = offset + i * 15;
      const done = finished || i < 2;
      const status = done ? 'Done' : (['In Progress', 'On Hold', 'Not Started', 'Pending'] as const)[(i + pi) % 4];
      await run('activity.create', {
        project: p.$id, name: steps[i], status, progress: status === 'Not Started' ? 0 : 45, stakeholder: id[holder],
        assigned_to: people[(i + pi) % 3], priority: (['Medium', 'High', 'Low'] as const)[i % 3],
        start_date: shift(start), due_date: shift(start + 12), completed_date: done ? shift(start + 9 + ((i * 3 + pi) % 6)) : null,
      });
    }
  }
}
