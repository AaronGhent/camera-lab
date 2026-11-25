/**
 * Unit tests for TransitionEngine (core location).
 *
 * Validates Requirements 7.1, 7.2, 7.3, 7.4
 */

import { describe, it, expect } from 'vitest';
import { TransitionEngine, ProfileTransitionEngine } from './TransitionEngine';
import { type CameraPreset } from './SettingsProfile';
import { type SettingsProfile } from './SettingsProfile';

// ---------------------------------------------------------------------------
// Test fixtures — CameraPreset
// ---------------------------------------------------------------------------

const FROM_PRESET: CameraPreset = {
  radius: 5,
  heightOffset: 2.0,
  horizontalOffset: 0,
  fov: 65,
  pitchMin: -60,
  pitchMax: 60,
  followSmoothing: 0.1,
};

const TO_PRESET: CameraPreset = {
  radius: 18,
  heightOffset: 4.0,
  horizontalOffset: 0,
  fov: 55,
  pitchMin: -60,
  pitchMax: 60,
  followSmoothing: 0.08,
};

/** All numeric fields on a CameraPreset. */
const PRESET_FIELDS: ReadonlyArray<keyof CameraPreset> = [
  'radius',
  'heightOffset',
  'horizontalOffset',
  'fov',
  'pitchMin',
  'pitchMax',
  'followSmoothing',
];

/** Smoothstep: 3t² − 2t³ */
function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Expected interpolated value at a given linear t (after smoothstep). */
function expectedValue(from: number, to: number, linearT: number): number {
  return from + (to - from) * smoothstep(linearT);
}

// ---------------------------------------------------------------------------
// start() — Requirement 7.1
// ---------------------------------------------------------------------------

describe('TransitionEngine (CameraPreset) - start()', () => {
  it('sets isActive to true after calling start()', () => {
    const engine = new TransitionEngine();
    expect(engine.isActive).toBe(false);
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    expect(engine.isActive).toBe(true);
  });

  it('current equals the from preset immediately after start() before any update()', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    const current = engine.current;
    for (const field of PRESET_FIELDS) {
      expect(current[field]).toBeCloseTo(FROM_PRESET[field], 10);
    }
  });

  it('isActive is false before start() is called', () => {
    const engine = new TransitionEngine();
    expect(engine.isActive).toBe(false);
  });

  it('can restart a transition by calling start() again', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    engine.update(0.4);
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    expect(engine.isActive).toBe(true);
    const current = engine.current;
    for (const field of PRESET_FIELDS) {
      expect(current[field]).toBeCloseTo(FROM_PRESET[field], 10);
    }
  });
});

// ---------------------------------------------------------------------------
// update() past full duration — Requirements 7.1, 7.3
// ---------------------------------------------------------------------------

describe('TransitionEngine (CameraPreset) - update() past full duration', () => {
  it('isActive becomes false after advancing past the full duration', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    engine.update(0.6);
    expect(engine.isActive).toBe(false);
  });

  it('current equals the target preset after advancing past the full duration', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    engine.update(0.6);
    const current = engine.current;
    for (const field of PRESET_FIELDS) {
      expect(current[field]).toBeCloseTo(TO_PRESET[field], 10);
    }
  });

  it('completing exactly at duration settles on the target preset', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0.5);
    engine.update(0.5);
    expect(engine.isActive).toBe(false);
    const current = engine.current;
    for (const field of PRESET_FIELDS) {
      expect(current[field]).toBeCloseTo(TO_PRESET[field], 10);
    }
  });
});

// ---------------------------------------------------------------------------
// Interpolation at t=0.5 — Requirement 7.2
// ---------------------------------------------------------------------------

describe('TransitionEngine (CameraPreset) - interpolation at t=0.5', () => {
  it('radius at t=0.5 matches smoothstep(0.5) interpolation', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    const result = engine.update(0.5);
    const expected = expectedValue(FROM_PRESET.radius, TO_PRESET.radius, 0.5);
    expect(result.radius).toBeCloseTo(expected, 5);
  });

  it('all fields at t=0.5 are between from and to values', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    const result = engine.update(0.5);
    for (const field of PRESET_FIELDS) {
      const lo = Math.min(FROM_PRESET[field], TO_PRESET[field]);
      const hi = Math.max(FROM_PRESET[field], TO_PRESET[field]);
      expect(result[field]).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(result[field]).toBeLessThanOrEqual(hi + 1e-9);
    }
  });
});

