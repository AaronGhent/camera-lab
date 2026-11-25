import { isPerspective } from './core/types';
import type { Perspective } from './core/types';

const STORAGE_KEY = 'camera_lab_perspective';

export class PerspectivePreferenceStore {
  /** Returns the saved Perspective, or null if missing, malformed, or errored. */
  load(): Perspective | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return null;
      const parsed = JSON.parse(raw) as unknown;
      return isPerspective(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /** Best-effort save; storage errors are intentionally ignored. */
  save(perspective: Perspective): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(perspective));
    } catch {
      // localStorage may be unavailable, read-only, or out of quota.
    }
  }
}
