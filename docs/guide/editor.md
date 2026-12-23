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

`SplinePathEditor` helpers in core cover control-point add/update/remove, segment duration and look-at mode editing. A 3D spline gizmo remains adapter-specific.
