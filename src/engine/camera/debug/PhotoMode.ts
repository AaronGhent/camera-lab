// src/engine/camera/debug/PhotoMode.ts
// Dev photo mode: detach the camera from gameplay, hide the HUD, fly freely or
// frame any mesh/point from a named view. Built for humans taking reference
// shots and for agents/MCP tools doing visual verification — every action is
// scriptable through `window.__cameraLab.photo` and returns plain JSON.
// CLIENT-ONLY — no server state; the player is frozen in place while active.

import { Vector3 } from '@babylonjs/core';
import type { AbstractMesh, ArcRotateCamera, Node, Scene, TransformNode } from '@babylonjs/core';
import { FreeFlyCamera } from '../../world/FreeFlyCamera';
import type { InputManager } from '../../core/InputManager';
import { DEV_DOM_SELECTORS, GAMEPLAY_DOM_SELECTORS, HudVisibility } from '../HudVisibility';

export type Vec3Like = { x: number; y: number; z: number } | readonly [number, number, number];

/** A named mesh/node, a node instance, or a world point. */
export type PhotoTarget = string | Vec3Like | Node;

/**
 * Named framing views. Azimuth is the direction from the target to the
 * camera in world space (0° = camera on the +Z side, 90° = +X side);
 * elevation is degrees above the target's centre.
 */
export const PHOTO_VIEWS = {
  front:          { azimuthDeg: 0,    elevationDeg: 15, distanceScale: 1 },
  right:          { azimuthDeg: 90,   elevationDeg: 15, distanceScale: 1 },
  back:           { azimuthDeg: 180,  elevationDeg: 15, distanceScale: 1 },
  left:           { azimuthDeg: -90,  elevationDeg: 15, distanceScale: 1 },
  'three-quarter': { azimuthDeg: 45,  elevationDeg: 25, distanceScale: 1 },
  top:            { azimuthDeg: 0,    elevationDeg: 85, distanceScale: 1.2 },
  low:            { azimuthDeg: 0,    elevationDeg: 3,  distanceScale: 0.7 },
} as const;

export type PhotoView = keyof typeof PHOTO_VIEWS;

export interface PhotoPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  /** Vertical field of view in degrees. */
  fovDeg: number;
}

export interface PhotoFrameOptions {
  view?: PhotoView;
  /** Overrides the view's azimuth (degrees). */
  azimuthDeg?: number;
  /** Overrides the view's elevation (degrees). */
  elevationDeg?: number;
  /** Camera distance from the target centre; default fits the target's bounds. */
  distance?: number;
  /** Vertical FOV in degrees; default keeps the current FOV. */
  fovDeg?: number;
}

export interface PhotoEnterOptions {
  /** Keep the HUD visible (default: hidden). */
  hud?: boolean;
  /** Keep the local player visible (default: visible). */
  player?: boolean;
  /**
   * Let WASD/mouse fly the camera (default: true for enter()/toggle()).
   * Scripted setPose/frame/lookAt lock the camera so stray input can't drift
   * a composed shot; call setFly(true) to fly again.
   */
  fly?: boolean;
  /** Enter with the camera already locked (default: false). */
  lock?: boolean;
}

export interface PhotoModeDeps {
  scene: Scene;
  camera: ArcRotateCamera;
  inputManager: InputManager;
  /** The local player root, used for the 'player' target and hide/show. */
  getPlayerRoot: () => AbstractMesh | null;
}

function toVector(v: Vec3Like): Vector3 {
  return Array.isArray(v)
    ? new Vector3(v[0], v[1], v[2])
    : new Vector3((v as { x: number }).x, (v as { y: number }).y, (v as { z: number }).z);
}

function plain(v: Vector3): { x: number; y: number; z: number } {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return { x: r(v.x), y: r(v.y), z: r(v.z) };
}

export class PhotoMode {
  private readonly _deps: PhotoModeDeps;
  private readonly _fly: FreeFlyCamera;
  private _active = false;
  private _flyEnabled = true;

  // Restore state
  private _savedFov = 0;
  private _savedMinZ = 0;
  private _savedRadiusLimits: [number | null, number | null] = [null, null];
  private readonly _hud: HudVisibility;
  private _playerVisibility = new Map<AbstractMesh, boolean>();

  constructor(deps: PhotoModeDeps) {
    this._deps = deps;
    this._fly = new FreeFlyCamera(deps.camera, deps.scene, deps.inputManager, { moveSpeed: 12 });
    this._hud = new HudVisibility(deps.scene);
  }

