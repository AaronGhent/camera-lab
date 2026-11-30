import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const captureDir = path.join(root, 'capture');
const segmentsDir = path.join(captureDir, 'segments');
const framesDir = path.join(captureDir, 'frames');
const masterPath = path.join(captureDir, 'master.webm');
const reportPath = path.join(captureDir, 'report.json');
const port = 4175;
const baseUrl = `http://127.0.0.1:${port}`;

const VIEW = { width: 1920, height: 1080 };
const FPS = 30;
const CRF_VALUES = [18, 21, 23, 25];
const FRAME_TIMES = [8, 18, 28];
const skipEncode = process.argv.includes('--skip-encode');

const SEGMENTS = [
  {
    slug: 'third-person',
    title: 'Third person',
    subtitle: 'Orbit, then close, medium and far presets.',
    url: '/?mode=third&px=1.5&pz=4&az=225&el=12',
    run: async (page) => {
      await call(page, 'setMode', 'third');
      await call(page, 'setRotation', 225, 12);
      await page.waitForTimeout(1400);
      await call(page, 'setRotation', 248, 12);
      await page.waitForTimeout(1800);
      for (const preset of ['close', 'medium', 'far']) {
        await call(page, 'setPreset', preset);
        await page.waitForTimeout(1100);
      }
    },
  },
  {
    slug: 'first-person',
    title: 'First person',
    subtitle: 'Eye height, avatar hidden.',
    url: '/?mode=third&px=2&pz=-4',
    run: async (page) => {
      await call(page, 'setMode', 'first');
      await call(page, 'setRotation', -130, 5);
      await page.waitForTimeout(3200);
    },
  },
  {
    slug: 'isometric',
    title: 'Isometric',
    subtitle: 'The same target from above.',
    url: '/?mode=third&px=1.5&pz=4&az=225&el=12',
    run: async (page) => {
      await call(page, 'setMode', 'iso');
      await page.waitForTimeout(3200);
    },
  },
  {
    slug: 'cinematic',
    title: 'Cinematic',
    subtitle: 'The directed camera takes over.',
    url: '/?mode=cinematic',
    run: async (page) => {
      await page.waitForTimeout(3500);
    },
  },
  {
    slug: 'squeeze-tunnel',
    title: 'Squeeze tunnel',
    subtitle: 'The camera pulls in as the tunnel narrows.',
    url: '/?mode=third&px=0&pz=-7.2',
    run: async (page) => {
      await page.locator('#scene').click({ position: { x: VIEW.width / 2, y: VIEW.height / 2 } });
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1800);
      await page.keyboard.up('KeyW');
      await page.waitForTimeout(900);
    },
  },
  {
    slug: 'dialogue',
    title: 'Dialogue over the shoulder',
    subtitle: 'Talk to the NPC and hold the framing.',
    url: '/?px=4.5&pz=1.5',
    trimStartExtra: 0.55,
    run: async (page) => {
      await page.waitForFunction(
        () => {
          const button = document.querySelector('#talk');
          return button instanceof HTMLButtonElement && !button.disabled;
        },
        undefined,
        { timeout: 10_000 },
      );
      await page.getByRole('button', { name: 'Talk to NPC' }).click();
      await waitForState(page, 'dialogue', true, 10_000);
      await page.waitForTimeout(3400);
    },
  },
  {
    slug: 'focus-shake',
    title: 'Focus, shake, release',
    subtitle: 'Lock on, absorb the impact, return control.',
    url: '/?mode=third',
    run: async (page) => {
      await call(page, 'focusNearest');
      await page.waitForTimeout(1800);
      await call(page, 'shake');
      await page.waitForTimeout(1400);
      await call(page, 'releaseFocus');
      await page.waitForTimeout(1300);
    },
  },
  {
    slug: 'movement',
    title: 'Movement',
    subtitle: 'Run, jump and crouch through the demo world.',
    url: '/?mode=third&px=0&pz=6',
    run: async (page) => {
      await page.locator('#scene').click({ position: { x: VIEW.width / 2, y: VIEW.height / 2 } });
      await page.keyboard.down('ShiftLeft');
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(1500);
      await page.keyboard.press('Space');
      await page.waitForTimeout(800);
      await page.keyboard.up('KeyW');
      await page.keyboard.up('ShiftLeft');
      await page.waitForTimeout(300);
      await page.keyboard.down('KeyC');
      await page.waitForTimeout(1200);
      await page.keyboard.up('KeyC');
      await page.waitForTimeout(400);
    },
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function installOverlay(page, segment, index) {
  const kickerText = `${String(index + 1).padStart(2, '0')} / ${String(SEGMENTS.length).padStart(2, '0')}`;
  await page.evaluate(
    ({ title, subtitle, kickerText: kicker }) => {
      let style = document.getElementById('capture-style');
      if (!style) {
        style = document.createElement('style');
        style.id = 'capture-style';
        document.head.appendChild(style);
      }
      style.textContent = `
        #stats, .hint { display: none !important; }
        #capture-caption {
          position: fixed;
          left: 48px;
          bottom: 148px;
          max-width: 820px;
          padding: 18px 26px 20px 24px;
          background: rgba(6, 8, 10, 0.64);
          border-left: 4px solid #b7c6cf;
          border-radius: 2px;
          box-shadow: 0 12px 34px rgba(0, 0, 0, 0.38);
          color: #ffffff;
          font-family: 'Arimo', system-ui, -apple-system, 'Segoe UI', sans-serif;
          text-shadow: 0 2px 10px rgba(0, 0, 0, 0.85);
          z-index: 40;
          pointer-events: none;
          animation: capture-caption-in 220ms ease both;
        }
        @keyframes capture-caption-in {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        #capture-caption .cap-kicker {
          margin-bottom: 6px;
          color: #b7c6cf;
          font-size: 14px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }
        #capture-caption .cap-title {
          font-size: 42px;
          font-weight: 700;
          letter-spacing: -0.01em;
          line-height: 1.05;
        }
        #capture-caption .cap-subtitle {
          margin-top: 8px;
          color: #d7dee3;
          font-size: 20px;
          font-weight: 400;
          line-height: 1.3;
        }
      `;
      let panel = document.getElementById('capture-caption');
      if (!panel) {
        panel = document.createElement('div');
        panel.id = 'capture-caption';
        panel.innerHTML =
          '<div class="cap-kicker"></div><div class="cap-title"></div><div class="cap-subtitle"></div>';
        document.body.appendChild(panel);
      }
      panel.querySelector('.cap-kicker').textContent = kicker;
      panel.querySelector('.cap-title').textContent = title;
      panel.querySelector('.cap-subtitle').textContent = subtitle;
    },
    { title: segment.title, subtitle: segment.subtitle, kickerText },
  );
}

async function call(page, method, ...args) {
  await page.evaluate(
    ({ methodName, methodArgs }) => {
      const api = window.__cameraLab;
      if (!api) throw new Error('window.__cameraLab is not ready');
      const fn = api[methodName];
      if (typeof fn !== 'function') throw new Error(`window.__cameraLab.${methodName} is missing`);
      fn(...methodArgs);
    },
    { methodName: method, methodArgs: args },
  );
}

async function waitForState(page, key, expected, timeout) {
  await page.waitForFunction(
    ({ stateKey, value }) => window.__cameraLab?.getState()[stateKey] === value,
    { stateKey: key, value: expected },
    { timeout },
  );
}

async function waitForServer(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  throw new Error(`Vite did not answer at ${url}: ${lastError?.message ?? 'timeout'}`);
}

async function goFullscreen(page) {
  const cdp = await page.context().newCDPSession(page);
  const { windowId } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', {
    windowId,
    bounds: { windowState: 'fullscreen' },
  });
  await page.waitForFunction(
    () =>
      window.outerWidth === window.screen.width &&
      window.outerHeight === window.screen.height,
    undefined,
    { timeout: 5_000 },
  );
  await page.waitForTimeout(250);
}

