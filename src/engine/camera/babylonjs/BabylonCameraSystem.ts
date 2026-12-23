/**
 * BabylonCameraSystem: Babylon.js orchestrator for the camera subsystem plugin.
 *
 * Wires all engine-agnostic core subsystems to a Babylon.js ArcRotateCamera.
 * Implements the ICameraSystem interface for backward compatibility with the
 * existing game code.
 *
 * Per-frame pipeline:
 *   1. ProfileStack → get blended profile            (afterProfile hook)
 *   2. RotationFollow → compute azimuth/elevation    (afterRotation hook)
 *   3. AnticipationController → compute target offset
 *   4. FramingController → compute radius/height/lateral (afterFraming hook)
 *   5. EffectsController → compute FOV delta, distance delta, shake (afterEffects hook)
 *   6. FocusSystem → override azimuth/elevation if locked (afterFocus hook)
 *   7. FirstPersonController → head bob (if first-person mode) (afterFirstPerson hook)
 *   beforeUpdate plugins
 *   8. Compute desired position from spherical coords
 *   9. SplineController → override position if active (afterSpline hook)
 *  10. OcclusionResolver → resolve safe position    (afterOcclusion hook)
 *  10.5. CameraAnimationSystem → additive offsets   (afterAnimation hook)
 *  11. DitheringSystem → update mesh opacity        (afterDithering hook)
 *  11.5. Ground clamp                               (afterGround hook)
 *  afterPosition plugins (water clearance)
 *  12. Apply to ArcRotateCamera
 *
 * Graceful degradation: each subsystem update is wrapped in try/catch.
 * On error, the subsystem's contribution is skipped for that frame and
 * the error is logged.
 */

import { type AbstractMesh, type ArcRotateCamera, type Scene, Matrix, Vector3 } from '@babylonjs/core';
import {
  type SettingsProfile,
  DEFAULT_PROFILES,
} from '../core/SettingsProfile';
import { ProfileStack } from '../core/ProfileStack';
import { FramingController } from '../core/FramingController';
import { RotationFollow } from '../core/RotationFollow';
import { AnticipationController } from '../core/AnticipationController';
import { FocusSystem } from '../core/FocusSystem';
import { EffectsController } from '../core/EffectsController';
import { SplineController } from '../core/SplineController';
import { FirstPersonController } from '../core/FirstPersonController';
import { CameraAnimationSystem } from '../core/CameraAnimationSystem';
import { CameraRegistry } from '../core/CameraRegistry';
import {
  CINEMATIC_GROUND_CLEARANCE,
  CINEMATIC_GROUND_REST,
  cinematicGroundFloor,
  stepCinematicGroundClearance,
} from '../core/CinematicGroundClearance';
import type { CinematicGroundState } from '../core/CinematicGroundClearance';
import { DEFAULT_CROUCH_SMOOTHING_TAU, stepCrouchAmount } from '../core/CrouchSmoothing';
import { WaterClearancePlugin } from '../core/WaterClearancePlugin';
import { CameraPipelineRuntime } from '../core/CameraPipeline';
import { CameraEventEmitter } from '../core/CameraEvents';
import {
  CinematicSequencePlugin,
  type CinematicMarker,
  type CinematicSequence,
} from '../core/CinematicSequence';
import { FreeCameraController, type FreeCameraPose } from '../core/FreeCameraController';
import { lensVerticalFovDeg, resolveLensSettings, type LensSettings } from '../core/LensModel';
import type { XRStereoFrame, XRStereoRenderer } from '../core/XRRig';
import { BabylonOcclusionResolver } from './BabylonOcclusionResolver';
import type { IOcclusionResolver } from './BabylonOcclusionResolver';
import { BabylonDitheringSystem } from './BabylonDitheringSystem';
import { CameraMode } from '../core/types';
import type { Vector3Like, VehicleRootProvider, SettingsProfileLike, FocusTarget, ShakeParams, SplinePath, CameraAnimation, DialogueCameraPose, ICameraSceneQuery, CameraFrameState, CameraPipelinePlugin, CameraPipelineStage, ThirdPersonPivots } from '../core/types';
import { createLogger } from '../../../utils/log';

// ─── Constants ───────────────────────────────────────────────────────────────

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Pose jump (world units) that counts as a dialogue reframe rather than the
 * slow push-in. Above this the blend restarts so a node change reads as a
 * camera move; the push-in moves a few centimetres per frame.
 */
const DIALOGUE_REFRAME_THRESHOLD = 0.35;

/** Hide the avatar when occlusion pulls the camera closer than this. */
const PROXIMITY_HIDE_DISTANCE = 1.2;

/** Reveal it again only after recovering past this distance (hysteresis). */
const PROXIMITY_SHOW_DISTANCE = 1.4;

const log = createLogger('BabylonCameraSystem');

// ─── Profile Priority Levels ─────────────────────────────────────────────────

const PRIORITY_BASE = 0;
/** Priority for V-key cycle overrides (must be > PRIORITY_BASE so it sits above
 *  the base 'exploration' profile on the stack, but below combat/vehicle). */
const PRIORITY_CYCLE = 5;
/** First-person pitch/framing override; above cycle presets, below combat. */
const PRIORITY_FIRST_PERSON = 6;
const FIRST_PERSON_PROFILE_NAME = 'first-person';
/** Contextual squeeze override; above cycle presets, below first person. */
const PRIORITY_TIGHT_SPACE = 5.5;
const TIGHT_SPACE_PROFILE_NAME = 'tight-space';
const PRIORITY_COMBAT = 10;
const PRIORITY_VEHICLE = 20;

// ─── Character Metrics ──────────────────────────────────────────────────────

// ─── ICameraSystem Interface ─────────────────────────────────────────────────

/** Mode, update and lifecycle surface of {@link BabylonCameraSystem}. */
export interface ICameraSystem {
  readonly activeMode: string;
  readonly isTransitioning: boolean;
  /** Resolved first-person eye height above the follow target. */
  readonly firstPersonEyeHeight?: number;
  /** Resolved third-person pivot heights. */
  readonly thirdPersonPivots?: Readonly<ThirdPersonPivots>;
  /** Resolved pivot height for the base exploration profile. */
  readonly explorationPivotHeight?: number;
  /** Resolved player head height used by the water ceiling. */
  readonly playerHeadHeight?: number;
  /** Current eased crouch amount, 0 standing to 1 crouched. */
  readonly crouchAmount?: number;
  /** Resolved crouch smoothing time constant in seconds. */
  readonly crouchSmoothingTau?: number;
  /** Typed lifecycle events. */
  readonly events?: CameraEventEmitter;
  /** Current roll in degrees. */
  readonly rollDeg?: number;
  applyStereoFrame?(frame: XRStereoFrame): boolean;
  /** Resolved lens settings when configured. */
  readonly lens?: Readonly<LensSettings>;
  verboseLogging: boolean;
  setMode(modeName: string, transitionDuration?: number): void;
  setTightSpace?(active: boolean, transitionDuration?: number): void;
  cycleThirdPerson(): void;
  toggleCinematic(): void;
  toggleFirstPerson(): void;
  /** `deltaTime` is in seconds. */
  update(deltaTime: number): void;
  dispose(): void;
  setInvertX(invert: boolean): void;
  setInvertY(invert: boolean): void;
  /** World-space unit forward vector for the fixed Isometric heading. */
  getIsometricForward?(): { x: number; z: number };
  /** Override the follow target with the currently driven vehicle root. */
  setVehicleRootProvider?(provider: VehicleRootProvider | null): void;
  /** True when the lens is below the sampled water surface. */
  isUnderwater?(): boolean;
  /** Depth of the lens below the sampled water surface, world units. */
  getUnderwaterDepth?(): number;
  /**
   * Take over the camera with a framed shot (dialogue close-up), or release
   * it with `null`. The transition blends from the live pose, so the shot
   * enters and exits as a dolly rather than a cut.
   */
  setDialogueShot?(pose: DialogueCameraPose | null, transitionSeconds?: number, options?: { hidePlayer?: boolean }): void;
}

// ─── Input Manager Interface ─────────────────────────────────────────────────

/** Look and aim input that {@link BabylonCameraSystem} reads each frame. Deltas are degrees for this frame. */
export interface ICameraInputManager {
  getMouseDeltaX(): number;
  getMouseDeltaY(): number;
  isAiming(): boolean;
}

// ─── BabylonCameraSystem ─────────────────────────────────────────────────────

/**
 * Babylon.js camera orchestrator. It owns one `ArcRotateCamera`, reads look input through
 * {@link ICameraInputManager}, runs the camera pipeline and writes the result to the camera.
 * Do not call `camera.attachControl()`. Call `update(deltaTime)` once per frame, in seconds.
 * Unlike the three.js and PlayCanvas systems it does not run on `CameraRig`.
 */
export class BabylonCameraSystem implements ICameraSystem {
  // ── Dependencies ───────────────────────────────────────────────────────────

  /** Scene reference, used for future ceiling detection raycasts */
  readonly scene: Scene;
  private readonly _camera: ArcRotateCamera;
  private readonly _playerMesh: AbstractMesh;
  private readonly _inputManager: ICameraInputManager;

  /**
   * Optional terrain height query: when provided, the camera Y position is
   * clamped so it never goes below ground level (+ a small clearance margin).
   */
  private readonly _getGroundHeight: ((x: number, z: number) => number) | undefined;

  /** Optional engine-agnostic scene query used for line-of-sight and ceilings. */
  private readonly _sceneQuery: ICameraSceneQuery | undefined;

  /** Optional live sea height query, for the underwater camera ceiling. */
  private readonly _getWaterLevel: ((x: number, z: number) => number | null) | undefined;

  /** True once the lens is below the sampled sea surface. */
  private _isUnderwater = false;

  /** Depth of the lens below the sampled surface, world units. */
  private _underwaterDepth = 0;

  /** Typed lifecycle events. */
  private readonly _events = new CameraEventEmitter();
  private _wasTransitioning = false;
  private _lastProfileName: string | null = null;
  private _lastFocusTargetId: string | null = null;
  private _lastOccluded = false;

  /** Shared plugin stage runner with fault isolation. */
  private readonly _pipeline: CameraPipelineRuntime;

  // ── Core Subsystems ────────────────────────────────────────────────────────

  private readonly _profileStack: ProfileStack;
  private readonly _framingController: FramingController;
  private readonly _rotationFollow: RotationFollow;
  private readonly _anticipationController: AnticipationController;
  private readonly _focusSystem: FocusSystem;
  private readonly _effectsController: EffectsController;
  private readonly _splineController: SplineController;
  private readonly _firstPersonController: FirstPersonController;
  private readonly _cameraAnimationSystem: CameraAnimationSystem;
  private readonly _cameraRegistry: CameraRegistry;

  // ── Babylon.js Adapters ────────────────────────────────────────────────────

  /** Stateful camera obstruction resolver; its distance recovers to the requested radius. */
  private readonly _occlusionResolver: IOcclusionResolver;
  private readonly _ditheringSystem: BabylonDitheringSystem;

  // ── Runtime State ──────────────────────────────────────────────────────────

  private _activeMode: string = CameraMode.ThirdPerson;
  private _previousThirdPersonMode: string = CameraMode.ThirdPerson;
  private _isFirstPerson = false;
  /** Gameplay framing captured on entering cinematic; NaN when not in cinematic. */
  private _preCinematicAzimuthDeg = NaN;
  private _preCinematicElevationDeg = 12;

  /** Player visibility saved before first-person or proximity hiding. */
  private readonly _playerVisibilitySnapshot = new Map<AbstractMesh, boolean>();
  /** Whether first-person mode is hiding the player. */
  private _firstPersonHidden = false;
  /** Whether the camera is close enough to the avatar to hide it. */
  private _proximityHidden = false;

  private _invertX = false;
  private _invertY = false;

  /**
   * Index into `CYCLE_ORDER` of the last step the Camera_Cycle took. Starts at
   * medium (index 1): the base 'exploration' profile equals the medium preset.
   */
  private _cycleIndex = 1;
  /** Orbit angles captured on entering the isometric step; NaN when it is not applied. */
  private _preIsometricAzimuthDeg = NaN;
  private _preIsometricElevationDeg = 12;

  /** Current azimuth in degrees */
  private _azimuthDeg = 0;

  /** Current elevation in degrees (camera above pivot; GTA-style shallow default) */
  private _elevationDeg = 12;

