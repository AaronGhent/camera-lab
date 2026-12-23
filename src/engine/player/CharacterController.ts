/** A direction on the ground plane, in world axes. */
export interface PlanarDirection {
  x: number;
  z: number;
}

/** Held movement keys, relative to the camera. See {@link cameraRelativeDirection}. */
export interface MoveInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
}

/**
 * One frame of input for {@link CharacterController.update}. Only the direction of `move`
 * matters, not its length. `jump` fires when it goes from released to held, not while held.
 */
export interface CharacterInput {
  move: PlanarDirection;
  sprint: boolean;
  jump: boolean;
  crouch?: boolean;
}

/** Tuning for {@link CharacterController}. Distances are world units and times are seconds. */
export interface CharacterConfig {
  /** Speed while walking, in units per second. */
  walkSpeed: number;
  /** Speed while sprinting, in units per second. */
  runSpeed: number;
  /** How fast velocity approaches the target while a move direction is held, in units per second squared. */
  acceleration: number;
  /** How fast velocity falls to zero when no move direction is held, in units per second squared. */
  deceleration: number;
  /** Fastest the heading turns, in radians per second. */
  turnRate: number;
  /** Downward acceleration while airborne, in units per second squared. */
  gravity: number;
  /** Upward speed at the start of a jump, in units per second. */
  jumpSpeed: number;
  /** Largest drop below the character that still counts as ground. A bigger drop starts a fall. */
  stepDown: number;
  /** Speed while crouching, in units per second. */
  crouchSpeed: number;
  /** Character height when standing. */
  standHeight: number;
  /** Character height when fully crouched. */
  crouchHeight: number;
  /** How fast `crouchAmount` approaches its target, in 1/s. */
  crouchRate: number;
}

/** Live state of a {@link CharacterController}. Apply it to your avatar each frame. */
export interface CharacterState {
  /** World position. `y` is the feet. */
  x: number;
  y: number;
  z: number;
  /** Planar velocity in units per second. */
  velocityX: number;
  velocityZ: number;
  /** Planar speed in units per second. */
  speed: number;
  /** Facing in radians, `atan2(velocityX, velocityZ)` while moving. */
  heading: number;
  /** Smoothed turn speed in radians per second. */
  turnRate: number;
  grounded: boolean;
  /** Vertical velocity in units per second. */
  verticalVelocity: number;
  /** Total planar distance travelled, in units. */
  distance: number;
  /** Set when landing, from 0.15 to 1 by impact speed, then decays toward 0. */
  landImpact: number;
  /** 0 when standing, 1 when fully crouched. */
  crouchAmount: number;
  /** Current character height, between `crouchHeight` and `standHeight`. */
  height: number;
}

/** Defaults for {@link CharacterConfig}, sized for the demo's 3.4 unit avatar. */
export const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  walkSpeed: 4.5,
  runSpeed: 9,
  acceleration: 30,
  deceleration: 26,
  turnRate: 12,
  gravity: 28,
  jumpSpeed: 11,
  stepDown: 0.45,
  crouchSpeed: 2.2,
  standHeight: 3.4,
  crouchHeight: 2.2,
  crouchRate: 12,
};

const MAX_STEP_SECONDS = 0.1;
const HEADING_EPSILON = 0.12;

/** Camera-relative planar move direction using the demo's azimuth convention. */
export function cameraRelativeDirection(
  azimuthRad: number,
  input: MoveInput,
  handedness: 'left' | 'right' = 'left',
): PlanarDirection {
  const sin = Math.sin(azimuthRad);
  const cos = Math.cos(azimuthRad);
  const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
  const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const strafeSign = handedness === 'right' ? 1 : -1;
  return {
    x: -forward * sin + strafe * strafeSign * cos,
    z: -forward * cos - strafe * strafeSign * sin,
  };
}

export function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

/**
 * Planar character controller with acceleration, turning, jumping, gravity and crouching.
 * It holds no engine objects. Call `update` each frame with the input and a ground height
 * query, then apply `state` to your avatar. `update` clamps `deltaSeconds` at 100 ms.
 */
export class CharacterController {
  readonly config: CharacterConfig;
  readonly state: CharacterState;

  private _jumpHeld = false;

  constructor(config: Partial<CharacterConfig> = {}) {
    this.config = { ...DEFAULT_CHARACTER_CONFIG, ...config };
    this.state = {
      x: 0,
      y: 0,
      z: 0,
      velocityX: 0,
      velocityZ: 0,
      speed: 0,
      heading: 0,
      turnRate: 0,
      grounded: true,
      verticalVelocity: 0,
      distance: 0,
      landImpact: 0,
      crouchAmount: 0,
      height: this.config.standHeight,
    };
  }

