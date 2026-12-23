import type {
  CinematicMarker,
  CinematicSequence,
  CinematicShot,
} from './CinematicSequence';

const cloneShot = (shot: CinematicShot): CinematicShot => ({
  ...shot,
  position: { ...shot.position },
  target: { ...shot.target },
  markers: shot.markers?.map((marker) => ({ ...marker })),
});

const nextShotId = (sequence: CinematicSequence): string => {
  const ids = new Set(sequence.shots.map((shot) => shot.id));
  let index = sequence.shots.length + 1;
  while (ids.has(`shot-${index}`)) index += 1;
  return `shot-${index}`;
};

const clampShot = (shot: CinematicShot): CinematicShot => ({
  ...shot,
  start: Math.max(0, Number.isFinite(shot.start) ? shot.start : 0),
  duration: Math.max(0.1, Number.isFinite(shot.duration) ? shot.duration : 2),
  fovDeg: Math.min(179, Math.max(1, Number.isFinite(shot.fovDeg) ? shot.fovDeg : 50)),
  rollDeg: typeof shot.rollDeg === 'number' && Number.isFinite(shot.rollDeg) ? shot.rollDeg : 0,
  blendIn: Math.max(0, typeof shot.blendIn === 'number' && Number.isFinite(shot.blendIn) ? shot.blendIn : 0),
  blendOut: Math.max(0, typeof shot.blendOut === 'number' && Number.isFinite(shot.blendOut) ? shot.blendOut : 0),
});

/** Sort shots, clamp their timing and recompute the sequence duration. */
export function normalizeCinematicSequence(sequence: CinematicSequence): CinematicSequence {
  const shots = sequence.shots.map((shot) => clampShot(cloneShot(shot)));
  shots.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const duration = shots.reduce(
    (max, shot) => Math.max(max, shot.start + shot.duration),
    0,
  );
  return {
    ...sequence,
    shots,
    duration,
  };
}

export function addCinematicShot(
  sequence: CinematicSequence,
  partial: Partial<CinematicShot> = {},
): { sequence: CinematicSequence; shotId: string } {
  const previous = sequence.shots[sequence.shots.length - 1];
  const id = partial.id && partial.id.length > 0 ? partial.id : nextShotId(sequence);
  const shot: CinematicShot = {
    id,
    start: partial.start ?? (previous ? previous.start + previous.duration : 0),
    duration: partial.duration ?? 2,
    position: partial.position ? { ...partial.position } : previous ? { ...previous.position } : { x: 0, y: 3, z: 8 },
    target: partial.target ? { ...partial.target } : previous ? { ...previous.target } : { x: 0, y: 0, z: 0 },
    fovDeg: partial.fovDeg ?? previous?.fovDeg ?? 50,
    rollDeg: partial.rollDeg,
    positionRelativeToFollow: partial.positionRelativeToFollow,
    targetRelativeToFollow: partial.targetRelativeToFollow,
    blendIn: partial.blendIn,
    blendOut: partial.blendOut,
    blendCurve: partial.blendCurve,
    markers: partial.markers?.map((marker) => ({ ...marker })),
  };
  return {
    sequence: normalizeCinematicSequence({ ...sequence, shots: [...sequence.shots, shot] }),
    shotId: id,
  };
}

/** Update one shot and return a normalized copy. */
export function updateCinematicShot(
  sequence: CinematicSequence,
  shotId: string,
  patch: Partial<CinematicShot>,
): CinematicSequence {
  let changed = false;
  const shots = sequence.shots.map((shot) => {
    if (shot.id !== shotId) return shot;
    changed = true;
    const next = cloneShot(shot);
    if (patch.position) next.position = { ...patch.position };
    if (patch.target) next.target = { ...patch.target };
    if (patch.markers) {
      next.markers = patch.markers.map((marker: CinematicMarker) => ({ ...marker }));
    }
    Object.assign(next, {
      start: patch.start ?? next.start,
      duration: patch.duration ?? next.duration,
      fovDeg: patch.fovDeg ?? next.fovDeg,
      rollDeg: patch.rollDeg ?? next.rollDeg,
      positionRelativeToFollow:
        patch.positionRelativeToFollow ?? next.positionRelativeToFollow,
      targetRelativeToFollow: patch.targetRelativeToFollow ?? next.targetRelativeToFollow,
      blendIn: patch.blendIn ?? next.blendIn,
      blendOut: patch.blendOut ?? next.blendOut,
      blendCurve: patch.blendCurve ?? next.blendCurve,
      id: patch.id ?? next.id,
    });
    return next;
  });
  return changed ? normalizeCinematicSequence({ ...sequence, shots }) : sequence;
}

export function removeCinematicShot(
  sequence: CinematicSequence,
  shotId: string,
): CinematicSequence {
  if (!sequence.shots.some((shot) => shot.id === shotId)) return sequence;
  return normalizeCinematicSequence({
    ...sequence,
    shots: sequence.shots.filter((shot) => shot.id !== shotId),
  });
}

export function duplicateCinematicShot(
  sequence: CinematicSequence,
  shotId: string,
): { sequence: CinematicSequence; shotId: string } | null {
  const source = sequence.shots.find((shot) => shot.id === shotId);
  if (!source) return null;
  const copy = cloneShot(source);
  copy.id = nextShotId(sequence);
  copy.start = source.start + source.duration;
  return {
    sequence: normalizeCinematicSequence({ ...sequence, shots: [...sequence.shots, copy] }),
    shotId: copy.id,
  };
}

export function moveCinematicShot(
  sequence: CinematicSequence,
  shotId: string,
  start: number,
): CinematicSequence {
  return updateCinematicShot(sequence, shotId, { start });
}

export function setSequenceLoop(
  sequence: CinematicSequence,
  loop: boolean,
): CinematicSequence {
  return { ...sequence, loop };
}