// ---------------------------------------------------------------------------
// interrupt() — Requirement 7.4
// ---------------------------------------------------------------------------

describe('TransitionEngine (CameraPreset) - interrupt()', () => {
  it('interrupt() mid-transition starts a new transition (isActive remains true)', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    engine.update(0.3);
    engine.interrupt(FROM_PRESET, 0.5);
    expect(engine.isActive).toBe(true);
  });

  it('interrupt() uses the current interpolated values as the new from', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    const midResult = engine.update(0.5);
    const midRadius = midResult.radius;

    const THIRD_PRESET: CameraPreset = {
      radius: 25,
      heightOffset: 3.5,
      horizontalOffset: 0,
      fov: 45,
      pitchMin: -30,
      pitchMax: 30,
      followSmoothing: 0.05,
    };
    engine.interrupt(THIRD_PRESET, 1.0);
    const afterInterrupt = engine.current;
    expect(afterInterrupt.radius).toBeCloseTo(midRadius, 5);
  });

  it('interrupt() completes correctly after the new duration', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 1.0);
    engine.update(0.5);

    const TARGET: CameraPreset = {
      radius: 3,
      heightOffset: 1.8,
      horizontalOffset: 0.75,
      fov: 50,
      pitchMin: -70,
      pitchMax: 70,
      followSmoothing: 0.12,
    };
    engine.interrupt(TARGET, 0.3);
    engine.update(0.3);
    expect(engine.isActive).toBe(false);
    const current = engine.current;
    for (const field of PRESET_FIELDS) {
      expect(current[field]).toBeCloseTo(TARGET[field], 5);
    }
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe('TransitionEngine (CameraPreset) - edge cases', () => {
  it('zero-duration transition settles immediately on first update()', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, 0);
    const result = engine.update(0.016);
    expect(engine.isActive).toBe(false);
    for (const field of PRESET_FIELDS) {
      expect(result[field]).toBeCloseTo(TO_PRESET[field], 5);
    }
  });

  it('negative duration is treated as zero (settles immediately)', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, TO_PRESET, -1);
    const result = engine.update(0.016);
    expect(engine.isActive).toBe(false);
    for (const field of PRESET_FIELDS) {
      expect(result[field]).toBeCloseTo(TO_PRESET[field], 5);
    }
  });

  it('transitioning between identical presets returns the same values throughout', () => {
    const engine = new TransitionEngine();
    engine.start(FROM_PRESET, FROM_PRESET, 1.0);
    const mid = engine.update(0.5);
    for (const field of PRESET_FIELDS) {
      expect(mid[field]).toBeCloseTo(FROM_PRESET[field], 5);
    }
  });
});


// ---------------------------------------------------------------------------
// ProfileTransitionEngine — SettingsProfile blending
// ---------------------------------------------------------------------------

