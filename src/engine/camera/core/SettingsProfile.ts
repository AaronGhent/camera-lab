/**
 * SettingsProfile: complete camera configuration profile.
 *
 * Extends the existing CameraPreset concept with parameters for all subsystems.
 * Parameter naming follows PloxTools conventions where applicable.
 *
 * Satisfies Requirements 19.1, 19.2, 19.5, 19.6
 */

import type { Vector3Like } from './types';

// ─── Legacy CameraPreset Interface (kept for TransitionEngine compatibility) ─

/** Simple numeric camera preset, used by the legacy TransitionEngine. */
export interface CameraPreset {
  radius: number;
  heightOffset: number;
  horizontalOffset: number;
  fov: number;
  pitchMin: number;
  pitchMax: number;
  followSmoothing: number;
}

// ─── SettingsProfile Interface ───────────────────────────────────────────────

/**
 * A named bundle of camera settings: framing, rotation, collision, speed effects, shake and
 * dithering. `DEFAULT_PROFILES` holds the built-in profiles. Register your own with
 * `registerProfile(name, profile)`, then layer it with `pushProfile(name, priority, duration)`.
 */
export interface SettingsProfile {
  name: string;

  framing: {
    cameraDistance: number;
    pivotHeight: number;
    cameraOffset: Vector3Like;
    pivotOffset: Vector3Like;
    fovOffset: number;
    baseFov: number;
    shoulderSwapDuration: number;
    distanceMin: number;
    distanceMax: number;
    framingBlendTime: number;
  };

  rotation: {
    enableRotationLag: boolean;
    rotationLagSpeed: number;
    enableYawFollow: boolean;
    yawFollowSpeed: number;
    yawFollowDiagonalStrength: number;
    yawFollowTimeThreshold: number;
    yawFollowAngleThreshold: number;
    yawFollowMinSpeedThreshold: number;
    resetYawFollowOnForwardBackward: boolean;
    enablePitchFollow: boolean;
    restingCameraPitch: number;
    pitchFollowSpeed: number;
    pitchFollowTimeThreshold: number;
    pitchFollowAngleThreshold: number;
    pitchFollowMinSpeedThreshold: number;
    enableVerticalPitchSupport: boolean;
    maxVerticalPitchUpOffset: number;
    maxVerticalPitchDownOffset: number;
    maxFallingPitchOffset: number;
    enableCeilingAnticipation: boolean;
    ceilingUpCheckDistance: number;
    ceilingForwardCheckDistance: number;
    maxCeilingPitchOffset: number;
    enablePitchConstraints: boolean;
    minPitch: number;
    maxPitch: number;
    pitchConstraintTolerance: number;
    pitchConstraintsBlendTime: number;
    enableYawConstraints: boolean;
    minYaw: number;
    maxYaw: number;
    yawConstraintTolerance: number;
    yawConstraintsBlendTime: number;
  };

  anticipation: {
    enableMovementAnticipation: boolean;
    anticipationStrength: number;
    anticipationInterpSpeed: number;
    lateralOnly: boolean;
    lookInputDelay: number;
    anticipationFullSpeed: number;
    activationInterpSpeed: number;
  };

  focus: {
    focusMode: 'hard' | 'soft';
    autoClearByDistance: boolean;
    autoClearDistance: number;
    autoClearByVisibility: boolean;
    autoClearVisibilityDelay: number;
    hardLockRotationSpeed: number;
    softYawLimit: number;
    softPitchLimit: number;
    softReturnSpeed: number;
    enableHardYawLimit: boolean;
    enableHardPitchLimit: boolean;
    hardYawLimit: number;
    hardPitchLimit: number;
    transitionDuration: number;
  };

  speedEffects: {
    speedModifierMinSpeed: number;
    speedModifierMaxSpeed: number;
    modifyCameraDistance: boolean;
    minCameraDistance: number;
    maxCameraDistance: number;
    cameraDistanceInterpSpeed: number;
    modifyFov: boolean;
    minFov: number;
    maxFov: number;
    fovInterpSpeed: number;
  };

  pitchEffects: {
    enablePitchDistanceModifier: boolean;
    pitchDistanceDownPercent: number;
    pitchDistanceUpPercent: number;
    enablePitchFovModifier: boolean;
    pitchFovDownPercent: number;
    pitchFovUpPercent: number;
  };

  shake: {
    shakeMaxDisplacement: number;
    enableIdleShake: boolean;
    idleShakeScale: number;
    idleShakeAmplitude: number;
    idleShakeFrequency: number;
    enableMovementShake: boolean;
    movementShakeMinSpeed: number;
    movementShakeMaxSpeed: number;
    movementShakeMinScale: number;
    movementShakeMaxScale: number;
    movementShakeInterpSpeed: number;
  };

  collision: {
    enableCameraCollision: boolean;
    cameraCollisionRadius: number;
    minDistanceFromPivot: number;
    collisionCompressionSpeed: number;
    collisionDistanceSmoothingSpeed: number;
    collisionRecoverySpeed: number;
    enablePredictiveAvoidance: boolean;
    feelerYawOffset: number;
    feelerPairs: number;
    feelerProbeRadius: number;
    ignoreCharacters: boolean;
    ignoreCollisionTags: string[];
  };

  dithering: {
    enableDithering: boolean;
    ditherOwner: boolean;
    ditherTags: string[];
    ditherMinOpacity: number;
    ditherSpeed: number;
    ditherSweepRadius: number;
    ditherOverlapRadius: number;
  };

  animations: {
    defaultBlendInDuration: number;
    defaultBlendOutDuration: number;
    maxSimultaneousAnimations: number;
  };

  spline: {
    easeInDuration: number;
    easeOutDuration: number;
    tetheredMinDistanceFromOwner: number;
    enableTetheredRotationSoftLock: boolean;
    tetheredRotationYawLimit: number;
    tetheredRotationPitchLimit: number;
    tetheredRotationReturnSpeed: number;
    tetheredRotationFollowSpeed: number;
  };

  firstPerson: {
    headBobAmplitudeV: number;
    headBobAmplitudeH: number;
    headBobBaseFrequency: number;
    headBobSprintMultiplier: number;
    headBobDecayDuration: number;
    viewmodelOffsetX: number;
    viewmodelOffsetY: number;
    viewmodelOffsetZ: number;
    viewmodelBobLagFactor: number;
  };

  bodyMount: BodyMountSettings;
  vehicle: {
    followDistance: number;
    heightOffset: number;
    fov: number;
    followSmoothing: number;
    pitchMin: number;
    pitchMax: number;
  };
}


