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
  applyTheme(theme);
}
applyTheme(getTheme());
dark.addEventListener('change', () => applyTheme(getTheme()));