/** Minimal valid SettingsProfile for testing. */
function makeTestProfile(overrides: Partial<{ name: string; baseFov: number; cameraDistance: number }>): SettingsProfile {
  return {
    name: overrides.name ?? 'test',
    framing: {
      cameraDistance: overrides.cameraDistance ?? 10,
      pivotHeight: 1.8,
      cameraOffset: { x: 0, y: 0, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 0,
      baseFov: overrides.baseFov ?? 60,
      shoulderSwapDuration: 0.3,
      distanceMin: 2,
      distanceMax: 20,
      framingBlendTime: 0.5,
    },
    rotation: {
      enableRotationLag: true,
      rotationLagSpeed: 10,
      enableYawFollow: true,
      yawFollowSpeed: 3,
      yawFollowDiagonalStrength: 0.5,
      yawFollowTimeThreshold: 0.5,
      yawFollowAngleThreshold: 10,
      yawFollowMinSpeedThreshold: 0.5,
      resetYawFollowOnForwardBackward: false,
      enablePitchFollow: true,
      restingCameraPitch: -15,
      pitchFollowSpeed: 2,
      pitchFollowTimeThreshold: 0.5,
      pitchFollowAngleThreshold: 5,
      pitchFollowMinSpeedThreshold: 1,
      enableVerticalPitchSupport: true,
      maxVerticalPitchUpOffset: 20,
      maxVerticalPitchDownOffset: 30,
      maxFallingPitchOffset: 15,
      enableCeilingAnticipation: false,
      ceilingUpCheckDistance: 3,
      ceilingForwardCheckDistance: 2,
      maxCeilingPitchOffset: 20,
      enablePitchConstraints: true,
      minPitch: -60,
      maxPitch: 60,
      pitchConstraintTolerance: 5,
      pitchConstraintsBlendTime: 0.3,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.3,
    },
    anticipation: {
      enableMovementAnticipation: true,
      anticipationStrength: 1,
      anticipationInterpSpeed: 5,
      lateralOnly: false,
      lookInputDelay: 0.2,
      anticipationFullSpeed: 8,
      activationInterpSpeed: 3,
    },
    focus: {
      focusMode: 'hard',
      autoClearByDistance: true,
      autoClearDistance: 30,
      autoClearByVisibility: true,
      autoClearVisibilityDelay: 2,
      hardLockRotationSpeed: 5,
      softYawLimit: 45,
      softPitchLimit: 30,
      softReturnSpeed: 2,
      enableHardYawLimit: false,
      enableHardPitchLimit: false,
      hardYawLimit: 90,
      hardPitchLimit: 60,
      transitionDuration: 0.3,
    },
    speedEffects: {
      speedModifierMinSpeed: 5,
      speedModifierMaxSpeed: 20,
      modifyCameraDistance: true,
      minCameraDistance: 8,
      maxCameraDistance: 15,
      cameraDistanceInterpSpeed: 3,
      modifyFov: true,
      minFov: 60,
      maxFov: 75,
      fovInterpSpeed: 4,
    },
    pitchEffects: {
      enablePitchDistanceModifier: true,
      pitchDistanceDownPercent: 0.2,
      pitchDistanceUpPercent: -0.1,
      enablePitchFovModifier: false,
      pitchFovDownPercent: 0,
      pitchFovUpPercent: 0,
    },
    shake: {
      shakeMaxDisplacement: 0.5,
      enableIdleShake: true,
      idleShakeScale: 0.02,
      idleShakeAmplitude: 0.01,
      idleShakeFrequency: 0.5,
      enableMovementShake: true,
      movementShakeMinSpeed: 2,
      movementShakeMaxSpeed: 10,
      movementShakeMinScale: 0.01,
      movementShakeMaxScale: 0.05,
      movementShakeInterpSpeed: 5,
    },
    collision: {
      enableCameraCollision: true,
      cameraCollisionRadius: 0.3,
      minDistanceFromPivot: 1,
      collisionCompressionSpeed: 10,
      collisionDistanceSmoothingSpeed: 5,
      collisionRecoverySpeed: 3,
      enablePredictiveAvoidance: true,
      feelerYawOffset: 15,
      feelerPairs: 2,
      feelerProbeRadius: 0.2,
      ignoreCharacters: true,
      ignoreCollisionTags: [],
    },
    dithering: {
      enableDithering: true,
      ditherOwner: true,
      ditherTags: [],
      ditherMinOpacity: 0.2,
      ditherSpeed: 5,
      ditherSweepRadius: 0.5,
      ditherOverlapRadius: 1,
    },
    animations: {
      defaultBlendInDuration: 0.2,
      defaultBlendOutDuration: 0.3,
      maxSimultaneousAnimations: 4,
    },
    spline: {
      easeInDuration: 0.5,
      easeOutDuration: 0.5,
      tetheredMinDistanceFromOwner: 3,
      enableTetheredRotationSoftLock: false,
      tetheredRotationYawLimit: 45,
      tetheredRotationPitchLimit: 30,
      tetheredRotationReturnSpeed: 2,
      tetheredRotationFollowSpeed: 3,
    },
    firstPerson: {
      headBobAmplitudeV: 0.03,
      headBobAmplitudeH: 0.015,
      headBobBaseFrequency: 2,
      headBobSprintMultiplier: 1.5,
      headBobDecayDuration: 0.3,
      viewmodelOffsetX: 0.2,
      viewmodelOffsetY: -0.1,
      viewmodelOffsetZ: 0.4,
      viewmodelBobLagFactor: 0.7,
    },
    vehicle: {
      followDistance: 12,
      heightOffset: 4,
      fov: 70,
      followSmoothing: 0.08,
      pitchMin: -30,
      pitchMax: 45,
    },
  };
}

describe('ProfileTransitionEngine (SettingsProfile)', () => {
  const FROM_PROFILE = makeTestProfile({ name: 'exploration', baseFov: 60, cameraDistance: 10 });
  const TO_PROFILE = makeTestProfile({ name: 'combat', baseFov: 50, cameraDistance: 7 });

  it('sets isActive to true after calling start()', () => {
    const engine = new ProfileTransitionEngine();
    expect(engine.isActive).toBe(false);
    engine.start(FROM_PROFILE, TO_PROFILE, 0.5);
    expect(engine.isActive).toBe(true);
  });

  it('current equals the from profile immediately after start()', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 0.5);
    const current = engine.current;
    expect(current.framing.baseFov).toBeCloseTo(60, 5);
    expect(current.framing.cameraDistance).toBeCloseTo(10, 5);
  });

  it('settles on the target profile after full duration', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 0.5);
    engine.update(0.6);
    expect(engine.isActive).toBe(false);
    const current = engine.current;
    expect(current.framing.baseFov).toBeCloseTo(50, 5);
    expect(current.framing.cameraDistance).toBeCloseTo(7, 5);
  });

  it('interpolates numeric fields at midpoint using smoothstep', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 1.0);
    const result = engine.update(0.5);
    // smoothstep(0.5) = 0.5, so midpoint should be average
    const expectedFov = 60 + (50 - 60) * 0.5; // 55
    expect(result.framing.baseFov).toBeCloseTo(expectedFov, 5);
  });

  it('uses blendProfiles for non-numeric fields (name switches at weight >= 0.5)', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 1.0);

    // At t=0.25, smoothstep(0.25) ≈ 0.15625 < 0.5 → name from 'a'
    const early = engine.update(0.25);
    expect(early.name).toBe('exploration');

    // Reset and go past midpoint
    const engine2 = new ProfileTransitionEngine();
    engine2.start(FROM_PROFILE, TO_PROFILE, 1.0);
    const late = engine2.update(0.9); // smoothstep(0.9) ≈ 0.972 >= 0.5
    expect(late.name).toBe('combat');
  });

  it('interrupt() uses current interpolated values as new from', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 1.0);
    const mid = engine.update(0.5);
    const midFov = mid.framing.baseFov;

    const THIRD_PROFILE = makeTestProfile({ name: 'cinematic', baseFov: 40, cameraDistance: 20 });
    engine.interrupt(THIRD_PROFILE, 1.0);
    const afterInterrupt = engine.current;
    expect(afterInterrupt.framing.baseFov).toBeCloseTo(midFov, 5);
  });

  it('interrupt() completes correctly after the new duration', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 1.0);
    engine.update(0.5);

    const TARGET = makeTestProfile({ name: 'vehicle', baseFov: 70, cameraDistance: 12 });
    engine.interrupt(TARGET, 0.3);
    engine.update(0.3);
    expect(engine.isActive).toBe(false);
    expect(engine.current.framing.baseFov).toBeCloseTo(70, 5);
    expect(engine.current.framing.cameraDistance).toBeCloseTo(12, 5);
  });

  it('zero-duration transition settles immediately', () => {
    const engine = new ProfileTransitionEngine();
    engine.start(FROM_PROFILE, TO_PROFILE, 0);
    engine.update(0.016);
    expect(engine.isActive).toBe(false);
    expect(engine.current.framing.baseFov).toBeCloseTo(50, 5);
  });
});
