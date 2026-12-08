import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  RhythmPlugin,
  RHYTHM_MAX_AMPLITUDE,
  RHYTHM_MAX_RATE_HZ,
  RHYTHM_MIN_RATE_HZ,
  type RhythmChannel,
} from './RhythmPlugin';
import type { CameraFrameState, Vector3Like } from './types';

const BASE: Vector3Like = { x: 0, y: 2, z: 0 };
const AIM: Vector3Like = { x: 0, y: 1.5, z: 8 };

function makeFrame(): CameraFrameState {
  return {
    position: { ...BASE },
    target: { ...AIM },
    followTarget: { ...AIM },
    headPosition: { ...AIM },
    fovDeg: 55,
    mode: 'third-person',
    isCinematic: false,
    isFirstPerson: false,
    underwater: false,
    underwaterDepth: 0,
  };
}

function sampleOffsets(plugin: RhythmPlugin, seconds: number, dt: number): number[] {
  const offsets: number[] = [];
  const count = Math.round(seconds / dt);
  for (let i = 0; i < count; i += 1) {
    const frame = makeFrame();
    plugin.afterPosition(frame, dt);
    offsets.push(frame.position.y - BASE.y);
  }
  return offsets;
}

function countPeaks(values: number[], minimum: number): number {
  let peaks = 0;
  for (let i = 1; i < values.length - 1; i += 1) {
    if (values[i] > minimum && values[i] > values[i - 1] && values[i] >= values[i + 1]) peaks += 1;
  }
  return peaks;
}

const rateArb = fc.double({ min: RHYTHM_MIN_RATE_HZ, max: RHYTHM_MAX_RATE_HZ, noNaN: true, noDefaultInfinity: true });
const amplitudeArb = fc.double({ min: 0.01, max: RHYTHM_MAX_AMPLITUDE, noNaN: true, noDefaultInfinity: true });

describe('RhythmPlugin properties', () => {
  it('breathes rateHz times per second over 10 s of simulated time', () => {
    fc.assert(
      fc.property(rateArb, amplitudeArb, (rateHz, amplitude) => {
        const plugin = new RhythmPlugin();
        plugin.setRhythm('breath', { rateHz, amplitude });
        const peaks = countPeaks(sampleOffsets(plugin, 10, 1 / 120), amplitude * 0.5);
        expect(Math.abs(peaks - rateHz * 10)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 60 },
    );
  });

  it('does not jump a frame more than the breath slope allows, across a rate change', () => {
    fc.assert(
      fc.property(rateArb, rateArb, amplitudeArb, fc.double({ min: 0.2, max: 0.8, noNaN: true, noDefaultInfinity: true }), (first, second, amplitude, switchAt) => {
        const dt = 1 / 60;
        const plugin = new RhythmPlugin();
        plugin.setRhythm('breath', { rateHz: first, amplitude });
        const before = Math.round(switchAt * 4 * 60);
        const offsets: number[] = [];
        for (let i = 0; i < 4 * 60; i += 1) {
          if (i === before) plugin.setRhythm('breath', { rateHz: second, amplitude });
          const frame = makeFrame();
          plugin.afterPosition(frame, dt);
          offsets.push(frame.position.y - BASE.y);
        }
        // The breath slope is at most amplitude × π × rate, so one frame moves at most that far at the
        // faster of the two rates. The small margin covers rounding only.
        const bound = amplitude * Math.PI * Math.max(first, second) * dt * 1.001 + 1e-12;
        for (let i = 1; i < offsets.length; i += 1) {
          expect(Math.abs(offsets[i] - offsets[i - 1])).toBeLessThanOrEqual(bound);
        }
      }),
      { numRuns: 80 },
    );
  });

  it('clamps the rate to 0.1 to 3 Hz and the amplitude to 0 to 0.15 units', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -2, max: 2, noNaN: true, noDefaultInfinity: true }),
        (rate, amplitude) => {
          const plugin = new RhythmPlugin();
          const channels: RhythmChannel[] = ['breath', 'heartbeat'];
          for (const channel of channels) {
            plugin.setRhythm(channel, { rateHz: rate, amplitude });
            const stored = plugin.getRhythm(channel);
            expect(stored.rateHz).toBeGreaterThanOrEqual(RHYTHM_MIN_RATE_HZ);
            expect(stored.rateHz).toBeLessThanOrEqual(RHYTHM_MAX_RATE_HZ);
            expect(stored.amplitude).toBeGreaterThanOrEqual(0);
            expect(stored.amplitude).toBeLessThanOrEqual(RHYTHM_MAX_AMPLITUDE);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('scales every offset by the motion scale', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        rateArb,
        amplitudeArb,
        (scale, rateHz, amplitude) => {
          const full = new RhythmPlugin();
          const scaled = new RhythmPlugin({ getMotionScale: () => scale });
          for (const plugin of [full, scaled]) {
            plugin.setRhythm('breath', { rateHz, amplitude });
            plugin.setRhythm('heartbeat', { rateHz: rateHz * 1.1, amplitude: amplitude * 0.5 });
          }
          const reference = sampleOffsets(full, 1, 1 / 60);
          const offsets = sampleOffsets(scaled, 1, 1 / 60);
          for (let i = 0; i < reference.length; i += 1) {
            expect(offsets[i]).toBeCloseTo(reference[i] * scale, 12);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});
