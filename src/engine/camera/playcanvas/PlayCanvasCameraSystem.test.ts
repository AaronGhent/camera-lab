import { describe, expect, it } from 'vitest';
import { BLEND_NORMAL, BoundingBox, Entity, Mat4, Quat, StandardMaterial, Vec3 } from 'playcanvas';
import type { MeshInstance, RenderComponent } from 'playcanvas';
import { PlayCanvasCameraSystem } from './PlayCanvasCameraSystem';
import { PlayCanvasFocusTarget, PlayCanvasMeshReference, PlayCanvasSceneQuery } from './PlayCanvasSceneQuery';
import { CameraMode } from '../core/types';

const input = () => ({
  getMouseDeltaX: () => 0,
  getMouseDeltaY: () => 0,
  isAiming: () => false,
});

function makeInstance() {
  const node = {
    enabled: true,
    parent: null,
    tags: { has: () => false },
    getGuid: () => 'box',
  };
  const instance = {
    aabb: new BoundingBox(new Vec3(0, 0, 5), new Vec3(0.5, 0.5, 0.5)),
    visible: true,
    node,
    material: { opacity: 1 },
    mesh: { id: 1 },
  } as unknown as MeshInstance;
  return instance;
}

function makeRoot(instance: MeshInstance): Entity {
  const render = { meshInstances: [instance] } as unknown as RenderComponent;
  return {
    findComponents: () => [render],
  } as unknown as Entity;
}

