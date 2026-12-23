/**
 * TransitionEngine: smoothly interpolates camera parameters between two states
 * over a configurable duration using an ease-in-out (smoothstep) curve.
 *
 * Supports both legacy CameraPreset blending and full SettingsProfile blending.
 */

import { type CameraPreset } from './SettingsProfile';
import { type SettingsProfile, blendProfiles } from './SettingsProfile';
import { applyCameraBlendCurve, type CameraBlendCurveName } from './CameraComposer';

/** The ordered list of numeric fields to interpolate on a CameraPreset. */
const PRESET_FIELDS: ReadonlyArray<keyof CameraPreset> = [
  'radius',
  'heightOffset',
  'horizontalOffset',
  'fov',
  'pitchMin',
  'pitchMax',
  'followSmoothing',
];

/**
 * Linearly interpolate between two numbers.
 */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Interpolate all fields of two CameraPresets independently using a given t.
 */
function interpolatePreset(from: CameraPreset, to: CameraPreset, t: number): CameraPreset {
  const result = {} as CameraPreset;
  for (const field of PRESET_FIELDS) {
    (result as Record<keyof CameraPreset, number>)[field] = lerp(from[field], to[field], t);
  }
  return result;
}

/**
 * Shallow-copies a CameraPreset so mutations to the original do not affect the snapshot.
 */
function clonePreset(preset: CameraPreset): CameraPreset {
  const clone = {} as CameraPreset;
  for (const field of PRESET_FIELDS) {
    (clone as Record<keyof CameraPreset, number>)[field] = preset[field];
  }
  return clone;
}

/** Interpolates camera presets over time. */
export interface ITransitionEngine {
  /** Start a transition from `from` to `to` over `durationSeconds`. */
  start(from: CameraPreset, to: CameraPreset, durationSeconds: number): void;

  /**
   * Interrupt the current transition and begin a new one from the current
   * interpolated values to `to` over `durationSeconds`.
   */
  interrupt(to: CameraPreset, durationSeconds: number): void;

  /**
   * Advance the transition by `deltaTime` seconds.
   * Returns the interpolated CameraPreset for this frame.
   */
  update(deltaTime: number): CameraPreset;

  /** Whether a transition is currently in progress. */
  readonly isActive: boolean;

  /** Select the easing curve for subsequent transitions. */
  setCurve?(curve: CameraBlendCurveName): void;

  /**
   * The current interpolated preset.
   * When no transition is active, returns the settled target preset.
   */
  readonly current: CameraPreset;
}

/**
 * Concrete implementation of ITransitionEngine for CameraPreset blending.
 *
 * Usage:
 *   const engine = new TransitionEngine();
 *   engine.start(fromPreset, toPreset, 0.5);
 *   // each frame:
 *   const preset = engine.update(deltaTime);
 */
export class TransitionEngine implements ITransitionEngine {
  private _from: CameraPreset | null = null;
  private _to: CameraPreset | null = null;
  private _duration: number = 0;
  private _elapsed: number = 0;
  private _current: CameraPreset | null = null;
  private _active: boolean = false;
  private _curve: CameraBlendCurveName = 'smooth';

  setCurve(curve: CameraBlendCurveName): void {
    this._curve = curve;
  }

  /**
   * Start a new transition from `from` to `to` over `durationSeconds`.
   */
  start(from: CameraPreset, to: CameraPreset, durationSeconds: number): void {
    this._from = clonePreset(from);
    this._to = clonePreset(to);
    this._duration = Math.max(0, durationSeconds);
    this._elapsed = 0;
    this._active = true;
    // Initialise _current to the "from" snapshot so `current` is valid immediately.
    this._current = clonePreset(from);
  }

  /**
   * Interrupt the current transition (or a settled state) and begin a new
   * transition from the current interpolated values to `to`.
   */
  interrupt(to: CameraPreset, durationSeconds: number): void {
    // Snapshot the current interpolated values as the new "from".
    const snapshot = this._current !== null ? clonePreset(this._current) : clonePreset(to);
    this.start(snapshot, to, durationSeconds);
  }

  /**
   * Advance the transition by `deltaTime` seconds and return the interpolated
   * CameraPreset for this frame.
   *
   * When the transition completes (`elapsed >= duration`), `isActive` becomes
   * false and subsequent calls return the settled target preset.
   */
  update(deltaTime: number): CameraPreset {
    if (!this._active || this._from === null || this._to === null) {
      // No active transition: return the settled target (or a zero preset if
      // update() is called before start()).
      if (this._current === null) {
        // Should not happen in normal usage, but guard defensively.
        this._current = clonePreset(this._to ?? this._from ?? ({
          radius: 0,
          heightOffset: 0,
          horizontalOffset: 0,
          fov: 60,
          pitchMin: -60,
          pitchMax: 60,
          followSmoothing: 0.1,
        } as CameraPreset));
      }
      return this._current;
    }

    this._elapsed += deltaTime;

    if (this._elapsed >= this._duration) {
      // Transition complete: settle on the target.
      this._current = clonePreset(this._to);
      this._active = false;
      return this._current;
    }

    // Compute normalised t and apply smoothstep.
    const rawT = this._duration > 0 ? this._elapsed / this._duration : 1;
    const easedT = applyCameraBlendCurve(rawT, this._curve);

    this._current = interpolatePreset(this._from, this._to, easedT);
    return this._current;
  }

