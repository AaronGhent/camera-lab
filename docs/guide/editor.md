# Cinematic timeline editor

`CinematicSequenceEditor` is a runtime DOM panel for editing a `CinematicSequence`.

```ts
import { CinematicSequenceEditor } from 'camera-lab/debug';

const editor = new CinematicSequenceEditor({
  container: document.querySelector('#editor')!,
  sequence,
  onChange: (next) => save(next),
  onPreview: (sample, time) => applySequencePose(sample, time),
});
```

The panel provides play, pause, stop, scrubbing, a visual shot track with a playhead, shot property fields for start, duration, FOV, roll, position, target and blend settings, add/duplicate/delete, loop, and JSON export/import.

For headless sequence editing use the pure functions from `camera-lab/core`: `addCinematicShot`, `updateCinematicShot`, `removeCinematicShot`, `duplicateCinematicShot`, `moveCinematicShot`, `setSequenceLoop` and `normalizeCinematicSequence`.

`SplinePathEditor` helpers in core cover control-point add/update/remove, segment duration and look-at mode editing.

## Spline gizmo

`SplinePathGizmo` in `camera-lab/debug` draws the sampled spline on a canvas and lets you drag control handles or edit X, Y and Z numerically.

```ts
import { SplinePathGizmo } from 'camera-lab/debug';

const gizmo = new SplinePathGizmo({
  container: document.querySelector('#gizmo')!,
  path,
  projection, // optional { project, unproject } from your engine camera
  onChange: (next) => save(next),
});
```

Without a projection the gizmo uses a top-down XZ view. Supply a `SplineGizmoProjection` to project handles through the live engine camera and unproject drags onto the control point's horizontal plane. Call `gizmo.update()` after the camera moves and `gizmo.setProjection(...)` when the projection changes.
