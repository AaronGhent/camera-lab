import { describe, expect, it, vi } from 'vitest';
import {
  CameraRig,
  type CameraFrame,
  type CameraRigBackend,
  type CameraRigInput,
} from './CameraRig';
import { CameraMode } from './types';

const input = (): CameraRigInput => ({
  getMouseDeltaX: () => 0,
  getMouseDeltaY: () => 0,
  isAiming: () => false,
});

interface FakeBackend extends CameraRigBackend {
  position: { x: number; y: number; z: number };
  frames: CameraFrame[];
  visible: boolean[];
  restored: number;
  occlusion?: (desired: { x: number; y: number; z: number }) => { x: number; y: number; z: number };
}

function makeBackend(position = { x: 0, y: 0, z: 0 }): FakeBackend {
  const backend: FakeBackend = {
    frames: [],
    visible: [],
    restored: 0,
    position,
    getFollowPosition() {
      return backend.position;
    },
    getFollowHeadingDeg() {
      return 0;
    },
    setFollowVisible(visible: boolean) {
      backend.visible.push(visible);
    },
    applyFrame(frame: CameraFrame) {
      backend.frames.push(frame);
    },
    resolveOcclusion(desired, _pivot) {
      return backend.occlusion ? backend.occlusion(desired) : desired;
    },
    restoreDithering() {
      backend.restored += 1;
    },
  };
  return backend;
}

const distance = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function run(rig: CameraRig, frames = 60): void {
  for (let i = 0; i < frames; i += 1) rig.update(1 / 60);
}