  get isActive(): boolean {
    return this._active;
  }

  /** Available named views for `frame()`. */
  get views(): PhotoView[] {
    return Object.keys(PHOTO_VIEWS) as PhotoView[];
  }

  /**
   * Take over the camera from the current gameplay pose. WASD/mouse fly,
   * Space rises, X descends, Shift moves faster. The player is frozen while active.
   */
  enter(options: PhotoEnterOptions = {}): PhotoPose {
    const { camera } = this._deps;
    if (!this._active) {
      this._active = true;
      this._savedFov = camera.fov;
      this._savedMinZ = camera.minZ;
      camera.minZ = Math.min(camera.minZ, 0.05);
      // ArcRotateCamera clamps its radius (SceneSetup sets upper = 30), which
      // silently pulled long-lens/wide shots toward their target.
      this._savedRadiusLimits = [camera.lowerRadiusLimit, camera.upperRadiusLimit];
      camera.lowerRadiusLimit = null;
      camera.upperRadiusLimit = null;
      this._fly.activate(camera.position.clone(), camera.target.clone());
    }
    this.setHudVisible(options.hud ?? false);
    this.setPlayerVisible(options.player ?? true);
    this._flyEnabled = (options.fly ?? true) && !(options.lock ?? false);
    return this.getPose();
  }

  /** Enable/disable free-fly input while in photo mode. */
  setFly(enabled: boolean): void {
    this._flyEnabled = enabled;
  }

  /** True while photo mode holds a fixed pose and ignores fly input. */
  get isLocked(): boolean {
    return this._active && !this._flyEnabled;
  }

  /** Freeze the camera at its current pose (no drift from input or the rig). */
  lock(): PhotoPose {
    if (!this._active) this.enter({ lock: true });
    this._flyEnabled = false;
    return this.getPose();
  }

  /** Resume free-fly input without leaving photo mode. */
  unlock(): void {
    if (!this._active) return;
    this._flyEnabled = true;
  }

  /** Restore the HUD, player and camera settings; gameplay camera resumes next frame. */
  exit(): void {
    if (!this._active) return;
    this._active = false;
    this._fly.deactivate();
    this.setHudVisible(true);
    this.setPlayerVisible(true);
    this._deps.camera.fov = this._savedFov;
    this._deps.camera.minZ = this._savedMinZ;
    [this._deps.camera.lowerRadiusLimit, this._deps.camera.upperRadiusLimit] = this._savedRadiusLimits;
  }

  toggle(options?: PhotoEnterOptions): boolean {
    if (this._active) this.exit();
    else this.enter(options);
    return this._active;
  }

  /** Per-frame update while active. `deltaTime` is in seconds. */
  update(deltaTime: number): void {
    if (!this._active) return;
    if (this._flyEnabled) this._fly.update(deltaTime);
    this._hud.enforce();
  }

  /** Current camera pose as plain JSON. */
  getPose(): PhotoPose {
    const { camera } = this._deps;
    return {
      position: plain(camera.position),
      target: plain(camera.target),
      fovDeg: Math.round((camera.fov * 180 / Math.PI) * 100) / 100,
    };
  }

  /** Place the camera exactly. Enters photo mode if needed. */
  setPose(pose: { position: Vec3Like; target: Vec3Like; fovDeg?: number }): PhotoPose {
    if (!this._active) this.enter();
    this._flyEnabled = false;
    const position = toVector(pose.position);
    const target = toVector(pose.target);
    this._fly.teleportTo(position, target);
    if (pose.fovDeg !== undefined) this.setFov(pose.fovDeg);
    return this.getPose();
  }

  /** Vertical FOV in degrees (clamped 5–120). */
  setFov(fovDeg: number): void {
    const clamped = Math.max(5, Math.min(120, fovDeg));
    this._deps.camera.fov = clamped * Math.PI / 180;
  }

  /** Free-fly speed in units/second. */
  setFlySpeed(unitsPerSecond: number): void {
    this._fly.setMoveSpeed(Math.max(0.1, unitsPerSecond));
  }

