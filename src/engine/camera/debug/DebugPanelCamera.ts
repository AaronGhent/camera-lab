/**
 * DebugPanelCamera: Unified camera subsystem debug panel.
 *
 * Top-level structure (expanded by default):
 *   📊 Status           : live read-only indicators (mode, profile, az/el, dist, fov)
 *   📷 Camera Modes     : ONE big button grid with all modes + context presets
 *   🎚️ Live Tuning      : sliders that mutate the active profile in real-time
 *   ⚙️ Subsystem Details: deep parameter tweaking grouped by subsystem, each
 *                           folder includes a short description of what it does
 *   🧪 Effects & Actions: shake / animation / focus test triggers
 *
 * Sliders under "Live Tuning" and subsystem folders apply immediately to the
 * active camera by registering a "tuning-override" profile on top of the
 * current one. Changes are also persisted to localStorage so they survive
 * reloads.
 */

import type { ButtonApi, FolderApi, Pane } from 'tweakpane';
import type { BabylonCameraSystem } from '../babylonjs/BabylonCameraSystem';
import { type SettingsProfile, DEFAULT_PROFILES } from '../core/SettingsProfile';
import { createLogger } from '../../../utils/log';
import type { CameraPipelinePlugin, Vector3Like } from '../core/types';
import { KickPlugin } from '../core/KickPlugin';
import {
  RHYTHM_MAX_RATE_HZ,
  RHYTHM_MIN_RATE_HZ,
  RhythmPlugin,
  type RhythmChannel,
} from '../core/RhythmPlugin';

const log = createLogger('DebugPanelCamera');

const STORAGE_KEY = 'camera-debug-params';
const TUNING_PROFILE_NAME = 'debug-tuning-override';
const TUNING_PRIORITY = 50; // Above cycle/context but below combat/vehicle runtime
const PRESET_PROFILE_NAME = 'debug-context-preset';
const PRESET_PRIORITY = 6;
/** Camera_Cycle steps in order, and the mode-button key for each (mirrors `BabylonCameraSystem.CYCLE_ORDER`). */
const CYCLE_STEPS = ['close', 'medium', 'far', 'first-person', 'isometric', 'cinematic'];
const CYCLE_KEYS = ['cycle-close', 'cycle-medium', 'cycle-far', 'cycle-fp', 'cycle-iso', 'cycle-cinematic'];

// ─── Persistence helpers ─────────────────────────────────────────────────────

function loadPersistedParams(): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Record<string, number>;
  } catch {
    /* ignore */
  }
  return null;
}

function persistParams(params: Record<string, unknown>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(params));
  } catch {
    /* ignore */
  }
}

// ─── CameraDebugPanel interface ──────────────────────────────────────────────

export interface CameraDebugPanel {
  mount(container: Pane | FolderApi): void;
  dispose(): void;
}

// ─── Mode descriptors ────────────────────────────────────────────────────────

/**
 * Visual descriptor for a camera mode or context preset. When a button is
 * clicked, `apply()` runs and `mode` becomes the tracked active button.
 */
interface ModeButton {
  /** Unique key used to track the active button for highlight. */
  key: string;
  /** Button label shown in the UI. */
  title: string;
  /** One-line help text stored on the button element's title attr. */
  help: string;
  /** Runs when the button is clicked. */
  apply: () => void;
}

// ─── Main panel ──────────────────────────────────────────────────────────────

export class DebugPanelCamera implements CameraDebugPanel {
  private readonly _system: BabylonCameraSystem;
  private _folder: FolderApi | null = null;
  private _refreshInterval: ReturnType<typeof setInterval> | null = null;

  /** Editable params bound to sliders: flat "group.field" keys. */
  private _params: Record<string, number> = {};

  /** Key of the currently highlighted mode button (for visual state). */
  private _activeModeKey: string = 'cycle-medium';

  /** All mode buttons registered with their DOM elements, used for highlight. */
  private readonly _modeButtonEls = new Map<string, HTMLButtonElement>();

  /** Read-only indicator state. */
  private readonly _indicators = {
    mode: '',
    profile: '',
    azimuth: 0,
    elevation: 0,
    distance: 0,
    fov: 0,
    lockOn: 'none',
  };

  /** Shake & animation test state. */
  private readonly _shakeTest = { amplitude: 0.3, duration: 0.5 };

  /** Fixed world point the kick button fires from. Omit it to fire a vertical dip. */
  private readonly _kickSource: Vector3Like | undefined;
  private readonly _kickSettings = { strengthDeg: 12 };
  /** Both channels start off, as in RhythmPlugin, so the sliders show what is applied. */
  private readonly _rhythmAmplitude: Record<RhythmChannel, number> = { breath: 0, heartbeat: 0 };
  /** Start rates match RhythmPlugin. The sliders and the preset change them. */
  private readonly _rhythmRateHz: Record<RhythmChannel, number> = { breath: 0.25, heartbeat: 1.2 };
  /** Runtime values behind the body mount switch. The refresh loop keeps `forceMount` in step with the system. */
  private _mountRuntime: { forceMount: boolean } | null = null;

