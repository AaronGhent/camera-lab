# Accessibility

`CameraAccessibilitySettings` holds comfort controls for camera motion and input:

```ts
camera.setAccessibility({
  motionScale: 0.5,
  shakeScale: 0.4,
  fovSpeedScale: 0.5,
  rollScale: 0.5,
  reducedMotion: false,
});
```

| Field | Meaning |
| --- | --- |
| `motionScale` | Scales body mount, kick and rhythm motion. `0` disables them. |
| `shakeScale` | Scales ambient and added shake. |
| `fovSpeedScale` | Scales speed-based FOV changes. |
| `rollScale` | Scales cinematic and free-camera roll. |
| `invertX`, `invertY` | Flip look axes. |
| `sensitivity` | Input sensitivity multiplier. |
| `deadzone` | Analog stick and touch deadzone. |
| `reducedMotion` | Disables automatic motion effects and speed FOV changes. |

Values are clamped to safe ranges and non-finite values fall back to defaults. `resolveCameraAccessibility` returns a resolved copy. The document schema stores accessibility settings with profile data.

The optional input module exposes the same invert, sensitivity and deadzone fields through `DomCameraInput.setSettings`. `domCameraInput.serialize()` and `load()` move the settings and bindings as JSON.
