import { expect, test, type Page } from '@playwright/test';

interface ExampleState {
  mode: string;
  position: { x: number; y: number; z: number };
  fov: number;
}

declare global {
  interface Window {
    __cameraLabExample?: { getState(): ExampleState };
  }
}

const examples = [
  { name: 'three.js', path: '/examples/three/' },
  { name: 'PlayCanvas', path: '/examples/playcanvas/' },
];

async function openExample(page: Page, path: string): Promise<void> {
  const hasWebgl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  });
  test.skip(!hasWebgl, `${test.info().project.name} cannot create a WebGL context here`);
  await page.goto(path);
  await page.waitForFunction(() => Boolean(window.__cameraLabExample), undefined, {
    timeout: 20_000,
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

function exampleState(page: Page): Promise<ExampleState> {
  return page.evaluate(() => window.__cameraLabExample!.getState());
}

function distanceFromOrigin(state: ExampleState): number {
  return Math.hypot(state.position.x, state.position.y, state.position.z);
}

for (const example of examples) {
  test(`${example.name} example exposes the shared HUD and dialogue`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await openExample(page, example.path);

    await expect(page.locator('.stats-hero')).toBeVisible();
    await expect(page.locator('.hud--bottom')).toBeVisible();
    await expect(page.locator('[data-mode="third"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.example-engine')).toHaveText(example.name);

    await page.getByRole('button', { name: 'Talk to NPC', exact: true }).click();
    await expect(page.locator('#end-talk')).toBeVisible();
    await page.getByRole('button', { name: 'End conversation', exact: true }).click();
    await expect(page.locator('#talk')).toBeVisible();

    await page.getByRole('button', { name: 'Focus nearest', exact: true }).click();
    await expect(page.locator('[data-stat="focus"]')).toHaveText('locked');

    expect(errors).toEqual([]);
  });

  test(`${example.name} example switches modes`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await openExample(page, example.path);

    const initial = await exampleState(page);
    expect(initial.mode).toBe('third-person');
    expect(Number.isFinite(initial.fov)).toBe(true);

    await page.keyboard.press('4');
    await expect.poll(async () => (await exampleState(page)).mode).toBe('first-person');

    await page.keyboard.press('3');
    await expect.poll(async () => (await exampleState(page)).mode).toBe('third-person');
    await expect
      .poll(async () => distanceFromOrigin(await exampleState(page)))
      .toBeGreaterThan(distanceFromOrigin(initial));
    expect(Number.isFinite((await exampleState(page)).fov)).toBe(true);

    expect(errors).toEqual([]);
  });
}
