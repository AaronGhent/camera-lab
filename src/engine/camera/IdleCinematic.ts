/**
 * Idle cinematic camera timer (Requirements 11.4, 11.5).
 *
 * Pure so the decision can be tested without the render loop. `main.ts` runs
 * it once per gameplay frame and performs the returned action.
 */

/** Seconds of gameplay inactivity before the camera enters cinematic mode. */
export const CINEMATIC_IDLE_TIMEOUT_SECONDS = 30;

export type IdleCinematicAction =
  /** Nothing to do this frame. */
  | 'none'
  /** Start the idle cinematic shot (`toggleCinematic`). */
  | 'enter'
  /** Other gameplay input ends the idle cinematic (`toggleCinematic`). */
  | 'exit'
  /** A Camera_Cycle press: step the cycle (`cycleThirdPerson`). From cinematic that lands on near. */
  | 'cycle';

export interface IdleCinematicInput {
  idleSeconds: number;
  dt: number;
  /** Any gameplay input this frame, including the camera cycle press. */
  hasInput: boolean;
  /** A Camera_Cycle press is pending this frame. */
  cycleRequested: boolean;
  cinematicActive: boolean;
  timeoutSeconds?: number;
}

export interface IdleCinematicResult {
  idleSeconds: number;
  action: IdleCinematicAction;
}

export function stepIdleCinematic(input: IdleCinematicInput): IdleCinematicResult {
  const { dt, hasInput, cycleRequested, cinematicActive } = input;
  const timeout = input.timeoutSeconds ?? CINEMATIC_IDLE_TIMEOUT_SECONDS;

  // A cycle press resets the timer and is the only action that frame. It wins
  // over the generic input break, so a press made together with a movement key
  // while the cinematic runs still lands on near instead of stepping on from
  // the framing the break would have restored.
  if (cycleRequested) return { idleSeconds: 0, action: 'cycle' };

  if (hasInput) {
    return { idleSeconds: 0, action: cinematicActive ? 'exit' : 'none' };
  }

  const idleSeconds = input.idleSeconds + dt;
  if (idleSeconds >= timeout && !cinematicActive) {
    // Reset on entry so the condition cannot retrigger every frame.
    return { idleSeconds: 0, action: 'enter' };
  }
  return { idleSeconds, action: 'none' };
}
