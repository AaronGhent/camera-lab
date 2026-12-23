# Lens and optics

`LensSettings` models sensor width and height, focal length, aperture, focus distance and near and far planes in millimetres.

```ts
const rig = new CameraRig(backend, input, {
  lens: { sensorHeightMm: 24, focalLengthMm: 50, apertureFStop: 2.8 },
});
```

When `options.lens` is set, the rig maps the vertical FOV from the lens height and focal length and copies the resolved lens into `CameraFrame.lens`. Engine adapters receive `fovDeg` and `nearPlane` on the frame. Post-processing shaders and depth of field stay in the engine layer.

Helpers:

- `lensVerticalFovDeg(lens)`
- `lensHorizontalFovDeg(lens, aspect)`
- `focalLengthFromVerticalFov(fovDeg, sensorHeightMm)`
- `resolveLensSettings(partial)`

`RackFocusController` eases a focus distance with an exponential time constant. `setTarget` queues a focus pull, `update(dt)` returns the eased distance, and `snap` jumps immediately. A time constant of 0 snaps every update.

`CameraFrame.rollDeg` is a clockwise roll around the view direction, positive by convention. `CameraFrame.up` carries an optional up vector for free and 6DOF poses.
