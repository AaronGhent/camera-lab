/**
 * Optional DOM input source for camera look and aim.
 *
 * this module lives outside `core/` because it uses DOM events. Consumers can
 * implement {@link CameraRigInput} themselves or use this class as a ready
 * pointer-lock, touch, keyboard and gamepad source.
 */

import type { CameraRigInput } from '../core/CameraRig';

export interface CameraInputSettings {
  sensitivity: number;
  invertX: boolean;
  invertY: boolean;
  deadzone: number;
  responseExponent: number;
  pointerLock: boolean;
  touchEnabled: boolean;
  gamepadEnabled: boolean;
  aimToggle: boolean;
  keyboardLookSpeed: number;
  gamepadLookSpeed: number;
}

export type CameraInputAction = 'lookLeft' | 'lookRight' | 'lookUp' | 'lookDown' | 'aim';
export type CameraInputBindings = Partial<Record<CameraInputAction, readonly string[]>>;

export interface CameraInputConfig {
  settings: CameraInputSettings;
  bindings: CameraInputBindings;
}

export const DEFAULT_CAMERA_INPUT_SETTINGS: Readonly<CameraInputSettings> = Object.freeze({
  sensitivity: 1,
  invertX: false,
  invertY: false,
  deadzone: 0.12,
  responseExponent: 1,
  pointerLock: true,
  touchEnabled: true,
  gamepadEnabled: true,
  aimToggle: false,
  keyboardLookSpeed: 180,
  gamepadLookSpeed: 180,
});

export const DEFAULT_CAMERA_INPUT_BINDINGS: Readonly<Record<CameraInputAction, readonly string[]>> = Object.freeze({
  lookLeft: ['ArrowLeft'],
  lookRight: ['ArrowRight'],
  lookUp: ['ArrowUp'],
  lookDown: ['ArrowDown'],
  aim: [],
});

const clampFinite = (value: unknown, fallback: number, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

/** Resolve partial settings into finite, bounded values. */
export function resolveCameraInputSettings(
  settings: Partial<CameraInputSettings> = {},
): CameraInputSettings {
  const defaults = DEFAULT_CAMERA_INPUT_SETTINGS;
  return {
    sensitivity: clampFinite(settings.sensitivity, defaults.sensitivity, 0.05, 10),
    invertX: typeof settings.invertX === 'boolean' ? settings.invertX : defaults.invertX,
    invertY: typeof settings.invertY === 'boolean' ? settings.invertY : defaults.invertY,
    deadzone: clampFinite(settings.deadzone, defaults.deadzone, 0, 0.9),
    responseExponent: clampFinite(settings.responseExponent, defaults.responseExponent, 0.1, 4),
    pointerLock: typeof settings.pointerLock === 'boolean' ? settings.pointerLock : defaults.pointerLock,
    touchEnabled: typeof settings.touchEnabled === 'boolean' ? settings.touchEnabled : defaults.touchEnabled,
    gamepadEnabled:
      typeof settings.gamepadEnabled === 'boolean' ? settings.gamepadEnabled : defaults.gamepadEnabled,
    aimToggle: typeof settings.aimToggle === 'boolean' ? settings.aimToggle : defaults.aimToggle,
    keyboardLookSpeed: clampFinite(
      settings.keyboardLookSpeed,
      defaults.keyboardLookSpeed,
      0,
      1440,
    ),
    gamepadLookSpeed: clampFinite(
      settings.gamepadLookSpeed,
      defaults.gamepadLookSpeed,
      0,
      1440,
    ),
  };
}

/** Remove a radial deadzone and rescale to [0, 1]. */
export function applyDeadzone(value: number, deadzone: number): number {
  if (!Number.isFinite(value)) return 0;
  const dz = clampFinite(deadzone, 0, 0, 0.9);
  const magnitude = Math.abs(value);
  if (magnitude <= dz) return 0;
  const scaled = (magnitude - dz) / (1 - dz);
  return Math.sign(value) * Math.min(1, scaled);
}

/** Apply a sensitivity curve to one look axis. */
export function shapeLookValue(value: number, sensitivity: number, exponent: number): number {
  if (!Number.isFinite(value)) return 0;
  const safeSensitivity = clampFinite(sensitivity, 1, 0.05, 10);
  const safeExponent = clampFinite(exponent, 1, 0.1, 4);
  const magnitude = Math.abs(value);
  return Math.sign(value) * Math.pow(Math.min(1, magnitude), safeExponent) * safeSensitivity;
}

/** Parse and validate a serialized input config. */
export function parseCameraInputConfig(input: string | unknown): CameraInputConfig | Error {
  let raw: unknown;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (error) {
      return new Error(`Invalid camera input config JSON: ${(error as Error).message}`);
    }
  } else {
    raw = input;
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return new Error('Camera input config must be an object');
  }
  const config = raw as Partial<CameraInputConfig>;
  const settings = resolveCameraInputSettings(config.settings ?? {});
  const bindings: CameraInputBindings = { ...DEFAULT_CAMERA_INPUT_BINDINGS };
  if (config.bindings && typeof config.bindings === 'object') {
    for (const action of ['lookLeft', 'lookRight', 'lookUp', 'lookDown', 'aim'] as const) {
      const value = config.bindings[action];
      if (Array.isArray(value) && value.every((code) => typeof code === 'string')) {
        bindings[action] = [...value];
      }
    }
  }
  return { settings, bindings };
}

