import { expect, test, type Page } from '@playwright/test';

interface CameraLabState {
  mode: string;
  cycleStep: string;
  azimuthDeg: number;
  focusTargetId: string | null;
}

declare global {
  interface Window {
    __cameraLab?: {
      isReady: true;
      getState(): CameraLabState;
      setMode(mode: 'third' | 'first' | 'iso' | 'cinematic'): void;
      setAutoRotate(enabled: boolean): void;
    };
  }
}

async function openLab(page: Page, url = '/'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__cameraLab?.isReady === true, undefined, {
    timeout: 20_000,
  });
}

function state(page: Page): Promise<CameraLabState> {
  return page.evaluate(() => window.__cameraLab!.getState());
}

test('exercises every camera mode', async ({ page }) => {
  await openLab(page);
  expect((await state(page)).mode).toBe('third-person');

  await page.getByRole('button', { name: 'First person' }).click();
  expect((await state(page)).mode).toBe('first-person');
  await expect(page.getByRole('button', { name: 'First person' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.getByRole('button', { name: 'Isometric' }).click();
  expect((await state(page)).mode).toBe('isometric');

  await page.getByRole('button', { name: 'Cinematic' }).click();
  expect((await state(page)).mode).toBe('cinematic');

  await page.getByRole('button', { name: 'Third person' }).click();
  expect((await state(page)).mode).toBe('third-person');
});

test('auto-rotate changes the camera azimuth', async ({ page }) => {
  await openLab(page);
  const before = (await state(page)).azimuthDeg;

  await page.getByLabel('Auto-rotate').check();
  await page.waitForTimeout(700);
  const after = (await state(page)).azimuthDeg;

  expect(Math.abs(after - before)).toBeGreaterThan(1);
});

test('focus lock and release are observable', async ({ page }) => {
  await openLab(page);

  await page.getByRole('button', { name: 'Focus nearest' }).click();
  await expect.poll(async () => (await state(page)).focusTargetId).not.toBeNull();

  await page.getByRole('button', { name: 'Release focus' }).click();
  await expect.poll(async () => (await state(page)).focusTargetId).toBeNull();
});

test('restores the mode from the URL', async ({ page }) => {
  await openLab(page, '/?mode=iso');
  expect((await state(page)).mode).toBe('isometric');
});

test('disables auto-rotate under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await expect(page.getByLabel('Auto-rotate')).toBeDisabled();
});
