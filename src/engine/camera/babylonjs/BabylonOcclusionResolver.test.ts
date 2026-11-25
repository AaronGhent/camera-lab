/**
 * Unit tests for BabylonOcclusionResolver.
 *
 * Validates Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 12.1, 12.2, 12.3
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonOcclusionResolver } from './BabylonOcclusionResolver';
import { DEFAULT_PROFILES, type SettingsProfile } from '../core/SettingsProfile';
import type { Scene, AbstractMesh } from '@babylonjs/core';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal Scene mock with a controllable pickWithRay. */
function makeScene(pickResult: { hit: boolean; pickedPoint: Vector3 | null; distance?: number }): Scene {
  return {
    pickWithRay: vi.fn().mockReturnValue(pickResult),
  } as unknown as Scene;
}

/**
 * Build a scene mock whose pickWithRay returns different results per call.
 * The `results` array is consumed in order; once exhausted, returns no-hit.
 */
function makeSequentialScene(
  results: Array<{ hit: boolean; pickedPoint: Vector3 | null; distance?: number }>,
): Scene {
  let callIndex = 0;
  return {
    pickWithRay: vi.fn().mockImplementation(() => {
      if (callIndex < results.length) {
        return results[callIndex++];
      }
      return { hit: false, pickedPoint: null };
    }),
  } as unknown as Scene;
}

/**
 * Build a scene mock where the primary ray (first call) returns one result
 * and all feeler rays return another result.
 */
function makePrimaryAndFeelerScene(
  primaryResult: { hit: boolean; pickedPoint: Vector3 | null; distance?: number },
  feelerResult: { hit: boolean; pickedPoint: Vector3 | null; distance?: number },
): Scene {
  let callCount = 0;
  return {
    pickWithRay: vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return primaryResult;
      }
      return feelerResult;
    }),
  } as unknown as Scene;
}

/** Create a profile with custom collision settings based on exploration defaults. */
function makeProfile(collisionOverrides: Partial<SettingsProfile['collision']> = {}): SettingsProfile {
  const base = DEFAULT_PROFILES.exploration;
  return {
    ...base,
    collision: {
      ...base.collision,
      ...collisionOverrides,
    },
  };
}

const FOLLOW_TARGET = new Vector3(0, 1, 0);
const DESIRED_POS = new Vector3(0, 1, -10); // 10 units behind on Z axis
const DT = 0.016; // ~60fps frame time

// ---------------------------------------------------------------------------
// Cone ray pattern generation — Requirement 11.1
// ---------------------------------------------------------------------------

describe('cone ray pattern generation', () => {
  it('casts 1 primary + 2*feelerPairs secondary rays when predictive avoidance is enabled', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
    });

    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    // 1 primary + 2 pairs * 2 rays = 5 total calls
    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(5);
  });

  it('casts only 1 primary ray when predictive avoidance is disabled', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
    });

    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
  });

  it('casts 1 primary + 2*3 = 7 rays when feelerPairs is 3', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 3,
    });

    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(7);
  });

  it('skips feeler rays when the primary ray already hit', () => {
    const scene = makeScene({ hit: true, pickedPoint: FOLLOW_TARGET.clone(), distance: 3 });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
    });

    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    // The primary hit snaps the camera to the wall this frame; predictive
    // pull-in has nothing to add, so only the primary ray is cast.
    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(1);
  });

  it('skips all raycasting when collision is disabled', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: false,
    });

    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(0);
    // Should return desired position unchanged
    expect(result.x).toBeCloseTo(DESIRED_POS.x, 5);
    expect(result.y).toBeCloseTo(DESIRED_POS.y, 5);
    expect(result.z).toBeCloseTo(DESIRED_POS.z, 5);
  });
});

// ---------------------------------------------------------------------------
// Predictive pull-in before primary ray obstruction — Requirements 11.2, 12.1
// ---------------------------------------------------------------------------