  /** Whether a transition is currently in progress. */
  get isActive(): boolean {
    return this._active;
  }

  /**
   * The current interpolated preset.
   * When no transition is active, returns the settled target preset.
   */
  get current(): CameraPreset {
    if (this._current === null) {
      // Defensive: return the target (or from) if update() has never been called.
      return clonePreset(
        this._to ?? this._from ?? ({
          radius: 0,
          heightOffset: 0,
          horizontalOffset: 0,
          fov: 60,
          pitchMin: -60,
          pitchMax: 60,
          followSmoothing: 0.1,
        } as CameraPreset),
      );
    }
    return this._current;
  }
}

// ─── SettingsProfile Transition Engine ───────────────────────────────────────

/** Interpolates settings profiles over time. */
export interface IProfileTransitionEngine {
  /** Start a transition from `from` to `to` over `durationSeconds`. */
  start(from: SettingsProfile, to: SettingsProfile, durationSeconds: number): void;

  /**
   * Interrupt the current transition and begin a new one from the current
   * interpolated values to `to` over `durationSeconds`.
   */
  interrupt(to: SettingsProfile, durationSeconds: number): void;

  /**
   * Advance the transition by `deltaTime` seconds.
   * Returns the interpolated SettingsProfile for this frame.
   */
  update(deltaTime: number): SettingsProfile;

  /** Whether a transition is currently in progress. */
  readonly isActive: boolean;

  /** Select the easing curve for subsequent transitions. */
  setCurve?(curve: CameraBlendCurveName): void;

  /** The current interpolated profile. */
  readonly current: SettingsProfile;
}

/**
 * Deep-clone a SettingsProfile using JSON round-trip.
 * Acceptable for transition snapshots (not called per-frame in hot path).
 */
function cloneProfile(profile: SettingsProfile): SettingsProfile {
  return JSON.parse(JSON.stringify(profile));
}

/**
 * ProfileTransitionEngine: smoothly interpolates all SettingsProfile fields
 * between two profiles over a configurable duration using smoothstep.
 *
 * Uses `blendProfiles()` from SettingsProfile for per-field linear interpolation,
 * with smoothstep applied to the weight parameter.
 *
 * Usage:
 *   const engine = new ProfileTransitionEngine();
 *   engine.start(fromProfile, toProfile, 0.5);
 *   // each frame:
 *   const profile = engine.update(deltaTime);
 */
export class ProfileTransitionEngine implements IProfileTransitionEngine {
  private _from: SettingsProfile | null = null;
  private _to: SettingsProfile | null = null;
  private _duration: number = 0;
  private _elapsed: number = 0;
  private _current: SettingsProfile | null = null;
  private _active: boolean = false;
  private _curve: CameraBlendCurveName = 'smooth';

  setCurve(curve: CameraBlendCurveName): void {
    this._curve = curve;
  }

  /**
   * Start a new transition from `from` to `to` over `durationSeconds`.
   */
  start(from: SettingsProfile, to: SettingsProfile, durationSeconds: number): void {
    this._from = cloneProfile(from);
    this._to = cloneProfile(to);
    this._duration = Math.max(0, durationSeconds);
    this._elapsed = 0;
    this._active = true;
    this._current = cloneProfile(from);
  }

  /**
   * Interrupt the current transition and begin a new one from the current
   * interpolated values to `to`.
   */
  interrupt(to: SettingsProfile, durationSeconds: number): void {
    const snapshot = this._current !== null ? cloneProfile(this._current) : cloneProfile(to);
    this.start(snapshot, to, durationSeconds);
  }

  /**
   * Advance the transition by `deltaTime` seconds and return the interpolated
   * SettingsProfile for this frame.
   */
  update(deltaTime: number): SettingsProfile {
    if (!this._active || this._from === null || this._to === null) {
      if (this._current !== null) {
        return this._current;
      }
      // Defensive: return the target or from if available
      return cloneProfile(this._to ?? this._from!);
    }

    this._elapsed += deltaTime;

    if (this._elapsed >= this._duration) {
      this._current = cloneProfile(this._to);
      this._active = false;
      return this._current;
    }

    const rawT = this._duration > 0 ? this._elapsed / this._duration : 1;
    const easedT = applyCameraBlendCurve(rawT, this._curve);

    this._current = blendProfiles(this._from, this._to, easedT);
    return this._current;
  }

  /** Whether a transition is currently in progress. */
  get isActive(): boolean {
    return this._active;
  }

  /** The current interpolated profile. */
  get current(): SettingsProfile {
    if (this._current !== null) {
      return this._current;
    }
    return cloneProfile(this._to ?? this._from!);
  }
}
