import { Vector3 } from '@babylonjs/core';
import type { SettingsProfile } from '../core/SettingsProfile';
import type { ICameraSceneQuery } from '../core/types';
import type { IOcclusionResolver } from './BabylonOcclusionResolver';

const DEG_TO_RAD = Math.PI / 180;

/**
 * Query-based occlusion resolver for Babylon vectors. It pulls the camera toward the pivot when
 * the requested position is blocked, using any {@link ICameraSceneQuery}. The three.js and
 * PlayCanvas adapters use the core `QueryOcclusionResolver` instead.
 */
export class BabylonQueryOcclusionResolver implements IOcclusionResolver {
  private readonly _query: ICameraSceneQuery;
  private readonly _scratchDirection = new Vector3();
  private readonly _scratchResult = new Vector3();
  private _currentDistance = -1;

  constructor(query: ICameraSceneQuery) {
    this._query = query;
  }

  resolve(
    followTarget: Vector3,
    desiredPosition: Vector3,
    profile: SettingsProfile,
    deltaTime: number,
  ): Vector3 {
    const collision = profile.collision;
    if (!collision.enableCameraCollision) {
      this._scratchResult.copyFrom(desiredPosition);
      return this._scratchResult;
    }

    desiredPosition.subtractToRef(followTarget, this._scratchDirection);
    const desiredDistance = this._scratchDirection.length();
    if (desiredDistance < 1e-6) {
      this._scratchResult.copyFrom(desiredPosition);
      return this._scratchResult;
    }
    this._scratchDirection.scaleInPlace(1 / desiredDistance);

    if (this._currentDistance < 0) this._currentDistance = desiredDistance;

    const origin = { x: followTarget.x, y: followTarget.y, z: followTarget.z };
    const direction = {
      x: this._scratchDirection.x,
      y: this._scratchDirection.y,
      z: this._scratchDirection.z,
    };

    const primary = this._query.raycast(origin, direction, desiredDistance);
    let targetDistance = desiredDistance;

    if (primary) {
      targetDistance = Math.max(
        primary.distance - collision.cameraCollisionRadius,
        collision.minDistanceFromPivot,
      );
      this._currentDistance = targetDistance;
    } else {
      let feelerDistance = desiredDistance;
      let feelerDetected = false;

      if (collision.enablePredictiveAvoidance && collision.feelerPairs > 0) {
        const rays = this._query.raycastCone(
          origin,
          direction,
          desiredDistance,
          collision.feelerYawOffset * DEG_TO_RAD,
          collision.feelerPairs * 2,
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

    this._scratchDirection.scaleToRef(this._currentDistance, this._scratchResult);
    this._scratchResult.addInPlace(followTarget);
    return this._scratchResult;
  }
}
