import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

const DT = 1 / 60;

function makeSystem() {
  let resolvedDistance = 0.5;

  const camera = {
    position: new Vector3(),
    fov: 1.0,
    minZ: 0.3,
    setTarget: vi.fn(),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
    getTargetPosition: () => new Vector3(),
  } as unknown as ArcRotateCamera;

  const scene = {
    pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    multiPickWithRay: vi.fn().mockReturnValue([]),
  } as unknown as Scene;

  const child = {
    isVisible: false,
    getChildMeshes: () => [],
  } as unknown as AbstractMesh;
  const playerPosition = new Vector3(0, 0, 0);
  const player = {
    position: playerPosition,
    isVisible: true,
    getAbsolutePosition: () => playerPosition,
    getChildMeshes: () => [child],
  } as unknown as AbstractMesh;

  const resolver = {
    resolve(target: Vector3, desired: Vector3): Vector3 {
      const dx = desired.x - target.x;
      const dy = desired.y - target.y;
      const dz = desired.z - target.z;
      const length = Math.hypot(dx, dy, dz) || 1;
      const scale = resolvedDistance / length;
      return new Vector3(target.x + dx * scale, target.y + dy * scale, target.z + dz * scale);
    },
  };

  const system = new BabylonCameraSystem(
    scene,
    camera,
    player,
    {
      getMouseDeltaX: () => 0,
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    },
    { occlusionResolver: resolver },
  );

  return {
    system,
    player,
    child,
    setDistance: (distance: number) => {
      resolvedDistance = distance;
    },
  };
}

describe('BabylonCameraSystem proximity avatar hiding', () => {
  it('hides the avatar when occlusion pulls the lens under 1.2 and restores exact visibility', () => {
    const { system, player, child, setDistance } = makeSystem();

    system.update(DT);
    expect(system.getDebugState().avatarHidden).toBe(true);
    expect(player.isVisible).toBe(false);
    expect(child.isVisible).toBe(false);

    setDistance(1.3);
    system.update(DT);
    expect(system.getDebugState().avatarHidden).toBe(true);

    setDistance(2.0);
    system.update(DT);
    expect(system.getDebugState().avatarHidden).toBe(false);
    expect(player.isVisible).toBe(true);
    expect(child.isVisible).toBe(false);
  });

  it('reveals the avatar for a dialogue shot even when proximity hid it', () => {
    const { system, player } = makeSystem();
    system.update(DT);
    expect(player.isVisible).toBe(false);

    system.setDialogueShot(
      { position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 44 },
      0.01,
      { hidePlayer: false },
    );
    system.update(DT);
    expect(player.isVisible).toBe(true);

    system.setDialogueShot(null, 0.01);
    system.update(DT);
    system.update(DT);
    expect(player.isVisible).toBe(false);
  });
});
