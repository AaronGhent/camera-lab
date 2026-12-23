import type {
  CameraFrameState,
  CameraPipelinePlugin,
  Vector3Like,
} from './types';

/** Easing curve used at cinematic shot boundaries. */
export type CinematicBlendCurve = 'linear' | 'smooth' | 'smoother' | 'easeIn' | 'easeOut';

/** A named time marker within a shot. */
export interface CinematicMarker {
  id: string;
  time: number;
  label?: string;
}

/** One shot in a cinematic sequence. */
export interface CinematicShot {
  id: string;
  start: number;
  duration: number;
  position: Vector3Like;
  target: Vector3Like;
  positionRelativeToFollow?: boolean;
  targetRelativeToFollow?: boolean;
  fovDeg: number;
  rollDeg?: number;
  blendIn?: number;
  blendOut?: number;
  blendCurve?: CinematicBlendCurve;
  markers?: CinematicMarker[];
}

/** A data-driven list of cinematic shots. */
export interface CinematicSequence {
  id: string;
  shots: CinematicShot[];
  duration: number;
  loop?: boolean;
}

/** Resolved camera pose for a sequence time. */
export interface CinematicSample {
  shotId: string;
  position: Vector3Like;
  target: Vector3Like;
  fovDeg: number;
  rollDeg: number;
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

export function applyBlendCurve(t: number, curve: CinematicBlendCurve = 'smooth'): number {
  const x = clamp01(t);
  switch (curve) {
    case 'linear':
      return x;
    case 'smoother':
      return x * x * x * (x * (x * 6 - 15) + 10);
    case 'easeIn':
      return x * x;
    case 'easeOut':
      return 1 - (1 - x) * (1 - x);
    case 'smooth':
    default:
      return x * x * (3 - 2 * x);
  }
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpVec = (a: Vector3Like, b: Vector3Like, t: number): Vector3Like => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});
const addVec = (a: Vector3Like, b: Vector3Like): Vector3Like => ({
  x: a.x + b.x,
  y: a.y + b.y,
  z: a.z + b.z,
});

function resolvePoint(
  point: Vector3Like,
  relative: boolean | undefined,
  follow: Vector3Like | undefined,
): Vector3Like {
  if (relative && follow) return addVec(point, follow);
  return { x: point.x, y: point.y, z: point.z };
}

function poseAt(shot: CinematicShot, follow: Vector3Like | undefined): CinematicSample {
  const position = resolvePoint(shot.position, shot.positionRelativeToFollow, follow);
  const target = resolvePoint(shot.target, shot.targetRelativeToFollow, follow);
  return {
    shotId: shot.id,
    position,
    target,
    fovDeg: shot.fovDeg,
    rollDeg: shot.rollDeg ?? 0,
  };
}

function blendSamples(a: CinematicSample, b: CinematicSample, t: number): CinematicSample {
  return {
    shotId: b.shotId,
    position: lerpVec(a.position, b.position, t),
    target: lerpVec(a.target, b.target, t),
    fovDeg: lerp(a.fovDeg, b.fovDeg, t),
    rollDeg: lerp(a.rollDeg, b.rollDeg, t),
  };
}

/** Deterministic runtime evaluator for a data-driven cinematic sequence. */
export class CinematicSequencePlayer {
  private readonly _sequence: CinematicSequence;
  private _time = 0;
  private _playing = false;
  private _lastMarkerTime = -Infinity;
  private readonly _shotMap: CinematicShot[];

  constructor(sequence: CinematicSequence) {
    this._sequence = sequence;
    this._shotMap = [...sequence.shots].sort((a, b) => a.start - b.start);
  }

  get sequence(): CinematicSequence {
    return this._sequence;
  }

  get time(): number {
    return this._time;
  }

  get playing(): boolean {
    return this._playing;
  }

  play(): void {
    this._playing = true;
  }

  pause(): void {
    this._playing = false;
  }

  stop(): void {
    this._playing = false;
    this._time = 0;
    this._lastMarkerTime = -Infinity;
  }

  seek(time: number): void {
    const safe = Number.isFinite(time) ? time : 0;
    const duration = Math.max(0, this._sequence.duration);
    this._time = duration > 0 ? Math.min(duration, Math.max(0, safe)) : 0;
    this._lastMarkerTime = this._time;
  }

