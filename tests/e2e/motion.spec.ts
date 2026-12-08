import { expect, test, type Page } from '@playwright/test';
import './camera-lab';
import { openLab } from './helpers';

/**
 * Root-mean-square length of the shake offset over `frames` rendered frames. The ambient clock
 * advances at most 0.1 s per frame, so 30 frames cover about 3 s of shake whatever the frame rate.
 */
function shakeRms(page: Page, frames = 30): Promise<number> {
  return page.evaluate(
    (count) =>
      new Promise<number>((resolve) => {
        let sum = 0;
        let seen = 0;
        const sample = (): void => {
          const offset = window.__cameraLab!.lastShakeOffset;
          sum += offset.x * offset.x + offset.y * offset.y + offset.z * offset.z;
          seen += 1;
          if (seen < count) requestAnimationFrame(sample);
          else resolve(Math.sqrt(sum / seen));
        };
        requestAnimationFrame(sample);
      }),
    frames,
  );
}

test('strain above zero raises the shake offset', async ({ page }) => {
  test.setTimeout(90_000);
  await openLab(page);
  const baseline = await shakeRms(page);

  await page.evaluate(() => window.__cameraLab!.setStrain(1));
  await expect
    .poll(() => page.evaluate(() => window.__cameraLab!.strain), { timeout: 30_000 })
    .toBeGreaterThan(0.95);

  const strained = await shakeRms(page);
  expect(strained).toBeGreaterThan(baseline * 1.5);
});

test('reduced motion sets motionScale to zero', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  expect(await page.evaluate(() => window.__cameraLab!.motionScale)).toBe(0);
});

test('motionScale is one when motion is not reduced', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openLab(page);
  expect(await page.evaluate(() => window.__cameraLab!.motionScale)).toBe(1);
});

test('reduced motion turns off all camera shake, including the Shake action', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await expect(page.getByRole('button', { name: 'Shake', exact: true })).toBeDisabled();
  await page.evaluate(() => window.__cameraLab!.shake());
  expect(await shakeRms(page, 10)).toBe(0);
});

test('the Body mount button toggles the forced body mount', async ({ page }) => {
  await openLab(page);
  const button = page.getByRole('button', { name: 'Body mount', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__cameraLab!.bodyMountOverride)).toBeNull();

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => window.__cameraLab!.bodyMountOverride)).toBe(true);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__cameraLab!.bodyMountOverride)).toBeNull();
});

test('the Body mount button is disabled under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await expect(page.getByRole('button', { name: 'Body mount', exact: true })).toBeDisabled();
});
