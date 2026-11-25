/**
 * Babylon.js adapter layer for the camera system.
 * Implements engine-specific scene queries, material manipulation,
 * and the orchestrator that wires core subsystems to ArcRotateCamera.
 */

// Re-export core types for convenience when importing from babylonjs layer.
// Adapters will be added here as they are implemented in later tasks.
export type { ICameraSceneQuery, MeshReference, RaycastHit } from '../core/types';

// Babylon.js adapters
export { BabylonOcclusionResolver } from './BabylonOcclusionResolver';
export type { IOcclusionResolver } from './BabylonOcclusionResolver';

export { QueryOcclusionResolver } from './QueryOcclusionResolver';

export { BabylonSceneQuery, BabylonMeshReference, BabylonFocusTarget } from './BabylonSceneQuery';
export type { BabylonSceneQueryOptions } from './BabylonSceneQuery';

export { BabylonDitheringSystem } from './BabylonDitheringSystem';
export type { IDitheringSystem as IBabylonDitheringSystem } from './BabylonDitheringSystem';

// Orchestrator
export { BabylonCameraSystem } from './BabylonCameraSystem';
export type { ICameraSystem, ICameraInputManager } from './BabylonCameraSystem';