describe('CameraRig', () => {
  it('produces a finite third-person frame at the active profile FOV', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig);

    const frame = backend.frames.at(-1)!;
    expect(Number.isFinite(frame.position.x)).toBe(true);
    expect(Number.isFinite(frame.position.y)).toBe(true);
    expect(Number.isFinite(frame.position.z)).toBe(true);
    expect(frame.fovDeg).toBeCloseTo(55, 5);
    expect(frame.nearPlane).toBeCloseTo(0.3, 5);
    expect(distance(frame.position, { x: 0, y: 0, z: 0 })).toBeGreaterThan(1);
  });

  it('hides the follow object and tightens the near plane in first person', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setMode(CameraMode.FirstPerson);
    run(rig, 2);

    const frame = backend.frames.at(-1)!;
    expect(backend.visible.at(-1)).toBe(false);
    expect(frame.nearPlane).toBeCloseTo(0.05, 5);
    expect(frame.position.y).toBeCloseTo(3.2, 2);
  });

  it('eases crouch changes instead of snapping', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setMode(CameraMode.FirstPerson);
    run(rig, 5);
    const standingY = backend.frames.at(-1)!.position.y;

    rig.setCrouchAmount(1);
    rig.update(1 / 60);
    const firstY = backend.frames.at(-1)!.position.y;
    expect(firstY).toBeLessThan(standingY);
    expect(standingY - firstY).toBeLessThan(0.45);

    run(rig, 120);
    const crouchedY = backend.frames.at(-1)!.position.y;
    expect(crouchedY).toBeLessThan(firstY);
    expect(standingY - crouchedY).toBeCloseTo(0.9, 1);
  });

  it('moves the camera farther out for the far preset', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig, 180);
    const medium = distance(backend.frames.at(-1)!.position, backend.position);

    rig.setThirdPersonPreset('far');
    run(rig, 180);
    const far = distance(backend.frames.at(-1)!.position, backend.position);

    expect(far).toBeGreaterThan(medium + 1);
  });

  it('lets the backend pull the camera in for occlusion', () => {
    const backend = makeBackend();
    backend.occlusion = () => ({ x: 0, y: 2, z: 2 });
    const rig = new CameraRig(backend, input());
    run(rig, 5);

    const frame = backend.frames.at(-1)!;
    expect(frame.position).toEqual({ x: 0, y: 2, z: 2 });
  });

  it('blends into and out of a dialogue pose', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig, 5);

    rig.setDialogueShot({
      position: { x: 1, y: 2, z: 3 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 32,
    }, 0);
    rig.update(1 / 60);
    expect(backend.frames.at(-1)!.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(backend.frames.at(-1)!.fovDeg).toBeCloseTo(32, 5);

    rig.setDialogueShot(null, 0);
    rig.update(1 / 60);
    expect(backend.frames.at(-1)!.position).not.toEqual({ x: 1, y: 2, z: 3 });
  });

  it('reports an active profile blend', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig, 2);
    expect(rig.isTransitioning).toBe(false);

    rig.pushProfile('combat', 10, 0.5);
    rig.update(1 / 60);
    expect(rig.isTransitioning).toBe(true);

    run(rig, 60);
    expect(rig.isTransitioning).toBe(false);
  });

  it('initializes cinematic framing when entering by setMode', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setMode(CameraMode.Cinematic);
    rig.update(1 / 60);
    expect(backend.frames.at(-1)!.fovDeg).toBeGreaterThan(0);
  });

  it('levels and unlocks the view when entering first person', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setRotation(40, 45, 0);
    run(rig, 2);
    rig.setMode(CameraMode.FirstPerson);
    rig.update(1 / 60);
    const frame = backend.frames.at(-1)!;
    expect(frame.target.y).toBeCloseTo(frame.position.y, 5);
  });

  it('shows the avatar for a dialogue shot started in first person', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setMode(CameraMode.FirstPerson);
    rig.update(1 / 60);
    expect(backend.visible.at(-1)).toBe(false);

    rig.setDialogueShot({
      position: { x: 1, y: 2, z: 3 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 32,
    }, 0);
    rig.update(1 / 60);
    expect(backend.visible.at(-1)).toBe(true);

    rig.setDialogueShot(null, 0);
    rig.update(1 / 60);
    expect(backend.visible.at(-1)).toBe(false);
  });

  it('re-grabs a dialogue shot during its blend-out', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    const first = {
      position: { x: 1, y: 2, z: 3 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 32,
    };
    const second = {
      position: { x: 3, y: 4, z: 5 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 28,
    };
    rig.setDialogueShot(first, 0);
    rig.update(1 / 60);
    rig.setDialogueShot(null, 1);
    rig.update(1 / 60);
    rig.setDialogueShot(second, 0);
    rig.update(1 / 60);
    expect(backend.frames.at(-1)!.position).toEqual(second.position);
  });

  it('clears the isometric profile when leaving isometric mode', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setMode(CameraMode.Isometric, 0);
    rig.update(1 / 60);
    expect(rig.profileStack.activeProfile.name).toBe('isometric');
    rig.setMode(CameraMode.ThirdPerson, 0);
    rig.update(1 / 60);
    expect(rig.profileStack.activeProfile.name).not.toBe('isometric');
  });

  it('restores faded props when dithering is skipped', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig, 2);
    const before = backend.restored;
    rig.setMode(CameraMode.FirstPerson);
    rig.update(1 / 60);
    expect(backend.restored).toBeGreaterThan(before);
  });

  it('restores follow visibility after a dialogue that hides the player', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setDialogueShot({
      position: { x: 1, y: 2, z: 3 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 32,
    }, 0, { hidePlayer: true });
    rig.update(1 / 60);
    expect(backend.visible.at(-1)).toBe(false);

    rig.setDialogueShot(null, 0);
    rig.update(1 / 60);
    expect(backend.visible.at(-1)).toBe(true);
  });

  it('clamps the camera above the ground', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input(), { getGroundHeight: () => 10 });
    run(rig, 2);
    expect(backend.frames.at(-1)!.position.y).toBeGreaterThanOrEqual(10.5);
  });

  it('switches to the tight-space profile without stopping the frame', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    rig.setTightSpace(true, 0);
    run(rig, 120);
    const tight = distance(backend.frames.at(-1)!.position, backend.position);

    rig.setTightSpace(false, 0);
    run(rig, 120);
    const normal = distance(backend.frames.at(-1)!.position, backend.position);
    expect(tight).toBeLessThan(normal);
  });

  it('keeps updating when the input adapter throws', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, {
      getMouseDeltaX: () => {
        throw new Error('input unavailable');
      },
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    });
    expect(() => run(rig, 3)).not.toThrow();
    expect(backend.frames).toHaveLength(3);
  });

  it('keeps updating when the scene query throws', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input(), {
      sceneQuery: {
        raycast: vi.fn(),
        raycastCone: vi.fn(() => []),
        findMeshesOnRay: vi.fn(() => []),
        hasLineOfSight: vi.fn(() => true),
        ceilingCheck: () => {
          throw new Error('no scene');
        },
      },
    });
    expect(() => run(rig, 3)).not.toThrow();
    expect(backend.frames).toHaveLength(3);
  });
});
