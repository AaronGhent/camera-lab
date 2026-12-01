// Not type-checked: tsconfig.json excludes this file. The sketch leaves its parameters untyped and
// uses names it does not import, which strict mode rejects. The typed contract is CameraRigBackend
// in src/engine/camera/core/CameraRig.ts.
// #region snippet
interface CameraRigBackend {
  getFollowPosition(): Vector3Like;
  getFollowHeadingDeg(): number;
  setFollowVisible(visible: boolean): void;
  applyFrame(frame: CameraFrame): void;
  resolveOcclusion?(desired, pivot, profile, dt): Vector3Like;
  updateDithering?(camera, pivot, profile, dt): void;
  restoreDithering?(): void;
}
// #endregion snippet