describe('predictive pull-in (feeler rays hit, primary misses)', () => {
  it('camera eases forward when only secondary rays hit', () => {
    // Primary misses, feelers hit at distance 5 (closer than desired 10)
    const scene = makePrimaryAndFeelerScene(
      { hit: false, pickedPoint: null },
      { hit: true, pickedPoint: new Vector3(0, 1, -5), distance: 5 },
    );
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      collisionCompressionSpeed: 12.0,
    });

    // First frame initialises at desired distance
    const result1 = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist1 = Vector3.Distance(FOLLOW_TARGET, result1);

    // Second frame should start pulling in
    const result2 = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist2 = Vector3.Distance(FOLLOW_TARGET, result2);

    // Distance should decrease (camera moves closer to follow target)
    expect(dist2).toBeLessThan(dist1);
  });

  it('camera distance decreases over multiple frames with feeler hits', () => {
    const scene = makePrimaryAndFeelerScene(
      { hit: false, pickedPoint: null },
      { hit: true, pickedPoint: new Vector3(0, 1, -5), distance: 5 },
    );
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      collisionCompressionSpeed: 12.0,
    });

    // Initialise
    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);

    // Collect distances over several frames
    const distances: number[] = [];
    for (let i = 0; i < 5; i++) {
      const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
      distances.push(Vector3.Distance(FOLLOW_TARGET, result));
    }

    // Each frame should be closer (monotonically decreasing)
    for (let i = 1; i < distances.length; i++) {
      expect(distances[i]).toBeLessThanOrEqual(distances[i - 1]);
    }
  });

  it('pull-in uses compression speed (faster than recovery)', () => {
    const scene = makePrimaryAndFeelerScene(
      { hit: false, pickedPoint: null },
      { hit: true, pickedPoint: new Vector3(0, 1, -5), distance: 5 },
    );
    const resolver = new BabylonOcclusionResolver(scene, []);

    const fastProfile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      collisionCompressionSpeed: 20.0, // Very fast compression
    });

    // Initialise
    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, fastProfile, DT);

    // After a few frames with high compression speed, should converge quickly
    let result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, fastProfile, 0.1);
    result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, fastProfile, 0.1);
    result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, fastProfile, 0.1);

    const dist = Vector3.Distance(FOLLOW_TARGET, result);
    const targetDist = 5 - 0.15; // feeler distance minus probe radius

    // Should be close to target distance after several frames with fast speed
    expect(dist).toBeLessThan(10); // Definitely pulled in from desired 10
    expect(dist).toBeCloseTo(targetDist, 0); // Within ~1 unit of target
  });
});

// ---------------------------------------------------------------------------
// Smooth restoration when rays clear — Requirements 11.4, 12.2
// ---------------------------------------------------------------------------

