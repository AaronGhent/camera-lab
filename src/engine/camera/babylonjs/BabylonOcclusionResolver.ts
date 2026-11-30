/**
 * BabylonOcclusionResolver — predictive collision avoidance using cone raycasting.
 *
 * Prevents the camera from clipping through world geometry by casting a primary
 * ray plus configurable secondary "feeler" rays in a cone pattern. Secondary rays
 * detect geometry early and begin easing the camera forward before the primary ray
 * is obstructed, resulting in smoother collision response.
 *
 * This subsystem lives in babylonjs/ because it requires engine-specific raycasting
 * via Scene.pickWithRay(). All parameters are driven by SettingsProfile.collision.
 *
 * Satisfies Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 12.1, 12.2, 12.3
 */

import { type AbstractMesh, type Node, Ray, type Scene, Vector3 } from '@babylonjs/core';
import type { SettingsProfile } from '../core/SettingsProfile';

/** Root-node names of characters/creatures spawned by the client (see _isCharacter). */
const CHARACTER_ROOT_PATTERN = /^(playerRoot$|remote_root_|npc_|wildlife|animal-)/i;

/** Root-node name VehicleSystem gives spawned vehicle meshes (see _spawnOne). */
const VEHICLE_ROOT_PATTERN = /^vehicle_/i;

// ─── IOcclusionResolver Interface ────────────────────────────────────────────

/**
 * Keeps the camera from sitting inside geometry. `resolve` takes the follow target and the
 * desired camera position and returns the position to use. `deltaTime` is in seconds.
 */
export interface IOcclusionResolver {
  resolve(
    followTarget: Vector3,
    desiredPosition: Vector3,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3;
}

// ─── Constants ───────────────────────────────────────────────────────────────

/** Degrees-to-radians conversion factor. */
const DEG_TO_RAD = Math.PI / 180;

/** Maximum number of feeler pairs supported (pre-allocates scratch rays). */
const MAX_FEELER_PAIRS = 4;

/** World-space size of one grid cell used to narrow pick candidates. */
const GRID_CELL_SIZE = 8;

/** Offset applied to cell indices before packing them into a numeric key. */
const GRID_KEY_OFFSET = 1024;

/** Bit shift for the X component of a packed grid key. */
const GRID_KEY_X_SHIFT = 13;

/** Interval in ms between grid rebuilds while the mesh count is stable. */
const GRID_REBUILD_INTERVAL_MS = 300;

/** Minimum gap between grid rebuilds even when the mesh count changed. A
 * moving player churns wildlife and pickups constantly; without this floor a
 * full-scene rebuild runs every frame while driving. New meshes are still
 * tested: the pick predicate falls back to full admission for meshes the
 * cached set does not know yet. */
const GRID_REBUILD_FLOOR_MS = 250;

/** World-space displacement that reclassifies a cached mesh as dynamic. */
const DYNAMIC_MESH_MOVE_EPSILON = 0.25;

/** Max cells one mesh footprint may span on an axis before always-test. */
const GRID_MAX_FOOTPRINT_CELLS = 20;

/** Pack two grid cell indices into a single numeric key. */
function packCellKey(ix: number, iz: number): number {
  return ((ix + GRID_KEY_OFFSET) << GRID_KEY_X_SHIFT) | (iz + GRID_KEY_OFFSET);
}

// ─── Implementation ──────────────────────────────────────────────────────────

/**
 * Concrete implementation of IOcclusionResolver with predictive cone raycasting.
 *
 * Scratch objects are pre-allocated in the constructor and reused every frame
 * to avoid per-frame heap allocations, following the zero-allocation pattern
 * used throughout the camera system.
 *
 * Usage:
 *   const resolver = new BabylonOcclusionResolver(scene, [playerMesh, skybox]);
 *   // each frame:
 *   const safePos = resolver.resolve(followTarget, desiredPos, profile, dt);
 */
export class BabylonOcclusionResolver implements IOcclusionResolver {
  private readonly _scene: Scene;
  private readonly _excludedMeshes: AbstractMesh[];

  // ─── Scratch objects (pre-allocated, reused every frame) ─────────────────

  /** Primary ray direction (followTarget → desiredPosition). */
  private readonly _scratchPrimaryDir = new Vector3();

  /** The output result vector returned each frame. */
  private readonly _scratchResult = new Vector3();

