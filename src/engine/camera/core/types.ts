/**
 * Engine-agnostic types and interfaces for the camera system plugin.
 *
 * This module contains no engine imports — all subsystems depend only on
 * these minimal interfaces and pure math. This allows the camera system
 * to be reused across different engines (Babylon.js, Three.js, etc.).
 */

// ─── Primitive Interfaces ────────────────────────────────────────────────────

/** Minimal 3D vector interface — engine-agnostic */
export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

/** World-space snapshot supplied by a mounted vehicle camera target. */
export interface VehicleRootSnapshot extends Vector3Like {
  rotationY: number;
}

/** Provider for the currently driven vehicle's world-space root transform. */
export type VehicleRootProvider = () => VehicleRootSnapshot | null;

/**
 * A fully authored camera pose that wins over the gameplay rig while active.
 * Used by the dialogue close-up: the director computes the shot every frame
 * (so the push-in and reframing stay live) and the camera blends to it.
 */
export interface DialogueCameraPose {
  position: Vector3Like;
  target: Vector3Like;
  fovDeg: number;
}

/**
 * Engine-agnostic contract for the player-facing camera perspective manager.
 * Contextual camera modes remain owned by the concrete camera system.
 */
export interface ICameraPerspectiveManager {
  getActivePerspective(): Perspective;
  cyclePerspective(): void;
  setPerspective(perspective: Perspective): boolean;
  enterVehicleContext(vehicleRootProvider: VehicleRootProvider): void;
  exitVehicleContext(transitionDuration?: number): void;
  readonly isInVehicleContext: boolean;
}

// ─── Enums ───────────────────────────────────────────────────────────────────

/** Side of the follow target that the third-person camera is offset to. */
export enum ShoulderSide {
  Left = 'left',
  Right = 'right',
  Center = 'center',
}

/**
 * Camera modes. `ThirdPerson`, `FirstPerson` and `Isometric` are the player-selectable
 * perspectives (see {@link Perspective}). `Cinematic` cuts between authored shots and
 * suspends gameplay control. `Vehicle` selects the vehicle profile. `Aim`, `Spline` and
 * `Focus` are contextual states.
 */
export enum CameraMode {
  ThirdPerson = 'third-person',
  FirstPerson = 'first-person',
  Isometric = 'isometric',
  Aim = 'aim',
  Vehicle = 'vehicle',
  Cinematic = 'cinematic',
  Spline = 'spline',
  Focus = 'focus',
}

/** The three player-selectable camera perspectives. */
export type Perspective =
  | CameraMode.ThirdPerson
  | CameraMode.FirstPerson
  | CameraMode.Isometric;

/** Ordered cycle sequence for player-facing camera perspectives. */
export const PERSPECTIVE_CYCLE_ORDER: readonly Perspective[] = [
  CameraMode.ThirdPerson,
  CameraMode.FirstPerson,
  CameraMode.Isometric,
];

/** Returns whether a value is one of the player-selectable perspectives. */
export function isPerspective(value: unknown): value is Perspective {
  return (
    value === CameraMode.ThirdPerson ||
    value === CameraMode.FirstPerson ||
    value === CameraMode.Isometric
  );
}

// ─── Data Interfaces ─────────────────────────────────────────────────────────

/**
 * One camera shake. On each enabled axis the offset is
 * `amplitude * exp(-decayRate * t) * sin(2 * PI * frequency * t)`, scaled by a weight
 * in [-1, 1] picked at random when the shake starts, where `t` is the seconds since it started.
 */
export interface ShakeParams {
  /** Envelope amplitude in world units at `t = 0`, before the per-axis weight. */
  amplitude: number;
  /** Oscillations per second. */
  frequency: number;
  /** Exponential decay rate in 1/s. Larger values settle faster. */
  decayRate: number;
  /** Seconds until the shake is removed. */
  duration: number;
  /** Axes the shake moves. An omitted mask, or an omitted axis in it, is enabled. */
  axisMask?: { x?: boolean; y?: boolean; z?: boolean };
}

