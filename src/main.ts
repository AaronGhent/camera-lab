import { ArcRotateCamera, Engine, PointerEventTypes, Scene, Vector3 } from '@babylonjs/core';
import {
  BabylonCameraSystem,
} from './engine/camera/babylonjs/BabylonCameraSystem';
import {
  BabylonFocusTarget,
  BabylonSceneQuery,
} from './engine/camera/babylonjs/BabylonSceneQuery';
import { BabylonQueryOcclusionResolver } from './engine/camera/babylonjs/BabylonQueryOcclusionResolver';
import { CameraMode } from './engine/camera/core/types';
import { DebugPanelStats } from './engine/camera/debug/DebugPanelStats';
import { DebugPanelCamera } from './engine/camera/debug/DebugPanelCamera';
import { KickPlugin } from './engine/camera/core/KickPlugin';
import { RhythmPlugin } from './engine/camera/core/RhythmPlugin';
import { Pane } from 'tweakpane';
import { createDemoWorld } from './demo-world';
import { mountDocsDrawer } from './docs';
import { CharacterController, cameraRelativeDirection } from './engine/player/CharacterController';
import { LabInputManager } from './lab-input';

type ModeName = 'third' | 'first' | 'iso' | 'cinematic';
type PresetName = 'close' | 'medium' | 'far';

const CYCLE_STEPS = ['close', 'medium', 'far', 'first-person', 'isometric', 'cinematic'] as const;

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
if (!canvas) throw new Error('Missing #scene canvas');

const loadingOverlay = document.querySelector<HTMLElement>('#loading');

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const engine = new Engine(canvas, true, { stencil: true, antialias: true }, true);
const scene = new Scene(engine);
scene.clearColor.set(0.043, 0.051, 0.059, 1);

const camera = new ArcRotateCamera('lab-camera', 0, Math.PI / 3, 11, new Vector3(0, 2.4, 0), scene);
camera.minZ = 0.05;
camera.fov = (55 * Math.PI) / 180;
scene.activeCamera = camera;

const world = await createDemoWorld(scene);
const input = new LabInputManager(canvas);
const controller = new CharacterController();
const playerMeshes = [world.playerRoot, ...world.avatar.meshes];
const sceneQuery = new BabylonSceneQuery(scene, { excludedMeshes: playerMeshes });
const occlusionQuery = new BabylonSceneQuery(scene, {
  excludedMeshes: playerMeshes,
  pickPredicate: (mesh) => mesh.metadata?.nonDitherable === true,
});
const occlusion = new BabylonQueryOcclusionResolver(occlusionQuery);

const cameraSystem = new BabylonCameraSystem(
  scene,
  camera,
  world.playerRoot,
  input,
  {
    excludedMeshes: playerMeshes,
    getGroundHeight: world.groundHeight,
    sceneQuery,
    occlusionResolver: occlusion,
  },
);
// Same gate as auto-rotate: reduced motion turns the body mount and the kick and rhythm plugins off.
cameraSystem.setMotionScale(reducedMotion ? 0 : 1);
// The kick and rhythm plugins read the same motion scale as the body mount.
cameraSystem.addPlugin(new KickPlugin({ getMotionScale: () => cameraSystem.motionScale }));
cameraSystem.addPlugin(new RhythmPlugin({ getMotionScale: () => cameraSystem.motionScale }));

const statsContainer = document.querySelector<HTMLElement>('#stats');
const statsPanel = statsContainer
  ? new DebugPanelStats({
      scene,
      container: statsContainer,
      getFps: () => engine.getFps(),
      getFrameMs: () => engine.performanceMonitor.averageFrameTime,
      getPlayerSpeed: () => controller.state.speed,
      getCameraDistance: () => cameraSystem.getDebugState().distance,
    })
  : null;

const docs = mountDocsDrawer();

let autoRotate = false;
let dialogueActive = false;
let lastUrlWrite = 0;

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

