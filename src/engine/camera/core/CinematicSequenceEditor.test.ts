import { describe, expect, it } from 'vitest';
import {
  addCinematicShot,
  duplicateCinematicShot,
  moveCinematicShot,
  normalizeCinematicSequence,
  removeCinematicShot,
  updateCinematicShot,
} from './CinematicSequenceEditor';
import type { CinematicSequence } from './CinematicSequence';

const base: CinematicSequence = {
  id: 'demo',
  duration: 2,
  shots: [
    {
      id: 'shot-1',
      start: 0,
      duration: 2,
      position: { x: 0, y: 3, z: 8 },
      target: { x: 0, y: 1, z: 0 },
      fovDeg: 50,
    },
  ],
};

describe('CinematicSequenceEditor', () => {
  it('adds, duplicates, moves and removes shots while keeping duration normalized', () => {
    const added = addCinematicShot(base);
    expect(added.sequence.shots).toHaveLength(2);
    expect(added.sequence.duration).toBe(4);
    expect(added.sequence.shots[1].start).toBe(2);

    const duplicated = duplicateCinematicShot(added.sequence, added.shotId);
    expect(duplicated?.sequence.shots).toHaveLength(3);
    expect(duplicated?.sequence.duration).toBe(6);

    const moved = moveCinematicShot(added.sequence, added.shotId, 5);
    expect(moved.duration).toBe(7);

    const removed = removeCinematicShot(moved, added.shotId);
    expect(removed.shots).toHaveLength(1);
    expect(removed.duration).toBe(2);
  });

  it('updates shot properties and clamps invalid values', () => {
    const updated = updateCinematicShot(base, 'shot-1', {
      duration: -3,
      fovDeg: 999,
      rollDeg: 6,
    });
    expect(updated.shots[0].duration).toBe(0.1);
    expect(updated.shots[0].fovDeg).toBe(179);
    expect(updated.shots[0].rollDeg).toBe(6);
  });

  it('sorts shots by start time and computes the sequence end', () => {
    const normalized = normalizeCinematicSequence({
      id: 'sort',
      duration: 0,
      shots: [
        { id: 'late', start: 4, duration: 2, position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fovDeg: 40 },
        { id: 'early', start: 1, duration: 3, position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fovDeg: 40 },
      ],
    });
    expect(normalized.shots.map((shot) => shot.id)).toEqual(['early', 'late']);
    expect(normalized.duration).toBe(6);
  });
});
