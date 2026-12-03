import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import { UNDERWATER_CAMERA_MARGIN } from '../core/WaterClearance';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

const DT = 1 / 60;
const SETTLE_FRAMES = 180;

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
    minZ: 0.3,
    setTarget: vi.fn(),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
    getTargetPosition: () => new Vector3(),
  } as unknown as ArcRotateCamera;
}

function makeMockPlayerMesh(y: number): AbstractMesh {
  const position = new Vector3(0, y, 0);
  return {
    position,
    isVisible: true,
    getAbsolutePosition: () => position,
  } as unknown as AbstractMesh;
}

interface Harness {
  system: BabylonCameraSystem;
  camera: ArcRotateCamera;
}

function makeSystem(
  playerY: number,
  options: {
    getWaterLevel?: (x: number, z: number) => number | null;
    getGroundHeight?: (x: number, z: number) => number;
    playerHeadHeight?: number;
  } = {},
): Harness {
  const camera = makeMockCamera();
  const system = new BabylonCameraSystem(
    makeMockScene(),
    camera,
    makeMockPlayerMesh(playerY),
    {
      getMouseDeltaX: () => 0,
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    },
    options,
  );
  return { system, camera };
}

function run(harness: Harness, frames = SETTLE_FRAMES): void {
  for (let i = 0; i < frames; i += 1) harness.system.update(DT);
}

describe('BabylonCameraSystem water clearance', () => {
  it('leaves the lens unchanged while the head is above water', () => {
    // Head = 8 + 3.2 = 11.2, so water at 9 must not clamp the lens.
    const baseline = makeSystem(8);
    run(baseline);

    const withWater = makeSystem(8, { getWaterLevel: () => 9 });
    run(withWater);

    expect(withWater.camera.position.y).toBeCloseTo(baseline.camera.position.y, 6);
    expect(withWater.camera.position.y).toBeGreaterThan(9 - UNDERWATER_CAMERA_MARGIN);
    expect(withWater.system.isUnderwater()).toBe(false);
    expect(withWater.system.getUnderwaterDepth()).toBe(0);
  });

  it('clamps the gameplay lens below a submerged head and reports depth', () => {
    // Head = 3.2, water at 4: submerged, so the lens must sit at most 3.7.
    const harness = makeSystem(0, { getWaterLevel: () => 4 });
    run(harness);

    const expectedY = 4 - UNDERWATER_CAMERA_MARGIN;
    expect(harness.camera.position.y).toBeCloseTo(expectedY, 6);
    expect(harness.system.isUnderwater()).toBe(true);
    expect(harness.system.getUnderwaterDepth()).toBeCloseTo(UNDERWATER_CAMERA_MARGIN, 6);
  });

  it('uses the configured player head height for the water ceiling', () => {
    // Default head is 3 + 3.2 = 6.2, above the water, so no clamp.
    const tallHead = makeSystem(3, { getWaterLevel: () => 5 });
    run(tallHead);
    expect(tallHead.system.isUnderwater()).toBe(false);
    expect(tallHead.system.playerHeadHeight).toBe(3.2);

    // A 1 unit head is submerged, so the gameplay lens clamps to 4.7.
    const shortHead = makeSystem(3, { getWaterLevel: () => 5, playerHeadHeight: 1 });
    run(shortHead);
    expect(shortHead.system.playerHeadHeight).toBe(1);
    expect(shortHead.camera.position.y).toBeCloseTo(5 - UNDERWATER_CAMERA_MARGIN, 6);
    expect(shortHead.system.isUnderwater()).toBe(true);
  });

  it('does not clamp a cinematic lens that crosses the surface', () => {
    const baseline = makeSystem(0);
    baseline.system.toggleCinematic();
    run(baseline);

    const baselineY = baseline.camera.position.y;
    // Put the surface just above the unclamped cinematic lens but below the
    // head. Gameplay would clamp to waterY - 0.3; cinematic must not.
    const waterY = baselineY + 0.15;
    const withWater = makeSystem(0, { getWaterLevel: () => waterY });
    withWater.system.toggleCinematic();
    run(withWater);

    expect(withWater.camera.position.y).toBeCloseTo(baselineY, 6);
    expect(withWater.camera.position.y).toBeGreaterThan(waterY - UNDERWATER_CAMERA_MARGIN);
    expect(withWater.system.isUnderwater()).toBe(true);
    expect(withWater.system.getUnderwaterDepth()).toBeCloseTo(waterY - baselineY, 6);
  });

  it('applies the water ceiling after the ground clamp', () => {
    // The procedural floor sits above sea level. Water must still win.
    const harness = makeSystem(0, {
      getWaterLevel: () => 4,
      getGroundHeight: () => 6,
    });
    run(harness);

    expect(harness.camera.position.y).toBeCloseTo(4 - UNDERWATER_CAMERA_MARGIN, 6);
  });

  it('runs plugins in registration order and isolates a throwing plugin', () => {
    const harness = makeSystem(0);
    const calls: string[] = [];

    harness.system.addPlugin({
      id: 'first',
      beforeUpdate: () => calls.push('first:before'),
      afterPosition: () => calls.push('first:after'),
    });
    harness.system.addPlugin({
      id: 'boom',
      afterPosition: () => {
        throw new Error('plugin failed');
      },
    });
    harness.system.addPlugin({
      id: 'last',
      beforeUpdate: () => calls.push('last:before'),
      afterPosition: () => calls.push('last:after'),
    });

    run(harness, 1);

    expect(harness.system.plugins.map((plugin) => plugin.id)).toEqual([
      'first',
      'boom',
      'last',
    ]);
    expect(calls).toEqual([
      'first:before',
      'last:before',
      'first:after',
      'last:after',
    ]);

    harness.system.removePlugin('last');
    expect(harness.system.plugins.map((plugin) => plugin.id)).toEqual(['first', 'boom']);
  });
});