function dialoguePose(): {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
  fovDeg: number;
} {
  const player = controller.state;
  const npc = world.npc.root.position;
  const dx = npc.x - player.x;
  const dz = npc.z - player.z;
  const length = Math.hypot(dx, dz) || 1;
  const forwardX = dx / length;
  const forwardZ = dz / length;
  const rightX = forwardZ;
  const rightZ = -forwardX;
  const shoulder = 2;
  const back = 3.6;

  return {
    position: {
      x: player.x - forwardX * back + rightX * shoulder,
      y: player.y + 3.4,
      z: player.z - forwardZ * back + rightZ * shoulder,
    },
    target: {
      x: npc.x - forwardX * 0.1,
      y: npc.y + world.npc.focusHeight,
      z: npc.z - forwardZ * 0.1,
    },
    fovDeg: 48,
  };
}

function stageDialogue(): void {
  const npc = world.npc.root.position;
  const player = controller.state;
  const dx = player.x - npc.x;
  const dz = player.z - npc.z;
  const distance = Math.hypot(dx, dz);
  const directionX = distance > 0.001 ? dx / distance : Math.sin(player.heading);
  const directionZ = distance > 0.001 ? dz / distance : Math.cos(player.heading);
  const separation = 4.2;
  const stagedX = npc.x + directionX * separation;
  const stagedZ = npc.z + directionZ * separation;

  player.x = stagedX;
  player.z = stagedZ;
  player.velocityX = 0;
  player.velocityZ = 0;
  player.speed = 0;
  player.heading = Math.atan2(npc.x - stagedX, npc.z - stagedZ);
  player.y = world.playerGroundHeight(stagedX, stagedZ, player.y);

  world.playerRoot.position.set(stagedX, player.y, stagedZ);
  world.playerRoot.rotation.y = player.heading;
  world.npc.root.rotation.y = Math.atan2(stagedX - npc.x, stagedZ - npc.z);
}

function startDialogue(): void {
  if (dialogueActive) return;
  dialogueActive = true;
  cameraSystem.setTightSpace(false);
  stageDialogue();
  cameraSystem.setDialogueShot(dialoguePose(), 0.55, { hidePlayer: false });
}

function endDialogue(): void {
  if (!dialogueActive) return;
  dialogueActive = false;
  cameraSystem.setDialogueShot(null, 0.45);
}

function reset(): void {
  endDialogue();
  cameraSystem.setTightSpace(false);
  controller.reset(0, 0, 0);
  controller.state.y = world.playerGroundHeight(0, 0, 0);
  world.playerRoot.position.set(0, controller.state.y, 0);
  world.playerRoot.rotation.y = 0;
  cameraSystem.releaseLock();
  cameraSystem.setRotation(0, 12, reducedMotion ? 0 : 0.35);
  stepTo('medium');
  updateUrl(true);
}

function updatePlayer(dt: number): void {
  const az = (cameraSystem.getDebugState().azimuthDeg * Math.PI) / 180;
  const move = dialogueActive
    ? { x: 0, z: 0 }
    : cameraRelativeDirection(az, input.state);

  const player = controller.update(
    dt,
    {
      move,
      sprint: !dialogueActive && input.state.sprint,
      jump: !dialogueActive && input.state.jump,
      crouch: !dialogueActive && input.state.crouch,
    },
    world.playerGroundHeight,
    world.resolveCollisions,
    world.ceilingHeight,
  );

  cameraSystem.setCrouchAmount(player.crouchAmount);
  world.playerRoot.position.set(player.x, player.y, player.z);
  world.playerRoot.rotation.y = player.heading;

  const pose = {
    speed: player.speed,
    walkSpeed: controller.config.walkSpeed,
    runSpeed: controller.config.runSpeed,
    grounded: player.grounded,
    crouch: player.crouchAmount,
  };
  world.avatar.update(pose);
}

function updateNpc(): void {
  world.npc.update({
    speed: 0,
    walkSpeed: controller.config.walkSpeed,
    runSpeed: controller.config.runSpeed,
    grounded: true,
    crouch: 0,
  });
}

