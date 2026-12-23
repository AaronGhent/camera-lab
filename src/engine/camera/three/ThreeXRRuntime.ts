import type { WebGLRenderer } from 'three';
import type { XRHeadPose } from '../core/XRRig';
import { XRRuntimeBase, type XRRuntimeOptions } from '../core/XRRuntime';

interface ThreeXRPositionLike {
  x: number;
  y: number;
  z: number;
}

interface ThreeXRQuaternionLike extends ThreeXRPositionLike {
  w: number;
}

interface ThreeXRCameraLike {
  position?: ThreeXRPositionLike;
  quaternion?: ThreeXRQuaternionLike;
}

interface ThreeXRManagerLike {
  enabled: boolean;
  setSession(session: unknown | null): Promise<void> | void;
  getCamera?(): ThreeXRCameraLike;
  setReferenceSpaceType?(type: string): void;
  setFramebufferScaleFactor?(factor: number): void;
}

interface XRSessionLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
  end(): Promise<void>;
}

interface XRSystemLike {
  isSessionSupported(mode: string): Promise<boolean>;
  requestSession(mode: string, init?: { optionalFeatures?: string[] }): Promise<XRSessionLike>;
}

const getXRSystem = (): XRSystemLike | null => {
  const nav = (globalThis as { navigator?: { xr?: XRSystemLike } }).navigator;
  return nav?.xr ?? null;
};

/** Three.js WebXR session runtime that emits stereo frames from the engine XR camera. */
export class ThreeXRRuntime extends XRRuntimeBase {
  private readonly _renderer: WebGLRenderer;
  private _session: XRSessionLike | null = null;
  private readonly _handleSessionEnd = (): void => {
    this._session = null;
    this._xr().enabled = false;
    this.markEnded();
  };

  constructor(renderer: WebGLRenderer, options: XRRuntimeOptions = {}) {
    super(options);
    this._renderer = renderer;
  }

  private _xr(): ThreeXRManagerLike {
    return (this._renderer as unknown as { xr: ThreeXRManagerLike }).xr;
  }

  async isSupported(): Promise<boolean> {
    const system = getXRSystem();
    if (!system) return false;
    try {
      return await system.isSessionSupported(this.sessionMode);
    } catch (error) {
      this.markError(error);
      return false;
    }
  }

  async start(): Promise<boolean> {
    if (this._active) return true;
    const system = getXRSystem();
    if (!system) {
      this.markError(new Error('WebXR is not available in this environment'));
      return false;
    }
    try {
      const xr = this._xr();
      xr.setReferenceSpaceType?.(this.rig.settings.originMode);
      xr.setFramebufferScaleFactor?.(this.framebufferScaleFactor);
      const session = await system.requestSession(this.sessionMode, {
        optionalFeatures: this.options.optionalFeatures ?? ['local-floor', 'hand-tracking'],
      });
      xr.enabled = true;
      await xr.setSession(session);
      this._session = session;
      session.addEventListener('end', this._handleSessionEnd);
      this.markStarted();
      this.update();
      return true;
    } catch (error) {
      this.markError(error);
      return false;
    }
  }

  async end(): Promise<void> {
    const session = this._session;
    if (!session) {
      this.markEnded();
      return;
    }
    try {
      await session.end();
    } catch (error) {
      this.markError(error);
    } finally {
      session.removeEventListener?.('end', this._handleSessionEnd);
      this._session = null;
      this._xr().enabled = false;
      this.markEnded();
    }
  }

  protected sampleHeadPose(): XRHeadPose | null {
    const camera = this._xr().getCamera?.();
    if (!camera?.position || !camera.quaternion) return null;
    const position = camera.position;
    const orientation = camera.quaternion;
    return {
      position: { x: position.x, y: position.y, z: position.z },
      orientation: {
        x: orientation.x,
        y: orientation.y,
        z: orientation.z,
        w: orientation.w,
      },
    };
  }

  dispose(): void {
    this._session?.removeEventListener?.('end', this._handleSessionEnd);
    this._session = null;
    super.dispose();
  }
}
