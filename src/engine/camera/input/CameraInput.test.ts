import { describe, expect, it } from 'vitest';
import {
  applyDeadzone,
  parseCameraInputConfig,
  resolveCameraInputSettings,
  shapeLookValue,
} from './CameraInput';

describe('CameraInput math', () => {
  it('removes deadzone and rescales the axis', () => {
    expect(applyDeadzone(0.05, 0.1)).toBe(0);
    expect(applyDeadzone(1, 0.1)).toBeCloseTo(1);
    expect(applyDeadzone(-0.55, 0.1)).toBeCloseTo(-0.5);
  });

  it('applies sensitivity and response exponent', () => {
    expect(shapeLookValue(0.5, 2, 1)).toBeCloseTo(1);
    expect(shapeLookValue(-1, 0.5, 2)).toBeCloseTo(-0.5);
    expect(shapeLookValue(0.5, 1, 2)).toBeCloseTo(0.25);
  });

  it('resolves settings and parses config safely', () => {
    const settings = resolveCameraInputSettings({ sensitivity: 100, deadzone: 5 });
    expect(settings.sensitivity).toBe(10);
    expect(settings.deadzone).toBe(0.9);
    const parsed = parseCameraInputConfig({
      settings: { invertX: true },
      bindings: { lookLeft: ['KeyA'], aim: ['KeyQ'] },
    });
    expect(parsed).not.toBeInstanceOf(Error);
    if (parsed instanceof Error) return;
    expect(parsed.settings.invertX).toBe(true);
    expect(parsed.bindings.lookLeft).toEqual(['KeyA']);
    expect(parseCameraInputConfig('{bad')).toBeInstanceOf(Error);
  });
});
