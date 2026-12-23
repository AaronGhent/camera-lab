/**
 * three.js adapters for the engine-agnostic camera runtime.
 */

import {
  type Intersection,
  type Material,
  type Mesh,
  type Object3D,
  Matrix3,
  Raycaster,
  Vector3,
} from 'three';
import type {
  CameraQueryOptions,
  FocusTarget,
  ICameraSceneQuery,
  MeshReference,
  RaycastHit,
  SphereSweepHit,
  Vector3Like,
} from '../core/types';

const toVector3 = (value: Vector3Like): Vector3 =>
  new Vector3(value.x, value.y, value.z);
const toVector3Like = (value: Vector3): Vector3Like => ({
  x: value.x,
  y: value.y,
  z: value.z,
});

const UP = new Vector3(0, 1, 0);
const FALLBACK_UP = new Vector3(0, 0, 1);

/** Options for {@link ThreeSceneQuery}. */
export interface ThreeSceneQueryOptions {
  /** Objects every query ignores. Include the follow object, or rays start inside the avatar. */
  excludedObjects?: Object3D[];
  /** Extra filter. Return `false` to ignore an object. */
  pickPredicate?: (object: Object3D) => boolean;
}

const materialsOf = (mesh: Mesh): Material[] =>
  Array.isArray(mesh.material) ? mesh.material : [mesh.material];

const originalTransparency = new WeakMap<Material, boolean>();

export class ThreeMeshReference implements MeshReference {
  constructor(readonly mesh: Mesh) {}

  get id(): string {
    return String(this.mesh.id);
  }

  getOpacity(): number {
    const [material] = materialsOf(this.mesh);
    return material?.opacity ?? 1;
  }

  setOpacity(value: number): void {
    const opacity = Math.max(0, Math.min(1, value));
    for (const material of materialsOf(this.mesh)) {
      if (typeof material.opacity !== 'number') continue;
      if (!originalTransparency.has(material)) {
        originalTransparency.set(material, material.transparent);
      }
      material.opacity = opacity;
      material.transparent = opacity < 1 || (originalTransparency.get(material) ?? false);
    }
  }

  get isNonDitherable(): boolean {
    return this.mesh.userData?.nonDitherable === true;
  }
}

export class ThreeFocusTarget implements FocusTarget {
  constructor(readonly object: Object3D) {}

  get id(): string {
    return String(this.object.id);
  }

  getPosition(): Vector3Like {
    const position = this.object.getWorldPosition(new Vector3());
    return toVector3Like(position);
  }

  isValid(): boolean {
    return this.object.parent !== null || this.object.type === 'Scene';
  }
}

export class ThreeSceneQuery implements ICameraSceneQuery {
  private readonly _root: Object3D;
  private readonly _excluded: Set<Object3D>;
  private readonly _predicate: ((object: Object3D) => boolean) | undefined;
  private readonly _raycaster = new Raycaster();
  private readonly _normalMatrix = new Matrix3();
  private readonly _scratchNormal = new Vector3();
  private _candidateCache: Object3D[] = [];
  private _candidateCacheTime = Number.NEGATIVE_INFINITY;

  constructor(root: Object3D, options: ThreeSceneQueryOptions = {}) {
    this._root = root;
    this._excluded = new Set(options.excludedObjects ?? []);
    this._predicate = options.pickPredicate;
  }

  /** Drop the cached candidate list after adding or removing scene objects. */
  invalidate(): void {
    this._candidateCache = [];
    this._candidateCacheTime = Number.NEGATIVE_INFINITY;
  }

