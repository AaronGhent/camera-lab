import { CameraMode, PERSPECTIVE_CYCLE_ORDER, isPerspective } from './types';
import type {
  ICameraPerspectiveManager,
  Perspective,
  VehicleRootProvider,
} from './types';
import { PerspectivePreferenceStore } from './PerspectivePreferenceStore';
import type { CameraEventEmitter } from './CameraEvents';

/** Default blend duration for player-triggered perspective changes. */
const DEFAULT_TRANSITION_DURATION = 0.4;

/**
 * The slice of a camera system the manager drives. `BabylonCameraSystem`
 * satisfies it structurally, and other adapters can implement just these two
 * methods.
 */
export interface PerspectiveCameraHost {
  setMode(modeName: string, transitionDuration?: number): void;
  setVehicleRootProvider?(provider: VehicleRootProvider | null): void;
  /** Optional event surface used to wait for a real transition completion. */
  readonly events?: CameraEventEmitter;
  /** Optional immediate transition state for hosts with events. */
  readonly isTransitioning?: boolean;
}

// Keep the public manager contract available from the manager module as well as
// core/types, where engine-agnostic consumers can use it without importing the
// concrete manager.
export type { ICameraPerspectiveManager } from './types';

/**
 * Owns the player-facing camera perspective independently of contextual camera
 * modes such as Vehicle, Aim, and Cinematic.
 */
export class CameraPerspectiveManager implements ICameraPerspectiveManager {
  private _active: Perspective;
  private readonly _cameraSystem: PerspectiveCameraHost;
  private readonly _store: PerspectivePreferenceStore;

  /** True while a contextual CameraMode transition is being applied. */
  private _contextualTransitionActive = false;
  /** Latest perspective requested during a contextual transition. */
  private _pendingFramingPerspective: Perspective | null = null;
  private _pendingUnsubscribe: (() => void) | null = null;

  private _inVehicleContext = false;

  constructor(cameraSystem: PerspectiveCameraHost, store?: PerspectivePreferenceStore) {
    this._cameraSystem = cameraSystem;
    this._store = store ?? new PerspectivePreferenceStore();
    this._active = this._store.load() ?? CameraMode.ThirdPerson;
  }

  getActivePerspective(): Perspective {
    return this._active;
  }

  cyclePerspective(): void {
    const currentIndex = PERSPECTIVE_CYCLE_ORDER.indexOf(this._active);
    const next = PERSPECTIVE_CYCLE_ORDER[(currentIndex + 1) % PERSPECTIVE_CYCLE_ORDER.length];
    this._applyPerspective(next);
  }

  setPerspective(perspective: Perspective): boolean {
    if (!isPerspective(perspective)) return false;
    this._applyPerspective(perspective);
    return true;
  }

  /** Called when the player mounts a locally driven vehicle. */
  enterVehicleContext(vehicleRootProvider: VehicleRootProvider): void {
    this._inVehicleContext = true;
    this._cameraSystem.setVehicleRootProvider?.(vehicleRootProvider);
    this._beginContextualTransition(CameraMode.Vehicle);
  }

  /** Called when the player dismounts or a vehicle match ends. */
  exitVehicleContext(transitionDuration = DEFAULT_TRANSITION_DURATION): void {
    this._inVehicleContext = false;
    this._cameraSystem.setVehicleRootProvider?.(null);

    // Re-apply the retained perspective against the player mesh.
    this._startContextualTransition(this._active, transitionDuration);
  }

  get isInVehicleContext(): boolean {
    return this._inVehicleContext;
  }

  private _applyPerspective(next: Perspective): void {
    const changed = next !== this._active;
    if (!changed) return;

    this._active = next;
    this._store.save(next);

    if (this._contextualTransitionActive) {
      // Keep only the latest request until the contextual transition settles.
      this._pendingFramingPerspective = next;
      return;
    }

    this._cameraSystem.setMode(next, DEFAULT_TRANSITION_DURATION);
  }

  private _beginContextualTransition(contextualMode: CameraMode): void {
    this._startContextualTransition(contextualMode, DEFAULT_TRANSITION_DURATION);
  }

  private _startContextualTransition(mode: string, duration: number): void {
    this._contextualTransitionActive = true;
    this._pendingFramingPerspective = null;
    this._pendingUnsubscribe?.();
    this._pendingUnsubscribe = null;

    const host = this._cameraSystem;
    const events = host.events;
    if (!events) {
      host.setMode(mode, duration);
      // Hosts without events settle the queue at the call boundary.
      this._onContextualTransitionSettled();
      return;
    }

    let settled = false;
    const settle = (): void => {
      if (settled) return;
      settled = true;
      this._pendingUnsubscribe?.();
      this._pendingUnsubscribe = null;
      this._onContextualTransitionSettled();
    };
    this._pendingUnsubscribe = events.once('transitionCompleted', settle);
    host.setMode(mode, duration);
    if (host.isTransitioning === false) {
      settle();
    }
  }

  private _onContextualTransitionSettled(): void {
    this._contextualTransitionActive = false;
    if (this._pendingFramingPerspective === null) return;

    const toApply = this._pendingFramingPerspective;
    this._pendingFramingPerspective = null;
    this._cameraSystem.setMode(toApply, 0);
  }
}
