// Feature: camera-system-improvements
// Property 25: SettingsProfile serialization round-trip
// Property 26: SettingsProfile validation rejects invalid profiles
// Property 27: Profile blending is linear interpolation
// **Validates: Requirements 19.2, 19.5, 19.6**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  validateProfile,
  serializeProfile,
  parseProfile,
  blendProfiles,
  DEFAULT_PROFILES,
  type SettingsProfile,
} from './SettingsProfile';

// ─── Generators ──────────────────────────────────────────────────────────────

/** Generate a finite number within a reasonable range for camera parameters. */
const finiteNum = fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true });

/** Generate a positive finite number. */
const positiveNum = fc.double({ min: 0.01, max: 1000, noNaN: true, noDefaultInfinity: true });

/** Generate a Vector3Like with finite components. */
const vector3Arb = fc.record({
  x: finiteNum,
  y: finiteNum,
  z: finiteNum,
});

/** Generate a valid SettingsProfile with all required fields. */
const settingsProfileArb: fc.Arbitrary<SettingsProfile> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 20 }),

  framing: fc.record({
    cameraDistance: positiveNum,
    pivotHeight: finiteNum,
    cameraOffset: vector3Arb,
    pivotOffset: vector3Arb,
    fovOffset: finiteNum,
    baseFov: positiveNum,
    shoulderSwapDuration: positiveNum,
    distanceMin: positiveNum,
    distanceMax: positiveNum,
    framingBlendTime: positiveNum,
  }),

  rotation: fc.record({
    enableRotationLag: fc.boolean(),
    rotationLagSpeed: positiveNum,
    enableYawFollow: fc.boolean(),
    yawFollowSpeed: positiveNum,
    yawFollowDiagonalStrength: finiteNum,
    yawFollowTimeThreshold: positiveNum,
    yawFollowAngleThreshold: positiveNum,
    yawFollowMinSpeedThreshold: positiveNum,
    resetYawFollowOnForwardBackward: fc.boolean(),
    enablePitchFollow: fc.boolean(),
    restingCameraPitch: finiteNum,
    pitchFollowSpeed: positiveNum,
    pitchFollowTimeThreshold: positiveNum,
    pitchFollowAngleThreshold: positiveNum,
    pitchFollowMinSpeedThreshold: positiveNum,
    enableVerticalPitchSupport: fc.boolean(),
    maxVerticalPitchUpOffset: finiteNum,
    maxVerticalPitchDownOffset: finiteNum,
    maxFallingPitchOffset: finiteNum,
    enableCeilingAnticipation: fc.boolean(),
    ceilingUpCheckDistance: positiveNum,
    ceilingForwardCheckDistance: positiveNum,
    maxCeilingPitchOffset: finiteNum,
    enablePitchConstraints: fc.boolean(),
    minPitch: finiteNum,
    maxPitch: finiteNum,
    pitchConstraintTolerance: positiveNum,
    pitchConstraintsBlendTime: positiveNum,
    enableYawConstraints: fc.boolean(),
    minYaw: finiteNum,
    maxYaw: finiteNum,
    yawConstraintTolerance: positiveNum,
    yawConstraintsBlendTime: positiveNum,
  }),

  anticipation: fc.record({
    enableMovementAnticipation: fc.boolean(),
    anticipationStrength: positiveNum,
    anticipationInterpSpeed: positiveNum,
    lateralOnly: fc.boolean(),
    lookInputDelay: positiveNum,
    anticipationFullSpeed: positiveNum,
    activationInterpSpeed: positiveNum,
  }),

  focus: fc.record({
    focusMode: fc.constantFrom('hard' as const, 'soft' as const),
    autoClearByDistance: fc.boolean(),
    autoClearDistance: positiveNum,
    autoClearByVisibility: fc.boolean(),
    autoClearVisibilityDelay: positiveNum,
    hardLockRotationSpeed: positiveNum,
    softYawLimit: positiveNum,
    softPitchLimit: positiveNum,
    softReturnSpeed: positiveNum,
    enableHardYawLimit: fc.boolean(),
    enableHardPitchLimit: fc.boolean(),
    hardYawLimit: positiveNum,
    hardPitchLimit: positiveNum,
    transitionDuration: positiveNum,
  }),

  speedEffects: fc.record({
    speedModifierMinSpeed: positiveNum,
    speedModifierMaxSpeed: positiveNum,
    modifyCameraDistance: fc.boolean(),
    minCameraDistance: finiteNum,
    maxCameraDistance: finiteNum,
    cameraDistanceInterpSpeed: positiveNum,
    modifyFov: fc.boolean(),
    minFov: finiteNum,
    maxFov: finiteNum,
    fovInterpSpeed: positiveNum,
  }),

  pitchEffects: fc.record({
    enablePitchDistanceModifier: fc.boolean(),
    pitchDistanceDownPercent: finiteNum,
    pitchDistanceUpPercent: finiteNum,
    enablePitchFovModifier: fc.boolean(),
    pitchFovDownPercent: finiteNum,
    pitchFovUpPercent: finiteNum,
  }),

  shake: fc.record({
    shakeMaxDisplacement: positiveNum,
    enableIdleShake: fc.boolean(),
    idleShakeScale: positiveNum,
    idleShakeAmplitude: positiveNum,
    idleShakeFrequency: positiveNum,
    enableMovementShake: fc.boolean(),
    movementShakeMinSpeed: positiveNum,
    movementShakeMaxSpeed: positiveNum,
    movementShakeMinScale: positiveNum,
    movementShakeMaxScale: positiveNum,
    movementShakeInterpSpeed: positiveNum,
  }),

  collision: fc.record({
    enableCameraCollision: fc.boolean(),
    cameraCollisionRadius: positiveNum,
    minDistanceFromPivot: positiveNum,
    collisionCompressionSpeed: positiveNum,
    collisionDistanceSmoothingSpeed: positiveNum,
    collisionRecoverySpeed: positiveNum,
    enablePredictiveAvoidance: fc.boolean(),
    feelerYawOffset: positiveNum,
    feelerPairs: positiveNum,
    feelerProbeRadius: positiveNum,
    ignoreCharacters: fc.boolean(),
    ignoreCollisionTags: fc.array(fc.string({ minLength: 1, maxLength: 10 }), { maxLength: 3 }),
  }),

  dithering: fc.record({
    enableDithering: fc.boolean(),
    ditherOwner: fc.boolean(),
    ditherTags: fc.array(fc.string({ minLength: 1, maxLength: 10 }), { maxLength: 3 }),
    ditherMinOpacity: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
    ditherSpeed: positiveNum,
    ditherSweepRadius: positiveNum,
    ditherOverlapRadius: positiveNum,
  }),

  animations: fc.record({
    defaultBlendInDuration: positiveNum,
    defaultBlendOutDuration: positiveNum,
    maxSimultaneousAnimations: positiveNum,
  }),

  spline: fc.record({
    easeInDuration: positiveNum,
    easeOutDuration: positiveNum,
    tetheredMinDistanceFromOwner: positiveNum,
    enableTetheredRotationSoftLock: fc.boolean(),
    tetheredRotationYawLimit: positiveNum,
    tetheredRotationPitchLimit: positiveNum,
    tetheredRotationReturnSpeed: positiveNum,
    tetheredRotationFollowSpeed: positiveNum,
  }),

  firstPerson: fc.record({
    headBobAmplitudeV: positiveNum,
    headBobAmplitudeH: positiveNum,
    headBobBaseFrequency: positiveNum,
    headBobSprintMultiplier: positiveNum,
    headBobDecayDuration: positiveNum,
    viewmodelOffsetX: finiteNum,
    viewmodelOffsetY: finiteNum,
    viewmodelOffsetZ: finiteNum,
    viewmodelBobLagFactor: fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
  }),

  vehicle: fc.record({
    followDistance: positiveNum,
    heightOffset: finiteNum,
    fov: positiveNum,
    followSmoothing: fc.double({ min: 0.001, max: 1, noNaN: true, noDefaultInfinity: true }),
    pitchMin: finiteNum,
    pitchMax: finiteNum,
  }),

  bodyMount: fc.record({
    enabled: fc.boolean(),
    naturalFrequencyHz: fc.double({ min: 0.5, max: 6, noNaN: true, noDefaultInfinity: true }),
    dampingRatio: fc.double({ min: 0, max: 2, noNaN: true, noDefaultInfinity: true }),
    lagGain: fc.double({ min: 0, max: 0.05, noNaN: true, noDefaultInfinity: true }),
    swayGain: fc.double({ min: 0, max: 0.05, noNaN: true, noDefaultInfinity: true }),
    noiseAmplitude: fc.double({ min: 0, max: 0.05, noNaN: true, noDefaultInfinity: true }),
    reseatStrength: fc.double({ min: 0, max: 0.2, noNaN: true, noDefaultInfinity: true }),
    speedChangeThreshold: fc.double({ min: 0.5, max: 30, noNaN: true, noDefaultInfinity: true }),
  }),
});

