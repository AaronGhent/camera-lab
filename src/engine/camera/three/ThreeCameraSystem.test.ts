import { describe, expect, it } from 'vitest';
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  Object3D,
} from 'three';
import { ThreeCameraSystem } from './ThreeCameraSystem';
import { ThreeFocusTarget, ThreeSceneQuery } from './ThreeSceneQuery';
import { CameraMode, type CameraAnimation, type SplinePath } from '../core/types';

const input = () => ({
  getMouseDeltaX: () => 0,
  getMouseDeltaY: () => 0,
  isAiming: () => false,
});

function makeScene() {
  const scene = new Scene();
  const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  box.position.set(0, 0, 5);
  scene.add(box);
  scene.updateMatrixWorld(true);
  return { scene, box };
}

describe('ThreeSceneQuery', () => {
  it('hits a mesh along a ray', () => {
    const { scene } = makeScene();
    const query = new ThreeSceneQuery(scene);
    const hit = query.raycast({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, 10);

    expect(hit).not.toBeNull();
    expect(hit!.distance).toBeCloseTo(4.5, 5);
    expect(hit!.point.z).toBeCloseTo(4.5, 5);
  });

  it('reports line of sight through clear space and blocks through geometry', () => {
    const { scene } = makeScene();
    const query = new ThreeSceneQuery(scene);

    expect(query.hasLineOfSight({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 2 })).toBe(true);
    expect(query.hasLineOfSight({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 })).toBe(false);
  });

  it('finds meshes between the camera and target and honours exclusions', () => {
    const { scene, box } = makeScene();
    const query = new ThreeSceneQuery(scene);
    const meshes = query.findMeshesOnRay({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0.1);
    expect(meshes).toHaveLength(1);

    const excluded = new ThreeSceneQuery(scene, { excludedObjects: [box] });
    expect(
      excluded.findMeshesOnRay({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0.1),
    ).toHaveLength(0);
  });

  it('honours the sweep radius for off-axis props', () => {
    const scene = new Scene();
    const box = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    box.position.set(1, 0, 5);
    scene.add(box);
    scene.updateMatrixWorld(true);

    const query = new ThreeSceneQuery(scene);
    expect(query.findMeshesOnRay({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0)).toHaveLength(0);
    expect(query.findMeshesOnRay({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, 0.6)).toHaveLength(1);
  });

  it('detects a ceiling above the origin', () => {
    const { scene } = makeScene();
    const query = new ThreeSceneQuery(scene);
    expect(query.ceilingCheck({ x: 0, y: -5, z: 5 }, 10)).toBeCloseTo(4.5, 5);
  });
});

describe('ThreeCameraSystem', () => {
  it('drives the camera and hides the follow object in first person', () => {
    const { scene } = makeScene();
    const follow = new Object3D();
    scene.add(follow);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    const query = new ThreeSceneQuery(scene, { excludedObjects: [follow] });
    const system = new ThreeCameraSystem(camera, follow, input(), { sceneQuery: query });

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);
    expect(Number.isFinite(camera.position.x)).toBe(true);
    expect(camera.near).toBeCloseTo(0.3, 5);
    expect(camera.fov).toBeCloseTo(55, 5);

    system.setMode(CameraMode.FirstPerson);
    for (let i = 0; i < 2; i += 1) system.update(1 / 60);
    expect(follow.visible).toBe(false);
    expect(camera.near).toBeCloseTo(0.05, 5);
    expect(camera.position.y).toBeCloseTo(3.2, 2);
    expect(() => system.dispose()).not.toThrow();
  });

  it('pulls the camera in when a wall blocks the orbit', () => {
    const { scene } = makeScene();
    const follow = new Object3D();
    scene.add(follow);
    const wall = new Mesh(new BoxGeometry(4, 4, 0.2), new MeshBasicMaterial());
    wall.position.set(0, 2, 4);
    scene.add(wall);
    scene.updateMatrixWorld(true);

    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    const query = new ThreeSceneQuery(scene, { excludedObjects: [follow] });
    const system = new ThreeCameraSystem(camera, follow, input(), { sceneQuery: query });

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);
    expect(camera.position.z).toBeLessThan(4);
  });

  it('locks onto a ThreeFocusTarget and releases the lock', () => {
    const scene = new Scene();
    const follow = new Object3D();
    scene.add(follow);
    const prop = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    prop.position.set(3, 1, -4);
    scene.add(prop);
    scene.updateMatrixWorld(true);

    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    const system = new ThreeCameraSystem(camera, follow, input());
    const target = new ThreeFocusTarget(prop);

    expect(system.tryLockOn([target])).toBe(true);
    expect(system.rig.focusSystem.lockTarget).toBe(target);

    for (let i = 0; i < 60; i += 1) system.update(1 / 60);
    expect(system.rig.focusSystem.isLocked).toBe(true);
    expect(system.rig.focusSystem.lockTarget).toBe(target);
    expect(Number.isFinite(camera.position.x)).toBe(true);
    expect(Number.isFinite(camera.position.y)).toBe(true);
    expect(Number.isFinite(camera.position.z)).toBe(true);

    system.releaseLock();
    expect(system.rig.focusSystem.isLocked).toBe(false);
    expect(system.rig.focusSystem.lockTarget).toBeNull();
    system.dispose();
  });

  it('plays and stops a keyframe camera animation', () => {
    const scene = new Scene();
    const follow = new Object3D();
    scene.add(follow);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    const system = new ThreeCameraSystem(camera, follow, input());

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);

    const animation: CameraAnimation = {
      name: 'dolly-in',
      duration: 1,
      blendInDuration: 0.1,
      blendOutDuration: 0.1,
      loop: false,
      keyframes: [
        { time: 0, positionOffset: { x: 0, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 0 },
        { time: 1, positionOffset: { x: 2, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 5 },
      ],
    };

    let interrupted = false;
    const id = system.playAnimation(animation, undefined, () => {
      interrupted = true;
    });
    expect(typeof id).toBe('string');
    expect(system.rig.cameraAnimationSystem.activeAnimations).toHaveLength(1);

    for (let i = 0; i < 5; i += 1) system.update(0.1);
    expect(system.rig.cameraAnimationSystem.activeAnimations[0].progress).toBeCloseTo(0.5, 5);
    expect(camera.fov).toBeGreaterThan(55);
    expect(Number.isFinite(camera.position.x)).toBe(true);

    system.stopAnimation(id);
    expect(interrupted).toBe(true);
    expect(system.rig.cameraAnimationSystem.activeAnimations).toHaveLength(0);
    system.dispose();
  });

  it('delegates a timed spline and exits it', () => {
    const scene = new Scene();
    const follow = new Object3D();
    scene.add(follow);
    const camera = new PerspectiveCamera(60, 1, 0.1, 1000);
    const system = new ThreeCameraSystem(camera, follow, input());

    for (let i = 0; i < 120; i += 1) system.update(1 / 60);
    const start = camera.position.clone();

    const spline: SplinePath = {
      controlPoints: [
        { x: 0, y: 3, z: 0 },
        { x: 4, y: 3, z: 4 },
        { x: 8, y: 3, z: 0 },
      ],
      segmentDurations: [0.5, 0.5],
    };
    system.enterTimedSpline(spline);
    expect(system.rig.splineController.isActive).toBe(true);
    expect(system.rig.splineController.isTimed).toBe(true);

    for (let i = 0; i < 30; i += 1) system.update(1 / 60);
    expect(system.rig.splineController.isActive).toBe(true);
    expect(camera.position.distanceTo(start)).toBeGreaterThan(0.5);
    expect(Number.isFinite(camera.position.z)).toBe(true);

    system.exitSpline();
    expect(system.rig.splineController.isActive).toBe(false);
    system.dispose();
  });
});
