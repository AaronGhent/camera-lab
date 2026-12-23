# Camera motion

The camera has five motion controls: the body mount, strain, motion scale, and the kick and rhythm plugins. The body mount is off in every built-in profile. Strain starts at 0, and the plugins do nothing until the host calls them. Motion scale starts at 1, the full setting. These controls run through `EffectsController` in both orchestrators. `CameraRigOptions.getMotion` supplies velocity and yaw rate for the body mount; Babylon samples the same values from its player mesh.

## Body mount

The body mount models a camera held by a person. It lags accelerations along the direction of travel and vertically, sways when the player turns, drifts like a handheld rig, and takes a short jolt when speed changes sharply. Offsets are in world units. Each frame, `BabylonCameraSystem` measures the player's velocity and yaw rate and passes them to the controller.

Every profile has a `bodyMount` group. These are the defaults from `DEFAULT_BODY_MOUNT`:

| Field | Default | Effect |
| --- | --- | --- |
| `enabled` | `false` | Turns the mount on for this profile. |
| `naturalFrequencyHz` | `2.5` | Spring frequency in hertz. Higher is stiffer and returns faster. |
| `dampingRatio` | `0.7` | 1 is critical damping. Below 1 the mount overshoots. |
| `lagGain` | `0.008` | World units of lag per unit of acceleration along travel or vertically. |
| `swayGain` | `0.01` | World units of sway per unit of centripetal acceleration from turning. |
| `noiseAmplitude` | `0.012` | Handheld drift, root-mean-square, in world units. |
| `reseatStrength` | `0.05` | Peak displacement of the re-seat jolt, in world units. |
| `speedChangeThreshold` | `8` | Speed change rate, in units per second squared, that fires one jolt. |

<<< @/snippets/camera-motion-1.ts#snippet{ts}

`setBodyMountOverride(true)` forces the mount on for every profile. `setBodyMountOverride(null)` returns control to the profile. `bodyMountOverride` reads the forced state back.

## Strain

`setStrain(value)` clamps the value to 0 to 1 and eases toward it with a 0.25 second time constant. Each shake term is multiplied by `1 + strain`, so full strain doubles it. Ambient shake, `addShake` and the body mount all scale.

## Motion scale

`setMotionScale(value)` clamps the value to 0 to 1. At 1 the profile applies as written. At 0, every shake term and the body mount are zero. The mount keeps tracking the body, so it resumes from where it was when the scale rises.

The library does not read `prefers-reduced-motion`. The host reads it and sets motion scale to 0, as the demo does.

## Kick and rhythm plugins

Both plugins implement `CameraPipelinePlugin`, so `addPlugin` takes them. Each accepts a `getMotionScale` function, which it reads every frame. Pass `() => system.motionScale` to keep them in step with the camera. Without it, they run at full scale.

<<< @/snippets/camera-motion-2.ts#snippet{ts}

### Kick

`kick({ strengthDeg, durationSeconds, source? })` starts a kick on the next frame. A new kick replaces one that is still running.

- Strength is clamped to 0 to 30 degrees. Duration is clamped to 0.1 to 1.5 seconds.
- With a `source`, the view turns away from it. A source straight ahead or behind gives no turn.
- Without a `source`, the view pitches down and the lens dips.
- The lens moves at most `KICK_MAX_LENS_OFFSET`, 0.25 world units. The plugin runs after occlusion, so a large lens step can push the lens through geometry.

### Rhythm

`setRhythm(channel, { rateHz, amplitude })` sets one channel, and `getRhythm(channel)` reads it back. The channels are `'breath'` and `'heartbeat'`.

- Breath is a smooth cycle. The heartbeat has two beats per cycle, the second one softer.
- Rates are clamped to `RHYTHM_MIN_RATE_HZ` through `RHYTHM_MAX_RATE_HZ`, 0.1 to 3 Hz. Amplitudes are clamped to 0 through `RHYTHM_MAX_AMPLITUDE`, 0.15 world units. An amplitude of 0 turns the channel off.
- Changing a rate keeps the phase continuous, so the view does not jump.
- The offset moves the lens and the aim point by the same amount, so the view direction does not change.

The channels start at 0.25 Hz for breath and 1.2 Hz for the heartbeat, both at amplitude 0.

## Not wired

- The three.js and PlayCanvas adapters pass motion through `CameraRigOptions.getMotion`, so body mount, strain and motion scale work on the shared rig.
- `CameraRig` owns the same plugin runtime as `BabylonCameraSystem`; kick and rhythm run on all three adapters.
