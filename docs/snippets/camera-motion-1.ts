// Only the `snippet` region appears in the guide. The declarations stand in for the scene, the
// camera, the avatar and the input that the page provides.
import type { AbstractMesh, ArcRotateCamera, Scene } from '@babylonjs/core';
import { BabylonCameraSystem, type ICameraInputManager } from 'camera-lab/babylon';
import { DEFAULT_PROFILES, type SettingsProfile } from 'camera-lab/core';

declare const scene: Scene;
declare const camera: ArcRotateCamera;
declare const player: AbstractMesh;
declare const input: ICameraInputManager;

// #region snippet
const system = new BabylonCameraSystem(scene, camera, player, input);

// A copy of the exploration profile with the mount on and less sway. Register it before pushing.
const handheld: SettingsProfile = structuredClone(DEFAULT_PROFILES.exploration);
handheld.bodyMount = { ...handheld.bodyMount, enabled: true, swayGain: 0.006 };
system.registerProfile('handheld', handheld);
system.pushProfile('handheld', 1, 0.5);

// Force the mount on for every profile, ease strain toward 0.4, and keep shake at full scale.
system.setBodyMountOverride(true);
system.setStrain(0.4);
system.setMotionScale(1);
// #endregion snippet

export { system };