  /** Scratch for feeler ray direction rotation. */
  private readonly _scratchFeelerDir = new Vector3();

  /** Primary ray object — mutated in-place each frame. */
  private _primaryRay: Ray | null = null;

  /** Reverse containment probe (resolved camera → pivot), mutated in-place. */
  private _reverseRay: Ray | null = null;

  /** Scratch direction for the reverse containment probe. */
  private readonly _scratchReverseDir = new Vector3();

  /** Pre-allocated feeler rays (2 per pair: left + right). */
  private readonly _feelerRays: Ray[] = [];

  // ─── Pick-candidate grid (static scenery bucketed by XZ footprint) ────────

  /** Cell-key → meshes whose XZ footprint overlaps that cell. */
  private readonly _grid = new Map<number, AbstractMesh[]>();

  /** Meshes that moved since their last grid insertion; always tested. */
  private readonly _dynamicCandidates = new Set<AbstractMesh>();

  /** Last-known XZ footprints, used to detect moving meshes at rebuild time. */
  private readonly _gridFootprints = new WeakMap<AbstractMesh, [number, number, number, number]>();

  /**
   * Last-known full world AABB per static mesh. Used to cheaply spot a camera
   * that has ended up inside a large prop (mushroom cap, tree canopy) so the
   * containment probe only raycasts when it might actually matter.
   */
  private readonly _gridBoxes =
    new WeakMap<AbstractMesh, readonly [number, number, number, number, number, number]>();

  /** Meshes and their cell keys, so per-pick membership checks are O(cells). */
  private readonly _gridMembership = new WeakMap<AbstractMesh, number[]>();

  /** Cell keys crossed by the current pick's ray projection. */
  private readonly _rayCellKeys = new Set<number>();

  /**
   * Meshes that pass the static admission checks (not excluded, pickable,
   * not a grass/ground/terrain skip). The per-pick predicate is then a set
   * lookup instead of repeating parent-chain walks and name scans for every
   * mesh on every one of the up-to-2*pairs+1 rays per frame. Meshes spawned
   * after the last rebuild are absent here and fall back to full admission.
   */
  private _admissible: Set<AbstractMesh> = new Set();

  /** Lazily filled character classification, so the ignoreCharacters check
   * in the hot predicate is one WeakMap read instead of a regex parent walk. */
  private readonly _characterCache = new WeakMap<AbstractMesh, boolean>();

  /** When true (vertical/degenerate ray) the grid gate passes every mesh. */
  private _rayBypassGrid = false;

  private _gridSceneMeshCount = -1;
  private _gridRebuiltAt = -Infinity;
  private _gridEnabled = false;

  // ─── State ───────────────────────────────────────────────────────────────

  /** Current resolved distance from followTarget (smoothed). */
  private _currentDistance: number = -1;

  /** Whether the resolver has been initialised with a real frame. */
  private _initialised: boolean = false;

  /** Optional terrain height query used to find a floor intersection along the orbit ray. */
  private readonly _getGroundHeight: ((x: number, z: number) => number) | undefined;

  /**
   * @param scene - The Babylon.js scene used for raycasting.
   * @param excludedMeshes - Meshes to exclude from ray intersection tests
   *   (typically: player mesh, ground/terrain, skybox).
   * @param getGroundHeight - Optional terrain height query for floor collision.
   */
  constructor(
    scene: Scene,
    excludedMeshes: AbstractMesh[],
    getGroundHeight?: (x: number, z: number) => number,
  ) {
    this._scene = scene;
    this._excludedMeshes = excludedMeshes;
    this._getGroundHeight = getGroundHeight;

    // Pre-allocate feeler rays (MAX_FEELER_PAIRS * 2 rays).
    for (let i = 0; i < MAX_FEELER_PAIRS * 2; i++) {
      this._feelerRays.push(new Ray(new Vector3(), new Vector3(), 0));
    }
  }

  /**
   * True for an excluded mesh or any descendant of one. The player root is
   * excluded, but its visible body is a child mesh — with the pivot at
   * shoulder height the orbit ray starts inside that body and would
   * otherwise collapse the camera onto the player.
   */
  private _isExcluded(mesh: AbstractMesh): boolean {
    for (let node: Node | null = mesh; node; node = node.parent) {
      if (this._excludedMeshes.includes(node as AbstractMesh)) return true;
    }
    return false;
  }

