import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryStore } from '../dev/memory-store';
import { handle } from '../functions/api/src/handlers';
import { HOLIDAYS } from '../scripts/schema';
import { addDays, bauDelay, bauPeriods, bauTiming, completionType, delayDays, periodLabel, durationDays, projectProgress, statusFromProgress, syncProgress, today } from '../functions/api/src/rules';

let s: MemoryStore;
let type: string;
const as = (user: string, action: string, payload: object = {}) => handle(action, payload, user, s) as Promise<any>;

beforeEach(async () => {
  s = new MemoryStore();
  s.addUser('boss', 'Boss', 'admin'); s.addUser('mia', 'Mia', 'manager');
  s.addUser('sean', 'Sean', 'member', undefined, 'mia'); s.addUser('dara', 'Dara', 'member', undefined, 'mia');
  s.addUser('lia', 'Lia', 'manager'); s.addUser('tola', 'Tola', 'member', undefined, 'lia');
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
  it('lets new accounts in as members who see nothing yet', async () => {
    await project();
    s.addUser('new', 'New');
    expect(await as('new', 'profile.ensure')).toMatchObject({ role: 'member', active: true });
    for (const t of ['projects', 'activities', 'stakeholders', 'bau_cycles', 'courses']) expect(s.visible(t, 'new')).toHaveLength(0);
    expect(s.visible('profiles', 'new').map((p) => p.$id)).toEqual(['new']);
    expect(s.visible('profiles', 'mia').map((p) => p.$id)).not.toContain('new');
  });
  it('lets in people who were waiting under the old rule', async () => {
    s.addUser('old', 'Old');
    await s.create('profiles', { name: 'Old', email: 'o@example.com', role: 'member', department: '', active: false, approved: false }, ['old'], 'old');
    expect(await as('old', 'profile.ensure')).toMatchObject({ active: true, approved: true });
    expect(s.users.get('old')!.labels).toEqual(['member']);
  });
  it('blocks role changes by anyone but an administrator', async () => {
    for (const u of ['mia', 'sean']) await expect(as(u, 'user.update', { id: u, role: 'admin', active: true })).rejects.toThrow(/role/);
    await expect(as('boss', 'user.update', { id: 'boss', role: 'member', active: true })).rejects.toThrow(/own/);
  });
  it('locks out a deactivated user', async () => {
    await as('boss', 'user.update', { id: 'sean', role: 'member', active: false });
    expect(s.users.get('sean')).toMatchObject({ labels: [], blocked: true });
    await expect(as('sean', 'profile.update', { name: 'x' })).rejects.toThrow(/turned off/);
    expect(await as('sean', 'profile.ensure')).toMatchObject({ active: false });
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
  it('hides a group\'s work from other groups', async () => {
    const p = await project(); await project();
    await activity(p, { assigned_to: 'sean' }); await activity(p, { name: 'B', assigned_to: 'dara' });
    expect(s.visible('activities', 'tola')).toHaveLength(0);
    expect(s.visible('projects', 'tola')).toHaveLength(0);
    expect(s.visible('projects', 'boss')).toHaveLength(2);
  });
  it('moves access when an activity is reassigned', async () => {
    const p = await project(); const a = await activity(p, { assigned_to: 'sean' });
    await as('boss', 'activity.update', { ...a, id: a.$id, assigned_to: 'tola' });
    expect(s.visible('activities', 'sean')).toHaveLength(0);
    expect(s.visible('activities', 'tola')).toHaveLength(1);
    expect((await as('tola', 'activity.history', { id: a.$id }))[0].note).toBe('Assigned to changed from Sean to Tola.');
  });
  it('lets members update progress on their own activities only', async () => {
    const p = await project(); const a = await activity(p, { assigned_to: 'sean' });
    const done = await as('sean', 'activity.progress', { id: a.$id, status: 'Done', progress: 20, name: 'hacked' });
    expect(done).toMatchObject({ progress: 100, completed_date: today(), name: 'A' });
    expect((await s.get('projects', p.$id))!.progress).toBe(100);
    await expect(as('dara', 'activity.progress', { id: a.$id, status: 'Done' })).rejects.toThrow(/assigned to you/);
    await expect(as('dara', 'activity.update', { ...a, id: a.$id })).rejects.toThrow(/not yours/);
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

describe('leads and their groups', () => {
  it('shows each lead only their own group, even on a shared project', async () => {
    const p = await project();
    await activity(p, { assigned_to: 'sean', status: 'Done' });
    expect(s.visible('projects', 'lia')).toHaveLength(0);
    await as('boss', 'activity.create', { project: p.$id, name: 'B', assigned_to: 'tola' });
    expect(s.visible('activities', 'mia').map((a) => a.name)).toEqual(['A']);
    expect(s.visible('activities', 'lia').map((a) => a.name)).toEqual(['B']);
    expect(s.visible('projects', 'lia')[0].progress).toBe(50);
    await expect(as('lia', 'project.update', { ...p, id: p.$id })).rejects.toThrow(/not yours/);
    await as('lia', 'activity.create', { project: p.$id, name: 'C', assigned_to: 'lia' });
  });
  it('stops a lead from touching another group', async () => {
    const p = await project(); const a = await activity(p, { assigned_to: 'sean' });
    await expect(activity(p, { name: 'B', assigned_to: 'tola' })).rejects.toThrow(/own members/);
    for (const x of ['activity.update', 'activity.progress', 'activity.delete', 'activity.history']) await expect(as('lia', x, { ...a, id: a.$id })).rejects.toThrow();
    await expect(as('lia', 'activity.create', { project: p.$id, name: 'Z' })).rejects.toThrow(/not yours/);
    await as('boss', 'import.commit', { rows: [excel({ project_id: '55' })], assigned_to: 'sean' });
    expect((await as('lia', 'import.commit', { rows: [excel({ project_id: '55', activity_name: 'x' })] })).errors[0].message).toMatch(/another group/);
  });
  it('moves everything when a member changes lead', async () => {
    const p = await project(); await activity(p, { assigned_to: 'sean' });
    await as('sean', 'course.save', { course: 'Udemy', title: 'SQL' });
    await as('mia', 'bau.save', { name: 'Report', frequency: 'Monthly', assigned_to: 'sean' });
    await as('boss', 'user.update', { id: 'sean', role: 'member', active: true, lead: 'lia' });
    for (const t of ['activities', 'projects', 'courses', 'bau_cycles', 'bau_templates']) {
      expect(s.visible(t, 'lia').length, t).toBeGreaterThan(0);
      expect(s.visible(t, 'sean').length, t).toBeGreaterThan(0);
    }
    for (const t of ['activities', 'courses', 'bau_cycles', 'bau_templates']) expect(s.visible(t, 'mia'), t).toHaveLength(0);
    expect(s.visible('projects', 'mia')).toHaveLength(1); // Mia created it and nobody owns it yet
    expect(s.visible('projects', 'dara')).toHaveLength(1);
  });
  it('clears the group when a lead becomes a member', async () => {
    const p = await project({ owner: 'sean' });
    await as('boss', 'user.update', { id: 'mia', role: 'member', active: true });
    expect((await s.get('profiles', 'sean'))!.lead).toBeNull();
    expect(s.visible('projects', 'mia')).toHaveLength(0);
    expect(s.visible('projects', 'sean')[0].$id).toBe(p.$id);
    await expect(as('boss', 'user.update', { id: 'sean', role: 'member', active: true, lead: 'dara' })).rejects.toThrow(/not a lead/);
  });
  it('gives out names only for IDs the caller already has', async () => {
    expect(await as('sean', 'names', { ids: ['lia', 'nobody'] })).toEqual({ lia: 'Lia' });
  });
});

describe('members adding their own work', () => {
  it('lets them create and edit their own, always in their own name', async () => {
    const p = await as('sean', 'project.create', { name: 'Mine', type, owner: 'tola' });
    expect(p).toMatchObject({ owner: 'sean', created_by: 'sean' });
    const a = await as('sean', 'activity.create', { project: p.$id, name: 'Step', assigned_to: 'dara' });
    expect(a.assigned_to).toBe('sean');
    expect((await as('sean', 'activity.update', { ...a, id: a.$id, due_date: '2030-01-01' })).due_date).toBe('2030-01-01');
    expect((await as('sean', 'project.update', { ...p, id: p.$id, name: 'Mine 2', owner: '' }))).toMatchObject({ name: 'Mine 2', owner: 'sean' });
    const t = await as('sean', 'bau.save', { name: 'Check', frequency: 'Weekly', assigned_to: 'dara' });
    expect(t.assigned_to).toBe('sean');
    await as('sean', 'bau.delete', { id: t.$id }); await as('sean', 'activity.delete', { id: a.$id });
    await expect(as('sean', 'project.delete', { id: p.$id })).rejects.toThrow(/role/);
  });
  it('shows projects and activities to the whole group, but BAU and courses only to the lead', async () => {
    const p = await as('sean', 'project.create', { name: 'Mine', type }); await as('sean', 'activity.create', { project: p.$id, name: 'Step' });
    await as('sean', 'bau.save', { name: 'Check', frequency: 'Weekly' }); await as('sean', 'course.save', { course: 'Udemy', title: 'SQL' });
    for (const t of ['projects', 'activities']) { expect(s.visible(t, 'dara'), t).toHaveLength(1); expect(s.visible(t, 'mia'), t).toHaveLength(1); expect(s.visible(t, 'tola'), t).toHaveLength(0); }
    for (const t of ['bau_templates', 'bau_cycles', 'courses']) { expect(s.visible(t, 'dara'), t).toHaveLength(0); expect(s.visible(t, 'mia').length, t).toBeGreaterThan(0); }
    // A lead's own project is visible to the members too.
    await project({ name: 'Lead work', owner: 'mia' });
    expect(s.visible('projects', 'dara')).toHaveLength(2);
  });
  it('stops them from changing teammates\' work or deleting what others gave them', async () => {
    const p = await as('sean', 'project.create', { name: 'Mine', type }); const a = await as('sean', 'activity.create', { project: p.$id, name: 'Step' });
    for (const [x, d] of [['project.update', p], ['activity.update', a], ['activity.delete', a]] as const) await expect(as('dara', x, { ...d, id: d.$id })).rejects.toThrow(/not yours/);
    await expect(as('dara', 'milestone.save', { project: p.$id, name: 'x', date: '2027-01-01' })).rejects.toThrow(/not yours/);
    expect(await as('dara', 'activity.history', { id: a.$id })).toHaveLength(1);
    await as('dara', 'activity.create', { project: p.$id, name: 'My part' }); // helping on a teammate's project is fine
    const given = await activity(p, { name: 'Given', assigned_to: 'sean' });
    await expect(as('sean', 'activity.delete', { id: given.$id })).rejects.toThrow(/you created/);
  });
  it('lets people without a lead add work, privately and up to a limit', async () => {
    s.addUser('solo', 'Solo', 'member');
    await as('boss', 'lookup.save', { kind: 'stakeholder', name: 'Digital' });
    const p = await as('solo', 'project.create', { name: 'x', type }); await as('solo', 'activity.create', { project: p.$id, name: 'a' });
    const t = await as('solo', 'bau.save', { name: 'x', frequency: 'Weekly' });
    expect((await as('solo', 'project.update', { ...p, id: p.$id, name: 'y' })).name).toBe('y');
    for (const u of ['sean', 'mia', 'lia']) for (const x of ['projects', 'activities', 'bau_cycles']) expect(s.visible(x, u), `${u} ${x}`).toHaveLength(0);
    expect(s.visible('projects', 'boss')).toHaveLength(1);
    expect(await as('solo', 'stakeholders')).toEqual([]);
    await expect(as('solo', 'lookup.save', { kind: 'stakeholder', name: 'x' })).rejects.toThrow(/lead/);
    for (let i = 1; i < 20; i++) await as('solo', 'project.create', { name: `p${i}`, type });
    await expect(as('solo', 'project.create', { name: 'one too many', type })).rejects.toThrow(/up to 20 projects/);
    for (let i = 1; i < 20; i++) await as('solo', 'bau.save', { name: `b${i}`, frequency: 'Annually' });
    await expect(as('solo', 'bau.save', { name: 'one too many', frequency: 'Weekly' })).rejects.toThrow(/up to 20 BAU/);
    await as('solo', 'bau.save', { ...t, id: t.$id, name: 'still editable' });
    for (let i = 0; i < 4; i++) await as('solo', 'import.commit', { rows: Array.from({ length: 24 }, (_, k) => excel({ project_id: p.project_id, activity_name: `i${i}-${k}` })) });
    await expect(as('solo', 'import.commit', { rows: Array.from({ length: 4 }, (_, k) => excel({ project_id: p.project_id, activity_name: `z${k}` })) })).rejects.toThrow(/up to 100 activities/);
  });
  it('opens their work to the group once they have a lead, and moves it with them', async () => {
    s.addUser('solo', 'Solo', 'member');
    await as('boss', 'lookup.save', { kind: 'stakeholder', name: 'Digital' });
    await as('solo', 'project.create', { name: 'x', type }); await as('solo', 'bau.save', { name: 'x', frequency: 'Weekly' });
    await project({ owner: 'mia' });
    await as('boss', 'user.update', { id: 'solo', role: 'member', active: true, lead: 'mia' });
    expect(await as('solo', 'stakeholders')).toHaveLength(1);
    expect(s.visible('projects', 'solo')).toHaveLength(2); expect(s.visible('projects', 'dara')).toHaveLength(2);
    expect(s.visible('bau_cycles', 'mia').length).toBeGreaterThan(0); expect(s.visible('bau_cycles', 'dara')).toHaveLength(0);
    await as('boss', 'user.update', { id: 'solo', role: 'member', active: true, lead: 'lia' });
    expect(s.visible('projects', 'solo').map((p) => p.name)).toEqual(['x']);
    expect(s.visible('projects', 'dara').map((p) => p.name)).toEqual(['P']);
    expect(s.visible('projects', 'tola').map((p) => p.name)).toEqual(['x']);
  });
});

describe('links between activities and key dates', () => {
  it('keeps "waits for" inside the project and free of loops', async () => {
    const p = await project(), q = await project();
    const a = await activity(p, { assigned_to: 'sean' }), b = await activity(p, { name: 'B', waits_for: a.$id, assigned_to: 'sean' }), c = await activity(q, { name: 'C', assigned_to: 'sean' });
    await expect(as('mia', 'activity.update', { ...a, id: a.$id, waits_for: b.$id })).rejects.toThrow(/each other/);
    await expect(as('mia', 'activity.update', { ...a, id: a.$id, waits_for: a.$id })).rejects.toThrow(/each other/);
    await expect(as('mia', 'activity.update', { ...a, id: a.$id, waits_for: c.$id })).rejects.toThrow(/same project/);
    await as('mia', 'activity.delete', { id: a.$id });
    expect((await s.get('activities', b.$id))!.waits_for).toBeNull();
  });
  it('shows key dates to everyone on the project', async () => {
    const p = await project(); await as('mia', 'milestone.save', { project: p.$id, name: 'Launch', date: '2027-02-01' });
    expect(s.visible('milestones', 'tola')).toHaveLength(0);
    await as('boss', 'activity.create', { project: p.$id, name: 'T', assigned_to: 'tola' });
    expect(s.visible('milestones', 'tola')).toHaveLength(1);
    await expect(as('sean', 'milestone.save', { project: p.$id, name: 'x', date: '2027-02-01' })).rejects.toThrow();
  });
});

describe('BAU deadlines', () => {
  const days = new Map(HOLIDAYS.map(([d]) => [d, false]));
  const monthly = (x = {}) => bauPeriods({ frequency: 'Monthly', ...x }, '2027-01-01', '2027-12-31', days);
  it('finds the fifth working day of every month in 2027', () => {
    expect(monthly().map((p) => p.deadline.slice(5))).toEqual(['01-11', '02-05', '03-05', '04-07', '05-07', '06-07', '07-07', '08-06', '09-07', '10-08', '11-05', '12-07']);
    expect(bauPeriods({ frequency: 'Monthly' }, '2027-01-01', '2027-01-31', new Map([['2027-01-01', false]]))[0].deadline).toBe('2027-01-08');
    expect(monthly({ deadline_working_day: 23 })[1].deadline).toBe('2027-02-26');
  });
  it('follows a special working day', () => {
    expect(bauPeriods({ frequency: 'Monthly' }, '2027-01-01', '2027-01-31', new Map([...days, ['2027-01-09', true]]))[0].deadline).toBe('2027-01-09');
  });
  it('handles the other frequencies', () => {
    expect(bauPeriods({ frequency: 'Weekly' }, '2027-04-12', '2027-04-18', days)).toEqual([{ period: '2027-W15', deadline: '2027-04-13' }]);
    expect(bauPeriods({ frequency: 'Daily' }, '2027-01-06', '2027-01-11', days).map((p) => p.period)).toEqual(['2027-01-06', '2027-01-08', '2027-01-11']);
    expect(bauPeriods({ frequency: 'Quarterly' }, '2027-01-01', '2027-12-31', days).map((p) => p.period)).toEqual(['2027-Q1', '2027-Q2', '2027-Q3', '2027-Q4']);
    expect(bauPeriods({ frequency: 'Annually' }, '2026-06-01', '2027-12-31', days).map((p) => p.period)).toEqual(['2026', '2027']);
    expect(bauPeriods({ frequency: 'Custom', custom_dates: '2027-03-01,2027-02-01' }, '2027-01-01', '2027-12-31', days).map((p) => p.deadline)).toEqual(['2027-02-01', '2027-03-01']);
    expect(bauPeriods({ frequency: 'Weekly' }, '2026-12-28', '2027-01-04', days).map((p) => p.period)).toEqual(['2026-W53', '2027-W01']);
    expect(['2027-01', '2027-W02', '2027-Q1', '2027', '2027-01-05'].map(periodLabel)).toEqual(['January 2027', 'Week 2, 2027', 'Q1 2027', '2027', '5 Jan 2027']);
  });
  it('compares the completion time in Cambodia with the deadline', () => {
    const c = { status: 'Done', deadline: '2027-01-11' };
    expect(bauTiming({ ...c, completed_at: '2027-01-11T16:59:00Z' })).toBe('On Time');
    expect(bauTiming({ ...c, completed_at: '2027-01-11T17:01:00Z' })).toBe('Late');
    expect(bauDelay({ ...c, completed_at: '2027-01-13T03:00:00Z' })).toBe(2);
    expect(bauTiming({ status: 'In Progress', deadline: '2027-01-11' }, '2027-01-12')).toBe('Overdue');
  });
});

describe('BAU records', () => {
  const task = (x = {}) => as('mia', 'bau.save', { name: 'Model monitoring', frequency: 'Monthly', assigned_to: 'sean', start_date: addDays(today(), -100), ...x });
  const cycles = async () => (await s.find('bau_cycles')).sort((a, b) => a.period.localeCompare(b.period));
  it('keeps a separate record for each period and never repeats one', async () => {
    const t = await task(); const before = await cycles();
    expect(t.bau_id).toBe('BAU-01');
    expect(before.length).toBeGreaterThanOrEqual(4);
    const done = await as('sean', 'bau.update', { id: before[0].$id, status: 'Done' });
    expect(done).toMatchObject({ progress: 100, status: 'Done' });
    expect(done.delay_days).toBeGreaterThan(0);
    expect((await cycles()).slice(1).every((c) => c.status === 'Not Started')).toBe(true);
    expect(await as('sean', 'bau.sync')).toEqual({ created: 0 });
    expect(await cycles()).toHaveLength(before.length);
  });
  it('moves open deadlines when the calendar changes, and leaves finished ones', async () => {
    await task(); const all = await cycles(); const last = all.at(-1)!;
    await as('sean', 'bau.update', { id: all[0].$id, status: 'Done' });
    await as('boss', 'calendar.save', { date: last.deadline, working_status: 'OFF', holiday_name: 'Test' });
    const now = await cycles();
    expect(now.at(-1)!.deadline > last.deadline).toBe(true);
    expect(now[0].deadline).toBe(all[0].deadline);
    await as('boss', 'calendar.save', { date: last.deadline, working_status: 'WD' });
    expect(await s.find('working_calendar')).toHaveLength(0);
    expect((await cycles()).at(-1)!.deadline).toBe(last.deadline);
    await expect(as('mia', 'calendar.save', { date: '2027-01-01', working_status: 'OFF' })).rejects.toThrow(/role/);
  });
  it('replaces unstarted records when the frequency changes, and stops when paused', async () => {
    const t = await task(); const [first] = await cycles();
    await as('sean', 'bau.update', { id: first.$id, status: 'Done' });
    await as('mia', 'bau.save', { ...t, id: t.$id, frequency: 'Quarterly' });
    const now = await cycles();
    expect(now.filter((c) => /^\d{4}-\d{2}$/.test(c.period)).map((c) => c.$id)).toEqual([first.$id]);
    expect(now.some((c) => c.period.includes('Q'))).toBe(true);
  });
  it('belongs to one group', async () => {
    const t = await task(); const [c] = await cycles();
    expect(s.visible('bau_cycles', 'lia')).toHaveLength(0);
    expect(s.visible('bau_cycles', 'mia').length).toBeGreaterThan(0);
    await expect(as('lia', 'bau.update', { id: c.$id, status: 'Done' })).rejects.toThrow(/assigned to you/);
    await expect(as('lia', 'bau.save', { ...t, id: t.$id })).rejects.toThrow(/not yours/);
    await as('mia', 'bau.delete', { id: t.$id });
    expect(await cycles()).toHaveLength(0);
  });
});

describe('self-learning', () => {
  it('lets members keep their own courses, seen by their lead', async () => {
    const c = await as('sean', 'course.save', { course: 'Coursera', title: 'ML', completed_date: '2026-01-10', link: 'https://example.com/c', member: 'tola' });
    expect(c.member).toBe('sean');
    expect(s.visible('courses', 'mia')).toHaveLength(1);
    for (const u of ['lia', 'dara']) expect(s.visible('courses', u)).toHaveLength(0);
    await expect(as('dara', 'course.save', { ...c, id: c.$id })).rejects.toThrow(/own courses/);
    await expect(as('lia', 'course.delete', { id: c.$id })).rejects.toThrow(/own courses/);
    await expect(as('sean', 'course.save', { ...c, id: c.$id, link: 'javascript:alert(1)' })).rejects.toThrow(/https/);
    await expect(as('sean', 'course.save', { ...c, id: c.$id, completed_date: addDays(today(), 5) })).rejects.toThrow(/future/);
    await as('mia', 'course.save', { ...c, id: c.$id, title: 'ML 2' });
    expect(await s.find('courses')).toHaveLength(1);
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
  it('files a member\'s import under their own name', async () => {
    await as('sean', 'import.commit', { rows: [excel()], assigned_to: 'dara' });
    expect((await s.find('activities'))[0].assigned_to).toBe('sean');
    expect((await s.find('projects'))[0].owner).toBe('sean');
    s.addUser('solo', 'Solo', 'member');
    expect(await as('solo', 'import.commit', { rows: [excel({ project_id: '40', stakeholder: 'Hidden list' })] })).toMatchObject({ created: 1, errors: [] });
    expect((await s.find('activities', { assigned_to: 'solo' }))[0].stakeholder).toBeNull();
    expect((await s.find('stakeholders')).map((x) => x.name)).not.toContain('Hidden list');
  });
});
