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
  DebugPanelCamera,
  DebugPanelStats,
  PHOTO_VIEWS,
  PhotoMode,
} from 'camera-lab/debug';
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

  it('wires ./game and ./debug into the export map', () => {
    expect(pkg.exports['./game']).toEqual({
      types: './lib/engine/camera/game/index.d.ts',
      import: './lib/game.js',
    });
    expect(pkg.exports['./debug']).toEqual({
      types: './lib/engine/camera/debug/index.d.ts',
      import: './lib/debug.js',
    });
  });
});