  /**
   * Frame a target from a named view, fitting its bounds in view.
   * `target` may be a mesh/node name, 'player', a node, or a world point.
   * Enters photo mode if needed. Returns the pose, or an error string when
   * the target can't be resolved (so agents get a clear message).
   */
  frame(target: PhotoTarget, options: PhotoFrameOptions = {}): PhotoPose | string {
    const bounds = this._resolveBounds(target);
    if (!bounds) return `PhotoMode: target not found: ${String(target)}`;
    if (!this._active) this.enter();
    this._flyEnabled = false;
    if (options.fovDeg !== undefined) this.setFov(options.fovDeg);

    const view = PHOTO_VIEWS[options.view ?? 'three-quarter'];
    if (!view) return `PhotoMode: unknown view "${options.view}". Views: ${this.views.join(', ')}`;
    const az = (options.azimuthDeg ?? view.azimuthDeg) * Math.PI / 180;
    const el = (options.elevationDeg ?? view.elevationDeg) * Math.PI / 180;

    // Fit the bounding sphere: distance at which the sphere fills the
    // narrower of the vertical/horizontal FOV, with a little margin.
    const { camera } = this._deps;
    const aspect = this._aspect();
    const vFov = camera.fov;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitFov = Math.min(vFov, hFov);
    const fitDistance = (bounds.radius / Math.sin(fitFov / 2)) * 1.1;
    const distance = options.distance ?? Math.max(1.5, fitDistance * view.distanceScale);

    const position = new Vector3(
      bounds.center.x + distance * Math.sin(az) * Math.cos(el),
      bounds.center.y + distance * Math.sin(el),
      bounds.center.z + distance * Math.cos(az) * Math.cos(el),
    );
    this._fly.teleportTo(position, bounds.center);
    return this.getPose();
  }

  /** Shorthand: point the camera at a target from the current camera position. */
  lookAt(target: PhotoTarget): PhotoPose | string {
    const bounds = this._resolveBounds(target);
    if (!bounds) return `PhotoMode: target not found: ${String(target)}`;
    if (!this._active) this.enter();
    this._flyEnabled = false;
    this._fly.teleportTo(this._deps.camera.position.clone(), bounds.center);
    return this.getPose();
  }

  /** Show or hide every Babylon GUI layer and the DOM debug overlays. */
  setHudVisible(visible: boolean): void {
    if (visible) this._hud.show();
    else this._hud.hide({ domSelectors: [...GAMEPLAY_DOM_SELECTORS, ...DEV_DOM_SELECTORS] });
  }

  /** Show or hide the local player's meshes (restores exact prior visibility). */
  setPlayerVisible(visible: boolean): void {
    const root = this._deps.getPlayerRoot();
    if (visible) {
      for (const [mesh, wasVisible] of this._playerVisibility) mesh.isVisible = wasVisible;
      this._playerVisibility.clear();
      return;
    }
    if (!root) return;
    for (const mesh of [root, ...root.getChildMeshes(false)]) {
      if (!this._playerVisibility.has(mesh)) this._playerVisibility.set(mesh, mesh.isVisible);
      mesh.isVisible = false;
    }
  }

  dispose(): void {
    this.exit();
    this._fly.dispose();
  }

  // ---------------------------------------------------------------------------

  private _aspect(): number {
    const engine = this._deps.scene.getEngine?.();
    const w = engine?.getRenderWidth?.() ?? 16;
    const h = engine?.getRenderHeight?.() ?? 9;
    return h > 0 ? w / h : 16 / 9;
  }

  /** World-space bounding sphere of a target (points get a 1-unit radius). */
  private _resolveBounds(target: PhotoTarget): { center: Vector3; radius: number } | null {
    if (Array.isArray(target) || (typeof target === 'object' && target !== null && 'x' in target && !('getScene' in target))) {
      return { center: toVector(target as Vec3Like), radius: 1 };
    }

    let node: Node | null = null;
    if (typeof target === 'string') {
      const { scene } = this._deps;
      node = target === 'player'
        ? this._deps.getPlayerRoot()
        : scene.getMeshByName(target) ?? scene.getTransformNodeByName(target) ?? scene.getNodeByName(target);
    } else {
      node = target as Node;
    }
    if (!node) return null;

    const withBounds = node as TransformNode & {
      getHierarchyBoundingVectors?: (includeDescendants?: boolean) => { min: Vector3; max: Vector3 };
    };
    if (typeof withBounds.getHierarchyBoundingVectors === 'function') {
      withBounds.computeWorldMatrix?.(true);
      const { min, max } = withBounds.getHierarchyBoundingVectors(true);
      if (Number.isFinite(min.x) && Number.isFinite(max.x) && max.subtract(min).lengthSquared() > 1e-8) {
        return {
          center: min.add(max).scale(0.5),
          radius: Math.max(0.5, max.subtract(min).length() / 2),
        };
      }
    }
    const abs = (node as TransformNode).getAbsolutePosition?.();
    return abs ? { center: abs.clone(), radius: 1 } : null;
  }
}
