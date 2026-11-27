/**
 * BabylonDitheringSystem — material-based occlusion transparency.
 *
 * Detects meshes intersecting the camera-to-target ray each frame and fades
 * them out to a configurable minimum opacity. When meshes no longer intersect,
 * their opacity is restored. This provides a non-intrusive alternative to
 * pulling the camera forward when objects block the view.
 *
 * This subsystem lives in babylonjs/ because it manipulates engine-specific
 * AbstractMesh opacity properties. All parameters are driven by
 * SettingsProfile.dithering.
 *
 * Satisfies Requirements 13.1, 13.2, 13.3, 13.4, 13.5, 13.6
 */

import { type AbstractMesh, Ray, type Scene, Vector3 } from '@babylonjs/core';
import type { SettingsProfile } from '../core/SettingsProfile';

// ─── IDitheringSystem Interface (Babylon.js-specific) ────────────────────────

export interface IDitheringSystem {
  readonly ditheredMeshes: ReadonlySet<AbstractMesh>;
  /** `deltaTime` is in seconds. */
  update(
    cameraPosition: Vector3,
    followTarget: Vector3,
    profile: SettingsProfile,
    deltaTime: number,
  ): void;
  dispose(): void;
}

// ─── Implementation ──────────────────────────────────────────────────────────