  reset(x = 0, z = 0, heading = 0): void {
    const state = this.state;
    state.x = x;
    state.y = 0;
    state.z = z;
    state.velocityX = 0;
    state.velocityZ = 0;
    state.speed = 0;
    state.heading = heading;
    state.turnRate = 0;
    state.grounded = true;
    state.verticalVelocity = 0;
    state.distance = 0;
    state.landImpact = 0;
    state.crouchAmount = 0;
    state.height = this.config.standHeight;
    this._jumpHeld = false;
  }

  update(
    deltaSeconds: number,
    input: CharacterInput,
    groundHeight: (x: number, z: number, currentY: number) => number,
    resolveCollisions?: (
      x: number,
      z: number,
      currentY: number,
      height: number,
      heading: number,
      grounded: boolean,
    ) => PlanarDirection,
    ceilingHeight?: (x: number, z: number) => number,
  ): CharacterState {
    const dt = Math.min(Math.max(deltaSeconds, 0), MAX_STEP_SECONDS);
    const state = this.state;
    if (dt === 0) return state;

    const moveLength = Math.hypot(input.move.x, input.move.z);
    const moving = moveLength > 1e-4;
    const dirX = moving ? input.move.x / moveLength : 0;
    const dirZ = moving ? input.move.z / moveLength : 0;

    const ceiling = ceilingHeight ? ceilingHeight(state.x, state.z) : Infinity;
    const underLowCeiling = ceiling < this.config.standHeight;
    const crouchTarget = input.crouch === true || underLowCeiling ? 1 : 0;
    state.crouchAmount +=
      (crouchTarget - state.crouchAmount) * (1 - Math.exp(-this.config.crouchRate * dt));
    if (state.crouchAmount < 0.0001) state.crouchAmount = 0;
    state.height =
      this.config.standHeight -
      (this.config.standHeight - this.config.crouchHeight) * state.crouchAmount;
    const crouching = state.crouchAmount > 0.5;

    const targetSpeed = moving
      ? crouching
        ? this.config.crouchSpeed
        : input.sprint
          ? this.config.runSpeed
          : this.config.walkSpeed
      : 0;
    const targetVelocityX = dirX * targetSpeed;
    const targetVelocityZ = dirZ * targetSpeed;
    const rate = moving ? this.config.acceleration : this.config.deceleration;

    const deltaVelocityX = targetVelocityX - state.velocityX;
    const deltaVelocityZ = targetVelocityZ - state.velocityZ;
    const deltaLength = Math.hypot(deltaVelocityX, deltaVelocityZ);
    const maxDelta = rate * dt;
    if (deltaLength > maxDelta && deltaLength > 0) {
      state.velocityX += (deltaVelocityX / deltaLength) * maxDelta;
      state.velocityZ += (deltaVelocityZ / deltaLength) * maxDelta;
    } else {
      state.velocityX = targetVelocityX;
      state.velocityZ = targetVelocityZ;
    }

    state.speed = Math.hypot(state.velocityX, state.velocityZ);

    if (state.speed > HEADING_EPSILON) {
      const desiredHeading = Math.atan2(state.velocityX, state.velocityZ);
      const headingDelta = wrapAngle(desiredHeading - state.heading);
      const maxTurn = this.config.turnRate * dt;
      const appliedTurn = Math.max(-maxTurn, Math.min(maxTurn, headingDelta));
      state.heading = wrapAngle(state.heading + appliedTurn);
      const measuredTurn = appliedTurn / dt;
      state.turnRate += (measuredTurn - state.turnRate) * (1 - Math.exp(-12 * dt));
    } else {
      state.turnRate *= Math.exp(-12 * dt);
    }

    if (input.jump && !this._jumpHeld && state.grounded && state.crouchAmount < 0.5) {
      state.verticalVelocity = this.config.jumpSpeed;
      state.grounded = false;
    }
    this._jumpHeld = input.jump;

    state.x += state.velocityX * dt;
    state.z += state.velocityZ * dt;
    if (resolveCollisions) {
      const resolved = resolveCollisions(
        state.x,
        state.z,
        state.y,
        state.height,
        state.heading,
        state.grounded,
      );
      state.x = resolved.x;
      state.z = resolved.z;
    }
    state.distance += state.speed * dt;

    const groundY = groundHeight(state.x, state.z, state.y);
    if (state.grounded) {
      if (state.y - groundY > this.config.stepDown) {
        state.grounded = false;
        state.verticalVelocity = 0;
      } else {
        state.y = groundY;
        state.verticalVelocity = 0;
      }
    }

    if (!state.grounded) {
      state.verticalVelocity -= this.config.gravity * dt;
      state.y += state.verticalVelocity * dt;
      if (state.y <= groundY && state.verticalVelocity <= 0) {
        const impactSpeed = -state.verticalVelocity;
        state.landImpact = Math.min(1, Math.max(0.15, impactSpeed / 12));
        state.y = groundY;
        state.verticalVelocity = 0;
        state.grounded = true;
      }
    }

    state.landImpact *= Math.exp(-7 * dt);
    if (state.landImpact < 0.001) state.landImpact = 0;

    return state;
  }
}
