/**
 * CameraAnimationSystem: engine-agnostic keyframe-based camera animation.
 *
 * Plays keyframe animations as an additive layer on top of gameplay camera state.
 * Supports multiple simultaneous animations combining additively, with configurable
 * blend-in/blend-out durations and per-animation completion/interruption callbacks.
 *
 * Satisfies Requirements 29.1, 29.2, 29.3, 29.4, 29.5, 29.6, 29.7
 */

import type { Vector3Like, ICameraAnimationSystem, CameraAnimation, CameraAnimationKeyframe } from './types';

// ─── Internal Types ──────────────────────────────────────────────────────────

interface AnimationInstance {
  id: string;
  animation: CameraAnimation;
  elapsed: number;
  onComplete?: () => void;
  onInterrupt?: () => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Linear interpolation between two numbers. */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep interpolation (Hermite). */
function smoothstep(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

/** Interpolate between two Vector3Like values. */
function lerpVec3(out: Vector3Like, a: Vector3Like, b: Vector3Like, t: number): Vector3Like {
  out.x = lerp(a.x, b.x, t);
  out.y = lerp(a.y, b.y, t);
  out.z = lerp(a.z, b.z, t);
  return out;
}

// ─── CameraAnimationSystem ───────────────────────────────────────────────────

/** Plays additive, keyframed camera animations. */
export class CameraAnimationSystem implements ICameraAnimationSystem {
  private _instances: AnimationInstance[] = [];
  private _nextId = 0;

  // Pre-allocated scratch objects for zero-allocation updates
  private readonly _scratchPosition: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchRotation: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchKeyframePos: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchKeyframeRot: Vector3Like = { x: 0, y: 0, z: 0 };

  get activeAnimations(): ReadonlyArray<{ name: string; progress: number }> {
    return this._instances.map((inst) => ({
      name: inst.animation.name,
      progress: inst.animation.duration > 0 ? Math.min(inst.elapsed / inst.animation.duration, 1) : 1,
    }));
  }

  play(animation: CameraAnimation, onComplete?: () => void, onInterrupt?: () => void): string {
    const id = `anim_${this._nextId++}`;
    this._instances.push({
      id,
      animation,
      elapsed: 0,
      onComplete,
      onInterrupt,
    });
    return id;
  }

  stop(animationId: string): void {
    const idx = this._instances.findIndex((inst) => inst.id === animationId);
    if (idx === -1) return;
    const inst = this._instances[idx];
    this._instances.splice(idx, 1);
    inst.onInterrupt?.();
  }

  stopAll(): void {
    const instances = this._instances.slice();
    this._instances.length = 0;
    for (const inst of instances) {
      inst.onInterrupt?.();
    }
  }

  /** `deltaTime` is in seconds. */
  update(deltaTime: number): { positionOffset: Vector3Like; rotationOffset: Vector3Like; fovOffset: number } {
    // Reset combined output
    this._scratchPosition.x = 0;
    this._scratchPosition.y = 0;
    this._scratchPosition.z = 0;
    this._scratchRotation.x = 0;
    this._scratchRotation.y = 0;
    this._scratchRotation.z = 0;
    let fovOffset = 0;

    // Track completed animations to remove after iteration
    const completed: AnimationInstance[] = [];

    for (const inst of this._instances) {
      inst.elapsed += deltaTime;

      const { animation } = inst;
      const { duration, blendInDuration, blendOutDuration, loop, keyframes } = animation;

      // Handle looping
      let localTime = inst.elapsed;
      if (loop && duration > 0) {
        localTime = localTime % duration;
      }

      // Check completion (non-looping)
      if (!loop && inst.elapsed >= duration) {
        completed.push(inst);
        // Use the final keyframe at blend-out weight for the last frame
        localTime = duration;
      }

      // Compute blend weight
      const blendWeight = this._computeBlendWeight(localTime, duration, blendInDuration, blendOutDuration);

      // Interpolate keyframes at localTime
      const { posOffset, rotOffset, fov } = this._interpolateKeyframes(keyframes, localTime);

      // Scale by blend weight and accumulate additively
      this._scratchPosition.x += posOffset.x * blendWeight;
      this._scratchPosition.y += posOffset.y * blendWeight;
      this._scratchPosition.z += posOffset.z * blendWeight;
      this._scratchRotation.x += rotOffset.x * blendWeight;
      this._scratchRotation.y += rotOffset.y * blendWeight;
      this._scratchRotation.z += rotOffset.z * blendWeight;
      fovOffset += fov * blendWeight;
    }

    // Remove completed animations and fire callbacks
    for (const inst of completed) {
      const idx = this._instances.indexOf(inst);
      if (idx !== -1) {
        this._instances.splice(idx, 1);
      }
      inst.onComplete?.();
    }

    return {
      positionOffset: { x: this._scratchPosition.x, y: this._scratchPosition.y, z: this._scratchPosition.z },
      rotationOffset: { x: this._scratchRotation.x, y: this._scratchRotation.y, z: this._scratchRotation.z },
      fovOffset,
    };
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────────

  /**
   * Compute blend weight based on current time within the animation.
   * Ramps from 0→1 during blendInDuration, holds at 1, ramps from 1→0 during blendOutDuration before end.
   */
  private _computeBlendWeight(
    localTime: number,
    duration: number,
    blendInDuration: number,
    blendOutDuration: number,
  ): number {
    if (duration <= 0) return 1;

    let weight = 1;

    // Blend in: ramp from 0 to 1 over blendInDuration
    if (blendInDuration > 0 && localTime < blendInDuration) {
      weight = smoothstep(localTime / blendInDuration);
    }

    // Blend out: ramp from 1 to 0 over blendOutDuration before end
    if (blendOutDuration > 0) {
      const blendOutStart = duration - blendOutDuration;
      if (localTime > blendOutStart) {
        const blendOutProgress = (localTime - blendOutStart) / blendOutDuration;
        weight *= 1 - smoothstep(blendOutProgress);
      }
    }

    return weight;
  }

  /**
   * Interpolate between keyframes at the given time.
   * Finds the two surrounding keyframes and lerps between them using smoothstep.
   */
  private _interpolateKeyframes(
    keyframes: CameraAnimationKeyframe[],
    time: number,
  ): { posOffset: Vector3Like; rotOffset: Vector3Like; fov: number } {
    if (keyframes.length === 0) {
      this._scratchKeyframePos.x = 0;
      this._scratchKeyframePos.y = 0;
      this._scratchKeyframePos.z = 0;
      this._scratchKeyframeRot.x = 0;
      this._scratchKeyframeRot.y = 0;
      this._scratchKeyframeRot.z = 0;
      return { posOffset: this._scratchKeyframePos, rotOffset: this._scratchKeyframeRot, fov: 0 };
    }

    if (keyframes.length === 1) {
      const kf = keyframes[0];
      this._scratchKeyframePos.x = kf.positionOffset.x;
      this._scratchKeyframePos.y = kf.positionOffset.y;
      this._scratchKeyframePos.z = kf.positionOffset.z;
      this._scratchKeyframeRot.x = kf.rotationOffset.x;
      this._scratchKeyframeRot.y = kf.rotationOffset.y;
      this._scratchKeyframeRot.z = kf.rotationOffset.z;
      return { posOffset: this._scratchKeyframePos, rotOffset: this._scratchKeyframeRot, fov: kf.fovOffset };
    }

    // Find surrounding keyframes
    let prevIdx = 0;
    for (let i = 0; i < keyframes.length - 1; i++) {
      if (keyframes[i + 1].time > time) {
        prevIdx = i;
        break;
      }
      prevIdx = i;
    }

    const nextIdx = Math.min(prevIdx + 1, keyframes.length - 1);

    // If at or past the last keyframe, use the last keyframe directly
    if (prevIdx === nextIdx || time >= keyframes[keyframes.length - 1].time) {
      const kf = keyframes[keyframes.length - 1];
      this._scratchKeyframePos.x = kf.positionOffset.x;
      this._scratchKeyframePos.y = kf.positionOffset.y;
      this._scratchKeyframePos.z = kf.positionOffset.z;
      this._scratchKeyframeRot.x = kf.rotationOffset.x;
      this._scratchKeyframeRot.y = kf.rotationOffset.y;
      this._scratchKeyframeRot.z = kf.rotationOffset.z;
      return { posOffset: this._scratchKeyframePos, rotOffset: this._scratchKeyframeRot, fov: kf.fovOffset };
    }

    // Before the first keyframe, use the first keyframe
    if (time <= keyframes[0].time) {
      const kf = keyframes[0];
      this._scratchKeyframePos.x = kf.positionOffset.x;
      this._scratchKeyframePos.y = kf.positionOffset.y;
      this._scratchKeyframePos.z = kf.positionOffset.z;
      this._scratchKeyframeRot.x = kf.rotationOffset.x;
      this._scratchKeyframeRot.y = kf.rotationOffset.y;
      this._scratchKeyframeRot.z = kf.rotationOffset.z;
      return { posOffset: this._scratchKeyframePos, rotOffset: this._scratchKeyframeRot, fov: kf.fovOffset };
    }

    const prev = keyframes[prevIdx];
    const next = keyframes[nextIdx];

    // Compute interpolation factor
    const segmentDuration = next.time - prev.time;
    const t = segmentDuration > 0 ? smoothstep((time - prev.time) / segmentDuration) : 0;

    // Interpolate position
    lerpVec3(this._scratchKeyframePos, prev.positionOffset, next.positionOffset, t);

    // Interpolate rotation
    lerpVec3(this._scratchKeyframeRot, prev.rotationOffset, next.rotationOffset, t);

    // Interpolate FOV
    const fov = lerp(prev.fovOffset, next.fovOffset, t);

    return { posOffset: this._scratchKeyframePos, rotOffset: this._scratchKeyframeRot, fov };
  }
}
