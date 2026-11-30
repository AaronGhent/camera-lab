/**
 * three.js camera system.
 *
 * Wraps {@link CameraRig} with a three.js backend: the rig owns the pipeline,
 * this class applies poses to a `PerspectiveCamera` and hides the follow
 * object in first person.
 */

import { type Object3D, type PerspectiveCamera, Quaternion, Vector3 } from 'three';
import {
  CameraRig,
  type CameraFrame,
  type CameraRigBackend,
  type CameraRigInput,
  type CameraRigOptions,
} from '../core/CameraRig';
import { QueryOcclusionResolver } from '../core/QueryOcclusionResolver';
import { QueryDitheringSystem } from '../core/QueryDitheringSystem';
import type {
  CameraAnimation,
  DialogueCameraPose,
  FocusTarget,
  SettingsProfile,
  ShakeParams,
  SplinePath,
  Vector3Like,
} from '../core';

const RAD_TO_DEG = 180 / Math.PI;
/** Options for {@link ThreeCameraSystem}. It accepts everything {@link CameraRigOptions} does. */
export interface ThreeCameraSystemOptions extends CameraRigOptions {
  /** Disable prop fading even when a scene query is supplied. */
  enableDithering?: boolean;
}

export class ThreeCameraSystem implements CameraRigBackend {
  readonly rig: CameraRig;

  private readonly _camera: PerspectiveCamera;
  private readonly _follow: Object3D;
  private readonly _occlusion: QueryOcclusionResolver | null;
  private readonly _dithering: QueryDitheringSystem | null;
  private readonly _worldPosition = new Vector3();
  private readonly _worldQuaternion = new Quaternion();
  private _followVisible = true;
  private _originalFollowVisible: boolean | null = null;

  constructor(
    camera: PerspectiveCamera,
    follow: Object3D,
    input: CameraRigInput,
    options: ThreeCameraSystemOptions = {},
  ) {
    this._camera = camera;
    this._follow = follow;
    this._followVisible = follow.visible;

    const sceneQuery = options.sceneQuery;
    this._occlusion = sceneQuery ? new QueryOcclusionResolver(sceneQuery) : null;
    this._dithering = sceneQuery && options.enableDithering !== false
      ? new QueryDitheringSystem(sceneQuery)
      : null;

    this.rig = new CameraRig(this, input, options);
  }

  update(deltaTime: number): void {
    this.rig.update(deltaTime);
  }

  get activeMode(): string {
    return this.rig.activeMode;
  }

  get isTransitioning(): boolean {
    return this.rig.isTransitioning;
  }

  getFollowTargetWorldPosition(): Vector3Like {
    return this.rig.getFollowTargetWorldPosition();
  }

  setMode(modeName: string, transitionDuration?: number): void {
    this.rig.setMode(modeName, transitionDuration);
  }

  cycleThirdPerson(): void {
    this.rig.cycleThirdPerson();
  }

  setThirdPersonPreset(preset: 'close' | 'medium' | 'far'): void {
    this.rig.setThirdPersonPreset(preset);
  }

  toggleFirstPerson(): void {
    this.rig.toggleFirstPerson();
  }

  toggleCinematic(): void {
    this.rig.toggleCinematic();
  }

  setCrouchAmount(amount: number): void {
    this.rig.setCrouchAmount(amount);
  }

  setTightSpace(active: boolean, transitionDuration?: number): void {
    this.rig.setTightSpace(active, transitionDuration);
  }

  setInvertX(invert: boolean): void {
    this.rig.setInvertX(invert);
  }

  setInvertY(invert: boolean): void {
    this.rig.setInvertY(invert);
  }

  setRotation(azimuth: number, elevation: number, duration: number): void {
    this.rig.setRotation(azimuth, elevation, duration);
  }

  resetBehindPlayer(duration: number, headingRad?: number): void {
    this.rig.resetBehindPlayer(duration, headingRad);
  }

  setDialogueShot(
    pose: DialogueCameraPose | null,
    transitionSeconds?: number,
    options?: { hidePlayer?: boolean },
  ): void {
    this.rig.setDialogueShot(pose, transitionSeconds, options);
  }

  pushProfile(name: string, priority: number, blendDuration?: number): void {
    this.rig.pushProfile(name, priority, blendDuration);
  }

  popProfile(name: string, blendDuration?: number): void {
    this.rig.popProfile(name, blendDuration);
  }

  registerProfile(name: string, profile: SettingsProfile): void {
    this.rig.registerProfile(name, profile);
  }

  addShake(params: ShakeParams): void {
    this.rig.addShake(params);
  }

  tryLockOn(candidates: FocusTarget[]): boolean {
    return this.rig.tryLockOn(candidates);
  }

  releaseLock(): void {
    this.rig.releaseLock();
  }

  enterTetheredSpline(spline: SplinePath): void {
    this.rig.enterTetheredSpline(spline);
  }

  enterTimedSpline(spline: SplinePath): void {
    this.rig.enterTimedSpline(spline);
  }

  exitSpline(): void {
    this.rig.exitSpline();
  }

  swapShoulder(): void {
    this.rig.swapShoulder();
  }

  playAnimation(
    animation: CameraAnimation,
    onComplete?: () => void,
    onInterrupt?: () => void,
  ): string {
    return this.rig.playAnimation(animation, onComplete, onInterrupt);
  }

  stopAnimation(id: string): void {
    this.rig.stopAnimation(id);
  }

  stopAllAnimations(): void {
    this.rig.stopAllAnimations();
  }

  dispose(): void {
    this.rig.dispose();
    if (this._originalFollowVisible !== null) {
      this._follow.visible = this._originalFollowVisible;
      this._originalFollowVisible = null;
    }
  }

  getFollowPosition(): Vector3Like {
    this._follow.getWorldPosition(this._worldPosition);
    return {
      x: this._worldPosition.x,
      y: this._worldPosition.y,
      z: this._worldPosition.z,
    };
  }

  getFollowHeadingDeg(): number {
    this._follow.getWorldQuaternion(this._worldQuaternion);
    return 2 * Math.atan2(this._worldQuaternion.y, this._worldQuaternion.w) * RAD_TO_DEG;
  }

  setFollowVisible(visible: boolean): void {
    if (visible === this._followVisible) return;
    if (this._originalFollowVisible === null) {
      this._originalFollowVisible = this._follow.visible;
    }
    this._followVisible = visible;
    this._follow.visible = visible;
  }

  applyFrame(frame: CameraFrame): void {
    this._camera.position.set(frame.position.x, frame.position.y, frame.position.z);
    this._camera.lookAt(frame.target.x, frame.target.y, frame.target.z);
    this._camera.fov = frame.fovDeg;
    this._camera.near = frame.nearPlane;
    this._camera.updateProjectionMatrix();
  }

  resolveOcclusion(
    desiredPosition: Vector3Like,
    pivot: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3Like {
    if (!this._occlusion) return desiredPosition;
    return this._occlusion.resolve(pivot, desiredPosition, profile, deltaTime);
  }

  updateDithering(
    cameraPosition: Vector3Like,
    pivot: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): void {
    this._dithering?.update(cameraPosition, pivot, profile, deltaTime);
  }

  restoreDithering(): void {
    this._dithering?.restore();
  }
}

export { ThreeSceneQuery } from './ThreeSceneQuery';
