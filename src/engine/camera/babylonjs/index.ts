/**
 * Babylon.js adapter layer for the camera system.
 * Implements engine-specific scene queries, material manipulation,
 * and the orchestrator that wires core subsystems to ArcRotateCamera.
 */

// Re-export core types for convenience when importing from the babylonjs layer.
export type {
  CameraFrameState,
  CameraPipelinePlugin,
  ICameraSceneQuery,
  MeshReference,
  RaycastHit,
  ThirdPersonPivots,
} from '../core/types';
export { UNDERWATER_CAMERA_MARGIN, waterCameraCeiling } from '../core/WaterClearance';
export { WaterClearancePlugin } from '../core/WaterClearancePlugin';
export type { WaterClearancePluginOptions } from '../core/WaterClearancePlugin';

// Babylon.js adapters
export { BabylonOcclusionResolver } from './BabylonOcclusionResolver';
export type { IOcclusionResolver } from './BabylonOcclusionResolver';

export { BabylonQueryOcclusionResolver } from './BabylonQueryOcclusionResolver';

export { BabylonSceneQuery, BabylonMeshReference, BabylonFocusTarget } from './BabylonSceneQuery';
export type { BabylonSceneQueryOptions } from './BabylonSceneQuery';

export { BabylonDitheringSystem } from './BabylonDitheringSystem';
/** Babylon-specific dithering system contract. */
export type { IDitheringSystem as IBabylonDitheringSystem } from './BabylonDitheringSystem';

// Orchestrator
export { BabylonCameraSystem } from './BabylonCameraSystem';
export { BabylonXRRuntime } from './BabylonXRRuntime';
export type { ICameraSystem, ICameraInputManager } from './BabylonCameraSystem';
