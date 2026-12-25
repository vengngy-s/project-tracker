import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../dev/memory-store';
import { handle } from '../functions/api/src/handlers';
import { completionType, delayDays, durationDays, projectProgress, statusFromProgress, syncProgress, today } from '../functions/api/src/rules';

let s: MemoryStore;
let type: string;
const as = (user: string, action: string, payload: object = {}) => handle(action, payload, user, s) as Promise<any>;

beforeEach(async () => {
  s = new MemoryStore();
  s.addUser('boss', 'Boss', 'admin'); s.addUser('mia', 'Mia', 'manager');
  s.addUser('sean', 'Sean', 'member'); s.addUser('dara', 'Dara', 'member');
  type = (await as('boss', 'lookup.save', { kind: 'type', name: 'General' })).$id;
});
const project = (x = {}) => as('mia', 'project.create', { name: 'P', type, ...x });
const activity = (p: any, x = {}) => as('mia', 'activity.create', { project: p.$id, name: 'A', ...x });
const excel = (x = {}) => ({ row: 2, project_id: '01', project_name: 'Business Understanding', activity_name: 'First study', project_type: 'General',
  status: 'Done', progress: 100, start_date: '2025-02-10', completed_date: '2025-02-20', year: 2025, stakeholder: 'For Advanced Analytics', ...x });

describe('rules', () => {
  it('keeps progress in step with status', () => {
    expect(syncProgress('Not Started', 40)).toBe(0);
    expect(syncProgress('Done', 40)).toBe(100);
    expect(syncProgress('In Progress', 0)).toBe(1);
    expect(syncProgress('In Progress', 100)).toBe(99);
    expect(syncProgress('On Hold', 40)).toBe(40);
    expect(syncProgress('Cancelled', 40)).toBe(40);
    expect(statusFromProgress('In Progress', 100)).toBe('Done');
    expect(statusFromProgress('On Hold', 50)).toBe('On Hold');
  });
  it('averages progress without cancelled work', () => {
    expect(projectProgress([{ status: 'Done', progress: 100 }, { status: 'In Progress', progress: 50 }, { status: 'Cancelled', progress: 0 }])).toBe(75);
    expect(projectProgress([])).toBe(0);
  });
  it('works out duration, delay and completion type', () => {
    const late = { status: 'Done', start_date: '2025-02-10', due_date: '2025-02-18', completed_date: '2025-02-20' };
    expect(durationDays(late)).toBe(11);
    expect(delayDays(late)).toBe(2);
    expect(completionType(late)).toBe('Late');
    expect(completionType({ ...late, due_date: null })).toBe('No Due Date');
    expect(completionType({ status: 'In Progress', due_date: '2025-02-18' }, '2025-02-19')).toBe('Overdue');
    expect(completionType({ status: 'In Progress', due_date: '2025-02-19' }, '2025-02-19')).toBe('Open');
  });
  it('uses the date in Cambodia', () => expect(today(new Date('2026-12-31T18:00:00Z'))).toBe('2027-01-01'));
});

describe('accounts', () => {
  it('makes new accounts wait for approval', async () => {
    s.addUser('new', 'New');
    expect(await as('new', 'profile.ensure')).toMatchObject({ role: 'member', active: false });
    await expect(as('new', 'project.create', {})).rejects.toThrow(/approve/);
    expect(s.visible('profiles', 'new')).toHaveLength(1);
    expect(s.visible('project_types', 'new')).toHaveLength(0);
    await as('boss', 'user.update', { id: 'new', role: 'manager', active: true });
    expect((await as('new', 'project.create', { name: 'X', type })).project_id).toBe('01');
  });
  it('blocks role changes by anyone but an administrator', async () => {
    for (const u of ['mia', 'sean']) await expect(as(u, 'user.update', { id: u, role: 'admin', active: true })).rejects.toThrow(/role/);
    await expect(as('boss', 'user.update', { id: 'boss', role: 'member', active: true })).rejects.toThrow(/own/);
  });
  it('locks out a deactivated user', async () => {
    await as('boss', 'user.update', { id: 'sean', role: 'member', active: false });
    expect(s.users.get('sean')).toMatchObject({ labels: [], blocked: true });
    await expect(as('sean', 'profile.update', { name: 'x' })).rejects.toThrow(/approve/);
  });
});

