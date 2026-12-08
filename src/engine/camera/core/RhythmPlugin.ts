/**
 * RhythmPlugin: breathing and heartbeat motion of the view.
 *
 * The game owns the state, such as stamina or health, and maps it to a rate and an amplitude for
 * each channel. This plugin only moves the camera. Each channel integrates its own phase with the
 * frame time, so a change of rate keeps the phase continuous and does not jump the view. The two
 * channels add together. The total moves the lens and the aim point by the same vertical offset, so
 * the view direction does not change.
 */

import type { CameraFrameState, CameraPipelinePlugin } from './types';

/** The two rhythm channels: a slow breath cycle and the heartbeat. */
export type RhythmChannel = 'breath' | 'heartbeat';

/** Rate and amplitude for one rhythm channel. */
export interface RhythmSettings {
  /** Cycles per second. Clamped to 0.1 to 3. */
  rateHz: number;
  /** Peak vertical offset in world units. Clamped to 0 to 0.15. Zero turns the channel off. */
  amplitude: number;
}

/** Options for RhythmPlugin. */
export interface RhythmPluginOptions {
  /** Comfort scale in [0, 1], read every frame. Defaults to 1. */
  getMotionScale?: () => number;
}

/** Slowest rate a channel accepts, in cycles per second. */
export const RHYTHM_MIN_RATE_HZ = 0.1;
/** Fastest rate a channel accepts, in cycles per second. */
export const RHYTHM_MAX_RATE_HZ = 3;
/** Largest amplitude a channel accepts, in world units. */
export const RHYTHM_MAX_AMPLITUDE = 0.15;

const MAX_STEP_SECONDS = 0.1;
/** The second beat of a heartbeat sits this far into the cycle, as a fraction of it. */
const SECOND_BEAT_PHASE = 0.32;
/** The second beat is softer than the first, so the cycle reads as lub-dub. */
const SECOND_BEAT_WEIGHT = 0.6;
/** Beat attack and decay, as fractions of a cycle. A short decay makes each beat a thump. */
const BEAT_ATTACK = 0.012;
const BEAT_DECAY = 0.045;

interface ChannelState {
  rateHz: number;
  amplitude: number;
  /** Position in the cycle, in [0, 1). */
  phase: number;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Raw beat envelope at `distance` cycles after the beat. */
function thump(distance: number): number {
  return (1 - Math.exp(-distance / BEAT_ATTACK)) * Math.exp(-distance / BEAT_DECAY);
}

/** Largest value of `thump`, so a full-strength beat reaches exactly its amplitude. */
const THUMP_PEAK = (() => {
  let peak = 0;
  for (let d = 0; d <= 0.3; d += 0.0005) peak = Math.max(peak, thump(d));
  return peak;
})();

/** Breathing: one smooth rise and fall per cycle, from 0 to 1. */
function breathShape(phase: number): number {
  return 0.5 * (1 - Math.cos(2 * Math.PI * phase));
}

/** Heartbeat: a strong beat at the cycle start and a softer one part way through, each a thump. */
function heartbeatShape(phase: number): number {
  const first = thump(phase) / THUMP_PEAK;
  let sinceSecond = phase - SECOND_BEAT_PHASE;
  if (sinceSecond < 0) sinceSecond += 1;
  const second = (SECOND_BEAT_WEIGHT * thump(sinceSecond)) / THUMP_PEAK;
  return first + second;
}

function advancePhase(phase: number, rateHz: number, step: number): number {
  const next = phase + rateHz * step;
  return next - Math.floor(next);
}

export class RhythmPlugin implements CameraPipelinePlugin {
  readonly id = 'rhythm';

  private readonly _getMotionScale: () => number;
  private readonly _channels: Record<RhythmChannel, ChannelState> = {
    breath: { rateHz: 0.25, amplitude: 0, phase: 0 },
    heartbeat: { rateHz: 1.2, amplitude: 0, phase: 0 },
  };

  constructor(options: RhythmPluginOptions = {}) {
    this._getMotionScale = options.getMotionScale ?? (() => 1);
  }

  /**
   * Set the rate and amplitude of one channel. The rate is clamped to 0.1 to 3 Hz and the amplitude
   * to 0 to 0.15 world units. An amplitude of 0 turns the channel off. The phase is kept, so the
   * change does not jump the view.
   */
  setRhythm(channel: RhythmChannel, settings: RhythmSettings): void {
    const state = this._channels[channel];
    if (state === undefined) return;
    state.rateHz = clamp(finiteOr(settings.rateHz, state.rateHz), RHYTHM_MIN_RATE_HZ, RHYTHM_MAX_RATE_HZ);
    state.amplitude = clamp(finiteOr(settings.amplitude, 0), 0, RHYTHM_MAX_AMPLITUDE);
  }

  /** The rate and amplitude a channel is currently set to. */
  getRhythm(channel: RhythmChannel): RhythmSettings {
    const state = this._channels[channel];
    return { rateHz: state.rateHz, amplitude: state.amplitude };
  }

  afterPosition(state: CameraFrameState, deltaTime: number): void {
    const step = deltaTime > 0 ? Math.min(deltaTime, MAX_STEP_SECONDS) : 0;
    const breath = this._channels.breath;
    const heartbeat = this._channels.heartbeat;
    breath.phase = advancePhase(breath.phase, breath.rateHz, step);
    heartbeat.phase = advancePhase(heartbeat.phase, heartbeat.rateHz, step);

    const raw =
      breath.amplitude * breathShape(breath.phase) + heartbeat.amplitude * heartbeatShape(heartbeat.phase);
    const offset = raw * clamp(finiteOr(this._getMotionScale(), 1), 0, 1);
    if (offset === 0) return;

    state.position.y += offset;
    state.target.y += offset;
  }
}
