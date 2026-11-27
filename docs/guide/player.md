# Player controller

`camera-lab/player` exports two pure TypeScript modules used by the demo. Neither imports an engine.

## CharacterController

```ts
import { CharacterController, cameraRelativeDirection } from 'camera-lab/player';

const controller = new CharacterController();

const move = cameraRelativeDirection(azimuthRadians, input.state);
const player = controller.update(
  dt,
  {
    move,
    sprint: input.state.sprint,
    jump: input.state.jump,
    crouch: input.state.crouch,
  },
  world.playerGroundHeight,
  world.resolveCollisions,
  world.ceilingHeight,
);

playerRoot.position.set(player.x, player.y, player.z);
playerRoot.rotation.y = player.heading;
```

| Input | Meaning |
| --- | --- |
| `move` | Camera-relative planar direction `{ x, z }`, length 0–1 |
| `sprint` | Raises the target speed |
| `jump` | Requests a jump while grounded |
| `crouch` | Lowers the capsule and eye height |

`update` returns the next state (`x`, `y`, `z`, `velocityX`, `velocityZ`, `speed`, `heading`, `turnRate`, `grounded`, `verticalVelocity`, `distance`, `landImpact`, `crouchAmount`, `height`).

The callbacks are world queries:

- `groundHeight(x, z, currentY)` returns the walkable surface height.
- `resolveCollisions(x, z, currentY, height, heading, grounded)` returns a corrected `{ x, z }`.
- `ceilingHeight(x, z)` returns the ceiling above a position, or `null`.

The controller is deterministic and frame-rate independent; `deltaTime` is seconds and is clamped by the caller.

## LocomotionAnimator

```ts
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
```

The pose exposes pelvis, spine, chest, head, tail and ear transforms plus limb pitch and ankle offsets. Use it to drive bones or a procedural mesh; the Babylon demo maps the same values onto the cat model.

The controller and animator are independent: you can use either with any renderer, or replace both while keeping the camera runtime.
