import { describe, expect, it } from 'vitest';
import { DEFAULT_CROUCH_SMOOTHING_TAU, stepCrouchAmount } from './CrouchSmoothing';

describe('stepCrouchAmount', () => {
  it('eases toward the target instead of snapping', () => {
    const next = stepCrouchAmount(0, 1, 1 / 60);
    expect(next).toBeGreaterThan(0);
    expect(next).toBeLessThan(1);
    expect(DEFAULT_CROUCH_SMOOTHING_TAU).toBeCloseTo(0.12, 6);
  });

  it('reaches the target after enough time', () => {
    let value = 0;
    for (let i = 0; i < 120; i += 1) value = stepCrouchAmount(value, 1, 1 / 60);
    expect(value).toBeCloseTo(1, 5);
  });

  it('snaps when the time constant is zero', () => {
    expect(stepCrouchAmount(0.2, 1, 1 / 60, 0)).toBe(1);
  });

  it('falls back to the default for an invalid time constant', () => {
    expect(stepCrouchAmount(0, 1, 1 / 60, Number.NaN)).toBe(
      stepCrouchAmount(0, 1, 1 / 60),
    );
  });
});
