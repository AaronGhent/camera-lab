import { expect, test } from '@playwright/test';
import { cameraState, openLab } from './helpers';

test('demo boots on a mobile viewport', async ({ page }) => {
  await openLab(page);
  const state = await cameraState(page);
  expect(state.mode).toBe('third-person');
  expect(Number.isFinite(state.distance)).toBe(true);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow).toBe(false);
});
