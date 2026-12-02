/**
 * Underwater camera ceiling.
 *
 * The player still walks the seabed; there is no buoyancy or swim state. When
 * the head goes under the surface, the gameplay camera must not stay above it,
 * or the view reads as a drone shot of the seabed. The ceiling is a pure
 * function so the edge cases (head above water, camera already below, shallow
 * floor) stay testable without a scene.
 */

/** Distance kept below the sampled surface, in world units. */
export const UNDERWATER_CAMERA_MARGIN = 0.3;

/**
 * Clamp a camera Y to the water surface only while the head is submerged.
 *
 * @param cameraY current camera height
 * @param waterY sampled sea height at the follow target
 * @param headY player head height
 * @param margin how far below the surface the lens must sit
 * @returns the clamped camera height; unchanged when the head is above water
 */
export function waterCameraCeiling(
  cameraY: number,
  waterY: number,
  headY: number,
  margin: number = UNDERWATER_CAMERA_MARGIN,
): number {
  if (!Number.isFinite(cameraY) || !Number.isFinite(waterY) || !Number.isFinite(headY)) {
    return cameraY;
  }
  if (headY >= waterY) return cameraY;
  return Math.min(cameraY, waterY - margin);
}
