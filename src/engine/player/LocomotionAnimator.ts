const TAU = Math.PI * 2;
const WALK_STRIDE = 2.3;
const RUN_STRIDE = 4.1;

/**
 * Input for {@link LocomotionAnimator.update}. Speeds are in world units per second. The demo
 * fills it from {@link CharacterState}; `crouch` is the controller's `crouchAmount`.
 */
export interface LocomotionSample {
  speed: number;
  walkSpeed: number;
  runSpeed: number;
  grounded: boolean;
  verticalVelocity: number;
  turnRate: number;
  landImpact: number;
  crouch?: number;
}

/** Pitch and roll offsets for one limb joint. */
export interface LimbPose {
  pitch: number;
  roll: number;
}

/** Joint offsets for the cat rig, written by {@link LocomotionAnimator} each frame. Apply each field to the matching joint. */
export interface LocomotionPose {
  pelvisHeight: number;
  pelvisSway: number;
  pelvisYaw: number;
  pelvisRoll: number;
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  chestPitch: number;
  chestYaw: number;
  chestRoll: number;
  headPitch: number;
  headYaw: number;
  tailSway: number;
  tailLift: number;
  earL: number;
  earR: number;
  shoulderL: LimbPose;
  shoulderR: LimbPose;
  elbowL: number;
  elbowR: number;
  hipL: LimbPose;
  hipR: LimbPose;
  kneeL: number;
  kneeR: number;
  ankleL: number;
  ankleR: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const clamp01 = (value: number): number => clamp(value, 0, 1);

const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

function createPose(): LocomotionPose {
  return {
    pelvisHeight: 0,
    pelvisSway: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    spinePitch: 0,
    spineYaw: 0,
    spineRoll: 0,
    chestPitch: 0,
    chestYaw: 0,
    chestRoll: 0,
    headPitch: 0,
    headYaw: 0,
    tailSway: 0,
    tailLift: 0,
    earL: 0,
    earR: 0,
    shoulderL: { pitch: 0, roll: 0 },
    shoulderR: { pitch: 0, roll: 0 },
    elbowL: 0,
    elbowR: 0,
    hipL: { pitch: 0, roll: 0 },
    hipR: { pitch: 0, roll: 0 },
    kneeL: 0,
    kneeR: 0,
    ankleL: 0,
    ankleR: 0,
  };
}

function resetPose(pose: LocomotionPose): void {
  pose.pelvisHeight = 0;
  pose.pelvisSway = 0;
  pose.pelvisYaw = 0;
  pose.pelvisRoll = 0;
  pose.spinePitch = 0;
  pose.spineYaw = 0;
  pose.spineRoll = 0;
  pose.chestPitch = 0;
  pose.chestYaw = 0;
  pose.chestRoll = 0;
  pose.headPitch = 0;
  pose.headYaw = 0;
  pose.tailSway = 0;
  pose.tailLift = 0;
  pose.earL = 0;
  pose.earR = 0;
  pose.shoulderL.pitch = 0;
  pose.shoulderL.roll = 0;
  pose.shoulderR.pitch = 0;
  pose.shoulderR.roll = 0;
  pose.elbowL = 0;
  pose.elbowR = 0;
  pose.hipL.pitch = 0;
  pose.hipL.roll = 0;
  pose.hipR.pitch = 0;
  pose.hipR.roll = 0;
  pose.kneeL = 0;
  pose.kneeR = 0;
  pose.ankleL = 0;
  pose.ankleR = 0;
}

function blendPose(current: LocomotionPose, desired: LocomotionPose, t: number): void {
  current.pelvisHeight += (desired.pelvisHeight - current.pelvisHeight) * t;
  current.pelvisSway += (desired.pelvisSway - current.pelvisSway) * t;
  current.pelvisYaw += (desired.pelvisYaw - current.pelvisYaw) * t;
  current.pelvisRoll += (desired.pelvisRoll - current.pelvisRoll) * t;
  current.spinePitch += (desired.spinePitch - current.spinePitch) * t;
  current.spineYaw += (desired.spineYaw - current.spineYaw) * t;
  current.spineRoll += (desired.spineRoll - current.spineRoll) * t;
  current.chestPitch += (desired.chestPitch - current.chestPitch) * t;
  current.chestYaw += (desired.chestYaw - current.chestYaw) * t;
  current.chestRoll += (desired.chestRoll - current.chestRoll) * t;
  current.headPitch += (desired.headPitch - current.headPitch) * t;
  current.headYaw += (desired.headYaw - current.headYaw) * t;
  current.tailSway += (desired.tailSway - current.tailSway) * t;
  current.tailLift += (desired.tailLift - current.tailLift) * t;
  current.earL += (desired.earL - current.earL) * t;
  current.earR += (desired.earR - current.earR) * t;
  current.shoulderL.pitch += (desired.shoulderL.pitch - current.shoulderL.pitch) * t;
  current.shoulderL.roll += (desired.shoulderL.roll - current.shoulderL.roll) * t;
  current.shoulderR.pitch += (desired.shoulderR.pitch - current.shoulderR.pitch) * t;
  current.shoulderR.roll += (desired.shoulderR.roll - current.shoulderR.roll) * t;
  current.elbowL += (desired.elbowL - current.elbowL) * t;
  current.elbowR += (desired.elbowR - current.elbowR) * t;
  current.hipL.pitch += (desired.hipL.pitch - current.hipL.pitch) * t;
  current.hipL.roll += (desired.hipL.roll - current.hipL.roll) * t;
  current.hipR.pitch += (desired.hipR.pitch - current.hipR.pitch) * t;
  current.hipR.roll += (desired.hipR.roll - current.hipR.roll) * t;
  current.kneeL += (desired.kneeL - current.kneeL) * t;
  current.kneeR += (desired.kneeR - current.kneeR) * t;
  current.ankleL += (desired.ankleL - current.ankleL) * t;
  current.ankleR += (desired.ankleR - current.ankleR) * t;
}

/**
 * Turns a {@link LocomotionSample} into a {@link LocomotionPose}, blending idle, walk, run and
 * airborne poses. `update` clamps `deltaSeconds` at 100 ms and returns the same `pose` object
 * on every call, so copy it if you need to keep a frame.
 */
export class LocomotionAnimator {
  readonly pose: LocomotionPose = createPose();