const isTextEntryTarget = (target: EventTarget | null): boolean => {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  if (target.tagName !== 'INPUT') return false;
  const type = (target as HTMLInputElement).type;
  return !['button', 'checkbox', 'radio', 'range', 'color', 'file'].includes(type);
};

export interface DomCameraInputOptions {
  settings?: Partial<CameraInputSettings>;
  bindings?: CameraInputBindings;
  window?: Window;
  document?: Document;
}

/**
 * DOM camera input source. Attaches listeners on construction and removes them
 * on {@link detach} or {@link dispose}. Call {@link update} once per frame so
 * keyboard and gamepad look accumulate with the frame delta.
 */
export class DomCameraInput implements CameraRigInput {
  private readonly _element: HTMLElement;
  private readonly _window: Window;
  private readonly _document: Document;
  private _settings: CameraInputSettings;
  private _bindings: CameraInputBindings;
  private readonly _keys = new Set<string>();
  private readonly _pointers = new Map<number, { x: number; y: number }>();
  private _lookX = 0;
  private _lookY = 0;
  private _pinch = 0;
  private _pinchDistance = 0;
  private _pointerAim = false;
  private _keyAim = false;
  private _aimToggled = false;
  private _gamepadAim = false;
  private _attached = false;
  private _disposed = false;

  constructor(element: HTMLElement, options: DomCameraInputOptions = {}) {
    this._element = element;
    this._window = options.window ?? window;
    this._document = options.document ?? document;
    this._settings = resolveCameraInputSettings(options.settings);
    this._bindings = { ...DEFAULT_CAMERA_INPUT_BINDINGS, ...options.bindings };
    this.attach();
  }

  get settings(): Readonly<CameraInputSettings> {
    return this._settings;
  }

  get bindings(): Readonly<CameraInputBindings> {
    return this._bindings;
  }

  attach(): void {
    if (this._attached || this._disposed) return;
    this._attached = true;
    this._window.addEventListener('keydown', this._onKeyDown);
    this._window.addEventListener('keyup', this._onKeyUp);
    this._window.addEventListener('blur', this._onBlur);
    this._element.addEventListener('pointerdown', this._onPointerDown);
    this._element.addEventListener('pointermove', this._onPointerMove);
    this._element.addEventListener('pointerup', this._onPointerUp);
    this._element.addEventListener('pointercancel', this._onPointerUp);
    this._element.addEventListener('contextmenu', this._onContextMenu);
    this._document.addEventListener('mousemove', this._onMouseMove);
  }

