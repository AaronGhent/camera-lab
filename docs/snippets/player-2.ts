// Only the `snippet` region appears in the guide. The declarations stand in for the frame values
// the page computes. The export after the region counts as a use of `pose` for noUnusedLocals.
import { LocomotionAnimator } from 'camera-lab/player';

declare const dt: number;
declare const speed: number;
declare const grounded: boolean;
declare const verticalVelocity: number;
declare const turnRate: number;
declare const landImpact: number;
declare const crouchAmount: number;

// #region snippet
const animator = new LocomotionAnimator();
const pose = animator.update(dt, {
  speed,
  walkSpeed: 2.2,
  runSpeed: 7,
  grounded,
  verticalVelocity,
  turnRate,
  landImpact,
  crouch: crouchAmount,
});
// #endregion snippet

export { pose };
