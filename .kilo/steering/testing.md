# Testing and Browser Matrix

> Applies when: changing tests, `playwright.config.ts`, CI, or verifying a visual change.

## Local gates

- `pnpm typecheck`: strict TypeScript.
- `pnpm test`: Vitest plus fast-check property tests. Unit tests live beside the module.
- `pnpm test:e2e`: Playwright against the Vite server on 127.0.0.1:4173.
- `pnpm build:demo` and `pnpm build:lib`: production and library builds.

Run the smallest gate that covers the change, then `/verify` before handing back.

## Playwright projects

`playwright.config.ts` defines:

- `chromium`: bundled Playwright Chromium with software WebGL.
- `chrome`: installed Google Chrome (`channel: 'chrome'`).
- `firefox`: bundled Firefox with forced WebGL prefs.
- `opera`: added only when `OPERA_PATH` is set. Playwright has no Opera channel.

Install missing bundled browsers with `pnpm exec playwright install chromium firefox`. Chrome and Opera are branded system installs. The shared `openLab` helper skips a project when the browser cannot create a WebGL context outside CI. In CI it fails the run, so a skip is not a pass. Do not report a browser pass you did not run.

## Four-angle visual check

After a visual change, capture front, right, back and low or close views. Use the demo HUD and `window.__cameraLab.setMode` / `setPreset` to reach each view, or Playwright screenshots. Check:

- The scene renders with no new console errors.
- The avatar stays framed in third person and hidden in first person.
- Props do not clip, jitter or pop between angles.
- Occlusion pulls the camera in front of geometry instead of through it.
- The HUD has no dead buttons or overflow at the tested viewport.

Record the URL state and viewport with each capture. Do not judge scale from a single screenshot; compare against the avatar height.

## CI notes

`.github/workflows/camera-lab-ci.yml` runs typecheck, tests, both builds, the docs build and the package check. Its e2e job installs chromium and firefox and runs only those two projects under xvfb, so the `chrome` and `opera` projects run only on a local machine. A CI change that adds a project must install its browser or narrow the project list explicitly. Never leave a CI run that silently skips a browser.
