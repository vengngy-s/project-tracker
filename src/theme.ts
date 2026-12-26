export type Theme = 'light' | 'dark' | 'system';
/** Named after the app, because other sites on the same github.io address share this storage. */
const KEY = 'project-tracker-theme';
const dark = matchMedia('(prefers-color-scheme: dark)');

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch { return 'system'; }
}
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && dark.matches));
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem(KEY, theme); } catch { /* private window: the choice lasts until reload */ }
  current = theme;
  applyTheme(theme);
  listeners.forEach((f) => f());
}
/** The chosen theme. Every control that shows it stays in step. */
let current: Theme = getTheme();
const listeners = new Set<() => void>();
export const watchTheme = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const currentTheme = () => current;
applyTheme(current);
dark.addEventListener('change', () => applyTheme(current));
