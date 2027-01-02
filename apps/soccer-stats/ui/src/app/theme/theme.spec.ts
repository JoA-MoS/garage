import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  THEME_STORAGE_KEY,
  initTheme,
  setTheme,
  useTheme,
} from './theme';

type Listener = (event: { matches: boolean }) => void;

let systemPrefersDark = false;
let listeners: Listener[] = [];

function setSystemDark(matches: boolean) {
  systemPrefersDark = matches;
  listeners.forEach((listener) => listener({ matches }));
}

function themeColor() {
  return document
    .querySelector('meta[name="theme-color"]')
    ?.getAttribute('content');
}

describe('theme', () => {
  let dispose: () => void;

  beforeEach(() => {
    systemPrefersDark = false;
    listeners = [];
    localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.head.innerHTML = `<meta name="theme-color" content="${LIGHT_THEME_COLOR}" />`;
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        media: query,
        get matches() {
          return systemPrefersDark;
        },
        addEventListener: (_: string, listener: Listener) =>
          listeners.push(listener),
        removeEventListener: (_: string, listener: Listener) => {
          listeners = listeners.filter((l) => l !== listener);
        },
      })),
    );
  });

  afterEach(() => {
    dispose?.();
    vi.unstubAllGlobals();
  });

  it('follows the system when nothing is stored', () => {
    systemPrefersDark = true;
    dispose = initTheme();

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(themeColor()).toBe(DARK_THEME_COLOR);
  });

  it('reacts to the system changing while on System', () => {
    dispose = initTheme();
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    setSystemDark(true);
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    setSystemDark(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(themeColor()).toBe(LIGHT_THEME_COLOR);
  });

  it('a stored choice wins over the system', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    systemPrefersDark = true;
    dispose = initTheme();

    expect(document.documentElement.classList.contains('dark')).toBe(false);

    setSystemDark(true);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('setTheme stores the choice, and System clears it', () => {
    dispose = initTheme();

    setTheme('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    setTheme('system');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'purple');
    dispose = initTheme();

    const { result } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('system');
  });

  it('useTheme reports and changes the choice', () => {
    dispose = initTheme();
    const { result } = renderHook(() => useTheme());

    expect(result.current.theme).toBe('system');

    act(() => result.current.setTheme('dark'));
    expect(result.current.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('useTheme reports whether dark is showing, following the system', () => {
    dispose = initTheme();
    const { result } = renderHook(() => useTheme());

    expect(result.current.isDark).toBe(false);

    act(() => setSystemDark(true));
    expect(result.current.theme).toBe('system');
    expect(result.current.isDark).toBe(true);
  });

  it('still works when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    dispose = initTheme();

    expect(() => setTheme('dark')).not.toThrow();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    vi.restoreAllMocks();
  });
});
