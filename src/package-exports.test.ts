import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CINEMATIC_IDLE_TIMEOUT_SECONDS,
  HudVisibility,
  LetterboxOverlay,
  stepIdleCinematic,
} from 'camera-lab/game';
import {
  CinematicSequenceEditor,
  DebugPanelCamera,
  DebugPanelStats,
  PHOTO_VIEWS,
  PhotoMode,
} from 'camera-lab/debug';
import {
  DEFAULT_CAMERA_INPUT_SETTINGS,
  DomCameraInput,
  resolveCameraInputSettings,
} from 'camera-lab/input';
import {
  DEFAULT_XR_STEREO_RIG_SETTINGS,
  XRStereoRig,
  resolveXRStereoRigSettings,
} from 'camera-lab/xr';
import {
  CameraComposer,
  BoxConfiner,
  CameraEventEmitter,
  CameraPipelineRuntime,
  CameraRig,
  CameraSnapshotRecorder,
  CINEMATIC_GROUND_REST,
  CinematicSequencePlayer,
  FreeCameraController,
  lensVerticalFovDeg,
  resolveCameraAccessibility,
  resolveLensSettings,
  UNDERWATER_CAMERA_MARGIN,
} from 'camera-lab/core';
import type {
  CameraDebugPanel,
  DebugPanelStatsDeps,
  InputManager,
  InputState,
  PhotoEnterOptions,
  PhotoFrameOptions,
  PhotoModeDeps,
  PhotoPose,
  PhotoTarget,
  PhotoView,
  Vec3Like,
} from 'camera-lab/debug';

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
) as {
  exports: Record<string, { types: string; import: string }>;
};

describe('package exports', () => {
  it('imports every new game export', () => {
    expect(typeof HudVisibility).toBe('function');
    expect(typeof stepIdleCinematic).toBe('function');
    expect(CINEMATIC_IDLE_TIMEOUT_SECONDS).toBe(30);
    expect(typeof LetterboxOverlay).toBe('function');
  });

  it('imports every new debug export', () => {
    expect(typeof PhotoMode).toBe('function');
    expect(typeof CinematicSequenceEditor).toBe('function');
    expect(typeof DebugPanelCamera).toBe('function');
    expect(typeof DebugPanelStats).toBe('function');
    expect(PHOTO_VIEWS.front.azimuthDeg).toBe(0);
  });

  it('keeps the debug public types available', () => {
    const _deps: PhotoModeDeps | null = null;
    const _enter: PhotoEnterOptions | null = null;
    const _frame: PhotoFrameOptions | null = null;
    const _pose: PhotoPose | null = null;
    const _target: PhotoTarget | null = null;
    const _view: PhotoView | null = null;
    const _vec: Vec3Like | null = null;
    const _panel: CameraDebugPanel | null = null;
    const _stats: DebugPanelStatsDeps | null = null;
    const _input: InputManager | null = null;
    const _state: InputState | null = null;
    expect([
      _deps,
      _enter,
      _frame,
      _pose,
      _target,
      _view,
      _vec,
      _panel,
      _stats,
      _input,
      _state,
    ]).toHaveLength(11);
  });

  it('imports the new input export', () => {
    expect(typeof DomCameraInput).toBe('function');
    expect(DEFAULT_CAMERA_INPUT_SETTINGS.sensitivity).toBe(1);
    expect(resolveCameraInputSettings({ sensitivity: 2 }).sensitivity).toBe(2);
  });

  it('imports the new core exports', () => {
    expect(typeof CameraRig).toBe('function');
    expect(typeof CameraPipelineRuntime).toBe('function');
    expect(typeof CameraEventEmitter).toBe('function');
    expect(typeof BoxConfiner).toBe('function');
    expect(typeof CameraComposer).toBe('function');
    expect(typeof CameraSnapshotRecorder).toBe('function');
    expect(typeof CinematicSequencePlayer).toBe('function');
    expect(typeof FreeCameraController).toBe('function');
    expect(UNDERWATER_CAMERA_MARGIN).toBe(0.3);
    expect(CINEMATIC_GROUND_REST).toEqual({ lift: 0, dolly: 1 });
    expect(resolveCameraAccessibility({}).motionScale).toBe(1);
    expect(lensVerticalFovDeg(resolveLensSettings({}))).toBeGreaterThan(0);
  });

  it('imports the XR stereo rig export', () => {
    expect(typeof XRStereoRig).toBe('function');
    expect(DEFAULT_XR_STEREO_RIG_SETTINGS.ipdMeters).toBe(0.064);
    expect(resolveXRStereoRigSettings({ worldScale: 2 }).worldScale).toBe(2);
  });

  it('wires ./game, ./debug, ./input and ./xr into the export map', () => {
    expect(pkg.exports['./game']).toEqual({
      types: './lib/engine/camera/game/index.d.ts',
      import: './lib/game.js',
    });
    expect(pkg.exports['./debug']).toEqual({
      types: './lib/engine/camera/debug/index.d.ts',
      import: './lib/debug.js',
    });
    expect(pkg.exports['./input']).toEqual({
      types: './lib/engine/camera/input/index.d.ts',
      import: './lib/input.js',
    });
    expect(pkg.exports['./xr']).toEqual({
      types: './lib/engine/camera/xr/index.d.ts',
      import: './lib/xr.js',
    });
  });
});
