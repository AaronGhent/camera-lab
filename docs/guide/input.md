# Input

The camera runtime does not bind DOM events. It asks for three values once per update:

<<< @/snippets/input-1.ts#snippet{ts}

Return the accumulated delta and reset it when read. The bundled demo input (`src/lab-input.ts`) is a reference implementation; the examples show the minimal version.

<<< @/snippets/input-2.ts#snippet{ts}

## Optional DOM input module

`camera-lab/input` provides `DomCameraInput`, a structural `CameraRigInput` implementation with pointer lock, touch look and pinch, gamepad stick look, keyboard look bindings, aim toggle or hold, deadzones, sensitivity curves, inversion and JSON serialization.

```ts
import { DomCameraInput } from 'camera-lab/input';

const domInput = new DomCameraInput(canvas, {
  settings: { sensitivity: 1.2, deadzone: 0.15 },
  bindings: { lookLeft: ['KeyA'], lookRight: ['KeyD'] },
});

function frame(dt: number) {
  domInput.update(dt);
  rig.update(dt);
}
```

Call `update(dt)` once per frame for keyboard and gamepad look, then let the rig drain the deltas. `requestPointerLock()` asks the canvas to capture the mouse. `consumePinch()` returns the accumulated two-finger pinch delta. `setBindings` and `setSettings` update the live source. Call `dispose()` to remove listeners.

Pure helpers (`applyDeadzone`, `shapeLookValue`, `resolveCameraInputSettings`, `parseCameraInputConfig`) are exported for custom input code.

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
