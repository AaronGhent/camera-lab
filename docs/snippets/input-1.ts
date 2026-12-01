// Only the `snippet` region appears in the guide. The export after the region makes this file a
// module and counts as a use of the interface for noUnusedLocals.
// #region snippet
interface CameraRigInput {
  getMouseDeltaX(): number; // degrees for this frame
  getMouseDeltaY(): number; // degrees for this frame
  isAiming(): boolean;
}
// #endregion snippet

export type { CameraRigInput };
