export type DocBlock =
  | { kind: 'p'; text: string }
  | { kind: 'h'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'code'; code: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'note'; text: string };

export interface DocTopic {
  id: string;
  group: string;
  title: string;
  summary: string;
  blocks: DocBlock[];
}

export const DOC_TOPICS: DocTopic[] = [
  {
    id: 'overview',
    group: 'Start',
    title: 'Overview',
    summary: 'A camera system with a pure TypeScript core and Babylon.js, three.js and PlayCanvas adapters.',
    blocks: [
      {
        kind: 'p',
        text: 'The core in `src/engine/camera/core` has no engine or DOM imports. `CameraRig` runs the frame pipeline for three.js and PlayCanvas; `BabylonCameraSystem` predates it and keeps its own orchestrator while sharing the core controllers.',
      },
      {
        kind: 'p',
        text: 'Public angles are degrees. Core math uses radians. `deltaTime` is seconds and is clamped to 100 ms.',
      },
      {
        kind: 'p',
        text: 'A subsystem that throws is skipped for that frame and logged. The render loop keeps running.',
      },
      {
        kind: 'list',
        items: [
          'Third person with close, medium and far presets',
          'First person at 3.2 units above the player root',
          'Isometric, cinematic, squeeze and conversation shots',
          'Focus lock, occlusion and dithering',
        ],
      },
      {
        kind: 'note',
        text: 'The demo world is in `src/demo-world.ts`. The player and creature are in `src/engine/player`.',
      },
    ],
  },
  {
    id: 'run',
    group: 'Start',
    title: 'Run the demo',
    summary: 'Start the Vite server and open the demo.',
    blocks: [
      { kind: 'code', code: 'pnpm install\npnpm dev' },
      {
        kind: 'p',
        text: 'The URL stores `mode`, `az`, `el`, `px` and `pz`. Copy the URL to share a view.',
      },
      {
        kind: 'p',
        text: '`prefers-reduced-motion` disables auto-rotate and transition motion.',
      },
      {
        kind: 'list',
        items: [
          '`pnpm typecheck` runs strict TypeScript.',
          '`pnpm test` runs Vitest and fast-check property tests.',
          '`pnpm test:e2e` runs Playwright against 127.0.0.1:4173.',
          '`pnpm build:demo` and `pnpm build:lib` build the demo and the package.',
        ],
      },
      {
        kind: 'note',
        text: 'The Playwright config starts Vite on 127.0.0.1:4173. `pnpm dev` uses the default Vite port.',
      },
    ],
  },
  {
    id: 'controls',
    group: 'Start',
    title: 'Demo controls',
    summary: 'Keyboard, pointer and HUD controls in the demo.',
    blocks: [
      {
        kind: 'list',
        items: [
          'Drag on the canvas to orbit.',
          '`WASD` moves relative to the camera.',
          '`Shift` sprints, `Space` jumps, `C` crouches.',
          'Double-click a mesh to focus it.',
          'Click `Talk to NPC` within 5 units of the NPC to start the conversation shot.',
        ],
      },
      {
        kind: 'p',
        text: 'The top bar switches modes and cycles the full mode order. The bottom bar sets presets, focuses, releases focus, shakes, resets and starts or ends the conversation.',
      },
      {
        kind: 'p',
        text: 'The tunnel and the close pillars trigger the squeeze camera when the player enters them.',
      },
      {
        kind: 'note',
        text: '`Aim` and `Crouch` are toggles in the bottom bar. The controller also reacts to the `C` key.',
      },
    ],
  },
  {
    id: 'modes',
    group: 'Camera',
    title: 'Camera modes',
    summary: 'Six modes share one orchestrator.',
    blocks: [
      { kind: 'h', text: 'Third person' },
      {
        kind: 'p',
        text: 'The default mode. The camera follows the player root, frames the avatar over the shoulder and uses close, medium or far presets. Aiming tightens the shoulder offset.',
      },
      { kind: 'h', text: 'First person' },
      {
        kind: 'p',
        text: 'The eye sits 3.2 units above the player root. The adapter hides the player root and its descendant meshes and restores the exact prior visibility when the mode ends.',
      },
      { kind: 'h', text: 'Isometric' },
      {
        kind: 'p',
        text: 'A high diagonal view. The cycle captures the orbit angles on entry and restores them on exit.',
      },
      { kind: 'h', text: 'Cinematic' },
      {
        kind: 'p',
        text: 'Autonomous shots that cut and drift. The cycle leaves cinematic through the same exit path.',
      },
      { kind: 'h', text: 'Squeeze' },
      {
        kind: 'p',
        text: 'A contextual over-the-shoulder profile. The demo calls `setTightSpace(true)` when the player is in the tunnel or between the close pillars.',
      },
      { kind: 'h', text: 'Conversation' },
      {
        kind: 'p',
        text: '`setDialogueShot(pose, seconds, options)` blends to an authored pose. The demo recomputes the pose every frame so the shot stays framed as the player moves.',
      },
      {
        kind: 'code',
        code: "cameraSystem.setMode(CameraMode.FirstPerson);\ncameraSystem.cycleThirdPerson();\ncameraSystem.setThirdPersonPreset('far');\ncameraSystem.toggleCinematic();\ncameraSystem.setTightSpace(true);\ncameraSystem.setDialogueShot(pose, 0.55, { hidePlayer: false });\ncameraSystem.setDialogueShot(null, 0.45);",
      },
    ],
  },
  {
    id: 'presets',
    group: 'Camera',
    title: 'Presets and framing',
    summary: 'Third-person presets are sized for the 3.4 unit avatar.',
    blocks: [
      {
        kind: 'table',
        head: ['Preset', 'Distance, pivot, shoulder'],
        rows: [
          ['close', '5.0, 2.9, 0.85'],
          ['medium', '8.0, 2.9, 1.0'],
          ['far', '13.0, 3.2, 0.7'],
        ],
      },
      {
        kind: 'p',
        text: 'All three presets use a 55 degree field of view. The framing controller smooths distance changes into a short dolly instead of a pop.',
      },
      {
        kind: 'p',
        text: '`setCrouchAmount(amount)` drops the third-person pivot and the first-person eye. The controller passes the crouch amount every frame.',
      },
      {
        kind: 'p',
        text: '`swapShoulder()` swaps the shoulder side through the profile stack.',
      },
      {
        kind: 'note',
        text: 'Presets are tuned for a 3.4 unit avatar. A human-scale model needs new preset values and tests.',
      },
    ],
  },
  {
    id: 'focus',
    group: 'Camera',
    title: 'Focus and occlusion',
    summary: 'Focus lock, double-click picking and occlusion pulling.',
    blocks: [
      {
        kind: 'p',
        text: '`tryLockOn(candidates)` locks the first candidate that passes the focus system. `releaseLock()` clears the lock. The HUD `Focus nearest` button sorts the demo targets by distance and calls `tryLockOn`.',
      },
      {
        kind: 'p',
        text: 'Double-clicking a mesh creates a `BabylonFocusTarget` and locks it. The scene query excludes the player meshes.',
      },
      {
        kind: 'p',
        text: '`QueryOcclusionResolver` pulls the camera in front of geometry instead of letting it pass through. `BabylonDitheringSystem` fades meshes that block the view. Meshes with `metadata.nonDitherable = true` are skipped.',
      },
      {
        kind: 'code',
        code: "const query = new BabylonSceneQuery(scene, { excludedMeshes: playerMeshes });\nconst occlusion = new QueryOcclusionResolver(query);\nconst system = new BabylonCameraSystem(scene, camera, playerRoot, input, {\n  excludedMeshes: playerMeshes,\n  sceneQuery: query,\n  occlusionResolver: occlusion,\n});",
      },
      {
        kind: 'note',
        text: '`getDebugState().focusTargetId` is `null` when no target is locked.',
      },
    ],
  },
  {
    id: 'input',
    group: 'Camera',
    title: 'Input and rotation',
    summary: 'The orchestrator owns the camera and reads input through `ICameraInputManager`.',
    blocks: [
      {
        kind: 'p',
        text: 'Do not call `camera.attachControl()`. The orchestrator detaches the ArcRotateCamera controls and applies rotation itself.',
      },
      {
        kind: 'list',
        items: [
          '`getMouseDeltaX()` and `getMouseDeltaY()` return degrees for this frame. Reset your accumulators after the camera reads them.',
          '`isAiming()` returns the current aim state.',
          '`setInvertX()` and `setInvertY()` invert the look axes.',
          '`setRotation(azimuth, elevation, duration)` animates to a target in degrees.',
          '`resetBehindPlayer(duration, headingRad)` places the camera behind the player.',
        ],
      },
      {
        kind: 'p',
        text: '`LabInputManager` implements the interface for the demo. It reads pointer drags and keyboard state and exposes `setAiming`, `setCrouching` and `addYaw`.',
      },
      {
        kind: 'note',
        text: '`addYaw` is used by the demo auto-rotate toggle. It adds degrees to the next look delta.',
      },
    ],
  },
  {
    id: 'install',
    group: 'API',
    title: 'Install',
    summary: 'The package exports an ESM bundle and TypeScript declarations.',
    blocks: [
      {
        kind: 'code',
        code: 'pnpm add camera-lab @babylonjs/core\n# three.js: pnpm add camera-lab three\n# PlayCanvas: pnpm add camera-lab playcanvas',
      },
      {
        kind: 'code',
        code: "import { ArcRotateCamera, Engine, Scene } from '@babylonjs/core';\nimport {\n  BabylonCameraSystem,\n  BabylonSceneQuery,\n  QueryOcclusionResolver,\n} from 'camera-lab/babylon';\n\nconst engine = new Engine(canvas);\nconst scene = new Scene(engine);\nconst camera = new ArcRotateCamera('lab-camera', 0, Math.PI / 3, 11, player.position, scene);\nconst query = new BabylonSceneQuery(scene, { excludedMeshes: [player] });\nconst system = new BabylonCameraSystem(scene, camera, player, input, {\n  sceneQuery: query,\n  occlusionResolver: new QueryOcclusionResolver(query),\n});\n\nscene.onBeforeRenderObservable.add(() => {\n  system.update(engine.getDeltaTime() / 1000);\n});\nengine.runRenderLoop(() => scene.render());",
      },
      {
        kind: 'note',
        text: 'Engine libraries are optional peer dependencies. Subpaths: `camera-lab/core`, `camera-lab/babylon`, `camera-lab/three` and `camera-lab/playcanvas`.',
      },
    ],
  },
  {
    id: 'runtime',
    group: 'API',
    title: 'CameraRig and engines',
    summary: 'Shared runtime for three.js and PlayCanvas; Babylon keeps its orchestrator.',
    blocks: [
      {
        kind: 'p',
        text: '`CameraRig` owns the pipeline, profiles and modes. A backend supplies the follow transform, applies a frame, and optionally resolves occlusion or dithering. `ThreeCameraSystem` and `PlayCanvasCameraSystem` implement that backend. `BabylonCameraSystem` predates the runtime and keeps its own orchestrator while sharing the core controllers.',
      },
      {
        kind: 'code',
        code: "import { PerspectiveCamera } from 'three';\nimport { ThreeCameraSystem, ThreeSceneQuery } from 'camera-lab/three';\n\nconst query = new ThreeSceneQuery(scene, { excludedObjects: [player] });\nconst system = new ThreeCameraSystem(camera, player, input, { sceneQuery: query });\nrenderer.setAnimationLoop(() => {\n  system.update(clock.getDelta());\n  renderer.render(scene, camera);\n});",
      },
      {
        kind: 'code',
        code: "import { PlayCanvasCameraSystem, PlayCanvasSceneQuery } from 'camera-lab/playcanvas';\n\nconst query = new PlayCanvasSceneQuery(app.root, { excludedEntities: [player] });\nconst system = new PlayCanvasCameraSystem(cameraEntity, player, input, { sceneQuery: query });\napp.on('update', (dt) => system.update(dt));",
      },
      {
        kind: 'p',
        text: 'The mode API is identical: `setMode`, `cycleThirdPerson`, `setThirdPersonPreset`, `toggleFirstPerson`, `toggleCinematic`, `setTightSpace`, `setDialogueShot`, `addShake`, splines and profiles.',
      },
      {
        kind: 'note',
        text: 'Runnable examples live in `examples/three/` and `examples/playcanvas/`. Typecheck covers both.',
      },
    ],
  },
  {
    id: 'system',
    group: 'API',
    title: 'BabylonCameraSystem',
    summary: 'The orchestrator owns the ArcRotateCamera and runs the frame pipeline.',
    blocks: [
      {
        kind: 'p',
        text: 'Constructor: `new BabylonCameraSystem(scene, camera, playerMesh, inputManager, options?)`. `options` accepts `excludedMeshes`, `getGroundHeight`, `sceneQuery` and `occlusionResolver`.',
      },
      { kind: 'h', text: 'Modes' },
      {
        kind: 'table',
        head: ['Method', 'What it does'],
        rows: [
          ['setMode(mode, transitionDuration?)', 'Switch to a CameraMode string. Unknown modes log a warning and return.'],
          ['cycleThirdPerson()', 'Walk close, medium, far, first person, isometric, cinematic.'],
          ['toggleCinematic()', 'Enter or leave cinematic.'],
          ['toggleFirstPerson()', 'Enter or leave first person.'],
          ['setThirdPersonPreset(preset)', 'Jump to close, medium or far.'],
          ['setTightSpace(active, transitionDuration?)', 'Push or pop the squeeze profile.'],
          ['setDialogueShot(pose, seconds?, options?)', 'Blend to an authored pose. Pass null to release.'],
          ['setCrouchAmount(amount)', 'Drive the crouch framing from 0 to 1.'],
        ],
      },
      { kind: 'h', text: 'Framing and rotation' },
      {
        kind: 'table',
        head: ['Method', 'What it does'],
        rows: [
          ['setRotation(azimuth, elevation, duration)', 'Animate to a target in degrees.'],
          ['resetBehindPlayer(duration, headingRad?)', 'Place the camera behind the player.'],
          ['swapShoulder()', 'Swap the shoulder side.'],
          ['setInvertX(invert)', 'Invert the horizontal look axis.'],
          ['setInvertY(invert)', 'Invert the vertical look axis.'],
        ],
      },
      { kind: 'h', text: 'Profiles' },
      {
        kind: 'table',
        head: ['Method', 'What it does'],
        rows: [
          ['pushProfile(name, priority, blendDuration?)', 'Push a registered profile.'],
          ['popProfile(name, blendDuration?)', 'Pop a profile.'],
          ['registerProfile(name, profile)', 'Register a SettingsProfile.'],
        ],
      },
      { kind: 'h', text: 'Focus and effects' },
      {
        kind: 'table',
        head: ['Method', 'What it does'],
        rows: [
          ['tryLockOn(candidates)', 'Lock the first valid focus target. Returns true on success.'],
          ['releaseLock()', 'Clear the focus lock.'],
          ['addShake(params)', 'Add a decaying shake.'],
        ],
      },
      { kind: 'h', text: 'Splines and animation' },
      {
        kind: 'table',
        head: ['Method', 'What it does'],
        rows: [
          ['enterTetheredSpline(spline)', 'Follow a spline while tethered to the player.'],
          ['enterTimedSpline(spline)', 'Run a timed spline.'],
          ['exitSpline()', 'Leave the spline.'],
          ['playAnimation(animation, onComplete?, onInterrupt?)', 'Play a camera animation. Returns its id.'],
          ['stopAnimation(id)', 'Stop one animation.'],
          ['stopAllAnimations()', 'Stop all animations.'],
        ],
      },
      { kind: 'h', text: 'Lifecycle and state' },
      {
        kind: 'table',
        head: ['Member', 'What it does'],
        rows: [
          ['update(deltaTime)', 'Run one frame. deltaTime is seconds and is clamped to 100 ms.'],
          ['dispose()', 'Detach controls and release resources.'],
          ['getDebugState()', 'Return mode, cycle step, angles, distance, fov, focus and follow target.'],
          ['getFollowTargetWorldPosition()', 'Return the smoothed follow target as a plain object.'],
          ['activeMode', 'Read-only mode getter.'],
          ['cycleStep', 'Read-only cycle step getter.'],
          ['isTransitioning', 'Read-only transition flag.'],
          ['isDialogueActive', 'Read-only dialogue flag.'],
        ],
      },
      {
        kind: 'note',
        text: 'The getters `profileStack`, `focusSystem`, `splineController`, `effectsController`, `framingController`, `cameraAnimationSystem` and `cameraRegistry` expose the core controllers for advanced use.',
      },
    ],
  },
  {
    id: 'adapters',
    group: 'API',
    title: 'Adapters',
    summary: 'The Babylon layer implements the core contracts.',
    blocks: [
      {
        kind: 'table',
        head: ['Contract', 'Babylon.js', 'three.js', 'PlayCanvas'],
        rows: [
          ['Camera system', 'BabylonCameraSystem', 'ThreeCameraSystem', 'PlayCanvasCameraSystem'],
          ['ICameraSceneQuery', 'BabylonSceneQuery', 'ThreeSceneQuery', 'PlayCanvasSceneQuery'],
          ['FocusTarget', 'BabylonFocusTarget', 'ThreeFocusTarget', 'PlayCanvasFocusTarget'],
          ['MeshReference', 'BabylonMeshReference', 'ThreeMeshReference', 'PlayCanvasMeshReference'],
          ['Occlusion', 'BabylonOcclusionResolver or QueryOcclusionResolver', 'QueryOcclusionResolver', 'QueryOcclusionResolver'],
        ],
      },
      {
        kind: 'p',
        text: '`BabylonSceneQuery` accepts `excludedMeshes` and a `pickPredicate`. The predicate filters which meshes a query can hit.',
      },
      {
        kind: 'p',
        text: '`QueryOcclusionResolver` is engine-agnostic and uses the scene query. `BabylonOcclusionResolver` uses Babylon rays directly.',
      },
      {
        kind: 'note',
        text: '`BabylonMeshReference.isNonDitherable` reads `mesh.metadata.nonDitherable`.',
      },
    ],
  },
  {
    id: 'core',
    group: 'API',
    title: 'Core contracts',
    summary: 'The core is pure TypeScript. Keep it free of Babylon and DOM imports.',
    blocks: [
      {
        kind: 'p',
        text: '`src/engine/camera/core` owns the controllers, profiles, transitions, focus, spline, effects, first person and `CameraRig`. It has no engine or DOM imports.',
      },
      {
        kind: 'list',
        items: [
          'Boundary positions are `{ x, y, z }` plain objects.',
          'Public angles are degrees. Core math uses radians.',
          '`deltaTime` is seconds and is clamped to 100 ms.',
          'Profile priorities: base 0, cycle 5, first person 6, combat 10, vehicle 20.',
        ],
      },
      {
        kind: 'p',
        text: 'The frame pipeline runs in this order: profile stack, rotation follow, anticipation, framing, effects, focus, first person, spherical position, spline, occlusion, dithering, apply. Keep the order.',
      },
      {
        kind: 'note',
        text: 'Subsystem failures are isolated with try/catch. A failure must not stop the render loop.',
      },
    ],
  },
  {
    id: 'player',
    group: 'Player',
    title: 'Player controller',
    summary: 'The demo player is a pure controller plus a Babylon avatar.',
    blocks: [
      {
        kind: 'p',
        text: '`CharacterController` owns planar motion, acceleration, deceleration, jump, crouch and collision resolution. It is engine-agnostic.',
      },
      {
        kind: 'p',
        text: '`cameraRelativeDirection(azimuthRad, input)` converts WASD input into a planar direction relative to the camera. The demo calls it every frame.',
      },
      {
        kind: 'p',
        text: '`LocomotionAnimator` ties gait phase to distance travelled and blends idle, walk and run weights. It also drives crouch and jump poses.',
      },
      {
        kind: 'code',
        code: "import { CharacterController, cameraRelativeDirection } from './engine/player/CharacterController';\n\nconst controller = new CharacterController();\nconst az = (cameraSystem.getDebugState().azimuthDeg * Math.PI) / 180;\nconst move = cameraRelativeDirection(az, input.state);\nconst player = controller.update(\n  dt,\n  { move, sprint: input.state.sprint, jump: input.state.jump, crouch: input.state.crouch },\n  world.playerGroundHeight,\n  world.resolveCollisions,\n  world.ceilingHeight,\n);\nworld.playerRoot.position.set(player.x, player.y, player.z);\nworld.playerRoot.rotation.y = player.heading;",
      },
      {
        kind: 'note',
        text: 'The controller state includes `x`, `y`, `z`, `speed`, `heading`, `grounded`, `crouchAmount` and `height`.',
      },
    ],
  },
  {
    id: 'creature',
    group: 'Player',
    title: 'Creature model',
    summary: 'The avatar loads from `public/cat/cat.glb`.',
    blocks: [
      {
        kind: 'p',
        text: '`CatModelAsset.load(scene)` loads the GLB. `create(name, targetHeight)` instantiates the model and maps its animation groups. The demo uses one asset for the player and one for the NPC.',
      },
      {
        kind: 'p',
        text: 'The player root sits on the ground at rest. Vertical jump motion is owned by the controller and applied to the root, not by moving individual meshes.',
      },
      {
        kind: 'p',
        text: 'The model is about 3.4 units tall. The camera presets are tuned for that scale.',
      },
      {
        kind: 'note',
        text: 'The editable source is `public/cat/cat.blend`. The license is in `public/cat/86110 - LICENSE.html`.',
      },
    ],
  },
  {
    id: 'testing',
    group: 'Testing',
    title: 'Testing',
    summary: 'Run the smallest gate that covers the change.',
    blocks: [
      {
        kind: 'list',
        items: [
          '`pnpm typecheck` runs strict TypeScript.',
          '`pnpm test` runs Vitest and fast-check property tests.',
          '`pnpm test:e2e` runs Playwright against 127.0.0.1:4173.',
          '`pnpm build:demo` and `pnpm build:lib` run the production builds.',
        ],
      },
      {
        kind: 'p',
        text: 'Playwright projects: `chromium` with software WebGL, `chrome` with the installed Chrome channel, `firefox` with forced WebGL prefs, and `opera` when `OPERA_PATH` is set or Opera is installed. A project that cannot create a WebGL context is skipped, not passed.',
      },
      {
        kind: 'p',
        text: 'The four-angle visual check captures front, right, back and low or close views. Check framing, clipping, occlusion and HUD overflow.',
      },
      {
        kind: 'note',
        text: 'Run `/verify` before handing back. Run `/visual-check` after a visual change.',
      },
    ],
  },
  {
    id: 'scope',
    group: 'Testing',
    title: 'Scope',
    summary: 'What is wired and what is an extension point.',
    blocks: [
      {
        kind: 'list',
        items: [
          'Wired in the demo: third person, first person, isometric, cinematic, squeeze, conversation, focus, occlusion, dithering, player controller, cat avatar and this docs drawer.',
          'Wired in the library: the same feature set through the Babylon, three.js and PlayCanvas adapters.',
          'Not wired: vehicle profiles, spline demos, `DebugPanelCamera`, `PhotoMode`, `IdleCinematic` and `LetterboxOverlay`.',
        ],
      },
      {
        kind: 'p',
        text: 'The core and `CameraRig` stay renderer- and game-agnostic. Demo-only shortcuts stay in `src/`, never in `src/engine/camera/core`.',
      },
      {
        kind: 'note',
        text: 'Runnable three.js and PlayCanvas examples live in `examples/`. The demo drawer stays Babylon-specific.',
      },
    ],
  },
];