  update(deltaTime: number): void {
    if (!this._playing) return;
    this._time += Math.max(0, Number.isFinite(deltaTime) ? deltaTime : 0);
    const duration = Math.max(0, this._sequence.duration);
    if (duration > 0 && this._time >= duration) {
      if (this._sequence.loop) {
        this._time %= duration;
        this._lastMarkerTime = -Infinity;
      } else {
        this._time = duration;
        this._playing = false;
      }
    }
  }

  /** Return markers crossed since the previous update. */
  consumeMarkers(): CinematicMarker[] {
    const crossed: CinematicMarker[] = [];
    for (const shot of this._shotMap) {
      for (const marker of shot.markers ?? []) {
        const absolute = shot.start + marker.time;
        if (absolute > this._lastMarkerTime && absolute <= this._time) crossed.push(marker);
      }
    }
    this._lastMarkerTime = this._time;
    return crossed;
  }

  evaluate(time: number = this._time, followTarget?: Vector3Like): CinematicSample {
    if (this._shotMap.length === 0) {
      return {
        shotId: '',
        position: followTarget ? { ...followTarget } : { x: 0, y: 0, z: 0 },
        target: followTarget ? { ...followTarget } : { x: 0, y: 0, z: 0 },
        fovDeg: 55,
        rollDeg: 0,
      };
    }
    const t = Math.max(0, Number.isFinite(time) ? time : 0);
    let index = 0;
    for (let i = 0; i < this._shotMap.length; i += 1) {
      if (this._shotMap[i].start <= t) index = i;
    }
    const current = this._shotMap[index];
    let sample = poseAt(current, followTarget);

    const blendIn = current.blendIn ?? 0;
    if (blendIn > 0 && t - current.start < blendIn && index > 0) {
      const previous = this._shotMap[index - 1];
      const from = poseAt(previous, followTarget);
      const u = applyBlendCurve((t - current.start) / blendIn, current.blendCurve);
      sample = blendSamples(from, sample, u);
    }

    const blendOut = current.blendOut ?? 0;
    if (blendOut > 0 && current.duration - (t - current.start) < blendOut && index < this._shotMap.length - 1) {
      const next = this._shotMap[index + 1];
      const to = poseAt(next, followTarget);
      const u = applyBlendCurve((current.start + current.duration - t) / blendOut, current.blendCurve);
      sample = blendSamples(sample, to, 1 - u);
    }

    return sample;
  }
}

/** Options for the cinematic sequence plugin. */
export interface CinematicSequencePluginOptions {
  sequence: CinematicSequence;
  autoplay?: boolean;
  onMarker?: (marker: CinematicMarker) => void;
}

/** Camera pipeline plugin that applies a cinematic sequence in cinematic mode. */
export class CinematicSequencePlugin implements CameraPipelinePlugin {
  readonly id = 'cinematic-sequence';
  readonly player: CinematicSequencePlayer;
  private readonly _onMarker: ((marker: CinematicMarker) => void) | undefined;

  constructor(options: CinematicSequencePluginOptions) {
    this.player = new CinematicSequencePlayer(options.sequence);
    this._onMarker = options.onMarker;
    if (options.autoplay !== false) this.player.play();
  }

  afterPosition(state: CameraFrameState, deltaTime: number): void {
    if (!state.isCinematic) return;
    this.player.update(deltaTime);
    const sample = this.player.evaluate(this.player.time, state.followTarget);
    state.position.x = sample.position.x;
    state.position.y = sample.position.y;
    state.position.z = sample.position.z;
    state.target.x = sample.target.x;
    state.target.y = sample.target.y;
    state.target.z = sample.target.z;
    state.fovDeg = sample.fovDeg;
    state.rollDeg = sample.rollDeg;
    for (const marker of this.player.consumeMarkers()) this._onMarker?.(marker);
  }
}

/** Validate a serialized cinematic sequence. */
export function validateCinematicSequence(sequence: unknown): sequence is CinematicSequence {
  if (sequence === null || typeof sequence !== 'object') return false;
  const candidate = sequence as CinematicSequence;
  if (typeof candidate.id !== 'string' || !Array.isArray(candidate.shots)) return false;
  if (!Number.isFinite(candidate.duration) || candidate.duration < 0) return false;
  return candidate.shots.every(
    (shot) =>
      shot !== null &&
      typeof shot === 'object' &&
      typeof shot.id === 'string' &&
      Number.isFinite(shot.start) &&
      Number.isFinite(shot.duration) &&
      Number.isFinite(shot.fovDeg) &&
      shot.position !== undefined &&
      shot.target !== undefined,
  );
}
