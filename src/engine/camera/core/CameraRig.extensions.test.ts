import { describe, expect, it } from 'vitest';
import {
  CameraRig,
  type CameraFrame,
  type CameraRigBackend,
  type CameraRigInput,
} from './CameraRig';
import { CameraMode } from './types';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';
import type { CinematicSequence } from './CinematicSequence';

const input = (): CameraRigInput => ({
  getMouseDeltaX: () => 0,
  getMouseDeltaY: () => 0,
  isAiming: () => false,
});

function makeBackend(): CameraRigBackend & {
  position: { x: number; y: number; z: number };
  frames: CameraFrame[];
  visible: boolean[];
} {
  const backend = {
    position: { x: 0, y: 0, z: 0 },
    frames: [] as CameraFrame[],
    visible: [] as boolean[],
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
    resolveOcclusion(desired: { x: number; y: number; z: number }) {
      return backend._resolve ? backend._resolve(desired) : desired;
    },
    _resolve: undefined as
      | ((desired: { x: number; y: number; z: number }, pivot: { x: number; y: number; z: number }) => {
          x: number;
          y: number;
          z: number;
        })
      | undefined,
  };
  // Capture pivot through the resolver contract for proximity tests.
  const original = backend.resolveOcclusion;
  backend.resolveOcclusion = (desired, pivot) =>
    backend._resolve ? backend._resolve(desired, pivot) : original(desired);
  return backend as unknown as CameraRigBackend & typeof backend;
}

const run = (rig: CameraRig, frames = 60): void => {
  for (let i = 0; i < frames; i += 1) rig.update(1 / 60);
};

