/**
 * Engine-agnostic camera runtime.
 *
 * Owns the frame pipeline, mode state and profile stack. An engine adapter
 * supplies a small backend (follow transform, pose application, optional
 * occlusion and dithering) plus a scene query, and gets the same behaviour the
 * Babylon orchestrator exposes without importing Babylon.
 */

import {
  type SettingsProfile,
  DEFAULT_PROFILES,
} from './SettingsProfile';
import { ProfileStack } from './ProfileStack';
import { FramingController } from './FramingController';
import { RotationFollow } from './RotationFollow';
import { AnticipationController } from './AnticipationController';
import { FocusSystem } from './FocusSystem';
import { EffectsController } from './EffectsController';
import { SplineController } from './SplineController';
import { FirstPersonController } from './FirstPersonController';
import { CameraAnimationSystem } from './CameraAnimationSystem';
import { CameraRegistry } from './CameraRegistry';
import {
  CINEMATIC_GROUND_CLEARANCE,
  CINEMATIC_GROUND_REST,
  cinematicGroundFloor,
  stepCinematicGroundClearance,
  type CinematicGroundState,
} from './CinematicGroundClearance';
import { CameraPipelineRuntime } from './CameraPipeline';
import { CinematicSequencePlugin, type CinematicSequence, type CinematicMarker } from './CinematicSequence';
import { CameraEventEmitter } from './CameraEvents';
import {
  resolveCameraAccessibility,
  type CameraAccessibilitySettings,
} from './CameraAccessibility';
import { WaterClearancePlugin } from './WaterClearancePlugin';
import { CAMERA_SCHEMA_VERSION, parseCameraSnapshot, type CameraStateSnapshot } from './CameraSchema';
import {
  lensVerticalFovDeg,
  resolveLensSettings,
  type LensSettings,
} from './LensModel';
import { FreeCameraController, type FreeCameraPose } from './FreeCameraController';
import type { CameraConfiner } from './CameraConfiner';
import type { XRStereoFrame } from './XRRig';
import { DEFAULT_CROUCH_SMOOTHING_TAU, stepCrouchAmount } from './CrouchSmoothing';
import { CameraMode } from './types';
import type {
  Vector3Like,
  FocusTarget,
  ShakeParams,
  SplinePath,
  CameraAnimation,
  DialogueCameraPose,
  EffectsMotion,
  ICameraSceneQuery,
  SettingsProfileLike,
  CameraPipelinePlugin,
  CameraPipelineStage,
  CameraFrameState,
  Perspective,
  ThirdPersonPivots,
} from './types';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

const PRIORITY_BASE = 0;
const PRIORITY_CYCLE = 5;
const PRIORITY_FIRST_PERSON = 6;
const FIRST_PERSON_PROFILE_NAME = 'first-person';
const PRIORITY_TIGHT_SPACE = 5.5;
const TIGHT_SPACE_PROFILE_NAME = 'tight-space';
const PRIORITY_COMBAT = 10;
const PRIORITY_VEHICLE = 20;

const NEAR_PLANE_THIRD_PERSON = 0.3;
const NEAR_PLANE_FIRST_PERSON = 0.05;
const FIRST_PERSON_EYE_HEIGHT = 3.2;
const CROUCH_EYE_DROP = 0.9;
const CROUCH_PIVOT_DROP = 0.7;
const FIRST_PERSON_PITCH_LIMIT = 85;
const FOLLOW_RATE_HORIZONTAL = 18;
const FOLLOW_RATE_VERTICAL = 9;
const FOLLOW_SNAP_DISTANCE = 12;
const PITCH_PULL_IN = 0.45;
const PITCH_PUSH_OUT = 0.12;
const PITCH_PIVOT_INFLUENCE = 0.2;
const PROXIMITY_HIDE_DISTANCE = 1.2;
const PROXIMITY_SHOW_DISTANCE = 1.4;

/** Input contract for the runtime. Deltas are per-frame degrees. */
export interface CameraRigInput {
  getMouseDeltaX(): number;
  getMouseDeltaY(): number;
  isAiming(): boolean;
}

/** A resolved camera transform for one frame. */
export interface CameraFrame {
  position: Vector3Like;
  target: Vector3Like;
  /** Vertical field of view, in degrees. */
  fovDeg: number;
  nearPlane: number;
  /** Roll in degrees, positive clockwise around the view direction. */
  rollDeg?: number;
  /** Optional up vector for free and 6DOF poses. */
  up?: Vector3Like;
  /** Resolved lens settings when the rig was configured with a lens. */
  lens?: LensSettings;
}

/** Engine adapter surface consumed by {@link CameraRig}. */
export interface CameraRigBackend {
  /** World position of the transform the camera follows. */
  getFollowPosition(): Vector3Like;
  /** Follow transform yaw in degrees, `atan2(x, z)` convention. */
  getFollowHeadingDeg(): number;
  /** Hide or show the followed avatar (first person, dialogue sheet). */
  setFollowVisible(visible: boolean): void;
  /** Apply the final pose for this frame. */
  applyFrame(frame: CameraFrame): void;
  /**
   * Optional collision resolution. Return the safe camera position for the
   * requested desired position, keeping `pivot` in view.
   */
  resolveOcclusion?(
    desiredPosition: Vector3Like,
    pivot: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3Like;
  /** Optional per-frame prop fade between camera and pivot. */
  updateDithering?(
    cameraPosition: Vector3Like,
    pivot: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): void;
  /** Restore props faded by {@link updateDithering}. */
  restoreDithering?(): void;
  /** Optional stereo/XR frame sink. */
  applyStereoFrame?(frame: XRStereoFrame): void;
}

/** Options for {@link CameraRig} and the camera systems built on it. */
/** Lightweight runtime metrics for debug panels and telemetry. */
export interface CameraRuntimeMetrics {
  frames: number;
  lastFrameMs: number;
  maxFrameMs: number;
  averageFrameMs: number;
  pluginStageRuns: number;
}

/** Options for constructing a CameraRig. */
export interface CameraRigOptions {
  /** Enables occlusion pull-in and prop fading. Omit it to skip both. */
  sceneQuery?: ICameraSceneQuery;
  /** Ground height at a world x, z. When given, the camera stays at least 0.5 above it. */
  getGroundHeight?: (x: number, z: number) => number;
  /** Water surface height at a world x, z, or null when there is no water. */
  getWaterLevel?: (x: number, z: number) => number | null;
  /** Direction the follow target is moving, or `null` when it is not. Rotation follow and anticipation read it. */
  getMovementDirection?: () => Vector3Like | null;
  /** Vertical velocity of the follow target. Rotation follow reads it. */
  getVerticalVelocity?: () => number;
  /** Current body motion for the body mount effect. */
  getMotion?: () => EffectsMotion | undefined;
  /** Optional camera position confiner. */
  confiner?: CameraConfiner;
  /** Occlusion query cadence in Hz. Omit or set 0 for every frame. */
  occlusionUpdateHz?: number;
  /** Extra profiles to register before the defaults are overridden. */
  profiles?: Record<string, SettingsProfile>;
  /** Start profile name. Defaults to `exploration`. */
  initialProfile?: string;
  /** First-person eye height above the follow target. Defaults to 3.2. */
  firstPersonEyeHeight?: number;
  /** Pivot heights for the close, medium and far presets. Defaults to 2.9, 2.9 and 3.2. */
  thirdPersonPivots?: Partial<ThirdPersonPivots>;
  /** Base exploration pivot height. Defaults to 2.9. `thirdPersonPivots.medium` wins when set. */
  explorationPivotHeight?: number;
  /** Player head height used by the water ceiling. Defaults to 3.2. */
  playerHeadHeight?: number;
  /** Accessibility settings for motion, shake, sensitivity and reduced motion. */
  accessibility?: Partial<CameraAccessibilitySettings>;
  /** Optional physical lens model. When set, its vertical FOV maps to the camera. */
  lens?: Partial<LensSettings>;
  /** Initial roll in degrees. */
  rollDeg?: number;
  /**
   * Screen-space handedness for mouse look. `right` (the default) is used by
   * three.js and PlayCanvas; `left` matches the original Babylon convention.
   */
  lookHandedness?: 'left' | 'right';
  /** Initial free-camera pose. */
  freePose?: FreeCameraPose;
  /**
   * Time constant for easing crouch changes, in seconds. Defaults to 0.12.
   * Set to 0 to snap; negative or non-finite values use the default.
   */
  crouchSmoothingTau?: number;
}

interface CinematicShot {
  azimuth: number;
  elevation: number;
  distance: number;
  fov: number;
  pan: number;
  crane: number;
  dolly: number;
}

const CINEMATIC_ANGLES: ReadonlyArray<CinematicShot> = [
  { azimuth: 25, elevation: 10, distance: 11.9, fov: 40, pan: 1.5, crane: 0, dolly: -0.26 },
  { azimuth: 95, elevation: 4, distance: 10.2, fov: 45, pan: -2.5, crane: 0.4, dolly: 0 },
  { azimuth: 160, elevation: -6, distance: 6.8, fov: 50, pan: 0, crane: 0.8, dolly: -0.14 },
  { azimuth: -40, elevation: 30, distance: 27.2, fov: 32, pan: 2, crane: 0, dolly: 0.34 },
  { azimuth: -110, elevation: 6, distance: 15.3, fov: 35, pan: 3, crane: 0, dolly: 0 },
  { azimuth: 200, elevation: 14, distance: 8.5, fov: 48, pan: 0, crane: -0.5, dolly: 0 },
  { azimuth: 0, elevation: 55, distance: 34, fov: 30, pan: -1.5, crane: 0, dolly: 0 },
  { azimuth: 135, elevation: 2, distance: 18.7, fov: 28, pan: 0, crane: 0, dolly: -0.51 },
];

const deepCloneProfile = (profile: SettingsProfile): SettingsProfile =>
  JSON.parse(JSON.stringify(profile)) as SettingsProfile;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const copy = (value: Vector3Like): Vector3Like => ({ x: value.x, y: value.y, z: value.z });

/**
 * Engine-agnostic camera runtime. It owns modes, presets, profiles and the per-frame pipeline,
 * and hands each resolved {@link CameraFrame} to a {@link CameraRigBackend}. `ThreeCameraSystem`
 * and `PlayCanvasCameraSystem` wrap it. Call `update(deltaTime)` once per frame. `deltaTime` is
 * in seconds and clamps at 100 ms. Angles in the public API are degrees.
 */
export class CameraRig {
  static readonly THIRD_PERSON_PRESETS = {
    close: { distance: 5.0, pivotHeight: 2.9, shoulder: 0.85, fov: 55 },
    medium: { distance: 8.0, pivotHeight: 2.9, shoulder: 1.0, fov: 55 },
    far: { distance: 13.0, pivotHeight: 3.2, shoulder: 0.7, fov: 55 },
  } as const;

