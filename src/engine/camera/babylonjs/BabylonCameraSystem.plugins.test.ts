import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import type { CameraPipelineStage } from '../core/types';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

const DT = 1 / 60;

function makeSystem(): { system: BabylonCameraSystem; camera: ArcRotateCamera } {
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

  const system = new BabylonCameraSystem(scene, camera, player, {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  });

  return { system, camera };
}

describe('BabylonCameraSystem pipeline hooks', () => {
  it('runs onStage at every pipeline location in order', () => {
    const { system } = makeSystem();
    const stages: CameraPipelineStage[] = [];
    system.addPlugin({
      id: 'stage-probe',
      onStage: (stage) => stages.push(stage),
    });

    system.update(DT);

    expect(stages).toEqual([
      'afterProfile',
      'afterRotation',
      'afterFraming',
      'afterEffects',
      'afterFocus',
      'afterFirstPerson',
      'beforeUpdate',
      'afterSpline',
      'afterOcclusion',
      'afterAnimation',
      'afterDithering',
      'afterGround',
      'afterPosition',
    ]);
  });

  it('runs the named hook before onStage for the same stage', () => {
    const { system } = makeSystem();
    const order: string[] = [];
    system.addPlugin({
      id: 'named-order',
      afterRotation: () => order.push('named'),
      onStage: (stage) => {
        if (stage === 'afterRotation') order.push('onStage');
      },
    });

    system.update(DT);

    expect(order).toEqual(['named', 'onStage']);
  });

  it('applies framing edits made in afterFraming', () => {
    const baseline = makeSystem();
    const edited = makeSystem();
    for (let i = 0; i < 180; i += 1) baseline.system.update(DT);

    edited.system.addPlugin({
      id: 'pull-in',
      afterFraming: (state) => {
        state.radius = 1;
      },
    });
    for (let i = 0; i < 180; i += 1) edited.system.update(DT);

    const dx = edited.camera.position.x - baseline.camera.position.x;
    const dz = edited.camera.position.z - baseline.camera.position.z;
    expect(Math.hypot(dx, dz)).toBeGreaterThan(1);
  });

  it('disposes a replaced plugin but not the same instance', () => {
    const { system } = makeSystem();
    const dispose = vi.fn();
    const first = { id: 'replace-me', dispose };
    system.addPlugin(first);

    system.addPlugin(first);
    expect(dispose).not.toHaveBeenCalled();

    system.addPlugin({ id: 'replace-me' });
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
