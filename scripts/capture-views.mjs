import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Still captures of the demo for review. Each view opens a fresh page under a fake clock, and the
// render loop advances in fixed 16 ms steps, so two runs with the same state produce the same
// pixels. Headed Chrome keeps WebGL on the workstation GPU instead of software rendering.
//
// Usage: node scripts/capture-views.mjs --state head|off|on --out capture/<folder>

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 4176;
const baseUrl = `http://127.0.0.1:${port}`;
const VIEW = { width: 1920, height: 1080 };
const FRAME_MS = 16;
const SETTLE_FRAMES = 240;
const CLOCK_START = Date.UTC(2026, 0, 1);

const ONLY = option('only')?.split(',');
const VIEWS = [
  { slug: 'front', azimuthDeg: 0, elevationDeg: 15, preset: 'medium' },
  { slug: 'right', azimuthDeg: 90, elevationDeg: 15, preset: 'medium' },
  { slug: 'back', azimuthDeg: 180, elevationDeg: 15, preset: 'medium' },
  { slug: 'low', azimuthDeg: 0, elevationDeg: 3, preset: 'medium' },
  { slug: 'close', azimuthDeg: 0, elevationDeg: 15, preset: 'close' },
];

const STATES = new Set(['head', 'off', 'on']);

function option(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const state = option('state');
const outOption = option('out');
if (!STATES.has(state) || !outOption) {
  console.error('usage: node scripts/capture-views.mjs --state head|off|on --out <dir>');
  process.exit(2);
}
const outDir = path.resolve(root, outOption);

// Dev overlays only. The HUD stays visible so overflow can be checked. Transitions are off so
// the screenshot does not depend on real time.
const CAPTURE_CSS = `
  #stats, .tp-dfwv { display: none !important; }
  *, *::before, *::after { transition: none !important; animation: none !important; }
`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A headed window smaller than the viewport makes Chrome crop screenshots, so the framing changes
// with the window size. Fullscreen keeps the window at the screen size, and the size check in
// captureView refuses any capture that is not exactly the viewport.
async function goFullscreen(page) {
  const cdp = await page.context().newCDPSession(page);
  const { windowId } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'fullscreen' } });
  await page.waitForFunction(
    () => window.outerWidth === window.screen.width && window.outerHeight === window.screen.height,
    undefined,
    { timeout: 10_000 },
  );
  await sleep(300);
}

// Real-time pauses between frames let background shader compilation finish before the final frame.
async function advance(page, frames, pauseMs = 0) {
  for (let i = 0; i < frames; i += 1) {
    await page.clock.runFor(FRAME_MS);
    if (pauseMs > 0) await sleep(pauseMs);
  }
}

async function waitForReady(page) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await page.evaluate(() => window.__cameraLab?.isReady === true)) return;
    await sleep(100);
  }
  throw new Error('window.__cameraLab never became ready');
}