/** Clamp a number between min and max. */
function clampNum(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Concrete implementation of IDitheringSystem using Babylon.js AbstractMesh opacity.
 *
 * Scratch objects are pre-allocated in the constructor and reused every frame
 * to avoid per-frame heap allocations, following the zero-allocation pattern
 * used throughout the camera system.
 *
 * Usage:
 *   const dithering = new BabylonDitheringSystem(scene);
 *   // each frame:
 *   dithering.update(cameraPos, followTarget, profile, dt);
 *   // on cleanup:
 *   dithering.dispose();
 */
export class BabylonDitheringSystem implements IDitheringSystem {
  private readonly _scene: Scene;

  // ─── Scratch objects (pre-allocated, reused every frame) ─────────────────

  /** Pre-allocated ray for camera-to-target intersection tests. */
  private readonly _scratchRay: Ray;

  /** Scratch direction vector (cameraPosition → followTarget). */
  private readonly _scratchDirection = new Vector3();

  // ─── State ───────────────────────────────────────────────────────────────

  /** Set of meshes currently being dithered (faded). */
  private readonly _ditheredMeshes: Set<AbstractMesh> = new Set();

  /** Meshes hit by the last raycast; only these keep fading on skipped frames. */
  private readonly _intersectingMeshes: Set<AbstractMesh> = new Set();

  /** Original opacity values for meshes that have been modified. */
  private readonly _originalOpacities: Map<AbstractMesh, number> = new Map();

  /** How often to perform full raycasts (every N frames). */
  private static readonly RAYCAST_INTERVAL = 4;

  /** Frame counter for throttling raycasts. The first update raycasts immediately. */
  private _frameCounter: number = BabylonDitheringSystem.RAYCAST_INTERVAL - 1;

  /** Public read-only accessor for currently dithered meshes. */
  get ditheredMeshes(): ReadonlySet<AbstractMesh> {
    return this._ditheredMeshes;
  }

  /**
   * @param scene - The Babylon.js scene used for ray intersection tests.
   */
  constructor(scene: Scene) {
    this._scene = scene;

    // Pre-allocate the ray with dummy values; updated in-place each frame.
    this._scratchRay = new Ray(new Vector3(), new Vector3(), 0);
  }

  /**
   * Update dithering state for this frame.
   *
   * Algorithm:
   *  1. If dithering disabled, restore all and return.
   *  2. Cast ray from cameraPosition toward followTarget.
   *  3. Find meshes intersecting the ray using Scene.multiPickWithRay.
   *  4. For each intersecting mesh:
   *     - Skip if non-ditherable (metadata tag check).
   *     - Track original opacity if not already tracked.
   *     - Add to dithered set.
   *     - Fade opacity toward ditherMinOpacity using ditherSpeed * deltaTime.
   *  5. For each mesh in dithered set that no longer intersects:
   *     - Fade opacity back toward original (1.0) using ditherSpeed * deltaTime.
   *     - Remove from set when opacity is restored.
   *
   * `deltaTime` is in seconds.
   */
  update(
    cameraPosition: Vector3,
    followTarget: Vector3,
    profile: SettingsProfile,
    deltaTime: number,
  ): void {
    const dither = profile.dithering;

    // Early out: dithering disabled — restore all meshes.
    if (!dither.enableDithering) {
      this._restoreAll();
      return;
    }

    // Frame throttling: only raycast every N frames.
    // On skipped frames, keep fading only the meshes the last raycast found.
    this._frameCounter++;
    const shouldRaycast = this._frameCounter >= BabylonDitheringSystem.RAYCAST_INTERVAL;
    if (shouldRaycast) {
      this._frameCounter = 0;
    }

    if (!shouldRaycast) {
      // Skipped frame: keep fading meshes that still block the view. Meshes
      // that dropped out of the last raycast restore on the next raycast frame.
      for (const mesh of this._intersectingMeshes) {
        const targetOpacity = dither.ditherMinOpacity;
        const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * deltaTime);
        mesh.visibility = mesh.visibility + (targetOpacity - mesh.visibility) * lerpFactor;
        if (mesh.visibility < targetOpacity) mesh.visibility = targetOpacity;
      }
      return;
    }

    // ─── Compute ray from camera to follow target ────────────────────────

    followTarget.subtractToRef(cameraPosition, this._scratchDirection);
    const distance = this._scratchDirection.length();

    if (distance < 1e-6) {
      return;
    }

    // Normalise direction in-place.
    this._scratchDirection.scaleInPlace(1 / distance);

    // Update pre-allocated ray.
    this._scratchRay.origin.copyFrom(cameraPosition);
    this._scratchRay.direction.copyFrom(this._scratchDirection);
    this._scratchRay.length = distance;

    // ─── Find intersecting meshes ────────────────────────────────────────

    this._intersectingMeshes.clear();
    const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * deltaTime);
    const targetOpacity = dither.ditherMinOpacity;

    const picks = this._scene.multiPickWithRay(this._scratchRay, (mesh: AbstractMesh) => {
      return this._isMeshDitherable(mesh, dither.ditherTags);
    });

    if (picks) {
      for (const pick of picks) {
        if (!pick.hit || !pick.pickedMesh) continue;
        const mesh = pick.pickedMesh;
        this._intersectingMeshes.add(mesh);

        // Track original opacity if this is a new dithered mesh.
        if (!this._originalOpacities.has(mesh)) {
          this._originalOpacities.set(mesh, mesh.visibility);
        }

        // Add to dithered set and fade toward minimum opacity.
        this._ditheredMeshes.add(mesh);
        mesh.visibility = mesh.visibility + (targetOpacity - mesh.visibility) * lerpFactor;
        if (mesh.visibility < targetOpacity) {
          mesh.visibility = targetOpacity;
        }
      }
    }

    // ─── Restore meshes that no longer intersect ─────────────────────────

    for (const mesh of this._ditheredMeshes) {
      if (!this._intersectingMeshes.has(mesh)) {
        const originalOpacity = this._originalOpacities.get(mesh) ?? 1.0;
        const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * deltaTime);
        mesh.visibility = mesh.visibility + (originalOpacity - mesh.visibility) * lerpFactor;

        // Check if opacity is close enough to original to consider restored.
        if (Math.abs(mesh.visibility - originalOpacity) < 0.01) {
          mesh.visibility = originalOpacity;
          this._ditheredMeshes.delete(mesh);
          this._originalOpacities.delete(mesh);
        }
      }
    }
  }

  /**
   * Restore every dithered mesh to its original opacity immediately.
   * Used when the camera focuses a prop: the focused subject must not be
   * ghosted just because it sits between the lens and the player.
   */
  restore(): void {
    this._restoreAll();
  }

  /**
   * Dispose the dithering system: restore all mesh opacities to their
   * original values and clear internal state.
   */
  dispose(): void {
    this._restoreAll();
  }

  // ─── Owner Dithering ─────────────────────────────────────────────────────

  /** Tracked original opacity of the owner mesh (if modified). */
  private _ownerOriginalOpacity: number | null = null;

  /**
   * Update owner (player) dithering based on camera distance.
   *
   * When the camera is closer than the dither threshold, the player mesh
   * fades proportionally (closer = more transparent). When the camera is
   * farther than the threshold, the player mesh is restored to full opacity.
   * Owner dithering is disabled while in first-person mode.
   *
   * @param _cameraPos - Current camera position
   * @param playerMesh - The player's mesh (AbstractMesh)
   * @param distance - Distance between camera and player mesh
   * @param isFirstPerson - Whether the camera is in first-person mode
   * @param profile - Active settings profile
   * @param dt - Delta time for smooth interpolation
   */
  updateOwnerDithering(
    _cameraPos: Vector3,
    playerMesh: AbstractMesh,
    distance: number,
    isFirstPerson: boolean,
    profile: SettingsProfile,
    dt: number,
  ): void {
    const dither = profile.dithering;

    // Owner dithering disabled or in first-person mode — restore and return
    if (!dither.enableDithering || !dither.ditherOwner || isFirstPerson) {
      if (this._ownerOriginalOpacity !== null) {
        const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * dt);
        playerMesh.visibility = playerMesh.visibility + (this._ownerOriginalOpacity - playerMesh.visibility) * lerpFactor;
        if (Math.abs(playerMesh.visibility - this._ownerOriginalOpacity) < 0.01) {
          playerMesh.visibility = this._ownerOriginalOpacity;
          this._ownerOriginalOpacity = null;
        }
      }
      return;
    }

    // Use ditherOverlapRadius as the owner dither threshold distance
    const threshold = dither.ditherOverlapRadius;
    const minOpacity = dither.ditherMinOpacity;

    if (distance < threshold) {
      // Track original opacity if not already tracked
      if (this._ownerOriginalOpacity === null) {
        this._ownerOriginalOpacity = playerMesh.visibility;
      }

      // Compute target opacity proportional to distance/threshold
      // At distance=0 → minOpacity, at distance=threshold → 1.0
      const t = threshold > 0 ? clampNum(distance / threshold, 0, 1) : 0;
      const targetOpacity = clampNum(minOpacity + t * (1.0 - minOpacity), minOpacity, 1.0);

      // Smooth interpolation toward target
      const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * dt);
      playerMesh.visibility = playerMesh.visibility + (targetOpacity - playerMesh.visibility) * lerpFactor;

      // Clamp to minimum
      if (playerMesh.visibility < minOpacity) {
        playerMesh.visibility = minOpacity;
      }
    } else {
      // Distance exceeds threshold — restore opacity
      if (this._ownerOriginalOpacity !== null) {
        const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * dt);
        playerMesh.visibility = playerMesh.visibility + (this._ownerOriginalOpacity - playerMesh.visibility) * lerpFactor;
        if (Math.abs(playerMesh.visibility - this._ownerOriginalOpacity) < 0.01) {
          playerMesh.visibility = this._ownerOriginalOpacity;
          this._ownerOriginalOpacity = null;
        }
      }
    }
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────

  /**
   * Restore all dithered meshes to their original opacity and clear state.
   */
  private _restoreAll(): void {
    for (const mesh of this._ditheredMeshes) {
      const originalOpacity = this._originalOpacities.get(mesh) ?? 1.0;
      mesh.visibility = originalOpacity;
    }
    this._ditheredMeshes.clear();
    this._intersectingMeshes.clear();
    this._originalOpacities.clear();
  }

  /**
   * Determine if a mesh is eligible for dithering.
   *
   * A mesh is NOT ditherable if:
   *  - It has metadata.nonDitherable === true
   *  - ditherTags is non-empty and the mesh doesn't have any matching tag
   *
   * @param mesh - The mesh to check.
   * @param ditherTags - Tags that restrict which meshes can be dithered.
   *   If empty, all meshes are candidates (unless tagged non-ditherable).
   */
  private _isMeshDitherable(mesh: AbstractMesh, ditherTags: string[]): boolean {
    // Check non-ditherable metadata tag.
    if (mesh.metadata?.nonDitherable === true) {
      return false;
    }

    // Skip very small meshes (grass, particles) — not worth dithering
    if (!mesh.isPickable) return false;
    const bounds = mesh.getBoundingInfo();
    if (bounds) {
      const extent = bounds.boundingBox.extendSize;
      const maxExtent = Math.max(extent.x, extent.y, extent.z);
      if (maxExtent < 0.3) return false;
    }

    // If ditherTags is empty, all meshes are candidates.
    if (ditherTags.length === 0) {
      return true;
    }

    // Check if mesh has any of the required tags.
    const meshTags = mesh.metadata?.ditherTags as string[] | undefined;
    if (!meshTags || !Array.isArray(meshTags)) {
      return false;
    }

    for (const tag of ditherTags) {
      if (meshTags.includes(tag)) {
        return true;
      }
    }

    return false;
  }
}
