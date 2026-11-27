import { expect, test } from '@playwright/test';
import './camera-lab';
import { openLab } from './helpers';

test('opens the docs drawer and switches topics', async ({ page }) => {
  await openLab(page);

  const trigger = page.getByRole('button', { name: 'Docs', exact: true });
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Camera Lab docs' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Overview', exact: true })).toBeVisible();

  await dialog.getByRole('button', { name: 'Camera modes', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Camera modes', exact: true })).toBeVisible();
  await expect(dialog.getByText('Six modes share one orchestrator.')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('copies a topic to the clipboard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard assertions run in Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openLab(page);

  await page.getByRole('button', { name: 'Docs', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Camera Lab docs' });
  await dialog.getByRole('button', { name: 'Camera modes', exact: true }).click();
  await dialog.getByRole('button', { name: 'Copy topic', exact: true }).click();

  await expect(dialog.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Camera modes');
  expect(text).toContain('cycleThirdPerson');
});
