import { describe, expect, it } from 'vitest';
import {
  CinematicSequencePlayer,
  validateCinematicSequence,
  type CinematicSequence,
} from './CinematicSequence';

const sequence: CinematicSequence = {
  id: 'test',
  duration: 4,
  shots: [
    {
      id: 'wide',
      start: 0,
      duration: 2,
      position: { x: 0, y: 5, z: 10 },
      target: { x: 0, y: 2, z: 0 },
      fovDeg: 40,
      markers: [{ id: 'start', time: 0 }],
    },
    {
      id: 'close',
      start: 2,
      duration: 2,
      position: { x: 2, y: 3, z: 4 },
      target: { x: 0, y: 2.5, z: 0 },
      fovDeg: 55,
      blendIn: 0.5,
      blendCurve: 'linear',
      markers: [{ id: 'close', time: 0.25 }],
    },
  ],
};

describe('CinematicSequencePlayer', () => {
  it('evaluates shots and blends at boundaries', () => {
    const player = new CinematicSequencePlayer(sequence);
    const start = player.evaluate(0);
    expect(start.shotId).toBe('wide');
    expect(start.fovDeg).toBe(40);
    const mid = player.evaluate(2.25);
    expect(mid.fovDeg).toBeGreaterThan(40);
    expect(mid.fovDeg).toBeLessThan(55);
    const end = player.evaluate(4);
    expect(end.shotId).toBe('close');
    expect(end.fovDeg).toBe(55);
  });

  it('plays, loops, seeks and emits markers', () => {
    const player = new CinematicSequencePlayer({ ...sequence, loop: true });
    player.play();
    player.update(1);
    expect(player.time).toBe(1);
    expect(player.consumeMarkers().map((marker) => marker.id)).toEqual(['start']);
    player.update(1.25);
    expect(player.consumeMarkers().map((marker) => marker.id)).toEqual(['close']);
    player.seek(0.5);
    expect(player.time).toBe(0.5);
    player.update(10);
    expect(player.time).toBeLessThanOrEqual(4);
  });

  it('validates sequence data', () => {
    expect(validateCinematicSequence(sequence)).toBe(true);
    expect(validateCinematicSequence({ id: 'bad', duration: -1, shots: [] })).toBe(false);
  });
});