type CopyButton = HTMLButtonElement;

const copyTimers = new WeakMap<CopyButton, number>();

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

async function copyWithFeedback(button: CopyButton, text: string): Promise<void> {
  const original = button.dataset.label ?? button.textContent ?? 'Copy';
  button.dataset.label = original;
  const previous = copyTimers.get(button);
  if (previous !== undefined) window.clearTimeout(previous);
  const copied = await copyText(text);
  button.textContent = copied ? 'Copied' : 'Copy failed';
  button.classList.toggle('is-copied', copied);
  const timer = window.setTimeout(() => {
    button.textContent = original;
    button.classList.remove('is-copied');
    copyTimers.delete(button);
  }, 1400);
  copyTimers.set(button, timer);
}

function renderInline(text: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  const parts = text.split('`');
  parts.forEach((part, index) => {
    if (index % 2 === 1) {
      const code = document.createElement('code');
      code.textContent = part;
      fragment.append(code);
    } else if (part) {
      fragment.append(document.createTextNode(part));
    }
  });
  return fragment;
}

function renderBlock(block: DocBlock): HTMLElement {
  switch (block.kind) {
    case 'p': {
      const paragraph = document.createElement('p');
      paragraph.append(renderInline(block.text));
      return paragraph;
    }
    case 'h': {
      const heading = document.createElement('h3');
      heading.textContent = block.text;
      return heading;
    }
    case 'list': {
      const list = document.createElement('ul');
      for (const item of block.items) {
        const li = document.createElement('li');
        li.append(renderInline(item));
        list.append(li);
      }
      return list;
    }
    case 'code': {
      const wrapper = document.createElement('div');
      wrapper.className = 'docs__code';
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'docs__copy docs__copy--code';
      copy.textContent = 'Copy';
      copy.addEventListener('click', () => {
        void copyWithFeedback(copy, block.code);
      });
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = block.code;
      pre.append(code);
      wrapper.append(copy, pre);
      return wrapper;
    }
    case 'table': {
      const table = document.createElement('table');
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const cell of block.head) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = cell;
        headRow.append(th);
      }
      thead.append(headRow);
      const tbody = document.createElement('tbody');
      for (const row of block.rows) {
        const tr = document.createElement('tr');
        for (const cell of row) {
          const td = document.createElement('td');
          td.append(renderInline(cell));
          tr.append(td);
        }
        tbody.append(tr);
      }
      table.append(thead, tbody);
      return table;
    }
    case 'note': {
      const note = document.createElement('aside');
      note.className = 'docs__note';
      note.append(renderInline(block.text));
      return note;
    }
  }
}

