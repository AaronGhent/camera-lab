import { describe, expect, it } from 'vitest';
import {
  CharacterController,
  cameraRelativeDirection,
  wrapAngle,
  type CharacterInput,
} from './CharacterController';

const flatGround = (): number => 0;
const idle: CharacterInput = { move: { x: 0, z: 0 }, sprint: false, jump: false };

function runFor(
  controller: CharacterController,
  seconds: number,
  input: CharacterInput,
  groundHeight: (x: number, z: number) => number = flatGround,
): void {
  const step = 1 / 60;
  for (let elapsed = 0; elapsed < seconds; elapsed += step) {
    controller.update(step, input, groundHeight);
  }
}

describe('cameraRelativeDirection', () => {
  it('maps forward and strafe using the demo azimuth convention', () => {
    const forward = cameraRelativeDirection(0, {
      forward: true,
      back: false,
      left: false,
      right: false,
    });
    expect(forward.x).toBeCloseTo(0);
    expect(forward.z).toBeCloseTo(-1);

    const right = cameraRelativeDirection(0, {
      forward: false,
      back: false,
      left: false,
      right: true,
    });
    expect(right.x).toBeCloseTo(-1);
    expect(right.z).toBeCloseTo(0);

    const rightHanded = cameraRelativeDirection(
      0,
      { forward: false, back: false, left: false, right: true },
      'right',
    );
    expect(rightHanded.x).toBeCloseTo(1);
    expect(rightHanded.z).toBeCloseTo(0);
  });

  it('rotates the basis with the camera azimuth', () => {
    const forward = cameraRelativeDirection(Math.PI / 2, {
      forward: true,
      back: false,
      left: false,
      right: false,
    });
    expect(forward.x).toBeCloseTo(-1);
    expect(forward.z).toBeCloseTo(0);
  });

  it('cancels opposite inputs', () => {
    const direction = cameraRelativeDirection(1.2, {
      forward: true,
      back: true,
      left: true,
      right: true,
    });
    expect(direction.x).toBeCloseTo(0);
    expect(direction.z).toBeCloseTo(0);
  });
});

describe('CharacterController', () => {
  it('accelerates from rest toward walk speed', () => {
    const controller = new CharacterController();
    controller.update(0.2, { ...idle, move: { x: 0, z: -1 } }, flatGround);
    expect(controller.state.speed).toBeGreaterThan(0);
    expect(controller.state.speed).toBeLessThanOrEqual(controller.config.walkSpeed);

    runFor(controller, 1, { ...idle, move: { x: 0, z: -1 } });
    expect(controller.state.speed).toBeCloseTo(controller.config.walkSpeed, 1);
    expect(controller.state.z).toBeLessThan(0);
  });

  it('uses run speed while sprinting and settles back to walk on release', () => {
    const controller = new CharacterController();
    const forward = { move: { x: 0, z: -1 }, sprint: true, jump: false };
    runFor(controller, 1.5, forward);
    expect(controller.state.speed).toBeCloseTo(controller.config.runSpeed, 1);

    runFor(controller, 1.5, { ...forward, sprint: false });
    expect(controller.state.speed).toBeCloseTo(controller.config.walkSpeed, 1);
  });

  it('turns toward the movement direction at the configured rate', () => {
    const controller = new CharacterController({ turnRate: 6 });
    const before = controller.state.heading;
    controller.update(0.1, { ...idle, move: { x: -1, z: 0 } }, flatGround);
    const after = controller.state.heading;
    expect(after).not.toBe(before);
    expect(Math.abs(after - before)).toBeLessThanOrEqual(6 * 0.1 + 1e-6);
    expect(after).toBeLessThan(0);
  });

  it('decelerates to a stop when input ends', () => {
    const controller = new CharacterController();
    runFor(controller, 0.5, { ...idle, move: { x: 0, z: -1 } });
    expect(controller.state.speed).toBeGreaterThan(1);

    runFor(controller, 1, idle);
    expect(controller.state.speed).toBeCloseTo(0);
    expect(controller.state.velocityX).toBeCloseTo(0);
    expect(controller.state.velocityZ).toBeCloseTo(0);
  });

  it('jumps from the ground and lands with an impact', () => {
    const controller = new CharacterController({ jumpSpeed: 8, gravity: 20 });
    controller.update(1 / 60, { ...idle, jump: true }, flatGround);
    expect(controller.state.grounded).toBe(false);
    expect(controller.state.verticalVelocity).toBeGreaterThan(0);

    let landed = false;
    for (let frame = 0; frame < 240; frame += 1) {
      controller.update(1 / 60, idle, flatGround);
      if (controller.state.grounded) {
        landed = true;
        break;
      }
    }
    expect(landed).toBe(true);
    expect(controller.state.y).toBeCloseTo(0);
    expect(controller.state.landImpact).toBeGreaterThan(0);
  });

  it('does not jump again while the button stays held', () => {
    const controller = new CharacterController();
    const holdingJump = { ...idle, jump: true };
    controller.update(1 / 60, holdingJump, flatGround);
    const firstVelocity = controller.state.verticalVelocity;

    for (let frame = 0; frame < 240; frame += 1) {
      controller.update(1 / 60, holdingJump, flatGround);
    }
    expect(controller.state.grounded).toBe(true);
    expect(controller.state.verticalVelocity).toBe(0);
    expect(firstVelocity).toBeGreaterThan(0);
  });

  it('ignores jump input while airborne', () => {
    const controller = new CharacterController();
    controller.update(1 / 60, { ...idle, jump: true }, flatGround);
    controller.update(1 / 60, idle, flatGround);
    const velocityBefore = controller.state.verticalVelocity;
    controller.update(1 / 60, { ...idle, jump: true }, flatGround);
    expect(controller.state.verticalVelocity).toBeLessThan(velocityBefore);
  });

  it('follows the ground height when grounded', () => {
    const controller = new CharacterController();
    const hill = (x: number): number => (x > 0 ? 1.5 : 0);
    controller.update(0.1, { ...idle, move: { x: 1, z: 0 } }, hill);
    runFor(controller, 1, { ...idle, move: { x: 1, z: 0 } }, hill);
    expect(controller.state.y).toBeCloseTo(1.5);
  });

  it('walks off a high ledge and starts falling', () => {
    const controller = new CharacterController();
    const ledge = (x: number): number => (x < 0.5 ? 1 : 0);

    controller.update(1 / 60, idle, ledge);
    expect(controller.state.y).toBeCloseTo(1);

    let leftLedge = false;
    for (let frame = 0; frame < 180; frame += 1) {
      controller.update(
        1 / 60,
        { move: { x: 1, z: 0 }, sprint: false, jump: false },
        ledge,
      );
      if (!controller.state.grounded) {
        leftLedge = true;
        break;
      }
    }

    expect(leftLedge).toBe(true);
    expect(controller.state.y).toBeLessThan(1);
  });

  it('clamps a huge delta time to the safety step', () => {
    const controller = new CharacterController();
    controller.update(5, { ...idle, move: { x: 0, z: -1 } }, flatGround);
    expect(Math.abs(controller.state.z)).toBeLessThanOrEqual(
      controller.config.walkSpeed * 0.1 + 1e-6,
    );
  });
});

describe('wrapAngle', () => {
  it('keeps angles in the signed pi range', () => {
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(Math.PI);
    expect(Math.abs(wrapAngle(-Math.PI * 3))).toBeCloseTo(Math.PI);
    expect(wrapAngle(Math.PI / 2)).toBeCloseTo(Math.PI / 2);
  });
});
