import { expect, test } from '@playwright/test';
import { cameraState, openLab } from './helpers';

test('demo boots and switches camera modes', async ({ page }) => {
  await openLab(page);
  expect((await cameraState(page)).mode).toBe('third-person');

  await page.getByRole('button', { name: 'First person', exact: true }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('first-person');
  await page.getByRole('button', { name: 'Third person', exact: true }).click();
  await expect.poll(async () => (await cameraState(page)).mode).toBe('third-person');
});
