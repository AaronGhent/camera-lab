// src/engine/camera/LetterboxOverlay.ts
// Renders black letterbox bars at the top and bottom of the viewport for cinematic mode.
// Animates bar height in/out over ~0.3 seconds using linear interpolation.

import { Rectangle, Control } from '@babylonjs/gui';
import type { AdvancedDynamicTexture } from '@babylonjs/gui';

const ANIMATION_DURATION = 0.3; // seconds

/**
 * Letterbox overlay that renders solid black bars at the top and bottom of the
 * viewport. Intended for cinematic camera mode (Requirement 5.1).
 *
 * The constructor takes the shared fullscreen GUI layer. Call `update(deltaTime)`
 * each frame to advance the animation.
 */
export class LetterboxOverlay {
  private readonly _gui: AdvancedDynamicTexture;
  private readonly _topBar: Rectangle;
  private readonly _bottomBar: Rectangle;

  /** Current animated height as a percentage (0–targetPercent). */
  private _currentPercent = 0;
  /** Whether the bars are in the "shown" state (show() called, not yet hidden). */
  private _visible = false;
  /** Elapsed time for the current animation phase. */
  private _animElapsed = 0;
  /** Height percentage at the start of the current animation phase. */
  private _animFromPercent = 0;
  /** Height percentage at the end of the current animation phase. */
  private _animToPercent = 0;
  /** Whether an animation is currently running. */
  private _animating = false;

  constructor(gui: AdvancedDynamicTexture) {
    this._gui = gui;

    // Top bar — anchored to the top edge of the viewport
    this._topBar = new Rectangle('letterboxTop');
    this._topBar.width = '100%';
    this._topBar.height = '0%';
    this._topBar.background = '#000000';
    this._topBar.thickness = 0;
    this._topBar.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
    this._topBar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    this._topBar.top = '0px';
    this._topBar.isHitTestVisible = false;
    this._gui.addControl(this._topBar);

    // Bottom bar — anchored to the bottom edge of the viewport
    this._bottomBar = new Rectangle('letterboxBottom');
    this._bottomBar.width = '100%';
    this._bottomBar.height = '0%';
    this._bottomBar.background = '#000000';
    this._bottomBar.thickness = 0;
    this._bottomBar.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
    this._bottomBar.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
    this._bottomBar.top = '0px';
    this._bottomBar.isHitTestVisible = false;
    this._gui.addControl(this._bottomBar);
  }

  /**
   * Whether the letterbox is currently visible (show() has been called and
   * hide() has not fully completed).
   */
  get isVisible(): boolean {
    return this._visible;
  }

  /**
   * Show the letterbox bars, animating from the current height to
   * `barHeightPercent` over ~0.3 seconds.
   *
   * @param barHeightPercent - Target bar height as a percentage of viewport
   *   height (12–15 recommended for cinematic mode).
   */
  show(barHeightPercent: number): void {
    this._visible = true;
    this._startAnimation(this._currentPercent, barHeightPercent);
  }

  /**
   * Hide the letterbox bars, animating back to 0% over ~0.3 seconds.
   */
  hide(): void {
    this._visible = false;
    this._startAnimation(this._currentPercent, 0);
  }

  /**
   * Advance the animation by `deltaTime` seconds. Must be called each frame
   * while the overlay is in use.
   *
   * `deltaTime` is in seconds.
   */
  update(deltaTime: number): void {
    if (!this._animating) return;

    this._animElapsed += deltaTime;
    const t = Math.min(this._animElapsed / ANIMATION_DURATION, 1);

    // Linear interpolation between from and to percentages
    this._currentPercent = this._animFromPercent + (this._animToPercent - this._animFromPercent) * t;
    this._applyHeight(this._currentPercent);

    if (t >= 1) {
      this._currentPercent = this._animToPercent;
      this._animating = false;
    }
  }

  /**
   * Remove the GUI controls from the texture and release resources.
   */
  dispose(): void {
    this._gui.removeControl(this._topBar);
    this._gui.removeControl(this._bottomBar);
    this._topBar.dispose();
    this._bottomBar.dispose();
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _startAnimation(fromPercent: number, toPercent: number): void {
    this._animFromPercent = fromPercent;
    this._animToPercent = toPercent;
    this._animElapsed = 0;
    this._animating = true;
    // Apply immediately so the first frame is correct even before update() runs
    this._applyHeight(fromPercent);
  }

  private _applyHeight(percent: number): void {
    const heightStr = `${percent}%`;
    this._topBar.height = heightStr;
    this._bottomBar.height = heightStr;
  }
}
