// Property 3: Preference round-trip
//
// Property 3: For every valid Perspective, saving through one preference
// store and loading through a fresh store (simulating a page reload) yields
// the original Perspective. A fresh manager's documented initialization rule
// (`load() ?? ThirdPerson`) therefore also restores the saved Perspective.
//
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4**

import { describe, it, expect, beforeEach } from 'vitest';
import fc from 'fast-check';

import { PerspectivePreferenceStore } from './PerspectivePreferenceStore';
import {
  CameraMode,
  PERSPECTIVE_CYCLE_ORDER,
  type Perspective,
} from './core/types';

const STORAGE_KEY = 'camera_lab_perspective';

function installLocalStorageMock(): void {
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    get length() {
      return store.size;
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
  };
}

const perspectiveArb: fc.Arbitrary<Perspective> = fc.constantFrom(
  ...PERSPECTIVE_CYCLE_ORDER,
);

describe('PerspectivePreferenceStore — preference round-trip (Property 3)', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('round-trips every valid Perspective through a fresh store and manager initialization rule', () => {
    fc.assert(
      fc.property(perspectiveArb, (perspective) => {
        // Each generated example represents an independent page/session.
        localStorage.clear();

        const writer = new PerspectivePreferenceStore();
        writer.save(perspective);

        // Constructing a new store simulates a fresh page-load instance.
        const freshStore = new PerspectivePreferenceStore();
        const loaded = freshStore.load();
        expect(loaded).toBe(perspective);

        // This is the manager's specified initialization semantics: use the
        // valid persisted value, otherwise fall back to ThirdPerson.
        const freshManagerPerspective = loaded ?? CameraMode.ThirdPerson;
        expect(freshManagerPerspective).toBe(perspective);

        expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toBe(
          perspective,
        );
      }),
      { numRuns: 100 },
    );
  });
});
