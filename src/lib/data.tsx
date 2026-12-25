import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isOverdue, syncProgress } from '../../functions/api/src/rules';
import { account, call, listAll, message } from './api';
import type { Activity, ActivityView, Lookup, Profile, Project, ProjectView } from './types';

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

// ---------- projects, activities and lists ----------
interface Data {
  projects: ProjectView[]; activities: ActivityView[]; people: Profile[]; types: Lookup[]; stakeholders: Lookup[];
  loading: boolean; error: string; refresh(): Promise<void>;
}
const DataContext = createContext<Data>(null!);
export const useData = () => useContext(DataContext);
const byName = <T extends { name: string }>(rows: T[]) => rows.sort((a, b) => a.name.localeCompare(b.name));

export function DataProvider({ children }: { children: ReactNode }) {
  const [raw, setRaw] = useState({ projects: [] as Project[], activities: [] as Activity[], people: [] as Profile[], types: [] as Lookup[], stakeholders: [] as Lookup[] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [projects, activities, people, types, stakeholders] = await Promise.all([
        listAll<Project>('projects'), listAll<Activity>('activities'), listAll<Profile>('profiles'),
        listAll<Lookup>('project_types'), listAll<Lookup>('stakeholders'),
      ]);
      setRaw({ projects, activities, people: byName(people), types: byName(types), stakeholders: byName(stakeholders) });
      setError('');
    } catch (e) { setError(message(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const value = useMemo<Data>(() => {
    const names = (rows: { $id: string; name: string }[]) => new Map(rows.map((r) => [r.$id, r.name]));
    const types = names(raw.types), holders = names(raw.stakeholders), people = names(raw.people);
    const label = (map: Map<string, string>, id: string | null) => (id ? map.get(id) ?? 'Unknown' : '');
    const projects = raw.projects.map((p) => ({
      ...p, progress: p.activity_count ? p.progress : syncProgress(p.status, p.progress ?? 0), typeName: label(types, p.type), stakeholderName: label(holders, p.stakeholder), ownerName: label(people, p.owner),
    }));
    const lookup = new Map(projects.map((p) => [p.$id, p]));
    const activities = raw.activities.map((a) => {
      const p = lookup.get(a.project);
      return { ...a, projectId: p?.project_id ?? '', projectName: p?.name ?? 'Unknown', typeId: p?.type ?? null, typeName: p?.typeName ?? '',
        stakeholderName: label(holders, a.stakeholder), assignedName: label(people, a.assigned_to), overdue: isOverdue(a) };
    });
    return { ...raw, projects, activities, loading, error, refresh };
  }, [raw, loading, error, refresh]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