async function warmUp(browser) {
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  await goFullscreen(page);
  try {
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__cameraLab?.isReady === true, undefined, {
      timeout: 30_000,
    });
    const gpu = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
      if (!gl) return null;
      const debug = gl.getExtension('WEBGL_debug_renderer_info');
      return {
        version: gl.getParameter(gl.VERSION),
        vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      };
    });
    if (!gpu) {
      throw new Error(
        'Chrome could not create a WebGL context. No display or GPU is available for capture.',
      );
    }
    console.log(`WebGL: ${gpu.version} | ${gpu.vendor} | ${gpu.renderer}`);
    if (/swiftshader|software/i.test(`${gpu.vendor} ${gpu.renderer}`)) {
      console.warn('Warning: Chrome is using a software WebGL renderer.');
    }
    await sleep(400);
  } finally {
    await context.close();
  }
}

async function recordSegment(browser, segment, index) {
  const context = await browser.newContext({
    viewport: VIEW,
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
    recordVideo: { dir: segmentsDir, size: VIEW },
  });

  const page = await context.newPage();
  const video = page.video();
  if (!video) throw new Error(`Video recording did not start for segment ${segment.slug}`);
  await goFullscreen(page);

  const startedAt = Date.now();
  let readyAt = startedAt;
  try {
    await page.goto(`${baseUrl}${segment.url}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__cameraLab?.isReady === true, undefined, {
      timeout: 30_000,
    });
    readyAt = Date.now();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined))),
        ),
    );
    await installOverlay(page, segment, index);
    await page.waitForTimeout(500);
    await segment.run(page);
    await page.waitForTimeout(250);
  } finally {
    const elapsed = (Date.now() - startedAt) / 1000;
    await context.close();
    const rawPath = await video.path();
    const target = path.join(
      segmentsDir,
      `segment-${String(index + 1).padStart(2, '0')}-${segment.slug}.webm`,
    );
    if (!existsSync(rawPath)) {
      throw new Error(`Segment ${segment.slug} produced no video at ${rawPath}`);
    }
    renameSync(rawPath, target);
    const duration = probe(target).duration;
    const preStart = Math.max(0, Math.min(0.8, duration - elapsed));
    const readyOffset = (readyAt - startedAt) / 1000;
    const trimStart = Math.min(
      duration - 1,
      preStart + readyOffset + 0.3 + (segment.trimStartExtra ?? 0),
    );
    const trimEnd = Math.max(trimStart + 0.5, duration - 0.15);
    console.log(
      `Recorded ${path.basename(target)}: ${duration.toFixed(2)}s raw, ` +
        `${(trimEnd - trimStart).toFixed(2)}s content (trim ${trimStart.toFixed(2)}-${trimEnd.toFixed(2)})`,
    );
    return { file: target, duration, trimStart, trimEnd, readyOffset, preStart };
  }
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`);
  }
  return result;
}

