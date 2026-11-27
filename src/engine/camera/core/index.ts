/**
 * Core camera system — engine-agnostic.
 * No @babylonjs/core imports allowed in this directory.
 */
export * from './types';
export * from './SettingsProfile';
export * from './TransitionEngine';
export * from './ProfileStack';
export * from './FramingController';
export * from './RotationFollow';
export * from './AnticipationController';
export * from './EffectsController';
export * from './FocusSystem';
export * from './SplineController';
export * from './FirstPersonController';
export * from './CameraAnimationSystem';
export * from './CameraRegistry';
export * from './CameraRig';
export { QueryOcclusionResolver, QueryOcclusionResolver as EngineOcclusionResolver } from './QueryOcclusionResolver';
export * from './QueryDitheringSystem';
