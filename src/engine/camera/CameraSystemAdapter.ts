/**
 * CameraSystemAdapter — adapts BabylonCameraSystem to the manual instantiation
 * pattern used in main.ts.
 *
 * This adapter wraps the new plugin-based BabylonCameraSystem and provides
 * the same interface that main.ts expects.
 */

import type { ArcRotateCamera, AbstractMesh, Scene } from '@babylonjs/core';
import { BabylonCameraSystem } from './babylonjs/BabylonCameraSystem';
import type { ICameraSystem, ICameraInputManager } from './babylonjs/BabylonCameraSystem';
import type { InputManager } from '../core/InputManager';

// Re-export ICameraSystem for consumers that import from this file
export type { ICameraSystem } from './babylonjs/BabylonCameraSystem';

/**
 * Adapter that wraps BabylonCameraSystem for use in the manual game loop in main.ts.
 *
 * Usage in main.ts:
 * ```ts
 * const cameraAdapter = new CameraSystemAdapter(
 *   scene, camera, playerMesh, inputManager
 * );
 *
 * // In render loop:
 * cameraAdapter.update(dt);
 *
 * // On shutdown:
 * cameraAdapter.dispose();
 * ```
 */
export class CameraSystemAdapter {
  private readonly _cameraSystem: BabylonCameraSystem;

  constructor(
    scene: Scene,
    camera: ArcRotateCamera,
    playerMesh: AbstractMesh,
    inputManager: InputManager,
    excludedMeshes?: AbstractMesh[],
    getGroundHeight?: (x: number, z: number) => number,
  ) {
    // Adapt InputManager to ICameraInputManager interface
    const cameraInput: ICameraInputManager = {
      getMouseDeltaX: () => inputManager.state.lookX ?? 0,
      getMouseDeltaY: () => inputManager.state.lookY ?? 0,
      // There is no on-foot aim action yet. `brake` mirrors the S key on
      // keyboard, so wiring aim to it pulled the camera in whenever the
      // player walked backwards. Re-enable once a dedicated aim input exists.
      isAiming: () => false,
    };

    this._cameraSystem = new BabylonCameraSystem(
      scene,
      camera,
      playerMesh,
      cameraInput,
      { excludedMeshes, getGroundHeight },
    );
  }

  /** The underlying BabylonCameraSystem instance (for debug menu access). */
  get cameraSystem(): ICameraSystem {
    return this._cameraSystem;
  }

  /** The full BabylonCameraSystem with extended API (for advanced usage). */
  get fullSystem(): BabylonCameraSystem {
    return this._cameraSystem;
  }

  /**
   * Per-frame update — call after PlayerController and VehicleSystem updates.
   * `deltaTime` is in seconds (forwarded as-is to `BabylonCameraSystem.update()`).
   */
  update(deltaTime: number): void {
    this._cameraSystem.update(deltaTime);
  }

  /** Clean up resources. */
  dispose(): void {
    this._cameraSystem.dispose();
  }
}
