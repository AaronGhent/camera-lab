import type { Vector3Like } from './types';

/** Explicit camera pose for the free mode. */
export interface FreeCameraPose {
  position: Vector3Like;
  target: Vector3Like;
  up?: Vector3Like;
  rollDeg?: number;
  fovDeg?: number;
  nearPlane?: number;
}

/** Stores the current free-camera pose. */
export class FreeCameraController {
  private _pose: FreeCameraPose | null = null;

  get pose(): FreeCameraPose | null {
    return this._pose;
  }

  setPose(pose: FreeCameraPose | null): void {
    this._pose = pose ? clonePose(pose) : null;
  }

  clear(): void {
    this._pose = null;
  }
}

const clonePose = (pose: FreeCameraPose): FreeCameraPose => ({
  position: { ...pose.position },
  target: { ...pose.target },
  up: pose.up ? { ...pose.up } : undefined,
  rollDeg: pose.rollDeg,
  fovDeg: pose.fovDeg,
  nearPlane: pose.nearPlane,
});
