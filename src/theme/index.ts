// Colour themes: dark (default), light, or following the system. The choice sets `data-theme` on
// <html> (app tokens in tokens.css) and is passed to the graph editor (`theme` of @blueprintsjs/editor).
export const THEME_MODES = ['dark', 'light', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type Theme = 'dark' | 'light';

export const isThemeMode = (v: unknown): v is ThemeMode => typeof v === 'string' && (THEME_MODES as readonly string[]).includes(v);

const query = (): MediaQueryList | null => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null);

/** The theme a mode shows right now. */
export function resolveTheme(mode: ThemeMode, systemLight: boolean = query()?.matches ?? false): Theme {
  if (mode === 'system') return systemLight ? 'light' : 'dark';
  return mode;
}

/** Editor theme name for @blueprintsjs/editor (`auto` follows the system there too). */
export const editorTheme = (mode: ThemeMode): 'dark' | 'light' | 'auto' => (mode === 'system' ? 'auto' : mode);

/** Applies a mode to the document; returns the shown theme. */
export function applyTheme(mode: ThemeMode, doc: Document = document): Theme {
  const theme = resolveTheme(mode);
  const root = doc.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeMode = mode;
  root.style.colorScheme = theme;
  return theme;
}

/** Calls `fn` when the system theme changes; returns the unsubscribe function. */
export function onSystemThemeChange(fn: (light: boolean) => void): () => void {
  const q = query();
  if (!q) return () => {};
  const h = (e: MediaQueryListEvent) => fn(e.matches);
  q.addEventListener('change', h);
  return () => q.removeEventListener('change', h);
}
