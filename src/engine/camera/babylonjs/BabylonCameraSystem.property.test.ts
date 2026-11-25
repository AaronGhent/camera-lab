// Feature: camera-system-improvements
// Property 28: Runtime parameter changes take effect immediately
// Property 29: Parameter reset restores profile defaults
// **Validates: Requirements 20.2, 20.3**

import { describe, it, expect, vi } from 'vitest';
import * as fc from 'fast-check';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import { DEFAULT_PROFILES, type SettingsProfile } from '../core/SettingsProfile';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

// ─── Mock Factories ──────────────────────────────────────────────────────────

function makeMockScene(): Scene {
  return {
    pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    multiPickWithRay: vi.fn().mockReturnValue([]),
  } as unknown as Scene;
}

function makeMockCamera(): ArcRotateCamera {
  return {
    position: new Vector3(),
    fov: 1.0,
    setTarget: vi.fn(),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
    rebuildAnglesAndRadius: vi.fn(),
  } as unknown as ArcRotateCamera;
}

function makeMockPlayerMesh(): AbstractMesh {
  const position = new Vector3(0, 0, 0);
  return {
    position,
    isVisible: true,
    getAbsolutePosition: vi.fn(() => position),
  } as unknown as AbstractMesh;
}

function makeMockInputManager() {
  return {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  };
}

/** Create a modified copy of the exploration profile with a different baseFov. */
function makeCustomProfile(baseFov: number, name: string = 'custom'): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  base.name = name;
  base.framing.baseFov = baseFov;
  return base;
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** baseFov in a reasonable range (degrees), distinct from the default exploration value of 60. */
const customFovArb = fc.double({ min: 30, max: 120, noNaN: true, noDefaultInfinity: true })
  .filter(v => Math.abs(v - DEFAULT_PROFILES.exploration.framing.baseFov) > 1);

/** Delta time per frame (reasonable range). */
const deltaTimeArb = fc.double({ min: 0.001, max: 0.05, noNaN: true, noDefaultInfinity: true });

/** Priority for the custom profile (must be higher than base priority 0). */
const priorityArb = fc.integer({ min: 1, max: 100 });

const DEG_TO_RAD = Math.PI / 180;

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('BabylonCameraSystem Property Tests', () => {
  describe('Property 28: Runtime parameter changes take effect immediately', () => {
    it('when a custom profile is registered and pushed, the camera FOV reflects the new baseFov on the next update', () => {
      fc.assert(
        fc.property(
          customFovArb,
          deltaTimeArb,
          priorityArb,
          (customFov, dt, priority) => {
            const scene = makeMockScene();
            const camera = makeMockCamera();
            const playerMesh = makeMockPlayerMesh();
            const inputManager = makeMockInputManager();

            const system = new BabylonCameraSystem(
              scene,
              camera,
              playerMesh,
              inputManager,
            );

            // First update with default exploration profile
            system.update(dt);

            const defaultBaseFov = DEFAULT_PROFILES.exploration.framing.baseFov;
            const defaultFovOffset = DEFAULT_PROFILES.exploration.framing.fovOffset;
            const expectedDefaultFovRad = (defaultBaseFov + defaultFovOffset) * DEG_TO_RAD;

            // Verify camera is using the default exploration FOV
            expect(camera.fov).toBeCloseTo(expectedDefaultFovRad, 4);

            // Register and push a custom profile with a different baseFov
            const customProfile = makeCustomProfile(customFov);
            system.registerProfile('custom', customProfile);
            system.pushProfile('custom', priority, 0); // instant switch, no blend

            // Call update — the change should take effect immediately
            system.update(dt);

            const expectedCustomFovRad = (customFov + customProfile.framing.fovOffset) * DEG_TO_RAD;
            expect(camera.fov).toBeCloseTo(expectedCustomFovRad, 4);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 29: Parameter reset restores profile defaults', () => {
    it('after pushing a custom profile and then popping it, the camera FOV returns to the default exploration value', () => {
      fc.assert(
        fc.property(
          customFovArb,
          deltaTimeArb,
          priorityArb,
          (customFov, dt, priority) => {
            const scene = makeMockScene();
            const camera = makeMockCamera();
            const playerMesh = makeMockPlayerMesh();
            const inputManager = makeMockInputManager();

            const system = new BabylonCameraSystem(
              scene,
              camera,
              playerMesh,
              inputManager,
            );

            // Initial update with default exploration profile
            system.update(dt);

            const defaultBaseFov = DEFAULT_PROFILES.exploration.framing.baseFov;
            const defaultFovOffset = DEFAULT_PROFILES.exploration.framing.fovOffset;
            const expectedDefaultFovRad = (defaultBaseFov + defaultFovOffset) * DEG_TO_RAD;

            // Verify initial state
            expect(camera.fov).toBeCloseTo(expectedDefaultFovRad, 4);

            // Push a custom profile (instant, no blend)
            const customProfile = makeCustomProfile(customFov);
            system.registerProfile('custom', customProfile);
            system.pushProfile('custom', priority, 0);
            system.update(dt);

            // Verify custom profile is active
            const expectedCustomFovRad = (customFov + customProfile.framing.fovOffset) * DEG_TO_RAD;
            expect(camera.fov).toBeCloseTo(expectedCustomFovRad, 4);

            // Pop the custom profile (instant, no blend) — should restore defaults
            system.popProfile('custom', 0);
            system.update(dt);

            // Verify the camera FOV is back to the default exploration value
            expect(camera.fov).toBeCloseTo(expectedDefaultFovRad, 4);
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