/** Weight in [0, 1] for blending. */
const weightArb = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });

// ─── Helper: collect all numeric fields from a profile ───────────────────────

interface NumericField {
  path: string;
  value: number;
}

function collectNumericFields(profile: SettingsProfile, prefix = ''): NumericField[] {
  const fields: NumericField[] = [];

  function walk(obj: unknown, path: string) {
    if (obj === null || obj === undefined) return;
    if (typeof obj === 'number') {
      fields.push({ path, value: obj });
    } else if (typeof obj === 'object' && !Array.isArray(obj)) {
      for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
        walk(val, path ? `${path}.${key}` : key);
      }
    }
  }

  walk(profile, prefix);
  return fields;
}

function getNestedValue(obj: unknown, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('SettingsProfile Property Tests', () => {
  describe('Property 25: SettingsProfile serialization round-trip', () => {
    it('serializing then parsing produces an equivalent object', () => {
      fc.assert(
        fc.property(settingsProfileArb, (profile) => {
          const serialized = serializeProfile(profile);
          const result = parseProfile(serialized);

          // parseProfile should succeed (not return an Error)
          expect(result).not.toBeInstanceOf(Error);

          const parsed = result as SettingsProfile;

          // All fields should match
          expect(parsed.name).toBe(profile.name);

          // Compare numeric fields with tolerance for floating point
          const originalFields = collectNumericFields(profile);
          for (const field of originalFields) {
            const parsedValue = getNestedValue(parsed, field.path);
            expect(typeof parsedValue).toBe('number');
            expect(Math.abs((parsedValue as number) - field.value)).toBeLessThan(1e-10);
          }

          // Validate the parsed profile passes validation
          expect(validateProfile(parsed)).toBeNull();
        }),
        { numRuns: 50 },
      );
    });

    it('round-trips DEFAULT_PROFILES correctly', () => {
      for (const [key, profile] of Object.entries(DEFAULT_PROFILES)) {
        const serialized = serializeProfile(profile);
        const result = parseProfile(serialized);
        expect(result).not.toBeInstanceOf(Error);

        const parsed = result as SettingsProfile;
        expect(parsed.name).toBe(key);
        expect(validateProfile(parsed)).toBeNull();
      }
    });
  });

  describe('Property 26: SettingsProfile validation rejects invalid profiles', () => {
    it('rejects profiles with NaN in numeric fields', () => {
      fc.assert(
        fc.property(settingsProfileArb, (profile) => {
          // Pick a numeric field and set it to NaN
          const numericFields = collectNumericFields(profile);
          if (numericFields.length === 0) return; // skip if no numeric fields

          // Corrupt a random numeric field with NaN
          const targetField = numericFields[0];
          const corrupted = JSON.parse(JSON.stringify(profile));
          setNestedValue(corrupted, targetField.path, NaN);

          const error = validateProfile(corrupted);
          expect(error).not.toBeNull();
          expect(typeof error).toBe('string');
        }),
        { numRuns: 50 },
      );
    });

    it('rejects profiles with Infinity in numeric fields', () => {
      fc.assert(
        fc.property(settingsProfileArb, (profile) => {
          const numericFields = collectNumericFields(profile);
          if (numericFields.length === 0) return;

          const corrupted = JSON.parse(JSON.stringify(profile));
          setNestedValue(corrupted, numericFields[0].path, Infinity);

          const error = validateProfile(corrupted);
          expect(error).not.toBeNull();
          expect(typeof error).toBe('string');
        }),
        { numRuns: 50 },
      );
    });

    it('rejects profiles with -Infinity in numeric fields', () => {
      fc.assert(
        fc.property(settingsProfileArb, (profile) => {
          const numericFields = collectNumericFields(profile);
          if (numericFields.length === 0) return;

          const corrupted = JSON.parse(JSON.stringify(profile));
          setNestedValue(corrupted, numericFields[0].path, -Infinity);

          const error = validateProfile(corrupted);
          expect(error).not.toBeNull();
          expect(typeof error).toBe('string');
        }),
        { numRuns: 50 },
      );
    });

    it('rejects profiles with missing required group', () => {
      const requiredGroups = [
        'framing', 'rotation', 'anticipation', 'focus',
        'speedEffects', 'pitchEffects', 'shake', 'collision',
        'dithering', 'animations', 'spline', 'firstPerson', 'vehicle', 'bodyMount',
      ];

      fc.assert(
        fc.property(
          settingsProfileArb,
          fc.constantFrom(...requiredGroups),
          (profile, groupToRemove) => {
            const corrupted = JSON.parse(JSON.stringify(profile));
            delete corrupted[groupToRemove];

            const error = validateProfile(corrupted);
            expect(error).not.toBeNull();
            expect(typeof error).toBe('string');
          },
        ),
        { numRuns: 50 },
      );
    });
  });

  describe('Property 27: Profile blending is linear interpolation', () => {
    it('numeric fields are linearly interpolated: result = a + (b - a) * t', () => {
      fc.assert(
        fc.property(settingsProfileArb, settingsProfileArb, weightArb, (a, b, t) => {
          const blended = blendProfiles(a, b, t);

          // Collect numeric fields from both profiles and verify interpolation
          const aFields = collectNumericFields(a);

          for (const field of aFields) {
            const aVal = field.value;
            const bVal = getNestedValue(b, field.path) as number;
            const blendedVal = getNestedValue(blended, field.path) as number;

            if (typeof bVal !== 'number' || typeof blendedVal !== 'number') continue;

            const expected = aVal + (bVal - aVal) * t;
            expect(
              Math.abs(blendedVal - expected),
            ).toBeLessThan(1e-10);
          }
        }),
        { numRuns: 50 },
      );
    });

    it('at weight=0 the result equals profile a numeric values', () => {
      fc.assert(
        fc.property(settingsProfileArb, settingsProfileArb, (a, b) => {
          const blended = blendProfiles(a, b, 0);

          const aFields = collectNumericFields(a);
          for (const field of aFields) {
            const blendedVal = getNestedValue(blended, field.path) as number;
            if (typeof blendedVal !== 'number') continue;

            expect(Math.abs(blendedVal - field.value)).toBeLessThan(1e-10);
          }
        }),
        { numRuns: 30 },
      );
    });

    it('at weight=1 the result equals profile b numeric values', () => {
      fc.assert(
        fc.property(settingsProfileArb, settingsProfileArb, (a, b) => {
          const blended = blendProfiles(a, b, 1);

          const bFields = collectNumericFields(b);
          for (const field of bFields) {
            const blendedVal = getNestedValue(blended, field.path) as number;
            if (typeof blendedVal !== 'number') continue;

            expect(Math.abs(blendedVal - field.value)).toBeLessThan(1e-10);
          }
        }),
        { numRuns: 30 },
      );
    });

    it('blended profile passes validation', () => {
      fc.assert(
        fc.property(settingsProfileArb, settingsProfileArb, weightArb, (a, b, t) => {
          const blended = blendProfiles(a, b, t);
          expect(validateProfile(blended)).toBeNull();
        }),
        { numRuns: 30 },
      );
    });
  });
});

// ─── Utility ─────────────────────────────────────────────────────────────────

function setNestedValue(obj: unknown, path: string, value: unknown): void {
  const parts = path.split('.');
  let current: unknown = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (current === null || current === undefined || typeof current !== 'object') return;
    current = (current as Record<string, unknown>)[parts[i]];
  }
  if (current !== null && current !== undefined && typeof current === 'object') {
    (current as Record<string, unknown>)[parts[parts.length - 1]] = value;
  }
}