  detach(): void {
    if (!this._attached) return;
    this._attached = false;
    this._window.removeEventListener('keydown', this._onKeyDown);
    this._window.removeEventListener('keyup', this._onKeyUp);
    this._window.removeEventListener('blur', this._onBlur);
    this._element.removeEventListener('pointerdown', this._onPointerDown);
    this._element.removeEventListener('pointermove', this._onPointerMove);
    this._element.removeEventListener('pointerup', this._onPointerUp);
    this._element.removeEventListener('pointercancel', this._onPointerUp);
    this._element.removeEventListener('contextmenu', this._onContextMenu);
    this._document.removeEventListener('mousemove', this._onMouseMove);
    this._keys.clear();
    this._pointers.clear();
    this._pointerAim = false;
    this._keyAim = false;
    this._gamepadAim = false;
    this._lookX = 0;
    this._lookY = 0;
    this._pinch = 0;
  }

  dispose(): void {
    this.detach();
    this._disposed = true;
  }

  setSettings(settings: Partial<CameraInputSettings>): void {
    this._settings = resolveCameraInputSettings({ ...this._settings, ...settings });
  }

  setBindings(bindings: CameraInputBindings): void {
    this._bindings = { ...this._bindings, ...bindings };
  }

  serialize(): string {
    const config: CameraInputConfig = {
      settings: this._settings,
      bindings: this._bindings,
    };
    return JSON.stringify(config);
  }

  load(input: string | unknown): boolean {
    const parsed = parseCameraInputConfig(input);
    if (parsed instanceof Error) return false;
    this._settings = parsed.settings;
    this._bindings = parsed.bindings;
    return true;
  }

  requestPointerLock(): void {
    if (this._settings.pointerLock) {
      this._element.requestPointerLock?.();
    }
  }

  /** Advance keyboard and gamepad look by `deltaTime` seconds. */
  update(deltaTime: number): void {
    const dt = Math.max(0, Number.isFinite(deltaTime) ? deltaTime : 0);
    const settings = this._settings;
    const invertedX = settings.invertX ? -1 : 1;
    const invertedY = settings.invertY ? -1 : 1;

    const keyboard = this._keyboardAxis();
    this._lookX +=
      shapeLookValue(keyboard.x, 1, 1) *
      settings.keyboardLookSpeed *
      dt *
      settings.sensitivity *
      invertedX;
    this._lookY +=
      shapeLookValue(keyboard.y, 1, 1) *
      settings.keyboardLookSpeed *
      dt *
      settings.sensitivity *
      invertedY;

    this._gamepadAim = false;
    if (settings.gamepadEnabled && typeof navigator !== 'undefined') {
      const pad = this._firstGamepad();
      if (pad) {
        const rawX = applyDeadzone(pad.axes[2] ?? 0, settings.deadzone);
        const rawY = applyDeadzone(pad.axes[3] ?? 0, settings.deadzone);
        this._lookX +=
          shapeLookValue(rawX, 1, settings.responseExponent) *
          settings.gamepadLookSpeed *
          dt *
          settings.sensitivity *
          invertedX;
        this._lookY +=
          shapeLookValue(rawY, 1, settings.responseExponent) *
          settings.gamepadLookSpeed *
          dt *
          settings.sensitivity *
          invertedY;
        this._gamepadAim =
          (pad.buttons[7]?.value ?? 0) > 0.5 || (pad.buttons[6]?.value ?? 0) > 0.5;
      }
    }
  }

  getMouseDeltaX(): number {
    const value = this._lookX;
    this._lookX = 0;
    return value;
  }

  getMouseDeltaY(): number {
    const value = this._lookY;
    this._lookY = 0;
    return value;
  }

  isAiming(): boolean {
    return (
      this._pointerAim ||
      this._keyAim ||
      this._gamepadAim ||
      (this._settings.aimToggle && this._aimToggled)
    );
  }

