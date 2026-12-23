# Events

`CameraRig` and every adapter expose a typed event emitter. Listeners are synchronous and run inside the camera update.

```ts
const off = camera.events.on('modeChanged', ({ previous, mode }) => {
  console.log(previous, mode);
});

camera.events.on('transitionCompleted', () => {
  // Safe to change perspective or mode here.
});

off();
```

## Event names

| Event | Payload |
| --- | --- |
| `modeChanged` | `{ previous, mode }` |
| `transitionStarted` | `{ duration? }` |
| `transitionCompleted` | `{}` |
| `profileChanged` | `{ name, previous }` |
| `focusLocked` | `{ targetId }` |
| `focusReleased` | `{ targetId }` |
| `perspectiveChanged` | `{ perspective }` |
| `occlusionChanged` | `{ occluded, distance }` |
| `underwaterChanged` | `{ underwater, depth }` |
| `dialogueStarted` | `{ hidePlayer }` |
| `dialogueEnded` | `{}` |
| `pluginError` | `{ pluginId, stage, kind, error }` |
| `cinematicMarker` | `{ sequenceId, markerId, time }` |
| `lensChanged` | `{ focalLengthMm, focusDistance }` |

Listeners that throw are reported with `console.error` and do not stop later listeners. Use `once` for one-shot work. Remove listeners on teardown, or call `dispose()`.

`CameraPerspectiveManager` waits for `transitionCompleted` when the host exposes `events` and `isTransitioning`. Hosts without events keep the synchronous settle fallback.

## Populating an initial state

`CameraRig.captureSnapshot()` returns a versioned `CameraStateSnapshot` with mode, profile stack, angles, follow target, flags and plugin ids. `restoreSnapshot(snapshot)` validates it with `parseCameraSnapshot`, restores the state and returns `false` for invalid input. `serializeCameraSnapshot` and `parseCameraSnapshot` move snapshots as JSON.
