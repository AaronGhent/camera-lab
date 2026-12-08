/**
 * Cinematic lens clearance.
 *
 * Cinematic shots include low and long-lens angles. Grass blades reach about
 * 1.2 units (VegetationSystem bladeHeight 1.0 + bladeHeightVar 0.2), but the
 * gameplay ground clamp only keeps the lens 0.5 units up, so low shots and
 * shots over rising terrain put the lens, or the line of sight to the player,
 * inside the grass. This computes how far to lift the camera so both clear
 * it. The lift is a continuous function of the camera position, so slow
 * cinematic moves stay smooth (no per-frame popping).
 */

/** Minimum lens height above ground: grass tips (1.2) + wind lean and margin. */
export const CINEMATIC_LENS_CLEARANCE = 1.8;

/** Minimum line-of-sight height above ground between the lens and the subject. */
export const CINEMATIC_SIGHTLINE_CLEARANCE = 1.5;

/**
 * Fraction of the sightline (from the lens) that must clear the grass. The
 * last stretch is the player's own footprint, which they are standing in.
 */
const SIGHTLINE_CHECK_EXTENT = 0.8;

/** Number of sightline samples between the lens and SIGHTLINE_CHECK_EXTENT. */
const SIGHTLINE_SAMPLES = 24;

/** Upper bound on the lift so a cliff edge cannot launch the camera skyward. */
export const CINEMATIC_MAX_LIFT = 10;

/** Read-only 3D point used by cinematic clearance. */
export interface Point3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Upward offset (>= 0) to apply to `camera` so the lens sits at least
 * `CINEMATIC_LENS_CLEARANCE` above the ground and the sightline to `target`
 * stays at least `CINEMATIC_SIGHTLINE_CLEARANCE` above it over the first
 * `SIGHTLINE_CHECK_EXTENT` of its length.
 *
 * Raising the lens by `d` raises the sightline at fraction `t` by `(1 - t) d`,
 * so each sample's requirement is divided by `(1 - t)`.
 */
export function cinematicLensLift(
  camera: Point3,
  target: Point3,
  groundHeightAt: (x: number, z: number) => number,
): number {
  let lift = 0;

  const lensGround = groundHeightAt(camera.x, camera.z);
  if (Number.isFinite(lensGround)) {
    lift = Math.max(lift, lensGround + CINEMATIC_LENS_CLEARANCE - camera.y);
  }

  for (let i = 1; i <= SIGHTLINE_SAMPLES; i++) {
    const t = (i / SIGHTLINE_SAMPLES) * SIGHTLINE_CHECK_EXTENT;
    const x = camera.x + (target.x - camera.x) * t;
    const y = camera.y + (target.y - camera.y) * t;
    const z = camera.z + (target.z - camera.z) * t;
    const ground = groundHeightAt(x, z);
    if (!Number.isFinite(ground)) continue;
    const deficit = ground + CINEMATIC_SIGHTLINE_CLEARANCE - y;
    if (deficit > 0) lift = Math.max(lift, deficit / (1 - t));
  }

  return Math.min(Math.max(0, lift), CINEMATIC_MAX_LIFT);
}