  /** Return and reset the accumulated pinch delta, in pixels. */
  consumePinch(): number {
    const value = this._pinch;
    this._pinch = 0;
    return value;
  }

  private _keyboardAxis(): { x: number; y: number } {
    const bindings = this._bindings;
    const down = (action: CameraInputAction): boolean =>
      (bindings[action] ?? []).some((code) => this._keys.has(code));
    const x = (down('lookRight') ? 1 : 0) - (down('lookLeft') ? 1 : 0);
    const y = (down('lookUp') ? 1 : 0) - (down('lookDown') ? 1 : 0);
    return { x, y };
  }

  private _applyLook(deltaX: number, deltaY: number): void {
    const settings = this._settings;
    let x = deltaX * settings.sensitivity;
    let y = deltaY * settings.sensitivity;
    if (settings.invertX) x = -x;
    if (settings.invertY) y = -y;
    this._lookX += x;
    this._lookY += y;
  }

  private _aimActionDown(): void {
    if (this._settings.aimToggle) this._aimToggled = !this._aimToggled;
    else this._keyAim = true;
  }

  private _aimActionUp(): void {
    if (!this._settings.aimToggle) this._keyAim = false;
  }

  private _firstGamepad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (pad?.connected) return pad;
    }
    return null;
  }

  private readonly _onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || isTextEntryTarget(event.target)) return;
    const bindings = this._bindings;
    let handled = false;
    for (const action of ['lookLeft', 'lookRight', 'lookUp', 'lookDown'] as const) {
      if ((bindings[action] ?? []).includes(event.code)) {
        this._keys.add(event.code);
        handled = true;
      }
    }
    if ((bindings.aim ?? []).includes(event.code)) {
      this._aimActionDown();
      handled = true;
    }
    if (handled && event.code.startsWith('Arrow')) event.preventDefault();
  };

  private readonly _onKeyUp = (event: KeyboardEvent): void => {
    this._keys.delete(event.code);
    if ((this._bindings.aim ?? []).includes(event.code)) this._aimActionUp();
  };

  private readonly _onBlur = (): void => {
    this._keys.clear();
    this._pointers.clear();
    this._pointerAim = false;
    this._keyAim = false;
    this._pinch = 0;
  };

  private readonly _onPointerDown = (event: PointerEvent): void => {
    if (event.button === 2) {
      this._pointerAim = true;
      return;
    }
    if (event.pointerType === 'mouse' && this._settings.pointerLock) {
      this.requestPointerLock();
    }
    if (event.pointerType === 'touch' && !this._settings.touchEnabled) return;
    this._element.setPointerCapture?.(event.pointerId);
    this._pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this._pointers.size === 2) {
      const [a, b] = [...this._pointers.values()];
      this._pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  private readonly _onPointerMove = (event: PointerEvent): void => {
    const current = this._pointers.get(event.pointerId);
    if (!current) return;
    if (event.pointerType === 'mouse' && this._document.pointerLockElement === this._element) {
      return;
    }
    const previousX = current.x;
    const previousY = current.y;
    current.x = event.clientX;
    current.y = event.clientY;

    if (this._pointers.size >= 2) {
      const [a, b] = [...this._pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      this._pinch += distance - this._pinchDistance;
      this._pinchDistance = distance;
      return;
    }
    this._applyLook(event.clientX - previousX, event.clientY - previousY);
  };

  private readonly _onPointerUp = (event: PointerEvent): void => {
    if (event.button === 2) this._pointerAim = false;
    this._pointers.delete(event.pointerId);
    if (this._pointers.size < 2) this._pinchDistance = 0;
  };

  private readonly _onMouseMove = (event: MouseEvent): void => {
    if (this._document.pointerLockElement === this._element) {
      this._applyLook(event.movementX, event.movementY);
    }
  };

  private readonly _onContextMenu = (event: Event): void => {
    event.preventDefault();
  };
}
