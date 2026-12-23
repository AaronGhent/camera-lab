/**
 * ProfileStack: priority-ordered profile management.
 *
 * Maintains a registry of named SettingsProfiles and a priority-sorted stack
 * of active profiles. When the effective top profile changes (via push/pop),
 * the ProfileTransitionEngine smoothly blends between the old and new profile.
 *
 * No engine dependencies: pure math.
 */

import { type SettingsProfile, DEFAULT_PROFILES } from './SettingsProfile';
import type { CameraBlendCurveName } from './CameraComposer';
import { ProfileTransitionEngine } from './TransitionEngine';

// ─── Interface ───────────────────────────────────────────────────────────────

/** Stacks profile overrides by priority and blends the active result. */
export interface IProfileStack {
  readonly activeProfile: SettingsProfile;
  readonly activeProfileName: string;

  register(name: string, profile: SettingsProfile): void;
  push(name: string, priority: number, blendDuration?: number): void;
  pop(name: string, blendDuration?: number): void;
  getBlendedProfile(deltaTime: number): SettingsProfile;
}

// ─── Internal Types ──────────────────────────────────────────────────────────

interface StackEntry {
  name: string;
  priority: number;
}

// ─── Implementation ──────────────────────────────────────────────────────────

/**
 * ProfileStack manages a priority-sorted list of active camera profiles.
 *
 * Usage:
 *   const stack = new ProfileStack();
 *   stack.register('exploration', explorationProfile);
 *   stack.register('combat', combatProfile);
 *   stack.push('exploration', 0);
 *   stack.push('combat', 10, 0.5); // blends to combat over 0.5s
 *   // each frame:
 *   const profile = stack.getBlendedProfile(deltaTime);
 */
export class ProfileStack implements IProfileStack {
  private readonly _registry: Map<string, SettingsProfile> = new Map();
  private readonly _stack: StackEntry[] = [];
  private readonly _transitionEngine: ProfileTransitionEngine = new ProfileTransitionEngine();
  private _currentBlended: SettingsProfile;
  private _topName: string = '';

  constructor() {
    // Use the exploration default as the initial fallback profile
    this._currentBlended = DEFAULT_PROFILES.exploration;
  }

  // ─── Public API ──────────────────────────────────────────────────────────

  /**
   * The current blended profile without advancing time.
   * Returns the transition engine's current state, or the top profile if no
   * transition is active.
   */
  get activeProfile(): SettingsProfile {
    return this._currentBlended;
  }

  /**
   * The name of the highest-priority active profile on the stack.
   * Returns empty string if no profiles are pushed.
   */
  get activeProfileName(): string {
    return this._topName;
  }

  /** Whether a profile blend is currently in progress. */
  get isTransitioning(): boolean {
    return this._transitionEngine.isActive;
  }

  /** Select the easing curve for profile transitions. */
  setTransitionCurve(curve: CameraBlendCurveName): void {
    this._transitionEngine.setCurve(curve);
  }

  /** Active stack entries in priority order. */
  get entries(): ReadonlyArray<{ name: string; priority: number }> {
    return this._stack.map((entry) => ({ ...entry }));
  }

  /** Replace the active stack, keeping only registered profiles. */
  restore(
    entries: ReadonlyArray<{ name: string; priority: number }>,
    blendDuration: number = 0,
  ): void {
    this._stack.length = 0;
    for (const entry of entries) {
      if (!this._registry.has(entry.name)) continue;
      this._stack.push({ name: entry.name, priority: entry.priority });
    }
    this._stack.sort((a, b) => b.priority - a.priority);
    this._updateTopProfile(blendDuration);
  }

  /**
   * Register a named profile in the registry.
   * Profiles must be registered before they can be pushed onto the stack.
   */
  register(name: string, profile: SettingsProfile): void {
    this._registry.set(name, profile);

    // If this is the first registered profile and nothing is on the stack,
    // use it as the current blended profile (fallback).
    if (this._registry.size === 1 && this._stack.length === 0) {
      this._currentBlended = profile;
    }
  }

  /**
   * Push a named profile onto the active stack at the given priority level.
   * Higher priority values take precedence (highest priority = effective top).
   *
   * If the push changes the effective top profile, a smooth transition begins
   * over `blendDuration` seconds (default: 0 = instant).
   *
   * @param name - Name of a previously registered profile
   * @param priority - Priority level (higher = takes precedence)
   * @param blendDuration - Seconds to blend to the new profile (default: 0)
   */
  push(name: string, priority: number, blendDuration: number = 0): void {
    const profile = this._registry.get(name);
    if (!profile) {
      return; // Silently ignore unregistered profiles
    }

    // Remove existing entry with the same name (re-push updates priority)
    const existingIdx = this._stack.findIndex((e) => e.name === name);
    if (existingIdx !== -1) {
      this._stack.splice(existingIdx, 1);
    }

    // Insert maintaining descending priority order
    const entry: StackEntry = { name, priority };
    let inserted = false;
    for (let i = 0; i < this._stack.length; i++) {
      if (priority > this._stack[i].priority) {
        this._stack.splice(i, 0, entry);
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      this._stack.push(entry);
    }

    this._updateTopProfile(blendDuration);
  }

  /**
   * Remove a named profile from the active stack.
   * If this changes the effective top profile, a smooth transition begins
   * over `blendDuration` seconds (default: 0 = instant).
   *
   * @param name - Name of the profile to remove
   * @param blendDuration - Seconds to blend to the new top profile (default: 0)
   */
  pop(name: string, blendDuration: number = 0): void {
    const idx = this._stack.findIndex((e) => e.name === name);
    if (idx === -1) {
      return; // Not on the stack, nothing to do
    }

    this._stack.splice(idx, 1);
    this._updateTopProfile(blendDuration);
  }

  /**
   * Advance the transition engine by `deltaTime` seconds and return the
   * current blended profile.
   *
   * When a transition is active, this returns the interpolated profile.
   * When no transition is active, returns the settled top profile.
   */
  getBlendedProfile(deltaTime: number): SettingsProfile {
    if (this._transitionEngine.isActive) {
      this._currentBlended = this._transitionEngine.update(deltaTime);
    }
    return this._currentBlended;
  }

  // ─── Private ─────────────────────────────────────────────────────────────

  /**
   * Called after push/pop to check if the effective top profile changed.
   * If it did, start a transition from the current blended state to the new top.
   */
  private _updateTopProfile(blendDuration: number): void {
    const newTopName = this._stack.length > 0 ? this._stack[0].name : '';
    const newTopProfile = this._getTopProfile();

    if (newTopName !== this._topName) {
      this._topName = newTopName;

      if (blendDuration > 0) {
        // Start a smooth transition from current state to new top
        this._transitionEngine.interrupt(newTopProfile, blendDuration);
      } else {
        // Instant switch: no transition
        this._currentBlended = newTopProfile;
        // Start a zero-duration transition so the engine settles on the new profile
        this._transitionEngine.start(newTopProfile, newTopProfile, 0);
      }
    }
  }

  /**
   * Get the profile for the current top of the stack.
   * Falls back to the first registered profile, or the default exploration profile.
   */
  private _getTopProfile(): SettingsProfile {
    if (this._stack.length > 0) {
      const topEntry = this._stack[0];
      const profile = this._registry.get(topEntry.name);
      if (profile) {
        return profile;
      }
    }

    // Fallback: first registered profile
    const firstRegistered = this._registry.values().next().value;
    if (firstRegistered) {
      return firstRegistered;
    }

    // Ultimate fallback
    return DEFAULT_PROFILES.exploration;
  }
}