  raycast(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): RaycastHit | null {
    const dir = toVector3(direction);
    if (dir.lengthSq() < 1e-12 || maxDistance <= 0) return null;
    dir.normalize();

    this._raycaster.set(toVector3(origin), dir);
    this._raycaster.near = 0;
    this._raycaster.far = maxDistance;

    const hits = this._intersections(options);
    const hit = hits[0];
    if (!hit) return null;
    return this._toHit(hit);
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
    if (dir.lengthSq() < 1e-12 || maxDistance <= 0) return [];
    dir.normalize();

    const count = Math.max(0, Math.floor(rayCount));
    if (count === 0) return [];

    const axisUp = Math.abs(dir.dot(UP)) > 0.99 ? FALLBACK_UP : UP;
    const right = new Vector3().crossVectors(axisUp, dir).normalize();
    const up = new Vector3().crossVectors(dir, right).normalize();

    const hits: RaycastHit[] = [];
    const halfAngle = Math.max(0, coneAngle);
    for (let i = 0; i < count; i += 1) {
      const theta = (Math.PI * 2 * i) / count;
      const spread = new Vector3()
        .addScaledVector(right, Math.cos(theta) * Math.sin(halfAngle))
        .addScaledVector(up, Math.sin(theta) * Math.sin(halfAngle));
      const feeler = dir.clone().multiplyScalar(Math.cos(halfAngle)).add(spread).normalize();
      const hit = this.raycast(origin, toVector3Like(feeler), maxDistance, options);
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
    const dir = new Vector3(
      target.x - origin.x,
      target.y - origin.y,
      target.z - origin.z,
    );
    const distance = dir.length();
    if (distance < 1e-6) return [];
    dir.multiplyScalar(1 / distance);

    const seen = new Set<number>();
    const meshes: MeshReference[] = [];
    const collect = (from: Vector3Like): void => {
      this._raycaster.set(toVector3(from), dir);
      this._raycaster.near = 0;
      this._raycaster.far = distance;
      for (const hit of this._intersections(options)) {
        if (seen.has(hit.object.id)) continue;
        seen.add(hit.object.id);
        meshes.push(new ThreeMeshReference(hit.object as Mesh));
      }
    };

    collect(origin);
    if (sweepRadius > 0) {
      const up = Math.abs(dir.y) > 0.99 ? FALLBACK_UP : UP;
      const right = new Vector3().crossVectors(up, dir).normalize();
      const localUp = new Vector3().crossVectors(dir, right).normalize();
      const offsets = [
        right.clone(),
        right.clone().negate(),
        localUp.clone(),
        localUp.clone().negate(),
      ];
      for (const offset of offsets) {
        offset.multiplyScalar(sweepRadius);
        collect({
          x: origin.x + offset.x,
          y: origin.y + offset.y,
          z: origin.z + offset.z,
        });
      }
    }
    return meshes;
  }

  hasLineOfSight(
    from: Vector3Like,
    to: Vector3Like,
    options?: CameraQueryOptions,
  ): boolean {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const distance = Math.hypot(dx, dy, dz);
    if (distance < 1e-6) return true;
    const hit = this.raycast(from, { x: dx, y: dy, z: dz }, distance, options);
    return !hit || hit.distance >= distance - 1e-3;
  }

  ceilingCheck(origin: Vector3Like, maxHeight: number): number | null {
    const hit = this.raycast(origin, { x: 0, y: 1, z: 0 }, maxHeight);
    return hit ? hit.distance : null;
  }

  private _candidateObjects(): Object3D[] {
    const now = performance.now();
    if (now - this._candidateCacheTime < 100) return this._candidateCache;

    const candidates: Object3D[] = [];
    const visit = (object: Object3D): void => {
      if ((object as Mesh).isMesh && this._isCandidate(object)) candidates.push(object);
      for (const child of object.children) visit(child);
    };
    visit(this._root);

    this._candidateCache = candidates;
    this._candidateCacheTime = now;
    return candidates;
  }

  private _intersections(options?: CameraQueryOptions): Intersection[] {
    return this._raycaster
      .intersectObjects(this._candidateObjects(), false)
      .filter((hit) => this._isCandidate(hit.object) && this._matchesOptions(hit.object, options));
  }

  private _matchesOptions(object: Object3D, options?: CameraQueryOptions): boolean {
    if (options?.layerMask && (object.layers.mask & options.layerMask) === 0) return false;
    if (options?.ignoreTags?.length) {
      const data = object.userData as { tag?: string; tags?: string[] } | undefined;
      const tags = data?.tags ?? (data?.tag ? [data.tag] : []);
      if (tags.some((tag) => options.ignoreTags!.includes(tag))) return false;
    }
    return true;
  }

  sweepSphere(
    origin: Vector3Like,
    direction: Vector3Like,
    radius: number,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): SphereSweepHit | null {
    const dir = toVector3(direction);
    if (dir.lengthSq() < 1e-12 || maxDistance <= 0) return null;
    dir.normalize();
    if (!Number.isFinite(radius) || radius <= 0) {
      const hit = this.raycast(origin, toVector3Like(dir), maxDistance, options);
      return hit ? { distance: hit.distance, point: hit.point, normal: hit.normal } : null;
    }
    const axisUp = Math.abs(dir.dot(UP)) > 0.99 ? FALLBACK_UP : UP;
    const right = new Vector3().crossVectors(axisUp, dir).normalize();
    const up = new Vector3().crossVectors(dir, right).normalize();
    const offsets = [
      new Vector3(),
      right.clone().multiplyScalar(radius),
      right.clone().multiplyScalar(-radius),
      up.clone().multiplyScalar(radius),
      up.clone().multiplyScalar(-radius),
    ];
    let nearest: SphereSweepHit | null = null;
    for (const offset of offsets) {
      const start = toVector3(origin).add(offset);
      const hit = this.raycast(toVector3Like(start), toVector3Like(dir), maxDistance, options);
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        nearest = { distance: hit.distance, point: hit.point, normal: hit.normal };
      }
    }
    return nearest;
  }

  private _isCandidate(object: Object3D): boolean {
    if (this._predicate && !this._predicate(object)) return false;
    let current: Object3D | null = object;
    while (current) {
      if (this._excluded.has(current)) return false;
      if (!current.visible) return false;
      current = current.parent;
    }
    return true;
  }

  private _toHit(hit: Intersection): RaycastHit {
    const normal = hit.face?.normal
      ? this._scratchNormal.copy(hit.face.normal).applyMatrix3(
          this._normalMatrix.getNormalMatrix(hit.object.matrixWorld),
        ).normalize()
      : this._scratchNormal.set(0, 1, 0);

    return {
      distance: hit.distance,
      point: toVector3Like(hit.point),
      normal: toVector3Like(normal),
    };
  }
}
