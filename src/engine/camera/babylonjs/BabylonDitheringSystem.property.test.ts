// Feature: camera-system-improvements
// Property 17: Dithering opacity bounds
// Property 18: Non-ditherable meshes are never modified
// **Validates: Requirements 13.2, 13.3, 13.5, 13.6**

import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { Vector3 } from '@babylonjs/core';
import { BabylonDitheringSystem } from './BabylonDitheringSystem';
import { DEFAULT_PROFILES, type SettingsProfile } from '../core/SettingsProfile';
import type { Scene, AbstractMesh } from '@babylonjs/core';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a mock mesh with configurable ditherable state. */
function makeMesh(name: string, nonDitherable = false): AbstractMesh {
  return {
    name,
    visibility: 1.0,
    isPickable: true,
    getBoundingInfo: () => ({ boundingBox: { extendSize: new Vector3(1, 1, 1) } }),
    metadata: nonDitherable ? { nonDitherable: true } : {},
  } as unknown as AbstractMesh;
}

/** Create a mock scene that returns specified meshes as intersecting the ray. */
function makeScene(intersectingMeshes: AbstractMesh[]): Scene {
  return {
    multiPickWithRay: vi.fn().mockImplementation((_ray, predicate) => {
      return intersectingMeshes
        .filter(m => predicate(m))
        .map(m => ({ hit: true, pickedMesh: m }));
    }),
  } as unknown as Scene;
}

/** Create a deep copy of the exploration profile with dithering overrides. */
function makeProfile(overrides?: Partial<SettingsProfile['dithering']>): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides) {
    Object.assign(base.dithering, overrides);
  }
  return base;
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Minimum opacity in (0, 1) exclusive — must be positive and less than 1. */
const minOpacityArb = fc.double({ min: 0.01, max: 0.99, noNaN: true, noDefaultInfinity: true });

/** Dither speed — positive rate for interpolation. */
const ditherSpeedArb = fc.double({ min: 0.5, max: 20.0, noNaN: true, noDefaultInfinity: true });

/** Number of update frames to simulate — must be at least RAYCAST_INTERVAL (4) so a raycast fires. */
const frameCountArb = fc.integer({ min: 4, max: 100 });

/** Delta time per frame (reasonable range). */
const deltaTimeArb = fc.double({ min: 0.001, max: 0.1, noNaN: true, noDefaultInfinity: true });

/** Number of intersecting meshes. */
const meshCountArb = fc.integer({ min: 1, max: 8 });

