import { test, type Page } from '@playwright/test';
import type { CameraLabPlayer, CameraLabState } from './camera-lab';

export async function openLab(page: Page, url = '/'): Promise<void> {
  const hasWebgl = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  });
  if (!hasWebgl) {
    const project = test.info().project.name;
    // A skip is not a pass. In CI a browser without WebGL must fail the run.
    if (process.env.CI) throw new Error(`${project} cannot create a WebGL context in CI`);
    test.skip(true, `${project} cannot create a WebGL context here`);
  }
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