describe('smooth restoration when rays clear', () => {
  it('camera eases back to desired distance when no rays hit after being pulled in', () => {
    // Phase 1: feelers hit to pull camera in
    const feelerHitScene = makePrimaryAndFeelerScene(
      { hit: false, pickedPoint: null },
      { hit: true, pickedPoint: new Vector3(0, 1, -5), distance: 5 },
    );
    const resolver = new BabylonOcclusionResolver(feelerHitScene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      collisionCompressionSpeed: 12.0,
      collisionRecoverySpeed: 4.0,
    });

    // Pull camera in over several frames
    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    for (let i = 0; i < 10; i++) {
      resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    }

    const pulledInResult = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const pulledInDist = Vector3.Distance(FOLLOW_TARGET, pulledInResult);
    expect(pulledInDist).toBeLessThan(10); // Confirm we're pulled in

    // Phase 2: clear all hits — switch to a no-hit scene
    // We need to change the mock behavior. Since we can't swap scenes on the resolver,
    // we'll create a new resolver that starts at the pulled-in distance.
    // Instead, let's use a mutable approach:
    const clearScene = makeScene({ hit: false, pickedPoint: null });
    const resolver2 = new BabylonOcclusionResolver(clearScene, []);

    // Initialise at a pulled-in distance by using a primary hit first
    const initProfile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      collisionRecoverySpeed: 4.0,
    });

    // Use a close desired position to initialise at a short distance
    const closeDesired = new Vector3(0, 1, -5);
    resolver2.resolve(FOLLOW_TARGET, closeDesired, initProfile, DT);

    // Now resolve with the full desired distance — should ease back
    const frame1 = resolver2.resolve(FOLLOW_TARGET, DESIRED_POS, initProfile, 0.1);
    const dist1 = Vector3.Distance(FOLLOW_TARGET, frame1);

    const frame2 = resolver2.resolve(FOLLOW_TARGET, DESIRED_POS, initProfile, 0.1);
    const dist2 = Vector3.Distance(FOLLOW_TARGET, frame2);

    const frame3 = resolver2.resolve(FOLLOW_TARGET, DESIRED_POS, initProfile, 0.1);
    const dist3 = Vector3.Distance(FOLLOW_TARGET, frame3);

    // Distance should increase over frames (easing back)
    expect(dist2).toBeGreaterThan(dist1);
    expect(dist3).toBeGreaterThan(dist2);
  });

  it('does not snap immediately to desired distance (smooth recovery)', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      collisionRecoverySpeed: 4.0,
    });

    // Initialise at a close distance
    const closeDesired = new Vector3(0, 1, -3);
    resolver.resolve(FOLLOW_TARGET, closeDesired, profile, DT);

    // Now request a much farther distance with a small dt
    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist = Vector3.Distance(FOLLOW_TARGET, result);

    // Should not have jumped all the way to 10
    expect(dist).toBeLessThan(10);
    expect(dist).toBeGreaterThan(3); // But should have started moving
  });

  it('eventually converges to desired distance after enough frames', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      collisionRecoverySpeed: 4.0,
    });

    // Initialise at a close distance
    const closeDesired = new Vector3(0, 1, -3);
    resolver.resolve(FOLLOW_TARGET, closeDesired, profile, DT);

    // Run many frames with large dt to converge
    let result: Vector3 = new Vector3();
    for (let i = 0; i < 30; i++) {
      result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, 0.1);
    }

    const dist = Vector3.Distance(FOLLOW_TARGET, result);
    // Should be very close to desired distance (10)
    expect(dist).toBeCloseTo(10, 0);
  });
});

// ---------------------------------------------------------------------------
// Minimum distance enforcement — Requirement 12.3
// ---------------------------------------------------------------------------

describe('minimum distance enforcement', () => {
  it('camera distance never goes below minDistanceFromPivot', () => {
    // Primary ray hits very close to follow target
    const scene = makeScene({
      hit: true,
      pickedPoint: new Vector3(0, 1, -0.2),
      distance: 0.2,
    });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      minDistanceFromPivot: 1.5,
      cameraCollisionRadius: 0.3,
    });

    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist = Vector3.Distance(FOLLOW_TARGET, result);

    expect(dist).toBeGreaterThanOrEqual(1.5);
  });

  it('enforces minimum distance even with feeler-based pull-in', () => {
    // Feelers hit very close
    const scene = makePrimaryAndFeelerScene(
      { hit: false, pickedPoint: null },
      { hit: true, pickedPoint: new Vector3(0, 1, -0.3), distance: 0.3 },
    );
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: true,
      feelerPairs: 2,
      feelerProbeRadius: 0.15,
      minDistanceFromPivot: 2.0,
      collisionCompressionSpeed: 100.0, // Very fast to converge quickly
    });

    // Run several frames to let compression converge
    let result: Vector3 = new Vector3();
    for (let i = 0; i < 20; i++) {
      result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, 0.1);
    }

    const dist = Vector3.Distance(FOLLOW_TARGET, result);
    expect(dist).toBeGreaterThanOrEqual(2.0);
  });

  it('uses minDistanceFromPivot as floor even when hit distance minus radius is negative', () => {
    // Hit at distance 0.1, minus collision radius 0.3 = negative
    const scene = makeScene({
      hit: true,
      pickedPoint: new Vector3(0, 1, -0.1),
      distance: 0.1,
    });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      minDistanceFromPivot: 0.5,
      cameraCollisionRadius: 0.3,
    });

    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist = Vector3.Distance(FOLLOW_TARGET, result);

    expect(dist).toBeGreaterThanOrEqual(0.5);
  });

  it('does not exceed desired distance (camera stays at or closer than intended)', () => {
    const scene = makeScene({ hit: false, pickedPoint: null });
    const resolver = new BabylonOcclusionResolver(scene, []);

    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      minDistanceFromPivot: 0.5,
    });

    // Resolve multiple frames — distance should never exceed desired
    for (let i = 0; i < 10; i++) {
      const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, 0.1);
      const dist = Vector3.Distance(FOLLOW_TARGET, result);
      expect(dist).toBeLessThanOrEqual(10 + 0.001); // Small epsilon for floating point
    }
  });
});

