import { expect, test } from '@playwright/test';
import './camera-lab';
import { openLab, playerState } from './helpers';

test('stands on the dais', async ({ page }) => {
  await openLab(page);
  const player = await playerState(page);
  expect(player.y).toBeGreaterThan(0.3);
});

test('cannot stand inside a prop', async ({ page }) => {
  await openLab(page, '/?px=-7.5&pz=7.5');
  const player = await playerState(page);
  const distance = Math.hypot(player.x + 7.5, player.z - 7.5);
  expect(distance).toBeGreaterThan(0.9);
});

test('jumps onto the ramp platform', async ({ page }) => {
  await openLab(page, '/?mode=third&az=90&el=12&px=-6.6&pz=-2');

  await page.keyboard.down('w');
  await page.keyboard.down('Space');

  await expect.poll(
    async () => {
      const player = await playerState(page);
      return player.x < -8.2 && player.y > 0.6;
    },
    { timeout: 4000 },
  ).toBe(true);

  await page.keyboard.up('Space');
  await page.keyboard.up('w');

  await expect.poll(async () => (await playerState(page)).grounded, {
    timeout: 4000,
  }).toBe(true);
  const player = await playerState(page);
  expect(player.y).toBeGreaterThan(0.6);
});

test('crouches under the low arch bar', async ({ page }) => {
  await openLab(page, '/?mode=third&px=0&pz=-8.5');

  await page.keyboard.down('c');
  await page.keyboard.down('w');

  await expect.poll(
    async () => {
      const player = await playerState(page);
      return player.z < -11.2 && player.crouch > 0.5;
    },
    { timeout: 12000 },
  ).toBe(true);

  await page.keyboard.up('w');
  await page.keyboard.up('c');
  const player = await playerState(page);
  expect(player.height).toBeLessThan(2.8);
});

test('moves the player while W is held', async ({ page }) => {
  await openLab(page);
  const before = await playerState(page);

  await page.keyboard.down('w');
  await expect.poll(
    async () => {
      const current = await playerState(page);
      return Math.hypot(current.x - before.x, current.z - before.z);
    },
    { timeout: 5000 },
  ).toBeGreaterThan(1.5);

  const after = await playerState(page);
  expect(after.speed).toBeGreaterThan(0);
  await page.keyboard.up('w');
});

test('jumps and lands', async ({ page }) => {
  await openLab(page);

  await page.keyboard.down('Space');
  await expect.poll(async () => (await playerState(page)).grounded, {
    timeout: 3000,
  }).toBe(false);
  await page.keyboard.up('Space');
  await expect.poll(async () => (await playerState(page)).grounded, {
    timeout: 5000,
  }).toBe(true);
  const landed = await playerState(page);
  const ground = await page.evaluate(
    (player) => window.__cameraLab!.getGroundHeight(player.x, player.z),
    landed,
  );
  expect(landed.y).toBeCloseTo(ground, 1);
});

test('holding C crouches and checks the crouch toggle after a pointer click', async ({ page }) => {
  await openLab(page);
  const crouchToggle = page.locator('#crouch');

  await crouchToggle.click();
  await crouchToggle.click();
  await expect(crouchToggle).not.toBeChecked();

  await page.keyboard.down('c');
  await expect.poll(async () => (await playerState(page)).crouch, {
    timeout: 3000,
  }).toBeGreaterThan(0.5);
  await expect(crouchToggle).toBeChecked();

  await page.keyboard.up('c');
  await expect.poll(async () => (await playerState(page)).crouch, {
    timeout: 3000,
  }).toBeLessThan(0.1);
  await expect(crouchToggle).not.toBeChecked();
});
