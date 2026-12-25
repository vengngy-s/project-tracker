import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dayMap, isOverdue, syncProgress, type DayMap } from '../../functions/api/src/rules';
import { account, call, listAll, message } from './api';
import type { Activity, ActivityView, BauCycle, BauTask, BauView, CalendarDay, Course, CourseView, Lookup, Milestone, Profile, Project, ProjectView } from './types';

// ---------- who is signed in ----------
/** Sign in with these details. If this browser is still signed in, for example from another tab, that session is replaced. */
async function startSession(email: string, password: string) {
  try { await account.createEmailPasswordSession({ email, password }); } catch (e) {
    if ((e as { type?: string }).type !== 'user_session_already_exists') throw e;
    await account.deleteSession({ sessionId: 'current' });
    await account.createEmailPasswordSession({ email, password });
  }
}

interface Auth {
  profile: Profile | null; ready: boolean; error: string;
  signIn(email: string, password: string): Promise<void>;
  register(name: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>; reload(): Promise<void>;
}
const AuthContext = createContext<Auth>(null!);
export const useAuth = () => useContext(AuthContext);
/** The signed-in person's profile. Only use on pages that need a sign-in. */
export const useMe = () => {
  const p = useAuth().profile!;
  return { ...p, isStaff: p.role !== 'member', isAdmin: p.role === 'admin' };
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setError('');
    try { await account.get(); } catch (e) {
      const code = (e as { code?: number }).code;
      setProfile(null);
      if (code !== 401 && code !== 403) setError('Could not reach the server. Check your connection and the Appwrite settings.');
      return setReady(true);
    }
    try { setProfile(await call<Profile>('profile.ensure')); } catch (e) { setError(message(e)); }
    setReady(true);
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const value = useMemo<Auth>(() => ({
    profile, ready, error, reload,
    async signIn(email, password) { await startSession(email, password); await reload(); },
    async register(name, email, password) {
      await account.create({ userId: crypto.randomUUID().replaceAll('-', ''), email, password, name });
      await startSession(email, password);
      await reload();
    },
    async signOut() { try { await account.deleteSession({ sessionId: 'current' }); } finally { setProfile(null); } },
  }), [profile, ready, error, reload]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// ---------- records ----------
interface Raw {
  projects: Project[]; activities: Activity[]; people: Profile[]; types: Lookup[]; stakeholders: Lookup[];
  milestones: Milestone[]; tasks: BauTask[]; cycles: BauCycle[]; calendar: CalendarDay[]; courses: Course[];
}
interface Data extends Omit<Raw, 'projects' | 'activities' | 'cycles' | 'courses'> {
  projects: ProjectView[]; activities: ActivityView[]; bau: BauView[]; courses: CourseView[]; days: DayMap;
  nameOf(id: string | null): string; loading: boolean; error: string; refresh(): Promise<void>;
}
const DataContext = createContext<Data>(null!);
export const useData = () => useContext(DataContext);
const byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name));
const EMPTY: Raw = { projects: [], activities: [], people: [], types: [], stakeholders: [], milestones: [], tasks: [], cycles: [], calendar: [], courses: [] };

export function DataProvider({ children }: { children: ReactNode }) {
  const [raw, setRaw] = useState(EMPTY);
  const [extraNames, setExtraNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [projects, activities, people, types, stakeholders, milestones, tasks, cycles, calendar, courses] = await Promise.all([
        listAll<Project>('projects'), listAll<Activity>('activities'), listAll<Profile>('profiles'), listAll<Lookup>('project_types'),
        // Members cannot open the stakeholder table, so the server decides who gets the list.
        call<Lookup[]>('stakeholders'), listAll<Milestone>('milestones'), listAll<BauTask>('bau_templates'), listAll<BauCycle>('bau_cycles'),
        listAll<CalendarDay>('working_calendar'), listAll<Course>('courses'),
      ]);
      const known = new Set([...people, ...stakeholders].map((x) => x.$id));
      const unknown = new Set<string>();
      for (const id of [...projects.flatMap((p) => [p.owner, p.stakeholder]), ...activities.flatMap((a) => [a.assigned_to, a.stakeholder]), ...cycles.map((c) => c.assigned_to), ...people.map((p) => p.lead)]) {
        if (id && !known.has(id)) unknown.add(id);
      }
      const ids = [...unknown], found: Record<string, string> = {};
      for (let i = 0; i < ids.length; i += 100) Object.assign(found, await call<Record<string, string>>('names', { ids: ids.slice(i, i + 100) }));
      setExtraNames(found);
      setRaw({ projects, activities, people: byName(people), types: byName(types), stakeholders: byName(stakeholders), milestones, tasks, cycles, calendar, courses });
      setError('');
    } catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void refresh();
    // The hourly run makes BAU records. This covers any time it was missed, for example while the project was paused.
    call<{ created: number }>('bau.sync').then((r) => { if (r.created) void refresh(); }, () => {});
  }, [refresh]);

  const value = useMemo<Data>(() => {
    const names = new Map([...raw.types, ...raw.stakeholders, ...raw.people].map((r) => [r.$id, r.name]));
    const nameOf = (id: string | null) => (id ? names.get(id) ?? extraNames[id] ?? 'Unknown' : '');
    const projects = raw.projects.map((p) => ({
      ...p, progress: p.activity_count ? p.progress : syncProgress(p.status, p.progress ?? 0),
      typeName: nameOf(p.type), stakeholderName: nameOf(p.stakeholder), ownerName: nameOf(p.owner),
    }));
    const lookup = new Map(projects.map((p) => [p.$id, p]));
    const activities = raw.activities.map((a) => {
      const p = lookup.get(a.project);
      return { ...a, projectId: p?.project_id ?? '', projectName: p?.name ?? 'Unknown', typeId: p?.type ?? null, typeName: p?.typeName ?? '',
        stakeholderName: nameOf(a.stakeholder), assignedName: nameOf(a.assigned_to), overdue: isOverdue(a) };
    });
    const tasks = new Map(raw.tasks.map((t) => [t.$id, t]));
    const bau = raw.cycles.map((c) => ({ ...c, bauId: tasks.get(c.template)?.bau_id ?? '', taskName: tasks.get(c.template)?.name ?? 'Unknown', assignedName: nameOf(c.assigned_to) }));
    const courses = [...raw.courses].sort((a, b) => a.$createdAt.localeCompare(b.$createdAt)).map((c, i) => ({ ...c, no: i + 1, memberName: nameOf(c.member) }));
    return { ...raw, projects, activities, bau, courses, days: dayMap(raw.calendar), nameOf, loading, error, refresh };
  }, [raw, extraNames, loading, error, refresh]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

/** What the signed-in person may change. The server checks the same rules again. */
export function useCan() {
  const me = useMe();
  const { people } = useData();
  // Leads can open only their own profile and their members', and members only their own, so this list is exactly whose work they manage.
  const mine = (id: string | null) => me.isAdmin || (!!id && people.some((p) => p.$id === id));
  const manage = (person: string | null, creator: string | null) => mine(person ?? creator);
  return {
    /** Without a lead, the shared stakeholder list is closed. */
    stakeholders: me.isStaff || !!me.lead,
    manageProject: (p: Project) => manage(p.owner, p.created_by),
    manageActivity: (a: Activity) => manage(a.assigned_to, a.created_by) || (me.isStaff && !a.assigned_to),
    manageBau: (t: BauTask) => manage(t.assigned_to, t.created_by),
    remove: (r: { created_by: string | null }) => me.isStaff || r.created_by === me.$id,
  };
}

/** Everyone whose work is on screen, for the person filter. Members see their teammates here by name only. */
export function usePersonOptions() {
  const { people, activities, projects, bau } = useData();
  const all = new Map(people.map((p) => [p.$id, p.name]));
  for (const a of activities) if (a.assigned_to) all.set(a.assigned_to, a.assignedName);
  for (const p of projects) if (p.owner) all.set(p.owner, p.ownerName);
  for (const b of bau) if (b.assigned_to) all.set(b.assigned_to, b.assignedName);
  return [...all].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
}