function updateContextualCameras(): void {
  if (dialogueActive) {
    cameraSystem.setTightSpace(false);
    world.npc.root.rotation.y = Math.atan2(
      controller.state.x - world.npc.root.position.x,
      controller.state.z - world.npc.root.position.z,
    );
    cameraSystem.setDialogueShot(dialoguePose(), 0.55, { hidePlayer: false });
    return;
  }

  const state = cameraSystem.getDebugState();
  const inSqueeze = world.isInTightSpace(controller.state.x, controller.state.z);
  cameraSystem.setTightSpace(inSqueeze && state.mode === CameraMode.ThirdPerson);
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
    controller.reset(clamp(px, -34, 34), clamp(pz, -34, 34));
    controller.state.y = world.playerGroundHeight(controller.state.x, controller.state.z, 0);
    world.playerRoot.position.set(controller.state.x, controller.state.y, controller.state.z);
    world.playerRoot.rotation.y = controller.state.heading;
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
const bodyMountButton = document.querySelector<HTMLButtonElement>('#body-mount');
const resetButton = document.querySelector<HTMLButtonElement>('#reset');
const autoRotateInput = document.querySelector<HTMLInputElement>('#auto-rotate');
const aimInput = document.querySelector<HTMLInputElement>('#aim');
const crouchInput = document.querySelector<HTMLInputElement>('#crouch');
const statusOutput = document.querySelector<HTMLOutputElement>('#status');
const talkButton = document.querySelector<HTMLButtonElement>('#talk');
const endTalkButton = document.querySelector<HTMLButtonElement>('#end-talk');

// A pointer click leaves focus on a checkbox, and LabInputManager ignores keys
// while an input owns focus. Keyboard activation keeps focus for accessibility.
const releasePointerFocus = (control: HTMLElement): void => {
  if (!control.matches(':focus-visible')) control.blur();
};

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
// Reduced motion zeroes all shake, so the button is disabled, as auto-rotate is.
if (shakeButton) shakeButton.disabled = reducedMotion;
bodyMountButton?.addEventListener('click', () => {
  cameraSystem.setBodyMountOverride(cameraSystem.bodyMountOverride === true ? null : true);
});
// Reduced motion scales the mount to zero, so the toggle would do nothing.
if (bodyMountButton) bodyMountButton.disabled = reducedMotion;
resetButton?.addEventListener('click', reset);
talkButton?.addEventListener('click', startDialogue);
endTalkButton?.addEventListener('click', endDialogue);

if (autoRotateInput) {
  autoRotateInput.checked = false;
  autoRotateInput.disabled = reducedMotion;
  autoRotateInput.addEventListener('change', () => {
    autoRotate = autoRotateInput.checked && !reducedMotion;
    releasePointerFocus(autoRotateInput);
  });
}

aimInput?.addEventListener('change', () => {
  input.setAiming(aimInput.checked);
  releasePointerFocus(aimInput);
});
crouchInput?.addEventListener('change', () => {
  input.setCrouching(crouchInput.checked);
  releasePointerFocus(crouchInput);
});

scene.onPointerObservable.add((info) => {
  if (info.type !== PointerEventTypes.POINTERDOUBLETAP) return;
  const pick = scene.pick(scene.pointerX, scene.pointerY);
  if (!pick?.pickedMesh || pick.pickedMesh === world.playerRoot) return;
  cameraSystem.tryLockOn([new BabylonFocusTarget(pick.pickedMesh)]);
  updateUrl(true);
});

function updateHud(): void {
  const state = cameraSystem.getDebugState();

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
  if (bodyMountButton) bodyMountButton.setAttribute('aria-pressed', String(cameraSystem.bodyMountOverride === true));

  const npc = world.npc.root.position;
  const nearNpc =
    Math.hypot(controller.state.x - npc.x, controller.state.z - npc.z) <= 5;
  if (talkButton) {
    talkButton.hidden = dialogueActive;
    talkButton.disabled = !nearNpc;
  }
  if (endTalkButton) endTalkButton.hidden = !dialogueActive;
  if (crouchInput) {
    crouchInput.checked = input.state.crouch || controller.state.crouchAmount > 0.5;
  }

  if (statusOutput) {
    const modeLabel = state.dialogue
      ? 'conversation'
      : state.tightSpace
        ? 'squeeze'
        : state.mode;
    const crouchLabel = controller.state.crouchAmount > 0.5 ? ' · crouched' : '';
    const rawFps = engine.getFps();
    const fps = Number.isFinite(rawFps) ? rawFps : 0;
    statusOutput.textContent =
      `${modeLabel}${crouchLabel} · ${state.cycleStep} · az ${state.azimuthDeg.toFixed(0)}° · ` +
      `el ${state.elevationDeg.toFixed(0)}° · d ${state.distance.toFixed(1)} · ` +
      `fov ${state.fovDeg.toFixed(0)}° · ${fps.toFixed(0)} fps`;
  }
}

scene.onBeforeRenderObservable.add(() => {
  const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
  if (autoRotate && !reducedMotion && cameraSystem.activeMode !== CameraMode.Cinematic) {
    input.addYaw(dt * 18);
  }
  updatePlayer(dt);
  updateNpc();
  updateContextualCameras();
  cameraSystem.update(dt);
  updateHud();
  updateUrl();
});

// Camera debug controls sit with the stats overlay. Their kick button fires from a fixed point to
// the right of the spawn.
const cameraDebugPane = new Pane({ title: 'Camera', expanded: false, container: statsContainer ?? undefined });
new DebugPanelCamera(cameraSystem, { kickSource: { x: 4, y: 1.5, z: 0 } }).mount(cameraDebugPane);

scene.onAfterRenderObservable.add(() => statsPanel?.update());

let loadingDismissed = false;
scene.onAfterRenderObservable.add(() => {
  if (loadingDismissed) return;
  loadingDismissed = true;
  loadingOverlay?.classList.add('is-hidden');
});

window.addEventListener('resize', () => engine.resize());

interface CameraLabApi {
  isReady: true;
  getState(): ReturnType<BabylonCameraSystem['getDebugState']>;
  getPlayer(): {
    x: number;
    y: number;
    z: number;
    speed: number;
    heading: number;
    grounded: boolean;
    crouch: number;
    height: number;
  };
  getGroundHeight(x: number, z: number): number;
  setMode(mode: ModeName): void;
  setPreset(preset: PresetName): void;
  setRotation(azimuthDeg: number, elevationDeg: number): void;
  focusNearest(): void;
  releaseFocus(): void;
  shake(): void;
  reset(): void;
  setAutoRotate(enabled: boolean): void;
  setStrain(value: number): void;
  setBodyMount(enabled: boolean | null): void;
  readonly strain: number;
  readonly motionScale: number;
  readonly bodyMountOverride: boolean | null;
  readonly lastShakeOffset: { x: number; y: number; z: number };
  openDocs(topicId?: string): void;
  closeDocs(): void;
}

declare global {
  interface Window {
    __cameraLab?: CameraLabApi;
  }
}

window.__cameraLab = {
  isReady: true,
  getState: () => cameraSystem.getDebugState(),
  getPlayer: () => {
    const player = controller.state;
    return {
      x: player.x,
      y: player.y,
      z: player.z,
      speed: player.speed,
      heading: player.heading,
      grounded: player.grounded,
      crouch: player.crouchAmount,
      height: player.height,
    };
  },
  getGroundHeight: (x, z) => world.groundHeight(x, z),
  setMode,
  setPreset,
  setRotation: (azimuthDeg: number, elevationDeg: number) => {
    cameraSystem.setRotation(azimuthDeg, elevationDeg, 0);
    updateUrl(true);
  },
  focusNearest,
  releaseFocus,
  shake,
  reset,
  setStrain: (value: number) => cameraSystem.setStrain(value),
  setBodyMount: (enabled: boolean | null) => cameraSystem.setBodyMountOverride(enabled),
  get strain() {
    return cameraSystem.strain;
  },
  get motionScale() {
    return cameraSystem.motionScale;
  },
  get bodyMountOverride() {
    return cameraSystem.bodyMountOverride;
  },
  get lastShakeOffset() {
    return cameraSystem.lastShakeOffset;
  },
  setAutoRotate: (enabled: boolean) => {
    autoRotate = enabled && !reducedMotion;
    if (autoRotateInput) autoRotateInput.checked = autoRotate;
  },
  openDocs: (topicId?: string) => docs.open(topicId),
  closeDocs: () => docs.close(),
};

applyUrl();
engine.runRenderLoop(() => scene.render());
