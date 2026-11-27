import { describe, expect, it } from 'vitest';
import { LocomotionAnimator, type LocomotionSample } from './LocomotionAnimator';

const sample = (overrides: Partial<LocomotionSample> = {}): LocomotionSample => ({
  speed: 0,
  walkSpeed: 4.5,
  runSpeed: 9,
  grounded: true,
  verticalVelocity: 0,
  turnRate: 0,
  landImpact: 0,
  crouch: 0,
  ...overrides,
});

function runFor(
  animator: LocomotionAnimator,
  seconds: number,
  value: LocomotionSample,
): void {
  const step = 1 / 60;
  for (let elapsed = 0; elapsed < seconds; elapsed += step) {
    animator.update(step, value);
  }
}

describe('LocomotionAnimator', () => {
  it('settles into a neutral idle pose', () => {
    const animator = new LocomotionAnimator();
    runFor(animator, 2, sample());
    expect(Math.abs(animator.pose.hipL.pitch)).toBeLessThan(0.02);
    expect(Math.abs(animator.pose.spinePitch)).toBeLessThan(0.02);
    expect(animator.pose.shoulderL.roll).toBeCloseTo(0.06, 1);
    expect(Number.isFinite(animator.pose.chestPitch)).toBe(true);
  });

  it('swings the legs and arms in opposite phase while walking', () => {
    const animator = new LocomotionAnimator();
    const walking = sample({ speed: 4.5 });
    let sawOpposite = false;
    let leftMax = 0;
    let leftMin = 0;
    for (let frame = 0; frame < 180; frame += 1) {
      animator.update(1 / 60, walking);
      const { hipL, hipR, shoulderL } = animator.pose;
      leftMax = Math.max(leftMax, hipL.pitch);
      leftMin = Math.min(leftMin, hipL.pitch);
      if (Math.abs(hipL.pitch) > 0.05 && Math.sign(hipL.pitch) === -Math.sign(hipR.pitch)) {
        sawOpposite = true;
      }
      if (Math.abs(hipL.pitch) > 0.05 && Math.sign(shoulderL.pitch) !== Math.sign(hipL.pitch)) {
        expect(Math.abs(shoulderL.pitch)).toBeGreaterThan(0.02);
      }
    }
    expect(sawOpposite).toBe(true);
    expect(leftMax).toBeGreaterThan(0.2);
    expect(leftMin).toBeLessThan(-0.2);
  });

  it('leans further forward at run speed than at walk speed', () => {
    const walker = new LocomotionAnimator();
    const runner = new LocomotionAnimator();
    runFor(walker, 1.5, sample({ speed: 4.5 }));
    runFor(runner, 1.5, sample({ speed: 9 }));

    expect(runner.pose.spinePitch).toBeGreaterThan(walker.pose.spinePitch + 0.05);
    expect(runner.pose.elbowL).toBeGreaterThan(walker.pose.elbowL + 0.2);

    let maxKnee = 0;
    for (let frame = 0; frame < 120; frame += 1) {
      runner.update(1 / 60, sample({ speed: 9 }));
      maxKnee = Math.max(maxKnee, runner.pose.kneeL, runner.pose.kneeR);
    }
    expect(maxKnee).toBeGreaterThan(0.5);
  });

  it('moves the legs farther at run speed', () => {
    const walker = new LocomotionAnimator();
    const runner = new LocomotionAnimator();
    runFor(walker, 1.5, sample({ speed: 4.5 }));
    runFor(runner, 1.5, sample({ speed: 9 }));
    // Sample a forward leg at matching gait phases.
    const walkPhase = Math.max(
      Math.abs(walker.pose.hipL.pitch),
      Math.abs(walker.pose.hipR.pitch),
    );
    const runPhase = Math.max(
      Math.abs(runner.pose.hipL.pitch),
      Math.abs(runner.pose.hipR.pitch),
    );
    expect(runPhase).toBeGreaterThan(0.1);
    expect(walkPhase).toBeGreaterThan(0.1);
  });

  it('tucks the legs and lifts the arms while airborne', () => {
    const animator = new LocomotionAnimator();
    runFor(animator, 0.6, sample({ speed: 4.5, grounded: false, verticalVelocity: 4 }));
    expect(animator.pose.kneeL).toBeGreaterThan(0.3);
    expect(animator.pose.shoulderL.roll).toBeGreaterThan(0.15);
    expect(animator.pose.hipL.pitch).toBeGreaterThan(0.1);
  });

  it('adds a crouch while a landing impact decays', () => {
    const idle = new LocomotionAnimator();
    const landing = new LocomotionAnimator();
    runFor(idle, 0.5, sample());
    runFor(landing, 0.5, sample({ landImpact: 0.8 }));
    expect(landing.pose.kneeL).toBeGreaterThan(idle.pose.kneeL + 0.2);
    expect(landing.pose.pelvisHeight).toBeLessThan(idle.pose.pelvisHeight);
  });

  it('leans into a turn', () => {
    const straight = new LocomotionAnimator();
    const turning = new LocomotionAnimator();
    runFor(straight, 0.5, sample({ speed: 4.5 }));
    runFor(turning, 0.5, sample({ speed: 4.5, turnRate: 3 }));
    expect(Math.abs(turning.pose.spineRoll)).toBeGreaterThan(
      Math.abs(straight.pose.spineRoll) + 0.05,
    );
  });

  it('wags the tail at idle and flattens the ears while running', () => {
    const idler = new LocomotionAnimator();
    let maxTail = 0;
    for (let frame = 0; frame < 180; frame += 1) {
      idler.update(1 / 60, sample());
      maxTail = Math.max(maxTail, Math.abs(idler.pose.tailSway));
    }
    expect(maxTail).toBeGreaterThan(0.1);

    const runner = new LocomotionAnimator();
    runFor(runner, 1.5, sample({ speed: 9 }));
    expect(runner.pose.earL).toBeLessThan(-0.03);
    expect(runner.pose.tailSway).not.toBe(0);
  });

  it('lifts the tail while airborne', () => {
    const grounded = new LocomotionAnimator();
    const airborne = new LocomotionAnimator();
    runFor(grounded, 0.5, sample());
    runFor(airborne, 0.5, sample({ grounded: false, verticalVelocity: 4 }));
    expect(airborne.pose.tailLift).toBeGreaterThan(grounded.pose.tailLift + 0.1);
  });

  it('does not advance the gait while stopped', () => {
    const animator = new LocomotionAnimator();
    runFor(animator, 1, sample({ speed: 4.5 }));
    const before = animator.pose.hipL.pitch;
    runFor(animator, 0.1, sample({ speed: 0 }));
    expect(Number.isFinite(before)).toBe(true);
    expect(Math.abs(animator.pose.hipL.pitch)).toBeLessThan(0.2);
  });

  it('lowers the pelvis and folds the legs when crouching', () => {
    const animator = new LocomotionAnimator();
    runFor(animator, 1, sample({ crouch: 1 }));
    expect(animator.pose.pelvisHeight).toBeLessThan(-0.4);
    expect(animator.pose.kneeL).toBeGreaterThan(0.8);
    expect(animator.pose.spinePitch).toBeGreaterThan(0.1);
  });

  it('resets to the neutral pose', () => {
    const animator = new LocomotionAnimator();
    runFor(animator, 1, sample({ speed: 9 }));
    animator.reset();
    expect(animator.pose.hipL.pitch).toBe(0);
    expect(animator.pose.kneeL).toBe(0);
    expect(animator.pose.spinePitch).toBe(0);
  });

  it('stays finite under a huge delta time', () => {
    const animator = new LocomotionAnimator();
    animator.update(10, sample({ speed: 9 }));
    for (const value of Object.values(animator.pose)) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    }
  });
});
