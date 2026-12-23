/**
 * Camera debug panel: dev-only, tree-shaken in production.
 * Provides comprehensive Tweakpane UI for all subsystem parameters.
 */

export { DebugPanelCamera } from './DebugPanelCamera';
export type { CameraDebugPanel } from './DebugPanelCamera';
export { DebugPanelStats } from './DebugPanelStats';
export type { DebugPanelStatsDeps } from './DebugPanelStats';
export { PhotoMode, PHOTO_VIEWS } from './PhotoMode';
export { CinematicSequenceEditor } from './CinematicSequenceEditor';
export { SplinePathGizmo } from './SplinePathGizmo';
export type { SplinePathGizmoOptions } from './SplinePathGizmo';
export type { CinematicSequenceEditorOptions } from './CinematicSequenceEditor';
export type {
  PhotoModeDeps,
  PhotoEnterOptions,
  PhotoFrameOptions,
  PhotoPose,
  PhotoTarget,
  PhotoView,
  Vec3Like,
} from './PhotoMode';
export type { InputManager, InputState } from '../../core/InputManager';
