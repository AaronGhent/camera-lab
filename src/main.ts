import { ArcRotateCamera, Engine, PointerEventTypes, Scene, Vector3 } from '@babylonjs/core';
import {
  BabylonCameraSystem,
} from './engine/camera/babylonjs/BabylonCameraSystem';
import {
  BabylonFocusTarget,
  BabylonSceneQuery,
} from './engine/camera/babylonjs/BabylonSceneQuery';
import { QueryOcclusionResolver } from './engine/camera/babylonjs/QueryOcclusionResolver';
import { CameraMode } from './engine/camera/core/types';
import { createDemoWorld } from './demo-world';
import { LabInputManager } from './lab-input';

type ModeName = 'third' | 'first' | 'iso' | 'cinematic';
type PresetName = 'close' | 'medium' | 'far';

const CYCLE_STEPS = ['close', 'medium', 'far', 'first-person', 'isometric', 'cinematic'] as const;

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
if (!canvas) throw new Error('Missing #scene canvas');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const engine = new Engine(canvas, true, { stencil: true, antialias: true }, true);
const scene = new Scene(engine);
scene.clearColor.set(0.043, 0.051, 0.059, 1);

const camera = new ArcRotateCamera('lab-camera', 0, Math.PI / 3, 11, new Vector3(0, 2.4, 0), scene);
camera.minZ = 0.05;
camera.fov = (55 * Math.PI) / 180;
scene.activeCamera = camera;

const world = createDemoWorld(scene);
const input = new LabInputManager(canvas);
const sceneQuery = new BabylonSceneQuery(scene, { excludedMeshes: [world.playerRoot] });
const occlusion = new QueryOcclusionResolver(sceneQuery);

const cameraSystem = new BabylonCameraSystem(
  scene,
  camera,
  world.playerRoot,
  input,
  {
    excludedMeshes: [world.playerRoot],
    getGroundHeight: world.groundHeight,
    sceneQuery,
    occlusionResolver: occlusion,
  },
);

let autoRotate = false;
let lastUrlWrite = 0;
let smoothedFps = 60;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

function stepTo(step: (typeof CYCLE_STEPS)[number]): void {
  for (let i = 0; i <= CYCLE_STEPS.length; i += 1) {
    if (cameraSystem.cycleStep === step) return;
    cameraSystem.cycleThirdPerson();
  }
}

function setMode(mode: ModeName): void {
  switch (mode) {
    case 'third':
      stepTo('medium');
      break;
    case 'first':
      stepTo('first-person');
      break;
    case 'iso':
      stepTo('isometric');
      break;
    case 'cinematic':
      stepTo('cinematic');
      break;
  }
  updateUrl(true);
}

function setPreset(preset: PresetName): void {
  cameraSystem.setThirdPersonPreset(preset);
  updateUrl(true);
}

function focusNearest(): void {
  const player = world.playerRoot.getAbsolutePosition();
  const targets = [...world.focusTargets]
    .sort((a, b) => {
      const da = Vector3.DistanceSquared(a.getAbsolutePosition(), player);
      const db = Vector3.DistanceSquared(b.getAbsolutePosition(), player);
      return da - db;
    })
    .map((mesh) => new BabylonFocusTarget(mesh));
  if (cameraSystem.tryLockOn(targets)) updateUrl(true);
}

function releaseFocus(): void {
  cameraSystem.releaseLock();
  updateUrl(true);
}

function shake(): void {
  cameraSystem.addShake({
    amplitude: 0.42,
    frequency: 22,
    decayRate: 4.5,
    duration: 0.7,
    axisMask: { x: true, y: true, z: false },
  });
}

function reset(): void {
  world.playerRoot.position.set(0, 0, 0);
  world.playerRoot.rotation.y = 0;
  cameraSystem.releaseLock();
  cameraSystem.setRotation(0, 12, reducedMotion ? 0 : 0.35);
  stepTo('medium');
  updateUrl(true);
}

function updatePlayer(dt: number): void {
  const state = input.state;
  const az = (cameraSystem.getDebugState().azimuthDeg * Math.PI) / 180;

  let moveX = 0;
  let moveZ = 0;
  if (state.forward) {
    moveX -= Math.sin(az);
    moveZ -= Math.cos(az);
  }
  if (state.back) {
    moveX += Math.sin(az);
    moveZ += Math.cos(az);
  }
  if (state.right) {
    moveX -= Math.cos(az);
    moveZ += Math.sin(az);
  }
  if (state.left) {
    moveX += Math.cos(az);
    moveZ -= Math.sin(az);
  }

  const length = Math.hypot(moveX, moveZ);
  if (length > 0) {
    moveX /= length;
    moveZ /= length;
    const speed = state.sprint ? 9 : 4.5;
    world.playerRoot.position.x += moveX * speed * dt;
    world.playerRoot.position.z += moveZ * speed * dt;
    world.playerRoot.rotation.y = Math.atan2(moveX, moveZ);
  }

  world.playerRoot.position.x = clamp(world.playerRoot.position.x, -34, 34);
  world.playerRoot.position.z = clamp(world.playerRoot.position.z, -34, 34);
}

function updateUrl(force = false): void {
  const now = performance.now();
  if (!force && now - lastUrlWrite < 250) return;
  lastUrlWrite = now;

  const state = cameraSystem.getDebugState();
  const params = new URLSearchParams(window.location.search);
  params.set('mode', modeParam(state.mode));
  params.set('az', state.azimuthDeg.toFixed(2));
  params.set('el', state.elevationDeg.toFixed(2));
  params.set('px', world.playerRoot.position.x.toFixed(2));
  params.set('pz', world.playerRoot.position.z.toFixed(2));
  window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
}

