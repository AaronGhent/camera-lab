import { isPerspective } from './types';
import type { Perspective } from './types';

/** Default key used when the caller does not supply one. */
export const DEFAULT_PERSPECTIVE_STORAGE_KEY = 'camera-lab.perspective';

/**
 * Minimal storage contract. `localStorage`, a session store or an in-memory
 * test double satisfy it without requiring DOM lib types.
 */
export interface PerspectiveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Options for the perspective preference store. */
export interface PerspectivePreferenceStoreOptions {
  /** Storage backend. Defaults to `localStorage` when it is available. */
  storage?: PerspectiveStorage;
  /** Key to read and write. Defaults to {@link DEFAULT_PERSPECTIVE_STORAGE_KEY}. */
  storageKey?: string;
}

function defaultStorage(): PerspectiveStorage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Persists the player-facing perspective. Storage is optional: when it is
 * unavailable, malformed or read-only the store degrades to a no-op instead of
 * throwing. Consumers embedding the camera pass their own key, for example
 * `{ storageKey: 'camera_perspective' }`.
 */
export class PerspectivePreferenceStore {
  private readonly _storage: PerspectiveStorage | undefined;
  private readonly _storageKey: string;

  constructor(options: PerspectivePreferenceStoreOptions = {}) {
    this._storage = options.storage ?? defaultStorage();
    this._storageKey = options.storageKey ?? DEFAULT_PERSPECTIVE_STORAGE_KEY;
  }

  /** Returns the saved Perspective, or null if missing, malformed, or errored. */
  load(): Perspective | null {
    if (!this._storage) return null;
    try {
      const raw = this._storage.getItem(this._storageKey);
      if (raw === null) return null;
      const parsed = JSON.parse(raw) as unknown;
      return isPerspective(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Best-effort save; storage errors are intentionally ignored. */
  save(perspective: Perspective): void {
    if (!this._storage) return;
    try {
      this._storage.setItem(this._storageKey, JSON.stringify(perspective));
    } catch {
      // Storage may be unavailable, read-only, or out of quota.
    }
  }
}
