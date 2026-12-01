# Modes and presets

`CameraMode` and the mode methods are identical on all adapters.

```ts
import { CameraMode } from 'camera-lab/core';

system.setMode(CameraMode.FirstPerson);
system.cycleThirdPerson();
system.setThirdPersonPreset('far');
system.toggleCinematic();
system.setTightSpace(true);
```

| Mode | Entry | Behaviour |
| --- | --- | --- |
| `ThirdPerson` | `setMode`, `setThirdPersonPreset`, `cycleThirdPerson` | Orbit, shoulder offset and pitch-dependent framing. Presets: `close`, `medium`, `far`. |
| `FirstPerson` | `setMode`, `toggleFirstPerson`, cycle | Eye height, near plane `0.05`, wider pitch limits, avatar hidden. |
| `Isometric` | `setMode`, cycle | Snaps azimuth to a 45° grid and uses the isometric resting pitch. |
| `Cinematic` | `setMode`, `toggleCinematic`, cycle | Cuts between framed shots with pan, crane and dolly; gameplay control is suspended. |
| `Vehicle` | `setMode` | Vehicle profile. The demo does not wire a vehicle. |

Angles in the public API are degrees. `deltaTime` is seconds; values above 100 ms are clamped to 100 ms.

## Third-person presets

| Preset | Distance | Pivot height | Shoulder | FOV |
| --- | --- | --- | --- | --- |
| `close` | 5.0 | 2.9 | 0.85 | 55 |
| `medium` | 8.0 | 2.9 | 1.0 | 55 |
| `far` | 13.0 | 3.2 | 0.7 | 55 |

`cycleThirdPerson()` walks `close → medium → far → first person → isometric → cinematic`. The cycle state follows the active mode, so an external mode change does not desynchronise the next step.

## Dialogue shots

```ts
system.setDialogueShot({
  position: { x: 1.8, y: 2.6, z: 2.2 },
  target: { x: 0, y: 1.4, z: 0 },
  fovDeg: 35,
}, 0.6, { hidePlayer: true });

system.setDialogueShot(null, 0.6);
```

The runtime blends from the live pose, follows pose changes while active, and blends back to gameplay when you pass `null`. Re-grabbing during the blend-out restarts from the current lens. `hidePlayer` is for bottom-sheet conversations where the avatar would block the shot; otherwise the avatar is shown even if first person was active.

## Splines, shake and animation

```ts
system.enterTetheredSpline(spline); // follows the player when it leaves the path
system.enterTimedSpline(spline);    // plays once, then restores gameplay
system.exitSpline();

system.addShake({ amplitude: 0.4, frequency: 20, decayRate: 4, duration: 0.6 });

const id = system.playAnimation({
  duration: 0.8,
  positionOffset: [{ at: 0, value: { x: 0, y: 0, z: 0 } }],
  fovOffset: [],
});
system.stopAnimation(id);
```

`axisMask` is optional. Axes it leaves out are enabled, so `axisMask: { y: false }` shakes x and z only.

## Profiles

Profiles describe framing, rotation, collision, effects and dithering. Push a profile by name to layer it on the stack:

```ts
system.pushProfile('combat', 10, 0.3);
system.popProfile('combat', 0.3);
```

Higher priority wins. Blending is per profile stack; the runtime blends values over the requested duration. Register a custom profile with `registerProfile(name, profile)` before pushing it.

`setTightSpace(true)` pushes the built-in `tight-space` profile at priority 5.5; first person (6) still wins. `setCrouchAmount(0..1)` lowers the eye and pivot without switching modes.

## Inversion and direct rotation

```ts
system.setInvertX(true);
system.setInvertY(true);
system.setRotation(azimuthDeg, elevationDeg, 0.5);
system.resetBehindPlayer(0.5, headingRadians);
```

Manual input cancels a `setRotation` override. Entering first person levels the pitch and releases focus so the eye view starts along the avatar’s facing direction.
