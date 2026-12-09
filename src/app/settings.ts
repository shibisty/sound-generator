// Persistent UI settings (localStorage, ignored when unavailable).
import { isLang } from '../i18n';
import type { Lang } from '../i18n';
import { isThemeMode } from '../theme';
import type { ThemeMode } from '../theme';

export const STORAGE_KEYS = {
  graph: 'sound-blueprints:v1',
  clipboard: 'sound-blueprints:clipboard',
  theme: 'sound-blueprints:theme',
  lang: 'sound-blueprints:lang',
  project: 'sound-blueprints:project',
  pending: 'sound-blueprints:pending',
} as const;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* quota or disabled storage */
  }
}

export const settings = {
  theme(): ThemeMode {
    const v = read(STORAGE_KEYS.theme);
    return isThemeMode(v) ? v : 'dark';
  },
  setTheme(mode: ThemeMode): void {
    write(STORAGE_KEYS.theme, mode);
  },
  lang(): Lang | null {
    const v = read(STORAGE_KEYS.lang);
    return isLang(v) ? v : null;
  },
  setLang(lang: Lang): void {
    write(STORAGE_KEYS.lang, lang);
  },
  /** Id of the last open project. */
  project(): string | null {
    return read(STORAGE_KEYS.project);
  },
  setProject(id: string): void {
    write(STORAGE_KEYS.project, id);
  },
  /** Unsaved copy of the active project, written when the page goes away. */
  pending(): string | null {
    return read(STORAGE_KEYS.pending);
  },
  setPending(json: string | null): void {
    if (json == null) {
      try {
        localStorage.removeItem(STORAGE_KEYS.pending);
      } catch {
        /* ignore */
      }
    } else write(STORAGE_KEYS.pending, json);
  },
  /** The graph of the version before projects (read once, to migrate it). */
  graph(): string | null {
    return read(STORAGE_KEYS.graph);
  },
  setGraph(json: string): void {
    write(STORAGE_KEYS.graph, json);
  },
};
