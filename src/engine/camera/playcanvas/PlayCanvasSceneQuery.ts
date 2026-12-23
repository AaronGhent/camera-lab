/**
 * PlayCanvas adapters for the engine-agnostic camera runtime.
 */

import { BLEND_NORMAL, BoundingBox, Entity, Ray, Vec3 } from 'playcanvas';
import type { Material, MeshInstance, RenderComponent } from 'playcanvas';
import type {
  CameraQueryOptions,
  FocusTarget,
  ICameraSceneQuery,
  MeshReference,
  RaycastHit,
  SphereSweepHit,
  Vector3Like,
} from '../core/types';

/** Options for {@link PlayCanvasSceneQuery}. */
export interface PlayCanvasSceneQueryOptions {
  /** Entities every query ignores. Include the follow entity, or rays start inside the avatar. */
  excludedEntities?: Entity[];
  /** Extra filter. Return `false` to ignore an entity. */
  pickPredicate?: (entity: Entity) => boolean;
}

const toVec3 = (value: Vector3Like): Vec3 => new Vec3(value.x, value.y, value.z);
const toVector3Like = (value: Vec3): Vector3Like => ({
  x: value.x,
  y: value.y,
  z: value.z,
});

const distanceBetween = (a: Vec3, b: Vec3): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

const originalBlend = new WeakMap<Material, { blendType: number; depthWrite: boolean }>();

export class PlayCanvasMeshReference implements MeshReference {
  constructor(readonly instance: MeshInstance) {}

  get id(): string {
    const node = this.instance.node as Entity | null;
    return `${node?.guid ?? 'mesh'}:${this.instance.mesh?.id ?? 0}`;
  }

  getOpacity(): number {
    const material = this.instance.material as { opacity?: number } | null;
    return typeof material?.opacity === 'number' ? material.opacity : 1;
  }

  setOpacity(value: number): void {
    const material = this.instance.material as (Material & { opacity?: number }) | null;
    if (!material || typeof material.opacity !== 'number') return;
    const opacity = Math.max(0, Math.min(1, value));
    let original = originalBlend.get(material);
    if (!original) {
      original = { blendType: material.blendType, depthWrite: material.depthWrite };
      originalBlend.set(material, original);
    }
    material.opacity = opacity;
    material.blendType = opacity < 1 ? BLEND_NORMAL : original.blendType;
    material.depthWrite = opacity < 1 ? false : original.depthWrite;
    material.update?.();
  }

  get isNonDitherable(): boolean {
    const node = this.instance.node as Entity | null;
    return node?.tags?.has('nonDitherable') === true;
  }
}

export class PlayCanvasFocusTarget implements FocusTarget {
  constructor(readonly entity: Entity) {}

  get id(): string {
    return this.entity.guid;
  }

  getPosition(): Vector3Like {
    const translation = this.entity.getWorldTransform().getTranslation(new Vec3());
    return toVector3Like(translation);
  }

  isValid(): boolean {
    return this.entity.enabled;
  }
}

export class PlayCanvasSceneQuery implements ICameraSceneQuery {
  private readonly _root: Entity;
  private readonly _excluded: Set<Entity>;
  private readonly _predicate: ((entity: Entity) => boolean) | undefined;
  private readonly _point = new Vec3();
  private readonly _sweepBox = new BoundingBox();
  private _instanceCache: MeshInstance[] = [];
  private _instanceCacheTime = Number.NEGATIVE_INFINITY;

  constructor(root: Entity, options: PlayCanvasSceneQueryOptions = {}) {
    this._root = root;
    this._excluded = new Set(options.excludedEntities ?? []);
    this._predicate = options.pickPredicate;
  }

  /** Drop the cached mesh list after adding or removing entities. */
  invalidate(): void {
    this._instanceCache = [];
    this._instanceCacheTime = Number.NEGATIVE_INFINITY;
  }

  raycast(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): RaycastHit | null {
    const dir = toVec3(direction);
    const length = dir.length();
    if (length < 1e-6 || maxDistance <= 0) return null;
    dir.mulScalar(1 / length);

    const ray = new Ray(toVec3(origin), dir);
    let nearest: RaycastHit | null = null;

    for (const instance of this._instances()) {
      if (!this._isCandidate(instance, options)) continue;
      const aabb = instance.aabb;
      if (!aabb) continue;
      if (!aabb.intersectsRay(ray, this._point)) continue;
      const distance = distanceBetween(this._point, ray.origin);
      if (distance > maxDistance) continue;
      if (!nearest || distance < nearest.distance) {
        nearest = {
          distance,
          point: toVector3Like(this._point),
          normal: {
            x: -direction.x / length,
            y: -direction.y / length,
            z: -direction.z / length,
          },
        };
      }
    }
    return nearest;
  }

