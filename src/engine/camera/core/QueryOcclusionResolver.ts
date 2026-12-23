/**
 * Engine-agnostic occlusion resolver.
 *
 * Pulls the camera toward its pivot when the requested orbit position is
 * blocked. Works against {@link ICameraSceneQuery}, so any adapter that
 * implements raycasts gets predictive collision avoidance for free.
 */

import type { SettingsProfile } from './SettingsProfile';
import type { ICameraSceneQuery, Vector3Like } from './types';

const DEG_TO_RAD = Math.PI / 180;

const direction = { x: 0, y: 0, z: 0 };
const result = { x: 0, y: 0, z: 0 };

/**
 * Pulls the camera toward its pivot when the requested orbit position is blocked, using any
 * {@link ICameraSceneQuery}. The three.js and PlayCanvas adapters use it. Babylon has its own
 * `BabylonQueryOcclusionResolver`, which works on Babylon vectors.
 */
export class QueryOcclusionResolver {
  private _currentDistance = -1;
  private readonly _updateInterval: number;
  private _timeSinceQuery = 0;
  private _hasQuery = false;

  constructor(
    private readonly _query: ICameraSceneQuery,
    options: { updateHz?: number } = {},
  ) {
    const hz = options.updateHz;
    this._updateInterval =
      typeof hz === 'number' && Number.isFinite(hz) && hz > 0 ? 1 / hz : 0;
  }

  resolve(
    followTarget: Vector3Like,
    desiredPosition: Vector3Like,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3Like {
    const collision = profile.collision;
    if (!collision.enableCameraCollision) {
      result.x = desiredPosition.x;
      result.y = desiredPosition.y;
      result.z = desiredPosition.z;
      return result;
    }

    direction.x = desiredPosition.x - followTarget.x;
    direction.y = desiredPosition.y - followTarget.y;
    direction.z = desiredPosition.z - followTarget.z;
    const desiredDistance = Math.hypot(direction.x, direction.y, direction.z);
    if (desiredDistance < 1e-6) {
      result.x = desiredPosition.x;
      result.y = desiredPosition.y;
      result.z = desiredPosition.z;
      return result;
    }
    direction.x /= desiredDistance;
    direction.y /= desiredDistance;
    direction.z /= desiredDistance;

    if (this._currentDistance < 0) this._currentDistance = desiredDistance;
    this._timeSinceQuery += Math.max(0, Number.isFinite(deltaTime) ? deltaTime : 0);
    if (
      this._updateInterval > 0 &&
      this._hasQuery &&
      this._timeSinceQuery < this._updateInterval
    ) {
      const distance = Math.max(
        collision.minDistanceFromPivot,
        Math.min(desiredDistance, this._currentDistance),
      );
      result.x = followTarget.x + direction.x * distance;
      result.y = followTarget.y + direction.y * distance;
      result.z = followTarget.z + direction.z * distance;
      return result;
    }
    this._timeSinceQuery = 0;
    this._hasQuery = true;

    const queryOptions = { ignoreTags: collision.ignoreCollisionTags };
    let primaryDistance: number | null = null;
    if (this._query.sweepSphere) {
      const sweep = this._query.sweepSphere(
        followTarget,
        direction,
        collision.cameraCollisionRadius,
        desiredDistance,
        queryOptions,
      );
      if (sweep) primaryDistance = sweep.distance;
    } else {
      const primary = this._query.raycast(
        followTarget,
        direction,
        desiredDistance,
        queryOptions,
      );
      if (primary) primaryDistance = primary.distance - collision.cameraCollisionRadius;
    }
    let targetDistance = desiredDistance;

    if (primaryDistance !== null) {
      targetDistance = Math.max(primaryDistance, collision.minDistanceFromPivot);
      this._currentDistance = targetDistance;
    } else {
      let feelerDistance = desiredDistance;
      let feelerDetected = false;

      if (collision.enablePredictiveAvoidance && collision.feelerPairs > 0) {
        const rays = this._query.raycastCone(
          followTarget,
          direction,
          desiredDistance,
          collision.feelerYawOffset * DEG_TO_RAD,
          collision.feelerPairs * 2,
          queryOptions,
        );
        for (const hit of rays) {
          const distance = hit.distance - collision.feelerProbeRadius;
          if (distance < feelerDistance) {
            feelerDistance = distance;
            feelerDetected = true;
          }
        }
      }

      if (feelerDetected) {
        targetDistance = Math.max(feelerDistance, collision.minDistanceFromPivot);
        const factor = 1 - Math.exp(-collision.collisionCompressionSpeed * deltaTime);
        this._currentDistance += (targetDistance - this._currentDistance) * factor;
      } else {
        const factor = 1 - Math.exp(-collision.collisionRecoverySpeed * deltaTime);
        this._currentDistance += (targetDistance - this._currentDistance) * factor;
      }
    }

    this._currentDistance = Math.max(this._currentDistance, collision.minDistanceFromPivot);
    this._currentDistance = Math.min(this._currentDistance, desiredDistance);

    result.x = followTarget.x + direction.x * this._currentDistance;
    result.y = followTarget.y + direction.y * this._currentDistance;
    result.z = followTarget.z + direction.z * this._currentDistance;
    return result;
  }
}
