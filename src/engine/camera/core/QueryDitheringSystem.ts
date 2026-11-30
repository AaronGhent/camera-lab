/**
 * Engine-agnostic prop dithering.
 *
 * Fades meshes that intersect the camera-to-pivot segment. Adapters supply
 * {@link ICameraSceneQuery} and {@link MeshReference} wrappers, so the fade
 * math does not depend on a renderer.
 */

import type { SettingsProfile } from './SettingsProfile';
import type { ICameraSceneQuery, MeshReference, Vector3Like } from './types';

interface TrackedMesh {
  reference: MeshReference;
  originalOpacity: number;
  faded: boolean;
}

/** Fades the meshes that intersect the camera-to-pivot segment, using {@link ICameraSceneQuery} and {@link MeshReference}. */
export class QueryDitheringSystem {
  private readonly _tracked = new Map<string, TrackedMesh>();
  private readonly _intersecting = new Set<string>();
  private _frameCounter = 3;

  constructor(private readonly _query: ICameraSceneQuery) {}

  update(
    cameraPosition: Vector3Like,
    followTarget: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): void {
    const dither = profile.dithering;
    if (!dither.enableDithering) {
      this.restore();
      return;
    }

    this._frameCounter += 1;
    const shouldRaycast = this._frameCounter >= 4;
    if (shouldRaycast) this._frameCounter = 0;

    const lerpFactor = 1 - Math.exp(-dither.ditherSpeed * deltaTime);
    const targetOpacity = dither.ditherMinOpacity;

    if (!shouldRaycast) {
      for (const id of this._intersecting) {
        const tracked = this._tracked.get(id);
        if (!tracked) continue;
        const current = tracked.reference.getOpacity();
        tracked.reference.setOpacity(current + (targetOpacity - current) * lerpFactor);
      }
      return;
    }

    const intersecting = this._query.findMeshesOnRay(
      cameraPosition,
      followTarget,
      dither.ditherSweepRadius,
    );
    this._intersecting.clear();

    for (const reference of intersecting) {
      if (reference.isNonDitherable) continue;
      this._intersecting.add(reference.id);
      let tracked = this._tracked.get(reference.id);
      if (!tracked) {
        tracked = {
          reference,
          originalOpacity: reference.getOpacity(),
          faded: true,
        };
        this._tracked.set(reference.id, tracked);
      }
      tracked.faded = true;
      const current = reference.getOpacity();
      reference.setOpacity(current + (targetOpacity - current) * lerpFactor);
      if (reference.getOpacity() < targetOpacity) reference.setOpacity(targetOpacity);
    }

    for (const [id, tracked] of this._tracked) {
      if (this._intersecting.has(id)) continue;
      const current = tracked.reference.getOpacity();
      const next = current + (tracked.originalOpacity - current) * lerpFactor;
      if (Math.abs(next - tracked.originalOpacity) < 0.01) {
        tracked.reference.setOpacity(tracked.originalOpacity);
        this._tracked.delete(id);
      } else {
        tracked.reference.setOpacity(next);
      }
    }
  }

  restore(): void {
    for (const tracked of this._tracked.values()) {
      tracked.reference.setOpacity(tracked.originalOpacity);
    }
    this._tracked.clear();
    this._intersecting.clear();
  }

  dispose(): void {
    this.restore();
  }
}
