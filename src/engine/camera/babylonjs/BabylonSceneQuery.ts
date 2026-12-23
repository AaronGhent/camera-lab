import {
  type AbstractMesh,
  type PickingInfo,
  Ray,
  type Scene,
  Vector3,
} from '@babylonjs/core';
import type {
  CameraQueryOptions,
  FocusTarget,
  ICameraSceneQuery,
  MeshReference,
  RaycastHit,
  SphereSweepHit,
  Vector3Like,
} from '../core/types';

const toVector3 = (value: Vector3Like): Vector3 => new Vector3(value.x, value.y, value.z);
const toVector3Like = (value: Vector3): Vector3Like => ({ x: value.x, y: value.y, z: value.z });

const UP = new Vector3(0, 1, 0);
const FALLBACK_UP = new Vector3(0, 0, 1);

/** Options for {@link BabylonSceneQuery}. */
export interface BabylonSceneQueryOptions {
  /** Meshes every query ignores. Include the follow mesh, or rays start inside the avatar. */
  excludedMeshes?: AbstractMesh[];
  /** Extra filter. Return `false` to ignore a mesh. */
  pickPredicate?: (mesh: AbstractMesh) => boolean;
}

export class BabylonMeshReference implements MeshReference {
  constructor(readonly mesh: AbstractMesh) {}

  get id(): string {
    return String(this.mesh.uniqueId);
  }

  getOpacity(): number {
    const material = this.mesh.material as { alpha?: number } | null;
    return typeof material?.alpha === 'number' ? material.alpha : 1;
  }

  setOpacity(value: number): void {
    const material = this.mesh.material as { alpha?: number } | null;
    if (material && typeof material.alpha === 'number') {
      material.alpha = Math.max(0, Math.min(1, value));
    }
  }

  get isNonDitherable(): boolean {
    const metadata = this.mesh.metadata as { nonDitherable?: boolean } | null;
    return metadata?.nonDitherable === true;
  }
}

export class BabylonFocusTarget implements FocusTarget {
  constructor(readonly mesh: AbstractMesh) {}

  get id(): string {
    return String(this.mesh.uniqueId);
  }

  getPosition(): Vector3Like {
    const position = this.mesh.getAbsolutePosition();
    return { x: position.x, y: position.y, z: position.z };
  }

  isValid(): boolean {
    return !this.mesh.isDisposed();
  }
}

export class BabylonSceneQuery implements ICameraSceneQuery {
  private readonly _scene: Scene;
  private readonly _excludedMeshes: Set<AbstractMesh>;
  private readonly _extraPredicate?: (mesh: AbstractMesh) => boolean;

  constructor(scene: Scene, options: BabylonSceneQueryOptions = {}) {
    this._scene = scene;
    this._excludedMeshes = new Set(options.excludedMeshes ?? []);
    this._extraPredicate = options.pickPredicate;
  }

  raycast(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): RaycastHit | null {
    const dir = toVector3(direction);
    if (dir.lengthSquared() < 1e-12 || maxDistance <= 0) return null;
    dir.normalize();

    const ray = new Ray(toVector3(origin), dir, maxDistance);
    const pick = this._scene.pickWithRay(ray, (mesh) => this._isPickable(mesh, options));
    return this._toHit(pick);
  }

  raycastCone(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    coneAngle: number,
    rayCount: number,
    options?: CameraQueryOptions,
  ): RaycastHit[] {
    const dir = toVector3(direction);
    if (dir.lengthSquared() < 1e-12 || maxDistance <= 0) return [];
    dir.normalize();

    const count = Math.max(0, Math.floor(rayCount));
    if (count === 0) return [];

    const axisUp = Math.abs(Vector3.Dot(dir, UP)) > 0.99 ? FALLBACK_UP : UP;
    const right = Vector3.Cross(axisUp, dir).normalize();
    const up = Vector3.Cross(dir, right).normalize();

    const hits: RaycastHit[] = [];
    const halfAngle = Math.max(0, coneAngle);
    for (let i = 0; i < count; i += 1) {
      const theta = (Math.PI * 2 * i) / count;
      const spread = new Vector3()
        .addInPlace(right.scale(Math.cos(theta) * Math.sin(halfAngle)))
        .addInPlace(up.scale(Math.sin(theta) * Math.sin(halfAngle)));
      const feelerDir = dir.scale(Math.cos(halfAngle)).addInPlace(spread).normalize();
      const hit = this.raycast(origin, toVector3Like(feelerDir), maxDistance, options);
      if (hit) hits.push(hit);
    }
    return hits;
  }

