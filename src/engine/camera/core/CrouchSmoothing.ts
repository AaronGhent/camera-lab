/** Default time constant for easing the camera crouch amount, in seconds. */
export const DEFAULT_CROUCH_SMOOTHING_TAU = 0.12;

/** Clamp a crouch value to the 0..1 range. */
function clampCrouch(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Ease a crouch amount toward its target. A time constant of 0 snaps.
 * Non-finite values fall back to the default time constant.
 */
export function stepCrouchAmount(
  current: number,
  target: number,
  dt: number,
  tau: number = DEFAULT_CROUCH_SMOOTHING_TAU,
): number {
  const safeCurrent = Number.isFinite(current) ? clampCrouch(current) : 0;
  const safeTarget = Number.isFinite(target) ? clampCrouch(target) : 0;
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const timeConstant = Number.isFinite(tau) && tau >= 0 ? tau : DEFAULT_CROUCH_SMOOTHING_TAU;

  if (timeConstant === 0) return safeTarget;
  return clampCrouch(
    safeCurrent + (safeTarget - safeCurrent) * (1 - Math.exp(-step / timeConstant)),
  );
}
