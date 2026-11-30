import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import type { AbstractMesh, ArcRotateCamera, Scene } from '@babylonjs/core';
import { BabylonCameraSystem } from '../../src/engine/camera/babylonjs/BabylonCameraSystem';
import { BabylonQueryOcclusionResolver } from '../../src/engine/camera/babylonjs/BabylonQueryOcclusionResolver';
import { DEFAULT_PROFILES, type SettingsProfile } from '../../src/engine/camera/core/SettingsProfile';
import type { ICameraSceneQuery, RaycastHit, Vector3Like } from '../../src/engine/camera/core/types';

class StubSceneQuery implements ICameraSceneQuery {
  obstacleDistance: number | null = null;

  raycast(origin: Vector3Like, direction: Vector3Like, maxDistance: number): RaycastHit | null {
    if (this.obstacleDistance === null || this.obstacleDistance > maxDistance) return null;
    return {
      distance: this.obstacleDistance,
      point: {
        x: origin.x + direction.x * this.obstacleDistance,
        y: origin.y + direction.y * this.obstacleDistance,
        z: origin.z + direction.z * this.obstacleDistance,
      },
      normal: { x: 0, y: 0, z: 1 },
    };
  }

  raycastCone(): RaycastHit[] {
    return [];
  }

  findMeshesOnRay(): [] {
    return [];
  }

  hasLineOfSight(): boolean {
    return this.obstacleDistance === null;
  }

  ceilingCheck(): number | null {
    return null;
  }
}

function makeScene(): Scene {
  return {
    pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    multiPickWithRay: vi.fn().mockReturnValue([]),
  } as unknown as Scene;
}

function makeCamera(): ArcRotateCamera {
  const target = new Vector3();
  return {
    position: new Vector3(),
    fov: (55 * Math.PI) / 180,
    minZ: 0.1,
    target,
    setTarget: (value: Vector3) => target.copyFrom(value),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
  } as unknown as ArcRotateCamera;
}

function makePlayer(position: Vector3): AbstractMesh {
  return {
    isVisible: true,
    rotation: { x: 0, y: 0, z: 0 },
    getAbsolutePosition: () => position,
    getChildMeshes: () => [],
  } as unknown as AbstractMesh;
}

function makeInput() {
  return {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  };
}

function createSystem(query = new StubSceneQuery()) {
  const scene = makeScene();
  const camera = makeCamera();
  const playerPosition = new Vector3(5, 0, 5);
  const player = makePlayer(playerPosition);
  const system = new BabylonCameraSystem(scene, camera, player, makeInput(), {
    sceneQuery: query,
    occlusionResolver: new BabylonQueryOcclusionResolver(query),
  });
  return { system, camera, player, playerPosition, query };
}

function step(system: BabylonCameraSystem, frames: number, dt = 1 / 60): void {
  for (let i = 0; i < frames; i += 1) system.update(dt);
}

function cameraDistance(camera: ArcRotateCamera, system: BabylonCameraSystem): number {
  const follow = system.getDebugState().followTarget;
  const target = new Vector3(follow.x, follow.y, follow.z);
  return Vector3.Distance(camera.position, target);
}

function cloneProfile(name: string, distance: number): SettingsProfile {
  const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  profile.name = name;
  profile.framing.cameraDistance = distance;
  return profile;
}

describe('BabylonCameraSystem integration', () => {
  it('converges to a stable third-person orbit around the player', () => {
    const { system, camera, playerPosition } = createSystem();

    step(system, 120);

    const distance = cameraDistance(camera, system);
    expect(distance).toBeGreaterThan(4);
    expect(distance).toBeLessThan(12);

    const before = camera.position.clone();
    step(system, 1);
    const after = camera.position.clone();

    expect(Vector3.Distance(before, after)).toBeLessThan(0.2);
    expect(playerPosition.x).toBe(5);
    expect(playerPosition.z).toBe(5);
  });

  it('blends a profile transition instead of snapping', () => {
    const { system, camera } = createSystem();
    step(system, 120);
    const start = cameraDistance(camera, system);

    system.registerProfile('integration-far', cloneProfile('integration-far', 16));
    system.pushProfile('integration-far', 5, 0.4);

    step(system, 12);
    const mid = cameraDistance(camera, system);

    step(system, 180);
    const end = cameraDistance(camera, system);

    expect(mid).toBeGreaterThan(start + 0.25);
    expect(mid).toBeLessThan(end - 0.25);
    expect(end).toBeGreaterThan(start + 3);
  });

  it('pulls the camera in front of occluding geometry', () => {
    const { system, camera, query } = createSystem();
    step(system, 120);
    const unobstructed = cameraDistance(camera, system);

    query.obstacleDistance = 2;
    step(system, 60);
    const obstructed = cameraDistance(camera, system);

    expect(unobstructed).toBeGreaterThan(5);
    expect(obstructed).toBeLessThan(4.5);
    expect(obstructed).toBeLessThan(unobstructed - 2);
  });
});
