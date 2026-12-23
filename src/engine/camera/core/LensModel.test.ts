import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LENS_SETTINGS,
  focalLengthFromVerticalFov,
  lensHorizontalFovDeg,
  lensVerticalFovDeg,
  RackFocusController,
  resolveLensSettings,
} from './LensModel';

describe('LensModel', () => {
  it('maps sensor and focal length to vertical and horizontal FOV', () => {
    const lens = resolveLensSettings(DEFAULT_LENS_SETTINGS);
    const vertical = lensVerticalFovDeg(lens);
    const horizontal = lensHorizontalFovDeg(lens);
    expect(vertical).toBeCloseTo(26.99, 1);
    expect(horizontal).toBeCloseTo(39.6, 1);
    expect(focalLengthFromVerticalFov(vertical, lens.sensorHeightMm)).toBeCloseTo(50, 5);
  });

  it('respects a supplied aspect ratio', () => {
    const lens = resolveLensSettings(DEFAULT_LENS_SETTINGS);
    const wide = lensHorizontalFovDeg(lens, 21 / 9);
    expect(wide).toBeGreaterThan(lensHorizontalFovDeg(lens));
    expect(lensVerticalFovDeg(lens)).toBeCloseTo(lensVerticalFovDeg(lens));
  });

  it('eases rack focus and snaps with a zero time constant', () => {
    const controller = new RackFocusController(2, 0.2);
    controller.setTarget(10);
    controller.update(0.2);
    expect(controller.distance).toBeGreaterThan(2);
    expect(controller.distance).toBeLessThan(10);
    const snap = new RackFocusController(2, 0);
    snap.setTarget(10);
    expect(snap.update(1)).toBe(10);
  });
});