  private readonly _target = createPose();
  private _time = 0;
  private _phase = 0;
  private _move = 0;
  private _run = 0;
  private _air = 0;

  reset(): void {
    this._time = 0;
    this._phase = 0;
    this._move = 0;
    this._run = 0;
    this._air = 0;
    resetPose(this.pose);
    resetPose(this._target);
  }

  update(deltaSeconds: number, sample: LocomotionSample): LocomotionPose {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.1);
    if (dt === 0) return this.pose;

    this._time += dt;
    const walkSpeed = Math.max(sample.walkSpeed, 0.001);
    const runSpeed = Math.max(sample.runSpeed, walkSpeed + 0.001);

    const runTarget = clamp01((sample.speed - walkSpeed) / (runSpeed - walkSpeed));
    const moveTarget = clamp01(sample.speed / walkSpeed);
    const airTarget = sample.grounded ? 0 : 1;
    const weightRate = damp(10, dt);
    this._run += (runTarget - this._run) * weightRate;
    this._move += (moveTarget - this._move) * weightRate;
    this._air += (airTarget - this._air) * weightRate;

    if (sample.grounded && sample.speed > 0.02) {
      const stride = WALK_STRIDE + (RUN_STRIDE - WALK_STRIDE) * this._run;
      this._phase = (this._phase + (sample.speed / stride) * TAU * dt) % TAU;
    }

    this._writeTarget(sample);
    blendPose(this.pose, this._target, damp(16, dt));
    return this.pose;
  }

