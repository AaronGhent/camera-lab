import { describe, it, expect, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

function makeMockScene(): Scene {
  return {
    pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    multiPickWithRay: vi.fn().mockReturnValue([]),
  } as unknown as Scene;
}

function makeMockCamera(): ArcRotateCamera {
  const camera = {
    position: new Vector3(0, 3, -6),
    target: new Vector3(0, 1.5, 0),
    fov: 1.0,
    setTarget: (v: Vector3) => camera.target.copyFrom(v),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
  };
  return camera as unknown as ArcRotateCamera;
}

function makeMockPlayerMesh(): AbstractMesh & { isVisible: boolean } {
  const position = new Vector3(0, 0, 0);
  return {
    position,
    isVisible: false,
    getAbsolutePosition: vi.fn(() => position),
    getChildMeshes: vi.fn(() => []),
  } as unknown as AbstractMesh & { isVisible: boolean };
}

const inputManager = {
  getMouseDeltaX: () => 0,
  getMouseDeltaY: () => 0,
  isAiming: () => false,
};

const DEG = Math.PI / 180;

/** Run the camera until the given blend has certainly finished. */
function settle(system: BabylonCameraSystem, frames = 40, dt = 1 / 60): void {
  for (let i = 0; i < frames; i++) system.update(dt);
}

describe('BabylonCameraSystem dialogue shot', () => {
  it('blends into the framed pose and holds it frame to frame', () => {
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, makeMockPlayerMesh(), inputManager);
    settle(system);
    const gameplay = camera.position.clone();

    system.setDialogueShot({ position: { x: 5, y: 3, z: 5 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 40 });
    expect(system.isDialogueShotActive).toBe(true);

    // Mid-blend the lens is between the gameplay pose and the shot.
    system.update(0.2);
    expect(camera.position.x).toBeGreaterThan(gameplay.x);
    expect(camera.position.x).toBeLessThan(5);

    settle(system);
    expect(camera.position.x).toBeCloseTo(5, 4);
    expect(camera.position.y).toBeCloseTo(3, 4);
    expect(camera.position.z).toBeCloseTo(5, 4);
    expect(camera.target.y).toBeCloseTo(2.5, 4);
    expect(camera.fov).toBeCloseTo(40 * DEG, 5);
  });

  it('pulls back to the live gameplay pose on release, without overshoot', () => {
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, makeMockPlayerMesh(), inputManager);
    settle(system);
    const gameplayPos = camera.position.clone();
    const gameplayTarget = camera.target.clone();
    const gameplayFov = camera.fov;

    system.setDialogueShot({ position: { x: 6, y: 3.2, z: 6 }, target: { x: 1, y: 2.6, z: 1 }, fovDeg: 38 });
    settle(system);

    system.setDialogueShot(null);
    system.update(0.2);
    // Still outside the gameplay pose but moving toward it.
    expect(camera.position.x).toBeGreaterThan(gameplayPos.x);
    expect(camera.position.x).toBeLessThan(6);

    settle(system);
    expect(system.isDialogueShotActive).toBe(false);
    // The pull-out lands in the gameplay pipeline, not on a cached pose: one
    // further gameplay frame barely moves the lens.
    const landed = camera.position.clone();
    const landedFov = camera.fov;
    system.update(1 / 60);
    expect(Vector3.Distance(landed, camera.position)).toBeLessThan(0.02);
    expect(camera.fov).toBeCloseTo(landedFov, 3);
    // And it is back near the gameplay pose it left.
    expect(Vector3.Distance(camera.position, gameplayPos)).toBeLessThan(0.05);
    expect(Math.abs(camera.target.x - gameplayTarget.x)).toBeLessThan(0.05);
    expect(Math.abs(camera.target.y - gameplayTarget.y)).toBeLessThan(0.05);
    expect(camera.fov).toBeCloseTo(gameplayFov, 3);
  });

  it('re-grabs cleanly when a shot is released and re-opened mid-pull-out', () => {
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, makeMockPlayerMesh(), inputManager);
    settle(system);
    system.setDialogueShot({ position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 40 });
    settle(system);
    system.setDialogueShot(null);
    system.update(0.1);
    const midX = camera.position.x;

    system.setDialogueShot({ position: { x: 7, y: 3, z: 7 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 36 });
    system.update(0.05);
    // Continues from where it was, not from a stale cached pose.
    expect(camera.position.x).toBeGreaterThan(midX);
    expect(camera.position.x).toBeLessThan(7);
    settle(system);
    expect(camera.position.x).toBeCloseTo(7, 4);
  });

  it('re-blends a large reframe instead of cutting to the new shot', () => {
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, makeMockPlayerMesh(), inputManager);
    settle(system);
    system.setDialogueShot({ position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 40 });
    settle(system);

    // A node change swings the lens to the other shoulder.
    system.setDialogueShot({ position: { x: -4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 40 }, 0.45);
    system.update(0.05);
    // Not already at the new pose: the reframe is blending, not cutting.
    expect(camera.position.x).toBeGreaterThan(-4);
    expect(camera.position.x).toBeLessThan(4);
    settle(system);
    expect(camera.position.x).toBeCloseTo(-4, 3);
  });

  it('hides the listener for a phone sheet and restores visibility on release', () => {
    const player = makeMockPlayerMesh();
    player.isVisible = true;
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, player, inputManager);

    system.setDialogueShot({ position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 44 }, 0.6, { hidePlayer: true });
    system.update(1 / 60);
    expect(player.isVisible).toBe(false);

    system.setDialogueShot(null);
    settle(system);
    expect(player.isVisible).toBe(true);
  });

  it('reveals the first-person avatar for the shot and restores its exact visibility', () => {
    const player = makeMockPlayerMesh();
    player.isVisible = false;
    const camera = makeMockCamera();
    const system = new BabylonCameraSystem(makeMockScene(), camera, player, inputManager);
    (system as unknown as { _isFirstPerson: boolean })._isFirstPerson = true;

    system.setDialogueShot({ position: { x: 4, y: 3, z: 4 }, target: { x: 0, y: 2.5, z: 0 }, fovDeg: 40 });
    system.update(1 / 60);
    expect(player.isVisible).toBe(true);

    system.setDialogueShot(null);
    settle(system);
    expect(player.isVisible).toBe(false);
  });
});
