/**
 * Integration tests for BabylonCameraSystem pipeline.
 *
 * Tests the full orchestrator pipeline: input → subsystems → camera position,
 * profile switching with smooth transitions, context switching (vehicle mount/dismount),
 * and first-person ↔ third-person transitions.
 *
 * Validates: Requirements 17.1, 17.2, 17.5, 19.3
 */

import { describe, it, expect, vi } from 'vitest';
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
  const position = new Vector3(5, 0, 5);
  return {
    position,
    isVisible: true,
    // `position.set(...)` mutates this same Vector3 in place, so returning
    // the live reference keeps getAbsolutePosition() in sync with test code
    // that calls `playerMesh.position.set(x, y, z)` directly.
    getAbsolutePosition: () => position,
  } as unknown as AbstractMesh;
}

function makeMockInputManager() {
  return {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  };
}

const DEG_TO_RAD = Math.PI / 180;

// ─── Helper ──────────────────────────────────────────────────────────────────

function createSystem() {
  const scene = makeMockScene();
  const camera = makeMockCamera();
  const playerMesh = makeMockPlayerMesh();
  const inputManager = makeMockInputManager();

  const system = new BabylonCameraSystem(scene, camera, playerMesh, inputManager);

  return { system, scene, camera, playerMesh, inputManager };
}

/** Create a modified copy of a profile with a custom baseFov. */
function makeProfileWithFov(baseFov: number, name: string): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  base.name = name;
  base.framing.baseFov = baseFov;
  return base;
}

// ─── Integration Tests ───────────────────────────────────────────────────────

