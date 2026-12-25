export type Theme = 'light' | 'dark' | 'system';
const dark = matchMedia('(prefers-color-scheme: dark)');

export function getTheme(): Theme {
  try { return (localStorage.getItem('theme') as Theme) || 'system'; } catch { return 'system'; }
}
export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && dark.matches));
}
export function setTheme(theme: Theme) {
  try { localStorage.setItem('theme', theme); } catch { /* private window: the choice lasts until reload */ }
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