function probe(file) {
  const result = run('ffprobe', [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    file,
  ]);
  const data = JSON.parse(result.stdout);
  const video = data.streams.find((stream) => stream.codec_type === 'video');
  if (!video) throw new Error(`No video stream in ${file}`);
  const rate = (value) => {
    if (!value || value === '0/0') return 0;
    const [num, den] = value.split('/').map(Number);
    return den ? num / den : num;
  };
  return {
    duration: Number(data.format.duration),
    size: statSync(file).size,
    bitrate: Number(data.format.bit_rate) || Number(video.bit_rate) || 0,
    width: video.width,
    height: video.height,
    fps: rate(video.avg_frame_rate) || rate(video.r_frame_rate),
    codec: video.codec_name,
  };
}

function quality(reference, candidate, filter) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'info',
      '-i',
      reference,
      '-i',
      candidate,
      '-lavfi',
      `[0:v][1:v]${filter}`,
      '-f',
      'null',
      '-',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 },
  );
  const text = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  if (filter === 'ssim') {
    const match = text.match(/All:\s*([0-9.]+)/);
    if (match) return Number(match[1]);
  } else {
    const match = text.match(/average:\s*([0-9.]+|inf)/);
    if (match) return match[1] === 'inf' ? Infinity : Number(match[1]);
  }
  return null;
}

function formatMB(bytes) {
  return (bytes / 1_000_000).toFixed(2);
}

