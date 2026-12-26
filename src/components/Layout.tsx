import { clsx } from 'clsx';
import { CalendarDays, FileChartColumn, Monitor, Moon, Sun, ChartNoAxesColumn, FolderKanban, GraduationCap, LayoutDashboard, ListChecks, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Repeat, Search, Settings, Upload, Users, X } from 'lucide-react';
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { isDemo } from '../lib/api';
import { useAuth, useData, useMe } from '../lib/data';
import { ROLE_NAME } from '../lib/format';
import { InstallButton, OfflineNotice } from './Install';
import { currentTheme, setTheme, watchTheme } from '../theme';
import { Alert, Button, Input, Loading } from './ui';

export function Layout() {
  const me = useMe();
  const { signOut } = useAuth();
  const { loading, error, refresh } = useData();
  const [open, setOpen] = useState(false);
  const [slim, setSlim] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);

  const links = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: true }, { to: '/projects', label: 'Projects', icon: FolderKanban, show: true },
    { to: '/activities', label: 'Activities', icon: ListChecks, show: true }, { to: '/bau', label: 'BAU', icon: Repeat, show: true },
    { to: '/calendar', label: 'Calendar', icon: CalendarDays, show: true }, { to: '/learning', label: 'Self-Learning', icon: GraduationCap, show: true }, { to: '/reports', label: 'Reports', icon: FileChartColumn, show: true },
    { to: `/team/${me.$id}`, label: 'My progress', icon: ChartNoAxesColumn, show: !me.isStaff }, { to: '/import', label: 'Excel import', icon: Upload, show: true },
    { to: '/team', label: 'Team members', icon: Users, show: me.isStaff }, { to: '/settings', label: 'Settings', icon: Settings, show: true },
  ].filter((l) => l.show);

  return (
    <div className="min-h-dvh lg:flex">
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={clsx('fixed inset-y-0 left-0 z-30 panel flex w-60 flex-col border-r bg-card text-fg transition-[width,translate,visibility] lg:sticky lg:top-0 lg:visible lg:h-dvh lg:translate-x-0', slim && 'lg:w-16', !open && 'invisible -translate-x-full')}>
        <div className="flex h-14 items-center gap-2.5 border-b px-3">
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-8 w-10 shrink-0 rounded-lg bg-white object-contain p-0.5" /><span className={clsx('font-semibold whitespace-nowrap', slim && 'lg:hidden')}>Project Tracker</span>
        </div>
        <nav className="grid gap-1 overflow-y-auto p-2.5" aria-label="Main">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} title={slim ? label : undefined} aria-label={label}
              className={({ isActive }) => clsx('flex h-9 items-center gap-3 rounded-lg px-3 font-medium', isActive ? 'bg-soft text-soft-fg' : 'text-muted-fg hover:bg-muted hover:text-fg')}>
              <Icon className="size-4.5 shrink-0" /><span className={clsx(slim && 'lg:hidden')}>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t p-2.5">
          <div className={clsx('px-3 py-2', slim && 'lg:hidden')}><p className="truncate font-medium">{me.name}</p><p className="text-xs text-muted-fg">{ROLE_NAME[me.role]}</p></div>
          <InstallButton slim={slim} />
          <ThemeSwitch slim={slim} />
          <button onClick={() => signOut()} title="Sign out" className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-muted-fg hover:bg-muted hover:text-fg"><LogOut className="size-4.5 shrink-0" /><span className={clsx(slim && 'lg:hidden')}>Sign out</span></button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <OfflineNotice />
        {isDemo && <p className="bg-soft px-4 py-1.5 text-center text-xs text-soft-fg">Demo with sample data. Changes are lost when you stop it.</p>}
        <div className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-5">
          <button className="rounded-md p-2 hover:bg-muted lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</button>
          <button className="hidden rounded-md p-2 text-muted-fg hover:bg-muted lg:block" aria-label={slim ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setSlim(!slim)}>{slim ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}</button>
          <GlobalSearch />
        </div>
        <main className="mx-auto max-w-[1500px] p-4 sm:p-6">
          {error && <div className="mb-4"><Alert action={<Button variant="outline" onClick={refresh}>Try again</Button>}>{error}</Alert></div>}
          {loading ? <Loading label="Loading your projects" /> : <Suspense fallback={<Loading />}><Outlet /></Suspense>}
        </main>
      </div>
    </div>
  );
}

