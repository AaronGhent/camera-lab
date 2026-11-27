/**
 * Parity guard: BabylonCameraSystem vs CameraRig.
 *
 * Both runtimes receive the same follow position and input. These tests compare
 * intent-level behaviour (where the camera ends up, which way distances move,
 * eye height, near plane, cinematic FOV, transition state), not exact floats.
 * They are a drift alarm for the migration in docs/guide/adapters.md, not an
 * assertion that the two orchestrators are line-for-line equivalent.
 */

import { describe, it, expect, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';
import {
  CameraRig,
  type CameraFrame,
  type CameraRigBackend,
  type CameraRigInput,
} from '../core/CameraRig';
import type { Scene, ArcRotateCamera, AbstractMesh } from '@babylonjs/core';

const RAD_TO_DEG = 180 / Math.PI;
const DT = 1 / 60;
/** 3 s at 60 Hz: long enough for follow smoothing and profile blends to settle. */
const SETTLE_FRAMES = 180;
const PLAYER_START = new Vector3(5, 0, 5);

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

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

function makeMockPlayerMesh(position: Vector3): AbstractMesh {
  return {
    position,
    isVisible: true,
    getAbsolutePosition: () => position,
  } as unknown as AbstractMesh;
}

function makeInput(): CameraRigInput {
  return {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  };
}

interface RigHarness {
  rig: CameraRig;
  backend: CameraRigBackend & { frames: CameraFrame[] };
}

function makeRig(follow: Vector3): RigHarness {
  const frames: CameraFrame[] = [];
  const backend: CameraRigBackend & { frames: CameraFrame[] } = {
    frames,
    getFollowPosition: () => ({ x: follow.x, y: follow.y, z: follow.z }),
    getFollowHeadingDeg: () => 0,
    setFollowVisible: () => {},
    applyFrame: (frame) => frames.push(frame),
  };
  return { rig: new CameraRig(backend, makeInput()), backend };
}

interface BabylonHarness {
  system: BabylonCameraSystem;
  camera: ArcRotateCamera;
  playerMesh: AbstractMesh;
}

function makeBabylonSystem(playerPosition: Vector3): BabylonHarness {
  const scene = makeMockScene();
  const camera = makeMockCamera();
  const playerMesh = makeMockPlayerMesh(playerPosition);
  const system = new BabylonCameraSystem(scene, camera, playerMesh, makeInput());
  return { system, camera, playerMesh };
}

function runBabylon(harness: BabylonHarness, frames: number): void {
  for (let i = 0; i < frames; i += 1) harness.system.update(DT);
}

function runRig(harness: RigHarness, frames: number): void {
  for (let i = 0; i < frames; i += 1) harness.rig.update(DT);
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function lastFrame(harness: RigHarness): CameraFrame {
  const frame = harness.backend.frames.at(-1);
  if (!frame) throw new Error('CameraRig produced no frame');
  return frame;
}

describe('BabylonCameraSystem / CameraRig parity', () => {
  it('third person settles within a comparable distance of the follow point', () => {
    // Tolerance: medium preset distance is 8 u, plus shoulder and pivot height.
    // A settled lens should sit 4–14 u from the feet; anything outside means the
    // two pipelines disagree about the framing contract, not about smoothing.
    const MIN_DISTANCE = 4;
    const MAX_DISTANCE = 14;

    const babylon = makeBabylonSystem(PLAYER_START.clone());
    runBabylon(babylon, SETTLE_FRAMES);

    const rig = makeRig(PLAYER_START.clone());
    runRig(rig, SETTLE_FRAMES);

    const bPos = babylon.camera.position;
    const rPos = lastFrame(rig).position;

    for (const pos of [bPos, rPos]) {
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
      expect(Number.isFinite(pos.z)).toBe(true);
      const d = distance(pos, PLAYER_START);
      expect(d).toBeGreaterThan(MIN_DISTANCE);
      expect(d).toBeLessThan(MAX_DISTANCE);
    }

    // The two settled poses should also be broadly comparable, not merely both
    // inside the window above.
    expect(distance(bPos, rPos)).toBeLessThan(3);
  });

  it('far preset increases camera distance relative to medium in both runtimes', () => {
    const babylon = makeBabylonSystem(PLAYER_START.clone());
    runBabylon(babylon, SETTLE_FRAMES);
    const bMedium = distance(babylon.camera.position, PLAYER_START);

    const rig = makeRig(PLAYER_START.clone());
    runRig(rig, SETTLE_FRAMES);
    const rMedium = distance(lastFrame(rig).position, PLAYER_START);

    babylon.system.cycleThirdPerson();
    runBabylon(babylon, SETTLE_FRAMES);
    const bFar = distance(babylon.camera.position, PLAYER_START);

    rig.rig.cycleThirdPerson();
    runRig(rig, SETTLE_FRAMES);
    const rFar = distance(lastFrame(rig).position, PLAYER_START);

    expect(bFar).toBeGreaterThan(bMedium + 1);
    expect(rFar).toBeGreaterThan(rMedium + 1);
  });

  it('first person eye height is 3.2 u and both use the same near plane', () => {
    const babylon = makeBabylonSystem(PLAYER_START.clone());
    runBabylon(babylon, SETTLE_FRAMES);
    babylon.system.toggleFirstPerson();
    runBabylon(babylon, SETTLE_FRAMES);

    const rig = makeRig(PLAYER_START.clone());
    runRig(rig, SETTLE_FRAMES);
    rig.rig.toggleFirstPerson();
    runRig(rig, SETTLE_FRAMES);

    const bEye = babylon.camera.position.y - PLAYER_START.y;
    const rFrame = lastFrame(rig);
    const rEye = rFrame.position.y - PLAYER_START.y;

    expect(bEye).toBeCloseTo(BabylonCameraSystem.FIRST_PERSON_EYE_HEIGHT, 1);
    expect(rEye).toBeCloseTo(3.2, 1);
    expect(rFrame.nearPlane).toBe(BabylonCameraSystem.NEAR_PLANE_FIRST_PERSON);
    expect((babylon.camera as unknown as { minZ: number }).minZ)
      .toBe(BabylonCameraSystem.NEAR_PLANE_FIRST_PERSON);
  });

  it('cinematic produces a positive finite FOV in both runtimes', () => {
    const babylon = makeBabylonSystem(PLAYER_START.clone());
    runBabylon(babylon, 30);
    babylon.system.toggleCinematic();
    runBabylon(babylon, 60);

    const rig = makeRig(PLAYER_START.clone());
    runRig(rig, 30);
    rig.rig.toggleCinematic();
    runRig(rig, 60);

    const bFovDeg = babylon.camera.fov * RAD_TO_DEG;
    const rFovDeg = lastFrame(rig).fovDeg;

    expect(Number.isFinite(bFovDeg)).toBe(true);
    expect(Number.isFinite(rFovDeg)).toBe(true);
    expect(bFovDeg).toBeGreaterThan(0);
    expect(rFovDeg).toBeGreaterThan(0);
    // Both open on the same first cinematic shot (40°); allow blending slack.
    expect(bFovDeg).toBeCloseTo(rFovDeg, 0);
  });

  it('profile push reports transitioning after a 0.5 s blend, then settles', () => {
    const babylon = makeBabylonSystem(PLAYER_START.clone());
    runBabylon(babylon, 2);

    const rig = makeRig(PLAYER_START.clone());
    runRig(rig, 2);

    babylon.system.pushProfile('combat', 10, 0.5);
    rig.rig.pushProfile('combat', 10, 0.5);

    babylon.system.update(DT);
    rig.rig.update(DT);
    expect(babylon.system.isTransitioning).toBe(true);
    expect(rig.rig.isTransitioning).toBe(true);

    runBabylon(babylon, 60);
    runRig(rig, 60);
    expect(babylon.system.isTransitioning).toBe(false);
    expect(rig.rig.isTransitioning).toBe(false);
  });
});