// ---------------------------------------------------------------------------
// Embedded-camera containment probe — camera inside a large prop
// ---------------------------------------------------------------------------

describe('containment probe (camera embedded in a large prop)', () => {
  /** Build a pickable static mesh with the given world AABB. */
  function makeBoxMesh(
    name: string,
    min: [number, number, number],
    max: [number, number, number],
  ): AbstractMesh {
    const minimumWorld = new Vector3(...min);
    const maximumWorld = new Vector3(...max);
    return {
      name,
      parent: null,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
      getWorldMatrix: () => ({}),
      getBoundingInfo: () => ({
        update: () => {},
        boundingBox: { minimumWorld, maximumWorld },
      }),
    } as unknown as AbstractMesh;
  }

  it('pulls the camera in front of the prop instead of leaving it inside', () => {
    // Camera ends at (0, 1, -10); a giant mushroom volume encloses that point.
    const mushroom = makeBoxMesh('giantMushroom_10', [-5, -5, -15], [5, 5, -5]);
    let call = 0;
    const scene = {
      meshes: [mushroom],
      pickWithRay: vi.fn().mockImplementation(() => {
        call++;
        // First call is the pivot-to-camera primary ray: clear, because the
        // ray slips under the cap. Second call is the containment probe,
        // which finds the exit surface 2 units from the camera.
        if (call === 1) return { hit: false, pickedPoint: null };
        return { hit: true, pickedPoint: new Vector3(0, 1, -8), distance: 2 };
      }),
    } as unknown as Scene;

    const resolver = new BabylonOcclusionResolver(scene, []);
    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
      cameraCollisionRadius: 0.3,
      minDistanceFromPivot: 0.5,
    });

    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    const dist = Vector3.Distance(FOLLOW_TARGET, result);

    // 10 requested - 2 to the exit surface - 0.3 radius = 7.7.
    expect(dist).toBeCloseTo(7.7, 1);
    expect((scene.pickWithRay as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
  });

  it('leaves the camera alone when the prop contains no actual surface', () => {
    // Cheap AABB says "inside" but the confirmation ray misses (e.g. a huge
    // rotated canopy whose AABB over-approximates the geometry).
    const canopy = makeBoxMesh('treeCanopy', [-5, -5, -15], [5, 5, -5]);
    const scene = {
      meshes: [canopy],
      pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    } as unknown as Scene;

    const resolver = new BabylonOcclusionResolver(scene, []);
    const profile = makeProfile({
      enableCameraCollision: true,
      enablePredictiveAvoidance: false,
    });

    const result = resolver.resolve(FOLLOW_TARGET, DESIRED_POS, profile, DT);
    expect(Vector3.Distance(FOLLOW_TARGET, result)).toBeCloseTo(10, 5);
  });
});

// ---------------------------------------------------------------------------
// Excluded hierarchy — the player's child body meshes never occlude
// ---------------------------------------------------------------------------

