# Input

The camera runtime does not bind DOM events. It asks for three values once per update:

<<< @/snippets/input-1.ts#snippet{ts}

Return the accumulated delta and reset it when read. The bundled demo input (`src/lab-input.ts`) is a reference implementation; the examples show the minimal version.

<<< @/snippets/input-2.ts#snippet{ts}

## Movement direction

The runtime can anticipate turns when you supply the player movement direction and vertical velocity:

<<< @/snippets/input-3.ts#snippet{ts}

Without these, rotation follow still works; it just cannot anticipate.

## Units and timing

- Mouse deltas are degrees per frame, not radians.
- `deltaTime` is seconds. The runtime clamps it to 100 ms.
- `isAiming()` engages the aiming framing; it is optional and may be a constant `false`.

## Controls and focus

The orchestrator owns the camera, so input belongs to one system per frame. If you use the runtime with HUD buttons, do not let the input layer consume Space/Enter on focused controls. The demo input skips Space when a button or link is focused, on both keydown and keyup.
