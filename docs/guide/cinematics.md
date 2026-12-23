# Cinematic sequences

`CinematicSequencePlayer` runs JSON-serializable shot lists. A sequence has an id, a duration and one or more shots. Each shot has a start, duration, position, target, vertical FOV, optional roll, blend timing and markers.

```ts
const sequence: CinematicSequence = {
  id: 'intro',
  duration: 6,
  shots: [
    {
      id: 'wide',
      start: 0,
      duration: 3,
      position: { x: 0, y: 6, z: 14 },
      target: { x: 0, y: 2, z: 0 },
      fovDeg: 38,
      markers: [{ id: 'title', time: 0.5 }],
    },
    {
      id: 'close',
      start: 3,
      duration: 3,
      position: { x: 3, y: 3, z: 5 },
      target: { x: 0, y: 2.5, z: 0 },
      fovDeg: 52,
      blendIn: 0.6,
      blendCurve: 'smoother',
    },
  ],
};

camera.playCinematicSequence(sequence, {
  onMarker: (marker) => console.log(marker.id),
});
```

`playCinematicSequence` switches to cinematic mode, registers `CinematicSequencePlugin` at `afterPosition` and overrides position, target, FOV and roll while `state.isCinematic` is true. `stopCinematicSequence` removes the plugin.

The player supports `play`, `pause`, `stop`, `seek`, `update`, `consumeMarkers` and deterministic `evaluate(time, followTarget)`. Set `positionRelativeToFollow` or `targetRelativeToFollow` on a shot to offset from the current follow target. Set `loop: true` to repeat.

`validateCinematicSequence` checks untrusted asset data. Blending uses `linear`, `smooth`, `smoother`, `easeIn` or `easeOut`.