  private _writeTarget(sample: LocomotionSample): void {
    const p = this._target;
    resetPose(p);

    const move = this._move;
    const run = this._run;
    const air = this._air;
    const gait = move * (1 - air);
    const idle = (1 - move) * (1 - air);
    const land = clamp01(sample.landImpact);
    const phase = this._phase;
    const sin = Math.sin(phase);
    const cos = Math.cos(phase);

    const thighAmp = (0.40 + 0.30 * run) * gait;
    const kneeAmp = (0.50 + 0.65 * run) * gait;
    const armAmp = (0.22 + 0.30 * run) * gait;
    const elbowBend = (0.10 + 0.95 * run) * gait;
    const lean = (0.04 + 0.16 * run) * gait;
    const bob = (0.010 + 0.020 * run) * gait;
    const sway = (0.014 + 0.018 * run) * gait;
    const yaw = (0.08 + 0.07 * run) * gait;

    const thighL = thighAmp * sin;
    const thighR = -thighAmp * sin;

    p.hipL.pitch = thighL;
    p.hipR.pitch = thighR;
    const kneeLiftL = Math.pow(Math.max(0, cos), 1.2);
    const kneeLiftR = Math.pow(Math.max(0, -cos), 1.2);
    p.kneeL = 0.06 + kneeAmp * (0.15 + 0.85 * kneeLiftL);
    p.kneeR = 0.06 + kneeAmp * (0.15 + 0.85 * kneeLiftR);
    p.ankleL = -0.14 * Math.sin(phase + 0.6) * gait;
    p.ankleR = 0.14 * Math.sin(phase + 0.6) * gait;

    p.shoulderL.pitch = -armAmp * sin;
    p.shoulderR.pitch = armAmp * sin;
    p.shoulderL.roll = 0.06 + 0.02 * gait;
    p.shoulderR.roll = 0.06 + 0.02 * gait;
    p.elbowL = 0.08 + elbowBend;
    p.elbowR = 0.08 + elbowBend;

    const pelvisYaw = yaw * sin;
    p.pelvisYaw = pelvisYaw;
    p.pelvisSway = sway * cos;
    p.pelvisRoll = (0.02 + 0.02 * run) * gait * cos;
    p.pelvisHeight = -bob * sin * sin;

    p.spinePitch = lean;
    p.spineYaw = -0.35 * pelvisYaw;
    p.chestYaw = -0.85 * pelvisYaw;
    p.chestPitch = lean * 0.35;
    p.headYaw = -0.45 * (p.spineYaw + p.chestYaw);
    p.headPitch = -1.05 * lean;

    const breath = Math.sin(this._time * 1.6);
    const shift = Math.sin(this._time * 0.55);
    p.chestPitch += 0.018 * breath * idle;
    p.pelvisHeight += 0.005 * breath * idle;
    p.shoulderL.pitch += 0.02 * Math.sin(this._time * 0.9) * idle;
    p.shoulderR.pitch += 0.02 * Math.sin(this._time * 0.9 + 1.7) * idle;
    p.headYaw += 0.06 * Math.sin(this._time * 0.37) * idle;
    p.headPitch += 0.014 * Math.sin(this._time * 0.61) * idle;
    p.pelvisSway += 0.010 * shift * idle;
    p.pelvisRoll += 0.012 * shift * idle;
    p.spineRoll += 0.006 * shift * idle;

    const turnLean = clamp(-sample.turnRate * 0.03, -0.12, 0.12);
    p.pelvisRoll += turnLean * 0.4;
    p.spineRoll += turnLean;
    p.chestRoll = turnLean * 0.6;
    p.headYaw -= turnLean * 0.5;

    p.tailSway =
      idle * 0.22 * Math.sin(this._time * 1.6) +
      gait * 0.2 * Math.sin(phase + Math.PI * 0.5) +
      turnLean * 1.4;
    p.tailLift = 0.12 + gait * 0.06 + air * 0.32 - land * 0.18;
    const earBack = gait * (0.08 + 0.1 * run);
    p.earL = -earBack + idle * 0.035 * Math.sin(this._time * 2.3);
    p.earR = -earBack + idle * 0.035 * Math.sin(this._time * 1.9 + 1.3);

    const rise = clamp(sample.verticalVelocity / 10, -1, 1);
    p.hipL.pitch += (0.44 + 0.08 * rise) * air;
    p.hipR.pitch += (0.26 - 0.04 * rise) * air;
    p.kneeL += (0.9 - 0.1 * rise) * air;
    p.kneeR += (0.6 + 0.08 * rise) * air;
    p.ankleL += 0.2 * air;
    p.ankleR += 0.14 * air;
    p.shoulderL.pitch += (-0.18 + 0.1 * rise) * air;
    p.shoulderR.pitch += (-0.18 + 0.1 * rise) * air;
    p.shoulderL.roll += 0.36 * air;
    p.shoulderR.roll += 0.36 * air;
    p.elbowL += 0.55 * air;
    p.elbowR += 0.55 * air;
    p.spinePitch += (0.10 - 0.06 * rise) * air;
    p.headPitch += (-0.05 + 0.05 * rise) * air;

    p.kneeL += 0.55 * land;
    p.kneeR += 0.55 * land;
    p.hipL.pitch += 0.16 * land;
    p.hipR.pitch += 0.16 * land;
    p.pelvisHeight -= 0.10 * land;
    p.spinePitch += 0.12 * land;
    p.chestPitch += 0.04 * land;
    p.shoulderL.pitch -= 0.10 * land;
    p.shoulderR.pitch -= 0.10 * land;

    const crouch = clamp01(sample.crouch ?? 0);
    p.pelvisHeight -= 0.62 * crouch;
    p.hipL.pitch += 0.72 * crouch;
    p.hipR.pitch += 0.72 * crouch;
    p.kneeL += 1.1 * crouch;
    p.kneeR += 1.1 * crouch;
    p.ankleL -= 0.22 * crouch;
    p.ankleR -= 0.22 * crouch;
    p.spinePitch += 0.3 * crouch;
    p.chestPitch += 0.12 * crouch;
    p.headPitch -= 0.2 * crouch;
    p.shoulderL.pitch -= 0.2 * crouch;
    p.shoulderR.pitch -= 0.2 * crouch;
    p.elbowL += 0.32 * crouch;
    p.elbowR += 0.32 * crouch;
  }
}