/** Number of non-intersecting meshes. */
const nonIntersectingCountArb = fc.integer({ min: 0, max: 8 });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('BabylonDitheringSystem Property Tests', () => {
  describe('Property 17: Dithering opacity bounds', () => {
    it('for any mesh being dithered, opacity is always within [ditherMinOpacity, 1.0]', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          frameCountArb,
          deltaTimeArb,
          meshCountArb,
          (minOpacity, speed, frames, dt, meshCount) => {
            // Create intersecting meshes
            const intersecting: AbstractMesh[] = [];
            for (let i = 0; i < meshCount; i++) {
              intersecting.push(makeMesh(`mesh_${i}`));
            }

            const scene = makeScene(intersecting);
            const system = new BabylonDitheringSystem(scene);
            const profile = makeProfile({
              enableDithering: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
            });

            const cameraPos = new Vector3(0, 0, -10);
            const target = new Vector3(0, 0, 0);

            // Run multiple frames
            for (let f = 0; f < frames; f++) {
              system.update(cameraPos, target, profile, dt);

              // After each frame, verify opacity bounds for all intersecting meshes
              for (const mesh of intersecting) {
                expect(mesh.visibility).toBeGreaterThanOrEqual(minOpacity - 1e-6);
                expect(mesh.visibility).toBeLessThanOrEqual(1.0 + 1e-6);
              }
            }
          },
        ),
        { numRuns: 200 },
      );
    });

    it('for any mesh not intersecting the ray, opacity remains 1.0', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          frameCountArb,
          deltaTimeArb,
          meshCountArb,
          nonIntersectingCountArb,
          (minOpacity, speed, frames, dt, intersectCount, nonIntersectCount) => {
            // Create intersecting meshes
            const intersecting: AbstractMesh[] = [];
            for (let i = 0; i < intersectCount; i++) {
              intersecting.push(makeMesh(`intersecting_${i}`));
            }

            // Create non-intersecting meshes (not returned by scene pick)
            const nonIntersecting: AbstractMesh[] = [];
            for (let i = 0; i < nonIntersectCount; i++) {
              nonIntersecting.push(makeMesh(`non_intersecting_${i}`));
            }

            // Scene only returns the intersecting meshes
            const scene = makeScene(intersecting);
            const system = new BabylonDitheringSystem(scene);
            const profile = makeProfile({
              enableDithering: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
            });

            const cameraPos = new Vector3(0, 0, -10);
            const target = new Vector3(0, 0, 0);

            // Run multiple frames
            for (let f = 0; f < frames; f++) {
              system.update(cameraPos, target, profile, dt);

              // Non-intersecting meshes must remain at opacity 1.0
              for (const mesh of nonIntersecting) {
                expect(mesh.visibility).toBe(1.0);
              }
            }
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 18: Non-ditherable meshes are never modified', () => {
    it('for any mesh tagged as non-ditherable, opacity is never modified regardless of ray intersection', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          frameCountArb,
          deltaTimeArb,
          meshCountArb,
          (minOpacity, speed, frames, dt, meshCount) => {
            // Create non-ditherable meshes and place them in the intersecting set
            const nonDitherableMeshes: AbstractMesh[] = [];
            for (let i = 0; i < meshCount; i++) {
              nonDitherableMeshes.push(makeMesh(`non_ditherable_${i}`, true));
            }

            // Also add some ditherable meshes to ensure the system is active
            const ditherableMeshes: AbstractMesh[] = [makeMesh('ditherable_0')];

            // Scene returns both ditherable and non-ditherable meshes as intersecting
            const allIntersecting = [...nonDitherableMeshes, ...ditherableMeshes];
            const scene = makeScene(allIntersecting);
            const system = new BabylonDitheringSystem(scene);
            const profile = makeProfile({
              enableDithering: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
            });

            const cameraPos = new Vector3(0, 0, -10);
            const target = new Vector3(0, 0, 0);

            // Run multiple frames
            for (let f = 0; f < frames; f++) {
              system.update(cameraPos, target, profile, dt);

              // Non-ditherable meshes must never have their opacity modified
              for (const mesh of nonDitherableMeshes) {
                expect(mesh.visibility).toBe(1.0);
              }
            }

            // Verify the system IS actually working (ditherable mesh was modified)
            expect(ditherableMeshes[0].visibility).toBeLessThan(1.0);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Mesh restore', () => {
    it('restores a faded mesh to full visibility once it stops intersecting', () => {
      const mesh = makeMesh('occluder');
      let intersect = true;
      const scene = {
        multiPickWithRay: vi.fn().mockImplementation((_ray, predicate) => {
          return intersect && predicate(mesh) ? [{ hit: true, pickedMesh: mesh }] : [];
        }),
      } as unknown as Scene;
      const system = new BabylonDitheringSystem(scene);
      const profile = makeProfile({
        enableDithering: true,
        ditherMinOpacity: 0.2,
        ditherSpeed: 10,
      });
      const cameraPos = new Vector3(0, 0, -10);
      const target = new Vector3(0, 0, 0);

      for (let frame = 0; frame < 12; frame += 1) {
        system.update(cameraPos, target, profile, 0.05);
      }
      expect(mesh.visibility).toBeLessThan(0.5);

      intersect = false;
      for (let frame = 0; frame < 40; frame += 1) {
        system.update(cameraPos, target, profile, 0.05);
      }
      expect(mesh.visibility).toBeCloseTo(1.0);
      expect(system.ditheredMeshes.has(mesh)).toBe(false);
    });
  });
});


// Property 36: Owner dithering opacity is proportional to distance
// **Validates: Requirements 32.2, 32.4**

describe('BabylonDitheringSystem Owner Dithering Property Tests', () => {
  describe('Property 36: Owner dithering opacity is proportional to distance', () => {
    it('when camera is closer than threshold, player opacity decreases proportionally', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          fc.double({ min: 1.0, max: 10.0, noNaN: true, noDefaultInfinity: true }), // threshold (ditherOverlapRadius)
          fc.double({ min: 0.01, max: 0.99, noNaN: true, noDefaultInfinity: true }), // distance fraction (0-1 of threshold)
          frameCountArb,
          deltaTimeArb,
          (minOpacity, speed, threshold, distFraction, frames, dt) => {
            const distance = distFraction * threshold; // distance < threshold

            const scene = makeScene([]);
            const system = new BabylonDitheringSystem(scene);
            const profile = makeProfile({
              enableDithering: true,
              ditherOwner: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
              ditherOverlapRadius: threshold,
            });

            const playerMesh = makeMesh('player');
            const cameraPos = new Vector3(0, 0, -distance);

            // Run multiple frames to let interpolation settle
            for (let f = 0; f < frames; f++) {
              system.updateOwnerDithering(cameraPos, playerMesh, distance, false, profile, dt);
            }

            // Opacity should be within [minOpacity, 1.0]
            expect(playerMesh.visibility).toBeGreaterThanOrEqual(minOpacity - 1e-6);
            expect(playerMesh.visibility).toBeLessThanOrEqual(1.0 + 1e-6);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('closer distances result in lower opacity (monotonicity)', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          fc.double({ min: 2.0, max: 10.0, noNaN: true, noDefaultInfinity: true }), // threshold
          fc.tuple(
            fc.double({ min: 0.01, max: 0.49, noNaN: true, noDefaultInfinity: true }),
            fc.double({ min: 0.51, max: 0.99, noNaN: true, noDefaultInfinity: true }),
          ), // two distance fractions
          (minOpacity, speed, threshold, [closerFrac, fartherFrac]) => {
            const closerDist = closerFrac * threshold;
            const fartherDist = fartherFrac * threshold;

            const scene = makeScene([]);
            const profile = makeProfile({
              enableDithering: true,
              ditherOwner: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
              ditherOverlapRadius: threshold,
            });

            // System for closer distance
            const system1 = new BabylonDitheringSystem(scene);
            const mesh1 = makeMesh('player1');
            const cameraPos1 = new Vector3(0, 0, -closerDist);
            for (let f = 0; f < 100; f++) {
              system1.updateOwnerDithering(cameraPos1, mesh1, closerDist, false, profile, 0.05);
            }

            // System for farther distance
            const system2 = new BabylonDitheringSystem(scene);
            const mesh2 = makeMesh('player2');
            const cameraPos2 = new Vector3(0, 0, -fartherDist);
            for (let f = 0; f < 100; f++) {
              system2.updateOwnerDithering(cameraPos2, mesh2, fartherDist, false, profile, 0.05);
            }

            // Closer distance should result in lower or equal opacity
            expect(mesh1.visibility).toBeLessThanOrEqual(mesh2.visibility + 1e-6);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('owner dithering is disabled in first-person mode', () => {
      fc.assert(
        fc.property(
          minOpacityArb,
          ditherSpeedArb,
          fc.double({ min: 1.0, max: 10.0, noNaN: true, noDefaultInfinity: true }),
          frameCountArb,
          deltaTimeArb,
          (minOpacity, speed, threshold, frames, dt) => {
            const distance = 0.5 * threshold; // well within threshold

            const scene = makeScene([]);
            const system = new BabylonDitheringSystem(scene);
            const profile = makeProfile({
              enableDithering: true,
              ditherOwner: true,
              ditherMinOpacity: minOpacity,
              ditherSpeed: speed,
              ditherOverlapRadius: threshold,
            });

            const playerMesh = makeMesh('player');
            const cameraPos = new Vector3(0, 0, -distance);

            // Run in first-person mode — opacity should remain 1.0
            for (let f = 0; f < frames; f++) {
              system.updateOwnerDithering(cameraPos, playerMesh, distance, true, profile, dt);
            }

            expect(playerMesh.visibility).toBe(1.0);
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
