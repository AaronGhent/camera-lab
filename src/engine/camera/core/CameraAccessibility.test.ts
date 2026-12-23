import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_ACCESSIBILITY,
  resolveCameraAccessibility,
} from './CameraAccessibility';

describe('CameraAccessibility', () => {
  it('returns defaults for an empty object', () => {
    expect(resolveCameraAccessibility()).toEqual(DEFAULT_CAMERA_ACCESSIBILITY);
  });

  it('clamps values and fills invalid fields', () => {
    const resolved = resolveCameraAccessibility({
      motionScale: Number.NaN,
      shakeScale: 9,
      deadzone: -1,
      sensitivity: 0,
      reducedMotion: true,
    });
    expect(resolved.motionScale).toBe(1);
    expect(resolved.shakeScale).toBe(2);
    expect(resolved.deadzone).toBe(0);
    expect(resolved.sensitivity).toBe(0.05);
    expect(resolved.reducedMotion).toBe(true);
  });
});
