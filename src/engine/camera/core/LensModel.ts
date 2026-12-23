/** Camera lens settings in physical units. */
export interface LensSettings {
  sensorWidthMm: number;
  sensorHeightMm: number;
  focalLengthMm: number;
  apertureFStop: number;
  focusDistance: number;
  near: number;
  far: number;
}

/** Default physical lens settings. */
export const DEFAULT_LENS_SETTINGS: Readonly<LensSettings> = Object.freeze({
  sensorWidthMm: 36,
  sensorHeightMm: 24,
  focalLengthMm: 50,
  apertureFStop: 2.8,
  focusDistance: 10,
  near: 0.1,
  far: 1000,
});

const finiteOr = (value: unknown, fallback: number, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

export function resolveLensSettings(settings: Partial<LensSettings> = {}): LensSettings {
  const defaults = DEFAULT_LENS_SETTINGS;
  return {
    sensorWidthMm: finiteOr(settings.sensorWidthMm, defaults.sensorWidthMm, 1, 200),
    sensorHeightMm: finiteOr(settings.sensorHeightMm, defaults.sensorHeightMm, 1, 200),
    focalLengthMm: finiteOr(settings.focalLengthMm, defaults.focalLengthMm, 1, 2000),
    apertureFStop: finiteOr(settings.apertureFStop, defaults.apertureFStop, 0.7, 64),
    focusDistance: finiteOr(settings.focusDistance, defaults.focusDistance, 0.01, 10000),
    near: finiteOr(settings.near, defaults.near, 0.001, 1000),
    far: finiteOr(settings.far, defaults.far, 1, 100000),
  };
}

/** Vertical field of view in degrees for a lens. */
export function lensVerticalFovDeg(lens: LensSettings): number {
  const safeLens = resolveLensSettings(lens);
  return (2 * Math.atan(safeLens.sensorHeightMm / (2 * safeLens.focalLengthMm)) * 180) / Math.PI;
}

/** Horizontal field of view in degrees for a lens and optional viewport aspect. */
export function lensHorizontalFovDeg(lens: LensSettings, aspect?: number): number {
  const safeLens = resolveLensSettings(lens);
  const vertical = (lensVerticalFovDeg(safeLens) * Math.PI) / 180;
  const safeAspect =
    aspect !== undefined && Number.isFinite(aspect) && aspect > 0
      ? aspect
      : safeLens.sensorWidthMm / safeLens.sensorHeightMm;
  return (2 * Math.atan(Math.tan(vertical / 2) * safeAspect) * 180) / Math.PI;
}

/** Convert a vertical field of view to focal length for a sensor height. */
export function focalLengthFromVerticalFov(fovDeg: number, sensorHeightMm: number): number {
  const safeFov = Math.min(179, Math.max(0.1, Number.isFinite(fovDeg) ? fovDeg : 55));
  const safeHeight = Math.max(0.1, Number.isFinite(sensorHeightMm) ? sensorHeightMm : 24);
  return safeHeight / (2 * Math.tan((safeFov * Math.PI) / 360));
}

/** Eased rack-focus controller. */
export class RackFocusController {
  private _distance: number;
  private _target: number;
  private readonly _tau: number;

  constructor(initialDistance: number = DEFAULT_LENS_SETTINGS.focusDistance, tau: number = 0.25) {
    this._distance = Math.max(0.01, Number.isFinite(initialDistance) ? initialDistance : 10);
    this._target = this._distance;
    this._tau = Number.isFinite(tau) && tau >= 0 ? tau : 0.25;
  }

  get distance(): number {
    return this._distance;
  }

  get target(): number {
    return this._target;
  }

  setTarget(distance: number): void {
    if (Number.isFinite(distance)) this._target = Math.max(0.01, distance);
  }

  snap(distance: number): void {
    if (!Number.isFinite(distance)) return;
    this._distance = Math.max(0.01, distance);
    this._target = this._distance;
  }

  update(dt: number): number {
    const step = Math.max(0, Number.isFinite(dt) ? dt : 0);
    if (this._tau === 0) {
      this._distance = this._target;
    } else {
      this._distance +=
        (this._target - this._distance) * (1 - Math.exp(-step / this._tau));
    }
    return this._distance;
  }
}