async function captureView(browser, view) {
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await goFullscreen(page);
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

  await page.clock.install({ time: CLOCK_START });
  await page.clock.pauseAt(CLOCK_START + 1000);
  const query = `/?mode=third&az=${view.azimuthDeg}&el=${view.elevationDeg}`;
  await page.goto(`${baseUrl}${query}`, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: CAPTURE_CSS });
  await waitForReady(page);
  await page.waitForLoadState('networkidle');
  await advance(page, 30);

  await page.evaluate(
    ({ azimuthDeg, elevationDeg, preset, mount }) => {
      const api = window.__cameraLab;
      api.setMode('third');
      api.setRotation(azimuthDeg, elevationDeg);
      api.setPreset(preset);
      if (mount) api.setBodyMount(true);
    },
    {
      azimuthDeg: view.azimuthDeg,
      elevationDeg: view.elevationDeg,
      preset: view.preset,
      mount: state === 'on',
    },
  );
  await advance(page, SETTLE_FRAMES, 60);
  // Frames are issued faster than the GPU draws them. Wait for the queue to drain and give the
  // compositor time to show the last frame, so the screenshot always shows the same frame.
  await page.evaluate(() => {
    const canvas = document.querySelector('#scene');
    const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
    gl?.finish();
  });
  await sleep(500);

  const readout = await page.evaluate(() => {
    const api = window.__cameraLab;
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl
      ? debug
        ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER)
      : null;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const overflow = [];
    for (const element of document.querySelectorAll('body *')) {
      if (element.closest('canvas, #stats, .tp-dfwv')) continue;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right > viewportWidth + 1 || rect.bottom > viewportHeight + 1 || rect.left < -1 || rect.top < -1) {
        overflow.push({
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: String(element.className).slice(0, 80),
          rect: [rect.left, rect.top, rect.right, rect.bottom].map((value) => Math.round(value)),
        });
        if (overflow.length >= 25) break;
      }
    }
    const shake = api.lastShakeOffset ?? null;
    return {
      renderer,
      camera: api.getState(),
      player: api.getPlayer(),
      lastShakeOffset: shake,
      strain: api.strain ?? null,
      motionScale: api.motionScale ?? null,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      overflow,
    };
  });

  const session = await context.newCDPSession(page);
  const shot = await session.send('Page.captureScreenshot', { format: 'png' });
  const png = Buffer.from(shot.data, 'base64');
  const pngWidth = png.readUInt32BE(16);
  const pngHeight = png.readUInt32BE(20);
  if (pngWidth !== VIEW.width || pngHeight !== VIEW.height || readout.innerWidth !== VIEW.width || readout.innerHeight !== VIEW.height) {
    throw new Error(view.slug + ': capture is ' + pngWidth + 'x' + pngHeight + ' with a ' + readout.innerWidth + 'x' + readout.innerHeight + ' viewport, expected ' + VIEW.width + 'x' + VIEW.height);
  }
  const pngFile = path.join(outDir, `${view.slug}.png`);
  writeFileSync(pngFile, png);
  const repeats = [];
  for (let k = 0; k < 2; k += 1) {
    await sleep(1000);
    const again = await session.send('Page.captureScreenshot', { format: 'png' });
    repeats.push(createHash('sha256').update(Buffer.from(again.data, 'base64')).digest('hex').slice(0, 12));
  }

  await context.close();
  return {
    view: view.slug,
    state,
    url: `${baseUrl}${query}`,
    setup: { mode: 'third', azimuthDeg: view.azimuthDeg, elevationDeg: view.elevationDeg, preset: view.preset },
    viewport: { ...VIEW, innerWidth: readout.innerWidth, innerHeight: readout.innerHeight },
    webglRenderer: readout.renderer,
    camera: readout.camera,
    player: readout.player,
    lastShakeOffset: readout.lastShakeOffset,
    strain: readout.strain,
    motionScale: readout.motionScale,
    consoleErrors,
    hudOverflow: readout.overflow,
    pngFile: path.relative(root, pngFile),
    pngSha256: createHash('sha256').update(png).digest('hex'),
    repeatScreenshotSha256: repeats,
  };
}

const server = await createServer({
  root,
  logLevel: 'warn',
  server: { host: '127.0.0.1', port, strictPort: true },
});
await server.listen();
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: ['--window-position=0,0', '--force-device-scale-factor=1'],
});

try {
  const records = [];
  for (const view of VIEWS.filter((v) => !ONLY || ONLY.includes(v.slug))) {
    const record = await captureView(browser, view);
    writeFileSync(path.join(outDir, `${view.slug}.json`), JSON.stringify(record, null, 2));
    records.push(record);
    console.log(
      `${state} ${view.slug}: ${record.pngSha256.slice(0, 12)} ` +
        `errors=${record.consoleErrors.length} overflow=${record.hudOverflow.length} ` +
        `renderer=${record.webglRenderer}`,
    );
  }
  writeFileSync(
    path.join(outDir, 'index.json'),
    JSON.stringify({ state, generatedAt: new Date().toISOString(), viewport: VIEW, views: records }, null, 2),
  );
} finally {
  await browser.close();
  await server.close();
}
