/**
 * Camera_Cycle order (task 21.1): near, mid, far, first person, isometric,
 * cinematic, then back to near. Runs the real BabylonCameraSystem against a
 * fake camera, player mesh and scene.
 *
 * Validates: Requirements 11.1, 11.4
 */
import { describe, it, expect, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core';
import type { AbstractMesh, ArcRotateCamera, Scene } from '@babylonjs/core';
import { BabylonCameraSystem } from './BabylonCameraSystem';

function createSystem() {
  const scene = {
    pickWithRay: vi.fn().mockReturnValue({ hit: false, pickedPoint: null }),
    multiPickWithRay: vi.fn().mockReturnValue([]),
  } as unknown as Scene;
  const camera = {
    position: new Vector3(),
    fov: 1.0,
    minZ: 1,
    setTarget: vi.fn(),
    rebuildAnglesAndRadius: vi.fn(),
    detachControl: vi.fn(),
  } as unknown as ArcRotateCamera;
  const position = new Vector3(5, 0, 5);
  const playerMesh = {
    position,
    isVisible: true,
    getAbsolutePosition: () => position,
  } as unknown as AbstractMesh;
  const system = new BabylonCameraSystem(scene, camera, playerMesh, {
    getMouseDeltaX: () => 0,
    getMouseDeltaY: () => 0,
    isAiming: () => false,
  });
  const run = (frames: number) => { for (let i = 0; i < frames; i++) system.update(1 / 60); };
  const activeProfile = () => system.profileStack.activeProfile.name;
  const elevationDeg = () => {
    const calls = (camera.setTarget as unknown as { mock: { calls: Vector3[][] } }).mock.calls;
    const t = calls[calls.length - 1][0];
    const d = camera.position.subtract(t);
    return (Math.atan2(d.y, Math.hypot(d.x, d.z)) * 180) / Math.PI;
  };
  return { system, camera, playerMesh, run, activeProfile, elevationDeg };
}

describe('BabylonCameraSystem — Camera_Cycle order', () => {
  it('starts on mid and steps far, first person, isometric, cinematic, near, mid', () => {
    const { system, camera, playerMesh, run } = createSystem();
    expect(system.cycleStep).toBe('medium');
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      system.cycleThirdPerson();
      run(2);
      seen.push(system.cycleStep);
    }
    expect(seen).toEqual(['far', 'first-person', 'isometric', 'cinematic', 'close', 'medium']);
    expect(system.activeMode).toBe('third-person');
    expect(camera.minZ).toBe(BabylonCameraSystem.NEAR_PLANE_THIRD_PERSON);
    expect(playerMesh.isVisible).toBe(true);
  });

  it('reports the game mode for every step', () => {
    const { system, camera, playerMesh, run } = createSystem();
    const modes: Record<string, string> = {};
    for (let i = 0; i < 6; i++) {
      system.cycleThirdPerson();
      run(2);
      modes[system.cycleStep] = system.activeMode;
      if (system.cycleStep === 'first-person') {
        expect(camera.minZ).toBe(BabylonCameraSystem.NEAR_PLANE_FIRST_PERSON);
        expect(playerMesh.isVisible).toBe(false);
      }
    }
    expect(modes).toEqual({
      far: 'third-person',
      'first-person': 'first-person',
      isometric: 'isometric',
      cinematic: 'cinematic',
      close: 'third-person',
      medium: 'third-person',
    });
  });

  it('wraps after a full lap back to the first step it started from, any number of laps', () => {
    const { system, activeProfile } = createSystem();
    for (let lap = 0; lap < 3; lap++) {
      for (let i = 0; i < BabylonCameraSystem.CYCLE_ORDER.length; i++) system.cycleThirdPerson();
      expect(system.cycleStep).toBe('medium');
      expect(system.activeMode).toBe('third-person');
      expect(activeProfile()).toBe('exploration-medium');
    }
  });

  it('puts the isometric view high, and restores the angles captured on entry', () => {
    const { system, run, elevationDeg } = createSystem();
    run(120);
    system.cycleThirdPerson(); // far
    system.cycleThirdPerson(); // first person
    run(2);
    const beforeIsometric = elevationDeg();
    system.cycleThirdPerson(); // isometric
    run(180);
    expect(system.cycleStep).toBe('isometric');
    expect(elevationDeg()).toBeGreaterThan(45);
    system.cycleThirdPerson(); // cinematic
    system.cycleThirdPerson(); // near
    system.cycleThirdPerson(); // mid
    run(180);
    expect(elevationDeg()).toBeCloseTo(beforeIsometric, 0);
  });

  it('leaves no stale cycle profile behind: only the active step has one', () => {
    const { system, activeProfile } = createSystem();
    const profiles: string[] = [];
    for (let i = 0; i < 6; i++) {
      system.cycleThirdPerson();
      profiles.push(activeProfile());
    }
    expect(profiles[0]).toBe('exploration-far');
    expect(profiles[2]).toBe('isometric');
    expect(profiles[3]).toBe('cinematic');
    expect(profiles[4]).toBe('exploration-close');
    expect(profiles[5]).toBe('exploration-medium');
  });

  it('a press while an idle (toggled) cinematic runs returns to near', () => {
    const { system, run } = createSystem();
    system.toggleCinematic(); // what the idle timer calls
    run(60);
    expect(system.activeMode).toBe('cinematic');
    system.cycleThirdPerson();
    run(2);
    expect(system.cycleStep).toBe('close');
    expect(system.activeMode).toBe('third-person');
  });

  it('a cinematic left by the old toggle (dialogue, input) does not skip a step on the next press', () => {
    const { system, run } = createSystem();
    for (let i = 0; i < 4; i++) system.cycleThirdPerson(); // far, first person, isometric, cinematic
    run(2);
    expect(system.activeMode).toBe('cinematic');
    system.toggleCinematic(); // the input break
    run(2);
    expect(system.activeMode).toBe('third-person');
    system.cycleThirdPerson();
    expect(system.cycleStep).toBe('far'); // from the mid framing it fell back to
  });
});