describe('projects and activities', () => {
  it('numbers projects continuously across years', async () => {
    expect((await project({ year: 2025 })).project_id).toBe('01');
    expect((await project({ year: 2026 })).project_id).toBe('02');
  });
  it('takes progress by hand until a project has activities', async () => {
    const p = await project({ status: 'Done' });
    expect(p.progress).toBe(100);
    expect((await as('mia', 'project.update', { ...p, id: p.$id, status: 'In Progress', progress: 35 })).progress).toBe(35);
    await expect(as('mia', 'project.update', { ...p, id: p.$id, progress: 120 })).rejects.toThrow(/between 0 and 100/);
    await activity(p, { status: 'In Progress', progress: 40 });
    expect((await s.get('projects', p.$id))!.progress).toBe(40);
  });
  it('shows members only their own work', async () => {
    const p = await project(); await project();
    await activity(p, { assigned_to: 'sean' }); await activity(p, { name: 'B', assigned_to: 'dara' });
    expect(s.visible('activities', 'sean')).toHaveLength(1);
    expect(s.visible('projects', 'sean')).toHaveLength(1);
    expect(s.visible('projects', 'mia')).toHaveLength(2);
  });
  it('moves access when an activity is reassigned', async () => {
    const p = await project(); const a = await activity(p, { assigned_to: 'sean' });
    await as('mia', 'activity.update', { ...a, id: a.$id, assigned_to: 'dara' });
    expect(s.visible('projects', 'sean')).toHaveLength(0);
    expect(s.visible('activities', 'sean')).toHaveLength(0);
    expect(s.visible('activities', 'dara')).toHaveLength(1);
  });
  it('lets members update progress on their own activities only', async () => {
    const p = await project(); const a = await activity(p, { assigned_to: 'sean' });
    const done = await as('sean', 'activity.progress', { id: a.$id, status: 'Done', progress: 20, name: 'hacked' });
    expect(done).toMatchObject({ progress: 100, completed_date: today(), name: 'A' });
    expect((await s.get('projects', p.$id))!.progress).toBe(100);
    await expect(as('dara', 'activity.progress', { id: a.$id, status: 'Done' })).rejects.toThrow(/assigned to you/);
    await expect(as('sean', 'activity.update', { id: a.$id })).rejects.toThrow(/role/);
    expect(await as('sean', 'activity.history', { id: a.$id })).toHaveLength(2);
    const reopened = await as('sean', 'activity.progress', { id: a.$id, status: 'In Progress', progress: 60 });
    expect(reopened.completed_date).toBeNull();
  });
  it('validates input on the server', async () => {
    const p = await project();
    await expect(activity(p, { start_date: '2026-02-30' })).rejects.toThrow(/valid date/);
    await expect(activity(p, { start_date: '2026-02-10', due_date: '2026-02-01' })).rejects.toThrow(/before/);
    await expect(activity(p, { status: 'Finished' })).rejects.toThrow(/Status/);
    await activity(p); await expect(activity(p, { name: ' a ' })).rejects.toThrow(/already/);
  });
  it('deletes a project with its activities, administrators only', async () => {
    const p = await project(); await activity(p);
    await expect(as('mia', 'project.delete', { id: p.$id })).rejects.toThrow(/role/);
    await as('boss', 'project.delete', { id: p.$id });
    for (const t of ['projects', 'activities', 'activity_updates']) expect(await s.find(t)).toHaveLength(0);
  });
});

describe('import', () => {
  it('keeps Project_IDs, links activities, and continues numbering', async () => {
    const r = await as('boss', 'import.commit', { assigned_to: 'sean', rows: [excel(), excel({ row: 3, activity_name: 'Second', start_date: '2025-03-01', completed_date: '2025-03-05' }),
      excel({ row: 4, project_id: '07', project_name: 'WingMarket', project_type: 'Ad-Hoc' })] });
    expect(r).toMatchObject({ created: 3, projects: 2, skipped: 0, errors: [] });
    const [p] = await s.find('projects', { project_id: '01' });
    expect(p).toMatchObject({ status: 'Done', progress: 100, activity_count: 2, start_date: '2025-02-10', completed_date: '2025-03-05', year: 2025 });
    expect((await project()).project_id).toBe('08');
    expect(s.visible('activities', 'sean')).toHaveLength(3);
  });
  it('skips rows that are already there', async () => {
    await as('boss', 'import.commit', { rows: [excel()] });
    expect(await as('boss', 'import.commit', { rows: [excel(), excel()] })).toMatchObject({ created: 0, skipped: 2 });
  });
  it('reports bad rows and still imports the good ones', async () => {
    const r = await as('boss', 'import.commit', { rows: [excel({ row: 2, start_date: 'soon' }), excel({ row: 3 })] });
    expect(r.created).toBe(1);
    expect(r.errors).toEqual([{ row: 2, message: 'Start_Date is not a valid date.' }]);
  });
  it('is not open to members', async () => expect(as('sean', 'import.commit', { rows: [excel()] })).rejects.toThrow(/role/));
});
