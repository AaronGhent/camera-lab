import { describe, expect, it } from 'vitest';
import { RhythmPlugin } from './RhythmPlugin';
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

/** Vertical offset of the lens for each frame, with the frame reset to the base pose first. */
function sampleOffsets(plugin: RhythmPlugin, seconds: number, dt: number): number[] {
  const offsets: number[] = [];
  const count = Math.round(seconds / dt);
  for (let i = 0; i < count; i += 1) {
    const frame = makeFrame();
    plugin.afterPosition(frame, dt);
    offsets.push(frame.position.y - BASE.y);
    expect(frame.target.y - AIM.y).toBeCloseTo(frame.position.y - BASE.y, 12);
  }
  return offsets;
}

/** Count strict local maxima above `minimum`. */
function countPeaks(values: number[], minimum: number): number {
  let peaks = 0;
  for (let i = 1; i < values.length - 1; i += 1) {
    if (values[i] > minimum && values[i] > values[i - 1] && values[i] >= values[i + 1]) peaks += 1;
  }
  return peaks;
}

describe('RhythmPlugin', () => {
  it('gives no offset when both amplitudes are zero', () => {
    const plugin = new RhythmPlugin();
    plugin.setRhythm('breath', { rateHz: 1, amplitude: 0 });
    plugin.setRhythm('heartbeat', { rateHz: 1.5, amplitude: 0 });
    for (const offset of sampleOffsets(plugin, 5, 1 / 60)) expect(offset).toBe(0);
  });

  it('completes one breath per cycle, so the peak count tracks the rate', () => {
    for (const rateHz of [0.5, 1, 2]) {
      const plugin = new RhythmPlugin();
      plugin.setRhythm('breath', { rateHz, amplitude: 0.1 });
      const peaks = countPeaks(sampleOffsets(plugin, 10, 1 / 120), 0.05);
      expect(Math.abs(peaks - rateHz * 10)).toBeLessThanOrEqual(1);
    }
  });

  it('gives a heartbeat two peaks per cycle, with the first beat stronger', () => {
    const plugin = new RhythmPlugin();
    plugin.setRhythm('heartbeat', { rateHz: 1, amplitude: 0.1 });
    const offsets = sampleOffsets(plugin, 10, 1 / 240);
    expect(Math.abs(countPeaks(offsets, 0.03) - 20)).toBeLessThanOrEqual(1);

    // The first cycle: the strong beat near the start, then the softer beat part way through.
    const firstCycle = offsets.slice(0, 240);
    const strong = Math.max(...firstCycle.slice(0, 40));
    const soft = Math.max(...firstCycle.slice(60, 140));
    expect(strong).toBeGreaterThan(soft);
    expect(soft).toBeGreaterThan(0.03);
  });

  it('changes nothing when the motion scale is zero', () => {
    const plugin = new RhythmPlugin({ getMotionScale: () => 0 });
    plugin.setRhythm('breath', { rateHz: 1, amplitude: 0.15 });
    plugin.setRhythm('heartbeat', { rateHz: 1.2, amplitude: 0.1 });
    for (const offset of sampleOffsets(plugin, 3, 1 / 60)) expect(offset).toBe(0);
  });

  it('adds the two channels together', () => {
    const both = new RhythmPlugin();
    both.setRhythm('breath', { rateHz: 0.8, amplitude: 0.05 });
    both.setRhythm('heartbeat', { rateHz: 1.3, amplitude: 0.04 });
    const breath = new RhythmPlugin();
    breath.setRhythm('breath', { rateHz: 0.8, amplitude: 0.05 });
    const heart = new RhythmPlugin();
    heart.setRhythm('heartbeat', { rateHz: 1.3, amplitude: 0.04 });

    const breathOffsets = sampleOffsets(breath, 2, 1 / 60);
    const heartOffsets = sampleOffsets(heart, 2, 1 / 60);
    const sum = breathOffsets.map((value, index) => value + heartOffsets[index]);
    const combined = sampleOffsets(both, 2, 1 / 60);
    for (let i = 0; i < combined.length; i += 1) expect(combined[i]).toBeCloseTo(sum[i], 12);
  });
});
