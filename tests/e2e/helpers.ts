import { test, type Page } from '@playwright/test';
import type { CameraLabPlayer, CameraLabState } from './camera-lab';

export async function openLab(page: Page, url = '/'): Promise<void> {
  const hasWebgl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  });
  test.skip(!hasWebgl, `${test.info().project.name} cannot create a WebGL context here`);
  await page.goto(url);
  await page.waitForFunction(() => window.__cameraLab?.isReady === true, undefined, {
    timeout: 20_000,
  });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export function cameraState(page: Page): Promise<CameraLabState> {
  return page.evaluate(() => window.__cameraLab!.getState());
}

export function playerState(page: Page): Promise<CameraLabPlayer> {
  return page.evaluate(() => window.__cameraLab!.getPlayer());
}