  raycastCone(
    origin: Vector3Like,
    direction: Vector3Like,
    maxDistance: number,
    coneAngle: number,
    rayCount: number,
    options?: CameraQueryOptions,
  ): RaycastHit[] {
    const dir = toVec3(direction);
    const length = dir.length();
    if (length < 1e-6 || maxDistance <= 0) return [];
    dir.normalize();

    const count = Math.max(0, Math.floor(rayCount));
    if (count === 0) return [];

    const up = Math.abs(dir.y) > 0.99 ? new Vec3(0, 0, 1) : Vec3.UP;
    const right = new Vec3().cross(up, dir);
    right.normalize();
    const localUp = new Vec3().cross(dir, right);
    localUp.normalize();

    const hits: RaycastHit[] = [];
    const halfAngle = Math.max(0, coneAngle);
    for (let i = 0; i < count; i += 1) {
      const theta = (Math.PI * 2 * i) / count;
      const feeler = new Vec3()
        .copy(dir)
        .mulScalar(Math.cos(halfAngle))
        .add(right.clone().mulScalar(Math.cos(theta) * Math.sin(halfAngle)))
        .add(localUp.clone().mulScalar(Math.sin(theta) * Math.sin(halfAngle)));
      feeler.normalize();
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
    const start = toVec3(origin);
    const end = toVec3(target);
    const direction = new Vec3().sub2(end, start);
    const distance = direction.length();
    if (distance < 1e-6) return [];
    direction.normalize();

    const ray = new Ray(start, direction);
    const meshes: MeshReference[] = [];
    const seen = new Set<string>();

    for (const instance of this._instances()) {
      if (!this._isCandidate(instance, options)) continue;
      const aabb = instance.aabb;
      if (!aabb) continue;
      const center = aabb.center;
      const extent = aabb.halfExtents;
      this._sweepBox.setMinMax(
        new Vec3(
          center.x - extent.x - sweepRadius,
          center.y - extent.y - sweepRadius,
          center.z - extent.z - sweepRadius,
        ),
        new Vec3(
          center.x + extent.x + sweepRadius,
          center.y + extent.y + sweepRadius,
          center.z + extent.z + sweepRadius,
        ),
      );
      if (!this._sweepBox.intersectsRay(ray, this._point)) continue;
      if (distanceBetween(this._point, start) > distance) continue;
      const reference = new PlayCanvasMeshReference(instance);
      if (seen.has(reference.id)) continue;
      seen.add(reference.id);
      meshes.push(reference);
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

  sweepSphere(
    origin: Vector3Like,
    direction: Vector3Like,
    radius: number,
    maxDistance: number,
    options?: CameraQueryOptions,
  ): SphereSweepHit | null {
    const dir = toVec3(direction);
    const length = dir.length();
    if (length < 1e-6 || maxDistance <= 0) return null;
    dir.mulScalar(1 / length);
    if (!Number.isFinite(radius) || radius <= 0) {
      const hit = this.raycast(origin, toVector3Like(dir), maxDistance, options);
      return hit ? { distance: hit.distance, point: hit.point, normal: hit.normal } : null;
    }
    const up = Math.abs(dir.y) > 0.99 ? new Vec3(0, 0, 1) : new Vec3(0, 1, 0);
    const right = new Vec3().cross(up, dir).normalize();
    const localUp = new Vec3().cross(dir, right).normalize();
    const offsets = [
      new Vec3(),
      right.clone().mulScalar(radius),
      right.clone().mulScalar(-radius),
      localUp.clone().mulScalar(radius),
      localUp.clone().mulScalar(-radius),
    ];
    let nearest: SphereSweepHit | null = null;
    for (const offset of offsets) {
      const start = toVec3(origin).add(offset);
      const hit = this.raycast(toVector3Like(start), toVector3Like(dir), maxDistance, options);
      if (hit && (!nearest || hit.distance < nearest.distance)) {
        nearest = { distance: hit.distance, point: hit.point, normal: hit.normal };
      }
    }
    return nearest;
  }

  private _instances(): MeshInstance[] {
    const now = performance.now();
    if (now - this._instanceCacheTime < 100) return this._instanceCache;

    const renders = this._root.findComponents('render') as RenderComponent[];
    const instances: MeshInstance[] = [];
    for (const render of renders) {
      for (const instance of render.meshInstances) instances.push(instance);
    }
    this._instanceCache = instances;
    this._instanceCacheTime = now;
    return instances;
  }

  private _isCandidate(instance: MeshInstance, options?: CameraQueryOptions): boolean {
    if (!instance.visible) return false;
    const node = instance.node as Entity | null;
    if (!node) return false;
    if (this._predicate && !this._predicate(node)) return false;
    let current: Entity | null = node;
    while (current) {
      if (this._excluded.has(current)) return false;
      if (!current.enabled) return false;
      if (options?.ignoreTags?.length) {
        const tags = current.tags as unknown as { has?: (tag: string) => boolean } | undefined;
        if (options.ignoreTags.some((tag) => tags?.has?.(tag))) return false;
      }
      current = current.parent as Entity | null;
    }
    return true;
  }
}