/** A camera path for the spline modes. Each segment runs from one control point to the next. */
export interface SplinePath {
  controlPoints: Vector3Like[];
  /** Seconds spent on each segment. A missing entry defaults to 1 second. */
  segmentDurations?: number[];
  /**
   * What the camera looks at on each segment. A missing entry defaults to `'follow'`, the follow
   * target. `'fixed'` looks at `fixedLookAtPoints[segment]`. `'interpolated'` blends from
   * `fixedLookAtPoints[segment]` to `fixedLookAtPoints[segment + 1]`.
   */
  lookAtTargets?: ('follow' | 'fixed' | 'interpolated')[];
  fixedLookAtPoints?: Vector3Like[];
}

// ─── Scene Query Abstraction ─────────────────────────────────────────────────

/** Result of a ray cast. `distance` is measured from the ray origin. `point` and `normal` describe the hit surface. */
export interface RaycastHit {
  distance: number;
  point: Vector3Like;
  normal: Vector3Like;
}

/** Opaque mesh reference — engine adapter maps this to actual mesh */
export interface MeshReference {
  id: string;
  /** Current opacity (0-1) */
  getOpacity(): number;
  /** Set opacity (0-1) */
  setOpacity(value: number): void;
  /** Whether this mesh is tagged as non-ditherable */
  isNonDitherable: boolean;
}

/** Abstraction for scene queries needed by collision/dithering/focus */
export interface ICameraSceneQuery {
  /** Cast a ray and return hit info (or null if no hit) */
  raycast(origin: Vector3Like, direction: Vector3Like, maxDistance: number): RaycastHit | null;

  /** Cast multiple rays in a cone pattern */
  raycastCone(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    coneAngle: number,
    rayCount: number,
  ): RaycastHit[];

  /** Find meshes intersecting a ray segment (for dithering) */
  findMeshesOnRay(origin: Vector3Like, target: Vector3Like, sweepRadius: number): MeshReference[];

  /** Check line-of-sight between two points */
  hasLineOfSight(from: Vector3Like, to: Vector3Like): boolean;

  /** Cast a ray upward to detect ceiling; returns distance or null */
  ceilingCheck(origin: Vector3Like, maxHeight: number): number | null;
}

// ─── Focus Target ────────────────────────────────────────────────────────────

/** Engine-agnostic focus target reference */
export interface FocusTarget {
  id: string;
  getPosition(): Vector3Like;
  isValid(): boolean;
}

// ─── Subsystem Interfaces ────────────────────────────────────────────────────


// NOTE: SettingsProfile is defined in its own module (SettingsProfile.ts).
// Subsystem interfaces reference it by import. For now we use a minimal
// forward-compatible type alias so this file compiles standalone.
// Once SettingsProfile.ts is created (task 1.2), subsystems will import
// the full interface from there.

/**
 * Placeholder for the full SettingsProfile interface.
 * Subsystem implementations will import the concrete type from './SettingsProfile'.
 */
export interface SettingsProfileLike {
  [key: string]: unknown;
}

// ─── IFramingController ──────────────────────────────────────────────────────

export interface IFramingController {
  readonly shoulderSide: ShoulderSide;
  readonly currentLateralOffset: number;
  readonly currentDistance: number;
  readonly currentHeightOffset: number;

  /** `deltaTime` is in seconds. */
  update(profile: SettingsProfileLike, pitch: number, isAiming: boolean, deltaTime: number): void;
  swapShoulder(): void;
  setShoulder(side: ShoulderSide): void;

  /** Returns computed framing values for this frame */
  getFraming(): { radius: number; heightOffset: number; lateralOffset: number };
}

// ─── IRotationFollow ─────────────────────────────────────────────────────────

export interface IRotationFollow {
  /** `deltaTime` is in seconds. */
  update(
    currentAzimuth: number,
    currentElevation: number,
    movementDirection: Vector3Like | null,
    verticalVelocity: number,
    hasManualInput: boolean,
    isStationary: boolean,
    profile: SettingsProfileLike,
    deltaTime: number,
    ceilingDistance?: number | null,
  ): { azimuth: number; elevation: number };
}

