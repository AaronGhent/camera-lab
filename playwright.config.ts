import { defineConfig, devices, type Project } from '@playwright/test';

/**
 * Software WebGL so the demo renders on headless CI machines without a GPU.
 * Chromium only. Firefox uses its own GL stack and needs working drivers.
 */
const CHROMIUM_GPU_ARGS = ['--use-gl=angle', '--use-angle=swiftshader'];

/**
 * Playwright has no Opera channel. Opera is opt-in via OPERA_PATH because its
 * software WebGL path is slow enough to miss short polling windows.
 */
const operaBinary = process.env.OPERA_PATH;

const projects: Project[] = [
  {
    name: 'chromium',
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: { args: CHROMIUM_GPU_ARGS },
    },
  },
  {
    name: 'chrome',
    use: {
      ...devices['Desktop Chrome'],
      channel: 'chrome',
      launchOptions: { args: CHROMIUM_GPU_ARGS },
    },
  },
  {
    name: 'firefox',
    use: {
      ...devices['Desktop Firefox'],
      // Headless Firefox on Linux has no WebGL. CI runs headed under Xvfb.
      headless: !process.env.CI,
      firefoxUserPrefs: {
        'webgl.disabled': false,
        'webgl.force-enabled': true,
        'gfx.webrender.software': true,
      },
    },
  },
  {
    name: 'webkit',
    testMatch: '**/matrix.spec.ts',
    use: {
      ...devices['Desktop Safari'],
    },
  },
  {
    name: 'mobile',
    testMatch: '**/mobile.spec.ts',
    use: {
      ...devices['Pixel 7'],
    },
  },
];

if (operaBinary) {
  projects.push({
    name: 'opera',
    use: {
      ...devices['Desktop Chrome'],
      launchOptions: {
        executablePath: operaBinary,
        args: CHROMIUM_GPU_ARGS,
      },
    },
  });
}

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? 'line' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    serviceWorkers: 'block',
    trace: 'off',
    video: 'off',
    screenshot: 'off',
  },
  projects,
  webServer: {
    command: 'pnpm exec vite --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
