// src/engine/camera/HudVisibility.ts
// Hide/restore every Babylon GUI layer (and optional DOM overlays) in one
// call, used by cinematic mode and photo mode. Restores exactly what it hid,
// so layers that were already disabled stay disabled.

import type { Scene } from '@babylonjs/core';

/** DOM overlays that are part of the gameplay HUD but not Babylon GUI. */
export const GAMEPLAY_DOM_SELECTORS = ['#minimap-dom-canvas', '#world-overlay-canvas'] as const;
/** Dev overlays (build tag, Tweakpane debug menu): hidden for clean shots. */
export const DEV_DOM_SELECTORS = ['#build-tag', '.tp-dfwv'] as const;

interface ToggleableLayer {
  isEnabled: boolean;
  texture?: unknown;
}

export class HudVisibility {
  private readonly _scene: Scene;
  private _hiddenLayers: ToggleableLayer[] = [];
  private _hiddenDom: { el: HTMLElement; visibility: string }[] = [];

  constructor(scene: Scene) {
    this._scene = scene;
  }

  private _active = false;
  private _options: { keep?: readonly unknown[]; domSelectors?: readonly string[] } = {};

  get isHidden(): boolean {
    return this._active;
  }

  /**
   * Hide all enabled fullscreen GUI layers except those whose texture is in
   * `keep` (e.g. the letterbox overlay's texture), plus DOM overlays matching
   * `domSelectors`. No-op if already hidden.
   *
   * DOM elements use `visibility` rather than `display`: the minimap re-syncs
   * its `display` every refresh, which would undo a display-based hide.
   */
  hide(options: { keep?: readonly unknown[]; domSelectors?: readonly string[] } = {}): void {
    this._options = options;
    this._active = true;
    this.enforce();
  }

  /**
   * Re-apply the hide to anything that appeared or was re-enabled since
   * `hide()` (e.g. the HUD rebuilding its layer or minimap canvas after a
   * zone transition). Call once per frame while hidden; cheap no-op otherwise.
   */
  enforce(): void {
    if (!this._active) return;
    const keep = this._options.keep ?? [];
    for (const layer of (this._scene.layers ?? []) as ToggleableLayer[]) {
      const texture = layer.texture as { getClassName?: () => string } | undefined;
      if (!layer.isEnabled || texture?.getClassName?.() !== 'AdvancedDynamicTexture') continue;
      if (keep.includes(texture)) continue;
      layer.isEnabled = false;
      if (!this._hiddenLayers.includes(layer)) this._hiddenLayers.push(layer);
    }
    if (typeof document !== 'undefined') {
      for (const selector of this._options.domSelectors ?? []) {
        document.querySelectorAll<HTMLElement>(selector).forEach(el => {
          if (el.style.visibility === 'hidden') return;
          if (!this._hiddenDom.some(entry => entry.el === el)) {
            this._hiddenDom.push({ el, visibility: el.style.visibility });
          }
          el.style.visibility = 'hidden';
        });
      }
    }
  }

  /** Restore everything hidden by `hide()`. */
  show(): void {
    this._active = false;
    for (const layer of this._hiddenLayers) layer.isEnabled = true;
    this._hiddenLayers = [];
    for (const { el, visibility } of this._hiddenDom) el.style.visibility = visibility;
    this._hiddenDom = [];
  }
}