  /**
   * Characters and creatures (remote players, NPCs, wildlife) never
   * push the camera in — GTA/RDR let the camera pass through peds.
   * Matches `metadata.isCharacter` or a known character root name on any
   * ancestor.
   */
  private _isCharacter(mesh: AbstractMesh): boolean {
    for (let node: Node | null = mesh; node; node = node.parent) {
      if ((node.metadata as { isCharacter?: boolean } | null)?.isCharacter === true) return true;
      if (CHARACTER_ROOT_PATTERN.test(node.name)) return true;
    }
    return false;
  }

  /**
   * Vehicles never push the camera in either, for two reasons. Feel: the
   * camera orbits wide around the moving vehicle, and parked traffic between
   * lens and rider would snap the camera in and out (GTA/RDR pass through
   * cars). Cost: a vehicle GLB is the heaviest pick target on the road, and
   * every steering sweep would otherwise triangle-scan it across all feeler
   * rays — the mounted vehicle's own boxes even contain the ray origin.
   * Matches a vehicleId on any ancestor or the vehicle root name.
   */
  private _isVehicle(mesh: AbstractMesh): boolean {
    for (let node: Node | null = mesh; node; node = node.parent) {
      if ((node.metadata as { vehicleId?: unknown } | null)?.vehicleId != null) return true;
      if (VEHICLE_ROOT_PATTERN.test(node.name)) return true;
    }
    return false;
  }