  static readonly CYCLE_ORDER = [
    'close',
    'medium',
    'far',
    'first-person',
    'isometric',
    'cinematic',
  ] as const;

  static readonly DEFAULT_THIRD_PERSON_PIVOTS: Readonly<ThirdPersonPivots> = Object.freeze({
    close: 2.9,
    medium: 2.9,
    far: 3.2,
  });

  static readonly DEFAULT_EXPLORATION_PIVOT_HEIGHT = 2.9;
  static readonly DEFAULT_PLAYER_HEAD_HEIGHT = 3.2;

  private readonly _backend: CameraRigBackend;
  private readonly _input: CameraRigInput;
  private readonly _sceneQuery: ICameraSceneQuery | undefined;
  private readonly _getGroundHeight: ((x: number, z: number) => number) | undefined;
  private readonly _getMovementDirection: (() => Vector3Like | null) | undefined;
  private readonly _getVerticalVelocity: (() => number) | undefined;
  private readonly _getMotion: (() => EffectsMotion | undefined) | undefined;
  private readonly _getWaterLevel: ((x: number, z: number) => number | null) | undefined;
  private _confiner: CameraConfiner | undefined;
  private readonly _firstPersonEyeHeight: number;
  private readonly _thirdPersonPivots: Readonly<ThirdPersonPivots>;
  private readonly _explorationPivotHeight: number;
  private readonly _playerHeadHeight: number;
  private _accessibility: CameraAccessibilitySettings;
  private readonly _lens: LensSettings | undefined;
  private _rollDeg: number;
  private readonly _lookHandedness: 'left' | 'right';
  private readonly _freeCamera = new FreeCameraController();
  private readonly _metrics: CameraRuntimeMetrics = {
    frames: 0,
    lastFrameMs: 0,
    maxFrameMs: 0,
    averageFrameMs: 0,
    pluginStageRuns: 0,
  };

  private readonly _events = new CameraEventEmitter();
  private readonly _pipeline: CameraPipelineRuntime;
  private readonly _profileStack = new ProfileStack();
  private readonly _framingController = new FramingController();
  private readonly _rotationFollow = new RotationFollow();
  private readonly _anticipationController = new AnticipationController();
  private readonly _focusSystem = new FocusSystem();
  private readonly _effectsController = new EffectsController();
  private readonly _splineController = new SplineController();
  private readonly _firstPersonController = new FirstPersonController();
  private readonly _cameraAnimationSystem = new CameraAnimationSystem();
  private readonly _cameraRegistry = new CameraRegistry();

  private _activeMode: string = CameraMode.ThirdPerson;
  private _previousThirdPersonMode: string = CameraMode.ThirdPerson;
  private _isFirstPerson = false;
  private _firstPersonProfileActive = false;
  private _tightSpaceActive = false;
  private _crouchAmount = 0;
  private _crouchTarget = 0;
  private readonly _crouchSmoothingTau: number;
  private _invertX = false;
  private _invertY = false;
  private _cycleIndex = 1;
  private _isTransitioning = false;
  private _wasTransitioning = false;
  private _lastProfileName: string | null = null;
  private _lastFocusTargetId: string | null = null;
  private _lastOccluded = false;
  private _isUnderwater = false;
  private _underwaterDepth = 0;
  private _proximityHidden = false;
  private _cinematicGroundState: CinematicGroundState = CINEMATIC_GROUND_REST;

  private _preCinematicAzimuthDeg = NaN;
  private _preCinematicElevationDeg = 12;
  private _preIsometricAzimuthDeg = NaN;
  private _preIsometricElevationDeg = 12;

  private _azimuthDeg = 0;
  private _elevationDeg = 12;
  private _followTarget: Vector3Like;
  private _followTargetInitialized = false;
  private _playerSpeed = 0;
  private _lastRawTargetX = NaN;
  private _lastRawTargetZ = NaN;

  private _cinematicTimer = 0;
  private _cinematicAngleIndex = 0;
  private _cinematicShotDuration = 8;
  private _cinematicShotDistance = 0;
  private _cinematicShotFov = 0;

  private _rotationOverrideActive = false;
  private _rotationOverrideTargetAzimuth = 0;
  private _rotationOverrideTargetElevation = 0;
  private _rotationOverrideDuration = 0;
  private _rotationOverrideElapsed = 0;
  private _rotationOverrideStartAzimuth = 0;
  private _rotationOverrideStartElevation = 0;

  private _dialogueActive = false;
  private _dialogueBlendingOut = false;
  private _dialoguePose: DialogueCameraPose | null = null;
  private _dialogueBlendElapsed = 0;
  private _dialogueBlendDuration = 0.6;
  private _dialogueHidePlayer = false;
  private _dialogueFrom: CameraFrame | null = null;

  private _lastFrame: CameraFrame = {
    position: { x: 0, y: 0, z: 0 },
    target: { x: 0, y: 0, z: 0 },
    fovDeg: 55,
    nearPlane: NEAR_PLANE_THIRD_PERSON,
  };
  private _desiredPos: Vector3Like = { x: 0, y: 0, z: 0 };
  private _pivot: Vector3Like = { x: 0, y: 0, z: 0 };
  private _cameraPos: Vector3Like = { x: 0, y: 0, z: 0 };
  private _targetPos: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchHeadPosition: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _frameState: CameraFrameState = {
    position: { x: 0, y: 0, z: 0 },
    target: { x: 0, y: 0, z: 0 },
    followTarget: { x: 0, y: 0, z: 0 },
    headPosition: { x: 0, y: 0, z: 0 },
    fovDeg: 55,
    mode: CameraMode.ThirdPerson,
    isCinematic: false,
    isFirstPerson: false,
    underwater: false,
    underwaterDepth: 0,
  };

  verboseLogging = false;
  private _logTimer = 0;