describe('CameraRig pipeline and parity extensions', () => {
  it('runs every pipeline stage in order and adopts afterPosition edits', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    const stages: string[] = [];
    rig.addPlugin({
      id: 'probe',
      onStage: (stage) => stages.push(stage),
      afterPosition: (state) => {
        state.position.x = 42;
      },
    });
    run(rig, 1);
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
    expect(backend.frames.at(-1)!.position.x).toBe(42);
  });

  it('tracks runtime frame metrics and plugin stage runs', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    run(rig, 3);
    expect(rig.metrics.frames).toBe(3);
    expect(rig.metrics.lastFrameMs).toBeGreaterThanOrEqual(0);
    expect(rig.metrics.maxFrameMs).toBeGreaterThanOrEqual(rig.metrics.lastFrameMs);
    expect(rig.metrics.averageFrameMs).toBeGreaterThanOrEqual(0);
    expect(rig.metrics.pluginStageRuns).toBeGreaterThan(0);
    rig.resetMetrics();
    expect(rig.metrics.frames).toBe(0);
  });

  it('applies water clearance with configured player head height', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input(), {
      getWaterLevel: () => 4,
      playerHeadHeight: 1,
    });
    run(rig);
    expect(rig.isUnderwater()).toBe(true);
    expect(rig.getUnderwaterDepth()).toBeCloseTo(0.3, 5);
    expect(backend.frames.at(-1)!.position.y).toBeCloseTo(3.7, 5);
    expect(rig.playerHeadHeight).toBe(1);
  });

  it('hides the follow object when occlusion pulls the camera under 1.2 and restores it', () => {
    const backend = makeBackend();
    backend._resolve = (_desired, pivot) => ({ x: pivot.x, y: pivot.y, z: pivot.z + 0.5 });
    const rig = new CameraRig(backend, input());
    run(rig, 1);
    expect(rig.followHidden).toBe(true);
    expect(backend.visible.at(-1)).toBe(false);

    backend._resolve = undefined;
    run(rig, 60);
    expect(rig.followHidden).toBe(false);
    expect(backend.visible.at(-1)).toBe(true);
  });

  it('emits mode, transition and plugin error events', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    const events: string[] = [];
    rig.events.on('modeChanged', ({ mode }) => events.push(`mode:${mode}`));
    rig.events.on('transitionStarted', () => events.push('start'));
    rig.events.on('transitionCompleted', () => events.push('done'));
    rig.events.on('pluginError', ({ pluginId }) => events.push(`error:${pluginId}`));
    rig.addPlugin({
      id: 'bad',
      afterPosition: () => {
        throw new Error('fail');
      },
    });
    rig.setMode(CameraMode.FirstPerson, 0.2);
    run(rig, 30);
    rig.registerProfile('custom', JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile);
    rig.pushProfile('custom', 10, 0.2);
    run(rig, 30);
    expect(events).toContain('mode:first-person');
    expect(events).toContain('start');
    expect(events).toContain('done');
    expect(events).toContain('error:bad');
  });

  it('captures and restores a versioned snapshot', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input(), { firstPersonEyeHeight: 3.1 });
    rig.setMode(CameraMode.FirstPerson, 0);
    const snapshot = rig.captureSnapshot(CameraMode.FirstPerson);
    rig.setMode(CameraMode.ThirdPerson, 0);
    expect(rig.restoreSnapshot(snapshot)).toBe(true);
    expect(rig.activeMode).toBe(CameraMode.FirstPerson);
    expect(snapshot.schemaVersion).toBe(1);
  });

  it('exposes debug state and metrics without engine specifics', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input(), { rollDeg: 4 });
    run(rig, 2);
    const debug = rig.getDebugState();
    expect(debug.mode).toBe(CameraMode.ThirdPerson);
    expect(Number.isFinite(debug.distance)).toBe(true);
    expect(Number.isFinite(debug.fovDeg)).toBe(true);
    expect(rig.rollDeg).toBe(4);
    expect(debug.dialogue).toBe(false);
    expect(debug.followTarget).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('uses right-handed mouse look by default and supports the left-handed convention', () => {
    const right = new CameraRig(makeBackend(), {
      getMouseDeltaX: () => 10,
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    });
    right.update(1 / 60);
    expect(right.getDebugState().azimuthDeg).toBeCloseTo(-10, 5);

    const left = new CameraRig(
      makeBackend(),
      { getMouseDeltaX: () => 10, getMouseDeltaY: () => 0, isAiming: () => false },
      { lookHandedness: 'left' },
    );
    left.update(1 / 60);
    expect(left.getDebugState().azimuthDeg).toBeCloseTo(10, 5);
  });

  it('captures and restores plugin state in a snapshot', () => {
    const backend = makeBackend();
    const rig = new CameraRig(backend, input());
    let value = 1;
    rig.addPlugin({
      id: 'stateful',
      serialize: () => ({ value }),
      restore: (state) => {
        value = (state as { value: number }).value;
      },
    });
    const snapshot = rig.captureSnapshot();
    expect(snapshot.pluginState).toEqual({ stateful: { value: 1 } });
    value = 99;
    expect(rig.restoreSnapshot(snapshot)).toBe(true);
    expect(value).toBe(1);
  });

  it('applies cinematic sequences, lens mapping, roll and free poses', () => {
    const backend = makeBackend();
    const sequence: CinematicSequence = {
      id: 'seq',
      duration: 2,
      shots: [
        {
          id: 'shot',
          start: 0,
          duration: 2,
          position: { x: 10, y: 5, z: 10 },
          target: { x: 0, y: 0, z: 0 },
          fovDeg: 42,
          rollDeg: 7,
        },
      ],
    };
    const rig = new CameraRig(backend, input(), { lens: { focalLengthMm: 50 } });
    expect(rig.lens?.focalLengthMm).toBe(50);
    expect(backend.frames).toHaveLength(0);
    rig.playCinematicSequence(sequence);
    run(rig, 1);
    let frame = backend.frames.at(-1)!;
    expect(frame.position).toEqual({ x: 10, y: 5, z: 10 });
    expect(frame.target).toEqual({ x: 0, y: 0, z: 0 });
    expect(frame.fovDeg).toBe(42);
    expect(frame.rollDeg).toBe(7);

    rig.setFreePose({
      position: { x: 1, y: 2, z: 3 },
      target: { x: 4, y: 5, z: 6 },
      up: { x: 0, y: 0, z: 1 },
      rollDeg: 3,
      fovDeg: 70,
    });
    rig.setMode(CameraMode.Free, 0);
    run(rig, 1);
    frame = backend.frames.at(-1)!;
    expect(frame.position).toEqual({ x: 1, y: 2, z: 3 });
    expect(frame.target).toEqual({ x: 4, y: 5, z: 6 });
    expect(frame.fovDeg).toBe(70);
    expect(frame.rollDeg).toBe(3);
    expect(frame.up).toEqual({ x: 0, y: 0, z: 1 });
  });
});