  /**
   * Resolve the safe camera position for this frame.
   *
   * Algorithm:
   *  1. If collision disabled, return desiredPosition unchanged.
   *  2. Cast primary ray from followTarget toward desiredPosition.
   *  3. If enablePredictiveAvoidance, cast secondary cone rays.
   *  4. If primary ray hits: snap camera to safe position (immediate fallback).
   *  5. If only secondary rays hit: ease camera forward (predictive pull-in).
   *  6. If no rays hit: ease camera back to desiredPosition (recovery).
   *  7. Enforce minDistanceFromPivot.
   */
  resolve(
    followTarget: Vector3,
    desiredPosition: Vector3,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3 {
    const col = profile.collision;

    // Early out: collision disabled — pass through unchanged.
    if (!col.enableCameraCollision) {
      this._scratchResult.copyFrom(desiredPosition);
      return this._scratchResult;
    }

    // ─── Compute primary ray ─────────────────────────────────────────────

    desiredPosition.subtractToRef(followTarget, this._scratchPrimaryDir);
    const desiredDistance = this._scratchPrimaryDir.length();

    if (desiredDistance < 1e-6) {
      this._scratchResult.copyFrom(desiredPosition);
      return this._scratchResult;
    }

    // Normalise direction in-place.
    this._scratchPrimaryDir.scaleInPlace(1 / desiredDistance);

    // Initialise current distance on first frame.
    if (!this._initialised || this._currentDistance < 0) {
      this._currentDistance = desiredDistance;
      this._initialised = true;
    }

    // Lazy-init or update primary ray.
    if (this._primaryRay === null) {
      this._primaryRay = new Ray(
        followTarget.clone(),
        this._scratchPrimaryDir.clone(),
        desiredDistance,
      );
    } else {
      this._primaryRay.origin.copyFrom(followTarget);
      this._primaryRay.direction.copyFrom(this._scratchPrimaryDir);
      this._primaryRay.length = desiredDistance;
    }

    // ─── Cast primary ray ────────────────────────────────────────────────

    // Performance: filter to only check meshes that are large enough to occlude
    // the camera. Skip grass, particles, small decorations, and excluded meshes.
    // The candidate grid narrows this further to meshes whose XZ footprint lies
    // under the ray's path; results are identical because the grid only ever
    // discards meshes the ray cannot reach.
    this._ensureGrid();
    this._computeRayCellKeys(this._primaryRay);

    const ignoreCharacters = col.ignoreCharacters;
    const meshFilter = (mesh: AbstractMesh) => {
      if (this._admissible.has(mesh)) {
        // Fast path: static admission was settled at grid rebuild time.
        if (typeof mesh.isEnabled === 'function' && !mesh.isEnabled()) return false;
        if (!mesh.isVisible || !mesh.isPickable) return false;
        if (ignoreCharacters) {
          let isChar = this._characterCache.get(mesh);
          if (isChar === undefined) {
            isChar = this._isCharacter(mesh);
            this._characterCache.set(mesh, isChar);
          }
          if (isChar) return false;
        }
        return this._mayIntersectRay(mesh);
      }
      // Mesh spawned since the last rebuild: run full admission so a
      // brand-new wall still occludes immediately.
      if (this._isExcluded(mesh)) return false;
      if (this._isVehicle(mesh)) return false;
      if (ignoreCharacters && this._isCharacter(mesh)) return false;
      if (typeof mesh.isEnabled === 'function' && !mesh.isEnabled()) return false;
      if (!mesh.isVisible || !mesh.isPickable) return false;
      if (!this._mayIntersectRay(mesh)) return false;
      const name = mesh.name.toLowerCase();
      if (name.includes('grass') || name.includes('ground') || name.includes('terrain')) return false;
      return true;
    };

    const primaryPick = this._scene.pickWithRay(this._primaryRay, meshFilter);
    const primaryHit =
      primaryPick?.hit === true &&
      primaryPick.pickedPoint !== null &&
      primaryPick.pickedPoint !== undefined;

    let primaryHitDistance = desiredDistance;
    if (primaryHit && primaryPick!.distance !== undefined) {
      primaryHitDistance = primaryPick!.distance - col.cameraCollisionRadius;
    }

    // ─── Cast secondary (feeler) rays ────────────────────────────────────

    let feelerHitDistance = desiredDistance;
    let feelerDetected = false;

    // Predictive feeler rays (cone pattern) for lookahead occlusion detection.
    // The pair count is capped below so malformed/debug profiles cannot
    // exceed pre-allocated rays. Skipped entirely when the primary ray
    // already hit: the camera is snapped to the wall this frame, so
    // predictive pull-in has nothing to add and the sweeps stay off the
    // budget while hugging geometry.
    if (!primaryHit && col.enablePredictiveAvoidance && col.feelerPairs > 0) {
      const pairsToUse = Math.min(col.feelerPairs, MAX_FEELER_PAIRS);
      const yawOffsetRad = col.feelerYawOffset * DEG_TO_RAD;

      for (let i = 0; i < pairsToUse; i++) {
        // Distribute feeler angles evenly within the cone.
        const fraction = pairsToUse === 1 ? 1 : (i + 1) / pairsToUse;
        const angle = yawOffsetRad * fraction;

        // Left feeler (negative yaw rotation).
        const leftIdx = i * 2;
        this._rotateDirectionAroundUp(
          this._scratchPrimaryDir,
          -angle,
          this._feelerRays[leftIdx],
          followTarget,
          desiredDistance,
        );

        this._computeRayCellKeys(this._feelerRays[leftIdx]);
        const leftPick = this._scene.pickWithRay(this._feelerRays[leftIdx], meshFilter);
        if (
          leftPick?.hit === true &&
          leftPick.pickedPoint !== null &&
          leftPick.pickedPoint !== undefined
        ) {
          feelerDetected = true;
          const dist = leftPick.distance - col.feelerProbeRadius;
          if (dist < feelerHitDistance) {
            feelerHitDistance = dist;
          }
        }

        // Right feeler (positive yaw rotation).
        const rightIdx = i * 2 + 1;
        this._rotateDirectionAroundUp(
          this._scratchPrimaryDir,
          angle,
          this._feelerRays[rightIdx],
          followTarget,
          desiredDistance,
        );

        this._computeRayCellKeys(this._feelerRays[rightIdx]);
        const rightPick = this._scene.pickWithRay(this._feelerRays[rightIdx], meshFilter);
        if (
          rightPick?.hit === true &&
          rightPick.pickedPoint !== null &&
          rightPick.pickedPoint !== undefined
        ) {
          feelerDetected = true;
          const dist = rightPick.distance - col.feelerProbeRadius;
          if (dist < feelerHitDistance) {
            feelerHitDistance = dist;
          }
        }
      }
    }

    // ─── Determine target distance ───────────────────────────────────────

    // Terrain is excluded from the scene mesh filter, so use the supplied
    // world-space height query to find the first floor intersection along
    // this same orbit ray. The resulting distance is a maximum, not a mode
    // switch: the camera remains on the ray and eases inward toward it.
    const groundDistance = this._getGroundLimitedDistance(
      followTarget,
      this._scratchPrimaryDir,
      desiredDistance,
    );

    let targetDistance: number;

    if (primaryHit) {
      // Immediate fallback: snap to safe distance (Req 11.5, 12.1).
      targetDistance = Math.max(primaryHitDistance, col.minDistanceFromPivot);
      // Snap immediately — compression speed is very fast for primary hits.
      this._currentDistance = targetDistance;
    } else if (feelerDetected) {
      // Predictive pull-in: ease toward feeler hit distance (Req 11.2, 12.1).
      targetDistance = Math.max(feelerHitDistance, col.minDistanceFromPivot);
      // Use compression speed (faster than recovery) for pull-in.
      const pullInFactor = 1 - Math.exp(-col.collisionCompressionSpeed * deltaTime);
      this._currentDistance = this._currentDistance + (targetDistance - this._currentDistance) * pullInFactor;
    } else {
      // No wall obstruction: recover toward the requested distance.
      targetDistance = desiredDistance;
      const recoveryFactor = 1 - Math.exp(-col.collisionRecoverySpeed * deltaTime);
      this._currentDistance = this._currentDistance + (targetDistance - this._currentDistance) * recoveryFactor;
    }

    // A floor intersection should compress smoothly even when there was no
    // mesh hit. This is what lets the camera follow the upward pan inward
    // instead of freezing at the floor clamp.
    if (groundDistance < targetDistance) {
      targetDistance = Math.max(groundDistance, col.minDistanceFromPivot);
      const pullInFactor = 1 - Math.exp(-col.collisionCompressionSpeed * deltaTime);
      this._currentDistance = this._currentDistance +
        (targetDistance - this._currentDistance) * pullInFactor;
    }

    // ─── Enforce minimum distance (Req 12.3) ─────────────────────────────

    if (this._currentDistance < col.minDistanceFromPivot) {
      this._currentDistance = col.minDistanceFromPivot;
    }

    // Don't exceed desired distance (camera shouldn't go further than intended).
    if (this._currentDistance > desiredDistance) {
      this._currentDistance = desiredDistance;
    }

    // ─── Compute final position ──────────────────────────────────────────

    // result = followTarget + primaryDir * currentDistance
    this._scratchPrimaryDir.scaleToRef(this._currentDistance, this._scratchResult);
    this._scratchResult.addInPlace(followTarget);

    // ─── Containment probe ───────────────────────────────────────────────
    // The pivot-to-camera ray only proves that segment is clear; the endpoint
    // can still sit inside a large prop when the ray slips underneath it (a
    // giant mushroom cap, a tree canopy) and the camera lands in the volume.
    // Spot that cheaply from the cached AABB, then raycast back toward the
    // pivot to find the exit surface and pull in front of it.
    if (this._findContainingMesh(this._scratchResult) !== null) {
      followTarget.subtractToRef(this._scratchResult, this._scratchReverseDir);
      const reverseLength = this._scratchReverseDir.length();
      if (reverseLength > 1e-4) {
        this._scratchReverseDir.scaleInPlace(1 / reverseLength);
        if (this._reverseRay === null) {
          this._reverseRay = new Ray(
            this._scratchResult.clone(),
            this._scratchReverseDir.clone(),
            reverseLength,
          );
        } else {
          this._reverseRay.origin.copyFrom(this._scratchResult);
          this._reverseRay.direction.copyFrom(this._scratchReverseDir);
          this._reverseRay.length = reverseLength;
        }
        this._computeRayCellKeys(this._reverseRay);
        const backPick = this._scene.pickWithRay(this._reverseRay, meshFilter);
        if (backPick?.hit === true && backPick.distance !== undefined) {
          const safeDistance = Math.max(
            this._currentDistance - backPick.distance - col.cameraCollisionRadius,
            col.minDistanceFromPivot,
          );
          if (safeDistance < this._currentDistance) {
            this._currentDistance = safeDistance;
            this._scratchPrimaryDir.scaleToRef(this._currentDistance, this._scratchResult);
            this._scratchResult.addInPlace(followTarget);
          }
        }
      }
    }

    return this._scratchResult;
  }

  /**
   * Return a static mesh whose cached world AABB contains `point`, or null.
   * Membership is resolved through the same spatial grid the picks use, so a
   * camera far from any scenery costs one cell lookup instead of a full scan.
   */
  private _findContainingMesh(point: Vector3): AbstractMesh | null {
    if (!this._gridEnabled) return null;
    const ix = Math.floor(point.x / GRID_CELL_SIZE);
    const iz = Math.floor(point.z / GRID_CELL_SIZE);
    if (Math.abs(ix) > GRID_KEY_OFFSET || Math.abs(iz) > GRID_KEY_OFFSET) return null;
    const bucket = this._grid.get(packCellKey(ix, iz));
    if (!bucket) return null;
    for (const mesh of bucket) {
      const box = this._gridBoxes.get(mesh);
      if (!box) continue;
      if (point.x < box[0] || point.x > box[3]) continue;
      if (point.y < box[1] || point.y > box[4]) continue;
      if (point.z < box[2] || point.z > box[5]) continue;
      if (typeof mesh.isEnabled === 'function' && !mesh.isEnabled()) continue;
      if (!mesh.isVisible || !mesh.isPickable) continue;
      return mesh;
    }
    return null;
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────

  /**
   * Rebuild the static-scenery candidate grid when needed. The grid is skipped
   * entirely for test mocks and engine variants without a live `scene.meshes`
   * array, in which case the predicate falls back to testing every mesh.
   */
  private _ensureGrid(): void {
    const meshes = (this._scene as unknown as { meshes?: AbstractMesh[] }).meshes;
    if (!Array.isArray(meshes)) {
      this._gridEnabled = false;
      return;
    }
    this._gridEnabled = true;
    const now = performance.now();
    if (meshes.length === this._gridSceneMeshCount &&
        now - this._gridRebuiltAt < GRID_REBUILD_INTERVAL_MS) {
      return;
    }
    // Floor on count-change rebuilds: population churn must not trigger a
    // full-scene pass per frame. Unknown new meshes are still picked via the
    // predicate's full-admission fallback.
    if (this._gridSceneMeshCount >= 0 &&
        now - this._gridRebuiltAt < GRID_REBUILD_FLOOR_MS) {
      return;
    }
    this._rebuildGrid(meshes, now);
  }

  private _rebuildGrid(meshes: readonly AbstractMesh[], now: number): void {
    this._grid.clear();
    // Dynamic classification persists across rebuilds: a mesh that moved once
    // stays always-tested, otherwise a moving mesh alternates between being
    // tested and being gated on a stale footprint every rebuild cycle.
    this._gridSceneMeshCount = meshes.length;
    this._gridRebuiltAt = now;
    this._admissible = new Set();
    const cell = GRID_CELL_SIZE;
    const live = new Set(meshes);

    for (const mesh of meshes) {
      if (this._isExcluded(mesh)) { this._gridMembership.delete(mesh); continue; }
      if (!mesh.isPickable) { this._gridMembership.delete(mesh); continue; }
      if (this._isVehicle(mesh)) { this._gridMembership.delete(mesh); continue; }

      // Static admission, decided once here instead of per mesh per pick:
      // the old predicate re-ran parent walks and three name scans for every
      // mesh on every ray, which dominated the frame budget while driving.
      const name = mesh.name.toLowerCase();
      if (name.includes('grass') || name.includes('ground') || name.includes('terrain')) {
        this._gridMembership.delete(mesh);
        continue;
      }
      this._admissible.add(mesh);
      this._gridMembership.delete(mesh);

      let minWorldX = 0;
      let minWorldY = 0;
      let minWorldZ = 0;
      let maxWorldX = 0;
      let maxWorldY = 0;
      let maxWorldZ = 0;
      try {
        const boundingInfo = mesh.getBoundingInfo();
        boundingInfo.update(mesh.getWorldMatrix());
        const min = boundingInfo.boundingBox.minimumWorld;
        const max = boundingInfo.boundingBox.maximumWorld;
        minWorldX = min.x; maxWorldX = max.x;
        minWorldY = min.y; maxWorldY = max.y;
        minWorldZ = min.z; maxWorldZ = max.z;
      } catch {
        this._dynamicCandidates.add(mesh);
        continue;
      }
      if (!Number.isFinite(minWorldX) || !Number.isFinite(maxWorldX) ||
          !Number.isFinite(minWorldY) || !Number.isFinite(maxWorldY) ||
          !Number.isFinite(minWorldZ) || !Number.isFinite(maxWorldZ) ||
          maxWorldX < minWorldX || maxWorldY < minWorldY || maxWorldZ < minWorldZ) {
        this._dynamicCandidates.add(mesh);
        continue;
      }

      this._gridBoxes.set(mesh, [minWorldX, minWorldY, minWorldZ, maxWorldX, maxWorldY, maxWorldZ]);

      const footprint = this._gridFootprints.get(mesh);
      const moved = footprint !== undefined && (
        Math.abs(footprint[0] - minWorldX) > DYNAMIC_MESH_MOVE_EPSILON ||
        Math.abs(footprint[1] - maxWorldX) > DYNAMIC_MESH_MOVE_EPSILON ||
        Math.abs(footprint[2] - minWorldZ) > DYNAMIC_MESH_MOVE_EPSILON ||
        Math.abs(footprint[3] - maxWorldZ) > DYNAMIC_MESH_MOVE_EPSILON
      );
      if (moved) {
        this._gridFootprints.delete(mesh);
        this._dynamicCandidates.add(mesh);
        continue;
      }

      const keys: number[] = [];
      const ixMin = Math.floor(minWorldX / cell);
      const ixMax = Math.floor(maxWorldX / cell);
      const izMin = Math.floor(minWorldZ / cell);
      const izMax = Math.floor(maxWorldZ / cell);
      // Huge footprints (skybox, grass fields, line/particle meshes) would
      // explode the grid and always match anyway — always test them instead.
      if (ixMax - ixMin > GRID_MAX_FOOTPRINT_CELLS || izMax - izMin > GRID_MAX_FOOTPRINT_CELLS ||
          Math.abs(ixMin) > GRID_KEY_OFFSET || Math.abs(ixMax) > GRID_KEY_OFFSET ||
          Math.abs(izMin) > GRID_KEY_OFFSET || Math.abs(izMax) > GRID_KEY_OFFSET) {
        this._dynamicCandidates.add(mesh);
        continue;
      }
      for (let ix = ixMin; ix <= ixMax; ix++) {
        for (let iz = izMin; iz <= izMax; iz++) {
          const key = packCellKey(ix, iz);
          let bucket = this._grid.get(key);
          if (!bucket) { bucket = []; this._grid.set(key, bucket); }
          bucket.push(mesh);
          keys.push(key);
        }
      }
      if (keys.length === 0) {
        this._dynamicCandidates.add(mesh);
        continue;
      }
      this._gridFootprints.set(mesh, [minWorldX, maxWorldX, minWorldZ, maxWorldZ]);
      this._gridMembership.set(mesh, keys);
    }
    for (const mesh of this._dynamicCandidates) {
      if (!live.has(mesh) || mesh.isDisposed()) this._dynamicCandidates.delete(mesh);
    }
  }

  /**
   * Conservative per-ray candidate gate: a static mesh is only tested when its
   * footprint cell lies under the ray's XZ path. Dynamic and unclassified
   * meshes always pass. Returns true whenever the grid is unavailable.
   */
  private _mayIntersectRay(mesh: AbstractMesh): boolean {
    if (!this._gridEnabled || this._rayBypassGrid) return true;
    if (this._dynamicCandidates.has(mesh)) return true;
    const keys = this._gridMembership.get(mesh);
    if (!keys) return true;
    for (const key of keys) {
      if (this._rayCellKeys.has(key)) return true;
    }
    return false;
  }

  /**
   * Fill `_rayCellKeys` with every grid cell the ray's XZ projection crosses
   * (Amanatides–Woo 2D traversal). Vertical rays bypass the grid for that pick.
   */
  private _computeRayCellKeys(ray: Ray): void {
    this._rayCellKeys.clear();
    this._rayBypassGrid = false;
    const dx = ray.direction.x;
    const dz = ray.direction.z;
    const length = ray.length;
    if (!Number.isFinite(dx) || !Number.isFinite(dz) || length <= 0) {
      this._rayBypassGrid = true;
      return;
    }
    if (Math.abs(dx) < 1e-8 && Math.abs(dz) < 1e-8) {
      this._rayBypassGrid = true;
      return;
    }
    const cell = GRID_CELL_SIZE;
    const ox = ray.origin.x;
    const oz = ray.origin.z;
    let ix = Math.floor(ox / cell);
    let iz = Math.floor(oz / cell);
    if (Math.abs(ix) > GRID_KEY_OFFSET || Math.abs(iz) > GRID_KEY_OFFSET) {
      this._rayBypassGrid = true;
      return;
    }
    const endX = Math.floor((ox + dx * length) / cell);
    const endZ = Math.floor((oz + dz * length) / cell);
    const stepX = dx > 0 ? 1 : -1;
    const stepZ = dz > 0 ? 1 : -1;
    const rayDx = dx * length;
    const rayDz = dz * length;
    const tDeltaX = rayDx !== 0 ? Math.abs(cell / rayDx) : Infinity;
    const tDeltaZ = rayDz !== 0 ? Math.abs(cell / rayDz) : Infinity;
    let tMaxX = rayDx > 0
      ? ((ix + 1) * cell - ox) / rayDx
      : rayDx < 0 ? ((ix * cell) - ox) / rayDx : Infinity;
    let tMaxZ = rayDz > 0
      ? ((iz + 1) * cell - oz) / rayDz
      : rayDz < 0 ? ((iz * cell) - oz) / rayDz : Infinity;
    let t = 0;
    let guard = 0;
    while (t <= 1) {
      this._rayCellKeys.add(packCellKey(ix, iz));
      if (ix === endX && iz === endZ) break;
      if (tMaxX < tMaxZ) { t = tMaxX; tMaxX += tDeltaX; ix += stepX; }
      else { t = tMaxZ; tMaxZ += tDeltaZ; iz += stepZ; }
      if (++guard > 256 || Math.abs(ix) > GRID_KEY_OFFSET || Math.abs(iz) > GRID_KEY_OFFSET) break;
    }
  }

  /**
   * Return the maximum distance along an orbit ray that stays above the
   * terrain. The camera's distance state can then ease toward this value,
   * making the requested orbit distance a maximum when looking toward the
   * floor rather than freezing at a clamped endpoint.
   */
  private _getGroundLimitedDistance(
    followTarget: Vector3,
    direction: Vector3,
    desiredDistance: number,
  ): number {
    if (!this._getGroundHeight || desiredDistance <= 0) {
      return desiredDistance;
    }

    const clearance = 0.5;
    const groundAtPivot = this._getGroundHeight(followTarget.x, followTarget.z) + clearance;
    if (followTarget.y <= groundAtPivot) {
      return 0;
    }

    const clearanceAt = (distance: number): number => {
      const x = followTarget.x + direction.x * distance;
      const z = followTarget.z + direction.z * distance;
      const y = followTarget.y + direction.y * distance;
      return y - (this._getGroundHeight!(x, z) + clearance);
    };

    // Fast path: the requested orbit endpoint is already above the terrain.
    if (clearanceAt(desiredDistance) >= 0) {
      return desiredDistance;
    }

    // Locate the first crossing, then refine it. Sampling along the ray also
    // works for the procedural terrain's non-flat height field.
    let safeDistance = 0;
    let blockedDistance = desiredDistance;
    const sampleCount = 8;
    for (let i = 1; i <= sampleCount; i++) {
      const sampleDistance = desiredDistance * (i / sampleCount);
      if (clearanceAt(sampleDistance) < 0) {
        blockedDistance = sampleDistance;
        break;
      }
      safeDistance = sampleDistance;
    }

    for (let i = 0; i < 6; i++) {
      const midpoint = (safeDistance + blockedDistance) * 0.5;
      if (clearanceAt(midpoint) >= 0) {
        safeDistance = midpoint;
      } else {
        blockedDistance = midpoint;
      }
    }

    return safeDistance;
  }

  /**
   * Rotate a direction vector around the Y (up) axis by the given angle,
   * and write the result into the provided Ray's direction. Also sets the
   * ray's origin and length.
   *
   * Uses Rodrigues' rotation formula simplified for rotation around Y axis:
   *   rotated.x = dir.x * cos(angle) + dir.z * sin(angle)
   *   rotated.y = dir.y
   *   rotated.z = -dir.x * sin(angle) + dir.z * cos(angle)
   */
  private _rotateDirectionAroundUp(
    direction: Vector3,
    angle: number,
    ray: Ray,
    origin: Vector3,
    length: number,
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    this._scratchFeelerDir.x = direction.x * cos + direction.z * sin;
    this._scratchFeelerDir.y = direction.y;
    this._scratchFeelerDir.z = -direction.x * sin + direction.z * cos;

    // Write into the pre-allocated ray.
    ray.origin.copyFrom(origin);
    ray.direction.copyFrom(this._scratchFeelerDir);
    ray.length = length;
  }
}
