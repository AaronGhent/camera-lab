// PerspectivePreferenceStore unit tests
// **Validates: Requirements 3.3, 3.5**

import { afterEach, describe, expect, it } from 'vitest';
import { CameraMode } from './core/types';
import { PerspectivePreferenceStore } from './PerspectivePreferenceStore';

const originalLocalStorage = globalThis.localStorage;

function installLocalStorage(overrides: Pick<Storage, 'getItem' | 'setItem'>): void {
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    ...overrides,
  } as Storage;
}

afterEach(() => {
  (globalThis as unknown as { localStorage: Storage }).localStorage = originalLocalStorage;
});

describe('PerspectivePreferenceStore error tolerance', () => {
  it('returns null instead of throwing when localStorage.getItem throws', () => {
    installLocalStorage({
      getItem: () => {
        throw new Error('storage unavailable');
      },
      setItem: () => {},
    });

    const store = new PerspectivePreferenceStore();

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it('returns null instead of throwing for malformed JSON', () => {
    installLocalStorage({
      getItem: () => '{not-json',
      setItem: () => {},
    });

    const store = new PerspectivePreferenceStore();

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it.each([
    JSON.stringify(CameraMode.Aim),
    JSON.stringify('unsupported-perspective'),
    JSON.stringify({ perspective: CameraMode.ThirdPerson }),
    JSON.stringify(null),
  ])('returns null instead of throwing for invalid stored value %s', (storedValue) => {
    installLocalStorage({
      getItem: () => storedValue,
      setItem: () => {},
    });

    const store = new PerspectivePreferenceStore();

    expect(() => store.load()).not.toThrow();
    expect(store.load()).toBeNull();
  });

  it('swallows errors when localStorage.setItem throws', () => {
    installLocalStorage({
      getItem: () => null,
      setItem: () => {
        throw new Error('quota exceeded');
      },
    });

    const store = new PerspectivePreferenceStore();

    expect(() => store.save(CameraMode.Isometric)).not.toThrow();
  });
});