  constructor(
    backend: CameraRigBackend,
    input: CameraRigInput,
    options: CameraRigOptions = {},
  ) {
    this._backend = backend;
    this._input = input;
    this._sceneQuery = options.sceneQuery;
    this._getGroundHeight = options.getGroundHeight;
    this._getWaterLevel = options.getWaterLevel;
    this._getMovementDirection = options.getMovementDirection;
    this._getVerticalVelocity = options.getVerticalVelocity;
    this._getMotion = options.getMotion;
    this._confiner = options.confiner;
    this._crouchSmoothingTau =
      typeof options.crouchSmoothingTau === 'number' &&
      Number.isFinite(options.crouchSmoothingTau) &&
      options.crouchSmoothingTau >= 0
        ? options.crouchSmoothingTau
        : DEFAULT_CROUCH_SMOOTHING_TAU;

    this._firstPersonEyeHeight = finiteOr(
      options.firstPersonEyeHeight,
      FIRST_PERSON_EYE_HEIGHT,
    );
    const requestedPivots = options.thirdPersonPivots;
    const defaults = CameraRig.DEFAULT_THIRD_PERSON_PIVOTS;
    const close = finiteOr(requestedPivots?.close, defaults.close);
    const medium = finiteOr(requestedPivots?.medium, defaults.medium);
    const far = finiteOr(requestedPivots?.far, defaults.far);
    this._thirdPersonPivots = Object.freeze({ close, medium, far });
    const mediumWasSet =
      typeof requestedPivots?.medium === 'number' && Number.isFinite(requestedPivots.medium);
    this._explorationPivotHeight = mediumWasSet
      ? medium
      : finiteOr(options.explorationPivotHeight, CameraRig.DEFAULT_EXPLORATION_PIVOT_HEIGHT);
    this._playerHeadHeight = finiteOr(
      options.playerHeadHeight,
      CameraRig.DEFAULT_PLAYER_HEAD_HEIGHT,
    );
    this._accessibility = resolveCameraAccessibility(options.accessibility);
    this._invertX = this._accessibility.invertX;
    this._invertY = this._accessibility.invertY;
    this._lens = options.lens ? resolveLensSettings(options.lens) : undefined;
    this._rollDeg = finiteOr(options.rollDeg, 0);
    this._lookHandedness = options.lookHandedness === 'left' ? 'left' : 'right';
    this._freeCamera.setPose(options.freePose ?? null);

    this._pipeline = new CameraPipelineRuntime({
      onError: (plugin, stage, kind, error) => {
        this._events.emit('pluginError', { pluginId: plugin.id, stage, kind, error });
      },
    });

    for (const [name, profile] of Object.entries(DEFAULT_PROFILES)) {
      if (name === 'exploration') {
        const exploration = deepCloneProfile(profile);
        exploration.framing.pivotHeight = this._explorationPivotHeight;
        this._profileStack.register(name, exploration);
      } else {
        this._profileStack.register(name, profile);
      }
    }
    for (const [name, profile] of Object.entries(options.profiles ?? {})) {
      this._profileStack.register(name, profile);
    }

    const fpProfile = deepCloneProfile(options.profiles?.[FIRST_PERSON_PROFILE_NAME] ?? DEFAULT_PROFILES.exploration);
    fpProfile.name = FIRST_PERSON_PROFILE_NAME;
    fpProfile.rotation.minPitch = -FIRST_PERSON_PITCH_LIMIT;
    fpProfile.rotation.maxPitch = FIRST_PERSON_PITCH_LIMIT;
    this._profileStack.register(fpProfile.name, fpProfile);

    const tightProfile = deepCloneProfile(DEFAULT_PROFILES.exploration);
    tightProfile.name = TIGHT_SPACE_PROFILE_NAME;
    tightProfile.framing.cameraDistance = 2.4;
    tightProfile.framing.pivotHeight = 2.4;
    tightProfile.framing.cameraOffset.x = 0.55;
    tightProfile.framing.baseFov = 60;
    this._profileStack.register(tightProfile.name, tightProfile);

    const initialProfile = options.initialProfile ?? 'exploration';
    this._profileStack.push(initialProfile, PRIORITY_BASE);

    if (this._getWaterLevel) {
      this._pipeline.addPlugin(new WaterClearancePlugin({ getWaterLevel: this._getWaterLevel }));
    }
    this._applyAccessibility();

    this._followTarget = copy(backend.getFollowPosition());
    this._followTargetInitialized = true;
    this._lastFrame.position = copy(this._followTarget);
    this._lastFrame.target = copy(this._followTarget);
    this._lastProfileName = this._profileStack.activeProfileName;
  }

  get activeMode(): string {
    return this._activeMode;
  }

  get isTransitioning(): boolean {
    return this._isTransitioning;
  }

  get profileStack(): ProfileStack {
    return this._profileStack;
  }

  get focusSystem(): FocusSystem {
    return this._focusSystem;
  }

  get splineController(): SplineController {
    return this._splineController;
  }

  get effectsController(): EffectsController {
    return this._effectsController;
  }

  get framingController(): FramingController {
    return this._framingController;
  }

  get cameraAnimationSystem(): CameraAnimationSystem {
    return this._cameraAnimationSystem;
  }

  get cameraRegistry(): CameraRegistry {
    return this._cameraRegistry;
  }

  get crouchAmount(): number {
    return this._crouchAmount;
  }

  get crouchSmoothingTau(): number {
    return this._crouchSmoothingTau;
  }

  get isDialogueShotActive(): boolean {
    return this._dialogueActive;
  }

  get strain(): number {
    return this._effectsController.strain;
  }

  get motionScale(): number {
    return this._effectsController.motionScale;
  }

  get bodyMountOverride(): boolean | null {
    return this._effectsController.bodyMountOverride;
  }

  get lastShakeOffset(): Vector3Like {
    return this._effectsController.lastShakeOffset;
  }

  getDebugState(): {
    distance: number;
    fovDeg: number;
    azimuthDeg: number;
    elevationDeg: number;
    mode: string;
    isFirstPerson: boolean;
    isCinematic: boolean;
    tightSpace: boolean;
    dialogue: boolean;
    focusTargetId: string | null;
    avatarHidden: boolean;
    followTarget: Vector3Like;
  } {
    const dx = this._lastFrame.position.x - this._lastFrame.target.x;
    const dy = this._lastFrame.position.y - this._lastFrame.target.y;
    const dz = this._lastFrame.position.z - this._lastFrame.target.z;
    return {
      distance: Math.hypot(dx, dy, dz),
      fovDeg: this._lastFrame.fovDeg,
      azimuthDeg: this._azimuthDeg,
      elevationDeg: this._elevationDeg,
      mode: this._activeMode,
      isFirstPerson: this._isFirstPerson,
      isCinematic: this._activeMode === CameraMode.Cinematic,
      tightSpace: this._tightSpaceActive,
      dialogue: this._dialogueActive,
      focusTargetId: this._lastFocusTargetId,
      avatarHidden: this.followHidden,
      followTarget: copy(this._followTarget),
    };
  }

  /** Typed lifecycle events. */
  get events(): CameraEventEmitter {
    return this._events;
  }

  /** Registered pipeline plugins in execution order. */
  get plugins(): readonly CameraPipelinePlugin[] {
    return this._pipeline.plugins;
  }

  get firstPersonEyeHeight(): number {
    return this._firstPersonEyeHeight;
  }

  get thirdPersonPivots(): Readonly<ThirdPersonPivots> {
    return this._thirdPersonPivots;
  }

  get explorationPivotHeight(): number {
    return this._explorationPivotHeight;
  }

  get playerHeadHeight(): number {
    return this._playerHeadHeight;
  }

  get accessibility(): Readonly<CameraAccessibilitySettings> {
    return this._accessibility;
  }

  get metrics(): Readonly<CameraRuntimeMetrics> {
    return this._metrics;
  }

  resetMetrics(): void {
    this._metrics.frames = 0;
    this._metrics.lastFrameMs = 0;
    this._metrics.maxFrameMs = 0;
    this._metrics.averageFrameMs = 0;
    this._metrics.pluginStageRuns = 0;
  }

  get lens(): Readonly<LensSettings> | undefined {
    return this._lens;
  }

  get rollDeg(): number {
    return this._rollDeg;
  }

  get freePose(): FreeCameraPose | null {
    return this._freeCamera.pose;
  }

  setRoll(rollDeg: number): void {
    if (Number.isFinite(rollDeg)) this._rollDeg = rollDeg;
  }

  setFreePose(pose: FreeCameraPose | null): void {
    this._freeCamera.setPose(pose);
  }

  get followHidden(): boolean {
    return this._proximityHidden ||
      (this._isFirstPerson && !this._dialogueActive) ||
      (this._dialogueActive && this._dialogueHidePlayer);
  }

  isUnderwater(): boolean {
    return this._isUnderwater;
  }

  getUnderwaterDepth(): number {
    return this._underwaterDepth;
  }

  addPlugin(plugin: CameraPipelinePlugin): void {
    this._pipeline.addPlugin(plugin);
  }

  removePlugin(id: string): void {
    this._pipeline.removePlugin(id);
  }

  /** Activate a data-driven cinematic sequence in cinematic mode. */
  playCinematicSequence(
    sequence: CinematicSequence,
    options: { autoplay?: boolean; onMarker?: (marker: CinematicMarker) => void } = {},
  ): void {
    if (this._activeMode !== CameraMode.Cinematic) this.setMode(CameraMode.Cinematic);
    this.removePlugin('cinematic-sequence');
    this.addPlugin(
      new CinematicSequencePlugin({
        sequence,
        autoplay: options.autoplay,
        onMarker: (marker) => {
          this._events.emit('cinematicMarker', {
            sequenceId: sequence.id,
            markerId: marker.id,
            time: marker.time,
          });
          options.onMarker?.(marker);
        },
      }),
    );
  }

  stopCinematicSequence(): void {
    this.removePlugin('cinematic-sequence');
  }

