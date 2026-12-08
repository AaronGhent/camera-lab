import { describe, expect, it } from 'vitest';
import { KickPlugin, KICK_MAX_LENS_OFFSET } from './KickPlugin';
import type { CameraFrameState, Vector3Like } from './types';

/** A camera at `position` looking at `target`, with the fields the plugin does not read filled in. */
function makeFrame(position: Vector3Like, target: Vector3Like): CameraFrameState {
  return {
    position: { ...position },
    target: { ...target },
    followTarget: { ...target },
    headPosition: { ...target },
    fovDeg: 55,
    mode: 'third-person',
    isCinematic: false,
    isFirstPerson: false,
    underwater: false,
    underwaterDepth: 0,
  };
}

/** Run the plugin on a fixed frame rate and return the state after every frame. */
function runFrames(
  plugin: KickPlugin,
  start: CameraFrameState,
  seconds: number,
  dt = 1 / 60,
): CameraFrameState[] {
  // The pipeline rebuilds the pose every frame, so each frame starts from the same base pose.
  const frames: CameraFrameState[] = [];
  const count = Math.round(seconds / dt);
  for (let i = 0; i < count; i += 1) {
    const state = makeFrame(start.position, start.target);
    plugin.afterPosition(state, dt);
    frames.push(state);
  }
  return frames;
}

const CAMERA = { x: 0, y: 2, z: 0 };
/** Looking down +Z, so the camera's right is +X. */
const LOOK_AT = { x: 0, y: 1.5, z: 8 };

describe('KickPlugin', () => {
  it('changes nothing while no kick is active', () => {
    const plugin = new KickPlugin();
    const start = makeFrame(CAMERA, LOOK_AT);
    const frames = runFrames(plugin, start, 2);
    for (const frame of frames) {
      expect(frame.position).toEqual(start.position);
      expect(frame.target).toEqual(start.target);
    }
  });

  it('turns the view away from a source on the right, and the mirror turns it the other way', () => {
    const start = makeFrame(CAMERA, LOOK_AT);

    const right = new KickPlugin();
    right.kick({ strengthDeg: 15, durationSeconds: 0.5, source: { x: 4, y: 1.5, z: 4 } });
    const turnedLeft = runFrames(right, start, 0.3);
    expect(turnedLeft[turnedLeft.length - 1].target.x).toBeLessThan(start.target.x - 0.05);

    const left = new KickPlugin();
    left.kick({ strengthDeg: 15, durationSeconds: 0.5, source: { x: -4, y: 1.5, z: 4 } });
    const turnedRight = runFrames(left, start, 0.3);
    expect(turnedRight[turnedRight.length - 1].target.x).toBeGreaterThan(start.target.x + 0.05);
  });

  it('gives no turn for a source straight ahead', () => {
    const plugin = new KickPlugin();
    plugin.kick({ strengthDeg: 20, durationSeconds: 0.5, source: { x: 0, y: 1.5, z: 12 } });
    const start = makeFrame(CAMERA, LOOK_AT);
    for (const frame of runFrames(plugin, start, 1)) {
      expect(frame.target.x).toBeCloseTo(start.target.x, 9);
    }
  });

  it('changes nothing for a strength of zero or a motion scale of zero', () => {
    const start = makeFrame(CAMERA, LOOK_AT);

    const zeroStrength = new KickPlugin();
    zeroStrength.kick({ strengthDeg: 0, durationSeconds: 0.5, source: { x: 4, y: 1.5, z: 4 } });
    for (const frame of runFrames(zeroStrength, start, 1)) expect(frame.target).toEqual(start.target);

    const muted = new KickPlugin({ getMotionScale: () => 0 });
    muted.kick({ strengthDeg: 25, durationSeconds: 0.5, source: { x: 4, y: 1.5, z: 4 } });
    for (const frame of runFrames(muted, start, 1)) {
      expect(frame.target).toEqual(start.target);
      expect(frame.position).toEqual(start.position);
    }
  });

  it('dips the lens and looks down, then returns to rest within the duration plus a short tail', () => {
    const plugin = new KickPlugin();
    plugin.kick({ strengthDeg: 25, durationSeconds: 0.6 });
    const start = makeFrame(CAMERA, LOOK_AT);
    const frames = runFrames(plugin, start, 0.6 + 0.6);

    const lowest = Math.min(...frames.map((frame) => frame.position.y - start.position.y));
    expect(lowest).toBeLessThan(-0.1);
    expect(lowest).toBeGreaterThanOrEqual(-KICK_MAX_LENS_OFFSET - 1e-9);

    const settle = frames[frames.length - 1];
    expect(Math.abs(settle.position.y - start.position.y)).toBeLessThan(1e-3);
    expect(Math.abs(settle.target.y - start.target.y)).toBeLessThan(1e-3);
  });

  it('clamps the strength to 30 degrees and the duration to 0.1 to 1.5 seconds', () => {
    const start = makeFrame(CAMERA, LOOK_AT);
    const capped = new KickPlugin();
    capped.kick({ strengthDeg: 90, durationSeconds: 0.5, source: { x: 4, y: 1.5, z: 4 } });
    const reference = new KickPlugin();
    reference.kick({ strengthDeg: 30, durationSeconds: 0.5, source: { x: 4, y: 1.5, z: 4 } });
    const cappedFrames = runFrames(capped, start, 0.4);
    const referenceFrames = runFrames(reference, start, 0.4);
    expect(cappedFrames[cappedFrames.length - 1].target).toEqual(referenceFrames[referenceFrames.length - 1].target);

    const short = new KickPlugin();
    short.kick({ strengthDeg: 20, durationSeconds: 0 });
    const shortFrames = runFrames(short, start, 0.5);
    // A zero duration is raised to the 0.1 s minimum. The dip is then over, and the spring tail
    // has settled the view back near rest by 0.5 s.
    const shortest = shortFrames[shortFrames.length - 1];
    expect(Math.abs(shortest.target.y - start.target.y)).toBeLessThan(5e-3);
    expect(Math.abs(shortest.position.y - start.position.y)).toBeLessThan(5e-3);
  });
});