// ─── Validation ──────────────────────────────────────────────────────────────

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isVector3Like(value: unknown): value is Vector3Like {
  if (value === null || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return isFiniteNumber(v.x) && isFiniteNumber(v.y) && isFiniteNumber(v.z);
}

/**
 * Validate a SettingsProfile object.
 *
 * @returns A descriptive error string if any field is invalid, or `null` if valid.
 */
export function validateProfile(profile: SettingsProfile): string | null {
  if (typeof profile.name !== 'string') {
    return 'Field "name" must be a string';
  }

  // Framing
  const f = profile.framing;
  if (!f || typeof f !== 'object') return 'Missing "framing" group';
  for (const key of ['cameraDistance', 'pivotHeight', 'fovOffset', 'baseFov', 'shoulderSwapDuration', 'distanceMin', 'distanceMax', 'framingBlendTime'] as const) {
    if (!isFiniteNumber(f[key])) return `framing.${key} must be a finite number`;
  }
  if (!isVector3Like(f.cameraOffset)) return 'framing.cameraOffset must be a Vector3Like with finite x/y/z';
  if (!isVector3Like(f.pivotOffset)) return 'framing.pivotOffset must be a Vector3Like with finite x/y/z';

  // Rotation
  const r = profile.rotation;
  if (!r || typeof r !== 'object') return 'Missing "rotation" group';
  for (const key of [
    'rotationLagSpeed', 'yawFollowSpeed', 'yawFollowDiagonalStrength',
    'yawFollowTimeThreshold', 'yawFollowAngleThreshold', 'yawFollowMinSpeedThreshold',
    'restingCameraPitch', 'pitchFollowSpeed', 'pitchFollowTimeThreshold',
    'pitchFollowAngleThreshold', 'pitchFollowMinSpeedThreshold',
    'maxVerticalPitchUpOffset', 'maxVerticalPitchDownOffset', 'maxFallingPitchOffset',
    'ceilingUpCheckDistance', 'ceilingForwardCheckDistance', 'maxCeilingPitchOffset',
    'minPitch', 'maxPitch', 'pitchConstraintTolerance', 'pitchConstraintsBlendTime',
    'minYaw', 'maxYaw', 'yawConstraintTolerance', 'yawConstraintsBlendTime',
  ] as const) {
    if (!isFiniteNumber(r[key])) return `rotation.${key} must be a finite number`;
  }
  for (const key of [
    'enableRotationLag', 'enableYawFollow', 'resetYawFollowOnForwardBackward',
    'enablePitchFollow', 'enableVerticalPitchSupport', 'enableCeilingAnticipation',
    'enablePitchConstraints', 'enableYawConstraints',
  ] as const) {
    if (!isBoolean(r[key])) return `rotation.${key} must be a boolean`;
  }

  // Anticipation
  const a = profile.anticipation;
  if (!a || typeof a !== 'object') return 'Missing "anticipation" group';
  for (const key of ['anticipationStrength', 'anticipationInterpSpeed', 'lookInputDelay', 'anticipationFullSpeed', 'activationInterpSpeed'] as const) {
    if (!isFiniteNumber(a[key])) return `anticipation.${key} must be a finite number`;
  }
  if (!isBoolean(a.enableMovementAnticipation)) return 'anticipation.enableMovementAnticipation must be a boolean';
  if (!isBoolean(a.lateralOnly)) return 'anticipation.lateralOnly must be a boolean';

  // Focus
  const fo = profile.focus;
  if (!fo || typeof fo !== 'object') return 'Missing "focus" group';
  if (fo.focusMode !== 'hard' && fo.focusMode !== 'soft') return 'focus.focusMode must be "hard" or "soft"';
  for (const key of [
    'autoClearDistance', 'autoClearVisibilityDelay', 'hardLockRotationSpeed',
    'softYawLimit', 'softPitchLimit', 'softReturnSpeed',
    'hardYawLimit', 'hardPitchLimit', 'transitionDuration',
  ] as const) {
    if (!isFiniteNumber(fo[key])) return `focus.${key} must be a finite number`;
  }
  for (const key of ['autoClearByDistance', 'autoClearByVisibility', 'enableHardYawLimit', 'enableHardPitchLimit'] as const) {
    if (!isBoolean(fo[key])) return `focus.${key} must be a boolean`;
  }

  // Speed Effects
  const se = profile.speedEffects;
  if (!se || typeof se !== 'object') return 'Missing "speedEffects" group';
  for (const key of ['speedModifierMinSpeed', 'speedModifierMaxSpeed', 'minCameraDistance', 'maxCameraDistance', 'cameraDistanceInterpSpeed', 'minFov', 'maxFov', 'fovInterpSpeed'] as const) {
    if (!isFiniteNumber(se[key])) return `speedEffects.${key} must be a finite number`;
  }
  if (!isBoolean(se.modifyCameraDistance)) return 'speedEffects.modifyCameraDistance must be a boolean';
  if (!isBoolean(se.modifyFov)) return 'speedEffects.modifyFov must be a boolean';

  // Pitch Effects
  const pe = profile.pitchEffects;
  if (!pe || typeof pe !== 'object') return 'Missing "pitchEffects" group';
  for (const key of ['pitchDistanceDownPercent', 'pitchDistanceUpPercent', 'pitchFovDownPercent', 'pitchFovUpPercent'] as const) {
    if (!isFiniteNumber(pe[key])) return `pitchEffects.${key} must be a finite number`;
  }
  if (!isBoolean(pe.enablePitchDistanceModifier)) return 'pitchEffects.enablePitchDistanceModifier must be a boolean';
  if (!isBoolean(pe.enablePitchFovModifier)) return 'pitchEffects.enablePitchFovModifier must be a boolean';

  // Shake
  const sh = profile.shake;
  if (!sh || typeof sh !== 'object') return 'Missing "shake" group';
  for (const key of [
    'shakeMaxDisplacement', 'idleShakeScale', 'idleShakeAmplitude', 'idleShakeFrequency',
    'movementShakeMinSpeed', 'movementShakeMaxSpeed', 'movementShakeMinScale',
    'movementShakeMaxScale', 'movementShakeInterpSpeed',
  ] as const) {
    if (!isFiniteNumber(sh[key])) return `shake.${key} must be a finite number`;
  }
  if (!isBoolean(sh.enableIdleShake)) return 'shake.enableIdleShake must be a boolean';
  if (!isBoolean(sh.enableMovementShake)) return 'shake.enableMovementShake must be a boolean';

  // Collision
  const co = profile.collision;
  if (!co || typeof co !== 'object') return 'Missing "collision" group';
  for (const key of [
    'cameraCollisionRadius', 'minDistanceFromPivot', 'collisionCompressionSpeed',
    'collisionDistanceSmoothingSpeed', 'collisionRecoverySpeed',
    'feelerYawOffset', 'feelerPairs', 'feelerProbeRadius',
  ] as const) {
    if (!isFiniteNumber(co[key])) return `collision.${key} must be a finite number`;
  }
  if (!isBoolean(co.enableCameraCollision)) return 'collision.enableCameraCollision must be a boolean';
  if (!isBoolean(co.enablePredictiveAvoidance)) return 'collision.enablePredictiveAvoidance must be a boolean';
  if (!isBoolean(co.ignoreCharacters)) return 'collision.ignoreCharacters must be a boolean';
  if (!isStringArray(co.ignoreCollisionTags)) return 'collision.ignoreCollisionTags must be an array of strings';

  // Dithering
  const di = profile.dithering;
  if (!di || typeof di !== 'object') return 'Missing "dithering" group';
  for (const key of ['ditherMinOpacity', 'ditherSpeed', 'ditherSweepRadius', 'ditherOverlapRadius'] as const) {
    if (!isFiniteNumber(di[key])) return `dithering.${key} must be a finite number`;
  }
  if (!isBoolean(di.enableDithering)) return 'dithering.enableDithering must be a boolean';
  if (!isBoolean(di.ditherOwner)) return 'dithering.ditherOwner must be a boolean';
  if (!isStringArray(di.ditherTags)) return 'dithering.ditherTags must be an array of strings';

  // Animations
  const an = profile.animations;
  if (!an || typeof an !== 'object') return 'Missing "animations" group';
  for (const key of ['defaultBlendInDuration', 'defaultBlendOutDuration', 'maxSimultaneousAnimations'] as const) {
    if (!isFiniteNumber(an[key])) return `animations.${key} must be a finite number`;
  }

  // Spline
  const sp = profile.spline;
  if (!sp || typeof sp !== 'object') return 'Missing "spline" group';
  for (const key of [
    'easeInDuration', 'easeOutDuration', 'tetheredMinDistanceFromOwner',
    'tetheredRotationYawLimit', 'tetheredRotationPitchLimit',
    'tetheredRotationReturnSpeed', 'tetheredRotationFollowSpeed',
  ] as const) {
    if (!isFiniteNumber(sp[key])) return `spline.${key} must be a finite number`;
  }
  if (!isBoolean(sp.enableTetheredRotationSoftLock)) return 'spline.enableTetheredRotationSoftLock must be a boolean';

  // First Person
  const fp = profile.firstPerson;
  if (!fp || typeof fp !== 'object') return 'Missing "firstPerson" group';
  for (const key of [
    'headBobAmplitudeV', 'headBobAmplitudeH', 'headBobBaseFrequency',
    'headBobSprintMultiplier', 'headBobDecayDuration',
    'viewmodelOffsetX', 'viewmodelOffsetY', 'viewmodelOffsetZ', 'viewmodelBobLagFactor',
  ] as const) {
    if (!isFiniteNumber(fp[key])) return `firstPerson.${key} must be a finite number`;
  }

  // Vehicle
  const ve = profile.vehicle;
  if (!ve || typeof ve !== 'object') return 'Missing "vehicle" group';
  for (const key of ['followDistance', 'heightOffset', 'fov', 'followSmoothing', 'pitchMin', 'pitchMax'] as const) {
    if (!isFiniteNumber(ve[key])) return `vehicle.${key} must be a finite number`;
  }

  // Body mount
  const bm = profile.bodyMount;
  if (!bm || typeof bm !== 'object') return 'Missing "bodyMount" group';
  if (!isBoolean(bm.enabled)) return 'bodyMount.enabled must be a boolean';
  for (const key of [
    'naturalFrequencyHz', 'dampingRatio', 'lagGain', 'swayGain',
    'noiseAmplitude', 'reseatStrength', 'speedChangeThreshold',
  ] as const) {
    if (!isFiniteNumber(bm[key])) return `bodyMount.${key} must be a finite number`;
  }
  if (bm.naturalFrequencyHz <= 0 || bm.naturalFrequencyHz > 10) return 'bodyMount.naturalFrequencyHz must be in (0, 10]';
  if (bm.dampingRatio < 0 || bm.dampingRatio > 3) return 'bodyMount.dampingRatio must be in [0, 3]';
  if (bm.lagGain < 0 || bm.swayGain < 0 || bm.noiseAmplitude < 0 || bm.reseatStrength < 0) {
    return 'bodyMount gains and amplitudes must be zero or more';
  }
  if (bm.speedChangeThreshold <= 0) return 'bodyMount.speedChangeThreshold must be positive';

  return null;
}


// ─── Serialization ───────────────────────────────────────────────────────────

/**
 * Serialize a SettingsProfile to a JSON string.
 */
export function serializeProfile(profile: SettingsProfile): string {
  return JSON.stringify(profile);
}

/**
 * Parse a JSON string into a SettingsProfile.
 *
 * Returns a `SettingsProfile` on success, or an `Error` with a descriptive
 * message when the input is not valid JSON or validation fails.
 */
export function parseProfile(json: string): SettingsProfile | Error {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return new Error(`Invalid JSON: ${(e as Error).message}`);
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return new Error('Profile must be a JSON object');
  }

  // Profiles saved before the body mount existed have no bodyMount group. Fill in the defaults so
  // they load unchanged. Fields present in the JSON win.
  const rawMount = (parsed as { bodyMount?: unknown }).bodyMount;
  if (rawMount === undefined) {
    (parsed as SettingsProfile).bodyMount = { ...DEFAULT_BODY_MOUNT };
  } else if (rawMount !== null && typeof rawMount === 'object') {
    (parsed as SettingsProfile).bodyMount = { ...DEFAULT_BODY_MOUNT, ...(rawMount as Partial<BodyMountSettings>) };
  }

  const candidate = parsed as SettingsProfile;
  const error = validateProfile(candidate);
  if (error !== null) {
    return new Error(error);
  }

  return candidate;
}

