import { describe, expect, it } from 'vitest';
import { CameraMode } from './types';
import {
  DEFAULT_PERSPECTIVE_STORAGE_KEY,
  PerspectivePreferenceStore,
  type PerspectiveStorage,
} from './PerspectivePreferenceStore';

function memoryStorage(): PerspectiveStorage & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe('PerspectivePreferenceStore error tolerance', () => {
  it('returns null instead of throwing when getItem throws', () => {
    const store = new PerspectivePreferenceStore({
      storage: {
        getItem: () => {
          throw new Error('storage unavailable');
        },
        setItem: () => {},
      },
    });

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it('returns null instead of throwing for malformed JSON', () => {
    const store = new PerspectivePreferenceStore({
      storage: {
        getItem: () => '{not-json',
        setItem: () => {},
      },
    });

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it.each([
    JSON.stringify(CameraMode.Aim),
    JSON.stringify('unsupported-perspective'),
    JSON.stringify({ perspective: CameraMode.ThirdPerson }),
    JSON.stringify(null),
  ])('returns null instead of throwing for invalid stored value %s', (storedValue) => {
    const store = new PerspectivePreferenceStore({
      storage: {
        getItem: () => storedValue,
        setItem: () => {},
      },
    });

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it('swallows errors when setItem throws', () => {
    const store = new PerspectivePreferenceStore({
      storage: {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota exceeded');
        },
      },
    });

    expect(() => store.save(CameraMode.Isometric)).not.toThrow();
  });

  it('uses the supplied storage key instead of a game-specific default', () => {
    const storage = memoryStorage();
    const store = new PerspectivePreferenceStore({
      storage,
      storageKey: 'camera_perspective',
    });

    store.save(CameraMode.Isometric);

    expect(storage.values.get('camera_perspective')).toBe(
      JSON.stringify(CameraMode.Isometric),
    );
    expect(storage.values.has(DEFAULT_PERSPECTIVE_STORAGE_KEY)).toBe(false);
  });
});
