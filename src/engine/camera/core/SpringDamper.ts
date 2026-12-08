/**
 * Damped spring helper shared by the body mount and the kick plugin.
 *
 * Integrates x'' = w² (target - x) - 2 ζ w x' with semi-implicit Euler: velocity is updated
 * first, then position. Each call splits its time step into sub-steps of at most 1/240 s, so a
 * 100 ms frame stays stable up to a natural frequency of about 10 Hz. Pure math, no allocations.
 */

/** State of one spring axis. */
export interface SpringState {
  /** Displacement from rest. */
  position: number;
  /** Rate of change of the displacement, in units per second. */
  velocity: number;
}

/** Longest integration step. Stiff springs need this to stay stable at 60 fps frame times. */
const MAX_SUBSTEP_SECONDS = 1 / 240;

/**
 * Advance a spring toward `target` by `dt` seconds.
 *
 * `dampingRatio` of 1 is critical damping. Values below 1 overshoot and ring, and 0 never settles.
 * Callers pass finite numbers. A non-finite target poisons the state.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  naturalFrequencyHz: number,
  dampingRatio: number,
  dt: number,
): void {
  if (!(dt > 0)) return;
  const omega = 2 * Math.PI * Math.max(0, naturalFrequencyHz);
  const omegaSquared = omega * omega;
  const damping = 2 * Math.max(0, dampingRatio) * omega;
  const substeps = Math.ceil(dt / MAX_SUBSTEP_SECONDS);
  const h = dt / substeps;
  let position = state.position;
  let velocity = state.velocity;
  for (let i = 0; i < substeps; i += 1) {
    velocity += h * (omegaSquared * (target - position) - damping * velocity);
    position += h * velocity;
  }
  state.position = position;
  state.velocity = velocity;
}
