import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ArcRotateCamera, MeshBuilder, NullEngine, Scene, Vector3 } from '@babylonjs/core';
import { AdvancedDynamicTexture } from '@babylonjs/gui';
import { PhotoMode, type PhotoPose } from './PhotoMode';
import type { InputManager } from '../../core/InputManager';

describe('PhotoMode', () => {
  let engine: NullEngine;
  let scene: Scene;
  let camera: ArcRotateCamera;
  let photo: PhotoMode;
  const input: InputManager = {
    state: {
      forward: false,
      back: false,
      left: false,
      right: false,
      sprint: false,
      jump: false,
      crouch: false,
      lookX: 0,
      lookY: 0,
    },
  };

  beforeEach(() => {
    engine = new NullEngine();
    scene = new Scene(engine);
    camera = new ArcRotateCamera('cam', 0, 1, 10, Vector3.Zero(), scene);
    camera.minZ = 0.3;
    const player = MeshBuilder.CreateBox('playerRoot', { size: 2 }, scene);
    player.position.set(0, 1, 0);
    photo = new PhotoMode({
      scene,
      camera,
      inputManager: input,
      getPlayerRoot: () => player,
    });
  });

  afterEach(() => {
    photo.dispose();
    scene.dispose();
    engine.dispose();
  });

  it('frames a named mesh from a named view and fits its bounds', () => {
    const tower = MeshBuilder.CreateBox('tower', { width: 2, height: 10, depth: 2 }, scene);
    tower.position.set(20, 5, -4);
    tower.computeWorldMatrix(true);

    const pose = photo.frame('tower', { view: 'right' }) as PhotoPose;
    expect(photo.isActive).toBe(true);
    expect(pose.target).toMatchObject({ x: 20, y: 5, z: -4 });
    // 'right' = camera on the +X side at 15° elevation
    expect(pose.position.x).toBeGreaterThan(20);
    expect(pose.position.y).toBeGreaterThan(5);
    const d = Vector3.Distance(
      new Vector3(pose.position.x, pose.position.y, pose.position.z),
      new Vector3(20, 5, -4),
    );
    // The 10-unit-tall tower must fit: distance ≥ its bounding radius.
    expect(d).toBeGreaterThan(5);
  });

  it('returns a readable error for unknown targets instead of throwing', () => {
    expect(photo.frame('does-not-exist')).toMatch(/target not found/);
    expect(photo.isActive).toBe(false);
  });

  it('hides GUI layers and the player, then restores everything on exit', () => {
    const gui = AdvancedDynamicTexture.CreateFullscreenUI('hud', true, scene);
    const layer = gui.layer!;
    const player = scene.getMeshByName('playerRoot')!;
    const fovBefore = camera.fov;

    photo.enter({ hud: false, player: false });
    expect(layer.isEnabled).toBe(false);
    expect(player.isVisible).toBe(false);
    photo.setFov(30);
    expect(camera.minZ).toBeLessThanOrEqual(0.05);

    photo.exit();
    expect(layer.isEnabled).toBe(true);
    expect(player.isVisible).toBe(true);
    expect(camera.fov).toBeCloseTo(fovBefore, 6);
    expect(camera.minZ).toBe(0.3);
    gui.dispose();
  });

  it('setPose places the camera exactly and reports plain JSON', () => {
    const pose = photo.setPose({ position: [1, 2, 3], target: { x: 4, y: 2, z: 3 }, fovDeg: 40 });
    expect(pose).toEqual({ position: { x: 1, y: 2, z: 3 }, target: { x: 4, y: 2, z: 3 }, fovDeg: 40 });
    expect(JSON.parse(JSON.stringify(photo.getPose()))).toEqual(pose);
  });

  it('poses beyond the gameplay radius limit are not clamped, and limits restore on exit', () => {
    camera.upperRadiusLimit = 30;
    const pose = photo.setPose({ position: [0, 0, 60], target: [0, 0, 0] });
    camera.computeWorldMatrix(true);
    expect(pose.position.z).toBeCloseTo(60, 3);
    photo.exit();
    expect(camera.upperRadiusLimit).toBe(30);
  });

  it('enters locked and holds the pose while fly input is applied', () => {
    photo.enter({ lock: true });
    expect(photo.isLocked).toBe(true);
    const state = input.state as Record<string, unknown>;
    state.forward = true;
    const before = photo.getPose();
    for (let i = 0; i < 20; i++) photo.update(1 / 60);
    expect(photo.getPose()).toEqual(before);

    photo.unlock();
    expect(photo.isLocked).toBe(false);
    for (let i = 0; i < 20; i++) photo.update(1 / 60);
    expect(photo.getPose().position).not.toEqual(before.position);

    // A pose set after unlocking still locks the camera, so composed shots
    // cannot drift from later input.
    photo.setPose({ position: [5, 5, 5], target: [0, 0, 0] });
    expect(photo.isLocked).toBe(true);
  });

  it('lock() enters photo mode when inactive and freezes the camera', () => {
    expect(photo.isActive).toBe(false);
    photo.lock();
    expect(photo.isActive).toBe(true);
    expect(photo.isLocked).toBe(true);
  });
});