  setAccessibility(settings: Partial<CameraAccessibilitySettings>): void {
    this._accessibility = resolveCameraAccessibility({ ...this._accessibility, ...settings });
    this._invertX = this._accessibility.invertX;
    this._invertY = this._accessibility.invertY;
    this._applyAccessibility();
  }

  setConfiner(confiner: CameraConfiner | null): void {
    this._confiner = confiner ?? undefined;
  }

  /** Apply a stereo/XR frame through the backend when it supports stereo. */
  applyStereoFrame(frame: XRStereoFrame): boolean {
    if (!this._backend.applyStereoFrame) return false;
    try {
      this._backend.applyStereoFrame(frame);
      return true;
    } catch {
      return false;
    }
  }

  setStrain(value: number): void {
    this._effectsController.setStrain(value);
  }

  setMotionScale(value: number): void {
    this._effectsController.setMotionScale(value);
  }

  setBodyMountOverride(enabled: boolean | null): void {
    this._effectsController.setBodyMountOverride(enabled);
  }

  captureSnapshot(perspective?: Perspective): CameraStateSnapshot {
    const pluginState: Record<string, unknown> = {};
    for (const plugin of this._pipeline.plugins) {
      if (!plugin.serialize) continue;
      try {
        pluginState[plugin.id] = plugin.serialize();
      } catch {
        // Snapshot capture must not break the frame or the rest of the capture.
      }
    }
    return {
      schemaVersion: CAMERA_SCHEMA_VERSION,
      mode: this._activeMode,
      profileStack: this._profileStack.entries.map((entry) => ({ ...entry })),
      azimuthDeg: this._azimuthDeg,
      elevationDeg: this._elevationDeg,
      followTarget: copy(this._followTarget),
      crouchAmount: this._crouchAmount,
      tightSpace: this._tightSpaceActive,
      firstPerson: this._isFirstPerson,
      underwater: this._isUnderwater,
      underwaterDepth: this._underwaterDepth,
      perspective,
      pluginIds: this._pipeline.plugins.map((plugin) => plugin.id),
      frame: {
        position: copy(this._lastFrame.position),
        target: copy(this._lastFrame.target),
        fovDeg: this._lastFrame.fovDeg,
        rollDeg: this._lastFrame.rollDeg,
      },
      ...(Object.keys(pluginState).length > 0 ? { pluginState } : {}),
    };
  }

  restoreSnapshot(snapshot: CameraStateSnapshot): boolean {
    const parsed = parseCameraSnapshot(snapshot);
    if (parsed instanceof Error) return false;
    this._activeMode = parsed.mode;
    this._isFirstPerson = parsed.firstPerson;
    this._tightSpaceActive = parsed.tightSpace;
    this._crouchAmount = parsed.crouchAmount;
    this._crouchTarget = parsed.crouchAmount;
    this._azimuthDeg = parsed.azimuthDeg;
    this._elevationDeg = parsed.elevationDeg;
    this._followTarget = copy(parsed.followTarget);
    this._followTargetInitialized = true;
    this._isUnderwater = parsed.underwater;
    this._underwaterDepth = parsed.underwaterDepth;
    this._profileStack.restore(parsed.profileStack, 0);
    this._lastProfileName = this._profileStack.activeProfileName;
    if (parsed.pluginState) {
      for (const plugin of this._pipeline.plugins) {
        if (!plugin.restore || !(plugin.id in parsed.pluginState)) continue;
        try {
          plugin.restore(parsed.pluginState[plugin.id]);
        } catch {
          // Restore is best effort per plugin.
        }
      }
    }
    this._syncVisibility();
    return true;
  }

  get cycleStep(): string {
    return CameraRig.CYCLE_ORDER[this._currentCycleIndex()];
  }

  getFollowTargetWorldPosition(): Vector3Like {
    return copy(this._followTarget);
  }

  setMode(modeName: string, transitionDuration = 0.4): void {
    if (!Object.values(CameraMode).includes(modeName as CameraMode)) return;
    const previousMode = this._activeMode;
    this._activeMode = modeName;
    if (previousMode === CameraMode.Cinematic && modeName !== CameraMode.Cinematic) {
      this._cinematicGroundState = CINEMATIC_GROUND_REST;
    }

    if (modeName === CameraMode.FirstPerson) {
      this._isFirstPerson = true;
      this._alignFirstPersonView();
    } else if (previousMode === CameraMode.FirstPerson) {
      this._isFirstPerson = false;
    }
    if (modeName === CameraMode.Isometric) {
      this._enterIsometric();
    } else if (previousMode === CameraMode.Isometric) {
      this._leaveIsometric();
    }
    this._syncVisibility();
    this._switchProfileForMode(modeName as CameraMode, transitionDuration);
    if (modeName === CameraMode.Cinematic) this._beginCinematic();
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }
  }

