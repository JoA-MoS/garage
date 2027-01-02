import { useSyncExternalStore } from 'react';

/**
 * Light/dark theme, following Tailwind's `darkMode: 'selector'` pattern:
 * `.dark` on <html> turns on every `dark:` class.
 *
 * The choice lives in localStorage on this device only. No value means
 * "follow the system". The inline script in index.html applies the same
 * rule before first paint; keep the two in step.
 */
export type Theme = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'theme';
/** Browser/status-bar colors; match the page background of each theme. */
export const LIGHT_THEME_COLOR = '#16a34a';
export const DARK_THEME_COLOR = '#020617';

const DARK_QUERY = '(prefers-color-scheme: dark)';

const subscribers = new Set<() => void>();

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

let currentTheme: Theme = 'system';
let currentIsDark = false;

function systemPrefersDark(): boolean {
  return window.matchMedia?.(DARK_QUERY).matches ?? false;
}

function applyTheme() {
  const isDark =
    currentTheme === 'dark' ||
    (currentTheme === 'system' && systemPrefersDark());
  currentIsDark = isDark;

  document.documentElement.classList.toggle('dark', isDark);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', isDark ? DARK_THEME_COLOR : LIGHT_THEME_COLOR);
  subscribers.forEach((notify) => notify());
}

/**
 * Applies the stored theme and keeps following the system while the choice
 * is "system". Call once at startup; returns a cleanup for tests.
 */
export function initTheme(): () => void {
  currentTheme = readStoredTheme();
  applyTheme();

  const media = window.matchMedia?.(DARK_QUERY);
  const onSystemChange = () => {
    if (currentTheme === 'system') applyTheme();
  };
  media?.addEventListener('change', onSystemChange);
  return () => media?.removeEventListener('change', onSystemChange);
}

export function setTheme(theme: Theme) {
  currentTheme = theme;
  try {
    if (theme === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode or blocked storage: the choice lasts until reload.
  }
  applyTheme();
}

function subscribe(notify: () => void) {
  subscribers.add(notify);
  return () => subscribers.delete(notify);
}

/** The chosen theme, and whether dark is showing now (resolves "system"). */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => currentTheme);
  const isDark = useSyncExternalStore(subscribe, () => currentIsDark);
  return { theme, isDark, setTheme };
}
