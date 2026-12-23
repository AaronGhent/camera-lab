import { describe, expect, it } from 'vitest';
import { ProfileTransitionEngine } from './TransitionEngine';
import { DEFAULT_PROFILES } from './SettingsProfile';
import {
  applyCameraBlendCurve,
  blendCameraFrames,
  CameraComposer,
  evaluateClearShot,
} from './CameraComposer';

describe('CameraComposer', () => {
  it('composes frames with per-channel weights', () => {
    const composer = new CameraComposer();
    const result = composer.compose([
      {
        frame: { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, fovDeg: 40 },
        weight: 1,
      },
      {
        frame: { position: { x: 10, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, fovDeg: 60 },
        weight: 1,
        channels: { fov: 0, position: 0.5 },
      },
    ]);
    expect(result).not.toBeNull();
    expect(result!.fovDeg).toBe(40);
    expect(result!.position.x).toBeCloseTo(10 / 3);
  });

  it('keeps the current clear-shot camera until hysteresis is exceeded', () => {
    const candidates = [
      { id: 'wide', priority: 10, visible: true },
      { id: 'close', priority: 10.05, visible: true },
    ];
    expect(evaluateClearShot(candidates, 'close', 0.1)).toBe('close');
    expect(evaluateClearShot([
      { id: 'wide', priority: 10, visible: true },
      { id: 'close', priority: 12, visible: true },
    ], 'wide', 0.1)).toBe('close');
    expect(evaluateClearShot([{ id: 'wide', priority: 10, visible: false }], 'wide', 0.1)).toBeNull();
  });

  it('applies a custom transition curve to profile blending', () => {
    const engine = new ProfileTransitionEngine();
    engine.setCurve('linear');
    const from = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration));
    const to = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration));
    from.framing.baseFov = 40;
    to.framing.baseFov = 60;
    engine.start(from, to, 1);
    expect(engine.update(0.5).framing.baseFov).toBeCloseTo(50);
  });

  it('blends frames with easing curves', () => {
    const a = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fovDeg: 40 };
    const b = { position: { x: 10, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fovDeg: 60 };
    expect(applyCameraBlendCurve(0.5, 'linear')).toBe(0.5);
    expect(applyCameraBlendCurve(0.5, 'smooth')).toBe(0.5);
    expect(blendCameraFrames(a, b, 0.5, 'linear').position.x).toBeCloseTo(5);
  });
});