describe('excluded mesh hierarchy', () => {
  it('ignores descendants of an excluded root (player body under playerRoot)', () => {
    const root = { name: 'playerRoot', parent: null } as unknown as AbstractMesh;
    const body = {
      name: 'BaseHuman',
      parent: root,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;
    const wall = {
      name: 'wall',
      parent: null,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;

    const filters: Array<(m: AbstractMesh) => boolean> = [];
    const scene = {
      pickWithRay: vi.fn().mockImplementation((_ray, filter) => {
        filters.push(filter);
        return { hit: false, pickedPoint: null };
      }),
    } as unknown as Scene;
    const resolver = new BabylonOcclusionResolver(scene, [root]);
    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, makeProfile(), DT);

    expect(filters.length).toBeGreaterThan(0);
    const primary = filters[0];
    expect(primary(root)).toBe(false);
    expect(primary(body)).toBe(false);
    // Non-excluded meshes still reach the spatial/size checks (not rejected
    // by the exclusion list itself).
    expect((resolver as any)._isExcluded(wall)).toBe(false);
  });

  it('lets characters and creatures pass through when ignoreCharacters is on', () => {
    const dogRoot = { name: 'animal-dog-root', parent: null } as unknown as AbstractMesh;
    const dogBody = { name: 'body', parent: { name: 'animal-dog', parent: dogRoot } } as unknown as AbstractMesh;
    const tagged = { name: 'villager', parent: null, metadata: { isCharacter: true } } as unknown as AbstractMesh;
    const rock = { name: 'rock_03', parent: null } as unknown as AbstractMesh;
    const resolver = new BabylonOcclusionResolver(makeScene({ hit: false, pickedPoint: null }), []) as any;
    expect(resolver._isCharacter(dogBody)).toBe(true);
    expect(resolver._isCharacter(tagged)).toBe(true);
    expect(resolver._isCharacter(rock)).toBe(false);
  });

  it('never lets vehicles push the camera in (root name, child parent walk, metadata tag)', () => {
    const vehicleRoot = { name: 'vehicle_42', parent: null } as unknown as AbstractMesh;
    const vehicleChild = { name: 'body', parent: vehicleRoot } as unknown as AbstractMesh;
    const taggedChild = {
      name: 'cab',
      parent: { name: 'truck_root', metadata: { vehicleId: 7n }, parent: null },
    } as unknown as AbstractMesh;
    const wall = { name: 'structure_wall', parent: null } as unknown as AbstractMesh;
    const resolver = new BabylonOcclusionResolver(makeScene({ hit: false, pickedPoint: null }), []) as any;
    expect(resolver._isVehicle(vehicleRoot)).toBe(true);
    expect(resolver._isVehicle(vehicleChild)).toBe(true);
    expect(resolver._isVehicle(taggedChild)).toBe(true);
    expect(resolver._isVehicle(wall)).toBe(false);
  });

  it('the pick filter rejects vehicle meshes spawned since the last rebuild too', () => {
    // A known wall admitted at grid rebuild time vs a vehicle that appeared
    // afterwards (no rebuild yet): both must classify correctly in the same
    // frame, so steering past freshly spawned traffic never triangle-scans it.
    const wall = {
      name: 'structure_wall',
      parent: null,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;
    const rock = {
      name: 'rock_03',
      parent: null,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;
    const lateVehicleRoot = {
      name: 'vehicle_99',
      parent: null,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;
    const lateVehicleChild = {
      name: 'body',
      parent: lateVehicleRoot,
      isEnabled: () => true,
      isVisible: true,
      isPickable: true,
      isDisposed: () => false,
    } as unknown as AbstractMesh;

    const filters: Array<(m: AbstractMesh) => boolean> = [];
    const scene = {
      meshes: [wall, rock, lateVehicleRoot, lateVehicleChild],
      pickWithRay: vi.fn().mockImplementation((_ray: unknown, filter: (m: AbstractMesh) => boolean) => {
        filters.push(filter);
        return { hit: false, pickedPoint: null };
      }),
    } as unknown as Scene;
    const resolver = new BabylonOcclusionResolver(scene, [wall]);
    resolver.resolve(FOLLOW_TARGET, DESIRED_POS, makeProfile({ ignoreCharacters: false }), DT);

    expect(filters.length).toBeGreaterThan(0);
    const primary = filters[0];
    expect(primary(lateVehicleRoot)).toBe(false);
    expect(primary(lateVehicleChild)).toBe(false);
    // The excluded wall is rejected; an admitted static mesh still passes.
    expect(primary(wall)).toBe(false);
    expect(primary(rock)).toBe(true);
  });
});
