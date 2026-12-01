// Not type-checked: tsconfig.json excludes this file. The sketch leaves its parameters untyped and
// uses names it does not import (RaycastHit, MeshReference), which strict mode rejects. The typed
// contract is ICameraSceneQuery in src/engine/camera/core/types.ts.
// #region snippet
interface ICameraSceneQuery {
  raycast(origin, direction, maxDistance): RaycastHit | null;
  raycastCone(origin, direction, maxDistance, coneAngle, rayCount): RaycastHit[];
  findMeshesOnRay(origin, target, sweepRadius): MeshReference[];
  hasLineOfSight(from, to): boolean;
  ceilingCheck(origin, maxHeight): number | null;
}
// #endregion snippet
