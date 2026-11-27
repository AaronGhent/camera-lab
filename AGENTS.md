# Camera Lab: Agent Guidance

Kilo loads this file at session start. The detailed direction lives in `.kilo/steering/`. Read the matching file before the work, not after.

## Project

Camera Lab is a composable camera system: an engine-agnostic TypeScript core (`CameraRig`), adapters for Babylon.js, three.js and PlayCanvas, and a Vite Babylon demo that exercises the pipeline. The demo world is a harness, not the product.

## Steering index

| Read before the task | File |
| --- | --- |
| Camera core, engine adapters, demo, player, creature | `.kilo/steering/camera-lab.md` |
| Tests, Playwright browsers, visual captures, CI | `.kilo/steering/testing.md` |
| Input, movement, keybindings, HUD hints | `.kilo/steering/controls.md` |
| HUD copy, README or docs prose, code comments | `.kilo/steering/anti-slop.md` |

Project skill: `.kilo/skills/camera-lab/SKILL.md`. Load it with the skill tool for change recipes and verification steps.

## Commands

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build:demo
pnpm build:lib
pnpm build:all
pnpm docs:dev
pnpm docs:build
```

`/verify` runs typecheck, Vitest and both builds. `/visual-check` runs the four-angle browser check.

## Non-negotiables

- Keep `src/engine/camera/core` free of engine, DOM and game imports. Engine code belongs in `babylonjs/`, `three/` or `playcanvas/`.
- New engines implement `CameraRigBackend` and reuse `CameraRig`; do not fork the pipeline.
- Public angles are degrees; internal math is radians. `deltaTime` is seconds and clamps at 100 ms.
- The orchestrator owns the camera. Never call `camera.attachControl()` in new code.
- A subsystem that throws is skipped for that frame; keep the try/catch isolation.
- Every mode and HUD action must work in the demo. Remove dead controls.
- Use pnpm only. Do not add runtime dependencies without asking.

## Verification

`pnpm typecheck && pnpm test` is the minimum for a code change. Camera math changes need property tests. Browser-facing changes need `pnpm test:e2e` and a visual check. Do not claim a test count, frame rate or browser pass without running it.

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout or code comments work, read `.kilo/skills/antislop/SKILL.md` (core), then the skill for the task:
- UI / visual: `.kilo/skills/antislop-ui/SKILL.md`
- Copy & text: `.kilo/skills/antislop-copywriting/SKILL.md`
- People: `.kilo/skills/antislop-human/SKILL.md`
- Mobile / responsive: `.kilo/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `.kilo/skills/antislop-code/SKILL.md`

The project filter in `.kilo/steering/anti-slop.md` is operative for this repo. Resolve the mode as the core's "Two Usage Modes" section requires: explicit session instruction first, then global preference, then ask. Say `antislop active: <mode> (<source>).` once when the mode is resolved.
<!-- antislop:end -->
