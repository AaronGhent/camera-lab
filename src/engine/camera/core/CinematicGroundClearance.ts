/**
 * Cinematic ground clearance.
 *
 * Cinematic shots include low and long-lens angles over rising terrain. A raw
 * per-frame lift pops when the ground changes, so the lift and a dolly-out are
 * eased over time. The pure step keeps the behaviour testable without a scene.
 */

/** Minimum lens height above ground for a cinematic shot. */
export const CINEMATIC_GROUND_CLEARANCE = 0.6;

/** Hard floor that the lens may never cross, even mid-blend. */
export const CINEMATIC_GROUND_HARD_FLOOR = 0.2;

/** Time constant for the eased lift, in seconds. */
export const CINEMATIC_LIFT_TAU = 0.3;

/** Time constant for the eased dolly-out, in seconds. */
export const CINEMATIC_DOLLY_TAU = 0.4;

/** Deficit above which the camera starts to dolly out. */
export const CINEMATIC_DOLLY_START_DEFICIT = 4;

/** Maximum dolly scale applied to the camera offset around the pivot. */
export const CINEMATIC_DOLLY_MAX = 1.25;

/** Eased cinematic lift and dolly state. */
export interface CinematicGroundState {
  readonly lift: number;
  readonly dolly: number;
}

/** Rest state for the cinematic ground clearance. */
export const CINEMATIC_GROUND_REST: CinematicGroundState = Object.freeze({
  lift: 0,
  dolly: 1,
});

/**
 * Advance the eased lift and dolly for a ground deficit.
 *
 * @param deficit how far the lens is below the cinematic clearance
 * @param state previous lift and dolly
 * @param dt frame delta in seconds
 */
export function stepCinematicGroundClearance(
  deficit: number,
  state: CinematicGroundState,
  dt: number,
): CinematicGroundState {
  const safeDeficit = Number.isFinite(deficit) && deficit > 0 ? deficit : 0;
  const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
  const liftTarget = Math.min(safeDeficit, CINEMATIC_DOLLY_START_DEFICIT);
  const lift = state.lift + (liftTarget - state.lift) * (1 - Math.exp(-step / CINEMATIC_LIFT_TAU));
  const dollyTarget = safeDeficit > CINEMATIC_DOLLY_START_DEFICIT
    ? Math.min(CINEMATIC_DOLLY_MAX, 1 + (safeDeficit - CINEMATIC_DOLLY_START_DEFICIT) * 0.04)
    : 1;
  const dolly = state.dolly + (dollyTarget - state.dolly) * (1 - Math.exp(-step / CINEMATIC_DOLLY_TAU));
  return { lift, dolly };
}

/** Clamp the lens to the hard floor above the sampled ground. */
export function cinematicGroundFloor(cameraY: number, groundY: number): number {
  if (!Number.isFinite(cameraY) || !Number.isFinite(groundY)) return cameraY;
  return Math.max(cameraY, groundY + CINEMATIC_GROUND_HARD_FLOOR);
}
