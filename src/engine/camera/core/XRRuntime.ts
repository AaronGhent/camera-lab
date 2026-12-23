import {
  XRStereoRig,
  type XRHeadPose,
  type XRStereoFrame,
  type XRStereoRigSettings,
} from './XRRig';
import type { Vector3Like } from './types';

/** WebXR session mode supported by the engine runtimes. */
export type XRSessionMode = 'immersive-vr' | 'immersive-ar';

/** Options shared by engine WebXR session runtimes. */
export interface XRRuntimeOptions {
  /** Initial stereo rig settings. */
  stereo?: Partial<XRStereoRigSettings>;
  /** WebXR session mode. Defaults to `immersive-vr`. */
  sessionMode?: XRSessionMode;
  /** Scale applied to the XR swapchain before compositor reprojection. */
  framebufferScaleFactor?: number;
  /** Optional WebXR features requested on session creation. */
  optionalFeatures?: string[];
  /** Called for every stereo frame produced while the session is active. */
  onFrame?: (frame: XRStereoFrame) => void;
  /** Called once when the browser or runtime ends the session. */
  onSessionEnd?: () => void;
}

/** Engine WebXR session runtime contract. */
export interface XRRuntime {
  /** Whether a session is currently active. */
  readonly active: boolean;
  /** Stereo rig owned by the runtime. */
  readonly rig: XRStereoRig;
  /** Most recent stereo frame, or null before the first sample. */
  readonly lastFrame: XRStereoFrame | null;
  /** Most recent session or sampling error. */
  readonly lastError: Error | null;
  /** Resolve whether the browser can run the configured session mode. */
  isSupported(): Promise<boolean>;
  /** Request and configure an engine XR session. */
  start(): Promise<boolean>;
  /** End the active session. */
  end(): Promise<void>;
  /** Emit a stereo frame from an explicit head pose or the engine XR camera. */
  update(headPose?: XRHeadPose | null): XRStereoFrame | null;
  /** Rotate the rig by one snap turn. */
  snapTurn(direction: -1 | 1): void;
  /** Re-align tracking with a world origin. */
  recenter(origin?: Vector3Like): void;
  /** Update stereo rig settings. */
  setSettings(settings: Partial<XRStereoRigSettings>): void;
  /** Release session listeners and cached frames. */
  dispose(): void;
}

export interface XRRuntime {
  readonly active: boolean;
  readonly rig: XRStereoRig;
  readonly lastFrame: XRStereoFrame | null;
  readonly lastError: Error | null;
  isSupported(): Promise<boolean>;
  start(): Promise<boolean>;
  end(): Promise<void>;
  update(headPose?: XRHeadPose | null): XRStereoFrame | null;
  snapTurn(direction: -1 | 1): void;
  recenter(origin?: Vector3Like): void;
  setSettings(settings: Partial<XRStereoRigSettings>): void;
  dispose(): void;
}

const toError = (value: unknown): Error => {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' ? value : String(value));
};

/** Shared lifecycle for engine WebXR session runtimes. */
export abstract class XRRuntimeBase implements XRRuntime {
  readonly rig: XRStereoRig;
  protected readonly options: XRRuntimeOptions;
  protected _active = false;
  protected _lastFrame: XRStereoFrame | null = null;
  protected _lastError: Error | null = null;

  constructor(options: XRRuntimeOptions = {}) {
    this.options = options;
    this.rig = new XRStereoRig(options.stereo);
  }

  get active(): boolean {
    return this._active;
  }

  get lastFrame(): XRStereoFrame | null {
    return this._lastFrame;
  }

  get lastError(): Error | null {
    return this._lastError;
  }

  /** Configured WebXR session mode. */
  get sessionMode(): XRSessionMode {
    return this.options.sessionMode ?? 'immersive-vr';
  }

  /** Clamped XR framebuffer scale factor. */
  get framebufferScaleFactor(): number {
    const value = this.options.framebufferScaleFactor;
    if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
    return Math.min(2, Math.max(0.5, value));
  }

  protected markStarted(): void {
    this._active = true;
    this._lastError = null;
  }

  protected markEnded(): void {
    if (!this._active) return;
    this._active = false;
    this._lastFrame = null;
    this.options.onSessionEnd?.();
  }

  protected markError(value: unknown): void {
    this._lastError = toError(value);
  }

  protected applySettingsToSession(): void {}

  setSettings(settings: Partial<XRStereoRigSettings>): void {
    this.rig.setSettings(settings);
    this.applySettingsToSession();
  }

  snapTurn(direction: -1 | 1): void {
    this.rig.snapTurn(direction);
  }

  recenter(origin?: Vector3Like): void {
    this.rig.recenter(origin);
  }

  /** Sample the engine XR camera, or return null while tracking is unavailable. */
  protected abstract sampleHeadPose(): XRHeadPose | null;

  update(headPose: XRHeadPose | null = this.sampleHeadPose()): XRStereoFrame | null {
    if (!this._active) return null;
    if (!headPose) return this._lastFrame;
    try {
      const frame = this.rig.frameFromHeadPose(headPose);
      this._lastFrame = frame;
      this.options.onFrame?.(frame);
      return frame;
    } catch (error) {
      this.markError(error);
      return null;
    }
  }

  abstract isSupported(): Promise<boolean>;
  abstract start(): Promise<boolean>;
  abstract end(): Promise<void>;
  dispose(): void {
    this._active = false;
    this._lastFrame = null;
  }
}
