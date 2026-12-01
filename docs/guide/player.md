# Player controller

`camera-lab/player` exports two pure TypeScript modules used by the demo. Neither imports an engine.

## CharacterController

<<< @/snippets/player-1.ts#snippet{ts}

| Input | Meaning |
| --- | --- |
| `move` | Camera-relative planar direction `{ x, z }`, length 0 to 1 |
| `sprint` | Raises the target speed |
| `jump` | Requests a jump while grounded |
| `crouch` | Lowers the capsule and eye height |

`update` returns the next state (`x`, `y`, `z`, `velocityX`, `velocityZ`, `speed`, `heading`, `turnRate`, `grounded`, `verticalVelocity`, `distance`, `landImpact`, `crouchAmount`, `height`).

The callbacks are world queries:

- `groundHeight(x, z, currentY)` returns the walkable surface height.
- `resolveCollisions(x, z, currentY, height, heading, grounded)` returns a corrected `{ x, z }`.
- `ceilingHeight(x, z)` returns the ceiling height above a position, or `Infinity` when nothing is overhead.

The controller is deterministic and frame-rate independent; `deltaTime` is seconds and is clamped by the caller.

## LocomotionAnimator

<<< @/snippets/player-2.ts#snippet{ts}

The pose exposes pelvis, spine, chest, head, tail and ear transforms plus limb pitch and ankle offsets. Use it to drive bones or a procedural mesh; the Babylon demo maps the same values onto the cat model.

The controller and animator are independent: you can use either with any renderer, or replace both while keeping the camera runtime.