// ─── Blending ────────────────────────────────────────────────────────────────

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vector3Like, b: Vector3Like, t: number): Vector3Like {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/**
 * Blend two profiles by per-field linear interpolation.
 *
 * - Numeric fields are linearly interpolated.
 * - Vector3Like fields have x/y/z interpolated independently.
 * - Non-numeric fields (booleans, strings, arrays) use `a`'s value when weight < 0.5,
 *   and `b`'s value when weight >= 0.5.
 *
 * @param a - Source profile (weight=0 returns this)
 * @param b - Target profile (weight=1 returns this)
 * @param weight - Blend weight in [0, 1]
 */
export function blendProfiles(a: SettingsProfile, b: SettingsProfile, weight: number): SettingsProfile {
  const t = Math.max(0, Math.min(1, weight));
  const pick = t < 0.5;
  // Profiles built before the body mount existed may lack the group, so fall back to the defaults.
  const bodyA = a.bodyMount ?? DEFAULT_BODY_MOUNT;
  const bodyB = b.bodyMount ?? DEFAULT_BODY_MOUNT;

  return {
    name: pick ? a.name : b.name,

    framing: {
      cameraDistance: lerpNum(a.framing.cameraDistance, b.framing.cameraDistance, t),
      pivotHeight: lerpNum(a.framing.pivotHeight, b.framing.pivotHeight, t),
      cameraOffset: lerpVec3(a.framing.cameraOffset, b.framing.cameraOffset, t),
      pivotOffset: lerpVec3(a.framing.pivotOffset, b.framing.pivotOffset, t),
      fovOffset: lerpNum(a.framing.fovOffset, b.framing.fovOffset, t),
      baseFov: lerpNum(a.framing.baseFov, b.framing.baseFov, t),
      shoulderSwapDuration: lerpNum(a.framing.shoulderSwapDuration, b.framing.shoulderSwapDuration, t),
      distanceMin: lerpNum(a.framing.distanceMin, b.framing.distanceMin, t),
      distanceMax: lerpNum(a.framing.distanceMax, b.framing.distanceMax, t),
      framingBlendTime: lerpNum(a.framing.framingBlendTime, b.framing.framingBlendTime, t),
    },

    rotation: {
      enableRotationLag: pick ? a.rotation.enableRotationLag : b.rotation.enableRotationLag,
      rotationLagSpeed: lerpNum(a.rotation.rotationLagSpeed, b.rotation.rotationLagSpeed, t),
      enableYawFollow: pick ? a.rotation.enableYawFollow : b.rotation.enableYawFollow,
      yawFollowSpeed: lerpNum(a.rotation.yawFollowSpeed, b.rotation.yawFollowSpeed, t),
      yawFollowDiagonalStrength: lerpNum(a.rotation.yawFollowDiagonalStrength, b.rotation.yawFollowDiagonalStrength, t),
      yawFollowTimeThreshold: lerpNum(a.rotation.yawFollowTimeThreshold, b.rotation.yawFollowTimeThreshold, t),
      yawFollowAngleThreshold: lerpNum(a.rotation.yawFollowAngleThreshold, b.rotation.yawFollowAngleThreshold, t),
      yawFollowMinSpeedThreshold: lerpNum(a.rotation.yawFollowMinSpeedThreshold, b.rotation.yawFollowMinSpeedThreshold, t),
      resetYawFollowOnForwardBackward: pick ? a.rotation.resetYawFollowOnForwardBackward : b.rotation.resetYawFollowOnForwardBackward,
      enablePitchFollow: pick ? a.rotation.enablePitchFollow : b.rotation.enablePitchFollow,
      restingCameraPitch: lerpNum(a.rotation.restingCameraPitch, b.rotation.restingCameraPitch, t),
      pitchFollowSpeed: lerpNum(a.rotation.pitchFollowSpeed, b.rotation.pitchFollowSpeed, t),
      pitchFollowTimeThreshold: lerpNum(a.rotation.pitchFollowTimeThreshold, b.rotation.pitchFollowTimeThreshold, t),
      pitchFollowAngleThreshold: lerpNum(a.rotation.pitchFollowAngleThreshold, b.rotation.pitchFollowAngleThreshold, t),
      pitchFollowMinSpeedThreshold: lerpNum(a.rotation.pitchFollowMinSpeedThreshold, b.rotation.pitchFollowMinSpeedThreshold, t),
      enableVerticalPitchSupport: pick ? a.rotation.enableVerticalPitchSupport : b.rotation.enableVerticalPitchSupport,
      maxVerticalPitchUpOffset: lerpNum(a.rotation.maxVerticalPitchUpOffset, b.rotation.maxVerticalPitchUpOffset, t),
      maxVerticalPitchDownOffset: lerpNum(a.rotation.maxVerticalPitchDownOffset, b.rotation.maxVerticalPitchDownOffset, t),
      maxFallingPitchOffset: lerpNum(a.rotation.maxFallingPitchOffset, b.rotation.maxFallingPitchOffset, t),
      enableCeilingAnticipation: pick ? a.rotation.enableCeilingAnticipation : b.rotation.enableCeilingAnticipation,
      ceilingUpCheckDistance: lerpNum(a.rotation.ceilingUpCheckDistance, b.rotation.ceilingUpCheckDistance, t),
      ceilingForwardCheckDistance: lerpNum(a.rotation.ceilingForwardCheckDistance, b.rotation.ceilingForwardCheckDistance, t),
      maxCeilingPitchOffset: lerpNum(a.rotation.maxCeilingPitchOffset, b.rotation.maxCeilingPitchOffset, t),
      enablePitchConstraints: pick ? a.rotation.enablePitchConstraints : b.rotation.enablePitchConstraints,
      minPitch: lerpNum(a.rotation.minPitch, b.rotation.minPitch, t),
      maxPitch: lerpNum(a.rotation.maxPitch, b.rotation.maxPitch, t),
      pitchConstraintTolerance: lerpNum(a.rotation.pitchConstraintTolerance, b.rotation.pitchConstraintTolerance, t),
      pitchConstraintsBlendTime: lerpNum(a.rotation.pitchConstraintsBlendTime, b.rotation.pitchConstraintsBlendTime, t),
      enableYawConstraints: pick ? a.rotation.enableYawConstraints : b.rotation.enableYawConstraints,
      minYaw: lerpNum(a.rotation.minYaw, b.rotation.minYaw, t),
      maxYaw: lerpNum(a.rotation.maxYaw, b.rotation.maxYaw, t),
      yawConstraintTolerance: lerpNum(a.rotation.yawConstraintTolerance, b.rotation.yawConstraintTolerance, t),
      yawConstraintsBlendTime: lerpNum(a.rotation.yawConstraintsBlendTime, b.rotation.yawConstraintsBlendTime, t),
    },

    anticipation: {
      enableMovementAnticipation: pick ? a.anticipation.enableMovementAnticipation : b.anticipation.enableMovementAnticipation,
      anticipationStrength: lerpNum(a.anticipation.anticipationStrength, b.anticipation.anticipationStrength, t),
      anticipationInterpSpeed: lerpNum(a.anticipation.anticipationInterpSpeed, b.anticipation.anticipationInterpSpeed, t),
      lateralOnly: pick ? a.anticipation.lateralOnly : b.anticipation.lateralOnly,
      lookInputDelay: lerpNum(a.anticipation.lookInputDelay, b.anticipation.lookInputDelay, t),
      anticipationFullSpeed: lerpNum(a.anticipation.anticipationFullSpeed, b.anticipation.anticipationFullSpeed, t),
      activationInterpSpeed: lerpNum(a.anticipation.activationInterpSpeed, b.anticipation.activationInterpSpeed, t),
    },

    focus: {
      focusMode: pick ? a.focus.focusMode : b.focus.focusMode,
      autoClearByDistance: pick ? a.focus.autoClearByDistance : b.focus.autoClearByDistance,
      autoClearDistance: lerpNum(a.focus.autoClearDistance, b.focus.autoClearDistance, t),
      autoClearByVisibility: pick ? a.focus.autoClearByVisibility : b.focus.autoClearByVisibility,
      autoClearVisibilityDelay: lerpNum(a.focus.autoClearVisibilityDelay, b.focus.autoClearVisibilityDelay, t),
      hardLockRotationSpeed: lerpNum(a.focus.hardLockRotationSpeed, b.focus.hardLockRotationSpeed, t),
      softYawLimit: lerpNum(a.focus.softYawLimit, b.focus.softYawLimit, t),
      softPitchLimit: lerpNum(a.focus.softPitchLimit, b.focus.softPitchLimit, t),
      softReturnSpeed: lerpNum(a.focus.softReturnSpeed, b.focus.softReturnSpeed, t),
      enableHardYawLimit: pick ? a.focus.enableHardYawLimit : b.focus.enableHardYawLimit,
      enableHardPitchLimit: pick ? a.focus.enableHardPitchLimit : b.focus.enableHardPitchLimit,
      hardYawLimit: lerpNum(a.focus.hardYawLimit, b.focus.hardYawLimit, t),
      hardPitchLimit: lerpNum(a.focus.hardPitchLimit, b.focus.hardPitchLimit, t),
      transitionDuration: lerpNum(a.focus.transitionDuration, b.focus.transitionDuration, t),
    },

    speedEffects: {
      speedModifierMinSpeed: lerpNum(a.speedEffects.speedModifierMinSpeed, b.speedEffects.speedModifierMinSpeed, t),
      speedModifierMaxSpeed: lerpNum(a.speedEffects.speedModifierMaxSpeed, b.speedEffects.speedModifierMaxSpeed, t),
      modifyCameraDistance: pick ? a.speedEffects.modifyCameraDistance : b.speedEffects.modifyCameraDistance,
      minCameraDistance: lerpNum(a.speedEffects.minCameraDistance, b.speedEffects.minCameraDistance, t),
      maxCameraDistance: lerpNum(a.speedEffects.maxCameraDistance, b.speedEffects.maxCameraDistance, t),
      cameraDistanceInterpSpeed: lerpNum(a.speedEffects.cameraDistanceInterpSpeed, b.speedEffects.cameraDistanceInterpSpeed, t),
      modifyFov: pick ? a.speedEffects.modifyFov : b.speedEffects.modifyFov,
      minFov: lerpNum(a.speedEffects.minFov, b.speedEffects.minFov, t),
      maxFov: lerpNum(a.speedEffects.maxFov, b.speedEffects.maxFov, t),
      fovInterpSpeed: lerpNum(a.speedEffects.fovInterpSpeed, b.speedEffects.fovInterpSpeed, t),
    },

    pitchEffects: {
      enablePitchDistanceModifier: pick ? a.pitchEffects.enablePitchDistanceModifier : b.pitchEffects.enablePitchDistanceModifier,
      pitchDistanceDownPercent: lerpNum(a.pitchEffects.pitchDistanceDownPercent, b.pitchEffects.pitchDistanceDownPercent, t),
      pitchDistanceUpPercent: lerpNum(a.pitchEffects.pitchDistanceUpPercent, b.pitchEffects.pitchDistanceUpPercent, t),
      enablePitchFovModifier: pick ? a.pitchEffects.enablePitchFovModifier : b.pitchEffects.enablePitchFovModifier,
      pitchFovDownPercent: lerpNum(a.pitchEffects.pitchFovDownPercent, b.pitchEffects.pitchFovDownPercent, t),
      pitchFovUpPercent: lerpNum(a.pitchEffects.pitchFovUpPercent, b.pitchEffects.pitchFovUpPercent, t),
    },

    shake: {
      shakeMaxDisplacement: lerpNum(a.shake.shakeMaxDisplacement, b.shake.shakeMaxDisplacement, t),
      enableIdleShake: pick ? a.shake.enableIdleShake : b.shake.enableIdleShake,
      idleShakeScale: lerpNum(a.shake.idleShakeScale, b.shake.idleShakeScale, t),
      idleShakeAmplitude: lerpNum(a.shake.idleShakeAmplitude, b.shake.idleShakeAmplitude, t),
      idleShakeFrequency: lerpNum(a.shake.idleShakeFrequency, b.shake.idleShakeFrequency, t),
      enableMovementShake: pick ? a.shake.enableMovementShake : b.shake.enableMovementShake,
      movementShakeMinSpeed: lerpNum(a.shake.movementShakeMinSpeed, b.shake.movementShakeMinSpeed, t),
      movementShakeMaxSpeed: lerpNum(a.shake.movementShakeMaxSpeed, b.shake.movementShakeMaxSpeed, t),
      movementShakeMinScale: lerpNum(a.shake.movementShakeMinScale, b.shake.movementShakeMinScale, t),
      movementShakeMaxScale: lerpNum(a.shake.movementShakeMaxScale, b.shake.movementShakeMaxScale, t),
      movementShakeInterpSpeed: lerpNum(a.shake.movementShakeInterpSpeed, b.shake.movementShakeInterpSpeed, t),
    },

    collision: {
      enableCameraCollision: pick ? a.collision.enableCameraCollision : b.collision.enableCameraCollision,
      cameraCollisionRadius: lerpNum(a.collision.cameraCollisionRadius, b.collision.cameraCollisionRadius, t),
      minDistanceFromPivot: lerpNum(a.collision.minDistanceFromPivot, b.collision.minDistanceFromPivot, t),
      collisionCompressionSpeed: lerpNum(a.collision.collisionCompressionSpeed, b.collision.collisionCompressionSpeed, t),
      collisionDistanceSmoothingSpeed: lerpNum(a.collision.collisionDistanceSmoothingSpeed, b.collision.collisionDistanceSmoothingSpeed, t),
      collisionRecoverySpeed: lerpNum(a.collision.collisionRecoverySpeed, b.collision.collisionRecoverySpeed, t),
      enablePredictiveAvoidance: pick ? a.collision.enablePredictiveAvoidance : b.collision.enablePredictiveAvoidance,
      feelerYawOffset: lerpNum(a.collision.feelerYawOffset, b.collision.feelerYawOffset, t),
      feelerPairs: lerpNum(a.collision.feelerPairs, b.collision.feelerPairs, t),
      feelerProbeRadius: lerpNum(a.collision.feelerProbeRadius, b.collision.feelerProbeRadius, t),
      ignoreCharacters: pick ? a.collision.ignoreCharacters : b.collision.ignoreCharacters,
      ignoreCollisionTags: pick ? a.collision.ignoreCollisionTags : b.collision.ignoreCollisionTags,
    },

    dithering: {
      enableDithering: pick ? a.dithering.enableDithering : b.dithering.enableDithering,
      ditherOwner: pick ? a.dithering.ditherOwner : b.dithering.ditherOwner,
      ditherTags: pick ? a.dithering.ditherTags : b.dithering.ditherTags,
      ditherMinOpacity: lerpNum(a.dithering.ditherMinOpacity, b.dithering.ditherMinOpacity, t),
      ditherSpeed: lerpNum(a.dithering.ditherSpeed, b.dithering.ditherSpeed, t),
      ditherSweepRadius: lerpNum(a.dithering.ditherSweepRadius, b.dithering.ditherSweepRadius, t),
      ditherOverlapRadius: lerpNum(a.dithering.ditherOverlapRadius, b.dithering.ditherOverlapRadius, t),
    },

    animations: {
      defaultBlendInDuration: lerpNum(a.animations.defaultBlendInDuration, b.animations.defaultBlendInDuration, t),
      defaultBlendOutDuration: lerpNum(a.animations.defaultBlendOutDuration, b.animations.defaultBlendOutDuration, t),
      maxSimultaneousAnimations: lerpNum(a.animations.maxSimultaneousAnimations, b.animations.maxSimultaneousAnimations, t),
    },

    spline: {
      easeInDuration: lerpNum(a.spline.easeInDuration, b.spline.easeInDuration, t),
      easeOutDuration: lerpNum(a.spline.easeOutDuration, b.spline.easeOutDuration, t),
      tetheredMinDistanceFromOwner: lerpNum(a.spline.tetheredMinDistanceFromOwner, b.spline.tetheredMinDistanceFromOwner, t),
      enableTetheredRotationSoftLock: pick ? a.spline.enableTetheredRotationSoftLock : b.spline.enableTetheredRotationSoftLock,
      tetheredRotationYawLimit: lerpNum(a.spline.tetheredRotationYawLimit, b.spline.tetheredRotationYawLimit, t),
      tetheredRotationPitchLimit: lerpNum(a.spline.tetheredRotationPitchLimit, b.spline.tetheredRotationPitchLimit, t),
      tetheredRotationReturnSpeed: lerpNum(a.spline.tetheredRotationReturnSpeed, b.spline.tetheredRotationReturnSpeed, t),
      tetheredRotationFollowSpeed: lerpNum(a.spline.tetheredRotationFollowSpeed, b.spline.tetheredRotationFollowSpeed, t),
    },

    firstPerson: {
      headBobAmplitudeV: lerpNum(a.firstPerson.headBobAmplitudeV, b.firstPerson.headBobAmplitudeV, t),
      headBobAmplitudeH: lerpNum(a.firstPerson.headBobAmplitudeH, b.firstPerson.headBobAmplitudeH, t),
      headBobBaseFrequency: lerpNum(a.firstPerson.headBobBaseFrequency, b.firstPerson.headBobBaseFrequency, t),
      headBobSprintMultiplier: lerpNum(a.firstPerson.headBobSprintMultiplier, b.firstPerson.headBobSprintMultiplier, t),
      headBobDecayDuration: lerpNum(a.firstPerson.headBobDecayDuration, b.firstPerson.headBobDecayDuration, t),
      viewmodelOffsetX: lerpNum(a.firstPerson.viewmodelOffsetX, b.firstPerson.viewmodelOffsetX, t),
      viewmodelOffsetY: lerpNum(a.firstPerson.viewmodelOffsetY, b.firstPerson.viewmodelOffsetY, t),
      viewmodelOffsetZ: lerpNum(a.firstPerson.viewmodelOffsetZ, b.firstPerson.viewmodelOffsetZ, t),
      viewmodelBobLagFactor: lerpNum(a.firstPerson.viewmodelBobLagFactor, b.firstPerson.viewmodelBobLagFactor, t),
    },

    bodyMount: {
      enabled: pick ? bodyA.enabled : bodyB.enabled,
      naturalFrequencyHz: lerpNum(bodyA.naturalFrequencyHz, bodyB.naturalFrequencyHz, t),
      dampingRatio: lerpNum(bodyA.dampingRatio, bodyB.dampingRatio, t),
      lagGain: lerpNum(bodyA.lagGain, bodyB.lagGain, t),
      swayGain: lerpNum(bodyA.swayGain, bodyB.swayGain, t),
      noiseAmplitude: lerpNum(bodyA.noiseAmplitude, bodyB.noiseAmplitude, t),
      reseatStrength: lerpNum(bodyA.reseatStrength, bodyB.reseatStrength, t),
      speedChangeThreshold: lerpNum(bodyA.speedChangeThreshold, bodyB.speedChangeThreshold, t),
    },

    vehicle: {
      followDistance: lerpNum(a.vehicle.followDistance, b.vehicle.followDistance, t),
      heightOffset: lerpNum(a.vehicle.heightOffset, b.vehicle.heightOffset, t),
      fov: lerpNum(a.vehicle.fov, b.vehicle.fov, t),
      followSmoothing: lerpNum(a.vehicle.followSmoothing, b.vehicle.followSmoothing, t),
      pitchMin: lerpNum(a.vehicle.pitchMin, b.vehicle.pitchMin, t),
      pitchMax: lerpNum(a.vehicle.pitchMax, b.vehicle.pitchMax, t),
    },
  };
}


// ─── Default Profiles ────────────────────────────────────────────────────────

/**
 * Body-mounted camera model (off by default). The camera lags accelerations, sways in turns,
 * drifts like a handheld rig and takes a short jolt when speed changes sharply. Offsets are
 * world-space and scaled by the controller's motion scale and strain.
 */
export interface BodyMountSettings {
  /** Turns the mount on for this profile. `setBodyMountOverride` on the controller forces it. */
  enabled: boolean;
  /** Spring natural frequency in Hz. Higher is stiffer and returns faster. */
  naturalFrequencyHz: number;
  /** Spring damping ratio. 1 is critical, below 1 overshoots. */
  dampingRatio: number;
  /** World units of lag per unit of longitudinal or vertical body acceleration (units per s²). */
  lagGain: number;
  /** World units of sway per unit of centripetal acceleration from turning (units per s²). */
  swayGain: number;
  /** Handheld drift, root-mean-square, in world units. */
  noiseAmplitude: number;
  /** Peak displacement of the re-seat jolt, in world units. */
  reseatStrength: number;
  /** Speed change rate, in units per s², that fires one re-seat jolt. */
  speedChangeThreshold: number;
}

/** Starting tuning for the body mount. Adjust after reviewing captures. */
export const DEFAULT_BODY_MOUNT: BodyMountSettings = {
  enabled: false,
  naturalFrequencyHz: 2.5,
  dampingRatio: 0.7,
  lagGain: 0.008,
  swayGain: 0.01,
  noiseAmplitude: 0.012,
  reseatStrength: 0.05,
  speedChangeThreshold: 8,
};

/** Sensible defaults shared across all profiles. */
function baseDefaults(): Omit<SettingsProfile, 'name' | 'framing' | 'rotation' | 'vehicle'> {
  return {
    anticipation: {
      enableMovementAnticipation: true,
      anticipationStrength: 2.0,
      anticipationInterpSpeed: 3.0,
      lateralOnly: false,
      lookInputDelay: 0.5,
      anticipationFullSpeed: 6.0,
      activationInterpSpeed: 4.0,
    },
    focus: {
      focusMode: 'hard',
      autoClearByDistance: true,
      autoClearDistance: 30,
      autoClearByVisibility: true,
      autoClearVisibilityDelay: 2.0,
      hardLockRotationSpeed: 5.0,
      softYawLimit: 45,
      softPitchLimit: 30,
      softReturnSpeed: 3.0,
      enableHardYawLimit: false,
      enableHardPitchLimit: false,
      hardYawLimit: 90,
      hardPitchLimit: 60,
      transitionDuration: 0.3,
    },
    speedEffects: {
      speedModifierMinSpeed: 3.0,
      speedModifierMaxSpeed: 10.0,
      modifyCameraDistance: false,
      minCameraDistance: 0,
      maxCameraDistance: 3,
      cameraDistanceInterpSpeed: 4.0,
      modifyFov: true,
      minFov: 0,
      maxFov: 5, // subtle sprint FOV widening (speedModifierMax 10 u/s ≈ sprint)
      fovInterpSpeed: 4.0,
    },
    pitchEffects: {
      // Off: EffectsController applies these "percent" values as absolute
      // world units (up to +10 units at steep pitch), which made every preset
      // distance drift. BabylonCameraSystem applies a proportional pitch
      // pull-in instead (see PITCH_PULL_IN).
      enablePitchDistanceModifier: false,
      pitchDistanceDownPercent: 15,
      pitchDistanceUpPercent: -10,
      enablePitchFovModifier: false,
      pitchFovDownPercent: 0,
      pitchFovUpPercent: 0,
    },
    shake: {
      shakeMaxDisplacement: 0.3,
      enableIdleShake: true,
      idleShakeScale: 0.3,
      idleShakeAmplitude: 0.01,
      idleShakeFrequency: 0.8,
      enableMovementShake: true,
      movementShakeMinSpeed: 2.0,
      movementShakeMaxSpeed: 8.0,
      movementShakeMinScale: 0.1,
      movementShakeMaxScale: 0.5,
      movementShakeInterpSpeed: 5.0,
    },
    collision: {
      enableCameraCollision: true,
      cameraCollisionRadius: 0.3,
      minDistanceFromPivot: 0.5,
      collisionCompressionSpeed: 12.0,
      collisionDistanceSmoothingSpeed: 8.0,
      collisionRecoverySpeed: 4.0,
      enablePredictiveAvoidance: true,
      feelerYawOffset: 15,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      ignoreCharacters: true,
      ignoreCollisionTags: [],
    },
    dithering: {
      enableDithering: true,
      ditherOwner: true,
      ditherTags: [],
      ditherMinOpacity: 0.2,
      ditherSpeed: 5.0,
      ditherSweepRadius: 0.5,
      ditherOverlapRadius: 1.0,
    },
    animations: {
      defaultBlendInDuration: 0.3,
      defaultBlendOutDuration: 0.3,
      maxSimultaneousAnimations: 4,
    },
    spline: {
      easeInDuration: 0.5,
      easeOutDuration: 0.5,
      tetheredMinDistanceFromOwner: 3.0,
      enableTetheredRotationSoftLock: true,
      tetheredRotationYawLimit: 45,
      tetheredRotationPitchLimit: 30,
      tetheredRotationReturnSpeed: 3.0,
      tetheredRotationFollowSpeed: 5.0,
    },
    firstPerson: {
      headBobAmplitudeV: 0.03,
      headBobAmplitudeH: 0.015,
      headBobBaseFrequency: 1.8,
      headBobSprintMultiplier: 1.5,
      headBobDecayDuration: 0.3,
      viewmodelOffsetX: 0.2,
      viewmodelOffsetY: -0.15,
      viewmodelOffsetZ: 0.4,
      viewmodelBobLagFactor: 0.6,
    },
    bodyMount: { ...DEFAULT_BODY_MOUNT },
  };
}

/** Built-in default profiles keyed by context name. */
export const DEFAULT_PROFILES: Record<string, SettingsProfile> = {
  // On-foot third-person, GTA V / RDO style. Scaled for the ~3.4-unit-tall
  // player avatar: pivot at shoulder height, camera ~2.4 body-heights back
  // over the right shoulder. This is the "medium" preset of the V cycle
  // (BabylonCameraSystem.THIRD_PERSON_PRESETS mirrors these values).
  //
  // Free orbit: the camera stays wherever the player leaves it. Yaw follow
  // and pitch ease-back are OFF: pitch ease-back was the "snaps back to the
  // default angle 2 s after I let go of the mouse" behaviour.
  exploration: {
    name: 'exploration',
    framing: {
      cameraDistance: 8.0,
      pivotHeight: 2.9,
      cameraOffset: { x: 1.0, y: 0, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 0,
      baseFov: 55,
      shoulderSwapDuration: 0.3,
      distanceMin: 2.5,
      distanceMax: 30,
      framingBlendTime: 0.4,
    },
    rotation: {
      enableRotationLag: true,
      rotationLagSpeed: 8.0,
      enableYawFollow: false,
      yawFollowSpeed: 2.5,
      yawFollowDiagonalStrength: 0.6,
      yawFollowTimeThreshold: 1.0,
      yawFollowAngleThreshold: 15,
      yawFollowMinSpeedThreshold: 1.5,
      resetYawFollowOnForwardBackward: true,
      enablePitchFollow: false,
      restingCameraPitch: 12,
      pitchFollowSpeed: 1.0,
      pitchFollowTimeThreshold: 2.0,
      pitchFollowAngleThreshold: 10,
      pitchFollowMinSpeedThreshold: 2.0,
      enableVerticalPitchSupport: true,
      maxVerticalPitchUpOffset: 5,
      maxVerticalPitchDownOffset: 8,
      maxFallingPitchOffset: 10,
      enableCeilingAnticipation: true,
      ceilingUpCheckDistance: 3.0,
      ceilingForwardCheckDistance: 2.0,
      maxCeilingPitchOffset: 30,
      enablePitchConstraints: true,
      // Elevation of the camera above the pivot: negative = low camera
      // looking up (pulled in toward the player), positive = high looking down.
      minPitch: -50,
      maxPitch: 70,
      pitchConstraintTolerance: 5,
      pitchConstraintsBlendTime: 0.3,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.3,
    },
    vehicle: {
      followDistance: 18,
      heightOffset: 5.0,
      fov: 70,
      followSmoothing: 0.08,
      pitchMin: -50,
      pitchMax: 50,
    },
    ...baseDefaults(),
  },

  isometric: {
    name: 'isometric',
    framing: {
      cameraDistance: 16,
      pivotHeight: 1.0,
      cameraOffset: { x: 0, y: 0, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 0,
      baseFov: 40,
      shoulderSwapDuration: 0.3,
      distanceMin: 10,
      distanceMax: 22,
      framingBlendTime: 0.4,
    },
    rotation: {
      enableRotationLag: false,
      rotationLagSpeed: 8.0,
      enableYawFollow: false,
      yawFollowSpeed: 0,
      yawFollowDiagonalStrength: 0,
      yawFollowTimeThreshold: 0,
      yawFollowAngleThreshold: 0,
      yawFollowMinSpeedThreshold: 0,
      resetYawFollowOnForwardBackward: false,
      enablePitchFollow: false,
      restingCameraPitch: 55,
      pitchFollowSpeed: 0,
      pitchFollowTimeThreshold: 0,
      pitchFollowAngleThreshold: 0,
      pitchFollowMinSpeedThreshold: 0,
      enableVerticalPitchSupport: false,
      maxVerticalPitchUpOffset: 0,
      maxVerticalPitchDownOffset: 0,
      maxFallingPitchOffset: 0,
      enableCeilingAnticipation: false,
      ceilingUpCheckDistance: 0,
      ceilingForwardCheckDistance: 0,
      maxCeilingPitchOffset: 0,
      enablePitchConstraints: true,
      minPitch: -70,
      maxPitch: 70,
      pitchConstraintTolerance: 5,
      pitchConstraintsBlendTime: 0.3,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.3,
    },
    vehicle: {
      followDistance: 16,
      heightOffset: 1.0,
      fov: 40,
      followSmoothing: 0.08,
      pitchMin: -70,
      pitchMax: 70,
    },
    ...baseDefaults(),
  },

  combat: {
    name: 'combat',
    framing: {
      cameraDistance: 7,
      pivotHeight: 2.0,
      cameraOffset: { x: 0.8, y: 0, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 0,
      baseFov: 65,
      shoulderSwapDuration: 0.2,
      distanceMin: 3,
      distanceMax: 15,
      framingBlendTime: 0.25,
    },
    rotation: {
      enableRotationLag: true,
      rotationLagSpeed: 12.0,
      enableYawFollow: false,
      yawFollowSpeed: 3.0,
      yawFollowDiagonalStrength: 0.5,
      yawFollowTimeThreshold: 0.8,
      yawFollowAngleThreshold: 10,
      yawFollowMinSpeedThreshold: 1.0,
      resetYawFollowOnForwardBackward: true,
      enablePitchFollow: false,
      restingCameraPitch: -5,
      pitchFollowSpeed: 3.0,
      pitchFollowTimeThreshold: 1.0,
      pitchFollowAngleThreshold: 8,
      pitchFollowMinSpeedThreshold: 0.5,
      enableVerticalPitchSupport: true,
      maxVerticalPitchUpOffset: 10,
      maxVerticalPitchDownOffset: 15,
      maxFallingPitchOffset: 20,
      enableCeilingAnticipation: true,
      ceilingUpCheckDistance: 2.5,
      ceilingForwardCheckDistance: 1.5,
      maxCeilingPitchOffset: 25,
      enablePitchConstraints: true,
      minPitch: -70,
      maxPitch: 70,
      pitchConstraintTolerance: 5,
      pitchConstraintsBlendTime: 0.2,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.2,
    },
    vehicle: {
      followDistance: 18,
      heightOffset: 5.0,
      fov: 70,
      followSmoothing: 0.08,
      pitchMin: -50,
      pitchMax: 50,
    },
    ...baseDefaults(),
  },

  vehicle: {
    name: 'vehicle',
    framing: {
      cameraDistance: 16,
      pivotHeight: 6.0,
      cameraOffset: { x: 0, y: 2, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 5,
      baseFov: 70,
      shoulderSwapDuration: 0.3,
      distanceMin: 8,
      distanceMax: 30,
      framingBlendTime: 0.5,
    },
    rotation: {
      enableRotationLag: true,
      rotationLagSpeed: 6.0,
      enableYawFollow: true,
      yawFollowSpeed: 2.0,
      yawFollowDiagonalStrength: 0.4,
      yawFollowTimeThreshold: 1.2,
      yawFollowAngleThreshold: 20,
      yawFollowMinSpeedThreshold: 3.0,
      resetYawFollowOnForwardBackward: false,
      enablePitchFollow: true,
      restingCameraPitch: -15,
      pitchFollowSpeed: 1.5,
      pitchFollowTimeThreshold: 2.0,
      pitchFollowAngleThreshold: 15,
      pitchFollowMinSpeedThreshold: 2.0,
      enableVerticalPitchSupport: false,
      maxVerticalPitchUpOffset: 10,
      maxVerticalPitchDownOffset: 15,
      maxFallingPitchOffset: 15,
      enableCeilingAnticipation: false,
      ceilingUpCheckDistance: 4.0,
      ceilingForwardCheckDistance: 3.0,
      maxCeilingPitchOffset: 20,
      enablePitchConstraints: true,
      minPitch: -50,
      maxPitch: 50,
      pitchConstraintTolerance: 5,
      pitchConstraintsBlendTime: 0.3,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.3,
    },
    vehicle: {
      followDistance: 18,
      heightOffset: 5.0,
      fov: 70,
      followSmoothing: 0.08,
      pitchMin: -50,
      pitchMax: 50,
    },
    ...baseDefaults(),
  },

  // Cinematic shots aim at the avatar's chest (≈2.3 of its ~3.4 units) with no
  // shoulder offset; per-shot distance/FOV/moves live in
  // BabylonCameraSystem.CINEMATIC_ANGLES. The previous 5-unit pivot framed
  // empty space well above the player's head.
  cinematic: {
    name: 'cinematic',
    framing: {
      cameraDistance: 12,
      pivotHeight: 2.3,
      cameraOffset: { x: 0, y: 0, z: 0 },
      pivotOffset: { x: 0, y: 0, z: 0 },
      fovOffset: 0,
      baseFov: 45,
      shoulderSwapDuration: 0.5,
      distanceMin: 10,
      distanceMax: 40,
      framingBlendTime: 1.0,
    },
    rotation: {
      enableRotationLag: true,
      rotationLagSpeed: 3.0,
      enableYawFollow: true,
      yawFollowSpeed: 1.0,
      yawFollowDiagonalStrength: 0.3,
      yawFollowTimeThreshold: 2.0,
      yawFollowAngleThreshold: 25,
      yawFollowMinSpeedThreshold: 2.0,
      resetYawFollowOnForwardBackward: false,
      enablePitchFollow: true,
      restingCameraPitch: -5,
      pitchFollowSpeed: 1.0,
      pitchFollowTimeThreshold: 2.5,
      pitchFollowAngleThreshold: 15,
      pitchFollowMinSpeedThreshold: 1.5,
      enableVerticalPitchSupport: false,
      maxVerticalPitchUpOffset: 10,
      maxVerticalPitchDownOffset: 10,
      maxFallingPitchOffset: 10,
      enableCeilingAnticipation: false,
      ceilingUpCheckDistance: 5.0,
      ceilingForwardCheckDistance: 3.0,
      maxCeilingPitchOffset: 15,
      enablePitchConstraints: true,
      minPitch: -30,
      maxPitch: 30,
      pitchConstraintTolerance: 3,
      pitchConstraintsBlendTime: 0.5,
      enableYawConstraints: false,
      minYaw: -180,
      maxYaw: 180,
      yawConstraintTolerance: 5,
      yawConstraintsBlendTime: 0.5,
    },
    vehicle: {
      followDistance: 25,
      heightOffset: 6.0,
      fov: 50,
      followSmoothing: 0.05,
      pitchMin: -30,
      pitchMax: 30,
    },
    ...baseDefaults(),
  },
};

// ─── Legacy Conversion ───────────────────────────────────────────────────────

/**
 * Convert a legacy CameraPreset to a full SettingsProfile with sensible defaults.
 *
 * Maps the preset's spatial fields into the framing/rotation/vehicle groups and
 * fills all other subsystem parameters with the exploration profile defaults.
 */
export function createProfileFromPreset(preset: CameraPreset, name?: string): SettingsProfile {
  const base = DEFAULT_PROFILES.exploration;

  return {
    ...base,
    name: name ?? 'converted-preset',

    framing: {
      ...base.framing,
      cameraDistance: preset.radius,
      pivotHeight: preset.heightOffset,
      cameraOffset: { x: preset.horizontalOffset, y: 0, z: 0 },
      baseFov: preset.fov,
    },

    rotation: {
      ...base.rotation,
      minPitch: preset.pitchMin,
      maxPitch: preset.pitchMax,
    },

    vehicle: {
      followDistance: preset.radius,
      heightOffset: preset.heightOffset,
      fov: preset.fov,
      followSmoothing: preset.followSmoothing,
      pitchMin: preset.pitchMin,
      pitchMax: preset.pitchMax,
    },
  };
}
