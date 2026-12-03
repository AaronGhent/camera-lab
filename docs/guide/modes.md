# Modes and presets

`CameraMode` and the mode methods are identical on all adapters.

<<< @/snippets/modes-1.ts#snippet{ts}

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

<<< @/snippets/modes-2.ts#snippet{ts}

The runtime blends from the live pose, follows pose changes while active, and blends back to gameplay when you pass `null`. Re-grabbing during the blend-out restarts from the current lens. `hidePlayer` is for bottom-sheet conversations where the avatar would block the shot; otherwise the avatar is shown even if first person was active.

## Splines, shake and animation

<<< @/snippets/modes-3.ts#snippet{ts}

`axisMask` is optional. Axes it leaves out are enabled, so `axisMask: { y: false }` shakes x and z only.

## Profiles

Profiles describe framing, rotation, collision, effects and dithering. Push a profile by name to layer it on the stack:

<<< @/snippets/modes-4.ts#snippet{ts}

Higher priority wins. Blending is per profile stack; the runtime blends values over the requested duration. Register a custom profile with `registerProfile(name, profile)` before pushing it.

`setTightSpace(true)` pushes the built-in `tight-space` profile at priority 5.5; first person (6) still wins. `setCrouchAmount(0..1)` eases the eye and pivot toward the requested crouch without switching modes. The default time constant is 0.12 s.

## Inversion and direct rotation

<<< @/snippets/modes-5.ts#snippet{ts}

Manual input cancels a `setRotation` override. Entering first person levels the pitch and releases focus so the eye view starts along the avatar’s facing direction.
