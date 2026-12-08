// Only the `snippet` region appears in the guide. The declarations stand in for the scene, the
// camera, the avatar, the input and the world point of a hit that the page provides.
import type { AbstractMesh, ArcRotateCamera, Scene } from '@babylonjs/core';
import { BabylonCameraSystem, type ICameraInputManager } from 'camera-lab/babylon';
import { KickPlugin, RhythmPlugin, type Vector3Like } from 'camera-lab/core';

declare const scene: Scene;
declare const camera: ArcRotateCamera;
declare const player: AbstractMesh;
declare const input: ICameraInputManager;
declare const hitPoint: Vector3Like;

// #region snippet
const system = new BabylonCameraSystem(scene, camera, player, input);

// Both plugins read the motion scale every frame, so setting it to 0 turns them off.
const kick = new KickPlugin({ getMotionScale: () => system.motionScale });
const rhythm = new RhythmPlugin({ getMotionScale: () => system.motionScale });
system.addPlugin(kick);
system.addPlugin(rhythm);

// A 12 degree turn away from the hit, held for 0.4 seconds.
kick.kick({ strengthDeg: 12, durationSeconds: 0.4, source: hitPoint });

// Low health: a slower heartbeat and breathing with a clear amplitude.
rhythm.setRhythm('breath', { rateHz: 0.5, amplitude: 0.08 });
rhythm.setRhythm('heartbeat', { rateHz: 1.6, amplitude: 0.06 });
// #endregion snippet

export { system, kick, rhythm };
