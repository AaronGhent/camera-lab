import { WebXRDefaultExperience, type Scene } from '@babylonjs/core';
import type { XRHeadPose } from '../core/XRRig';
import { XRRuntimeBase, type XRRuntimeOptions } from '../core/XRRuntime';

interface BabylonXRVectorLike {
  x: number;
  y: number;
  z: number;
  w?: number;
}

interface BabylonXREndObserverLike {
  add(listener: () => void): unknown;
  remove?(observer: unknown): void;
}

interface BabylonXRExperienceLike {
  baseExperience: {
    camera?: {
      globalPosition?: BabylonXRVectorLike;
      position?: BabylonXRVectorLike;
      rotationQuaternion?: BabylonXRVectorLike | null;
      rotation?: BabylonXRVectorLike;
    } | null;
    sessionManager?: {
      onXRSessionEnded?: BabylonXREndObserverLike;
    };
    enterXRAsync(
      sessionMode: 'immersive-vr' | 'immersive-ar',
      referenceSpaceType: string,
      renderTarget?: unknown,
      sessionCreationOptions?: { optionalFeatures?: string[] },
    ): Promise<unknown>;
    exitXRAsync(): Promise<void>;
  };
  dispose(): void;
}

/** Babylon.js WebXR session runtime that emits stereo frames from the engine XR camera. */
export class BabylonXRRuntime extends XRRuntimeBase {
  private readonly _scene: Scene;
  private _experience: BabylonXRExperienceLike | null = null;
  private _endObserver: unknown = null;
  private readonly _handleSessionEnd = (): void => {
    this.markEnded();
  };

  constructor(scene: Scene, options: XRRuntimeOptions = {}) {
    super(options);
    this._scene = scene;
  }

  async isSupported(): Promise<boolean> {
    const nav = (
      globalThis as {
        navigator?: { xr?: { isSessionSupported(mode: string): Promise<boolean> } };
      }
    ).navigator;
    if (!nav?.xr) return false;
    try {
      return await nav.xr.isSessionSupported(this.sessionMode);
    } catch (error) {
      this.markError(error);
      return false;
    }
  }

  async start(): Promise<boolean> {
    if (this._active) return true;
    try {
      const experience = (await WebXRDefaultExperience.CreateAsync(this._scene, {
        disableDefaultUI: true,
      })) as unknown as BabylonXRExperienceLike;
      this._experience = experience;
      const ended = experience.baseExperience.sessionManager?.onXRSessionEnded;
      if (ended) this._endObserver = ended.add(this._handleSessionEnd);
      await experience.baseExperience.enterXRAsync(
        this.sessionMode,
        this.rig.settings.originMode,
        undefined,
        { optionalFeatures: this.options.optionalFeatures ?? ['local-floor', 'hand-tracking'] },
      );
      this.markStarted();
      this.update();
      return true;
    } catch (error) {
      this.markError(error);
      this._experience?.dispose();
      this._experience = null;
      this._endObserver = null;
      return false;
    }
  }

  async end(): Promise<void> {
    const experience = this._experience;
    if (!experience) {
      this.markEnded();
      return;
    }
    try {
      await experience.baseExperience.exitXRAsync();
    } catch (error) {
      this.markError(error);
    } finally {
      this.markEnded();
    }
  }

  protected sampleHeadPose(): XRHeadPose | null {
    const camera = this._experience?.baseExperience.camera;
    const position = camera?.globalPosition ?? camera?.position;
    const rotation = camera?.rotationQuaternion ?? camera?.rotation;
    if (!position || !rotation) return null;
    const w = typeof rotation.w === 'number' ? rotation.w : 1;
    return {
      position: { x: position.x, y: position.y, z: position.z },
      orientation: { x: rotation.x, y: rotation.y, z: rotation.z, w },
    };
  }

  dispose(): void {
    const ended = this._experience?.baseExperience.sessionManager?.onXRSessionEnded;
    if (ended && this._endObserver !== null) ended.remove?.(this._endObserver);
    this._experience?.dispose();
    this._experience = null;
    this._endObserver = null;
    super.dispose();
  }
}