  /**
   * On-foot V-cycle presets (GTA V / RDO style), sized for the ~3.4-unit-tall
   * player avatar (starterAvatars at root scale 2). Pivot sits at shoulder
   * height, the camera over the right shoulder. FOV stays constant across
   * presets so cycling reads as a dolly, not a zoom; 'medium' matches
   * DEFAULT_PROFILES.exploration.
   */
  static readonly THIRD_PERSON_PRESETS = {
    close:  { distance: 5.0,  pivotHeight: 2.9, shoulder: 0.85, fov: 55 },
    medium: { distance: 8.0,  pivotHeight: 2.9, shoulder: 1.0,  fov: 55 },
    far:    { distance: 13.0, pivotHeight: 3.2, shoulder: 0.7,  fov: 55 },
  } as const;

  /** Camera_Cycle order: near, mid, far, first person, isometric, cinematic, then back to near. */
  static readonly CYCLE_ORDER = ['close', 'medium', 'far', 'first-person', 'isometric', 'cinematic'] as const;
  /** Default third-person pivot heights. */
  static readonly DEFAULT_THIRD_PERSON_PIVOTS: Readonly<ThirdPersonPivots> = Object.freeze({
    close: 2.9,
    medium: 2.9,
    far: 3.2,
  });
  /** Default pivot height for the base exploration profile. */
  static readonly DEFAULT_EXPLORATION_PIVOT_HEIGHT = 2.9;
  /** Default player head height used by the water ceiling. */
  private static readonly DEFAULT_PLAYER_HEAD_HEIGHT = 3.2;
  /** Default first-person eye height above the follow target. */
  static readonly FIRST_PERSON_EYE_HEIGHT = 3.2;
  /** How far crouching drops the first-person eye and the third-person pivot. */
  static readonly CROUCH_EYE_DROP = 0.9;
  static readonly CROUCH_PIVOT_DROP = 0.7;
  /** First-person pitch limits (degrees): wider than third-person. */
  static readonly FIRST_PERSON_PITCH_LIMIT = 85;
  /** Near clip planes: tight in first person so the view doesn't clip props. */
  static readonly NEAR_PLANE_THIRD_PERSON = 0.3;
  static readonly NEAR_PLANE_FIRST_PERSON = 0.05;

  /**
   * Follow-target smoothing rates (1/s, frame-rate independent). Horizontal is
   * tight so the character stays framed at sprint; vertical is softer so
   * jumps and steps don't jolt the camera.
   */
  static readonly FOLLOW_RATE_HORIZONTAL = 18;
  static readonly FOLLOW_RATE_VERTICAL = 9;
  /** Follow-target jumps larger than this (portal, respawn) snap instead of gliding. */
  static readonly FOLLOW_SNAP_DISTANCE = 12;

  /**
   * Pitch-dependent distance: a low camera looking up pulls in toward the
   * player (so it doesn't dig into the ground), a high camera eases out a bit.
   * Fractions of the preset distance at the pitch limits.
   */
  static readonly PITCH_PULL_IN = 0.45;
  static readonly PITCH_PUSH_OUT = 0.12;
  /**
   * How much of FramingController's pitch→height curve to apply. The full
   * curve moved the pivot between the feet and 2× shoulder height.
   */
  static readonly PITCH_PIVOT_INFLUENCE = 0.2;

  /** Whether the first-person profile is currently pushed on the stack. */
  private _firstPersonProfileActive = false;
  /** Resolved first-person eye height above the follow target. */
  private readonly _firstPersonEyeHeight: number;
  /** Resolved pivot heights for the close, medium and far presets. */
  private readonly _thirdPersonPivots: Readonly<ThirdPersonPivots>;
  /** Resolved pivot height for the base exploration profile. */
  private readonly _explorationPivotHeight: number;
  /** Resolved player head height used by the water ceiling. */
  private readonly _playerHeadHeight: number;
  /** Current roll in degrees. */
  private _rollDeg = 0;
  private readonly _lens: LensSettings | undefined;
  private readonly _xrRenderer: XRStereoRenderer | undefined;
  private readonly _freeCamera = new FreeCameraController();
  /** Whether the contextual squeeze profile is active. */
  private _tightSpaceActive = false;
  /** Smoothed crouch amount (0 standing, 1 fully crouched). */
  private _crouchAmount = 0;
  /** Target crouch amount requested by the controller. */
  private _crouchTarget = 0;
  /** Easing time constant for the crouch amount, in seconds. */
  private readonly _crouchSmoothingTau: number;

  /** Smoothed horizontal player speed (u/s) measured from the follow target. */
  private _playerSpeed = 0;
  private _lastRawTargetX = NaN;
  private _lastRawTargetZ = NaN;
  private _lastRawTargetY = NaN;
  private _lastPlayerYawRad = 0;
  /** Body velocity (u/s) and turn rate (deg/s) sampled each frame for the body mount. */
  private readonly _playerVelocity: Vector3Like = { x: 0, y: 0, z: 0 };
  private _playerYawRateDeg = 0;
  /** Shake offset from the last frame, read through `lastShakeOffset`. */
  private readonly _lastShakeOffset: Vector3Like = { x: 0, y: 0, z: 0 };

  /** Smoothed follow target position */
  private readonly _followTarget = new Vector3(0, 0, 0);

  /** Whether the follow target has been initialized from player position */
  private _followTargetInitialized = false;

  /** Whether a profile transition is in progress */
  private _isTransitioning = false;

  /** Verbose logging flag (DEV only) */
  verboseLogging = false;

  /** DEV log throttle timer */
  private _logTimer = 0;

  // ── Cinematic Auto-Rotation State ──────────────────────────────────────────

  /** Timer for cinematic angle changes */
  private _cinematicTimer = 0;

  /** Current cinematic angle index */
  private _cinematicAngleIndex = 0;

  /** Current shot duration (randomized between 6-10 seconds) */
  private _cinematicShotDuration = 8;

  /**
   * Cinematic shots (GTA V / RDR2 cinematic-cam style).
   *
   * `azimuth` is relative to the player's heading at the cut (0 = behind,
   * 180 = facing them), so shots frame the subject instead of a fixed world
   * direction. Each shot hard-cuts in, then performs one slow camera move for
   * its duration:
   *   - `pan`   azimuth drift (°/s): tracking/orbit
   *   - `crane` elevation drift (°/s): boom up/down
   *   - `dolly` distance drift (units/s, negative = push in)
   * Distances are sized for the ~3.4-unit avatar; long lenses (low FOV) on the
   * wide shots compress the background for a filmic look.
   */
  private static readonly CINEMATIC_ANGLES: ReadonlyArray<{
    azimuth: number;
    elevation: number;
    distance: number;
    fov: number;
    pan: number;
    crane: number;
    dolly: number;
  }> = [
    { azimuth: 25,   elevation: 10, distance: 11.9,  fov: 40, pan: 1.5,  crane: 0,    dolly: -0.26 }, // Rear three-quarter, slow push-in
    { azimuth: 95,   elevation: 4,  distance: 10.2,  fov: 45, pan: -2.5, crane: 0.4,  dolly: 0 },     // Profile, tracking orbit
    { azimuth: 160,  elevation: -6, distance: 6.8,  fov: 50, pan: 0,    crane: 0.8,  dolly: -0.14 }, // Low hero shot from the front, boom up
    { azimuth: -40,  elevation: 30, distance: 27.2, fov: 32, pan: 2,    crane: 0,    dolly: 0.34 },   // High wide establishing, pull-out
    { azimuth: -110, elevation: 6,  distance: 15.3,  fov: 35, pan: 3,    crane: 0,    dolly: 0 },     // Long-lens side orbit
    { azimuth: 200,  elevation: 14, distance: 8.5,  fov: 48, pan: 0,    crane: -0.5, dolly: 0 },     // Front three-quarter, boom down
    { azimuth: 0,    elevation: 55, distance: 34, fov: 30, pan: -1.5, crane: 0,    dolly: 0 },     // Overhead drone, slow rotate
    { azimuth: 135,  elevation: 2,  distance: 18.7, fov: 28, pan: 0,    crane: 0,    dolly: -0.51 },  // Telephoto ground-level, push-in
  ];

  /** Per-shot overrides applied on the hard cut (distance/fov injected into framing). */
  private _cinematicShotDistance = 0;
  private _cinematicShotFov = 0;

  /** Eased cinematic ground lift and dolly, reset on every shot cut. */
  private _cinematicGroundState: CinematicGroundState = CINEMATIC_GROUND_REST;

  // ── Dialogue Shot State ────────────────────────────────────────────────────

  /**
   * A framed conversation shot owns the camera while active. The director
   * recomputes the pose every frame (push-in, reframing, lean) and the system
   * blends from the live gameplay pose into it, then back out on release.
   * Kept out of the profile stack and the CameraMode enum: it is a temporary
   * override, not a perspective the player cycles through.
   */
  private _dialogueActive = false;
  private _dialogueBlendingOut = false;
  private _dialoguePose: DialogueCameraPose | null = null;
  private _dialogueBlendElapsed = 0;
  private _dialogueBlendDuration = 0.6;
  /** True when the shot is a mobile bottom sheet and hides the local avatar. */
  private _dialogueHidePlayer = false;
  private readonly _dialogueFromPos = new Vector3();
  private readonly _dialogueFromTarget = new Vector3();
  private _dialogueFromFovDeg = 0;
  /** Player visibility captured while first-person is overridden for the shot. */
  private readonly _dialogueVisibilitySnapshot = new Map<AbstractMesh, boolean>();
  /** Gameplay pose computed by the normal pipeline this frame, before the shot wins. */
  private readonly _gameplayPosePos = new Vector3();
  private readonly _gameplayPoseTarget = new Vector3();
  private _gameplayPoseFovDeg = 0;
  private readonly _scratchDialoguePos = new Vector3();
  private readonly _scratchDialogueTarget = new Vector3();

  // ── Rotation Override State ────────────────────────────────────────────────

  /** Whether a rotation override is currently active */
  private _rotationOverrideActive = false;

  /** Target azimuth for the rotation override (degrees) */
  private _rotationOverrideTargetAzimuth = 0;

  /** Target elevation for the rotation override (degrees) */
  private _rotationOverrideTargetElevation = 0;

  /** Total duration of the rotation override (seconds) */
  private _rotationOverrideDuration = 0;

  /** Elapsed time since the rotation override started (seconds) */
  private _rotationOverrideElapsed = 0;

  /** Starting azimuth when the rotation override began (degrees) */
  private _rotationOverrideStartAzimuth = 0;

  /** Starting elevation when the rotation override began (degrees) */
  private _rotationOverrideStartElevation = 0;

  // ── Scratch Objects (pre-allocated, zero-allocation per frame) ─────────────

  private readonly _scratchDesiredPos = new Vector3();
  private readonly _scratchCameraPos = new Vector3();
  private readonly _scratchTargetPos = new Vector3();
  private readonly _scratchHeadPosition = new Vector3();

  /** Reused frame snapshot handed to pipeline plugins. */
  private readonly _frameState: CameraFrameState = {
    position: this._scratchCameraPos,
    target: this._scratchTargetPos,
    followTarget: this._followTarget,
    headPosition: this._scratchHeadPosition,
    fovDeg: 0,
    mode: CameraMode.ThirdPerson,
    isCinematic: false,
    isFirstPerson: false,
    underwater: false,
    underwaterDepth: 0,
  };

  // ── Constructor ────────────────────────────────────────────────────────────