describe('BabylonCameraSystem Integration Tests', () => {
  describe('Full pipeline: input → subsystems → camera position', () => {
    it('camera position changes from origin after update', () => {
      const { system, camera, playerMesh } = createSystem();

      // Player is at (5, 0, 5), camera should move to follow
      system.update(0.016);

      // Camera should not be at origin: it should be offset from the player
      const pos = camera.position;
      const isAtOrigin = pos.x === 0 && pos.y === 0 && pos.z === 0;
      expect(isAtOrigin).toBe(false);
    });

    it('camera position tracks player position over multiple frames', () => {
      const { system, camera, playerMesh } = createSystem();

      // Run several frames to let smoothing converge
      for (let i = 0; i < 60; i++) {
        system.update(0.016);
      }

      const pos1 = camera.position.clone();

      // Move the player
      playerMesh.position.set(20, 0, 20);

      // Run more frames
      for (let i = 0; i < 60; i++) {
        system.update(0.016);
      }

      const pos2 = camera.position.clone();

      // Camera should have moved toward the new player position
      const distFromFirst = Vector3.Distance(pos1, pos2);
      expect(distFromFirst).toBeGreaterThan(1);
    });

    it('camera FOV is set based on active profile', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      // Default exploration profile FOV (baseFov + fovOffset)
      const { baseFov, fovOffset } = DEFAULT_PROFILES.exploration.framing;
      const expectedFov = (baseFov + fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(expectedFov, 3);
    });

    it('camera setTarget is called each frame', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      expect(camera.setTarget).toHaveBeenCalled();
    });
  });

  describe('Profile switching with smooth transitions', () => {
    it('pushing a profile with blendDuration=0 switches FOV instantly', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      const explorationFov = (DEFAULT_PROFILES.exploration.framing.baseFov + DEFAULT_PROFILES.exploration.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(explorationFov, 3);

      // Push a custom profile with different FOV, instant switch
      const customProfile = makeProfileWithFov(90, 'custom-wide');
      system.registerProfile('custom-wide', customProfile);
      system.pushProfile('custom-wide', 5, 0); // instant

      system.update(0.016);

      const expectedFov = (90 + customProfile.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(expectedFov, 3);
    });

    it('pushing a profile with blendDuration>0 interpolates FOV over frames', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      const explorationBaseFov = DEFAULT_PROFILES.exploration.framing.baseFov;
      const explorationFovOffset = DEFAULT_PROFILES.exploration.framing.fovOffset;
      const explorationFovRad = (explorationBaseFov + explorationFovOffset) * DEG_TO_RAD;

      // Push a profile with blend duration of 0.5s
      const targetFov = 90;
      const customProfile = makeProfileWithFov(targetFov, 'blend-test');
      system.registerProfile('blend-test', customProfile);
      system.pushProfile('blend-test', 5, 0.5);

      // After a small dt, FOV should be between exploration and target
      system.update(0.016);
      const fovAfterOneFrame = camera.fov;

      const targetFovRad = (targetFov + customProfile.framing.fovOffset) * DEG_TO_RAD;

      // FOV should be between the two extremes (interpolating)
      const minFov = Math.min(explorationFovRad, targetFovRad);
      const maxFov = Math.max(explorationFovRad, targetFovRad);
      expect(fovAfterOneFrame).toBeGreaterThanOrEqual(minFov - 0.01);
      expect(fovAfterOneFrame).toBeLessThanOrEqual(maxFov + 0.01);

      // After many frames (total > blendDuration), FOV should converge to target
      for (let i = 0; i < 60; i++) {
        system.update(0.016);
      }

      expect(camera.fov).toBeCloseTo(targetFovRad, 2);
    });
  });

  describe('Context switching (vehicle mount/dismount)', () => {
    it('pushing vehicle profile changes FOV to vehicle value', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      // Verify initial exploration FOV
      const explorationFovRad = (DEFAULT_PROFILES.exploration.framing.baseFov + DEFAULT_PROFILES.exploration.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(explorationFovRad, 3);

      // Push vehicle profile (instant switch)
      system.pushProfile('vehicle', 20, 0);
      system.update(0.016);

      // Vehicle profile: baseFov=70, fovOffset=5
      const vehicleFovRad = (DEFAULT_PROFILES.vehicle.framing.baseFov + DEFAULT_PROFILES.vehicle.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(vehicleFovRad, 3);
    });

    it('popping vehicle profile returns FOV to exploration value', () => {
      const { system, camera } = createSystem();

      system.update(0.016);

      // Push vehicle profile
      system.pushProfile('vehicle', 20, 0);
      system.update(0.016);

      const vehicleFovRad = (DEFAULT_PROFILES.vehicle.framing.baseFov + DEFAULT_PROFILES.vehicle.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(vehicleFovRad, 3);

      // Pop vehicle profile (dismount)
      system.popProfile('vehicle', 0);
      system.update(0.016);

      // Should return to exploration FOV
      const explorationFovRad = (DEFAULT_PROFILES.exploration.framing.baseFov + DEFAULT_PROFILES.exploration.framing.fovOffset) * DEG_TO_RAD;
      expect(camera.fov).toBeCloseTo(explorationFovRad, 3);
    });

    it('vehicle mount/dismount cycle preserves camera tracking', () => {
      const { system, camera, playerMesh } = createSystem();

      // Settle the camera with many frames
      for (let i = 0; i < 120; i++) {
        system.update(0.016);
      }
      const posBeforeMount = camera.position.clone();

      // Mount vehicle
      system.pushProfile('vehicle', 20, 0);
      for (let i = 0; i < 60; i++) {
        system.update(0.016);
      }

      // Dismount vehicle
      system.popProfile('vehicle', 0);
      for (let i = 0; i < 120; i++) {
        system.update(0.016);
      }
      const posAfterDismount = camera.position.clone();

      // Camera should return close to original position (same player pos).
      // Vehicle profile has different cameraDistance so allow some tolerance
      // for smoothing convergence.
      const drift = Vector3.Distance(posBeforeMount, posAfterDismount);
      expect(drift).toBeLessThan(6.0);
    });
  });

  describe('First-person ↔ third-person transitions', () => {
    it('toggleFirstPerson hides player mesh', () => {
      const { system, playerMesh } = createSystem();

      system.update(0.016);
      expect(playerMesh.isVisible).toBe(true);

      // Toggle to first person
      system.toggleFirstPerson();
      system.update(0.016);

      expect(playerMesh.isVisible).toBe(false);
    });

    it('toggling back to third-person shows player mesh', () => {
      const { system, playerMesh } = createSystem();

      system.update(0.016);

      // Toggle to first person
      system.toggleFirstPerson();
      system.update(0.016);
      expect(playerMesh.isVisible).toBe(false);

      // Toggle back to third person
      system.toggleFirstPerson();
      system.update(0.016);
      expect(playerMesh.isVisible).toBe(true);
    });

    it('first-person mode places camera near player head height', () => {
      const { system, camera, playerMesh } = createSystem();

      // Set player at known position
      playerMesh.position.set(10, 0, 10);

      // Settle in third-person
      for (let i = 0; i < 30; i++) {
        system.update(0.016);
      }

      const thirdPersonPos = camera.position.clone();

      // Switch to first person
      system.toggleFirstPerson();
      for (let i = 0; i < 30; i++) {
        system.update(0.016);
      }

      const firstPersonPos = camera.position.clone();

      // In first-person, camera should be much closer to the player
      const distToPlayerTP = Vector3.Distance(thirdPersonPos, playerMesh.position);
      const distToPlayerFP = Vector3.Distance(firstPersonPos, playerMesh.position);

      expect(distToPlayerFP).toBeLessThan(distToPlayerTP);
    });

    it('activeMode reflects current camera mode after toggle', () => {
      const { system } = createSystem();

      system.update(0.016);
      expect(system.activeMode).toBe('third-person');

      system.toggleFirstPerson();
      expect(system.activeMode).toBe('first-person');

      system.toggleFirstPerson();
      expect(system.activeMode).toBe('third-person');
    });
  });
});

// ─── GTA-style free orbit, presets and first person ──────────────────────────

describe('BabylonCameraSystem: free orbit camera', () => {
  function createDriven(options?: ConstructorParameters<typeof BabylonCameraSystem>[4]) {
    const input = { dx: 0, dy: 0 };
    const scene = makeMockScene();
    const camera = makeMockCamera();
    (camera as any).minZ = 1;
    const playerMesh = makeMockPlayerMesh();
    const system = new BabylonCameraSystem(
      scene,
      camera,
      playerMesh,
      {
        getMouseDeltaX: () => input.dx,
        getMouseDeltaY: () => input.dy,
        isAiming: () => false,
      },
      options,
    );
    const lastTarget = () => {
      const calls = (camera.setTarget as any).mock.calls;
      return calls[calls.length - 1][0] as Vector3;
    };
    /** Camera elevation above its look-at target, degrees. */
    const elevationDeg = () => {
      const t = lastTarget();
      const d = camera.position.subtract(t);
      return Math.atan2(d.y, Math.hypot(d.x, d.z)) / DEG_TO_RAD;
    };
    const run = (frames: number) => { for (let i = 0; i < frames; i++) system.update(1 / 60); };
    return { input, system, camera, playerMesh, lastTarget, elevationDeg, run };
  }

  it('stays where the player leaves it: no pitch ease-back after mouse input', () => {
    const { input, elevationDeg, run } = createDriven();
    run(30);
    input.dy = 25; // one frame of mouse-down → camera rises
    run(1);
    input.dy = 0;
    run(2);
    const afterOrbit = elevationDeg();
    run(60 * 5); // five idle seconds (old code eased back after 2 s)
    expect(elevationDeg()).toBeCloseTo(afterOrbit, 1);
    expect(afterOrbit).toBeGreaterThan(25);
  });

  it('V cycle presets dolly close → medium → far at a constant FOV', () => {
    const { system, camera, lastTarget, run } = createDriven();
    const horiz = () => {
      const t = lastTarget();
      return Math.hypot(camera.position.x - t.x, camera.position.z - t.z);
    };
    run(120);
    const medium = horiz();
    system.cycleThirdPerson(); // → far
    run(180);
    const far = horiz();
    const fovFar = camera.fov;
    system.cycleThirdPerson(); // → first-person
    system.cycleThirdPerson(); // → isometric
    system.cycleThirdPerson(); // → cinematic
    system.cycleThirdPerson(); // → close
    run(180);
    const close = horiz();
    expect(close).toBeLessThan(medium);
    expect(medium).toBeLessThan(far);
    const presets = BabylonCameraSystem.THIRD_PERSON_PRESETS;
    // Horizontal distance ≈ preset distance (small elevation, shoulder offset)
    expect(far).toBeGreaterThan(presets.far.distance * 0.9);
    expect(close).toBeLessThan(presets.close.distance * 1.15);
    expect(camera.fov).toBeCloseTo(fovFar, 3);
  });

  it('pulls into the tight-space profile and releases it', () => {
    const { system, run } = createDriven();
    run(30);
    const normalDistance = system.getDebugState().distance;

    system.setTightSpace(true);
    run(60);
    expect(system.getDebugState().tightSpace).toBe(true);
    expect(system.profileStack.activeProfile.name).toBe('tight-space');
    expect(system.getDebugState().distance).toBeLessThan(4);

    system.setTightSpace(false);
    run(60);
    expect(system.getDebugState().tightSpace).toBe(false);
    expect(system.getDebugState().distance).toBeGreaterThan(normalDistance - 1);
  });

  it('first person starts at eye height looking where the player faces', () => {
    const { input, system, camera, playerMesh, lastTarget, run } = createDriven();
    input.dx = 40; // orbit to an arbitrary heading
    run(1);
    input.dx = 0;
    run(30);
    const tpDir = lastTarget().subtract(camera.position);
    tpDir.y = 0;
    tpDir.normalize();

    system.toggleFirstPerson();
    run(5);
    const fpDir = lastTarget().subtract(camera.position);
    fpDir.y = 0;
    fpDir.normalize();

    const playerForward = new Vector3(0, 0, 1); // mock player yaw is zero
    expect(Vector3.Dot(fpDir, playerForward)).toBeGreaterThan(0.99);
    expect(Vector3.Dot(tpDir, fpDir)).toBeLessThan(0.99);
    expect(camera.position.y - playerMesh.position.y)
      .toBeCloseTo(BabylonCameraSystem.FIRST_PERSON_EYE_HEIGHT, 1);
    expect((camera as any).minZ).toBe(BabylonCameraSystem.NEAR_PLANE_FIRST_PERSON);

    system.toggleFirstPerson();
    run(1);
    expect((camera as any).minZ).toBe(BabylonCameraSystem.NEAR_PLANE_THIRD_PERSON);
  });

  it('places the first-person eye at the configured height', () => {
    const standard = createDriven();
    const game = createDriven({ firstPersonEyeHeight: 3.1 });
    standard.system.toggleFirstPerson();
    game.system.toggleFirstPerson();
    standard.run(5);
    game.run(5);

    expect(standard.system.firstPersonEyeHeight).toBe(3.2);
    expect(game.system.firstPersonEyeHeight).toBe(3.1);
    expect(standard.camera.position.y - game.camera.position.y).toBeCloseTo(0.1, 5);
  });

  it('ignores a non-finite first-person eye height', () => {
    const { system } = createDriven({ firstPersonEyeHeight: Number.NaN });
    expect(system.firstPersonEyeHeight).toBe(BabylonCameraSystem.FIRST_PERSON_EYE_HEIGHT);
  });

  it('uses configured pivots for presets, cycle and third-person mode', () => {
    const pivots = { close: 1.2, medium: 1.6, far: 2.2 };
    const { system } = createDriven({ thirdPersonPivots: pivots });

    expect(system.thirdPersonPivots).toEqual(pivots);
    expect(system.explorationPivotHeight).toBe(1.6);

    system.setThirdPersonPreset('close');
    expect(system.profileStack.activeProfile.framing.pivotHeight).toBe(1.2);

    system.cycleThirdPerson();
    expect(system.profileStack.activeProfile.name).toBe('exploration-medium');
    expect(system.profileStack.activeProfile.framing.pivotHeight).toBe(1.6);

    system.setThirdPersonPreset('far');
    expect(system.profileStack.activeProfile.framing.pivotHeight).toBe(2.2);
  });

  it('uses explorationPivotHeight when medium is not configured', () => {
    const { system } = createDriven({
      explorationPivotHeight: 1.7,
      thirdPersonPivots: { close: 1.2, far: 2.2 },
    });

    expect(system.explorationPivotHeight).toBe(1.7);
    system.setMode('third-person');
    expect(system.profileStack.activeProfile.framing.pivotHeight).toBe(1.7);
  });

  it('keeps the default character metrics', () => {
    const { system } = createDriven();

    expect(system.thirdPersonPivots).toEqual({ close: 2.9, medium: 2.9, far: 3.2 });
    expect(system.explorationPivotHeight).toBe(2.9);
    expect(system.playerHeadHeight).toBe(3.2);
    expect(system.firstPersonEyeHeight).toBe(3.2);
    system.setMode('third-person');
    expect(system.profileStack.activeProfile.framing.pivotHeight).toBe(2.9);
  });

  it('lowers the first-person eye when crouched', () => {
    const { system, camera, playerMesh, run } = createDriven({ crouchSmoothingTau: 0 });
    system.setCrouchAmount(1);
    system.toggleFirstPerson();
    run(5);
    expect(camera.position.y - playerMesh.position.y).toBeCloseTo(
      BabylonCameraSystem.FIRST_PERSON_EYE_HEIGHT - BabylonCameraSystem.CROUCH_EYE_DROP,
      1,
    );
  });

  it('eases crouch changes instead of snapping', () => {
    const { system } = createDriven();
    expect(system.crouchSmoothingTau).toBeCloseTo(0.12, 6);

    system.setCrouchAmount(1);
    system.update(1 / 60);
    expect(system.crouchAmount).toBeGreaterThan(0);
    expect(system.crouchAmount).toBeLessThan(1);

    for (let i = 0; i < 120; i++) system.update(1 / 60);
    expect(system.crouchAmount).toBeCloseTo(1, 5);
  });

  it('snaps crouch changes when the smoothing time constant is zero', () => {
    const { system } = createDriven({ crouchSmoothingTau: 0 });
    system.setCrouchAmount(1);
    system.update(1 / 60);
    expect(system.crouchAmount).toBe(1);
  });

  it('follows the player at the same lag regardless of frame rate', () => {
    const lagAt = (fps: number) => {
      const { system, playerMesh } = createDriven();
      for (let i = 0; i < fps; i++) system.update(1 / fps);
      // Player moves at sprint speed along +X for one second
      for (let i = 0; i < fps; i++) {
        playerMesh.position.x += 12 / fps;
        system.update(1 / fps);
      }
      // Follow target, not the look-at point (which carries the shoulder offset)
      return playerMesh.position.x - system.getFollowTargetWorldPosition().x;
    };
    // Exponential smoothing sampled at discrete frames leaves ~v·dt/2 of
    // residual difference (≈0.16 u here); the old fixed 0.1-per-frame factor
    // differed by ~2.8 u between 30 and 144 Hz.
    const low = lagAt(30);
    const high = lagAt(144);
    expect(Math.abs(low - high)).toBeLessThan(0.25);
    expect(high).toBeLessThan(1); // tight follow at sprint speed
  });

  it('frames over the right shoulder: player sits left of the view centre', () => {
    const { camera, playerMesh, lastTarget, run } = createDriven();
    run(120);
    const target = lastTarget();
    const forward = target.subtract(camera.position);
    forward.y = 0;
    forward.normalize();
    // Babylon is left-handed: camera right = Up × forward
    const right = Vector3.Cross(Vector3.Up(), forward);
    const toPlayer = playerMesh.position.subtract(camera.position);
    expect(Vector3.Dot(toPlayer, right)).toBeLessThan(-0.5);
  });

  it('returns to the gameplay framing after a cinematic', () => {
    const { input, system, elevationDeg, run } = createDriven();
    input.dy = 15;
    run(1);
    input.dy = 0;
    run(10);
    const before = elevationDeg();
    system.toggleCinematic();
    run(120);
    system.toggleCinematic();
    run(10);
    expect(elevationDeg()).toBeCloseTo(before, 0);
  });
});