  constructor(system: BabylonCameraSystem, options: { kickSource?: Vector3Like } = {}) {
    this._system = system;
    this._kickSource = options.kickSource;
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  mount(container: Pane | FolderApi): void {
    this._folder = container.addFolder({ title: '📷 Camera Subsystem', expanded: false });

    const persisted = loadPersistedParams();
    const base = this._system.profileStack.activeProfile;
    this._initParams(base, persisted);

    this._mountIndicators(this._folder);
    this._mountCameraModes(this._folder);
    this._mountLiveTuning(this._folder);
    this._mountSubsystemDetails(this._folder);
    this._mountEffectsAndActions(this._folder);
    this._mountMotion(this._folder);
    this._mountEffectsPlugins(this._folder);

    // If there were persisted params, apply them now so the override takes effect
    if (persisted) {
      this._applyTuningOverride();
    }

    this._refreshInterval = setInterval(() => this._refreshIndicators(), 100);
    log.info('Camera subsystem debug panel mounted');
  }

  dispose(): void {
    if (this._refreshInterval !== null) {
      clearInterval(this._refreshInterval);
      this._refreshInterval = null;
    }
    this._modeButtonEls.clear();
    this._folder = null;
  }

  // ── 📊 Status ──────────────────────────────────────────────────────────────

  private _mountIndicators(folder: FolderApi): void {
    const f = folder.addFolder({ title: '📊 Status (live)', expanded: true });

    f.addBinding(this._indicators, 'mode', { label: 'Mode', readonly: true });
    f.addBinding(this._indicators, 'profile', { label: 'Profile', readonly: true });
    f.addBinding(this._indicators, 'azimuth', { label: 'Azimuth (°)', readonly: true });
    f.addBinding(this._indicators, 'elevation', { label: 'Elevation (°)', readonly: true });
    f.addBinding(this._indicators, 'distance', { label: 'Distance', readonly: true });
    f.addBinding(this._indicators, 'fov', { label: 'FOV (°)', readonly: true });
    f.addBinding(this._indicators, 'lockOn', { label: 'Lock-On', readonly: true });
  }

  private _refreshIndicators(): void {
    const sys = this._system;
    this._indicators.mode = sys.activeMode;
    this._indicators.profile = sys.profileStack.activeProfile.name;

    const cam = sys.scene.activeCamera;
    if (cam && 'alpha' in cam) {
      const arc = cam as unknown as { alpha: number; beta: number; radius: number; fov: number };
      const RAD = 180 / Math.PI;
      this._indicators.azimuth = Math.round(arc.alpha * RAD * 10) / 10;
      this._indicators.elevation = Math.round(arc.beta * RAD * 10) / 10;
      this._indicators.distance = Math.round(arc.radius * 100) / 100;
      this._indicators.fov = Math.round(arc.fov * RAD * 10) / 10;
    }

    this._indicators.lockOn = sys.focusSystem.isLocked ? 'LOCKED' : 'none';
    // The HUD body mount button can change the override too, so the panel switch follows it.
    const forced = sys.bodyMountOverride === true;
    if (this._mountRuntime && this._mountRuntime.forceMount !== forced) {
      this._mountRuntime.forceMount = forced;
      this._folder?.refresh();
    }

    // Keep button highlight in sync with actual mode
    this._syncActiveButtonHighlight();
  }

  // ── 📷 Camera Modes: unified button panel ────────────────────────────────

  private _mountCameraModes(folder: FolderApi): void {
    const f = folder.addFolder({ title: '📷 Camera Modes', expanded: true });

    // Short help banner
    this._addHelp(
      f,
      'Click a mode to switch the camera. V (D-pad Up on a pad) cycles between them. ' +
        'Context presets are temporary overlays: use "Reset" to return to the last cycle mode.',
    );

    // ── Cycle modes (V key cycles through these in order) ───────────────────
    const cycleHeader = f.addFolder({ title: '🎥 Cycle Modes (V key)', expanded: true });
    this._addHelp(cycleHeader, 'Matches the V-key cycle: close → medium → far → first-person → isometric → cinematic.');

    this._addModeButton(cycleHeader, {
      key: 'cycle-close',
      title: '🔍 Close (over-shoulder)',
      help: 'Third-person with camera ~4.5m behind. High FOV. Good for tight spaces and melee.',
      apply: () => this._forceCycleMode(0),
    });
    this._addModeButton(cycleHeader, {
      key: 'cycle-medium',
      title: '🎯 Medium (default)',
      help: 'Third-person with camera ~10m behind at normal FOV. Standard gameplay view.',
      apply: () => this._forceCycleMode(1),
    });
    this._addModeButton(cycleHeader, {
      key: 'cycle-far',
      title: '🗺️ Far (tactical)',
      help: 'Third-person pulled back ~18m with narrower FOV. Good for exploration and navigation.',
      apply: () => this._forceCycleMode(2),
    });
    this._addModeButton(cycleHeader, {
      key: 'cycle-fp',
      title: '👁 First-Person',
      help: 'Head-mounted view with head bob. The fourth step of the V cycle.',
      apply: () => this._forceCycleMode(3),
    });
    this._addModeButton(cycleHeader, {
      key: 'cycle-iso',
      title: '◇ Isometric',
      help: 'High diagonal view of the player. The fifth step of the V cycle.',
      apply: () => this._forceCycleMode(4),
    });
    this._addModeButton(cycleHeader, {
      key: 'cycle-cinematic',
      title: '🎬 Cinematic (auto-rotate)',
      help: 'Hard-cuts between 8 preset angles every 6–10s. The last step of the V cycle; the next press returns to close.',
      apply: () => this._forceCycleMode(5),
    });
    // ── Context presets (overlay on top of cycle mode) ──────────────────────
    const ctxHeader = f.addFolder({ title: '🎭 Context Presets', expanded: false });
    this._addHelp(
      ctxHeader,
      'Gameplay-specific camera overlays. These push on top of the current cycle mode. Use "Reset" to clear.',
    );

    this._addModeButton(ctxHeader, {
      key: 'ctx-aim',
      title: '🎯 Over Shoulder (Aim)',
      help: 'Close, offset right. Used while aiming weapons. Distance 3m, FOV 50°.',
      apply: () => this._applyContextPreset('ctx-aim', { cameraDistance: 3, pivotHeight: 1.8, offsetX: 1.2, baseFov: 50 }),
    });
    this._addModeButton(ctxHeader, {
      key: 'ctx-market',
      title: '🛒 Market Stall',
      help: 'Slightly elevated and right-offset for browsing vendor UIs. Distance 4m.',
      apply: () => this._applyContextPreset('ctx-market', { cameraDistance: 4, pivotHeight: 2.2, offsetX: 1.5, baseFov: 55 }),
    });
    this._addModeButton(ctxHeader, {
      key: 'ctx-npc',
      title: '💬 NPC Conversation',
      help: 'Intimate close-up for dialog. Narrower FOV (45°) for a more cinematic framing.',
      apply: () => this._applyContextPreset('ctx-npc', { cameraDistance: 3.5, pivotHeight: 1.6, offsetX: 0.6, baseFov: 45 }),
    });
    this._addModeButton(ctxHeader, {
      key: 'ctx-vehicle',
      title: '🏇 Vehicle Chase',
      help: 'High, far chase view optimized for vehicles. Uses the built-in vehicle profile.',
      apply: () => {
        this._system.popProfile(PRESET_PROFILE_NAME, 0);
        this._system.pushProfile('vehicle', 20, 0.3);
        this._setActiveMode('ctx-vehicle');
      },
    });

    // ── Global actions ──────────────────────────────────────────────────────
    const actions = f.addFolder({ title: '⚙️ Actions', expanded: false });

    actions.addButton({ title: '↩️ Reset Context / Return to Cycle Mode' }).on('click', () => {
      this._system.popProfile(PRESET_PROFILE_NAME, 0.2);
      this._system.popProfile('vehicle', 0.2);
      log.info('Cleared context preset');
      this._syncActiveButtonHighlight();
    });

    actions.addButton({ title: '↔️ Swap Shoulder (left / right)' }).on('click', () => {
      this._system.swapShoulder();
      log.info('Swapped shoulder');
    });
  }

  /**
   * Force-set the camera cycle index. We invoke cycleThirdPerson until the
   * internal index matches the desired target: this keeps all the mode-switch
   * bookkeeping (profile push, first-person toggle, cinematic reset) in one place.
   */
  private _forceCycleMode(targetIndex: number): void {
    // cycleThirdPerson() advances one step per call, so up to 6 calls land on
    // the target (a full lap when it is already the current step).
    const current = this._cycleIndex();
    const steps = ((targetIndex - current - 1) % 6 + 6) % 6 + 1;
    for (let i = 0; i < steps; i++) {
      this._system.cycleThirdPerson();
    }
    this._setActiveMode(CYCLE_KEYS[targetIndex]);
  }

  /**
   * Push a context-preset profile on top of the active cycle mode.
   */
  private _applyContextPreset(
    key: string,
    cfg: { cameraDistance: number; pivotHeight: number; offsetX: number; baseFov: number },
  ): void {
    const base = this._system.profileStack.activeProfile;
    const profile: SettingsProfile = JSON.parse(JSON.stringify(base));
    profile.name = PRESET_PROFILE_NAME;
    profile.framing.cameraDistance = cfg.cameraDistance;
    profile.framing.pivotHeight = cfg.pivotHeight;
    profile.framing.cameraOffset = { x: cfg.offsetX, y: 0, z: 0 };
    profile.framing.baseFov = cfg.baseFov;

    // Pop any prior preset before re-pushing so we don't stack them
    this._system.popProfile(PRESET_PROFILE_NAME, 0);
    this._system.registerProfile(PRESET_PROFILE_NAME, profile);
    this._system.pushProfile(PRESET_PROFILE_NAME, PRESET_PRIORITY, 0.2);
    this._setActiveMode(key);
    log.info(`Context preset: ${key}`);
  }

  // ── 🎚️ Live Tuning: top-level, always-useful knobs ──────────────────────

  private _mountLiveTuning(folder: FolderApi): void {
    const f = folder.addFolder({ title: '🎚️ Live Tuning (applies immediately)', expanded: false });
    this._addHelp(
      f,
      'These sliders mutate the active camera in real-time via a "tuning-override" profile. ' +
        'Values are saved to localStorage and restored on reload.',
    );

    this._addSlider(f, 'framing.cameraDistance', 'Distance', 1, 50, 0.5);
    this._addSlider(f, 'framing.pivotHeight', 'Pivot Height', 0, 10, 0.1);
    this._addSlider(f, 'framing.baseFov', 'Base FOV', 30, 120, 1);
    this._addSlider(f, 'rotation.restingCameraPitch', 'Resting Pitch (°)', -60, 60, 1);
    this._addSlider(f, 'rotation.yawFollowSpeed', 'Yaw Follow Speed', 0, 10, 0.1);
    this._addSlider(f, 'rotation.pitchFollowSpeed', 'Pitch Follow Speed', 0, 10, 0.1);

    f.addButton({ title: '🔄 Reset Live Tuning' }).on('click', () => {
      this._system.popProfile(TUNING_PROFILE_NAME, 0.2);
      localStorage.removeItem(STORAGE_KEY);
      const base = this._system.profileStack.activeProfile;
      this._initParams(base, null);
      this._folder?.refresh();
      log.info('Cleared live tuning override');
    });
  }

  // ── ⚙️ Subsystem Details: deep-dive controls grouped with descriptions ──

  private _mountSubsystemDetails(folder: FolderApi): void {
    const f = folder.addFolder({ title: '⚙️ Subsystem Details', expanded: false });
    this._addHelp(f, 'Fine-tune each camera subsystem. Open a folder to see what it does and its parameters.');

    // 📐 Framing: how the camera is positioned relative to the player
    const framing = f.addFolder({ title: '📐 Framing: shot composition', expanded: false });
    this._addHelp(
      framing,
      'Controls what the shot looks like: distance behind the player, pivot height, field of view, ' +
        'shoulder offset, and aim-zoom bounds.',
    );
    this._addSlider(framing, 'framing.cameraDistance', 'Distance', 1, 50, 0.5);
    this._addSlider(framing, 'framing.pivotHeight', 'Pivot Height', 0, 10, 0.1);
    this._addSlider(framing, 'framing.baseFov', 'Base FOV', 30, 120, 1);
    this._addSlider(framing, 'framing.fovOffset', 'FOV Offset', -30, 30, 0.5);
    this._addSlider(framing, 'framing.distanceMin', 'Distance Min', 0.5, 20, 0.5);
    this._addSlider(framing, 'framing.distanceMax', 'Distance Max', 5, 100, 1);
    this._addSlider(framing, 'framing.shoulderSwapDuration', 'Shoulder Swap (s)', 0.05, 2, 0.05);

    // 🔄 Rotation Follow: how the camera turns to follow player motion
    const rot = f.addFolder({ title: '🔄 Rotation Follow: turning', expanded: false });
    this._addHelp(
      rot,
      'Controls how the camera yaws and pitches to follow the player as they move. ' +
        'Higher follow speeds = snappier; "resting pitch" is where the camera settles when stationary.',
    );
    this._addSlider(rot, 'rotation.yawFollowSpeed', 'Yaw Follow Speed', 0, 10, 0.1);
    this._addSlider(rot, 'rotation.pitchFollowSpeed', 'Pitch Follow Speed', 0, 10, 0.1);
    this._addSlider(rot, 'rotation.restingCameraPitch', 'Resting Pitch (°)', -60, 60, 1);
    this._addSlider(rot, 'rotation.minPitch', 'Min Pitch (°)', -89, 0, 1);
    this._addSlider(rot, 'rotation.maxPitch', 'Max Pitch (°)', 0, 89, 1);
    this._addSlider(rot, 'rotation.rotationLagSpeed', 'Rotation Lag Speed', 1, 20, 0.5);

    // 🎯 Anticipation: camera leans ahead of movement
    const ant = f.addFolder({ title: '🎯 Anticipation: look-ahead', expanded: false });
    this._addHelp(
      ant,
      'When the player moves fast, the look-at point shifts slightly ahead of them so you can see what\'s coming. ' +
        '"Strength" scales the effect; "Full Speed" is the player speed at which the effect maxes out.',
    );
    this._addSlider(ant, 'anticipation.anticipationStrength', 'Strength', 0, 10, 0.1);
    this._addSlider(ant, 'anticipation.anticipationInterpSpeed', 'Interp Speed', 0.5, 20, 0.5);
    this._addSlider(ant, 'anticipation.anticipationFullSpeed', 'Full Speed', 1, 20, 0.5);

    // ✨ Speed Effects: FOV & distance tweaks based on player speed
    const fx = f.addFolder({ title: '✨ Speed Effects: FOV zoom', expanded: false });
    this._addHelp(
      fx,
      'When the player sprints, the FOV widens and the camera optionally pulls back for a speed-rush effect. ' +
        'Min/Max are *offsets* applied to the base FOV, not absolute values.',
    );
    this._addSlider(fx, 'speedEffects.minFov', 'FOV Offset @ Min Speed', 0, 30, 0.5);
    this._addSlider(fx, 'speedEffects.maxFov', 'FOV Offset @ Max Speed', 0, 30, 0.5);
    this._addSlider(fx, 'speedEffects.fovInterpSpeed', 'FOV Interp Speed', 0.5, 20, 0.5);
    this._addSlider(fx, 'speedEffects.speedModifierMinSpeed', 'Min Speed Threshold', 0, 20, 0.5);
    this._addSlider(fx, 'speedEffects.speedModifierMaxSpeed', 'Max Speed Threshold', 1, 30, 0.5);
    this._addSlider(fx, 'shake.shakeMaxDisplacement', 'Max Shake Displacement', 0, 2, 0.01);

    // 🧱 Collision: camera pushes off geometry (currently disabled globally)
    const col = f.addFolder({ title: '🧱 Collision ⚠ DISABLED', expanded: false });
    this._addHelp(
      col,
      'Predictive cone raycasting to prevent the camera clipping through walls. ' +
        'Currently disabled globally because grass/terrain meshes trigger false positives. ' +
        'Sliders still persist for when it\'s re-enabled.',
    );
    this._addSlider(col, 'collision.cameraCollisionRadius', 'Collision Radius', 0.05, 2, 0.05);
    this._addSlider(col, 'collision.minDistanceFromPivot', 'Min Distance', 0.1, 5, 0.1);
    this._addSlider(col, 'collision.collisionRecoverySpeed', 'Recovery Speed', 0.5, 20, 0.5);
    this._addSlider(col, 'collision.feelerPairs', 'Feeler Pairs', 1, 6, 1);
    this._addSlider(col, 'collision.feelerYawOffset', 'Feeler Yaw Offset (°)', 5, 45, 1);

    // 👻 Dithering: fade out meshes between camera and player (disabled)
    const dth = f.addFolder({ title: '👻 Dithering ⚠ DISABLED', expanded: false });
    this._addHelp(
      dth,
      'Transparency fade for any mesh that occludes the player. Disabled for the same grass/terrain reason as Collision.',
    );
    this._addSlider(dth, 'dithering.ditherMinOpacity', 'Min Opacity', 0, 1, 0.05);
    this._addSlider(dth, 'dithering.ditherSpeed', 'Dither Speed', 0.5, 20, 0.5);
    this._addSlider(dth, 'dithering.ditherSweepRadius', 'Sweep Radius', 0.1, 5, 0.1);

    // 🎯 Focus: lock-on to targets
    const focus = f.addFolder({ title: '🎯 Focus: target lock-on', expanded: false });
    this._addHelp(
      focus,
      'Lock-on-to-target behavior (enemies, NPCs). The camera steers toward a focus target automatically until released.',
    );
    this._addSlider(focus, 'focus.autoClearDistance', 'Auto-Clear Distance', 5, 100, 1);
    this._addSlider(focus, 'focus.hardLockRotationSpeed', 'Lock Rotation Speed', 1, 20, 0.5);
    this._addSlider(focus, 'focus.transitionDuration', 'Transition (s)', 0.05, 2, 0.05);
    focus.addButton({ title: '🔓 Release Lock' }).on('click', () => {
      this._system.releaseLock();
      log.info('Focus lock released');
    });

    // 👁️ First-Person: head bob, viewmodel
    const fp = f.addFolder({ title: '👁️ First-Person: head bob', expanded: false });
    this._addHelp(
      fp,
      'Head-bob simulation and viewmodel (arms/weapon) offset. Active only in first-person mode.',
    );
    this._addSlider(fp, 'firstPerson.headBobAmplitudeV', 'Bob Amp Vertical', 0, 0.2, 0.005);
    this._addSlider(fp, 'firstPerson.headBobAmplitudeH', 'Bob Amp Horizontal', 0, 0.1, 0.005);
    this._addSlider(fp, 'firstPerson.headBobBaseFrequency', 'Bob Frequency', 0.5, 5, 0.1);
    this._addSlider(fp, 'firstPerson.headBobSprintMultiplier', 'Sprint Multiplier', 1, 3, 0.1);
    this._addSlider(fp, 'firstPerson.viewmodelOffsetX', 'Viewmodel X', -1, 1, 0.05);
    this._addSlider(fp, 'firstPerson.viewmodelOffsetY', 'Viewmodel Y', -1, 1, 0.05);
    this._addSlider(fp, 'firstPerson.viewmodelOffsetZ', 'Viewmodel Z', -1, 2, 0.05);

    // 🚗 Vehicle: chase camera
    const veh = f.addFolder({ title: '🚗 Vehicle: chase view', expanded: false });
    this._addHelp(veh, 'Parameters for the vehicle-chase profile (applied when mounted on a vehicle).');
    this._addSlider(veh, 'vehicle.followDistance', 'Follow Distance', 3, 30, 0.5);
    this._addSlider(veh, 'vehicle.heightOffset', 'Height Offset', 0, 15, 0.5);
    this._addSlider(veh, 'vehicle.fov', 'FOV', 40, 120, 1);
    this._addSlider(veh, 'vehicle.followSmoothing', 'Follow Smoothing', 0.01, 1, 0.01);

    // 🎬 Spline: cinematic sequences
    const sp = f.addFolder({ title: '🎬 Spline: cinematic paths', expanded: false });
    this._addHelp(sp, 'Timed or tethered spline sequences used for scripted cinematics.');
    this._addSlider(sp, 'spline.easeInDuration', 'Ease In (s)', 0, 3, 0.1);
    this._addSlider(sp, 'spline.easeOutDuration', 'Ease Out (s)', 0, 3, 0.1);
    sp.addButton({ title: '⏹️ Exit Spline' }).on('click', () => {
      this._system.exitSpline();
      log.info('Exited spline mode');
    });

    // 🎛️ Profile Selector (moved to end so new users see modes first)
    const prof = f.addFolder({ title: '🎛️ Base Profile Selector', expanded: false });
    this._addHelp(
      prof,
      'Switch the base profile (exploration/combat/vehicle/cinematic). Cycle modes and context presets overlay on top of this.',
    );
    const options: Record<string, string> = {};
    for (const name of Object.keys(DEFAULT_PROFILES)) options[name] = name;
    const selector = { profile: this._system.profileStack.activeProfile.name };
    prof.addBinding(selector, 'profile', { label: 'Profile', options }).on('change', (ev: { value: string }) => {
      this._system.pushProfile(ev.value, 0, 0.4);
      this._initParams(DEFAULT_PROFILES[ev.value], null);
      this._folder?.refresh();
      log.info(`Switched base profile: ${ev.value}`);
    });
  }

  // ── 🧪 Effects & Actions: test triggers ──────────────────────────────────

  private _mountEffectsAndActions(folder: FolderApi): void {
    const f = folder.addFolder({ title: '🧪 Effects & Actions', expanded: false });
    this._addHelp(f, 'One-shot triggers for testing camera effects: shakes, animations, lock-on release.');

    f.addBinding(this._shakeTest, 'amplitude', { label: 'Shake Amp', min: 0.01, max: 2, step: 0.01 });
    f.addBinding(this._shakeTest, 'duration', { label: 'Shake Dur (s)', min: 0.1, max: 5, step: 0.1 });

    f.addButton({ title: '💥 Trigger Test Shake' }).on('click', () => {
      this._system.addShake({
        amplitude: this._shakeTest.amplitude,
        frequency: 10,
        decayRate: 3,
        duration: this._shakeTest.duration,
        axisMask: { x: true, y: true, z: true },
      });
      log.info(`Shake: amp=${this._shakeTest.amplitude} dur=${this._shakeTest.duration}s`);
    });

    f.addButton({ title: '▶️ Play Test Animation' }).on('click', () => {
      this._system.playAnimation(
        {
          name: 'debug-test',
          keyframes: [
            { time: 0, positionOffset: { x: 0, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 0 },
            { time: 0.5, positionOffset: { x: 0, y: 1, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: -5 },
            { time: 1.0, positionOffset: { x: 0, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 0 },
          ],
          duration: 1.0,
          blendInDuration: 0.2,
          blendOutDuration: 0.2,
          loop: false,
        },
        () => log.info('Test animation completed'),
        () => log.info('Test animation interrupted'),
      );
    });

    f.addButton({ title: '⏹️ Stop All Animations' }).on('click', () => {
      this._system.stopAllAnimations();
    });
  }

  // ── Mode button helpers ────────────────────────────────────────────────────

  /**
   * Add a button for a camera mode with hover-help and active-state highlight.
   */
  private _addModeButton(folder: FolderApi, mode: ModeButton): void {
    const btn = folder.addButton({ title: mode.title });
    btn.on('click', () => {
      mode.apply();
      this._setActiveMode(mode.key);
    });

    // Capture the DOM element so we can style it for active state
    queueMicrotask(() => {
      const el = (btn as unknown as { element?: HTMLElement }).element?.querySelector('button') as
        | HTMLButtonElement
        | null;
      if (el) {
        el.title = mode.help;
        this._modeButtonEls.set(mode.key, el);
        if (mode.key === this._activeModeKey) {
          this._applyActiveStyle(el, true);
        }
      }
    });
  }

  /** Index of the camera's current Camera_Cycle step . */
  private _cycleIndex(): number {
    const sys = this._system as unknown as { cycleStep?: string };
    const i = CYCLE_STEPS.indexOf(sys.cycleStep ?? 'medium');
    return i < 0 ? 1 : i;
  }

  private _setActiveMode(key: string): void {
    if (this._activeModeKey === key) return;
    const prev = this._modeButtonEls.get(this._activeModeKey);
    if (prev) this._applyActiveStyle(prev, false);
    this._activeModeKey = key;
    const next = this._modeButtonEls.get(key);
    if (next) this._applyActiveStyle(next, true);
  }

  /**
   * Reconcile the highlight with the system's actual state each tick. This
   * catches keyboard-triggered cycling (V) that bypasses button clicks.
   */
  private _syncActiveButtonHighlight(): void {
    const activeProfile = this._system.profileStack.activeProfile.name;

    // Context preset takes priority in the highlight
    if (activeProfile === PRESET_PROFILE_NAME) return; // highlight set on click
    if (activeProfile === 'vehicle' && this._activeModeKey === 'ctx-vehicle') return;

    // Otherwise mirror the cycle index
    const expected = CYCLE_KEYS[this._cycleIndex()] ?? 'cycle-medium';
    if (expected !== this._activeModeKey) {
      this._setActiveMode(expected);
    }
  }

  private _applyActiveStyle(el: HTMLButtonElement, active: boolean): void {
    if (active) {
      el.style.background = '#4a8';
      el.style.color = '#fff';
      el.style.fontWeight = 'bold';
      el.style.boxShadow = '0 0 4px rgba(68,170,136,0.6)';
    } else {
      el.style.background = '';
      el.style.color = '';
      el.style.fontWeight = '';
      el.style.boxShadow = '';
    }
  }

  // ── Tuning override application ────────────────────────────────────────────

  /**
   * Body mount, strain and motion scale. The mount values are live tuning, so they go through the
   * tuning profile. Strain and motion scale are runtime settings on the system and are not saved.
   */
  private _mountMotion(folder: FolderApi): void {
    const f = folder.addFolder({ title: '🫀 Body Mount & Motion', expanded: false });
    this._addHelp(
      f,
      'The camera lags acceleration, sways in turns and drifts like a handheld rig. The mount is off unless the profile enables it or the switch below forces it on. Strain scales every shake. Motion scale turns all camera shake and the mount down. Reduced motion sets it to zero.',
    );

    const runtime = {
      forceMount: false,
      strain: this._system.strain,
      motionScale: this._system.motionScale,
    };
    this._mountRuntime = runtime;
    f.addBinding(runtime, 'forceMount', { label: 'Force body mount on' }).on('change', () => {
      this._system.setBodyMountOverride(runtime.forceMount ? true : null);
    });
    f.addBinding(runtime, 'strain', { label: 'Strain', min: 0, max: 1, step: 0.05 }).on('change', () => {
      this._system.setStrain(runtime.strain);
    });
    f.addBinding(runtime, 'motionScale', { label: 'Motion scale', min: 0, max: 1, step: 0.05 }).on('change', () => {
      this._system.setMotionScale(runtime.motionScale);
    });

    this._addSlider(f, 'bodyMount.naturalFrequencyHz', 'Stiffness (Hz)', 0.5, 6, 0.1);
    this._addSlider(f, 'bodyMount.dampingRatio', 'Damping (ratio)', 0, 2, 0.05);
    this._addSlider(f, 'bodyMount.noiseAmplitude', 'Noise amplitude', 0, 0.1, 0.002);
    this._addSlider(f, 'bodyMount.reseatStrength', 'Re-seat strength', 0, 0.2, 0.005);
  }

  /**
   * Kick and rhythm controls. The plugins are found on the system by class, so the panel drives
   * whichever instances the host added. With no plugin added, the controls do nothing.
   */
  private _mountEffectsPlugins(folder: FolderApi): void {
    const kick = folder.addFolder({ title: '💥 Kick (flinch)', expanded: false });
    this._addHelp(
      kick,
      'Turns the view away from the fixed test source, or dips it when there is no source. Strength is capped at 30 degrees, and the lens moves at most 0.25 units.',
    );
    kick.addBinding(this._kickSettings, 'strengthDeg', { label: 'Strength (°)', min: 0, max: 30, step: 0.5 });
    kick.addButton({ title: 'Fire kick from test source' }).on('click', () => {
      this._findPlugin(KickPlugin)?.kick({
        strengthDeg: this._kickSettings.strengthDeg,
        durationSeconds: 0.6,
        source: this._kickSource,
      });
    });

    const rhythm = folder.addFolder({ title: '🫀 Rhythm (breath and heartbeat)', expanded: false });
    this._addHelp(
      rhythm,
      'Breathing and heartbeat motion driven by the host. Rates are in hertz. Amplitude 0 turns a channel off, and both channels start off. The preset sets both rates and amplitudes for low stamina and low health.',
    );
    rhythm.addBinding(this._rhythmAmplitude, 'breath', { label: 'Breath amplitude', min: 0, max: 0.15, step: 0.005 })
      .on('change', () => this._applyRhythm('breath'));
    rhythm.addBinding(this._rhythmRateHz, 'breath', { label: 'Breath rate (Hz)', min: RHYTHM_MIN_RATE_HZ, max: RHYTHM_MAX_RATE_HZ, step: 0.05 })
      .on('change', () => this._applyRhythm('breath'));
    rhythm.addBinding(this._rhythmAmplitude, 'heartbeat', { label: 'Heartbeat amplitude', min: 0, max: 0.15, step: 0.005 })
      .on('change', () => this._applyRhythm('heartbeat'));
    rhythm.addBinding(this._rhythmRateHz, 'heartbeat', { label: 'Heartbeat rate (Hz)', min: RHYTHM_MIN_RATE_HZ, max: RHYTHM_MAX_RATE_HZ, step: 0.05 })
      .on('change', () => this._applyRhythm('heartbeat'));
    rhythm.addButton({ title: 'Preset: low stamina and low health' }).on('click', () => {
      this._rhythmRateHz.breath = 0.5;
      this._rhythmAmplitude.breath = 0.08;
      this._rhythmRateHz.heartbeat = 1.6;
      this._rhythmAmplitude.heartbeat = 0.06;
      this._applyRhythm('breath');
      this._applyRhythm('heartbeat');
      rhythm.refresh();
    });
  }

  private _applyRhythm(channel: RhythmChannel): void {
    this._findPlugin(RhythmPlugin)?.setRhythm(channel, {
      rateHz: this._rhythmRateHz[channel],
      amplitude: this._rhythmAmplitude[channel],
    });
  }

  private _findPlugin<T extends CameraPipelinePlugin>(type: new (...args: never[]) => T): T | undefined {
    for (const plugin of this._system.plugins) {
      if (plugin instanceof type) return plugin;
    }
    return undefined;
  }

  private _initParams(base: SettingsProfile, persisted: Record<string, number> | null): void {
    this._params = {
      'framing.cameraDistance': base.framing.cameraDistance,
      'framing.pivotHeight': base.framing.pivotHeight,
      'framing.baseFov': base.framing.baseFov,
      'framing.fovOffset': base.framing.fovOffset,
      'framing.distanceMin': base.framing.distanceMin,
      'framing.distanceMax': base.framing.distanceMax,
      'framing.shoulderSwapDuration': base.framing.shoulderSwapDuration,

      'bodyMount.naturalFrequencyHz': base.bodyMount.naturalFrequencyHz,
      'bodyMount.dampingRatio': base.bodyMount.dampingRatio,
      'bodyMount.noiseAmplitude': base.bodyMount.noiseAmplitude,
      'bodyMount.reseatStrength': base.bodyMount.reseatStrength,

      'rotation.yawFollowSpeed': base.rotation.yawFollowSpeed,
      'rotation.pitchFollowSpeed': base.rotation.pitchFollowSpeed,
      'rotation.restingCameraPitch': base.rotation.restingCameraPitch,
      'rotation.minPitch': base.rotation.minPitch,
      'rotation.maxPitch': base.rotation.maxPitch,
      'rotation.rotationLagSpeed': base.rotation.rotationLagSpeed,

      'anticipation.anticipationStrength': base.anticipation.anticipationStrength,
      'anticipation.anticipationInterpSpeed': base.anticipation.anticipationInterpSpeed,
      'anticipation.anticipationFullSpeed': base.anticipation.anticipationFullSpeed,

      'speedEffects.minFov': base.speedEffects.minFov,
      'speedEffects.maxFov': base.speedEffects.maxFov,
      'speedEffects.fovInterpSpeed': base.speedEffects.fovInterpSpeed,
      'speedEffects.speedModifierMinSpeed': base.speedEffects.speedModifierMinSpeed,
      'speedEffects.speedModifierMaxSpeed': base.speedEffects.speedModifierMaxSpeed,
      'shake.shakeMaxDisplacement': base.shake.shakeMaxDisplacement,

      'collision.cameraCollisionRadius': base.collision.cameraCollisionRadius,
      'collision.minDistanceFromPivot': base.collision.minDistanceFromPivot,
      'collision.collisionRecoverySpeed': base.collision.collisionRecoverySpeed,
      'collision.feelerPairs': base.collision.feelerPairs,
      'collision.feelerYawOffset': base.collision.feelerYawOffset,

      'dithering.ditherMinOpacity': base.dithering.ditherMinOpacity,
      'dithering.ditherSpeed': base.dithering.ditherSpeed,
      'dithering.ditherSweepRadius': base.dithering.ditherSweepRadius,

      'focus.autoClearDistance': base.focus.autoClearDistance,
      'focus.hardLockRotationSpeed': base.focus.hardLockRotationSpeed,
      'focus.transitionDuration': base.focus.transitionDuration,

      'firstPerson.headBobAmplitudeV': base.firstPerson.headBobAmplitudeV,
      'firstPerson.headBobAmplitudeH': base.firstPerson.headBobAmplitudeH,
      'firstPerson.headBobBaseFrequency': base.firstPerson.headBobBaseFrequency,
      'firstPerson.headBobSprintMultiplier': base.firstPerson.headBobSprintMultiplier,
      'firstPerson.viewmodelOffsetX': base.firstPerson.viewmodelOffsetX,
      'firstPerson.viewmodelOffsetY': base.firstPerson.viewmodelOffsetY,
      'firstPerson.viewmodelOffsetZ': base.firstPerson.viewmodelOffsetZ,

      'vehicle.followDistance': base.vehicle.followDistance,
      'vehicle.heightOffset': base.vehicle.heightOffset,
      'vehicle.fov': base.vehicle.fov,
      'vehicle.followSmoothing': base.vehicle.followSmoothing,

      'spline.easeInDuration': base.spline.easeInDuration,
      'spline.easeOutDuration': base.spline.easeOutDuration,
    };

    if (persisted) {
      for (const key of Object.keys(this._params)) {
        const val = persisted[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          this._params[key] = val;
        }
      }
    }
  }

  /**
   * Build a fresh tuning-override profile from the current _params and push it
   * onto the stack. Pops any prior override first to keep the stack clean.
   */
  private _applyTuningOverride(): void {
    const base = this._system.profileStack.activeProfile;
    // If the active profile IS already our override, we need to rebuild from
    // the profile underneath it. For simplicity, rebuild from DEFAULT exploration
    // when the active profile is our own override.
    const source: SettingsProfile =
      base.name === TUNING_PROFILE_NAME ? DEFAULT_PROFILES.exploration : base;
    const p: SettingsProfile = JSON.parse(JSON.stringify(source));
    p.name = TUNING_PROFILE_NAME;

    const set = (path: string, value: number): void => {
      const parts = path.split('.');
      let obj: Record<string, unknown> = p as unknown as Record<string, unknown>;
      for (let i = 0; i < parts.length - 1; i++) {
        obj = obj[parts[i]] as Record<string, unknown>;
      }
      obj[parts[parts.length - 1]] = value;
    };

    for (const [key, value] of Object.entries(this._params)) {
      if (typeof value === 'number' && Number.isFinite(value)) {
        set(key, value);
      }
    }

    this._system.popProfile(TUNING_PROFILE_NAME, 0);
    this._system.registerProfile(TUNING_PROFILE_NAME, p);
    this._system.pushProfile(TUNING_PROFILE_NAME, TUNING_PRIORITY, 0);
  }

  // ── Slider & help binding helpers ─────────────────────────────────────────

  private _addSlider(
    folder: FolderApi,
    key: string,
    label: string,
    min: number,
    max: number,
    step: number,
  ): void {
    folder.addBinding(this._params, key, { label, min, max, step }).on('change', () => {
      persistParams(this._params);
      this._applyTuningOverride();
    });
  }

  /**
   * Add a small italic help blade to explain what a folder does.
   */
  private _addHelp(folder: FolderApi, text: string): void {
    const el = document.createElement('div');
    el.textContent = text;
    el.style.fontSize = '11px';
    el.style.color = '#d8dee6';
    el.style.opacity = '0.95';
    el.style.padding = '4px 8px';
    el.style.lineHeight = '1.35';
    el.style.fontStyle = 'italic';
    // Tweakpane doesn't expose DOM injection directly, so use a button placeholder
    // and immediately replace its DOM: this keeps the tweakpane bookkeeping sound.
    const btn: ButtonApi = folder.addButton({ title: '' });
    queueMicrotask(() => {
      const container = (btn as unknown as { element?: HTMLElement }).element;
      if (container) {
        container.innerHTML = '';
        container.appendChild(el);
        container.style.pointerEvents = 'none';
      }
    });
  }
}
