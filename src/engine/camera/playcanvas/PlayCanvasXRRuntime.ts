import type { AppBase, CameraComponent, Entity } from 'playcanvas';
import type { XRHeadPose } from '../core/XRRig';
import { XRRuntimeBase, type XRRuntimeOptions } from '../core/XRRuntime';

interface PlayCanvasVectorLike {
  x: number;
  y: number;
  z: number;
}

interface PlayCanvasRotationLike extends PlayCanvasVectorLike {
  w: number;
}

interface PlayCanvasEntityLike {
  getPosition(): PlayCanvasVectorLike;
  getRotation(): PlayCanvasRotationLike;
}

interface PlayCanvasXrManagerLike {
  readonly active: boolean;
  readonly camera?: PlayCanvasEntityLike | null;
  isAvailable(type: string): boolean;
  start(
    camera: unknown,
    type: string,
    spaceType: string,
    options?: {
      framebufferScaleFactor?: number;
      optionalFeatures?: string[];
      callback?: (error: Error | null) => void;
    },
  ): void;
  end(): void;
  on?(event: string, listener: () => void): unknown;
  off?(event: string, listener: () => void): unknown;
}

const getCameraEntity = (camera: CameraComponent | Entity): PlayCanvasEntityLike => {
  const candidate = camera as unknown as {
    entity?: PlayCanvasEntityLike;
    camera?: { entity?: PlayCanvasEntityLike } | null;
  };
  if (candidate.entity) return candidate.entity;
  if (candidate.camera?.entity) return candidate.camera.entity;
  return camera as unknown as PlayCanvasEntityLike;
};

/** PlayCanvas XrManager runtime that emits stereo frames from the XR camera entity. */
export class PlayCanvasXRRuntime extends XRRuntimeBase {
  private readonly _app: AppBase;
  private readonly _camera: CameraComponent;
  private readonly _cameraEntity: PlayCanvasEntityLike;
  private readonly _handleSessionEnd = (): void => {
    this.markEnded();
  };

  constructor(
    app: AppBase,
    camera: CameraComponent | Entity,
    options: XRRuntimeOptions = {},
  ) {
    super(options);
    this._app = app;
    const candidate = camera as unknown as {
      entity?: PlayCanvasEntityLike;
      camera?: CameraComponent | null;
    };
    this._camera = (candidate.camera ?? camera) as CameraComponent;
    this._cameraEntity = getCameraEntity(camera);
    this._xr()?.on?.('end', this._handleSessionEnd);
  }

  private _xr(): PlayCanvasXrManagerLike | null {
    return (this._app as unknown as { xr?: PlayCanvasXrManagerLike | null }).xr ?? null;
  }

  async isSupported(): Promise<boolean> {
    const xr = this._xr();
    if (!xr) return false;
    try {
      return xr.isAvailable(this.sessionMode);
    } catch (error) {
      this.markError(error);
      return false;
    }
  }

  async start(): Promise<boolean> {
    if (this._active) return true;
    const xr = this._xr();
    if (!xr) {
      this.markError(new Error('PlayCanvas XR is not available'));
      return false;
    }
    try {
      const started = await new Promise<boolean>((resolve) => {
        xr.start(this._camera, this.sessionMode, this.rig.settings.originMode, {
          framebufferScaleFactor: this.framebufferScaleFactor,
          optionalFeatures: this.options.optionalFeatures ?? ['local-floor', 'hand-tracking'],
          callback: (error) => resolve(!error),
        });
      });
      if (!started) {
        this.markError(new Error('PlayCanvas XR session failed to start'));
        return false;
      }
      this.markStarted();
      this.update();
      return true;
    } catch (error) {
      this.markError(error);
      return false;
    }
  }

  async end(): Promise<void> {
    const xr = this._xr();
    try {
      xr?.end();
    } catch (error) {
      this.markError(error);
    } finally {
      this.markEnded();
    }
  }

  protected sampleHeadPose(): XRHeadPose | null {
    const entity = this._xr()?.camera ?? this._cameraEntity;
    if (!entity) return null;
    const position = entity.getPosition();
    const rotation = entity.getRotation();
    return {
      position: { x: position.x, y: position.y, z: position.z },
      orientation: { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w },
    };
  }

  dispose(): void {
    this._xr()?.off?.('end', this._handleSessionEnd);
    super.dispose();
  }
}