const THEMES = [{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor }] as const;
/** Light, dark or the same as the device. A collapsed sidebar shows one button that steps through them. */
function ThemeSwitch({ slim }: { slim: boolean }) {
  const theme = useSyncExternalStore(watchTheme, currentTheme);
  const i = THEMES.findIndex((t) => t.value === theme), now = THEMES[i], next = THEMES[(i + 1) % THEMES.length];
  return (
    <>
      <div role="group" aria-label="Theme" className={clsx('mx-1 mb-2 grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5', slim && 'lg:hidden')}>
        {THEMES.map(({ value, label, icon: Icon }) => (
          <button key={value} aria-pressed={value === theme} onClick={() => setTheme(value)} className={clsx('flex h-8 items-center justify-center gap-1 rounded-md text-xs font-medium', value === theme ? 'bg-soft text-soft-fg shadow-sm' : 'text-muted-fg hover:text-fg')}>
            <Icon className="size-3.5" />{label}</button>
        ))}
      </div>
      {slim && <button className="mb-1 hidden h-9 w-full items-center rounded-lg px-3 text-muted-fg hover:bg-muted hover:text-fg lg:flex" title={`Theme: ${now.label}. Switch to ${next.label}`} aria-label={`Theme: ${now.label}. Switch to ${next.label}`} onClick={() => setTheme(next.value)}><now.icon className="size-4.5" /></button>}
    </>
  );
}

function GlobalSearch() {
  const { projects, activities } = useData();
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const go = useNavigate();
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setQ(''); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return null;
    const has = (...v: string[]) => v.some((x) => x.toLowerCase().includes(s));
    return {
      projects: projects.filter((p) => has(p.project_id, p.name, p.stakeholderName, p.ownerName)).slice(0, 5),
      activities: activities.filter((a) => has(a.activity_id, a.name, a.projectName, a.stakeholderName, a.assignedName)).slice(0, 7),
    };
  }, [q, projects, activities]);
  const open = (to: string) => { setQ(''); go(to); };
  const item = 'flex w-full gap-3 rounded-md px-3 py-2 text-left hover:bg-muted';
  return (
    <div ref={box} className="relative w-full max-w-md" onKeyDown={(e) => e.key === 'Escape' && setQ('')}>
      <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-fg" />
      <Input className="pl-9" aria-label="Search projects and activities" placeholder="Search projects and activities" value={q} onChange={(e) => setQ(e.target.value)} />
      {hits && (
        <div className="absolute inset-x-0 top-11 max-h-[70dvh] overflow-y-auto rounded-xl border bg-card p-1.5 shadow-xl">
          {!hits.projects.length && !hits.activities.length && <p className="px-3 py-4 text-muted-fg">Nothing matches “{q}”.</p>}
          {hits.projects.length > 0 && <p className="px-3 py-1.5 text-xs text-muted-fg">Projects</p>}
          {hits.projects.map((p) => <button key={p.$id} className={item} onClick={() => open(`/projects/${p.$id}`)}><span className="text-muted-fg">{p.project_id}</span><span className="truncate">{p.name}</span></button>)}
          {hits.activities.length > 0 && <p className="px-3 py-1.5 text-xs text-muted-fg">Activities</p>}
          {hits.activities.map((a) => <button key={a.$id} className={item} onClick={() => open(`/activities?open=${a.$id}`)}><span className="shrink-0 text-muted-fg">{a.activity_id}</span><span className="truncate">{a.name}</span></button>)}
        </div>
      )}
    </div>
  );
}
