# Occlusion and focus

Occlusion and prop fading are optional. They use an `ICameraSceneQuery` so the runtime stays engine-agnostic.

```ts
interface ICameraSceneQuery {
  raycast(origin, direction, maxDistance): RaycastHit | null;
  raycastCone(origin, direction, maxDistance, coneAngle, rayCount): RaycastHit[];
  findMeshesOnRay(origin, target, sweepRadius): MeshReference[];
  hasLineOfSight(from, to): boolean;
  ceilingCheck(origin, maxHeight): number | null;
}
```

Pass a query to the camera system:

```ts
const query = new ThreeSceneQuery(scene, { excludedObjects: [player] });
const system = new ThreeCameraSystem(camera, player, input, { sceneQuery: query });
```

Exclude the follow transform. Otherwise the ray starts inside the avatar and the camera pulls in to the character’s shoulder.

## Occlusion

`QueryOcclusionResolver` pulls the camera toward the pivot when the orbit position is blocked, with optional feeler rays for predictive avoidance. It reads `profile.collision`:

- `cameraCollisionRadius` keeps the lens off the surface.
- `minDistanceFromPivot` prevents the lens from entering the avatar.
- `feelerPairs` and `feelerYawOffset` control predictive rays.
- `collisionCompressionSpeed` and `collisionRecoverySpeed` control smoothing.

Babylon ships `BabylonOcclusionResolver` and `BabylonQueryOcclusionResolver`, the query-based resolver for Babylon vectors. three.js and PlayCanvas use the core `QueryOcclusionResolver`.

## Prop fading

`QueryDitheringSystem` fades meshes that cross the camera-to-pivot segment. A `MeshReference` supplies `getOpacity`, `setOpacity`, `id` and `isNonDitherable`:

- three.js changes material opacity and restores the original `transparent` flag.
- PlayCanvas changes `StandardMaterial.opacity`, enables `BLEND_NORMAL` and disables depth write while faded, then restores both.
- Meshes tagged `nonDitherable` are skipped.

Raycasts run every fourth frame; opacity eases every frame toward `ditherMinOpacity`. `sweepRadius` widens the segment so off-axis props fade too.

## Focus lock

A focus target wraps an engine object:

```ts
system.tryLockOn([new ThreeFocusTarget(prop)]);
system.releaseLock();
```

The target must provide `getPosition()` and `isValid()`. While locked, the camera frames the target, manual input releases the lock, and line of sight is checked through the scene query. Focused objects are not faded; the dithering system restores them.

## Cache invalidation

Both bundled queries cache their mesh candidates for 100 ms. Call `invalidate()` after adding or removing scene objects when the cache would be stale:

```ts
scene.add(newProp);
query.invalidate();
```
