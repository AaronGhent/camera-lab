// Feature: camera-system-improvements, Property 30: Debug panel localStorage round-trip
// Validates: Requirements 21.10

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';

// ---------------------------------------------------------------------------
// In-memory localStorage mock
// ---------------------------------------------------------------------------

function createLocalStorageMock(): Storage {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => (key in store ? store[key] : null),
    setItem: (key: string, value: string) => { store[key] = String(value); },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
    get length() { return Object.keys(store).length; },
    key: (index: number) => Object.keys(store)[index] ?? null,
  };
}

let mockStorage: Storage;

// ---------------------------------------------------------------------------
// localStorage persistence logic (extracted from DebugPanelCamera.ts)
// ---------------------------------------------------------------------------

const STORAGE_KEY = 'camera-debug-params';

function persistParams(params: Record<string, unknown>): void {
  mockStorage.setItem(STORAGE_KEY, JSON.stringify(params));
}

function loadPersistedParams(): Record<string, unknown> | null {
  try {
    const raw = mockStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // Ignore parse errors
  }
  return null;
}

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Generate parameter keys that resemble the debug panel's dotted naming convention */
const paramKeyArb = fc.oneof(
  fc.constantFrom(
    'framing.cameraDistance',
    'framing.pivotHeight',
    'framing.baseFov',
    'framing.fovOffset',
    'framing.distanceMin',
    'framing.distanceMax',
    'framing.shoulderSwapDuration',
    'rotation.yawFollowSpeed',
    'rotation.pitchFollowSpeed',
    'rotation.restingCameraPitch',
    'rotation.minPitch',
    'rotation.maxPitch',
    'rotation.rotationLagSpeed',
    'anticipation.anticipationStrength',
    'anticipation.anticipationInterpSpeed',
    'anticipation.anticipationFullSpeed',
    'speedEffects.minFov',
    'speedEffects.maxFov',
    'speedEffects.fovInterpSpeed',
    'shake.shakeMaxDisplacement',
    'collision.cameraCollisionRadius',
    'collision.minDistanceFromPivot',
    'collision.collisionRecoverySpeed',
    'dithering.ditherMinOpacity',
    'dithering.ditherSpeed',
    'dithering.ditherSweepRadius',
    'focus.autoClearDistance',
    'focus.hardLockRotationSpeed',
    'focus.transitionDuration',
    'firstPerson.headBobAmplitudeV',
    'firstPerson.headBobAmplitudeH',
    'firstPerson.headBobBaseFrequency',
    'vehicle.followDistance',
    'vehicle.heightOffset',
    'vehicle.fov',
    'spline.easeInDuration',
    'spline.easeOutDuration',
  ),
);

/** Generate finite numeric values that survive JSON round-trip (no NaN, no Infinity, no -0) */
const finiteNumberArb = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true })
  .filter((v) => !Object.is(v, -0));

/** Generate a random params object with 1-20 entries */
const paramsArb = fc
  .uniqueArray(paramKeyArb, { minLength: 1, maxLength: 20 })
  .chain((keys) =>
    fc.tuple(...keys.map(() => finiteNumberArb)).map((values) => {
      const params: Record<string, number> = {};
      for (let i = 0; i < keys.length; i++) {
        params[keys[i]] = values[i];
      }
      return params;
    }),
  );

// ---------------------------------------------------------------------------
// Property 30: Debug panel localStorage round-trip
// ---------------------------------------------------------------------------

describe('DebugPanelCamera — Property 30: Debug panel localStorage round-trip', () => {
  beforeEach(() => {
    mockStorage = createLocalStorageMock();
  });

  afterEach(() => {
    mockStorage.clear();
  });

  it('for any set of numeric parameter values, persist → load produces the same values', () => {
    fc.assert(
      fc.property(paramsArb, (params) => {
        // Persist
        persistParams(params);

        // Load
        const loaded = loadPersistedParams();

        // Must not be null
        expect(loaded).not.toBeNull();

        // All keys must be present with the same values
        const keys = Object.keys(params);
        for (const key of keys) {
          expect(loaded![key]).toBe(params[key]);
        }

        // No extra keys
        expect(Object.keys(loaded!).length).toBe(keys.length);
      }),
      { numRuns: 200 },
    );
  });

  it('round-trip preserves special finite values (zero, negative zero, small decimals)', () => {
    fc.assert(
      fc.property(
        fc.record({
          key: paramKeyArb,
          value: fc.oneof(
            fc.constant(0),
            fc.constant(-0),
            fc.double({ min: -1e-10, max: 1e-10, noNaN: true }),
            fc.double({ min: 1e5, max: 1e6, noNaN: true }),
            fc.double({ min: -1e6, max: -1e5, noNaN: true }),
          ),
        }),
        ({ key, value }) => {
          const params: Record<string, number> = { [key]: value };

          persistParams(params);
          const loaded = loadPersistedParams();

          expect(loaded).not.toBeNull();
          // JSON.stringify converts -0 to 0, so we compare with Object.is for that case
          if (Object.is(value, -0)) {
            // JSON round-trip converts -0 to 0 — this is expected JSON behavior
            expect(loaded![key]).toBe(0);
          } else {
            expect(loaded![key]).toBe(value);
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('loading from empty localStorage returns null', () => {
    const loaded = loadPersistedParams();
    expect(loaded).toBeNull();
  });

  it('overwriting persisted params replaces previous values completely', () => {
    fc.assert(
      fc.property(paramsArb, paramsArb, (first, second) => {
        persistParams(first);
        persistParams(second);

        const loaded = loadPersistedParams();
        expect(loaded).not.toBeNull();

        // Should match the second set, not the first
        const secondKeys = Object.keys(second);
        for (const key of secondKeys) {
          expect(loaded![key]).toBe(second[key]);
        }
        expect(Object.keys(loaded!).length).toBe(secondKeys.length);
      }),
      { numRuns: 100 },
    );
  });
});
