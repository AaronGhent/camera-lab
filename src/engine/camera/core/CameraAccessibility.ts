/** Accessibility controls for camera motion and input comfort. */
export interface CameraAccessibilitySettings {
  /** Global multiplier for motion effects such as body mount, kick and rhythm. 0 disables them. */
  motionScale: number;
  /** Multiplier for camera shake. */
  shakeScale: number;
  /** Multiplier for speed-based FOV changes. */
  fovSpeedScale: number;
  /** Multiplier for roll and Dutch effects. */
  rollScale: number;
  invertX: boolean;
  invertY: boolean;
  /** Multiplier for look sensitivity. */
  sensitivity: number;
  /** Normalized stick and touch deadzone in [0, 1). */
  deadzone: number;
  /** When true, disable automatic camera motion that is not player driven. */
  reducedMotion: boolean;
}

/** Default accessibility settings. */
export const DEFAULT_CAMERA_ACCESSIBILITY: Readonly<CameraAccessibilitySettings> = Object.freeze({
  motionScale: 1,
  shakeScale: 1,
  fovSpeedScale: 1,
  rollScale: 1,
  invertX: false,
  invertY: false,
  sensitivity: 1,
  deadzone: 0.1,
  reducedMotion: false,
});

const clampFinite = (value: unknown, fallback: number, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

/** Resolve partial accessibility settings into finite, bounded values. */
export function resolveCameraAccessibility(
  settings: Partial<CameraAccessibilitySettings> = {},
): CameraAccessibilitySettings {
  const defaults = DEFAULT_CAMERA_ACCESSIBILITY;
  return {
    motionScale: clampFinite(settings.motionScale, defaults.motionScale, 0, 1),
    shakeScale: clampFinite(settings.shakeScale, defaults.shakeScale, 0, 2),
    fovSpeedScale: clampFinite(settings.fovSpeedScale, defaults.fovSpeedScale, 0, 2),
    rollScale: clampFinite(settings.rollScale, defaults.rollScale, 0, 2),
    invertX: typeof settings.invertX === 'boolean' ? settings.invertX : defaults.invertX,
    invertY: typeof settings.invertY === 'boolean' ? settings.invertY : defaults.invertY,
    sensitivity: clampFinite(settings.sensitivity, defaults.sensitivity, 0.05, 10),
    deadzone: clampFinite(settings.deadzone, defaults.deadzone, 0, 0.9),
    reducedMotion:
      typeof settings.reducedMotion === 'boolean'
        ? settings.reducedMotion
        : defaults.reducedMotion,
  };
}