  cycleThirdPerson(): void {
    const previousMode = this._activeMode;
    const steps = CameraRig.CYCLE_ORDER;
    const nextIndex = (this._currentCycleIndex() + 1) % steps.length;
    const nextMode = steps[nextIndex];
    if (this._activeMode === CameraMode.Cinematic) this._endCinematic();
    this._leaveIsometric();
    this._cycleIndex = nextIndex;

    this._profileStack.pop('exploration-close', 0);
    this._profileStack.pop('exploration-medium', 0);
    this._profileStack.pop('exploration-far', 0);
    this._profileStack.pop('isometric', 0);
    this._profileStack.pop('cinematic', 0);

    switch (nextMode) {
      case 'close':
      case 'medium':
      case 'far':
        this._isFirstPerson = false;
        this._activeMode = CameraMode.ThirdPerson;
        this._pushPreset(nextMode);
        break;
      case 'first-person':
        this._isFirstPerson = true;
        this._activeMode = CameraMode.FirstPerson;
        this._alignFirstPersonView();
        break;
      case 'isometric':
        this._isFirstPerson = false;
        this._activeMode = CameraMode.Isometric;
        this._profileStack.push('isometric', PRIORITY_CYCLE, 0);
        this._enterIsometric();
        break;
      case 'cinematic':
        this._isFirstPerson = false;
        this._activeMode = CameraMode.Cinematic;
        this._profileStack.push('cinematic', PRIORITY_CYCLE, 0);
        this._beginCinematic();
        break;
    }
    this._syncVisibility();
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }
  }

  setThirdPersonPreset(preset: 'close' | 'medium' | 'far'): void {
    const previousMode = this._activeMode;
    if (this._activeMode === CameraMode.Cinematic) this._endCinematic();
    this._leaveIsometric();
    this._isFirstPerson = false;
    this._activeMode = CameraMode.ThirdPerson;
    this._cycleIndex = CameraRig.CYCLE_ORDER.indexOf(preset);
    this._profileStack.pop('exploration-close', 0);
    this._profileStack.pop('exploration-medium', 0);
    this._profileStack.pop('exploration-far', 0);
    this._profileStack.pop('isometric', 0);
    this._profileStack.pop('cinematic', 0);
    this._pushPreset(preset);
    this._syncVisibility();
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }
  }

  toggleFirstPerson(): void {
    if (this._activeMode === CameraMode.FirstPerson) {
      this.setMode(this._previousThirdPersonMode, 0.3);
    } else {
      this._previousThirdPersonMode = this._activeMode;
      this.setMode(CameraMode.FirstPerson, 0.3);
    }
  }

  toggleCinematic(): void {
    if (this._activeMode === CameraMode.Cinematic) {
      this._endCinematic();
      this.setMode(this._previousThirdPersonMode, 0.4);
    } else {
      if (
        this._activeMode === CameraMode.ThirdPerson ||
        this._activeMode === CameraMode.Isometric
      ) {
        this._previousThirdPersonMode = this._activeMode;
      }
      this.setMode(CameraMode.Cinematic, 0.4);
    }
  }

  setCrouchAmount(amount: number): void {
    this._crouchTarget = clamp(amount, 0, 1);
  }

  setTightSpace(active: boolean, transitionDuration = 0.35): void {
    if (this._tightSpaceActive === active) return;
    this._tightSpaceActive = active;
    if (active) {
      this._profileStack.push(TIGHT_SPACE_PROFILE_NAME, PRIORITY_TIGHT_SPACE, transitionDuration);
    } else {
      this._profileStack.pop(TIGHT_SPACE_PROFILE_NAME, transitionDuration);
    }
  }

  setInvertX(invert: boolean): void {
    this._invertX = invert;
  }

  setInvertY(invert: boolean): void {
    this._invertY = invert;
  }

  setRotation(azimuth: number, elevation: number, duration: number): void {
    this._rotationOverrideActive = true;
    this._rotationOverrideTargetAzimuth = azimuth;
    this._rotationOverrideTargetElevation = elevation;
    this._rotationOverrideDuration = Math.max(0, duration);
    this._rotationOverrideElapsed = 0;
    this._rotationOverrideStartAzimuth = this._azimuthDeg;
    this._rotationOverrideStartElevation = this._elevationDeg;
  }

  resetBehindPlayer(duration: number, headingRad = 0): void {
    this.setRotation(headingRad * RAD_TO_DEG + 180, this._elevationDeg, duration);
  }

  pushProfile(name: string, priority: number, blendDuration?: number): void {
    this._profileStack.push(name, priority, blendDuration);
  }

  popProfile(name: string, blendDuration?: number): void {
    this._profileStack.pop(name, blendDuration);
  }

  registerProfile(name: string, profile: SettingsProfile): void {
    this._profileStack.register(name, profile);
  }

  addShake(params: ShakeParams): void {
    this._effectsController.addShake(params);
  }

  tryLockOn(candidates: FocusTarget[]): boolean {
    const profile = this._profileStack.activeProfile as unknown as SettingsProfileLike;
    return this._focusSystem.tryLockOn(this._backend.getFollowPosition(), candidates, profile);
  }

  releaseLock(): void {
    this._focusSystem.releaseLock();
  }

  enterTetheredSpline(spline: SplinePath): void {
    this._splineController.enterTethered(spline, this._backend.getFollowPosition());
  }

  enterTimedSpline(spline: SplinePath): void {
    this._splineController.enterTimed(spline);
  }

  exitSpline(): void {
    this._splineController.exit();
  }

  swapShoulder(): void {
    this._framingController.swapShoulder();
  }

  playAnimation(
    animation: CameraAnimation,
    onComplete?: () => void,
    onInterrupt?: () => void,
  ): string {
    return this._cameraAnimationSystem.play(animation, onComplete, onInterrupt);
  }

  stopAnimation(id: string): void {
    this._cameraAnimationSystem.stop(id);
  }

  stopAllAnimations(): void {
    this._cameraAnimationSystem.stopAll();
  }

  /**
   * Take over the camera with a framed shot, or release it with `null`.
   * The transition blends from the live pose.
   */
  setDialogueShot(
    pose: DialogueCameraPose | null,
    transitionSeconds = 0.6,
    options?: { hidePlayer?: boolean },
  ): void {
    if (pose) {
      if (!this._dialogueActive) {
        this._dialogueFrom = copyFrame(this._lastFrame);
        this._dialogueBlendElapsed = 0;
        this._dialogueActive = true;
        this._dialogueBlendingOut = false;
        this._proximityHidden = false;
        this._events.emit('dialogueStarted', { hidePlayer: options?.hidePlayer ?? false });
      }
      if (this._dialogueBlendingOut) {
        this._dialogueFrom = copyFrame(this._lastFrame);
        this._dialogueBlendElapsed = 0;
        this._dialogueBlendingOut = false;
      }
      this._dialoguePose = pose;
      this._dialogueBlendDuration = Math.max(0, transitionSeconds);
      this._dialogueHidePlayer = options?.hidePlayer ?? false;
    } else if (this._dialogueActive) {
      this._dialogueFrom = copyFrame(this._lastFrame);
      this._dialogueBlendElapsed = 0;
      this._dialogueBlendingOut = true;
      this._dialogueBlendDuration = Math.max(0, transitionSeconds);
    }
    this._syncVisibility();
  }

  update(deltaTime: number): void {
    const frameStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = Math.min(deltaTime, 0.1);

    this._crouchAmount = stepCrouchAmount(
      this._crouchAmount,
      this._crouchTarget,
      dt,
      this._crouchSmoothingTau,
    );

    this._syncFirstPersonProfile();
    this._samplePlayerSpeed(dt);
    this._syncVisibility();

    let profile: SettingsProfile;
    try {
      profile = this._profileStack.getBlendedProfile(dt);
      this._isTransitioning = this._profileStack.isTransitioning;
    } catch {
      profile = DEFAULT_PROFILES.exploration;
    }
    const profileLike = profile as unknown as SettingsProfileLike;
    const isCinematic = this._activeMode === CameraMode.Cinematic;
    const transitioning = this._profileStack.isTransitioning;
    if (transitioning && !this._wasTransitioning) {
      this._events.emit('transitionStarted', {});
    } else if (!transitioning && this._wasTransitioning) {
      this._events.emit('transitionCompleted', {});
    }
    this._wasTransitioning = transitioning;
    const profileName = this._profileStack.activeProfileName;
    if (profileName !== this._lastProfileName) {
      this._events.emit('profileChanged', { name: profileName, previous: this._lastProfileName });
      this._lastProfileName = profileName;
    }
    this._syncFrameState(isCinematic);
    this._frameState.profileName = profile.name;
    this._runPlugins('afterProfile', dt);

    let mouseDeltaX = 0;
    let mouseDeltaY = 0;
    let isAiming = false;
    try {
      mouseDeltaX = this._input.getMouseDeltaX();
      mouseDeltaY = this._input.getMouseDeltaY();
      isAiming = this._input.isAiming();
    } catch {
      // Input is optional; a broken adapter must not stop the frame.
    }
    if (this._invertX) mouseDeltaX = -mouseDeltaX;
    if (this._invertY) mouseDeltaY = -mouseDeltaY;
    const hasManualInput = Math.abs(mouseDeltaX) > 0.001 || Math.abs(mouseDeltaY) > 0.001;

    if (this._activeMode === CameraMode.Cinematic) {
      this._cinematicTimer += dt;
      if (this._cinematicTimer >= this._cinematicShotDuration) {
        this._cinematicTimer = 0;
        this._cinematicShotDuration = 6 + Math.random() * 4;
        this._cinematicAngleIndex =
          (this._cinematicAngleIndex + 1) % CINEMATIC_ANGLES.length;
        this._cutToCinematicShot(this._cinematicAngleIndex);
      }
      const shot = CINEMATIC_ANGLES[this._cinematicAngleIndex];
      this._azimuthDeg += shot.pan * dt;
      this._elevationDeg = clamp(this._elevationDeg + shot.crane * dt, -15, 75);
      this._cinematicShotDistance = Math.max(4, this._cinematicShotDistance + shot.dolly * dt);
    } else {
      this._cinematicTimer = 0;
    }

    if (this._activeMode !== CameraMode.Cinematic) {
      if (this._rotationOverrideActive) {
        if (hasManualInput) {
          this._rotationOverrideActive = false;
        } else {
          this._rotationOverrideElapsed += dt;
          const t = this._rotationOverrideDuration > 0
            ? Math.min(this._rotationOverrideElapsed / this._rotationOverrideDuration, 1)
            : 1;
          const s = t * t * (3 - 2 * t);
          this._azimuthDeg =
            this._rotationOverrideStartAzimuth +
            (this._rotationOverrideTargetAzimuth - this._rotationOverrideStartAzimuth) * s;
          this._elevationDeg =
            this._rotationOverrideStartElevation +
            (this._rotationOverrideTargetElevation - this._rotationOverrideStartElevation) * s;
          if (t >= 1) this._rotationOverrideActive = false;
        }
      }

      if (!this._rotationOverrideActive || hasManualInput) {
        if (!this._rotationOverrideActive) {
          const lookSign = this._lookHandedness === 'left' ? 1 : -1;
          this._azimuthDeg += mouseDeltaX * lookSign;
          this._elevationDeg += mouseDeltaY;
        }
        if (!this._rotationOverrideActive) {
          try {
            const movementDir = this._getMovementDirection?.() ?? null;
            const verticalVelocity = this._getVerticalVelocity?.() ?? 0;
            let ceilingDistance: number | null = null;
            if (this._sceneQuery && profile.rotation.enableCeilingAnticipation) {
              const position = this._backend.getFollowPosition();
              ceilingDistance = this._sceneQuery.ceilingCheck(
                position,
                profile.rotation.ceilingUpCheckDistance,
              );
            }
            const rotation = this._rotationFollow.update(
              this._azimuthDeg,
              this._elevationDeg,
              movementDir,
              verticalVelocity,
              hasManualInput,
              movementDir === null,
              profileLike,
              dt,
              ceilingDistance,
            );
            this._azimuthDeg = rotation.azimuth;
            this._elevationDeg = rotation.elevation;
          } catch {
            // Rotation follow is optional for this frame.
          }
        }
      }
    }

    this._frameState.azimuthDeg = this._azimuthDeg;
    this._frameState.elevationDeg = this._elevationDeg;
    this._runPlugins('afterRotation', dt);
    this._adoptStateAngles();

    let anticipationOffset: Vector3Like = { x: 0, y: 0, z: 0 };
    try {
      anticipationOffset = this._anticipationController.update(
        this._getMovementDirection?.() ?? null,
        this._playerSpeed,
        profileLike,
        dt,
      );
    } catch {
      // Keep zero offset.
    }

    let radius = profile.framing.cameraDistance;
    let heightOffset = profile.framing.pivotHeight;
    let lateralOffset = 0;
    try {
      this._framingController.update(
        profileLike,
        this._elevationDeg * DEG_TO_RAD,
        isAiming,
        dt,
      );
      const framing = this._framingController.getFraming();
      radius = framing.radius;
      heightOffset =
        profile.framing.pivotHeight + framing.heightOffset * PITCH_PIVOT_INFLUENCE;
      heightOffset -= CROUCH_PIVOT_DROP * this._crouchAmount;
      lateralOffset = framing.lateralOffset;

      const elevation = this._elevationDeg;
      const minPitch = profile.rotation.minPitch;
      const maxPitch = profile.rotation.maxPitch;
      if (elevation < 0 && minPitch < 0) {
        radius *= 1 - PITCH_PULL_IN * Math.min(1, elevation / minPitch);
      } else if (elevation > 0 && maxPitch > 0) {
        radius *= 1 + PITCH_PUSH_OUT * Math.min(1, elevation / maxPitch);
      }
    } catch {
      // Use profile defaults.
    }

    this._frameState.radius = radius;
    this._frameState.heightOffset = heightOffset;
    this._frameState.lateralOffset = lateralOffset;
    this._runPlugins('afterFraming', dt);
    const hookRadius = this._frameState.radius;
    if (typeof hookRadius === 'number' && Number.isFinite(hookRadius)) radius = Math.max(0, hookRadius);
    const hookHeight = this._frameState.heightOffset;
    if (typeof hookHeight === 'number' && Number.isFinite(hookHeight)) heightOffset = hookHeight;
    const hookLateral = this._frameState.lateralOffset;
    if (typeof hookLateral === 'number' && Number.isFinite(hookLateral)) lateralOffset = hookLateral;

    let fovDelta = 0;
    let distanceDelta = 0;
    let shakeOffset: Vector3Like = { x: 0, y: 0, z: 0 };
    try {
      const motion = this._getMotion?.();
      const effects = this._effectsController.update(
        profileLike,
        this._playerSpeed,
        this._elevationDeg * DEG_TO_RAD,
        dt,
        motion,
      );
      const fovScale = this._accessibility.reducedMotion ? 0 : this._accessibility.fovSpeedScale;
      const shakeScale = this._accessibility.reducedMotion ? 0 : this._accessibility.shakeScale;
      fovDelta = effects.fovDelta * fovScale;
      distanceDelta = effects.distanceDelta;
      shakeOffset = {
        x: effects.shakeOffset.x * shakeScale,
        y: effects.shakeOffset.y * shakeScale,
        z: effects.shakeOffset.z * shakeScale,
      };
    } catch {
      // Keep zero effects.
    }

    this._runPlugins('afterEffects', dt);

    try {
      const playerPos = this._backend.getFollowPosition();
      let hasLineOfSight = true;
      if (this._sceneQuery && this._focusSystem.lockTarget) {
        hasLineOfSight = this._sceneQuery.hasLineOfSight(
          playerPos,
          this._focusSystem.lockTarget.getPosition(),
        );
      }
      this._focusSystem.setLineOfSight(hasLineOfSight);
      this._focusSystem.setManualInputActive(hasManualInput);
      const focus = this._focusSystem.update(playerPos, profileLike, dt);
      if (focus) {
        this._azimuthDeg = focus.azimuth;
        this._elevationDeg = focus.elevation;
      }
    } catch {
      // Focus is optional.
    }
    const lockedId = this._focusSystem.lockTarget?.id ?? null;
    if (lockedId !== this._lastFocusTargetId) {
      if (lockedId) this._events.emit('focusLocked', { targetId: lockedId });
      else this._events.emit('focusReleased', { targetId: this._lastFocusTargetId });
      this._lastFocusTargetId = lockedId;
    }

    this._frameState.azimuthDeg = this._azimuthDeg;
    this._frameState.elevationDeg = this._elevationDeg;
    this._runPlugins('afterFocus', dt);
    this._adoptStateAngles();

    let headBobOffset: Vector3Like = { x: 0, y: 0, z: 0 };
    if (this._isFirstPerson) {
      try {
        headBobOffset = this._firstPersonController.update(
          this._playerSpeed,
          this._playerSpeed > 6,
          profileLike,
          dt,
        ).headBobOffset;
      } catch {
        // No bob this frame.
      }
    }

    this._runPlugins('afterFirstPerson', dt);

    const rawTarget = this._backend.getFollowPosition();
    const fdx = rawTarget.x - this._followTarget.x;
    const fdy = rawTarget.y - this._followTarget.y;
    const fdz = rawTarget.z - this._followTarget.z;
    if (
      !this._followTargetInitialized ||
      fdx * fdx + fdy * fdy + fdz * fdz > FOLLOW_SNAP_DISTANCE * FOLLOW_SNAP_DISTANCE
    ) {
      this._followTarget = copy(rawTarget);
      this._followTargetInitialized = true;
    } else if (this._isFirstPerson) {
      this._followTarget = copy(rawTarget);
    } else {
      const th = 1 - Math.exp(-FOLLOW_RATE_HORIZONTAL * dt);
      const tv = 1 - Math.exp(-FOLLOW_RATE_VERTICAL * dt);
      this._followTarget.x += fdx * th;
      this._followTarget.y += fdy * tv;
      this._followTarget.z += fdz * th;
    }

    const effectiveTargetX = this._followTarget.x + anticipationOffset.x;
    const effectiveTargetY = this._followTarget.y + anticipationOffset.y;
    const effectiveTargetZ = this._followTarget.z + anticipationOffset.z;

    this._syncFrameState(isCinematic);
    this._runPlugins('beforeUpdate', dt);

    const effectiveRadius = isCinematic
      ? this._cinematicShotDistance
      : radius + distanceDelta;
    const azRad = this._azimuthDeg * DEG_TO_RAD;
    const elRad = this._elevationDeg * DEG_TO_RAD;
    const shoulderX = this._isFirstPerson ? 0 : -lateralOffset * Math.cos(azRad);
    const shoulderZ = this._isFirstPerson ? 0 : lateralOffset * Math.sin(azRad);

    if (this._isFirstPerson) {
      this._desiredPos.x = this._followTarget.x + headBobOffset.x;
      this._desiredPos.y =
        this._followTarget.y +
        this._firstPersonEyeHeight -
        CROUCH_EYE_DROP * this._crouchAmount +
        headBobOffset.y;
      this._desiredPos.z = this._followTarget.z + headBobOffset.z;
      this._targetPos.x = this._desiredPos.x - Math.sin(azRad) * Math.cos(elRad);
      this._targetPos.y = this._desiredPos.y - Math.sin(elRad);
      this._targetPos.z = this._desiredPos.z - Math.cos(azRad) * Math.cos(elRad);
    } else {
      this._desiredPos.x =
        effectiveTargetX + effectiveRadius * Math.sin(azRad) * Math.cos(elRad) + shoulderX;
      this._desiredPos.y =
        effectiveTargetY + heightOffset + effectiveRadius * Math.sin(elRad);
      this._desiredPos.z =
        effectiveTargetZ + effectiveRadius * Math.cos(azRad) * Math.cos(elRad) + shoulderZ;
      this._desiredPos.x += shakeOffset.x;
      this._desiredPos.y += shakeOffset.y;
      this._desiredPos.z += shakeOffset.z;
    }

    let splineActive = false;
    try {
      const spline = this._splineController.update(this._backend.getFollowPosition(), dt);
      if (spline) {
        splineActive = true;
        this._desiredPos = copy(spline.position);
        this._targetPos = copy(spline.lookAt);
      }
    } catch {
      // Spline is optional.
    }

    this._frameState.position = this._desiredPos;
    this._frameState.target = this._targetPos;
    this._runPlugins('afterSpline', dt);
    this._adoptStatePosition(this._desiredPos);
    this._adoptStateTarget();

    this._pivot.x = effectiveTargetX + shoulderX;
    this._pivot.y = effectiveTargetY + heightOffset;
    this._pivot.z = effectiveTargetZ + shoulderZ;
    if (!this._isFirstPerson && !splineActive) {
      this._targetPos.x = this._pivot.x;
      this._targetPos.y = this._pivot.y;
      this._targetPos.z = this._pivot.z;
    }

    if (!this._isFirstPerson && !splineActive && this._backend.resolveOcclusion) {
      this._cameraPos = copy(
        this._backend.resolveOcclusion(this._desiredPos, this._pivot, profile, dt),
      );
    } else {
      this._cameraPos = copy(this._desiredPos);
    }

    this._frameState.position = this._cameraPos;
    this._frameState.target = this._targetPos;
    this._runPlugins('afterOcclusion', dt);
    this._adoptStatePosition(this._cameraPos);
    this._adoptStateTarget();
    const desiredDistance = Math.hypot(
      this._desiredPos.x - this._pivot.x,
      this._desiredPos.y - this._pivot.y,
      this._desiredPos.z - this._pivot.z,
    );
    const resolvedDistance = Math.hypot(
      this._cameraPos.x - this._pivot.x,
      this._cameraPos.y - this._pivot.y,
      this._cameraPos.z - this._pivot.z,
    );
    const occluded = resolvedDistance < desiredDistance - 0.01;
    if (occluded !== this._lastOccluded) {
      this._events.emit('occlusionChanged', { occluded, distance: resolvedDistance });
      this._lastOccluded = occluded;
    }

    try {
      const animation = this._cameraAnimationSystem.update(dt);
      this._cameraPos.x += animation.positionOffset.x;
      this._cameraPos.y += animation.positionOffset.y;
      this._cameraPos.z += animation.positionOffset.z;
      fovDelta += animation.fovOffset;
    } catch {
      // Animation is optional.
    }

    this._frameState.position = this._cameraPos;
    this._frameState.target = this._targetPos;
    this._runPlugins('afterAnimation', dt);
    this._adoptStatePosition(this._cameraPos);
    this._adoptStateTarget();

    if (!this._isFirstPerson && !splineActive && this._backend.updateDithering) {
      if (this._focusSystem.lockTarget) {
        this._backend.restoreDithering?.();
      } else {
        try {
          this._backend.updateDithering(this._cameraPos, this._pivot, profile, dt);
        } catch {
          // Dithering is optional.
        }
      }
    } else {
      this._backend.restoreDithering?.();
    }

    this._frameState.position = this._cameraPos;
    this._frameState.target = this._targetPos;
    this._runPlugins('afterDithering', dt);
    this._adoptStatePosition(this._cameraPos);
    this._adoptStateTarget();

    if (this._getGroundHeight) {
      if (isCinematic && !splineActive) {
        this._applyCinematicGroundClearance(dt);
      } else {
        const groundY = this._getGroundHeight(this._cameraPos.x, this._cameraPos.z);
        if (this._cameraPos.y < groundY + 0.5) this._cameraPos.y = groundY + 0.5;
      }
    }
    if (this._confiner) {
      this._cameraPos = this._confiner.confine(this._cameraPos);
    }

    this._frameState.position = this._cameraPos;
    this._frameState.target = this._targetPos;
    this._runPlugins('afterGround', dt);
    this._adoptStatePosition(this._cameraPos);
    this._adoptStateTarget();

    const baseFov = profile.framing.baseFov + profile.framing.fovOffset;
    let finalFovDeg = this._lens
      ? lensVerticalFovDeg(this._lens)
      : isCinematic
        ? this._cinematicShotFov
        : baseFov + fovDelta;

    this._frameState.position = this._cameraPos;
    this._frameState.target = this._targetPos;
    this._frameState.fovDeg = finalFovDeg;
    this._runPlugins('afterPosition', dt);
    this._adoptStatePosition(this._cameraPos);
    this._adoptStateTarget();
    finalFovDeg = this._frameState.fovDeg;
    if (typeof this._frameState.rollDeg === 'number' && Number.isFinite(this._frameState.rollDeg)) {
      this._rollDeg = this._frameState.rollDeg;
    }

    const wasUnderwater = this._isUnderwater;
    this._isUnderwater = this._frameState.underwater;
    this._underwaterDepth = this._frameState.underwaterDepth;
    if (this._isUnderwater !== wasUnderwater) {
      this._events.emit('underwaterChanged', {
        underwater: this._isUnderwater,
        depth: this._underwaterDepth,
      });
    }
    this._updateProximityVisibility();

    const rollScale = this._accessibility.reducedMotion ? 0 : this._accessibility.rollScale;
    let frame: CameraFrame = {
      position: copy(this._cameraPos),
      target: copy(this._targetPos),
      fovDeg: finalFovDeg,
      nearPlane: this._isFirstPerson ? NEAR_PLANE_FIRST_PERSON : NEAR_PLANE_THIRD_PERSON,
      rollDeg: this._rollDeg * rollScale,
      lens: this._lens,
    };

    if (this._activeMode === CameraMode.Free && this._freeCamera.pose) {
      const pose = this._freeCamera.pose;
      frame = {
        position: copy(pose.position),
        target: copy(pose.target),
        fovDeg: pose.fovDeg ?? finalFovDeg,
        nearPlane: pose.nearPlane ?? frame.nearPlane,
        rollDeg: (pose.rollDeg ?? this._rollDeg) * rollScale,
        up: pose.up ? copy(pose.up) : undefined,
        lens: this._lens,
      };
    }

    if (this._dialogueActive) {
      frame = this._blendDialogue(frame, dt);
    }

    this._backend.applyFrame(frame);
    this._lastFrame = copyFrame(frame);
    const frameEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._metrics.frames += 1;
    this._metrics.lastFrameMs = frameEnd - frameStart;
    this._metrics.maxFrameMs = Math.max(this._metrics.maxFrameMs, this._metrics.lastFrameMs);
    this._metrics.averageFrameMs +=
      (this._metrics.lastFrameMs - this._metrics.averageFrameMs) / this._metrics.frames;

    if (this.verboseLogging) {
      this._logTimer -= dt;
      if (this._logTimer <= 0) {
        this._logTimer = 1;
        console.debug(
          `[CameraRig] mode=${this._activeMode} az=${this._azimuthDeg.toFixed(1)} ` +
            `el=${this._elevationDeg.toFixed(1)} radius=${radius.toFixed(2)} ` +
            `fov=${finalFovDeg.toFixed(1)}`,
        );
      }
    }
  }

  dispose(): void {
    this._isFirstPerson = false;
    this._proximityHidden = false;
    this._syncVisibility();
    this._backend.restoreDithering?.();
    this._pipeline.dispose();
    this._events.clear();
  }

  private _blendDialogue(gameplay: CameraFrame, dt: number): CameraFrame {
    this._dialogueBlendElapsed += dt;
    const rawT = this._dialogueBlendDuration > 0
      ? this._dialogueBlendElapsed / this._dialogueBlendDuration
      : 1;
    const t = Math.min(rawT, 1);
    const s = t * t * (3 - 2 * t);
    const from = this._dialogueFrom ?? gameplay;
    const pose = this._dialoguePose;
    const toPos = this._dialogueBlendingOut || !pose ? gameplay.position : pose.position;
    const toTarget = this._dialogueBlendingOut || !pose ? gameplay.target : pose.target;
    const toFov = this._dialogueBlendingOut || !pose ? gameplay.fovDeg : pose.fovDeg;

    const blended: CameraFrame = {
      position: {
        x: from.position.x + (toPos.x - from.position.x) * s,
        y: from.position.y + (toPos.y - from.position.y) * s,
        z: from.position.z + (toPos.z - from.position.z) * s,
      },
      target: {
        x: from.target.x + (toTarget.x - from.target.x) * s,
        y: from.target.y + (toTarget.y - from.target.y) * s,
        z: from.target.z + (toTarget.z - from.target.z) * s,
      },
      fovDeg: from.fovDeg + (toFov - from.fovDeg) * s,
      nearPlane: gameplay.nearPlane,
      rollDeg: gameplay.rollDeg,
      up: gameplay.up ? copy(gameplay.up) : undefined,
      lens: gameplay.lens,
    };

    if (this._getGroundHeight) {
      const groundY = this._getGroundHeight(blended.position.x, blended.position.z);
      const minY = groundY + 0.5;
      if (Number.isFinite(minY) && blended.position.y < minY) {
        blended.position.y = minY;
      }
    }

    if (t >= 1 && this._dialogueBlendingOut) {
      this._dialogueActive = false;
      this._dialogueBlendingOut = false;
      this._dialoguePose = null;
      this._dialogueFrom = null;
      this._dialogueHidePlayer = false;
      this._syncVisibility();
      this._events.emit('dialogueEnded', {});
    }
    return blended;
  }

  private _syncFrameState(isCinematic: boolean): void {
    const state = this._frameState;
    state.position = this._cameraPos;
    state.target = this._targetPos;
    state.followTarget = this._followTarget;
    this._scratchHeadPosition.x = this._followTarget.x;
    this._scratchHeadPosition.y = this._followTarget.y + this._playerHeadHeight;
    this._scratchHeadPosition.z = this._followTarget.z;
    state.headPosition = this._scratchHeadPosition;
    state.fovDeg = this._lastFrame.fovDeg;
    state.mode = this._activeMode;
    state.isCinematic = isCinematic;
    state.isFirstPerson = this._isFirstPerson;
    state.underwater = this._isUnderwater;
    state.underwaterDepth = this._underwaterDepth;
    state.rollDeg = this._rollDeg;
  }

  private _runPlugins(stage: CameraPipelineStage, dt: number): void {
    this._metrics.pluginStageRuns += 1;
    this._pipeline.run(stage, this._frameState, dt);
  }

  private _adoptStatePosition(target: Vector3Like): void {
    const position = this._frameState.position;
    target.x = position.x;
    target.y = position.y;
    target.z = position.z;
    this._frameState.position = target;
  }

  private _adoptStateTarget(): void {
    const target = this._frameState.target;
    this._targetPos.x = target.x;
    this._targetPos.y = target.y;
    this._targetPos.z = target.z;
    this._frameState.target = this._targetPos;
  }

  private _adoptStateAngles(): void {
    const azimuth = this._frameState.azimuthDeg;
    if (typeof azimuth === 'number' && Number.isFinite(azimuth)) this._azimuthDeg = azimuth;
    const elevation = this._frameState.elevationDeg;
    if (typeof elevation === 'number' && Number.isFinite(elevation)) this._elevationDeg = elevation;
  }

  private _applyAccessibility(): void {
    const a = this._accessibility;
    const motion = a.reducedMotion ? 0 : a.motionScale;
    this._effectsController.setMotionScale(clamp(motion, 0, 1));
  }

  private _applyCinematicGroundClearance(dt: number): void {
    if (!this._getGroundHeight) return;
    const state = this._cinematicGroundState;
    const offsetX = this._cameraPos.x - this._pivot.x;
    const offsetY = this._cameraPos.y - this._pivot.y;
    const offsetZ = this._cameraPos.z - this._pivot.z;
    this._cameraPos.x = this._pivot.x + offsetX * state.dolly;
    this._cameraPos.y = this._pivot.y + offsetY * state.dolly;
    this._cameraPos.z = this._pivot.z + offsetZ * state.dolly;

    const groundY = this._getGroundHeight(this._cameraPos.x, this._cameraPos.z);
    const deficit = Number.isFinite(groundY)
      ? groundY + CINEMATIC_GROUND_CLEARANCE - this._cameraPos.y
      : 0;
    this._cinematicGroundState = stepCinematicGroundClearance(deficit, state, dt);
    this._cameraPos.y += this._cinematicGroundState.lift;
    if (Number.isFinite(groundY)) {
      this._cameraPos.y = cinematicGroundFloor(this._cameraPos.y, groundY);
    }
  }

  private _updateProximityVisibility(): void {
    if (this._isFirstPerson || this._dialogueActive || this._activeMode === CameraMode.Free) {
      if (this._proximityHidden && !this._isFirstPerson && !this._dialogueActive) {
        this._proximityHidden = false;
        this._syncVisibility();
      }
      return;
    }
    const dx = this._cameraPos.x - this._pivot.x;
    const dy = this._cameraPos.y - this._pivot.y;
    const dz = this._cameraPos.z - this._pivot.z;
    const distance = Math.hypot(dx, dy, dz);
    const hide = this._proximityHidden
      ? distance < PROXIMITY_SHOW_DISTANCE
      : distance < PROXIMITY_HIDE_DISTANCE;
    if (hide !== this._proximityHidden) {
      this._proximityHidden = hide;
      this._syncVisibility();
    }
  }

  private _syncFirstPersonProfile(): void {
    if (this._isFirstPerson === this._firstPersonProfileActive) return;
    this._firstPersonProfileActive = this._isFirstPerson;
    if (this._isFirstPerson) {
      this._profileStack.push(FIRST_PERSON_PROFILE_NAME, PRIORITY_FIRST_PERSON, 0);
    } else {
      this._profileStack.pop(FIRST_PERSON_PROFILE_NAME, 0);
    }
  }

  private _syncVisibility(): void {
    const dialogueShowsPlayer = this._dialogueActive && !this._dialogueHidePlayer;
    const hideForFirstPerson = this._isFirstPerson && !dialogueShowsPlayer;
    const hideForProximity = this._proximityHidden && !this._dialogueActive && !this._isFirstPerson;
    this._backend.setFollowVisible(
      !hideForFirstPerson && !this._dialogueHidePlayer && !hideForProximity,
    );
  }

  private _switchProfileForMode(mode: CameraMode, blendDuration: number): void {
    switch (mode) {
      case CameraMode.Vehicle:
        this._profileStack.push('vehicle', PRIORITY_VEHICLE, blendDuration);
        break;
      case CameraMode.Cinematic:
        this._profileStack.push('cinematic', PRIORITY_COMBAT, blendDuration);
        break;
      case CameraMode.Isometric:
        this._profileStack.pop('exploration-close', 0);
        this._profileStack.pop('exploration-medium', 0);
        this._profileStack.pop('exploration-far', 0);
        this._profileStack.pop('cinematic', 0);
        this._isFirstPerson = false;
        this._profileStack.push('isometric', PRIORITY_CYCLE, blendDuration);
        break;
      default:
        this._profileStack.pop('vehicle', blendDuration);
        this._profileStack.pop('cinematic', blendDuration);
        this._profileStack.pop('combat', blendDuration);
        this._profileStack.pop('isometric', blendDuration);
        break;
    }
  }

  private _pushPreset(preset: 'close' | 'medium' | 'far'): void {
    const config = CameraRig.THIRD_PERSON_PRESETS[preset];
    const override = deepCloneProfile(DEFAULT_PROFILES.exploration);
    override.name = `exploration-${preset}`;
    override.framing.cameraDistance = config.distance;
    override.framing.pivotHeight = this._thirdPersonPivots[preset];
    override.framing.cameraOffset.x = config.shoulder;
    override.framing.baseFov = config.fov;
    this._profileStack.register(override.name, override);
    this._profileStack.push(override.name, PRIORITY_CYCLE, 0);
  }

  private _currentCycleIndex(): number {
    const steps = CameraRig.CYCLE_ORDER;
    if (this._activeMode === CameraMode.Cinematic) return steps.indexOf('cinematic');
    if (this._activeMode === CameraMode.FirstPerson) return steps.indexOf('first-person');
    if (this._activeMode === CameraMode.Isometric) return steps.indexOf('isometric');
    return this._cycleIndex <= 2 ? this._cycleIndex : 1;
  }

  private _beginCinematic(): void {
    this._cinematicAngleIndex = 0;
    this._cinematicTimer = 0;
    this._cinematicShotDuration = 6 + Math.random() * 4;
    this._preCinematicAzimuthDeg = this._azimuthDeg;
    this._preCinematicElevationDeg = this._elevationDeg;
    this._cutToCinematicShot(0);
  }

  private _cutToCinematicShot(index: number): void {
    const shot = CINEMATIC_ANGLES[index];
    this._azimuthDeg = this._backend.getFollowHeadingDeg() + 180 + shot.azimuth;
    this._elevationDeg = shot.elevation;
    this._cinematicShotDistance = shot.distance;
    this._cinematicShotFov = shot.fov;
    this._cinematicGroundState = CINEMATIC_GROUND_REST;
    this._framingController.snapDistance(shot.distance);
  }

  private _enterIsometric(): void {
    this._preIsometricAzimuthDeg = this._azimuthDeg;
    this._preIsometricElevationDeg = this._elevationDeg;
    this._azimuthDeg = 45 + 90 * Math.round((this._azimuthDeg - 45) / 90);
    this._elevationDeg = DEFAULT_PROFILES.isometric.rotation.restingCameraPitch;
  }

  private _leaveIsometric(): void {
    if (!Number.isFinite(this._preIsometricAzimuthDeg)) return;
    this._azimuthDeg = this._preIsometricAzimuthDeg;
    this._elevationDeg = this._preIsometricElevationDeg;
    this._preIsometricAzimuthDeg = NaN;
  }

  private _endCinematic(): void {
    if (Number.isFinite(this._preCinematicAzimuthDeg)) {
      this._azimuthDeg = this._preCinematicAzimuthDeg;
      this._elevationDeg = this._preCinematicElevationDeg;
    }
    this._preCinematicAzimuthDeg = NaN;
    this._cinematicGroundState = CINEMATIC_GROUND_REST;
  }

  private _alignFirstPersonView(): void {
    if (!this._isFirstPerson) return;
    this._azimuthDeg = this._backend.getFollowHeadingDeg() + 180;
    this._elevationDeg = 0;
    this._rotationOverrideActive = false;
    this._focusSystem.releaseLock();
  }

  private _samplePlayerSpeed(dt: number): void {
    const position = this._backend.getFollowPosition();
    if (dt > 0 && Number.isFinite(this._lastRawTargetX)) {
      const dx = position.x - this._lastRawTargetX;
      const dz = position.z - this._lastRawTargetZ;
      let instant = Math.sqrt(dx * dx + dz * dz) / dt;
      if (instant > 60) instant = 0;
      this._playerSpeed += (instant - this._playerSpeed) * (1 - Math.exp(-10 * dt));
    }
    this._lastRawTargetX = position.x;
    this._lastRawTargetZ = position.z;
  }
}

const copyFrame = (frame: CameraFrame): CameraFrame => ({
  position: copy(frame.position),
  target: copy(frame.target),
  fovDeg: frame.fovDeg,
  nearPlane: frame.nearPlane,
  rollDeg: frame.rollDeg,
  up: frame.up ? copy(frame.up) : undefined,
  lens: frame.lens ? { ...frame.lens } : undefined,
});
