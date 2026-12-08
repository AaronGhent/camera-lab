import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { KickPlugin, KICK_MAX_LENS_OFFSET } from './KickPlugin';
import type { CameraFrameState, Vector3Like } from './types';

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

/** Run the plugin at 60 fps for `seconds` and return the state after every frame. */
function runFrames(plugin: KickPlugin, start: CameraFrameState, seconds: number): CameraFrameState[] {
  // The pipeline rebuilds the pose every frame, so each frame starts from the same base pose.
  const frames: CameraFrameState[] = [];
  const count = Math.round(seconds * 60);
  for (let i = 0; i < count; i += 1) {
    const state = makeFrame(start.position, start.target);
    plugin.afterPosition(state, 1 / 60);
    frames.push(state);
  }
  return frames;
}

function length(v: Vector3Like): number {
  return Math.hypot(v.x, v.y, v.z);
}

const finite = { noNaN: true, noDefaultInfinity: true } as const;
const coordinate = fc.double({ min: -20, max: 20, ...finite });
const vector = fc.record({ x: coordinate, y: fc.double({ min: 0, max: 4, ...finite }), z: coordinate });
const strengthArb = fc.double({ min: -20, max: 60, ...finite });
const durationArb = fc.double({ min: -1, max: 3, ...finite });

describe('KickPlugin properties', () => {
  it('never moves the lens more than KICK_MAX_LENS_OFFSET, at any strength', () => {
    fc.assert(
      fc.property(
        vector,
        vector,
        strengthArb,
        durationArb,
        fc.option(vector, { nil: undefined }),
        (position, target, strength, duration, source) => {
          const start = makeFrame(position, target);
          const plugin = new KickPlugin();
          plugin.kick({ strengthDeg: strength, durationSeconds: duration, source });
          for (const frame of runFrames(plugin, start, 1.5)) {
            const lens = length({
              x: frame.position.x - start.position.x,
              y: frame.position.y - start.position.y,
              z: frame.position.z - start.position.z,
            });
            // The cap is reached to within floating-point rounding of positions near 8 units.
            expect(lens).toBeLessThanOrEqual(KICK_MAX_LENS_OFFSET + 1e-8);
          }
        },
      ),
      { numRuns: 120 },
    );
  });

  it('is back at rest a short tail after the hold, for any strength and duration', () => {
    fc.assert(
      fc.property(vector, vector, strengthArb, durationArb, fc.option(vector, { nil: undefined }), (position, target, strength, duration, source) => {
        const start = makeFrame(position, target);
        const plugin = new KickPlugin();
        plugin.kick({ strengthDeg: strength, durationSeconds: duration, source });
        const holdSeconds = Math.min(1.5, Math.max(0.1, duration));
        const frames = runFrames(plugin, start, holdSeconds + 0.8);
        const settle = frames[frames.length - 1];
        expect(length({
          x: settle.position.x - start.position.x,
          y: settle.position.y - start.position.y,
          z: settle.position.z - start.position.z,
        })).toBeLessThan(1e-3);
        expect(length({
          x: settle.target.x - start.target.x,
          y: settle.target.y - start.target.y,
          z: settle.target.z - start.target.z,
        })).toBeLessThan(1e-3);
      }),
      { numRuns: 120 },
    );
  });

  it('turns the view by mirror-image amounts for mirror-image sources', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 10, ...finite }),
        fc.double({ min: 0.5, max: 10, ...finite }),
        fc.double({ min: 1, max: 30, ...finite }),
        (sideways, ahead, strength) => {
          const start = makeFrame({ x: 0, y: 2, z: 0 }, { x: 0, y: 1.5, z: 8 });
          const shiftFor = (x: number): number => {
            const plugin = new KickPlugin();
            plugin.kick({ strengthDeg: strength, durationSeconds: 0.5, source: { x, y: 1.5, z: ahead } });
            const frames = runFrames(plugin, start, 0.3);
            return frames[frames.length - 1].target.x - start.target.x;
          };
          const right = shiftFor(sideways);
          const left = shiftFor(-sideways);
          expect(right).toBeLessThan(0);
          expect(left).toBeGreaterThan(0);
          expect(left).toBeCloseTo(-right, 9);
        },
      ),
      { numRuns: 80 },
    );
  });

  it('turns the view further for a stronger kick from the same source', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 29, ...finite }),
        fc.double({ min: 0, max: 1, ...finite }),
        (weaker, extra) => {
          const stronger = Math.min(30, weaker + extra * 10);
          const start = makeFrame({ x: 0, y: 2, z: 0 }, { x: 0, y: 1.5, z: 8 });
          const shiftFor = (strength: number): number => {
            const plugin = new KickPlugin();
            plugin.kick({ strengthDeg: strength, durationSeconds: 0.5, source: { x: 5, y: 1.5, z: 5 } });
            const frames = runFrames(plugin, start, 0.3);
            return Math.abs(frames[frames.length - 1].target.x - start.target.x);
          };
          expect(shiftFor(stronger)).toBeGreaterThanOrEqual(shiftFor(weaker) - 1e-9);
        },
      ),
      { numRuns: 60 },
    );
  });
});