function modeParam(mode: string): ModeName {
  if (mode === CameraMode.FirstPerson) return 'first';
  if (mode === CameraMode.Isometric) return 'iso';
  if (mode === CameraMode.Cinematic) return 'cinematic';
  return 'third';
}

function applyUrl(): void {
  const params = new URLSearchParams(window.location.search);
  const px = Number(params.get('px'));
  const pz = Number(params.get('pz'));
  if (params.has('px') && params.has('pz') && Number.isFinite(px) && Number.isFinite(pz)) {
    world.playerRoot.position.set(clamp(px, -34, 34), 0, clamp(pz, -34, 34));
  }

  const az = Number(params.get('az'));
  const el = Number(params.get('el'));
  if (params.has('az') && params.has('el') && Number.isFinite(az) && Number.isFinite(el)) {
    cameraSystem.setRotation(az, el, 0);
  }

  const mode = params.get('mode');
  if (mode === 'first' || mode === 'iso' || mode === 'cinematic' || mode === 'third') {
    setMode(mode);
  }
}

const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')];
const presetButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-preset]')];
const cycleButton = document.querySelector<HTMLButtonElement>('#cycle');
const focusButton = document.querySelector<HTMLButtonElement>('#focus');
const releaseFocusButton = document.querySelector<HTMLButtonElement>('#release-focus');
const shakeButton = document.querySelector<HTMLButtonElement>('#shake');
const resetButton = document.querySelector<HTMLButtonElement>('#reset');
const autoRotateInput = document.querySelector<HTMLInputElement>('#auto-rotate');
const aimInput = document.querySelector<HTMLInputElement>('#aim');
const statusOutput = document.querySelector<HTMLOutputElement>('#status');

for (const button of modeButtons) {
  button.addEventListener('click', () => setMode(button.dataset.mode as ModeName));
}
for (const button of presetButtons) {
  button.addEventListener('click', () => setPreset(button.dataset.preset as PresetName));
}
cycleButton?.addEventListener('click', () => {
  cameraSystem.cycleThirdPerson();
  updateUrl(true);
});
focusButton?.addEventListener('click', focusNearest);
releaseFocusButton?.addEventListener('click', releaseFocus);
shakeButton?.addEventListener('click', shake);
resetButton?.addEventListener('click', reset);

if (autoRotateInput) {
  autoRotateInput.checked = false;
  autoRotateInput.disabled = reducedMotion;
  autoRotateInput.addEventListener('change', () => {
    autoRotate = autoRotateInput.checked && !reducedMotion;
  });
}

aimInput?.addEventListener('change', () => input.setAiming(aimInput.checked));

scene.onPointerObservable.add((info) => {
  if (info.type !== PointerEventTypes.POINTERDOUBLETAP) return;
  const pick = scene.pick(scene.pointerX, scene.pointerY);
  if (!pick?.pickedMesh || pick.pickedMesh === world.playerRoot) return;
  cameraSystem.tryLockOn([new BabylonFocusTarget(pick.pickedMesh)]);
  updateUrl(true);
});

function updateHud(dt: number): void {
  const state = cameraSystem.getDebugState();
  if (dt > 0) smoothedFps += (1 / dt - smoothedFps) * 0.08;

  for (const button of modeButtons) {
    const mode = button.dataset.mode;
    const pressed =
      (mode === 'third' && state.mode === CameraMode.ThirdPerson) ||
      (mode === 'first' && state.mode === CameraMode.FirstPerson) ||
      (mode === 'iso' && state.mode === CameraMode.Isometric) ||
      (mode === 'cinematic' && state.mode === CameraMode.Cinematic);
    button.setAttribute('aria-pressed', String(pressed));
  }

  for (const button of presetButtons) {
    button.setAttribute('aria-pressed', String(state.cycleStep === button.dataset.preset));
  }

  if (focusButton) focusButton.setAttribute('aria-pressed', String(state.focusTargetId !== null));
  if (statusOutput) {
    statusOutput.textContent =
      `${state.mode} · ${state.cycleStep} · az ${state.azimuthDeg.toFixed(0)}° · ` +
      `el ${state.elevationDeg.toFixed(0)}° · d ${state.distance.toFixed(1)} · ` +
      `fov ${state.fovDeg.toFixed(0)}° · ${smoothedFps.toFixed(0)} fps`;
  }
}

scene.onBeforeRenderObservable.add(() => {
  const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
  if (autoRotate && !reducedMotion && cameraSystem.activeMode !== CameraMode.Cinematic) {
    input.addYaw(dt * 18);
  }
  updatePlayer(dt);
  cameraSystem.update(dt);
  updateHud(dt);
  updateUrl();
});

window.addEventListener('resize', () => engine.resize());

interface CameraLabApi {
  isReady: true;
  getState(): ReturnType<BabylonCameraSystem['getDebugState']>;
  setMode(mode: ModeName): void;
  setPreset(preset: PresetName): void;
  focusNearest(): void;
  releaseFocus(): void;
  shake(): void;
  reset(): void;
  setAutoRotate(enabled: boolean): void;
}

declare global {
  interface Window {
    __cameraLab?: CameraLabApi;
  }
}

window.__cameraLab = {
  isReady: true,
  getState: () => cameraSystem.getDebugState(),
  setMode,
  setPreset,
  focusNearest,
  releaseFocus,
  shake,
  reset,
  setAutoRotate: (enabled: boolean) => {
    autoRotate = enabled && !reducedMotion;
    if (autoRotateInput) autoRotateInput.checked = autoRotate;
  },
};

applyUrl();
engine.runRenderLoop(() => scene.render());
