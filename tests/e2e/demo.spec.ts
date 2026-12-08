import { expect, test } from '@playwright/test';
import './camera-lab';
import { cameraState, openLab, playerState } from './helpers';

test('shows a centered loading screen until the first frame', async ({ page }) => {
  await page.route('**/src/main.ts*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    await route.continue();
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const loading = page.locator('#loading');
  expect(await loading.isVisible()).toBe(true);
  await expect(loading.getByText('Loading Camera Lab')).toBeVisible();

  const content = await page.locator('.loading__content').boundingBox();
  const viewport = page.viewportSize()!;
  expect(content).not.toBeNull();
  expect(Math.abs(content!.x + content!.width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(content!.y + content!.height / 2 - viewport.height / 2)).toBeLessThan(2);

  await expect(loading).toHaveClass(/is-hidden/, { timeout: 20_000 });
  await expect(loading).toBeHidden();
});

test('shows the boxed FPS readout and chart in the stats panel', async ({ page }) => {
  await openLab(page);

  const hero = page.locator('.stats-hero');
  await expect(hero).toBeVisible();
  await expect(page.locator('.stats-hero__value')).toHaveText(/^\d+$/);

  const chart = await page.locator('.stats-hero__chart').boundingBox();
  expect(chart).not.toBeNull();
  expect(chart!.width).toBeGreaterThan(200);
  expect(chart!.height).toBeGreaterThan(40);

  await expect(page.locator('.stats-panel .tp-lblv_l', { hasText: /^FPS/ })).toHaveCount(0);
});

test('exercises every camera mode', async ({ page }) => {
  await openLab(page);
  expect((await cameraState(page)).mode).toBe('third-person');

  await page.getByRole('button', { name: 'First person' }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('first-person');
  await expect(page.getByRole('button', { name: 'First person' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'Isometric' }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('isometric');

  await page.getByRole('button', { name: 'Cinematic' }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('cinematic');

  await page.getByRole('button', { name: 'Third person' }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('third-person');
});

test('first person starts looking where the player faces', async ({ page }) => {
  await openLab(page, '/?mode=third&az=90&el=12');

  await page.getByRole('button', { name: 'First person' }).click();
  await expect.poll(async () => (await cameraState(page)).isFirstPerson).toBe(true);
  await expect.poll(async () => Math.abs((await cameraState(page)).elevationDeg)).toBeLessThan(2);

  const state = await cameraState(page);
  const player = await playerState(page);
  const expectedAzimuth = ((player.heading * 180) / Math.PI + 180 + 360) % 360;
  const actualAzimuth = ((state.azimuthDeg % 360) + 360) % 360;
  const difference = Math.abs(actualAzimuth - expectedAzimuth);
  expect(Math.min(difference, 360 - difference)).toBeLessThan(2);
});

test('squeezes the camera inside the arch slot', async ({ page }) => {
  await openLab(page, '/?mode=third&px=0&pz=-10.5');

  await expect.poll(async () => (await cameraState(page)).tightSpace).toBe(true);
  await expect.poll(async () => (await cameraState(page)).distance).toBeLessThan(4);
  const state = await cameraState(page);
  expect(state.mode).toBe('third-person');
  expect(state.fovDeg).toBeGreaterThan(55);
});

test('squeezes the camera between the close pillars', async ({ page }) => {
  await openLab(page, '/?mode=third&px=5.1&pz=6.5');

  await expect.poll(async () => (await cameraState(page)).tightSpace).toBe(true);
  await expect.poll(async () => (await cameraState(page)).distance).toBeLessThan(4);
  const state = await cameraState(page);
  expect(state.mode).toBe('third-person');
  expect(state.fovDeg).toBeGreaterThan(55);
});

test('frames the NPC over the shoulder during conversation', async ({ page }) => {
  await openLab(page, '/?px=4.5&pz=1.5');

  const talk = page.getByRole('button', { name: 'Talk to NPC' });
  await expect(talk).toBeEnabled();
  await talk.click();

  await expect.poll(async () => (await cameraState(page)).dialogue).toBe(true);
  await expect.poll(async () => (await cameraState(page)).fovDeg, { timeout: 10_000 }).toBeCloseTo(
    48,
    0,
  );
  await expect(page.getByRole('button', { name: 'End conversation' })).toBeVisible();

  await page.getByRole('button', { name: 'End conversation' }).click();
  await expect.poll(async () => (await cameraState(page)).dialogue, {
    timeout: 15_000,
  }).toBe(false);
});

test('auto-rotate changes the camera azimuth', async ({ page }) => {
  await openLab(page);
  const before = (await cameraState(page)).azimuthDeg;

  await page.getByLabel('Auto-rotate').check();
  await expect
    .poll(async () => Math.abs((await cameraState(page)).azimuthDeg - before), {
      timeout: 5000,
    })
    .toBeGreaterThan(1);
});

test('focus lock and release are observable', async ({ page }) => {
  await openLab(page);

  await page.getByRole('button', { name: 'Focus nearest' }).click();
  await expect.poll(async () => (await cameraState(page)).focusTargetId).not.toBeNull();

  await page.getByRole('button', { name: 'Release focus' }).click();
  await expect.poll(async () => (await cameraState(page)).focusTargetId).toBeNull();
});

test('restores the mode from the URL', async ({ page }) => {
  await openLab(page, '/?mode=iso');
  expect((await cameraState(page)).mode).toBe('isometric');
});

test('disables auto-rotate under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await expect(page.getByLabel('Auto-rotate')).toBeDisabled();
});
