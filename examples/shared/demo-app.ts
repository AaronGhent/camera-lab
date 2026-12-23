import '../../src/style.css';
import './demo.css';
import {
  CameraMode,
  type DialogueCameraPose,
  type EffectsMotion,
  type FocusTarget,
  type ShakeParams,
} from '../../src/engine/camera/core';
import {
  CharacterController,
  type CharacterState,
} from '../../src/engine/player/CharacterController';
import { LabInputManager } from '../../src/lab-input';
import {
  DEMO_LAYOUT,
  PLAYER_RADIUS,
  ceilingHeightAt,
  isInTightSpace,
  playerGroundHeightAt,
  resolveDemoCollisions,
  type PlanarPoint,
} from '../../src/demo-collision';
import { DEMO_FOCUS_HEIGHT } from './demo-scene';

export interface ExampleCameraSystem {
  readonly activeMode: string;
  update(deltaTime: number): void;
  setMode(modeName: string, transitionDuration?: number): void;
  setThirdPersonPreset(preset: 'close' | 'medium' | 'far'): void;
  cycleThirdPerson(): void;
  toggleFirstPerson(): void;
  setCrouchAmount(amount: number): void;
  setTightSpace(active: boolean, transitionDuration?: number): void;
  setDialogueShot(
    pose: DialogueCameraPose | null,
    transitionSeconds?: number,
    options?: { hidePlayer?: boolean },
  ): void;
  tryLockOn(candidates: FocusTarget[]): boolean;
  releaseLock(): void;
  setRotation(azimuth: number, elevation: number, duration: number): void;
  addShake?(params: ShakeParams): void;
  setBodyMountOverride?(enabled: boolean | null): void;
  setMotionScale?(scale: number): void;
}

export interface DemoTransform {
  setPosition(x: number, y: number, z: number): void;
  setRotationY(radians: number): void;
  setCrouch?(amount: number): void;
}

export interface DemoAppOptions {
  input: LabInputManager;
  camera: ExampleCameraSystem;
  player: DemoTransform;
  npc: DemoTransform;
  npcStartRotation: number;
  getCameraForward: () => { x: number; z: number };
  getFocusTargets: () => FocusTarget[];
  onPlayer?: (state: CharacterState) => void;
  engineLabel: string;
}

export interface DemoApp {
  readonly input: LabInputManager;
  readonly controller: CharacterController;
  readonly camera: ExampleCameraSystem;
  update(deltaTime: number): void;
  hideLoading(): void;
  dispose(): void;
  focusNearest(): boolean;
  releaseFocus(): void;
  startDialogue(): void;
  endDialogue(): void;
  reset(): void;
}

const HUD_HTML = `
  <div id="loading" class="loading" role="status" aria-live="polite">
    <div class="loading__content">
      <span class="loading__spinner" aria-hidden="true"></span>
      <span>Loading Camera Lab</span>
    </div>
  </div>

  <div id="stats" class="stats-panel">
    <div class="stats-hero">
      <div class="stats-hero__fps">
        <span class="stats-hero__label">FPS</span>
        <strong class="stats-hero__value">--</strong>
      </div>
      <div class="stats-hero__meta">
        <span>avg <b>--</b></span>
        <span>min <b>--</b></span>
        <span>frame <b>-- ms</b></span>
      </div>
      <canvas class="stats-hero__chart" role="img" aria-label="FPS history"></canvas>
    </div>
    <div class="example-stats__rows">
      <div><span>Mode</span><b data-stat="mode">--</b></div>
      <div><span>Speed</span><b data-stat="speed">--</b></div>
      <div><span>Focus</span><b data-stat="focus">--</b></div>
    </div>
  </div>

  <header class="hud hud--top">
    <div class="brand">
      <h1>Camera Lab</h1>
      <output id="status" aria-live="polite">booting</output>
      <span class="example-engine"></span>
    </div>
    <div class="hud-actions">
      <div class="modes" role="group" aria-label="Camera mode">
        <button type="button" data-mode="third" aria-pressed="true">Third person</button>
        <button type="button" data-mode="first" aria-pressed="false">First person</button>
        <button type="button" data-mode="iso" aria-pressed="false">Isometric</button>
        <button type="button" data-mode="cinematic" aria-pressed="false">Cinematic</button>
        <button type="button" id="cycle">Cycle</button>
      </div>
    </div>
  </header>

  <section class="hud hud--bottom" aria-label="Camera controls">
    <div class="presets" role="group" aria-label="Third-person distance">
      <button type="button" data-preset="close" aria-pressed="false">Close</button>
      <button type="button" data-preset="medium" aria-pressed="true">Medium</button>
      <button type="button" data-preset="far" aria-pressed="false">Far</button>
    </div>
    <div class="actions" role="group" aria-label="Camera actions">
      <button type="button" id="focus" aria-pressed="false">Focus nearest</button>
      <button type="button" id="release-focus">Release focus</button>
      <button type="button" id="shake">Shake</button>
      <button type="button" id="body-mount" aria-pressed="false" title="Camera lags, sways and drifts like a handheld rig">Body mount</button>
      <button type="button" id="reset">Reset</button>
    </div>
    <div class="actions" role="group" aria-label="Conversation">
      <button type="button" id="talk" title="Start an over-the-shoulder conversation">Talk to NPC</button>
      <button type="button" id="end-talk" hidden>End conversation</button>
    </div>
    <label class="toggle"><input type="checkbox" id="auto-rotate" /> Auto-rotate</label>
    <label class="toggle"><input type="checkbox" id="aim" /> Aim</label>
    <label class="toggle"><input type="checkbox" id="crouch" /> Crouch</label>
    <p class="hint">Drag to look · WASD to move · Space to jump · Shift to sprint · C to crouch · double-click to focus · crouch through the tunnel · squeeze between the close pillars</p>
  </section>
`;

