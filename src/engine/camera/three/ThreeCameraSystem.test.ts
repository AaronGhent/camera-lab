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
import { ThreeSceneQuery } from './ThreeSceneQuery';
import { CameraMode } from '../core/types';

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
});