  constructor(
    scene: Scene,
    camera: ArcRotateCamera,
    playerMesh: AbstractMesh,
    inputManager: ICameraInputManager,
    options?: {
      excludedMeshes?: AbstractMesh[];
      getGroundHeight?: (x: number, z: number) => number;
      getWaterLevel?: (x: number, z: number) => number | null;
      sceneQuery?: ICameraSceneQuery;
      occlusionResolver?: IOcclusionResolver;
      /**
       * First-person eye height above the follow target. The default is 3.2.
       * Non-finite values are ignored and fall back to the default.
       */
      firstPersonEyeHeight?: number;
      /**
       * Pivot heights for the close, medium and far third-person presets.
       * Omitted or non-finite entries fall back to 2.9, 2.9 and 3.2.
       */
      thirdPersonPivots?: Partial<ThirdPersonPivots>;
      /**
       * Pivot height for the base exploration profile. Defaults to 2.9.
       * When `thirdPersonPivots.medium` is set, that value wins.
       */
      explorationPivotHeight?: number;
      /**
       * Player head height used by the water ceiling. The default is 3.2.
       * Non-finite values are ignored and fall back to the default.
       */
      playerHeadHeight?: number;
      /**
       * Time constant for easing crouch changes, in seconds. The default is
       * 0.12. Set to 0 to snap; negative or non-finite values use the default.
       */
      crouchSmoothingTau?: number;
      /** Initial roll in degrees, positive clockwise around the view direction. */
      rollDeg?: number;
      /** Optional physical lens model. */
      lens?: Partial<LensSettings>;
      /** Initial free-camera pose. */
      freePose?: FreeCameraPose;
      /** Optional stereo/XR renderer receiving left and right eye frames. */
      xrRenderer?: XRStereoRenderer;
    },
  ) {
    this.scene = scene;
    this._camera = camera;
    this._playerMesh = playerMesh;
    this._inputManager = inputManager;
    this._getGroundHeight = options?.getGroundHeight;
    this._getWaterLevel = options?.getWaterLevel;
    this._sceneQuery = options?.sceneQuery;
    this._firstPersonEyeHeight =
      typeof options?.firstPersonEyeHeight === 'number' &&
      Number.isFinite(options.firstPersonEyeHeight)
        ? options.firstPersonEyeHeight
        : BabylonCameraSystem.FIRST_PERSON_EYE_HEIGHT;

    const requestedPivots = options?.thirdPersonPivots;
    const defaultPivots = BabylonCameraSystem.DEFAULT_THIRD_PERSON_PIVOTS;
    const close = typeof requestedPivots?.close === 'number' && Number.isFinite(requestedPivots.close)
      ? requestedPivots.close
      : defaultPivots.close;
    const medium = typeof requestedPivots?.medium === 'number' && Number.isFinite(requestedPivots.medium)
      ? requestedPivots.medium
      : defaultPivots.medium;
    const far = typeof requestedPivots?.far === 'number' && Number.isFinite(requestedPivots.far)
      ? requestedPivots.far
      : defaultPivots.far;
    this._thirdPersonPivots = Object.freeze({ close, medium, far });

    const mediumWasSet = typeof requestedPivots?.medium === 'number' && Number.isFinite(requestedPivots.medium);
    this._explorationPivotHeight = mediumWasSet
      ? medium
      : typeof options?.explorationPivotHeight === 'number' &&
          Number.isFinite(options.explorationPivotHeight)
        ? options.explorationPivotHeight
        : BabylonCameraSystem.DEFAULT_EXPLORATION_PIVOT_HEIGHT;

    this._playerHeadHeight =
      typeof options?.playerHeadHeight === 'number' && Number.isFinite(options.playerHeadHeight)
        ? options.playerHeadHeight
        : BabylonCameraSystem.DEFAULT_PLAYER_HEAD_HEIGHT;

    this._crouchSmoothingTau =
      typeof options?.crouchSmoothingTau === 'number' &&
      Number.isFinite(options.crouchSmoothingTau) &&
      options.crouchSmoothingTau >= 0
        ? options.crouchSmoothingTau
        : DEFAULT_CROUCH_SMOOTHING_TAU;
    this._rollDeg =
      typeof options?.rollDeg === 'number' && Number.isFinite(options.rollDeg)
        ? options.rollDeg
        : 0;
    this._lens = options?.lens ? resolveLensSettings(options.lens) : undefined;
    this._xrRenderer = options?.xrRenderer;
    this._freeCamera.setPose(options?.freePose ?? null);

    // ── Instantiate core subsystems ────────────────────────────────────────

    this._profileStack = new ProfileStack();
    this._framingController = new FramingController();
    this._rotationFollow = new RotationFollow();
    this._anticipationController = new AnticipationController();
    this._focusSystem = new FocusSystem();
    this._effectsController = new EffectsController();
    this._splineController = new SplineController();
    this._firstPersonController = new FirstPersonController();
    this._cameraAnimationSystem = new CameraAnimationSystem();
    this._cameraRegistry = new CameraRegistry();

    // ── Instantiate Babylon.js adapters ────────────────────────────────────

    const excludedMeshes = options?.excludedMeshes ?? [playerMesh];
    this._occlusionResolver = options?.occlusionResolver ?? new BabylonOcclusionResolver(
      scene,
      excludedMeshes,
      this._getGroundHeight,
    );
    this._ditheringSystem = new BabylonDitheringSystem(scene);

    // ── Register default profiles ──────────────────────────────────────────

    for (const [name, profile] of Object.entries(DEFAULT_PROFILES)) {
      if (name === 'exploration') {
        const exploration: SettingsProfile = JSON.parse(JSON.stringify(profile));
        exploration.framing.pivotHeight = this._explorationPivotHeight;
        this._profileStack.register(name, exploration);
      } else {
        this._profileStack.register(name, profile);
      }
    }

    // First-person override: exploration framing with a wide pitch range.
    const fpProfile: SettingsProfile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration));
    fpProfile.name = FIRST_PERSON_PROFILE_NAME;
    fpProfile.rotation.minPitch = -BabylonCameraSystem.FIRST_PERSON_PITCH_LIMIT;
    fpProfile.rotation.maxPitch = BabylonCameraSystem.FIRST_PERSON_PITCH_LIMIT;
    this._profileStack.register(fpProfile.name, fpProfile);

    // Contextual squeeze: close over-the-shoulder framing for narrow gaps.
    const tightProfile: SettingsProfile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration));
    tightProfile.name = TIGHT_SPACE_PROFILE_NAME;
    tightProfile.framing.cameraDistance = 2.4;
    tightProfile.framing.pivotHeight = 2.4;
    tightProfile.framing.cameraOffset.x = 0.55;
    tightProfile.framing.baseFov = 60;
    this._profileStack.register(tightProfile.name, tightProfile);

    // Push 'exploration' as the initial profile
    this._profileStack.push('exploration', PRIORITY_BASE);
    this._lastProfileName = this._profileStack.activeProfileName;
    this._camera.minZ = BabylonCameraSystem.NEAR_PLANE_THIRD_PERSON;

    // Initialize follow target from player position. Use the absolute (world)
    // position rather than `.position` directly, once the player root is
    // parented to a mounted vehicle (e.g. a UFO seat), `.position` holds a
    // small seat-local offset instead of a world-space location, which would
    // otherwise lock the camera onto that constant local anchor.
    this._followTarget.copyFrom(this._playerMesh.getAbsolutePosition());

    // Disable ArcRotateCamera's built-in input handling: we control it entirely
    this._camera.detachControl();

    this._pipeline = new CameraPipelineRuntime({
      onError: (plugin, stage, kind, error) => {
        log.error(`Plugin "${plugin.id}" ${stage} (${kind}) error, skipping`, error);
        this._events.emit('pluginError', { pluginId: plugin.id, stage, kind, error });
      },
    });

    if (this._getWaterLevel) {
      this.addPlugin(new WaterClearancePlugin({
        getWaterLevel: this._getWaterLevel,
      }));
    }

    log.info('BabylonCameraSystem initialized');
  }

  // ── ICameraSystem Public API ───────────────────────────────────────────────

  get activeMode(): string {
    return this._activeMode;
  }

  get isTransitioning(): boolean {
    return this._isTransitioning;
  }

  /** Resolved first-person eye height above the follow target. */
  get firstPersonEyeHeight(): number {
    return this._firstPersonEyeHeight;
  }

  /** Resolved third-person pivot heights. */
  get thirdPersonPivots(): Readonly<ThirdPersonPivots> {
    return this._thirdPersonPivots;
  }

  /** Resolved pivot height for the base exploration profile. */
  get explorationPivotHeight(): number {
    return this._explorationPivotHeight;
  }

  /** Resolved player head height used by the water ceiling. */
  get playerHeadHeight(): number {
    return this._playerHeadHeight;
  }

  get rollDeg(): number {
    return this._rollDeg;
  }

  setRoll(rollDeg: number): void {
    if (Number.isFinite(rollDeg)) this._rollDeg = rollDeg;
  }

  get lens(): Readonly<LensSettings> | undefined {
    return this._lens;
  }

  get freePose(): FreeCameraPose | null {
    return this._freeCamera.pose;
  }

  setFreePose(pose: FreeCameraPose | null): void {
    this._freeCamera.setPose(pose);
  }

  applyStereoFrame(frame: XRStereoFrame): boolean {
    if (!this._xrRenderer) return false;
    try {
      this._xrRenderer.applyStereoFrame(frame);
      return true;
    } catch {
      return false;
    }
  }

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

  /** Current eased crouch amount, 0 standing to 1 crouched. */
  get crouchAmount(): number {
    return this._crouchAmount;
  }

  /** Resolved crouch smoothing time constant in seconds. */
  get crouchSmoothingTau(): number {
    return this._crouchSmoothingTau;
  }

  /**
   * Returns the camera's current smoothed follow-target world position as a
   * plain object (not a `Vector3` instance), so callers (e.g. diagnostic
   * tooling) can read it without a class dependency or a defensive clone.
   */
  getFollowTargetWorldPosition(): { x: number; y: number; z: number } {
    return { x: this._followTarget.x, y: this._followTarget.y, z: this._followTarget.z };
  }

  /**
   * Read-only snapshot for demos and tests. Keeps internal degrees intact so
   * the HUD and browser tests can assert the same values the pipeline used.
   */
  getDebugState(): {
    mode: string;
    cycleStep: string;
    azimuthDeg: number;
    elevationDeg: number;
    distance: number;
    fovDeg: number;
    isFirstPerson: boolean;
    isTransitioning: boolean;
    tightSpace: boolean;
    dialogue: boolean;
    focusTargetId: string | null;
    avatarHidden: boolean;
    followTarget: { x: number; y: number; z: number };
  } {
    const radius = (this._camera as unknown as { radius?: number }).radius;
    return {
      mode: this._activeMode,
      cycleStep: this.cycleStep,
      azimuthDeg: this._azimuthDeg,
      elevationDeg: this._elevationDeg,
      distance: typeof radius === 'number' ? radius : 0,
      fovDeg: this._camera.fov / DEG_TO_RAD,
      isFirstPerson: this._isFirstPerson,
      isTransitioning: this._isTransitioning,
      tightSpace: this._tightSpaceActive,
      dialogue: this._dialogueActive,
      focusTargetId: this._focusSystem.lockTarget?.id ?? null,
      avatarHidden: this._getPlayerRenderMeshes().every((mesh) => !mesh.isVisible),
      followTarget: {
        x: this._followTarget.x,
        y: this._followTarget.y,
        z: this._followTarget.z,
      },
    };
  }

  /** True when the lens is below the sampled water surface. */
  isUnderwater(): boolean {
    return this._isUnderwater;
  }

  /** Depth of the lens below the sampled water surface, world units. */
  getUnderwaterDepth(): number {
    return this._underwaterDepth;
  }

  setMode(modeName: string, transitionDuration: number = 0.4): void {
    // Validate mode
    if (!Object.values(CameraMode).includes(modeName as CameraMode)) {
      log.warn(`Unknown camera mode: "${modeName}"`);
      return;
    }

    const previousMode = this._activeMode;
    this._activeMode = modeName;

    if (previousMode === CameraMode.Cinematic && modeName !== CameraMode.Cinematic) {
      this._cinematicGroundState = CINEMATIC_GROUND_REST;
    }

    // Handle first-person transitions
    if (modeName === CameraMode.FirstPerson) {
      if (!this._isFirstPerson) {
        this._isFirstPerson = true;
        this._enterFirstPersonVisibility();
      }
      this._alignFirstPersonView();
    } else if (previousMode === CameraMode.FirstPerson) {
      this._isFirstPerson = false;
      this._exitFirstPersonVisibility();
    }

    // Handle profile switching based on mode
    this._switchProfileForMode(modeName as CameraMode, transitionDuration);
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }

    log.debug(`setMode: ${previousMode} → ${modeName} (duration=${transitionDuration}s)`);
  }

  /**
   * The Camera_Cycle press: near, mid, far, first person, isometric,
   * cinematic, then back to near. The next step comes from the camera's real
   * state, not from a stored counter, so a cinematic shot started by the idle
   * timer (or left by a dialogue) still resolves to the right step. Leaving
   * cinematic always lands on near.
   */
  cycleThirdPerson(): void {
    const previousMode = this._activeMode;
    const steps = BabylonCameraSystem.CYCLE_ORDER;
    const current = this._currentCycleIndex();
    const nextIndex = (current + 1) % steps.length;
    const nextMode = steps[nextIndex];
    // Leaving cinematic restores the gameplay framing captured on entry.
    if (this._activeMode === CameraMode.Cinematic) this._endCinematic();
    // Leaving isometric restores the orbit angles captured on entry.
    this._leaveIsometric();
    this._cycleIndex = nextIndex;
    // Always clear any prior cycle-override profiles so only one is active
    this._profileStack.pop('exploration-close', 0);
    this._profileStack.pop('exploration-medium', 0);
    this._profileStack.pop('exploration-far', 0);
    this._profileStack.pop('isometric', 0);
    this._profileStack.pop('cinematic', 0);
    switch (nextMode) {
      case 'close':
      case 'medium':
      case 'far': {
        // Exit first-person/cinematic if active
        if (this._isFirstPerson) {
          this._isFirstPerson = false;
          this._exitFirstPersonVisibility();
        }
        this._activeMode = CameraMode.ThirdPerson;
        const preset = BabylonCameraSystem.THIRD_PERSON_PRESETS[nextMode];
        // Clone the base exploration profile and override framing fields
        const base = DEFAULT_PROFILES.exploration;
        const override: SettingsProfile = JSON.parse(JSON.stringify(base));
        override.name = `exploration-${nextMode}`;
        override.framing.cameraDistance = preset.distance;
        override.framing.pivotHeight = this._thirdPersonPivots[nextMode];
        override.framing.cameraOffset.x = preset.shoulder;
        override.framing.baseFov = preset.fov;
        this._profileStack.register(override.name, override);
        // Instant profile swap; FramingController's distance smoothing turns
        // the change into a short dolly rather than a pop.
        this._profileStack.push(override.name, PRIORITY_CYCLE, 0);
        break;
      }
      case 'first-person':
        this._isFirstPerson = true;
        this._enterFirstPersonVisibility();
        this._activeMode = CameraMode.FirstPerson;
        this._alignFirstPersonView();
        break;
      case 'isometric':
        if (this._isFirstPerson) {
          this._isFirstPerson = false;
          this._exitFirstPersonVisibility();
        }
        this._activeMode = CameraMode.Isometric;
        this._profileStack.push('isometric', PRIORITY_CYCLE, 0);
        this._enterIsometric();
        break;
      case 'cinematic':
        if (this._isFirstPerson) {
          this._isFirstPerson = false;
          this._exitFirstPersonVisibility();
        }
        this._activeMode = CameraMode.Cinematic;
        this._profileStack.push('cinematic', PRIORITY_CYCLE, 0);
        this._beginCinematic();
        break;
    }
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }
    log.debug(`cycleCamera: → ${nextMode} (dist=${this._profileStack.activeProfile.framing.cameraDistance})`);
  }

  /** The cycle step the camera is on now: close, medium, far, first-person, isometric or cinematic. */
  get cycleStep(): string {
    return BabylonCameraSystem.CYCLE_ORDER[this._currentCycleIndex()];
  }

  /**
   * Contextual squeeze camera. Pushes a close over-the-shoulder profile while
   * the player is inside a narrow gap; `false` blends back to the gameplay
   * framing. First-person (priority 6) still wins over this priority.
   */
  /** Drive the camera's crouch framing from the character controller. */
  setCrouchAmount(amount: number): void {
    this._crouchTarget = Math.min(1, Math.max(0, amount));
  }

  setTightSpace(active: boolean, transitionDuration: number = 0.35): void {
    if (this._tightSpaceActive === active) return;
    this._tightSpaceActive = active;
    if (active) {
      this._profileStack.push(TIGHT_SPACE_PROFILE_NAME, PRIORITY_TIGHT_SPACE, transitionDuration);
    } else {
      this._profileStack.pop(TIGHT_SPACE_PROFILE_NAME, transitionDuration);
    }
  }

  /**
   * Jump directly to one of the three on-foot third-person presets. Used by
   * the lab HUD so close/medium/far are one click instead of cycling.
   */
  setThirdPersonPreset(preset: 'close' | 'medium' | 'far'): void {
    const previousMode = this._activeMode;
    if (this._activeMode === CameraMode.Cinematic) this._endCinematic();
    this._leaveIsometric();
    if (this._isFirstPerson) {
      this._isFirstPerson = false;
      this._exitFirstPersonVisibility();
    }
    this._activeMode = CameraMode.ThirdPerson;
    this._cycleIndex = BabylonCameraSystem.CYCLE_ORDER.indexOf(preset);
    this._profileStack.pop('exploration-close', 0);
    this._profileStack.pop('exploration-medium', 0);
    this._profileStack.pop('exploration-far', 0);
    this._profileStack.pop('isometric', 0);
    this._profileStack.pop('cinematic', 0);

    const config = BabylonCameraSystem.THIRD_PERSON_PRESETS[preset];
    const override: SettingsProfile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration));
    override.name = `exploration-${preset}`;
    override.framing.cameraDistance = config.distance;
    override.framing.pivotHeight = this._thirdPersonPivots[preset];
    override.framing.cameraOffset.x = config.shoulder;
    override.framing.baseFov = config.fov;
    this._profileStack.register(override.name, override);
    this._profileStack.push(override.name, PRIORITY_CYCLE, 0);
    this._isTransitioning = this._profileStack.isTransitioning;
    if (previousMode !== this._activeMode) {
      this._events.emit('modeChanged', { previous: previousMode, mode: this._activeMode });
    }
  }

  /** Index into `CYCLE_ORDER` for the camera's real mode; a third-person mode keeps its last near step. */
  private _currentCycleIndex(): number {
    const steps = BabylonCameraSystem.CYCLE_ORDER;
    if (this._activeMode === CameraMode.Cinematic) return steps.indexOf('cinematic');
    if (this._activeMode === CameraMode.FirstPerson) return steps.indexOf('first-person');
    if (this._activeMode === CameraMode.Isometric) return steps.indexOf('isometric');
    // Third person after a cinematic shot or first person was left outside the
    // cycle falls back to the base exploration profile, which is the mid step.
    return this._cycleIndex <= 2 ? this._cycleIndex : 1;
  }

  toggleCinematic(): void {
    if (this._activeMode === CameraMode.Cinematic) {
      this._endCinematic();
      this.setMode(this._previousThirdPersonMode, 0.4);
    } else {
      if (this._activeMode === CameraMode.ThirdPerson || this._activeMode === CameraMode.Isometric) {
        this._previousThirdPersonMode = this._activeMode;
      }
      this.setMode(CameraMode.Cinematic, 0.4);
      this._beginCinematic();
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

  /**
   * Take over the camera with a framed shot, or release it with `null`.
   *
   * Entering captures the live pose and blends into the shot over
   * `transitionSeconds` (default 0.6). While active, the director may call
   * this again every frame to move the shot; the blend target simply follows.
   * Releasing captures the current shot pose and blends back to the
   * gameplay pose the normal pipeline computes on that frame.
   *
   * First-person is temporarily overridden so the over-the-shoulder shot can
   * show the player avatar; the exact visibility snapshot is restored on exit.
   */
  setDialogueShot(pose: DialogueCameraPose | null, transitionSeconds: number = 0.6, options?: { hidePlayer?: boolean }): void {
    const duration = Math.max(0.01, transitionSeconds);
    if (pose) {
      const hidePlayer = options?.hidePlayer === true;
      if (!this._dialogueActive) {
        this._captureCameraPoseAsDialogueFrom();
        this._dialogueHidePlayer = hidePlayer;
        this._setProximityHidden(false);
        if (this._isFirstPerson || hidePlayer) this._enterDialogueVisibility(!hidePlayer);
        this._dialogueActive = true;
        this._dialogueBlendDuration = duration;
        this._dialogueBlendElapsed = 0;
        this._events.emit('dialogueStarted', { hidePlayer });
      } else if (hidePlayer !== this._dialogueHidePlayer) {
        // The panel became a bottom sheet mid-conversation: the listener's
        // shoulder would cover the only band the sheet leaves visible, so hide
        // the avatar and keep the speaker framed.
        this._dialogueHidePlayer = hidePlayer;
        this._enterDialogueVisibility(!hidePlayer);
      }
      if (this._dialogueBlendingOut) {
        // Released and re-grabbed mid-pull-out: blend from where the lens is.
        this._captureCameraPoseAsDialogueFrom();
        this._dialogueBlendingOut = false;
        this._dialogueBlendDuration = duration;
        this._dialogueBlendElapsed = 0;
      }
      if (!this._dialoguePose) {
        this._dialoguePose = { position: { ...pose.position }, target: { ...pose.target }, fovDeg: pose.fovDeg };
      } else {
        // A node change can swing the shoulder to the other side or retarget
        // to another speaker. Re-blend those jumps so the reframe reads as a
        // camera move instead of a cut; the per-frame push-in delta stays far
        // under this threshold and keeps following smoothly.
        if (!this._dialogueBlendingOut) {
          const dx = pose.position.x - this._dialoguePose.position.x;
          const dy = pose.position.y - this._dialoguePose.position.y;
          const dz = pose.position.z - this._dialoguePose.position.z;
          if (Math.hypot(dx, dy, dz) > DIALOGUE_REFRAME_THRESHOLD) {
            this._captureCameraPoseAsDialogueFrom();
            this._dialogueBlendElapsed = 0;
            this._dialogueBlendDuration = duration;
          }
        }
        this._dialoguePose.position = { ...pose.position };
        this._dialoguePose.target = { ...pose.target };
        this._dialoguePose.fovDeg = pose.fovDeg;
      }
      return;
    }

    if (!this._dialogueActive || this._dialogueBlendingOut) return;
    this._captureCameraPoseAsDialogueFrom();
    this._dialogueBlendingOut = true;
    this._dialogueBlendDuration = duration;
    this._dialogueBlendElapsed = 0;
  }

  /** Whether a framed dialogue shot currently owns the camera. */
  get isDialogueShotActive(): boolean {
    return this._dialogueActive;
  }

  /**
   * Hide the player root and every descendant render mesh for first-person view.
   * The root remains fully active; only render visibility is changed.
   *
   * A snapshot is used instead of relying on inherited visibility so that
   * pre-existing hidden meshes and later visibility changes are restored exactly.
   */
  private _enterFirstPersonVisibility(): void {
    this._firstPersonHidden = true;
    this._applyPlayerVisibility();
  }

  /**
   * Point the first-person view along the player's facing direction. The
   * third-person orbit can be anywhere, including in front of the player; the
   * eye view should start looking where the character faces, not where the
   * orbit lens was.
   */
  private _alignFirstPersonView(): void {
    this._azimuthDeg = this._getPlayerYawDeg() + 180;
    this._elevationDeg = 0;
    this._rotationOverrideActive = false;
    this._focusSystem.releaseLock();
  }

  /** Re-apply hiding after systems such as vehicle visibility updates. */
  private _enforceFirstPersonVisibility(): void {
    if (this._firstPersonHidden || this._proximityHidden) {
      this._applyPlayerVisibility();
    }
  }

  /** Restore visibility when neither first-person nor proximity is hiding the player. */
  private _exitFirstPersonVisibility(): void {
    this._firstPersonHidden = false;
    this._applyPlayerVisibility();
  }

  /** Hide the avatar while occlusion pulls the lens too close to it. */
  private _setProximityHidden(hidden: boolean): void {
    if (this._proximityHidden === hidden) return;
    this._proximityHidden = hidden;
    this._applyPlayerVisibility();
  }

  /**
   * Hide the third-person avatar when occlusion pulls the lens inside its
   * silhouette. Hysteresis keeps the reveal from flickering at the boundary.
   */
  private _updateProximityVisibility(): void {
    if (this._isFirstPerson || this._dialogueActive || this._activeMode === CameraMode.Free) {
      if (this._proximityHidden && !this._isFirstPerson && !this._dialogueActive) {
        this._setProximityHidden(false);
      }
      return;
    }

    const dx = this._scratchCameraPos.x - this._scratchTargetPos.x;
    const dy = this._scratchCameraPos.y - this._scratchTargetPos.y;
    const dz = this._scratchCameraPos.z - this._scratchTargetPos.z;
    const distance = Math.hypot(dx, dy, dz);
    const hide = this._proximityHidden
      ? distance < PROXIMITY_SHOW_DISTANCE
      : distance < PROXIMITY_HIDE_DISTANCE;
    this._setProximityHidden(hide);
  }

  /** Apply the combined first-person and proximity visibility state. */
  private _applyPlayerVisibility(): void {
    const shouldHide = this._firstPersonHidden || this._proximityHidden;
    const meshes = this._getPlayerRenderMeshes();
    if (shouldHide) {
      if (this._playerVisibilitySnapshot.size === 0) {
        for (const mesh of meshes) {
          this._playerVisibilitySnapshot.set(mesh, mesh.isVisible);
        }
      }
      for (const mesh of meshes) mesh.isVisible = false;
      return;
    }

    for (const [mesh, isVisible] of this._playerVisibilitySnapshot) {
      mesh.isVisible = isVisible;
    }
    this._playerVisibilitySnapshot.clear();
  }

  /** Return the player root and all descendant render meshes without duplicates. */
  private _getPlayerRenderMeshes(): AbstractMesh[] {
    const descendants = this._playerMesh.getChildMeshes?.(false) ?? [];
    return [this._playerMesh, ...descendants.filter((mesh) => mesh !== this._playerMesh)];
  }

  setInvertX(invert: boolean): void {
    this._invertX = invert;
  }

  setInvertY(invert: boolean): void {
    this._invertY = invert;
  }

  // ── Per-Frame Update ───────────────────────────────────────────────────────

  /** `deltaTime` is in seconds (the 0.1 clamp below is a 100ms spiral-of-death guard). */
  update(deltaTime: number): void {
    // Clamp deltaTime to prevent spiral-of-death on lag spikes
    const dt = Math.min(deltaTime, 0.1);

    this._crouchAmount = stepCrouchAmount(
      this._crouchAmount,
      this._crouchTarget,
      dt,
      this._crouchSmoothingTau,
    );

    // Other systems may change player visibility while first-person is active
    // (for example, vehicle mount/dismount), so enforce the render-only hide.
    if (!this._dialogueActive) this._enforceFirstPersonVisibility();

    // First-person uses wider pitch limits and a tight near plane. Synced here
    // (not in each entry/exit path) because FP can be entered via T, V cycle
    // or setMode.
    if (this._isFirstPerson !== this._firstPersonProfileActive) {
      this._firstPersonProfileActive = this._isFirstPerson;
      if (this._isFirstPerson) {
        this._profileStack.push(FIRST_PERSON_PROFILE_NAME, PRIORITY_FIRST_PERSON, 0);
      } else {
        this._profileStack.pop(FIRST_PERSON_PROFILE_NAME, 0);
      }
      this._camera.minZ = this._isFirstPerson
        ? BabylonCameraSystem.NEAR_PLANE_FIRST_PERSON
        : BabylonCameraSystem.NEAR_PLANE_THIRD_PERSON;
    }

    this._samplePlayerSpeed(dt);

    // ── 1. ProfileStack → get blended profile ────────────────────────────

    let profile: SettingsProfile;
    try {
      profile = this._profileStack.getBlendedProfile(dt);
      this._isTransitioning = this._profileStack.isTransitioning;
    } catch (e) {
      log.error('ProfileStack error, using fallback', e);
      profile = DEFAULT_PROFILES.exploration;
    }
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

    // Cast profile to SettingsProfileLike for subsystem calls
    const profileLike = profile as unknown as SettingsProfileLike;

    this._syncFrameState(this._activeMode === CameraMode.Cinematic);
    this._frameState.profileName = profile.name;
    this._runPlugins('afterProfile', dt);

    // ── Read input ───────────────────────────────────────────────────────

    let mouseDeltaX = 0;
    let mouseDeltaY = 0;
    let isAiming = false;

    try {
      mouseDeltaX = this._inputManager.getMouseDeltaX();
      mouseDeltaY = this._inputManager.getMouseDeltaY();
      isAiming = this._inputManager.isAiming();
    } catch (e) {
      log.error('InputManager error', e);
    }

    // Apply inversion
    if (this._invertX) mouseDeltaX = -mouseDeltaX;
    if (this._invertY) mouseDeltaY = -mouseDeltaY;

    const hasManualInput = Math.abs(mouseDeltaX) > 0.001 || Math.abs(mouseDeltaY) > 0.001;

    // ── Cinematic Auto-Rotation ──────────────────────────────────────────
    if (this._activeMode === CameraMode.Cinematic) {
      this._cinematicTimer += dt;
      if (this._cinematicTimer >= this._cinematicShotDuration) {
        this._cinematicTimer = 0;
        // Randomize next shot duration between 6-10 seconds
        this._cinematicShotDuration = 6 + Math.random() * 4;
        this._cinematicAngleIndex = (this._cinematicAngleIndex + 1) % BabylonCameraSystem.CINEMATIC_ANGLES.length;
        this._cutToCinematicShot(this._cinematicAngleIndex);
      }
      // One slow camera move per shot: pan (orbit), crane (boom), dolly (push/pull).
      const angle = BabylonCameraSystem.CINEMATIC_ANGLES[this._cinematicAngleIndex];
      this._azimuthDeg += angle.pan * dt;
      this._elevationDeg = Math.max(-15, Math.min(75, this._elevationDeg + angle.crane * dt));
      this._cinematicShotDistance = Math.max(4, this._cinematicShotDistance + angle.dolly * dt);
    } else {
      this._cinematicTimer = 0;
    }

    // ── Rotation Override Processing ─────────────────────────────────────

    // In cinematic mode, skip manual input and rotation follow: camera is autonomous
    if (this._activeMode === CameraMode.Cinematic) {
      // Don't apply manual input or rotation follow in cinematic mode
      // The cinematic auto-rotation above handles azimuth/elevation
    } else if (this._rotationOverrideActive) {
      // Interrupt override if manual input is detected
      if (hasManualInput) {
        this._rotationOverrideActive = false;
      } else {
        // Advance elapsed time
        this._rotationOverrideElapsed += dt;

        // Compute progress t clamped to [0, 1]
        const t = this._rotationOverrideDuration > 0
          ? Math.min(this._rotationOverrideElapsed / this._rotationOverrideDuration, 1)
          : 1;

        // Apply smoothstep easing: 3t² - 2t³
        const s = t * t * (3 - 2 * t);

        // Lerp azimuth and elevation from start to target
        this._azimuthDeg = this._rotationOverrideStartAzimuth +
          (this._rotationOverrideTargetAzimuth - this._rotationOverrideStartAzimuth) * s;
        this._elevationDeg = this._rotationOverrideStartElevation +
          (this._rotationOverrideTargetElevation - this._rotationOverrideStartElevation) * s;

        // Deactivate override when complete
        if (t >= 1) {
          this._rotationOverrideActive = false;
        }
      }
    }

    // When override is NOT active (or was just interrupted), apply normal input + follow
    if (!this._rotationOverrideActive || hasManualInput) {
      // Only apply manual input if override is not active
      if (!this._rotationOverrideActive) {
        // Apply manual rotation input (degrees)
        this._azimuthDeg += mouseDeltaX;
        this._elevationDeg += mouseDeltaY;
      }

      // ── 2. RotationFollow → compute azimuth/elevation ──────────────────

      if (!this._rotationOverrideActive) {
        try {
          const movementDir = this._getPlayerMovementDirection();
          const verticalVelocity = this._getPlayerVerticalVelocity();
          const isStationary = movementDir === null;

          let ceilingDistance: number | null = null;
          if (this._sceneQuery && profile.rotation.enableCeilingAnticipation) {
            const playerPos = this._playerMesh.getAbsolutePosition();
            ceilingDistance = this._sceneQuery.ceilingCheck(
              { x: playerPos.x, y: playerPos.y, z: playerPos.z },
              profile.rotation.ceilingUpCheckDistance,
            );
          }

          const rotResult = this._rotationFollow.update(
            this._azimuthDeg,
            this._elevationDeg,
            movementDir,
            verticalVelocity,
            hasManualInput,
            isStationary,
            profileLike,
            dt,
            ceilingDistance,
          );

          this._azimuthDeg = rotResult.azimuth;
          this._elevationDeg = rotResult.elevation;
        } catch (e) {
          log.error('RotationFollow error, skipping', e);
        }
      }
    }

    this._frameState.azimuthDeg = this._azimuthDeg;
    this._frameState.elevationDeg = this._elevationDeg;
    this._runPlugins('afterRotation', dt);
    this._adoptStateAngles();

    // ── 3. AnticipationController → compute target offset ────────────────

    let anticipationOffset: Vector3Like = { x: 0, y: 0, z: 0 };
    try {
      const movementDir = this._getPlayerMovementDirection();
      const speed = this._getPlayerSpeed();
      anticipationOffset = this._anticipationController.update(
        movementDir,
        speed,
        profileLike,
        dt,
      );
    } catch (e) {
      log.error('AnticipationController error, skipping', e);
    }

    // ── 4. FramingController → compute radius/height/lateral ─────────────

    let radius = profile.framing.cameraDistance;
    let heightOffset = profile.framing.pivotHeight;
    let lateralOffset = 0;

    try {
      const pitchRad = this._elevationDeg * DEG_TO_RAD;
      this._framingController.update(profileLike, pitchRad, isAiming, dt);
      const framing = this._framingController.getFraming();
      radius = framing.radius;
      // Pivot stays near shoulder height; only a fraction of the framing
      // controller's pitch→height curve is applied (see PITCH_PIVOT_INFLUENCE).
      heightOffset = profile.framing.pivotHeight +
        framing.heightOffset * BabylonCameraSystem.PITCH_PIVOT_INFLUENCE;
      heightOffset -= BabylonCameraSystem.CROUCH_PIVOT_DROP * this._crouchAmount;
      lateralOffset = framing.lateralOffset;

      // GTA-style pitch framing: pull in as the camera drops below the pivot
      // (looking up), ease out slightly as it rises (looking down).
      const el = this._elevationDeg;
      const minPitch = profile.rotation.minPitch;
      const maxPitch = profile.rotation.maxPitch;
      if (el < 0 && minPitch < 0) {
        radius *= 1 - BabylonCameraSystem.PITCH_PULL_IN * Math.min(1, el / minPitch);
      } else if (el > 0 && maxPitch > 0) {
        radius *= 1 + BabylonCameraSystem.PITCH_PUSH_OUT * Math.min(1, el / maxPitch);
      }
    } catch (e) {
      log.error('FramingController error, using defaults', e);
    }

    this._frameState.radius = radius;
    this._frameState.heightOffset = heightOffset;
    this._frameState.lateralOffset = lateralOffset;
    this._runPlugins('afterFraming', dt);
    const hookRadius = this._frameState.radius;
    if (typeof hookRadius === 'number' && Number.isFinite(hookRadius)) {
      radius = Math.max(0, hookRadius);
    }
    const hookHeight = this._frameState.heightOffset;
    if (typeof hookHeight === 'number' && Number.isFinite(hookHeight)) {
      heightOffset = hookHeight;
    }
    const hookLateral = this._frameState.lateralOffset;
    if (typeof hookLateral === 'number' && Number.isFinite(hookLateral)) {
      lateralOffset = hookLateral;
    }

    // ── 5. EffectsController → compute FOV delta, distance delta, shake ──

    let fovDelta = 0;
    let distanceDelta = 0;
    let shakeOffset: Vector3Like = { x: 0, y: 0, z: 0 };

    try {
      const speed = this._getPlayerSpeed();
      const pitchRad = this._elevationDeg * DEG_TO_RAD;
      const effects = this._effectsController.update(profileLike, speed, pitchRad, dt, {
        velocity: this._playerVelocity,
        yawRate: this._playerYawRateDeg,
      });
      fovDelta = effects.fovDelta;
      distanceDelta = effects.distanceDelta;
      shakeOffset = effects.shakeOffset;
      this._lastShakeOffset.x = shakeOffset.x;
      this._lastShakeOffset.y = shakeOffset.y;
      this._lastShakeOffset.z = shakeOffset.z;
    } catch (e) {
      log.error('EffectsController error, skipping', e);
      this._lastShakeOffset.x = 0;
      this._lastShakeOffset.y = 0;
      this._lastShakeOffset.z = 0;
    }

    this._runPlugins('afterEffects', dt);

    // ── 6. FocusSystem → override azimuth/elevation if locked ────────────

    try {
      const worldPos = this._playerMesh.getAbsolutePosition();
      const playerPos: Vector3Like = {
        x: worldPos.x,
        y: worldPos.y,
        z: worldPos.z,
      };

      // Wire line-of-sight through the scene query when one is available.
      let hasLineOfSight = true;
      if (this._sceneQuery) {
        const lockTarget = this._focusSystem.lockTarget;
        if (lockTarget) {
          hasLineOfSight = this._sceneQuery.hasLineOfSight(playerPos, lockTarget.getPosition());
        }
      }
      this._focusSystem.setLineOfSight(hasLineOfSight);

      // Wire manual input state
      this._focusSystem.setManualInputActive(hasManualInput);

      const focusResult = this._focusSystem.update(playerPos, profileLike, dt);
      if (focusResult !== null) {
        // Blend toward focus target rotation
        this._azimuthDeg = focusResult.azimuth;
        this._elevationDeg = focusResult.elevation;
      }
    } catch (e) {
      log.error('FocusSystem error, skipping', e);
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

    // ── 7. FirstPersonController → head bob (if first-person mode) ───────

    let headBobOffset: Vector3Like = { x: 0, y: 0, z: 0 };

    if (this._isFirstPerson) {
      try {
        const speed = this._getPlayerSpeed();
        const isSprinting = speed > 6; // Simplified sprint detection
        const fpResult = this._firstPersonController.update(speed, isSprinting, profileLike, dt);
        headBobOffset = fpResult.headBobOffset;
      } catch (e) {
        log.error('FirstPersonController error, skipping', e);
      }
    }

    this._runPlugins('afterFirstPerson', dt);

    // ── Smooth follow target ─────────────────────────────────────────────

    // Absolute position, not `.position`: see note in the constructor about
    // parented vehicle seats (UFOs) making `.position` local-space.
    const rawTarget = this._playerMesh.getAbsolutePosition();
    // Snap to player on the first frame (avoid lerping from origin) and on
    // teleports; otherwise follow with frame-rate independent smoothing.
    const fdx = rawTarget.x - this._followTarget.x;
    const fdy = rawTarget.y - this._followTarget.y;
    const fdz = rawTarget.z - this._followTarget.z;
    const snapDist = BabylonCameraSystem.FOLLOW_SNAP_DISTANCE;
    if (!this._followTargetInitialized || fdx * fdx + fdy * fdy + fdz * fdz > snapDist * snapDist) {
      this._followTarget.copyFrom(rawTarget);
      this._followTargetInitialized = true;
    } else if (this._isFirstPerson) {
      // First person is rigid to the head: lag here reads as motion sickness.
      this._followTarget.copyFrom(rawTarget);
    } else {
      const th = 1 - Math.exp(-BabylonCameraSystem.FOLLOW_RATE_HORIZONTAL * dt);
      const tv = 1 - Math.exp(-BabylonCameraSystem.FOLLOW_RATE_VERTICAL * dt);
      this._followTarget.x += fdx * th;
      this._followTarget.y += fdy * tv;
      this._followTarget.z += fdz * th;
    }

    // Apply anticipation offset to follow target
    const effectiveTargetX = this._followTarget.x + anticipationOffset.x;
    const effectiveTargetY = this._followTarget.y + anticipationOffset.y;
    const effectiveTargetZ = this._followTarget.z + anticipationOffset.z;

    const isCinematic = this._activeMode === CameraMode.Cinematic;

    // ── Plugin hook: beforeUpdate ─────────────────────────────────────────
    this._syncFrameState(isCinematic);
    this._runPlugins('beforeUpdate', dt);

    // ── 8. Compute desired position from spherical coords ────────────────

    // In cinematic mode, lock the shot: bypass framing/effects distance
    // so the shot holds its composition for its full duration (no zoom drift).
    const effectiveRadius = isCinematic
      ? this._cinematicShotDistance
      : radius + distanceDelta;
    const azRad = this._azimuthDeg * DEG_TO_RAD;
    const elRad = this._elevationDeg * DEG_TO_RAD;
    // Camera-right lateral (shoulder) offset, shared by camera and pivot.
    // The camera looks along -(sin az, 0, cos az); in Babylon's left-handed
    // frame its right vector is (-cos az, 0, sin az). (The previous formula
    // used the opposite sign, so "right shoulder" sat over the left.)
    const shoulderX = this._isFirstPerson ? 0 : -lateralOffset * Math.cos(azRad);
    const shoulderZ = this._isFirstPerson ? 0 : lateralOffset * Math.sin(azRad);

    if (this._isFirstPerson) {
      // First-person: fixed eye height (no pitch-dependent pivot), zero radius
      this._scratchDesiredPos.set(
        this._followTarget.x + headBobOffset.x,
        this._followTarget.y +
          this._firstPersonEyeHeight -
          BabylonCameraSystem.CROUCH_EYE_DROP * this._crouchAmount +
          headBobOffset.y,
        this._followTarget.z + headBobOffset.z,
      );
    } else {
      // Third-person: spherical coordinates
      this._scratchDesiredPos.set(
        effectiveTargetX + effectiveRadius * Math.sin(azRad) * Math.cos(elRad) + shoulderX,
        effectiveTargetY + heightOffset + effectiveRadius * Math.sin(elRad),
        effectiveTargetZ + effectiveRadius * Math.cos(azRad) * Math.cos(elRad) + shoulderZ,
      );

      // Apply shake offset
      this._scratchDesiredPos.x += shakeOffset.x;
      this._scratchDesiredPos.y += shakeOffset.y;
      this._scratchDesiredPos.z += shakeOffset.z;
    }

    // Third-person target is independent of the final lens position, so it can
    // be resolved before the spline stage. First-person needs the final lens.
    if (!this._isFirstPerson) {
      this._scratchTargetPos.set(
        effectiveTargetX + shoulderX,
        effectiveTargetY + heightOffset,
        effectiveTargetZ + shoulderZ,
      );
    }

    // ── 9. SplineController → override position if active ────────────────

    let splineActive = false;
    try {
      const splineWorldPos = this._playerMesh.getAbsolutePosition();
      const playerPos: Vector3Like = {
        x: splineWorldPos.x,
        y: splineWorldPos.y,
        z: splineWorldPos.z,
      };
      const splineResult = this._splineController.update(playerPos, dt);
      if (splineResult !== null) {
        splineActive = true;
        this._scratchDesiredPos.set(
          splineResult.position.x,
          splineResult.position.y,
          splineResult.position.z,
        );
        this._scratchTargetPos.set(
          splineResult.lookAt.x,
          splineResult.lookAt.y,
          splineResult.lookAt.z,
        );
      }
    } catch (e) {
      log.error('SplineController error, skipping', e);
    }

    this._frameState.position = this._scratchDesiredPos;
    this._frameState.target = this._scratchTargetPos;
    this._runPlugins('afterSpline', dt);
    this._adoptDesiredPose();

    // ── 10. OcclusionResolver → resolve safe position ────────────────────
    // Resolve from the same pivot used by the third-person look-at target.
    // The resolver keeps the preferred orbit radius as a maximum and smoothly
    // compresses it when a wall or the floor blocks the requested direction.
    // First-person and spline cameras retain their own positioning rules.
    if (!this._isFirstPerson && !splineActive) {
      // Over-the-shoulder: the pivot shifts with the camera so the player
      // sits off-centre (GTA/RDR framing) rather than the camera merely
      // angling back toward a centred player.
      this._scratchTargetPos.set(
        effectiveTargetX + shoulderX,
        effectiveTargetY + heightOffset,
        effectiveTargetZ + shoulderZ,
      );
      this._scratchCameraPos.copyFrom(
        this._occlusionResolver.resolve(
          this._scratchTargetPos,
          this._scratchDesiredPos,
          profile,
          dt,
        ),
      );
    } else {
      this._scratchCameraPos.copyFrom(this._scratchDesiredPos);
    }

    this._frameState.position = this._scratchCameraPos;
    this._frameState.target = this._scratchTargetPos;
    this._runPlugins('afterOcclusion', dt);
    this._adoptFramePose();
    const desiredDistance = Vector3.Distance(this._scratchDesiredPos, this._scratchTargetPos);
    const resolvedDistance = Vector3.Distance(this._scratchCameraPos, this._scratchTargetPos);
    const occluded = resolvedDistance < desiredDistance - 0.01;
    if (occluded !== this._lastOccluded) {
      this._events.emit('occlusionChanged', { occluded, distance: resolvedDistance });
      this._lastOccluded = occluded;
    }

    // ── 10.5. CameraAnimationSystem → additive offsets ───────────────────

    let animFovOffset = 0;
    try {
      const animResult = this._cameraAnimationSystem.update(dt);
      this._scratchCameraPos.x += animResult.positionOffset.x;
      this._scratchCameraPos.y += animResult.positionOffset.y;
      this._scratchCameraPos.z += animResult.positionOffset.z;
      animFovOffset = animResult.fovOffset;
    } catch (e) {
      log.error('CameraAnimationSystem error, skipping', e);
    }

    this._frameState.position = this._scratchCameraPos;
    this._frameState.target = this._scratchTargetPos;
    this._runPlugins('afterAnimation', dt);
    this._adoptFramePose();

    // ── 11. DitheringSystem → update mesh opacity ────────────────────────
    // Fade props that still sit between the lens and the player after the
    // occlusion resolver has done its pull-in. Terrain and the dais are
    // tagged non-dithereable in the demo so the floor never ghosts.
    if (!this._isFirstPerson && !splineActive) {
      if (this._focusSystem.lockTarget) {
        // A focused prop is the subject, not an occluder. Restore it and
        // everything else instead of ghosting the thing the player is
        // inspecting.
        this._ditheringSystem.restore();
      } else {
        try {
          this._ditheringSystem.update(
            this._scratchCameraPos,
            this._scratchTargetPos,
            profile,
            dt,
          );
        } catch (e) {
          log.error('DitheringSystem error, skipping', e);
        }
      }
    } else {
      this._ditheringSystem.restore();
    }

    this._frameState.position = this._scratchCameraPos;
    this._frameState.target = this._scratchTargetPos;
    this._runPlugins('afterDithering', dt);
    this._adoptFramePose();

    // ── 11.5. Ground clamp: prevent camera from going below terrain ─────
    // When a terrain height query is available, clamp the camera Y so it
    // never clips through the ground. Cinematic shots use an eased lift and
    // dolly-out; gameplay keeps the existing 0.5 unit clamp.
    if (this._getGroundHeight) {
      if (isCinematic && !splineActive) {
        this._applyCinematicGroundClearance(
          effectiveTargetX + shoulderX,
          effectiveTargetY + heightOffset,
          effectiveTargetZ + shoulderZ,
          dt,
        );
      } else {
        const groundY = this._getGroundHeight(this._scratchCameraPos.x, this._scratchCameraPos.z);
        const GROUND_CLEARANCE = 0.5;
        if (this._scratchCameraPos.y < groundY + GROUND_CLEARANCE) {
          this._scratchCameraPos.y = groundY + GROUND_CLEARANCE;
        }
      }
    }

    this._frameState.position = this._scratchCameraPos;
    this._frameState.target = this._scratchTargetPos;
    this._runPlugins('afterGround', dt);
    this._adoptFramePose();

    // ── 11.6. Resolve the first-person look target before plugins ────────
    if (!splineActive && this._isFirstPerson) {
      // First-person uses the eye heading. Entering the mode aligns the
      // orbit to the player's facing direction, so this view starts where
      // the character looks instead of inheriting the third-person orbit.
      const lookDirX = -Math.sin(azRad) * Math.cos(elRad);
      const lookDirY = -Math.sin(elRad);
      const lookDirZ = -Math.cos(azRad) * Math.cos(elRad);
      this._scratchTargetPos.set(
        this._scratchCameraPos.x + lookDirX,
        this._scratchCameraPos.y + lookDirY,
        this._scratchCameraPos.z + lookDirZ,
      );
    }

    // Apply FOV (base + delta + animation offset, converted from degrees to radians)
    // In cinematic mode, lock the FOV to the per-shot value: no speed-FOV drift.
    const baseFov = profile.framing.baseFov + profile.framing.fovOffset;
    const finalFovDeg = this._lens
      ? lensVerticalFovDeg(this._lens)
      : isCinematic
        ? this._cinematicShotFov
        : baseFov + fovDelta + animFovOffset;
    this._frameState.position = this._scratchCameraPos;
    this._frameState.target = this._scratchTargetPos;
    this._frameState.fovDeg = finalFovDeg;

    // ── 11.7. Plugin hook: afterPosition ─────────────────────────────────
    // Runs after ground clearance and before the pose reaches the camera, so
    // final clearance such as the water ceiling can win over the ground clamp.
    this._runPlugins('afterPosition', dt);

    // Adopt plugin output, including a replaced position or target object.
    this._adoptFramePose();
    const wasUnderwater = this._isUnderwater;
    this._isUnderwater = this._frameState.underwater;
    this._underwaterDepth = this._frameState.underwaterDepth;
    if (typeof this._frameState.rollDeg === 'number' && Number.isFinite(this._frameState.rollDeg)) {
      this._rollDeg = this._frameState.rollDeg;
    }
    if (this._isUnderwater !== wasUnderwater) {
      this._events.emit('underwaterChanged', {
        underwater: this._isUnderwater,
        depth: this._underwaterDepth,
      });
    }
    this._updateProximityVisibility();

    // ── 12. Apply to ArcRotateCamera ─────────────────────────────────────

    let applyFovDeg = this._frameState.fovDeg;
    let applyRollDeg = this._rollDeg;
    let baseUp = Vector3.Up();
    const freePose = this._activeMode === CameraMode.Free ? this._freeCamera.pose : null;
    if (freePose) {
      this._scratchCameraPos.set(freePose.position.x, freePose.position.y, freePose.position.z);
      this._scratchTargetPos.set(freePose.target.x, freePose.target.y, freePose.target.z);
      if (freePose.fovDeg !== undefined) applyFovDeg = freePose.fovDeg;
      applyRollDeg = freePose.rollDeg ?? this._rollDeg;
      if (freePose.up) baseUp = new Vector3(freePose.up.x, freePose.up.y, freePose.up.z);
    }

    this._camera.position.copyFrom(this._scratchCameraPos);
    this._camera.upVector?.set(baseUp.x, baseUp.y, baseUp.z);
    this._camera.setTarget(this._scratchTargetPos);

    // ArcRotateCamera derives its rendered position from (target + spherical(alpha,
    // beta, radius)) on each view-matrix compute. Since we set `position` and
    // `target` directly but never touched alpha/beta/radius, Babylon would
    // otherwise overwrite our manual position (including the shake offset) at
    // render time. Rebuild the spherical params from the current position/target
    // so they faithfully reflect what we computed.
    this._camera.rebuildAnglesAndRadius();
    if (applyRollDeg !== 0) {
      const forward = this._scratchTargetPos.subtract(this._scratchCameraPos).normalize();
      const rotation = Matrix.RotationAxis(forward, -applyRollDeg * DEG_TO_RAD);
      const rolledUp = Vector3.TransformNormal(baseUp, rotation);
      this._camera.upVector?.copyFrom(rolledUp);
    }

    this._camera.fov = applyFovDeg * DEG_TO_RAD;

    // ── 13. Dialogue shot override ──────────────────────────────────────
    // Runs last so the framed conversation pose wins over follow, focus and
    // occlusion for this frame, while still blending from the gameplay pose
    // the pipeline just computed.
    if (this._dialogueActive) {
      this._applyDialogueShot(dt);
    }

    // ── Verbose DEV logging ──────────────────────────────────────────────

    if (import.meta.env.DEV && this.verboseLogging) {
      this._logTimer -= dt;
      if (this._logTimer <= 0) {
        this._logTimer = 1.0;
        log.debug(
          `mode=${this._activeMode}` +
          ` | az=${this._azimuthDeg.toFixed(1)}° el=${this._elevationDeg.toFixed(1)}°` +
          ` | radius=${radius.toFixed(2)} height=${heightOffset.toFixed(2)}` +
          ` | fov=${(baseFov + fovDelta).toFixed(1)}°` +
          ` | fp=${this._isFirstPerson} spline=${splineActive}`,
        );
      }
    }
  }

  // ── Dispose ────────────────────────────────────────────────────────────────

  dispose(): void {
    this._isFirstPerson = false;
    this._proximityHidden = false;
    this._exitFirstPersonVisibility();

    this._pipeline.dispose();
    this._events.clear();

    this._ditheringSystem.dispose();
    log.info('BabylonCameraSystem disposed');
  }

  // ── Rotation Override API ────────────────────────────────────────────────────

  /**
   * Smoothly rotate the camera to the specified azimuth and elevation over the
   * given duration. Suppresses yaw/pitch follow and manual input until complete.
   * Can be interrupted by a new override or manual input.
   */
  setRotation(azimuth: number, elevation: number, duration: number): void {
    this._rotationOverrideActive = true;
    this._rotationOverrideTargetAzimuth = azimuth;
    this._rotationOverrideTargetElevation = elevation;
    this._rotationOverrideDuration = Math.max(0, duration);
    this._rotationOverrideElapsed = 0;
    this._rotationOverrideStartAzimuth = this._azimuthDeg;
    this._rotationOverrideStartElevation = this._elevationDeg;
  }

  /**
   * Rotate the camera to sit behind a player facing `headingRad`
   * (`atan2(x, z)` convention) over the given duration. Elevation is preserved.
   */
  resetBehindPlayer(duration: number, headingRad = 0): void {
    const playerFacingAzimuth = headingRad * (180 / Math.PI);
    // The camera offset is (sin az, cos az), so "behind" a player facing yaw θ
    // is az = θ + 180° (see `_cutToCinematicShot`).
    this.setRotation(playerFacingAzimuth + 180, this._elevationDeg, duration);
  }

  // ── Extended API (beyond ICameraSystem) ────────────────────────────────────

  /** Access the ProfileStack for runtime profile management */
  get profileStack(): ProfileStack {
    return this._profileStack;
  }

  /** Access the FocusSystem for lock-on control */
  get focusSystem(): FocusSystem {
    return this._focusSystem;
  }

  /** Access the SplineController for cinematic sequences */
  get splineController(): SplineController {
    return this._splineController;
  }

  /** Strain target in [0, 1]. The effects controller eases toward it. */
  setStrain(value: number): void {
    this._effectsController.setStrain(value);
  }

  /** Current eased strain in [0, 1]. */
  get strain(): number {
    return this._effectsController.strain;
  }

  /**
   * Comfort scale for all camera shake, the body mount and the kick and rhythm plugins, in [0, 1].
   * Hosts set it to 0 for reduced motion.
   */
  setMotionScale(value: number): void {
    this._effectsController.setMotionScale(value);
  }

  /** Current comfort scale in [0, 1]. */
  get motionScale(): number {
    return this._effectsController.motionScale;
  }

  /** Forces the body mount on or off for every profile. Null follows the profile again. */
  setBodyMountOverride(enabled: boolean | null): void {
    this._effectsController.setBodyMountOverride(enabled);
  }

  /** The forced body mount state, or null when the profile decides. */
  get bodyMountOverride(): boolean | null {
    return this._effectsController.bodyMountOverride;
  }

  /** Shake offset from the last frame, in world units. Returns a copy. */
  get lastShakeOffset(): Vector3Like {
    return { x: this._lastShakeOffset.x, y: this._lastShakeOffset.y, z: this._lastShakeOffset.z };
  }

  /** Access the EffectsController for triggering shakes */
  get effectsController(): EffectsController {
    return this._effectsController;
  }

  /** Access the FramingController for shoulder swap */
  get framingController(): FramingController {
    return this._framingController;
  }

  /** Access the CameraAnimationSystem for keyframe animations */
  get cameraAnimationSystem(): CameraAnimationSystem {
    return this._cameraAnimationSystem;
  }

  /** Access the CameraRegistry for multi-camera switching */
  get cameraRegistry(): CameraRegistry {
    return this._cameraRegistry;
  }

  /** Typed lifecycle events. */
  get events(): CameraEventEmitter {
    return this._events;
  }

  /** Registered frame plugins, in execution order. */
  get plugins(): readonly CameraPipelinePlugin[] {
    return this._pipeline.plugins;
  }

  /** Add a per-frame plugin. Registering an existing id replaces it in place. */
  addPlugin(plugin: CameraPipelinePlugin): void {
    if (!plugin || typeof plugin.id !== 'string' || plugin.id.length === 0) {
      log.warn('addPlugin: plugin must have a non-empty id');
      return;
    }
    this._pipeline.addPlugin(plugin);
  }

  /** Remove a plugin by id and dispose it. */
  removePlugin(id: string): void {
    this._pipeline.removePlugin(id);
  }

  private _syncFrameState(isCinematic: boolean): void {
    const state = this._frameState;
    state.position = this._scratchCameraPos;
    state.target = this._scratchTargetPos;
    state.followTarget = this._followTarget;
    this._scratchHeadPosition.set(
      this._followTarget.x,
      this._followTarget.y + this._playerHeadHeight,
      this._followTarget.z,
    );
    state.headPosition = this._scratchHeadPosition;
    state.fovDeg = this._camera.fov / DEG_TO_RAD;
    state.mode = this._activeMode;
    state.isCinematic = isCinematic;
    state.isFirstPerson = this._isFirstPerson;
    state.underwater = this._isUnderwater;
    state.underwaterDepth = this._underwaterDepth;
    state.rollDeg = this._rollDeg;
  }

  private _runPlugins(stage: CameraPipelineStage, dt: number): void {
    this._pipeline.run(stage, this._frameState, dt);
  }

  /** Copy a plugin-replaced pose back into the orchestrator scratch vectors. */
  private _adoptFramePose(): void {
    const position = this._frameState.position;
    this._scratchCameraPos.set(position.x, position.y, position.z);
    this._frameState.position = this._scratchCameraPos;
    const target = this._frameState.target;
    this._scratchTargetPos.set(target.x, target.y, target.z);
    this._frameState.target = this._scratchTargetPos;
  }

  /** Copy a plugin-replaced pre-occlusion pose back into the desired scratch vector. */
  private _adoptDesiredPose(): void {
    const position = this._frameState.position;
    this._scratchDesiredPos.set(position.x, position.y, position.z);
    this._frameState.position = this._scratchDesiredPos;
    const target = this._frameState.target;
    this._scratchTargetPos.set(target.x, target.y, target.z);
    this._frameState.target = this._scratchTargetPos;
  }

  private _adoptStateAngles(): void {
    const azimuth = this._frameState.azimuthDeg;
    if (typeof azimuth === 'number' && Number.isFinite(azimuth)) {
      this._azimuthDeg = azimuth;
    }
    const elevation = this._frameState.elevationDeg;
    if (typeof elevation === 'number' && Number.isFinite(elevation)) {
      this._elevationDeg = elevation;
    }
  }

  /** Push a profile onto the stack (convenience wrapper) */
  pushProfile(name: string, priority: number, blendDuration?: number): void {
    this._profileStack.push(name, priority, blendDuration);
  }

  /** Pop a profile from the stack (convenience wrapper) */
  popProfile(name: string, blendDuration?: number): void {
    this._profileStack.pop(name, blendDuration);
  }

  /** Register a custom profile */
  registerProfile(name: string, profile: SettingsProfile): void {
    this._profileStack.register(name, profile);
  }

  /** Trigger a camera shake */
  addShake(params: ShakeParams): void {
    this._effectsController.addShake(params);
  }

  /** Try to lock on to a focus target */
  tryLockOn(candidates: FocusTarget[]): boolean {
    const worldPos = this._playerMesh.getAbsolutePosition();
    const playerPos: Vector3Like = {
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
    };
    const profile = this._profileStack.activeProfile as unknown as SettingsProfileLike;
    return this._focusSystem.tryLockOn(playerPos, candidates, profile);
  }

  /** Release focus lock */
  releaseLock(): void {
    this._focusSystem.releaseLock();
  }

  /** Enter a tethered spline sequence */
  enterTetheredSpline(spline: SplinePath): void {
    const worldPos = this._playerMesh.getAbsolutePosition();
    const playerPos: Vector3Like = {
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
    };
    this._splineController.enterTethered(spline, playerPos);
  }

  /** Enter a timed spline sequence */
  enterTimedSpline(spline: SplinePath): void {
    this._splineController.enterTimed(spline);
  }

  /** Exit spline mode */
  exitSpline(): void {
    this._splineController.exit();
  }

  /** Swap shoulder side */
  swapShoulder(): void {
    this._framingController.swapShoulder();
  }

  /** Play a camera animation (convenience wrapper) */
  playAnimation(animation: CameraAnimation, onComplete?: () => void, onInterrupt?: () => void): string {
    return this._cameraAnimationSystem.play(animation, onComplete, onInterrupt);
  }

  /** Stop a specific camera animation by ID */
  stopAnimation(id: string): void {
    this._cameraAnimationSystem.stop(id);
  }

  /** Stop all active camera animations */
  stopAllAnimations(): void {
    this._cameraAnimationSystem.stopAll();
  }

  // ── Private Helpers ────────────────────────────────────────────────────────

  /**
   * Switch the active profile based on the camera mode.
   */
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
        if (this._isFirstPerson) {
          this._isFirstPerson = false;
          this._playerMesh.isVisible = true;
        }
        this._profileStack.push('isometric', PRIORITY_CYCLE, blendDuration);
        break;
      default:
        // Pop any context-specific profiles and return to base
        this._profileStack.pop('vehicle', blendDuration);
        this._profileStack.pop('cinematic', blendDuration);
        this._profileStack.pop('combat', blendDuration);
        break;
    }
  }

  /**
   * Get the player's movement direction as a normalized Vector3Like, or null if stationary.
   * Simplified: returns null, in production this would read from PlayerController.
   */
  private _getPlayerMovementDirection(): Vector3Like | null {
    return null;
  }

  /**
   * Get the player's vertical velocity.
   * Simplified: returns 0, in production this would read from physics.
   */
  private _getPlayerVerticalVelocity(): number {
    return 0;
  }

  /**
   * Smoothed horizontal player speed (u/s), measured from the player's world
   * position each frame. Drives sprint FOV, movement shake and FP head bob.
   */
  private _getPlayerSpeed(): number {
    return this._playerSpeed;
  }

  /** Sample player horizontal velocity; call once per frame with dt in seconds. */
  private _samplePlayerSpeed(dt: number): void {
    const p = this._playerMesh.getAbsolutePosition();
    this._sampleBodyMotion(p, dt);
    if (dt > 0 && Number.isFinite(this._lastRawTargetX)) {
      const dx = p.x - this._lastRawTargetX;
      const dz = p.z - this._lastRawTargetZ;
      let instant = Math.sqrt(dx * dx + dz * dz) / dt;
      // Teleports / portal arrivals aren't movement.
      if (instant > 60) instant = 0;
      this._playerSpeed += (instant - this._playerSpeed) * (1 - Math.exp(-10 * dt));
    }
    this._lastRawTargetX = p.x;
    this._lastRawTargetY = p.y;
    this._lastRawTargetZ = p.z;
    this._lastPlayerYawRad = this._playerYaw();
  }

  /**
   * Body velocity (u/s) and turn rate (deg/s) for the body mount, from finite differences of the
   * player's world position and root heading. A jump faster than 60 u/s counts as a teleport and
   * reads as rest, so a spawn or portal arrival does not kick the camera.
   */
  /** Root heading in radians. A mesh without a rotation reads as facing zero. */
  private _playerYaw(): number {
    return this._playerMesh.rotation?.y ?? 0;
  }

  private _sampleBodyMotion(p: Vector3Like, dt: number): void {
    const v = this._playerVelocity;
    if (dt > 0 && Number.isFinite(this._lastRawTargetY)) {
      const vx = (p.x - this._lastRawTargetX) / dt;
      const vy = (p.y - this._lastRawTargetY) / dt;
      const vz = (p.z - this._lastRawTargetZ) / dt;
      const teleport = Math.sqrt(vx * vx + vy * vy + vz * vz) > 60;
      v.x = teleport ? 0 : vx;
      v.y = teleport ? 0 : vy;
      v.z = teleport ? 0 : vz;
      let dyaw = this._playerYaw() - this._lastPlayerYawRad;
      dyaw = ((((dyaw + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      this._playerYawRateDeg = teleport ? 0 : (dyaw / dt) * (180 / Math.PI);
    } else {
      v.x = 0;
      v.y = 0;
      v.z = 0;
      this._playerYawRateDeg = 0;
    }
  }

  /**
   * Apply the eased cinematic ground lift and dolly-out around the framing
   * pivot. The dolly is applied before the deficit is sampled so the next
   * frame sees the new distance, then the lift and hard floor run in order.
   */
  private _applyCinematicGroundClearance(
    pivotX: number,
    pivotY: number,
    pivotZ: number,
    dt: number,
  ): void {
    if (!this._getGroundHeight) return;

    const state = this._cinematicGroundState;
    const offsetX = this._scratchCameraPos.x - pivotX;
    const offsetY = this._scratchCameraPos.y - pivotY;
    const offsetZ = this._scratchCameraPos.z - pivotZ;
    this._scratchCameraPos.x = pivotX + offsetX * state.dolly;
    this._scratchCameraPos.y = pivotY + offsetY * state.dolly;
    this._scratchCameraPos.z = pivotZ + offsetZ * state.dolly;

    const groundY = this._getGroundHeight(this._scratchCameraPos.x, this._scratchCameraPos.z);
    const deficit = Number.isFinite(groundY)
      ? groundY + CINEMATIC_GROUND_CLEARANCE - this._scratchCameraPos.y
      : 0;

    this._cinematicGroundState = stepCinematicGroundClearance(deficit, state, dt);
    this._scratchCameraPos.y += this._cinematicGroundState.lift;
    this._scratchCameraPos.y = cinematicGroundFloor(this._scratchCameraPos.y, groundY);
  }

  /**
   * Initialize cinematic mode: snap to the first shot's angle/distance/FOV
   * instantly and reset the shot timer. Call this whenever cinematic is entered.
   */
  private _beginCinematic(): void {
    this._cinematicAngleIndex = 0;
    this._cinematicTimer = 0;
    this._cinematicShotDuration = 6 + Math.random() * 4;
    // Remember the gameplay framing so leaving cinematic returns to it
    // instead of wherever the last shot happened to be.
    this._preCinematicAzimuthDeg = this._azimuthDeg;
    this._preCinematicElevationDeg = this._elevationDeg;
    this._cutToCinematicShot(0);
  }

  /** Hard cut to a cinematic shot, oriented relative to the player's heading. */
  private _cutToCinematicShot(index: number): void {
    const shot = BabylonCameraSystem.CINEMATIC_ANGLES[index];
    // Camera offset (sin az, cos az) from the target; "behind" a player
    // facing yaw ψ is az = ψ + 180°.
    this._azimuthDeg = this._getPlayerYawDeg() + 180 + shot.azimuth;
    this._elevationDeg = shot.elevation;
    this._cinematicShotDistance = shot.distance;
    this._cinematicShotFov = shot.fov;
    this._cinematicGroundState = CINEMATIC_GROUND_REST;
    // Snap the framing controller's distance so there's no zoom-in lerp
    this._framingController.snapDistance(shot.distance);
  }

  /**
   * Set up the isometric step: a high, fixed-diagonal view. The orbit angles
   * the player had are kept so leaving the step puts them back.
   */
  private _enterIsometric(): void {
    this._preIsometricAzimuthDeg = this._azimuthDeg;
    this._preIsometricElevationDeg = this._elevationDeg;
    // Snap to the nearest of the four diagonals (45, 135, 225, 315 degrees).
    this._azimuthDeg = 45 + 90 * Math.round((this._azimuthDeg - 45) / 90);
    this._elevationDeg = DEFAULT_PROFILES.isometric.rotation.restingCameraPitch;
  }

  /** Put back the orbit angles captured by `_enterIsometric`, if it ran. */
  private _leaveIsometric(): void {
    if (!Number.isFinite(this._preIsometricAzimuthDeg)) return;
    this._azimuthDeg = this._preIsometricAzimuthDeg;
    this._elevationDeg = this._preIsometricElevationDeg;
    this._preIsometricAzimuthDeg = NaN;
  }

  /** Restore the gameplay azimuth/elevation captured when cinematic began. */
  private _endCinematic(): void {
    if (Number.isFinite(this._preCinematicAzimuthDeg)) {
      this._azimuthDeg = this._preCinematicAzimuthDeg;
      this._elevationDeg = this._preCinematicElevationDeg;
    }
    this._preCinematicAzimuthDeg = NaN;
    this._cinematicGroundState = CINEMATIC_GROUND_REST;
  }

  /** Player heading in degrees (atan2(x, z) convention) from the root quaternion. */
  private _getPlayerYawDeg(): number {
    const q = this._playerMesh.rotationQuaternion;
    if (!q) return (this._playerMesh.rotation?.y ?? 0) * RAD_TO_DEG;
    return 2 * Math.atan2(q.y, q.w) * RAD_TO_DEG;
  }

  // ── Dialogue Shot Helpers ──────────────────────────────────────────────────

  /** Copy the live camera pose into the dialogue blend origin. */
  private _captureCameraPoseAsDialogueFrom(): void {
    this._dialogueFromPos.copyFrom(this._camera.position);
    this._readCameraTarget(this._dialogueFromTarget);
    this._dialogueFromFovDeg = this._camera.fov / DEG_TO_RAD;
  }

  /** Read `ArcRotateCamera.target`, falling back to the last pipeline target. */
  private _readCameraTarget(into: Vector3): void {
    const target = (this._camera as unknown as { target?: Vector3 }).target;
    if (target) into.copyFrom(target);
    else into.copyFrom(this._scratchTargetPos);
  }

  /**
   * Reveal or hide the player's render meshes for the shot. Only called while
   * first-person or a mobile sheet is active; every visibility value is
   * restored on exit.
   */
  private _enterDialogueVisibility(visible: boolean): void {
    for (const mesh of this._getPlayerRenderMeshes()) {
      if (!this._dialogueVisibilitySnapshot.has(mesh)) {
        this._dialogueVisibilitySnapshot.set(mesh, mesh.isVisible);
      }
      mesh.isVisible = visible;
    }
  }

  /** Restore the first-person visibility snapshot taken when the shot opened. */
  private _exitDialogueVisibility(): void {
    for (const [mesh, isVisible] of this._dialogueVisibilitySnapshot) {
      mesh.isVisible = isVisible;
    }
    this._dialogueVisibilitySnapshot.clear();
  }

  /**
   * Blend the camera into (or back out of) the framed shot.
   *
   * The gameplay pose the normal pipeline applied earlier this frame is kept
   * as the blend destination while releasing, so the pull-out lands exactly
   * where gameplay would have been, even if the player moved during the shot.
   */
  private _applyDialogueShot(dt: number): void {
    this._gameplayPosePos.copyFrom(this._camera.position);
    this._readCameraTarget(this._gameplayPoseTarget);
    this._gameplayPoseFovDeg = this._camera.fov / DEG_TO_RAD;

    this._dialogueBlendElapsed += dt;
    const rawT = this._dialogueBlendDuration > 0
      ? this._dialogueBlendElapsed / this._dialogueBlendDuration
      : 1;
    const t = Math.min(rawT, 1);
    const s = t * t * (3 - 2 * t);

    const pose = this._dialoguePose;
    const toPos = this._dialogueBlendingOut || pose === null
      ? this._gameplayPosePos
      : pose.position;
    const toTarget = this._dialogueBlendingOut || pose === null
      ? this._gameplayPoseTarget
      : pose.target;
    const toFovDeg = this._dialogueBlendingOut || pose === null
      ? this._gameplayPoseFovDeg
      : pose.fovDeg;

    this._scratchDialoguePos.set(
      this._dialogueFromPos.x + (toPos.x - this._dialogueFromPos.x) * s,
      this._dialogueFromPos.y + (toPos.y - this._dialogueFromPos.y) * s,
      this._dialogueFromPos.z + (toPos.z - this._dialogueFromPos.z) * s,
    );
    this._scratchDialogueTarget.set(
      this._dialogueFromTarget.x + (toTarget.x - this._dialogueFromTarget.x) * s,
      this._dialogueFromTarget.y + (toTarget.y - this._dialogueFromTarget.y) * s,
      this._dialogueFromTarget.z + (toTarget.z - this._dialogueFromTarget.z) * s,
    );

    // Never let the lens dip through the ground, even mid-blend.
    if (this._getGroundHeight) {
      const groundY = this._getGroundHeight(this._scratchDialoguePos.x, this._scratchDialoguePos.z);
      const minY = groundY + 0.5;
      if (Number.isFinite(minY) && this._scratchDialoguePos.y < minY) {
        this._scratchDialoguePos.y = minY;
      }
    }

    this._camera.position.copyFrom(this._scratchDialoguePos);
    this._camera.setTarget(this._scratchDialogueTarget);
    this._camera.fov =
      (this._dialogueFromFovDeg + (toFovDeg - this._dialogueFromFovDeg) * s) * DEG_TO_RAD;
    this._camera.rebuildAnglesAndRadius();

    if (t >= 1 && this._dialogueBlendingOut) {
      this._dialogueActive = false;
      this._dialogueBlendingOut = false;
      this._dialoguePose = null;
      this._exitDialogueVisibility();
      this._events.emit('dialogueEnded', {});
    }
  }
}
