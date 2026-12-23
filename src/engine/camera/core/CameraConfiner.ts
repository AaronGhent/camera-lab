import type { Vector3Like } from './types';

/** Confines a camera position to a permitted region. */
export interface CameraConfiner {
  confine(position: Vector3Like): Vector3Like;
}

/** Clamp the camera inside an axis-aligned box. */
export class BoxConfiner implements CameraConfiner {
  constructor(
    readonly min: Vector3Like,
    readonly max: Vector3Like,
  ) {}

  confine(position: Vector3Like): Vector3Like {
    return {
      x: Math.min(this.max.x, Math.max(this.min.x, position.x)),
      y: Math.min(this.max.y, Math.max(this.min.y, position.y)),
      z: Math.min(this.max.z, Math.max(this.min.z, position.z)),
    };
  }
}

/** Clamp the camera inside a sphere. */
export class SphereConfiner implements CameraConfiner {
  constructor(
    readonly center: Vector3Like,
    readonly radius: number,
  ) {}

  confine(position: Vector3Like): Vector3Like {
    const dx = position.x - this.center.x;
    const dy = position.y - this.center.y;
    const dz = position.z - this.center.z;
    const distance = Math.hypot(dx, dy, dz);
    if (!Number.isFinite(this.radius) || this.radius <= 0 || distance <= this.radius) {
      return { x: position.x, y: position.y, z: position.z };
    }
    const scale = this.radius / distance;
    return {
      x: this.center.x + dx * scale,
      y: this.center.y + dy * scale,
      z: this.center.z + dz * scale,
    };
  }
}

/** Clamp the camera between a floor and a ceiling height. */
export class VerticalBandConfiner implements CameraConfiner {
  constructor(
    readonly minY: number,
    readonly maxY: number,
  ) {}

  confine(position: Vector3Like): Vector3Like {
    return {
      x: position.x,
      y: Math.min(this.maxY, Math.max(this.minY, position.y)),
      z: position.z,
    };
  }
}

/** Apply several confiners in order. */
export class CompositeConfiner implements CameraConfiner {
  private readonly _confiers: CameraConfiner[];

  constructor(confiers: CameraConfiner[]) {
    this._confiers = [...confiers];
  }

  confine(position: Vector3Like): Vector3Like {
    let current = { x: position.x, y: position.y, z: position.z };
    for (const confiner of this._confiers) {
      current = confiner.confine(current);
    }
    return current;
  }
}