// ─── IAnticipationController ─────────────────────────────────────────────────

export interface IAnticipationController {
  /** Returns the world-space offset to apply to the follow target. `deltaTime` is in seconds. */
  update(
    movementDirection: Vector3Like | null,
    speed: number,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): Vector3Like;
}

// ─── IFocusSystem ────────────────────────────────────────────────────────────

export interface IFocusSystem {
  readonly isLocked: boolean;
  readonly lockTarget: FocusTarget | null;

  tryLockOn(
    playerPos: Vector3Like,
    candidates: FocusTarget[],
    profile: SettingsProfileLike,
  ): boolean;
  releaseLock(): void;

  /** `deltaTime` is in seconds. */
  update(
    playerPos: Vector3Like,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): { azimuth: number; elevation: number } | null;
}

// ─── IEffectsController ──────────────────────────────────────────────────────

export interface IEffectsController {
  /** Trigger a new camera shake */
  addShake(params: ShakeParams): void;

  /** `deltaTime` is in seconds. */
  update(
    profile: SettingsProfileLike,
    speed: number,
    pitch: number,
    deltaTime: number,
  ): { fovDelta: number; distanceDelta: number; shakeOffset: Vector3Like };
}

// ─── IDitheringSystem ────────────────────────────────────────────────────────

export interface IDitheringSystem {
  readonly ditheredMeshes: ReadonlySet<MeshReference>;

  /** `deltaTime` is in seconds. */
  update(
    cameraPosition: Vector3Like,
    followTarget: Vector3Like,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): void;

  dispose(): void;
}

// ─── ISplineController ───────────────────────────────────────────────────────

export interface ISplineController {
  readonly isActive: boolean;
  readonly isTimed: boolean;

  enterTethered(spline: SplinePath, playerPos: Vector3Like): void;
  enterTimed(spline: SplinePath): void;
  skip(): void;
  exit(): void;

  /** `deltaTime` is in seconds. */
  update(
    playerPos: Vector3Like,
    deltaTime: number,
  ): { position: Vector3Like; lookAt: Vector3Like } | null;
}

// ─── IFirstPersonController ──────────────────────────────────────────────────

export interface IFirstPersonController {
  /** `deltaTime` is in seconds. */
  update(
    speed: number,
    isSprinting: boolean,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): { headBobOffset: Vector3Like; viewmodelOffset: Vector3Like; viewmodelRotation: Vector3Like };
}

// ─── ICameraAnimationSystem ──────────────────────────────────────────────────

export interface CameraAnimationKeyframe {
  time: number;
  positionOffset: Vector3Like;
  rotationOffset: Vector3Like;
  fovOffset: number;
}

export interface CameraAnimation {
  name: string;
  keyframes: CameraAnimationKeyframe[];
  duration: number;
  blendInDuration: number;
  blendOutDuration: number;
  loop: boolean;
}

export interface ICameraAnimationSystem {
  readonly activeAnimations: ReadonlyArray<{ name: string; progress: number }>;

  play(animation: CameraAnimation, onComplete?: () => void, onInterrupt?: () => void): string;
  stop(animationId: string): void;
  stopAll(): void;

  /** Returns combined additive offset for this frame. `deltaTime` is in seconds. */
  update(deltaTime: number): { positionOffset: Vector3Like; rotationOffset: Vector3Like; fovOffset: number };
}

// ─── ICameraRegistry ─────────────────────────────────────────────────────────

export interface CameraInstanceConfig {
  name: string;
  position: Vector3Like;
  target: Vector3Like;
  fov: number;
}

export interface ICameraRegistry {
  readonly activeCameraName: string;

  register(instance: CameraInstanceConfig): void;
  unregister(name: string): void;
  switchCamera(name: string, blendDuration?: number): void;
  getCamera(name: string): CameraInstanceConfig | null;
}
