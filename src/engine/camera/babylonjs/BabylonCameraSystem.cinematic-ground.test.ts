import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import { CameraMode } from '../core/types';
import type { CinematicGroundState } from '../core/CinematicGroundClearance';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

const DT = 1 / 60;

function makeSystem(getGroundHeight: (x: number, z: number) => number) {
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

  const playerPosition = new Vector3(0, 0, 0);
  const player = {
    position: playerPosition,
    isVisible: true,
    getAbsolutePosition: () => playerPosition,
  } as unknown as AbstractMesh;

  const system = new BabylonCameraSystem(
    scene,
    camera,
    player,
    {
      getMouseDeltaX: () => 0,
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    },
    { getGroundHeight },
  );

  return { system, camera };
}

function groundState(system: BabylonCameraSystem): CinematicGroundState {
  return (system as unknown as { _cinematicGroundState: CinematicGroundState })
    ._cinematicGroundState;
}

describe('BabylonCameraSystem cinematic ground clearance', () => {
  it('eases a rising-terrain deficit over frames and dollies out past 4 units', () => {
    let groundY = 4.5;
    const { system } = makeSystem(() => groundY);
    system.toggleCinematic();

    system.update(DT);
    const first = groundState(system);
    expect(first.lift).toBeGreaterThan(0);
    expect(first.lift).toBeLessThan(4);
    expect(first.dolly).toBe(1);

    for (let i = 0; i < 30; i += 1) system.update(DT);
    const settled = groundState(system);
    expect(settled.lift).toBeGreaterThan(first.lift);

    groundY = 20;
    system.update(DT);
    const steep = groundState(system);
    expect(steep.dolly).toBeGreaterThan(1);
    expect(steep.dolly).toBeLessThanOrEqual(1.25);
  });

  it('resets the eased state when leaving cinematic and on a new shot cut', () => {
    const { system } = makeSystem(() => 20);
    system.toggleCinematic();
    for (let i = 0; i < 10; i += 1) system.update(DT);
    expect(groundState(system).lift).toBeGreaterThan(0);

    system.toggleCinematic();
    expect(groundState(system)).toEqual({ lift: 0, dolly: 1 });

    system.toggleCinematic();
    expect(groundState(system)).toEqual({ lift: 0, dolly: 1 });

    for (let i = 0; i < 10; i += 1) system.update(DT);
    system.setMode(CameraMode.ThirdPerson);
    expect(groundState(system)).toEqual({ lift: 0, dolly: 1 });
  });
});