function topicToText(topic: DocTopic): string {
  const lines: string[] = [`# ${topic.title}`, '', topic.summary, ''];
  for (const block of topic.blocks) {
    switch (block.kind) {
      case 'p':
        lines.push(block.text, '');
        break;
      case 'h':
        lines.push(`## ${block.text}`, '');
        break;
      case 'list':
        for (const item of block.items) lines.push(`- ${item}`);
        lines.push('');
        break;
      case 'code':
        lines.push('```', block.code, '```', '');
        break;
      case 'table':
        lines.push(
          `| ${block.head.join(' | ')} |`,
          `| ${block.head.map(() => '---').join(' | ')} |`,
        );
        for (const row of block.rows) lines.push(`| ${row.join(' | ')} |`);
        lines.push('');
        break;
      case 'note':
        lines.push(`> ${block.text}`, '');
        break;
    }
  }
  return lines.join('\n').trim();
}

export interface DocsDrawer {
  open(topicId?: string): void;
  close(): void;
  toggle(): void;
  readonly isOpen: boolean;
}

export function mountDocsDrawer(): DocsDrawer {
  const root = document.createElement('div');
  root.id = 'docs';
  root.className = 'docs';
  root.hidden = true;

  const backdrop = document.createElement('div');
  backdrop.className = 'docs__backdrop';
  backdrop.addEventListener('click', () => close());

  const panel = document.createElement('div');
  panel.className = 'docs__panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'docs-title');
  panel.tabIndex = -1;

  const header = document.createElement('header');
  header.className = 'docs__header';

  const titleWrap = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'docs__eyebrow';
  eyebrow.textContent = 'Reference';
  const title = document.createElement('h2');
  title.id = 'docs-title';
  title.textContent = 'Camera Lab docs';
  titleWrap.append(eyebrow, title);

  const headerActions = document.createElement('div');
  headerActions.className = 'docs__header-actions';
  const copyAll = document.createElement('button');
  copyAll.type = 'button';
  copyAll.className = 'docs__copy';
  copyAll.textContent = 'Copy all';
  copyAll.addEventListener('click', () => {
    void copyWithFeedback(copyAll, DOC_TOPICS.map(topicToText).join('\n\n---\n\n'));
  });
  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'docs__close';
  closeButton.textContent = 'Close';
  closeButton.addEventListener('click', () => close());
  headerActions.append(copyAll, closeButton);
  header.append(titleWrap, headerActions);

  const body = document.createElement('div');
  body.className = 'docs__body';

  const nav = document.createElement('nav');
  nav.className = 'docs__nav';
  nav.setAttribute('aria-label', 'Documentation topics');

  const groups = new Map<string, DocTopic[]>();
  for (const topic of DOC_TOPICS) {
    const group = groups.get(topic.group);
    if (group) group.push(topic);
    else groups.set(topic.group, [topic]);
  }
  for (const [groupName, topics] of groups) {
    const group = document.createElement('div');
    group.className = 'docs__group';
    const label = document.createElement('p');
    label.className = 'docs__group-label';
    label.textContent = groupName;
    group.append(label);
    for (const topic of topics) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'docs__topic';
      button.dataset.topic = topic.id;
      button.textContent = topic.title;
      button.addEventListener('click', () => selectTopic(topic.id));
      group.append(button);
    }
    nav.append(group);
  }

  const content = document.createElement('div');
  content.id = 'docs-content';
  content.className = 'docs__content';
  content.tabIndex = -1;

  body.append(nav, content);
  panel.append(header, body);
  root.append(backdrop, panel);
  document.body.append(root);

  const trigger = document.querySelector<HTMLButtonElement>('#docs-open');
  if (trigger) {
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'docs');
    trigger.addEventListener('click', () => {
      if (root.hidden) open();
      else close();
    });
  }

  let currentTopicId = DOC_TOPICS[0]?.id ?? 'overview';
  let closeTimer: number | undefined;
  let openToken = 0;
  let lastFocus: HTMLElement | null = null;

  function selectTopic(topicId: string): void {
    const topic = DOC_TOPICS.find((candidate) => candidate.id === topicId) ?? DOC_TOPICS[0];
    if (!topic) return;
    currentTopicId = topic.id;
    for (const button of nav.querySelectorAll<HTMLButtonElement>('.docs__topic')) {
      const selected = button.dataset.topic === topic.id;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    }

    const topicHeader = document.createElement('div');
    topicHeader.className = 'docs__topic-header';
    const topicTitle = document.createElement('h2');
    topicTitle.textContent = topic.title;
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'docs__copy';
    copy.textContent = 'Copy topic';
    copy.addEventListener('click', () => {
      void copyWithFeedback(copy, topicToText(topic));
    });
    topicHeader.append(topicTitle, copy);

    const summary = document.createElement('p');
    summary.className = 'docs__summary';
    summary.textContent = topic.summary;

    const blocks = document.createElement('div');
    blocks.className = 'docs__blocks';
    for (const block of topic.blocks) blocks.append(renderBlock(block));

    content.replaceChildren(topicHeader, summary, blocks);
    content.scrollTop = 0;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [
      ...panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ];
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function open(topicId?: string): void {
    if (topicId) selectTopic(topicId);
    if (closeTimer !== undefined) {
      window.clearTimeout(closeTimer);
      closeTimer = undefined;
    }
    if (root.hidden) {
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : trigger;
    }
    openToken += 1;
    const token = openToken;
    root.hidden = false;
    document.body.classList.add('docs-open');
    requestAnimationFrame(() => {
      if (token !== openToken) return;
      root.classList.add('is-open');
      closeButton.focus();
    });
    window.removeEventListener('keydown', onKeyDown);
    window.addEventListener('keydown', onKeyDown);
  }

  function close(): void {
    if (root.hidden) return;
    openToken += 1;
    root.classList.remove('is-open');
    document.body.classList.remove('docs-open');
    window.removeEventListener('keydown', onKeyDown);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    closeTimer = window.setTimeout(() => {
      root.hidden = true;
      closeTimer = undefined;
      (lastFocus ?? trigger)?.focus();
      lastFocus = null;
    }, reduced ? 0 : 180);
  }

  selectTopic(currentTopicId);

  return {
    open,
    close,
    toggle: () => {
      if (root.hidden) open();
      else close();
    },
    get isOpen() {
      return !root.hidden;
    },
  };
}
