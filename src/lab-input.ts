import type { ICameraInputManager } from './engine/camera/babylonjs/BabylonCameraSystem';
import type { InputManager, InputState } from './engine/core/InputManager';

const LOOK_SENSITIVITY_DEG_PER_PX = 0.18;

const isEditable = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

const isSpaceActivatedControl = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, a, [role="button"]'));
};

export class LabInputManager implements InputManager, ICameraInputManager {
  readonly state: InputState = {
    forward: false,
    back: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    crouch: false,
    lookX: 0,
    lookY: 0,
  };

  private readonly _canvas: HTMLCanvasElement;
  private _deltaX = 0;
  private _deltaY = 0;
  private _aiming = false;
  private _dragging = false;
  private _lastX = 0;
  private _lastY = 0;
  private _disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this._canvas = canvas;
    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointercancel', this._onPointerUp);
    canvas.addEventListener('pointerleave', this._onPointerUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  getMouseDeltaX(): number {
    const value = this._deltaX;
    this._deltaX = 0;
    return value;
  }

  getMouseDeltaY(): number {
    const value = this._deltaY;
    this._deltaY = 0;
    return value;
  }

  isAiming(): boolean {
    return this._aiming;
  }

  setAiming(aiming: boolean): void {
    this._aiming = aiming;
  }

  setCrouching(active: boolean): void {
    this.state.crouch = active;
  }

  addYaw(degrees: number): void {
    this._deltaX += degrees;
  }

  dispose(): void {
    if (this._disposed) return;
    this._disposed = true;
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerup', this._onPointerUp);
    this._canvas.removeEventListener('pointercancel', this._onPointerUp);
    this._canvas.removeEventListener('pointerleave', this._onPointerUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
  }

  private _onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    this._dragging = true;
    this._lastX = event.clientX;
    this._lastY = event.clientY;
    this._canvas.setPointerCapture?.(event.pointerId);
    this._canvas.focus();
  };

  private _onPointerMove = (event: PointerEvent): void => {
    if (!this._dragging) return;
    const dx = event.movementX || event.clientX - this._lastX;
    const dy = event.movementY || event.clientY - this._lastY;
    this._lastX = event.clientX;
    this._lastY = event.clientY;
    this._deltaX += dx * LOOK_SENSITIVITY_DEG_PER_PX;
    this._deltaY += dy * LOOK_SENSITIVITY_DEG_PER_PX;
    this.state.lookX = this._deltaX;
    this.state.lookY = this._deltaY;
  };

  private _onPointerUp = (event: PointerEvent): void => {
    this._dragging = false;
    this._canvas.releasePointerCapture?.(event.pointerId);
  };

  private _onKeyDown = (event: KeyboardEvent): void => {
    if (isEditable(event.target)) return;
    if (event.code === 'Space' && isSpaceActivatedControl(event.target)) return;
    if (this._applyKey(event.code, true)) event.preventDefault();
  };

  private _onKeyUp = (event: KeyboardEvent): void => {
    if (isEditable(event.target)) return;
    if (event.code === 'Space' && isSpaceActivatedControl(event.target)) return;
    if (this._applyKey(event.code, false)) event.preventDefault();
  };

  private _onBlur = (): void => {
    this._dragging = false;
    this.state.forward = false;
    this.state.back = false;
    this.state.left = false;
    this.state.right = false;
    this.state.sprint = false;
    this.state.jump = false;
    this.state.crouch = false;
  };

  private _applyKey(code: string, pressed: boolean): boolean {
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        this.state.forward = pressed;
        return true;
      case 'KeyS':
      case 'ArrowDown':
        this.state.back = pressed;
        return true;
      case 'KeyA':
      case 'ArrowLeft':
        this.state.left = pressed;
        return true;
      case 'KeyD':
      case 'ArrowRight':
        this.state.right = pressed;
        return true;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.state.sprint = pressed;
        return true;
      case 'Space':
        this.state.jump = pressed;
        return true;
      case 'KeyC':
        this.state.crouch = pressed;
        return true;
      default:
        return false;
    }
  }
}
