// Property 3: Preference round-trip
//
// For every valid Perspective, saving through one preference store and loading
// through a fresh store (simulating a page reload) yields the original
// Perspective. A fresh manager's documented initialization rule
// (`load() ?? ThirdPerson`) therefore also restores the saved Perspective.

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import {
  DEFAULT_PERSPECTIVE_STORAGE_KEY,
  PerspectivePreferenceStore,
  type PerspectiveStorage,
} from './PerspectivePreferenceStore';
import {
  CameraMode,
  PERSPECTIVE_CYCLE_ORDER,
  type Perspective,
} from './types';

function makeStorage(): PerspectiveStorage {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

const perspectiveArb: fc.Arbitrary<Perspective> = fc.constantFrom(
  ...PERSPECTIVE_CYCLE_ORDER,
);

describe('PerspectivePreferenceStore round-trip (Property 3)', () => {
  it('round-trips every valid Perspective through a fresh store and manager initialization rule', () => {
    fc.assert(
      fc.property(perspectiveArb, (perspective) => {
        // Each generated example represents an independent page/session.
        const storage = makeStorage();
        const storageKey = `${DEFAULT_PERSPECTIVE_STORAGE_KEY}.property`;

        const writer = new PerspectivePreferenceStore({ storage, storageKey });
        writer.save(perspective);

        // Constructing a new store simulates a fresh page-load instance.
        const freshStore = new PerspectivePreferenceStore({ storage, storageKey });
        const loaded = freshStore.load();
        expect(loaded).toBe(perspective);

        // This is the manager's specified initialization semantics: use the
        // valid persisted value, otherwise fall back to ThirdPerson.
        const freshManagerPerspective = loaded ?? CameraMode.ThirdPerson;
        expect(freshManagerPerspective).toBe(perspective);
      }),
      { numRuns: 100 },
    );
  });
});