try {
  rmSync(segmentsDir, { recursive: true, force: true });
  rmSync(framesDir, { recursive: true, force: true });
  mkdirSync(segmentsDir, { recursive: true });
  mkdirSync(framesDir, { recursive: true });
  rmSync(masterPath, { force: true });
  rmSync(reportPath, { force: true });
  for (const name of readdirSync(captureDir)) {
    if (name.endsWith('.mp4')) rmSync(path.join(captureDir, name), { force: true });
  }

  const server = await createServer({
    root,
    logLevel: 'warn',
    server: { host: '127.0.0.1', port, strictPort: true },
  });
  await server.listen();
  await waitForServer(baseUrl);
  console.log(`Vite listening at ${baseUrl}`);

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    args: [
      '--window-position=0,0',
      '--force-device-scale-factor=1',
    ],
  });

  try {
    await warmUp(browser);

    const segmentRecords = [];
    for (let index = 0; index < SEGMENTS.length; index += 1) {
      segmentRecords.push(await recordSegment(browser, SEGMENTS[index], index));
    }

    console.log('Encoding master.webm');
    const inputs = segmentRecords.flatMap((record) => ['-i', record.file]);
    const trims = segmentRecords
      .map((record, index) => {
        const start = record.trimStart.toFixed(6);
        const end = record.trimEnd.toFixed(6);
        return (
          `[${index}:v]setpts=PTS-STARTPTS,trim=start=${start}:end=${end},` +
          `setpts=PTS-STARTPTS[v${index}]`
        );
      })
      .join(';');
    const concatInputs = segmentRecords.map((_, index) => `[v${index}]`).join('');
    const masterFilter =
      `${trims};${concatInputs}concat=n=${segmentRecords.length}:v=1:a=0,` +
      `fps=${FPS},scale=${VIEW.width}:${VIEW.height}:flags=lanczos,format=yuv420p[out]`;
    run('ffmpeg', [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      ...inputs,
      '-filter_complex',
      masterFilter,
      '-map',
      '[out]',
      '-c:v',
      'libvpx-vp9',
      '-crf',
      '18',
      '-b:v',
      '0',
      '-row-mt',
      '1',
      '-cpu-used',
      '4',
      '-an',
      masterPath,
    ]);

    const master = probe(masterPath);
    const masterFps = master.fps;
    const candidates = [];

    if (!skipEncode) {
      for (const crf of CRF_VALUES) {
        const name = `camera-lab-crf${crf}.mp4`;
        const output = path.join(captureDir, name);
        console.log(`Encoding ${name}`);
        run('ffmpeg', [
          '-y',
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          masterPath,
          '-vf',
          `fps=${FPS},format=yuv420p`,
          '-c:v',
          'libx264',
          '-preset',
          'veryslow',
          '-tune',
          'animation',
          '-crf',
          String(crf),
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-an',
          output,
        ]);

        const info = probe(output);
        const aligned =
          Math.abs(info.fps - masterFps) < 0.01 &&
          info.width === master.width &&
          info.height === master.height;
        let ssim = null;
        let psnr = null;
        if (aligned) {
          ssim = quality(masterPath, output, 'ssim');
        } else {
          psnr = quality(masterPath, output, 'psnr');
        }
        if (ssim === null && psnr === null) {
          psnr = quality(masterPath, output, 'psnr');
        }

        for (const time of FRAME_TIMES) {
          const frameName = `crf${crf}-${String(time).padStart(2, '0')}s.jpg`;
          run('ffmpeg', [
            '-y',
            '-hide_banner',
            '-loglevel',
            'error',
            '-ss',
            String(time),
            '-i',
            output,
            '-frames:v',
            '1',
            '-q:v',
            '2',
            path.join(framesDir, frameName),
          ]);
        }

        candidates.push({
          crf,
          file: output,
          name,
          sizeBytes: info.size,
          sizeMB: Number(formatMB(info.size)),
          bitrateBps: info.bitrate,
          duration: info.duration,
          width: info.width,
          height: info.height,
          fps: info.fps,
          ssim,
          psnr,
          frames: FRAME_TIMES.map(
            (time) => path.join(framesDir, `crf${crf}-${String(time).padStart(2, '0')}s.jpg`),
          ),
        });
        console.log(
          `CRF ${crf}: ${formatMB(info.size)} MB, ${(info.bitrate / 1_000_000).toFixed(2)} Mbps, ` +
            (ssim !== null ? `SSIM ${ssim.toFixed(5)}` : `PSNR ${psnr?.toFixed(2)} dB`),
        );
      }
    }

    const report = {
      generatedAt: new Date().toISOString(),
      baseUrl,
      view: VIEW,
      targetFps: FPS,
      master: { file: masterPath, ...master },
      segments: segmentRecords.map((record, index) => {
        const info = probe(record.file);
        return {
          index: index + 1,
          slug: SEGMENTS[index].slug,
          file: record.file,
          recordedDuration: info.duration,
          trimStart: record.trimStart,
          trimEnd: record.trimEnd,
          contentDuration: record.trimEnd - record.trimStart,
          width: info.width,
          height: info.height,
          fps: info.fps,
          sizeBytes: info.size,
          bitrateBps: info.bitrate,
        };
      }),
      candidates,
    };
    writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`\nWrote ${path.relative(root, reportPath)}`);
    console.log(`Master: ${path.relative(root, masterPath)} (${master.duration.toFixed(2)}s)`);
  } finally {
    await browser.close();
    await server.close();
  }
} catch (error) {
  console.error(`\ncapture-demo failed: ${error.message}`);
  process.exitCode = 1;
}