describe('PlayCanvasSceneQuery', () => {
  it('hits an AABB along a ray', () => {
    const query = new PlayCanvasSceneQuery(makeRoot(makeInstance()));
    const hit = query.raycast({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, 10);

    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeCloseTo(4.5, 5);
    expect(hit!.point.z).toBeCloseTo(4.5, 5);
  });

  it('reports line of sight and ceilings', () => {
    const query = new PlayCanvasSceneQuery(makeRoot(makeInstance()));
    expect(query.hasLineOfSight({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 })).toBe(true);
    expect(query.hasLineOfSight({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 })).toBe(false);
    expect(query.ceilingCheck({ x: 0, y: -5, z: 5 }, 10)).toBeCloseTo(4.5, 5);
  });

  it('enables blending while a material is faded', () => {
    const material = { opacity: 1, blendType: 0, depthWrite: true };
    const instance = makeInstance();
    (instance as unknown as { material: typeof material }).material = material;
    const reference = new PlayCanvasMeshReference(instance);

    reference.setOpacity(0.4);
    expect(material.opacity).toBe(0.4);
    expect(material.blendType).toBe(BLEND_NORMAL);
    expect(material.depthWrite).toBe(false);

    reference.setOpacity(1);
    expect(material.blendType).toBe(0);
    expect(material.depthWrite).toBe(true);
  });

  it('finds meshes between the camera and target', () => {
    const query = new PlayCanvasSceneQuery(makeRoot(makeInstance()));
    const meshes = query.findMeshesOnRay({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0.1);
    expect(meshes).toHaveLength(1);
  });

  it('restores blend state on a real StandardMaterial', () => {
    const material = new StandardMaterial();
    const originalBlend = material.blendType;
    const originalDepthWrite = material.depthWrite;

    const instance = makeInstance();
    (instance as unknown as { material: StandardMaterial }).material = material;
    const reference = new PlayCanvasMeshReference(instance);

    reference.setOpacity(0.35);
    expect(material.opacity).toBe(0.35);
    expect(material.blendType).toBe(BLEND_NORMAL);
    expect(material.depthWrite).toBe(false);
    expect(reference.getOpacity()).toBe(0.35);

    reference.setOpacity(1);
    expect(material.opacity).toBe(1);
    expect(material.blendType).toBe(originalBlend);
    expect(material.depthWrite).toBe(originalDepthWrite);
  });
});

interface FakeCameraEntity {
  camera: { fov: number; nearClip: number };
  enabled: boolean;
  setPosition(x: number, y: number, z: number): void;
  lookAt(x: number, y: number, z: number): void;
  lastPosition: Vec3;
  lastTarget: Vec3;
}

function makeCameraEntity(): FakeCameraEntity {
  const entity: FakeCameraEntity = {
    camera: { fov: 55, nearClip: 0.3 },
    enabled: true,
    lastPosition: new Vec3(),
    lastTarget: new Vec3(),
    setPosition(x, y, z) {
      entity.lastPosition.set(x, y, z);
    },
    lookAt(x, y, z) {
      entity.lastTarget.set(x, y, z);
    },
  };
  return entity;
}

function makeFollow(): Entity {
  return {
    enabled: true,
    getWorldTransform: () => new Mat4().setTRS(new Vec3(0, 0, 0), new Quat(), new Vec3(1, 1, 1)),
  } as unknown as Entity;
}

describe('PlayCanvasCameraSystem', () => {
  it('drives the camera and hides the follow entity in first person', () => {
    const cameraEntity = makeCameraEntity();
    const follow = makeFollow();
    const query = new PlayCanvasSceneQuery(makeRoot(makeInstance()));
    const system = new PlayCanvasCameraSystem(
      cameraEntity as unknown as Entity,
      follow,
      input(),
      { sceneQuery: query },
    );

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);
    expect(Number.isFinite(cameraEntity.lastPosition.x)).toBe(true);
    expect(cameraEntity.camera.nearClip).toBeCloseTo(0.3, 5);
    expect(cameraEntity.camera.fov).toBeCloseTo(55, 5);

    system.setMode(CameraMode.FirstPerson);
    for (let i = 0; i < 2; i += 1) system.update(1 / 60);
    expect(follow.enabled).toBe(false);
    expect(cameraEntity.camera.nearClip).toBeCloseTo(0.05, 5);
    expect(cameraEntity.lastPosition.y).toBeCloseTo(3.2, 2);
    expect(() => system.dispose()).not.toThrow();
  });

  it('pulls the camera in when a wall blocks the orbit', () => {
    const cameraEntity = makeCameraEntity();
    const follow = makeFollow();
    const wall = makeInstance();
    (wall.aabb as BoundingBox).center.set(0, 2, 4);
    (wall.aabb as BoundingBox).halfExtents.set(2, 2, 0.1);
    const query = new PlayCanvasSceneQuery(makeRoot(wall));
    const system = new PlayCanvasCameraSystem(
      cameraEntity as unknown as Entity,
      follow,
      input(),
      { sceneQuery: query },
    );

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);
    expect(Math.abs(cameraEntity.lastPosition.z)).toBeLessThan(4);
  });

  it('locks onto a PlayCanvasFocusTarget and releases the lock', () => {
    const cameraEntity = makeCameraEntity();
    const follow = makeFollow();
    const system = new PlayCanvasCameraSystem(
      cameraEntity as unknown as Entity,
      follow,
      input(),
    );

    const transform = new Mat4().setTRS(new Vec3(2, 1, -3), new Quat(), new Vec3(1, 1, 1));
    const prop = {
      enabled: true,
      getGuid: () => 'focus-prop',
      getWorldTransform: () => transform,
    } as unknown as Entity;
    const target = new PlayCanvasFocusTarget(prop);

    expect(system.tryLockOn([target])).toBe(true);
    expect(system.rig.focusSystem.lockTarget).toBe(target);

    for (let i = 0; i < 60; i += 1) system.update(1 / 60);
    expect(system.rig.focusSystem.isLocked).toBe(true);
    expect(system.rig.focusSystem.lockTarget).toBe(target);
    expect(Number.isFinite(cameraEntity.lastPosition.x)).toBe(true);
    expect(Number.isFinite(cameraEntity.lastPosition.y)).toBe(true);
    expect(Number.isFinite(cameraEntity.lastPosition.z)).toBe(true);

    system.releaseLock();
    expect(system.rig.focusSystem.isLocked).toBe(false);
    expect(system.rig.focusSystem.lockTarget).toBeNull();
    system.dispose();
  });
});