const MODE_LABELS: Record<string, string> = {
  'third-person': 'third person',
  'first-person': 'first person',
  isometric: 'isometric',
  cinematic: 'cinematic',
  free: 'free',
};

function modeLabel(mode: string): string {
  return MODE_LABELS[mode] ?? mode;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

function cameraRelativeDirection(
  forward: { x: number; z: number },
  state: { forward: boolean; back: boolean; left: boolean; right: boolean },
): PlanarPoint {
  const length = Math.hypot(forward.x, forward.z);
  if (length < 0.0001) return { x: 0, z: 0 };
  const fx = forward.x / length;
  const fz = forward.z / length;
  const rx = fz;
  const rz = -fx;
  const forwardAmount = (state.forward ? 1 : 0) - (state.back ? 1 : 0);
  const strafeAmount = (state.right ? 1 : 0) - (state.left ? 1 : 0);
  if (forwardAmount === 0 && strafeAmount === 0) return { x: 0, z: 0 };
  const x = fx * forwardAmount + rx * strafeAmount;
  const z = fz * forwardAmount + rz * strafeAmount;
  const moveLength = Math.hypot(x, z) || 1;
  return { x: x / moveLength, z: z / moveLength };
}

function pushOutNpc(x: number, z: number): PlanarPoint {
  const npc = DEMO_LAYOUT.npc;
  const dx = x - npc.x;
  const dz = z - npc.z;
  const minimum = npc.radius + PLAYER_RADIUS;
  const distance = Math.hypot(dx, dz);
  if (distance >= minimum) return { x, z };
  if (distance < 0.0001) return { x: npc.x + minimum, z: npc.z };
  return { x: npc.x + (dx / distance) * minimum, z: npc.z + (dz / distance) * minimum };
}

/** Move direction derived from a CharacterState, for camera rotation follow. */
export function movementDirectionFromState(state: CharacterState): { x: number; z: number } | null {
  const speed = Math.hypot(state.velocityX, state.velocityZ);
  if (speed < 0.05) return null;
  return { x: state.velocityX / speed, z: state.velocityZ / speed };
}

/** Motion sampler for body mount, kick and rhythm plugins. */
export function motionFromState(state: CharacterState): EffectsMotion {
  return {
    velocity: {
      x: state.velocityX,
      y: state.verticalVelocity,
      z: state.velocityZ,
    },
    yawRate: state.turnRate,
  };
}

function drawChart(canvas: HTMLCanvasElement, history: number[]): void {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width <= 0 || height <= 0 || history.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const padding = 4;
  const maxFps = Math.max(60, ...history);
  const plotWidth = width - padding * 2;
  const plotHeight = height - padding * 2;
  const yOf = (fps: number): number =>
    padding + (1 - Math.min(fps, maxFps) / maxFps) * plotHeight;
  const offset = 90 - history.length;
  const xOf = (index: number): number =>
    padding + ((offset + index) / 89) * plotWidth;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (const guide of [30, 60]) {
    if (guide > maxFps) continue;
    const y = yOf(guide);
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();
  }

  const fps = history[history.length - 1];
  const color = fps < 30 ? '#f06a6a' : fps < 50 ? '#e3b341' : '#7dd3a6';
  ctx.beginPath();
  history.forEach((value, index) => {
    const x = xOf(index);
    const y = yOf(value);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.stroke();

  const lastX = xOf(history.length - 1);
  ctx.beginPath();
  ctx.arc(lastX, yOf(history[history.length - 1]), 2.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function createDemoApp(canvas: HTMLCanvasElement, options: DemoAppOptions): DemoApp {
  canvas.id = 'scene';
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Interactive 3D camera demo');

  const main = document.createElement('main');
  main.className = 'lab';
  if (canvas.parentElement) canvas.parentElement.insertBefore(main, canvas);
  else document.body.append(main);
  main.append(canvas);
  main.insertAdjacentHTML('beforeend', HUD_HTML);

  const query = <T extends Element>(selector: string): T => {
    const element = main.querySelector<T>(selector);
    if (!element) throw new Error(`Missing HUD element ${selector}`);
    return element;
  };

  const engineBadge = query<HTMLElement>('.example-engine');
  engineBadge.textContent = options.engineLabel;
  const statusOutput = query<HTMLOutputElement>('#status');
  const loading = query<HTMLElement>('#loading');
  const modeButtons = [...main.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  const presetButtons = [...main.querySelectorAll<HTMLButtonElement>('[data-preset]')];
  const cycleButton = query<HTMLButtonElement>('#cycle');
  const focusButton = query<HTMLButtonElement>('#focus');
  const releaseButton = query<HTMLButtonElement>('#release-focus');
  const shakeButton = query<HTMLButtonElement>('#shake');
  const bodyMountButton = query<HTMLButtonElement>('#body-mount');
  const resetButton = query<HTMLButtonElement>('#reset');
  const talkButton = query<HTMLButtonElement>('#talk');
  const endTalkButton = query<HTMLButtonElement>('#end-talk');
  const autoRotateInput = query<HTMLInputElement>('#auto-rotate');
  const aimInput = query<HTMLInputElement>('#aim');
  const crouchInput = query<HTMLInputElement>('#crouch');

  const fpsValue = query<HTMLElement>('.stats-hero__value');
  const fpsAverage = query<HTMLElement>('.stats-hero__meta span:nth-child(1) b');
  const fpsMinimum = query<HTMLElement>('.stats-hero__meta span:nth-child(2) b');
  const frameValue = query<HTMLElement>('.stats-hero__meta span:nth-child(3) b');
  const chartCanvas = query<HTMLCanvasElement>('.stats-hero__chart');
  const statMode = query<HTMLElement>('[data-stat="mode"]');
  const statSpeed = query<HTMLElement>('[data-stat="speed"]');
  const statFocus = query<HTMLElement>('[data-stat="focus"]');

  const input = options.input;
  const camera = options.camera;
  const controller = new CharacterController();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initials = {
    x: 0,
    z: 0,
    y: playerGroundHeightAt(0, 0, 0),
  };

  let selectedPreset: 'close' | 'medium' | 'far' = 'medium';
  let dialogueActive = false;
  let autoRotate = false;
  let focusActive = false;
  let bodyMountForced = false;
  let loadingHidden = false;
  let lastHudUpdate = 0;
  let smoothedFps = 60;
  const fpsHistory: number[] = [];

  camera.setMotionScale?.(reducedMotion ? 0 : 1);
  camera.setMode(CameraMode.ThirdPerson, 0);
  camera.setThirdPersonPreset('medium');
  camera.setRotation(0, 12, 0);

  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const modeMap: Record<string, CameraMode> = {
    third: CameraMode.ThirdPerson,
    first: CameraMode.FirstPerson,
    iso: CameraMode.Isometric,
    cinematic: CameraMode.Cinematic,
    free: CameraMode.Free,
  };
  const requestedMode = modeParam ? modeMap[modeParam] : undefined;
  if (requestedMode) camera.setMode(requestedMode, 0);
  const pxParam = Number(params.get('px'));
  const pzParam = Number(params.get('pz'));
  const startX = Number.isFinite(pxParam) ? pxParam : initials.x;
  const startZ = Number.isFinite(pzParam) ? pzParam : initials.z;
  controller.reset(startX, startZ, 0);
  controller.state.y = playerGroundHeightAt(startX, startZ, initials.y);
  const azParam = Number(params.get('az'));
  const elParam = Number(params.get('el'));
  if (Number.isFinite(azParam) || Number.isFinite(elParam)) {
    camera.setRotation(Number.isFinite(azParam) ? azParam : 0, Number.isFinite(elParam) ? elParam : 12, 0);
  }
  options.player.setPosition(controller.state.x, controller.state.y, controller.state.z);
  options.player.setRotationY(0);
  options.player.setCrouch?.(0);
  options.npc.setRotationY(options.npcStartRotation);

  if (reducedMotion) {
    autoRotateInput.disabled = true;
    shakeButton.disabled = true;
    bodyMountButton.disabled = true;
  }

  const releasePointerFocus = (control: HTMLElement): void => {
    if (!control.matches(':focus-visible')) control.blur();
  };

  const npcPosition = DEMO_LAYOUT.npc;

  function dialoguePose(): DialogueCameraPose {
    const player = controller.state;
    const dx = npcPosition.x - player.x;
    const dz = npcPosition.z - player.z;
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
        x: npcPosition.x - forwardX * 0.1,
        y: npcPosition.y + DEMO_FOCUS_HEIGHT,
        z: npcPosition.z - forwardZ * 0.1,
      },
      fovDeg: 48,
    };
  }

  function stageDialogue(): void {
    const player = controller.state;
    const dx = player.x - npcPosition.x;
    const dz = player.z - npcPosition.z;
    const distance = Math.hypot(dx, dz);
    const directionX = distance > 0.001 ? dx / distance : Math.sin(player.heading);
    const directionZ = distance > 0.001 ? dz / distance : Math.cos(player.heading);
    const separation = 4.2;
    const stagedX = npcPosition.x + directionX * separation;
    const stagedZ = npcPosition.z + directionZ * separation;
    player.x = stagedX;
    player.z = stagedZ;
    player.velocityX = 0;
    player.velocityZ = 0;
    player.speed = 0;
    player.heading = Math.atan2(npcPosition.x - stagedX, npcPosition.z - stagedZ);
    player.y = playerGroundHeightAt(stagedX, stagedZ, player.y);
    options.player.setPosition(player.x, player.y, player.z);
    options.player.setRotationY(player.heading);
    options.npc.setRotationY(Math.atan2(stagedX - npcPosition.x, stagedZ - npcPosition.z));
  }

  function startDialogue(): void {
    if (dialogueActive) return;
    dialogueActive = true;
    camera.setTightSpace(false);
    stageDialogue();
    camera.setDialogueShot(dialoguePose(), 0.55, { hidePlayer: false });
    talkButton.hidden = true;
    endTalkButton.hidden = false;
  }

  function endDialogue(): void {
    if (!dialogueActive) return;
    dialogueActive = false;
    camera.setDialogueShot(null, 0.45);
    talkButton.hidden = false;
    endTalkButton.hidden = true;
  }

  function focusNearest(): boolean {
    const targets = options.getFocusTargets()
      .filter((target) => target.isValid())
      .sort((a, b) => {
        const pa = a.getPosition();
        const pb = b.getPosition();
        const da = Math.hypot(pa.x - controller.state.x, pa.z - controller.state.z);
        const db = Math.hypot(pb.x - controller.state.x, pb.z - controller.state.z);
        return da - db;
      });
    focusActive = targets.length > 0 && camera.tryLockOn(targets);
    focusButton.setAttribute('aria-pressed', String(focusActive));
    return focusActive;
  }

  function releaseFocus(): void {
    camera.releaseLock();
    focusActive = false;
    focusButton.setAttribute('aria-pressed', 'false');
  }

  function setMode(mode: CameraMode): void {
    if (dialogueActive) endDialogue();
    camera.setMode(mode, 0.35);
  }

  function reset(): void {
    endDialogue();
    camera.setTightSpace(false);
    controller.reset(0, 0, 0);
    controller.state.y = playerGroundHeightAt(0, 0, 0);
    options.player.setPosition(controller.state.x, controller.state.y, controller.state.z);
    options.player.setRotationY(0);
    options.player.setCrouch?.(0);
    options.npc.setRotationY(options.npcStartRotation);
    camera.releaseLock();
    camera.setMode(CameraMode.ThirdPerson, 0);
    camera.setThirdPersonPreset('medium');
    camera.setRotation(0, 12, 0);
    selectedPreset = 'medium';
    focusActive = false;
    bodyMountForced = false;
    bodyMountButton.setAttribute('aria-pressed', 'false');
    camera.setBodyMountOverride?.(null);
    focusButton.setAttribute('aria-pressed', 'false');
  }

  const onModeClick = (event: Event): void => {
    const button = (event.currentTarget as HTMLButtonElement).dataset.mode;
    if (button === 'third') setMode(CameraMode.ThirdPerson);
    if (button === 'first') setMode(CameraMode.FirstPerson);
    if (button === 'iso') setMode(CameraMode.Isometric);
    if (button === 'cinematic') setMode(CameraMode.Cinematic);
  };
  for (const button of modeButtons) button.addEventListener('click', onModeClick);

  const onPresetClick = (event: Event): void => {
    const preset = (event.currentTarget as HTMLButtonElement).dataset.preset;
    if (preset !== 'close' && preset !== 'medium' && preset !== 'far') return;
    selectedPreset = preset;
    camera.setThirdPersonPreset(preset);
  };
  for (const button of presetButtons) button.addEventListener('click', onPresetClick);

  const onCycle = (): void => camera.cycleThirdPerson();
  const onFocus = (): void => {
    focusNearest();
  };
  const onRelease = (): void => releaseFocus();
  const onShake = (): void => {
    if (reducedMotion) return;
    const params: ShakeParams = {
      amplitude: 0.42,
      frequency: 22,
      decayRate: 4.5,
      duration: 0.7,
      axisMask: { x: true, y: true, z: false },
    };
    camera.addShake?.(params);
  };
  const onBodyMount = (): void => {
    if (reducedMotion) return;
    bodyMountForced = !bodyMountForced;
    bodyMountButton.setAttribute('aria-pressed', String(bodyMountForced));
    camera.setBodyMountOverride?.(bodyMountForced ? true : null);
  };
  const onReset = (): void => reset();
  const onTalk = (): void => startDialogue();
  const onEndTalk = (): void => endDialogue();
  const onAutoRotate = (): void => {
    autoRotate = autoRotateInput.checked && !reducedMotion;
    releasePointerFocus(autoRotateInput);
  };
  const onAim = (): void => {
    input.setAiming(aimInput.checked);
    releasePointerFocus(aimInput);
  };
  const onCrouch = (): void => {
    input.setCrouching(crouchInput.checked);
    releasePointerFocus(crouchInput);
  };
  const onDoubleClick = (): void => {
    focusNearest();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.repeat || isEditableTarget(event.target)) return;
    if (event.code === 'Digit1') camera.setThirdPersonPreset('close');
    if (event.code === 'Digit2') camera.setThirdPersonPreset('medium');
    if (event.code === 'Digit3') camera.setThirdPersonPreset('far');
    if (event.code === 'Digit4') camera.toggleFirstPerson();
    if (event.code === 'KeyF') focusNearest();
    if (event.code === 'KeyT') {
      if (dialogueActive) endDialogue();
      else startDialogue();
    }
    if (event.code === 'KeyR') reset();
  };

  cycleButton.addEventListener('click', onCycle);
  focusButton.addEventListener('click', onFocus);
  releaseButton.addEventListener('click', onRelease);
  shakeButton.addEventListener('click', onShake);
  bodyMountButton.addEventListener('click', onBodyMount);
  resetButton.addEventListener('click', onReset);
  talkButton.addEventListener('click', onTalk);
  endTalkButton.addEventListener('click', onEndTalk);
  autoRotateInput.addEventListener('change', onAutoRotate);
  aimInput.addEventListener('change', onAim);
  crouchInput.addEventListener('change', onCrouch);
  canvas.addEventListener('dblclick', onDoubleClick);
  window.addEventListener('keydown', onKeyDown);

  function resolvePlayerCollisions(
    x: number,
    z: number,
    currentY: number,
    height: number,
    _heading: number,
    _grounded: boolean,
  ): PlanarPoint {
    const base = resolveDemoCollisions(x, z, currentY, height, DEMO_LAYOUT);
    return pushOutNpc(base.x, base.z);
  }

  function updateHud(dt: number, state: CharacterState): void {
    const mode = camera.activeMode;
    const thirdPerson =
      mode !== CameraMode.FirstPerson &&
      mode !== CameraMode.Isometric &&
      mode !== CameraMode.Cinematic &&
      mode !== CameraMode.Free;
    for (const button of modeButtons) {
      const active =
        (button.dataset.mode === 'third' && thirdPerson) ||
        (button.dataset.mode === 'first' && mode === CameraMode.FirstPerson) ||
        (button.dataset.mode === 'iso' && mode === CameraMode.Isometric) ||
        (button.dataset.mode === 'cinematic' && mode === CameraMode.Cinematic);
      button.setAttribute('aria-pressed', String(active));
    }
    for (const button of presetButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.preset === selectedPreset));
    }
    crouchInput.checked = input.state.crouch || state.crouchAmount > 0.5;
    statusOutput.textContent = `${modeLabel(mode)} · ${state.speed.toFixed(1)} m/s`;
    endTalkButton.hidden = !dialogueActive;
    talkButton.hidden = dialogueActive;

    const now = performance.now();
    if (now - lastHudUpdate < 100) return;
    lastHudUpdate = now;
    const frameMs = Math.max(0.1, dt * 1000);
    const instantFps = Math.min(240, 1000 / frameMs);
    smoothedFps += (instantFps - smoothedFps) * 0.2;
    if (instantFps > 0) {
      fpsHistory.push(instantFps);
      while (fpsHistory.length > 90) fpsHistory.shift();
    }
    const average = fpsHistory.length
      ? fpsHistory.reduce((sum, value) => sum + value, 0) / fpsHistory.length
      : 0;
    const minimum = fpsHistory.length ? Math.min(...fpsHistory) : 0;
    fpsValue.textContent = smoothedFps.toFixed(0);
    fpsAverage.textContent = average.toFixed(0);
    fpsMinimum.textContent = minimum.toFixed(0);
    frameValue.textContent = `${frameMs.toFixed(1)} ms`;
    statMode.textContent = modeLabel(mode);
    statSpeed.textContent = state.speed.toFixed(1);
    statFocus.textContent = focusActive ? 'locked' : 'none';
    drawChart(chartCanvas, fpsHistory);
  }

  function update(deltaTime: number): void {
    const dt = Math.min(Math.max(deltaTime, 0), 0.1);
    if (autoRotate && !reducedMotion && camera.activeMode !== CameraMode.Cinematic && !dialogueActive) {
      input.addYaw(dt * 18);
    }
    const move = dialogueActive
      ? { x: 0, z: 0 }
      : cameraRelativeDirection(options.getCameraForward(), input.state);

    const state = controller.update(
      dt,
      {
        move,
        sprint: !dialogueActive && input.state.sprint,
        jump: !dialogueActive && input.state.jump,
        crouch: !dialogueActive && input.state.crouch,
      },
      (x, z, currentY) => playerGroundHeightAt(x, z, currentY, DEMO_LAYOUT),
      resolvePlayerCollisions,
      (x, z) => ceilingHeightAt(x, z, DEMO_LAYOUT),
    );

    camera.setCrouchAmount(state.crouchAmount);
    options.player.setPosition(state.x, state.y, state.z);
    options.player.setRotationY(state.heading);
    options.player.setCrouch?.(state.crouchAmount);
    options.onPlayer?.(state);

    if (dialogueActive) {
      camera.setTightSpace(false);
      options.npc.setRotationY(Math.atan2(state.x - npcPosition.x, state.z - npcPosition.z));
      camera.setDialogueShot(dialoguePose(), 0.55, { hidePlayer: false });
    } else {
      camera.setTightSpace(isInTightSpace(state.x, state.z) && camera.activeMode === CameraMode.ThirdPerson);
    }

    camera.update(dt);
    updateHud(dt, state);
  }

  function hideLoading(): void {
    if (loadingHidden) return;
    loadingHidden = true;
    loading.classList.add('is-hidden');
  }

  function dispose(): void {
    for (const button of modeButtons) button.removeEventListener('click', onModeClick);
    for (const button of presetButtons) button.removeEventListener('click', onPresetClick);
    cycleButton.removeEventListener('click', onCycle);
    focusButton.removeEventListener('click', onFocus);
    releaseButton.removeEventListener('click', onRelease);
    shakeButton.removeEventListener('click', onShake);
    bodyMountButton.removeEventListener('click', onBodyMount);
    resetButton.removeEventListener('click', onReset);
    talkButton.removeEventListener('click', onTalk);
    endTalkButton.removeEventListener('click', onEndTalk);
    autoRotateInput.removeEventListener('change', onAutoRotate);
    aimInput.removeEventListener('change', onAim);
    crouchInput.removeEventListener('change', onCrouch);
    canvas.removeEventListener('dblclick', onDoubleClick);
    window.removeEventListener('keydown', onKeyDown);
    input.dispose();
  }

  return {
    input,
    controller,
    camera,
    update,
    hideLoading,
    dispose,
    focusNearest,
    releaseFocus,
    startDialogue,
    endDialogue,
    reset,
  };
}