  findMeshesOnRay(
    origin: Vector3Like,
    target: Vector3Like,
    sweepRadius: number,
    options?: CameraQueryOptions,
  ): MeshReference[] {
    const from = toVector3(origin);
    const to = toVector3(target);
    const direction = to.subtract(from);
    const distance = direction.length();
    if (distance < 1e-6) return [];
    direction.scaleInPlace(1 / distance);

    const axisUp = Math.abs(Vector3.Dot(direction, UP)) > 0.99 ? FALLBACK_UP : UP;
    const right = Vector3.Cross(axisUp, direction).normalize();
    const up = Vector3.Cross(direction, right).normalize();

    const offsets = [
      Vector3.Zero(),
      right.scale(sweepRadius),
      right.scale(-sweepRadius),
      up.scale(sweepRadius),
      up.scale(-sweepRadius),
    ];

    const found = new Map<string, MeshReference>();
    for (const offset of offsets) {
      const ray = new Ray(from.add(offset), direction.clone(), distance);
      const picks = this._scene.multiPickWithRay(ray, (mesh) => this._isPickable(mesh, options));
      for (const pick of picks ?? []) {
        if (!pick.pickedMesh) continue;
        const reference = new BabylonMeshReference(pick.pickedMesh);
        found.set(reference.id, reference);
      }
    }
    return [...found.values()];
  }

  hasLineOfSight(
    from: Vector3Like,
    to: Vector3Like,
    options?: CameraQueryOptions,
  ): boolean {
    const direction = toVector3(to).subtract(toVector3(from));
    const distance = direction.length();
    if (distance < 1e-6) return true;
    const hit = this.raycast(from, toVector3Like(direction.normalize()), distance, options);
    return hit === null || hit.distance >= distance - 1e-4;
  }

  ceilingCheck(origin: Vector3Like, maxHeight: number): number | null {
    if (maxHeight <= 0) return null;
    const hit = this.raycast(origin, { x: 0, y: 1, z: 0 }, maxHeight);
    return hit?.distance ?? null;
  }

  sweepSphere(
    origin: Vector3Like,
    direction: Vector3Like,
    radius: number,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): SphereSweepHit | null {
    const dir = toVector3(direction);
    if (dir.lengthSquared() < 1e-12 || maxDistance <= 0) return null;
    dir.normalize();
    if (!Number.isFinite(radius) || radius <= 0) {
      const hit = this.raycast(origin, toVector3Like(dir), maxDistance, options);
      return hit ? { distance: hit.distance, point: hit.point, normal: hit.normal } : null;
    }
    const axisUp = Math.abs(Vector3.Dot(dir, UP)) > 0.99 ? FALLBACK_UP : UP;
    const right = Vector3.Cross(axisUp, dir).normalize();
    const up = Vector3.Cross(dir, right).normalize();
    const offsets = [
      Vector3.Zero(),
      right.scale(radius),
      right.scale(-radius),
      up.scale(radius),
      up.scale(-radius),
    ];
    let nearest: SphereSweepHit | null = null;
    for (const offset of offsets) {
      const p = toVector3(origin).add(offset);
      const hit = this.raycast(toVector3Like(p), toVector3Like(dir), maxDistance, options);
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        nearest = { distance: hit.distance, point: hit.point, normal: hit.normal };
      }
    }
    return nearest;
  }

  private _toHit(pick: PickingInfo | null | undefined): RaycastHit | null {
    if (!pick?.hit || !pick.pickedPoint) return null;
    const normal = pick.getNormal(true) ?? Vector3.Up();
    return {
      distance: pick.distance,
      point: toVector3Like(pick.pickedPoint),
      normal: toVector3Like(normal),
    };
  }

  private _isPickable(mesh: AbstractMesh, options?: CameraQueryOptions): boolean {
    if (mesh.isDisposed()) return false;
    if (typeof mesh.isEnabled === 'function' && !mesh.isEnabled()) return false;
    if (!mesh.isVisible || !mesh.isPickable) return false;
    if (this._isExcluded(mesh)) return false;
    if (options?.layerMask && typeof mesh.layerMask === 'number' && (mesh.layerMask & options.layerMask) === 0) {
      return false;
    }
    if (options?.ignoreTags?.length) {
      const metadata = mesh.metadata as { tag?: string; tags?: string[] } | null;
      const tags = metadata?.tags ?? (metadata?.tag ? [metadata.tag] : []);
      if (tags.some((tag) => options.ignoreTags!.includes(tag))) return false;
    }
    return this._extraPredicate ? this._extraPredicate(mesh) : true;
  }

  private _isExcluded(mesh: AbstractMesh): boolean {
    let node: { parent?: unknown } | null = mesh;
    while (node) {
      if (this._excludedMeshes.has(node as AbstractMesh)) return true;
      node = (node.parent as { parent?: unknown } | null) ?? null;
    }
    return false;
  }
}
