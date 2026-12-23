import { expect, test, type Page } from '@playwright/test';
import { openLab, cameraState, playerState } from './helpers';
import type { CameraLabState } from './camera-lab';

interface StressPosition {
  name: string;
  px: number;
  pz: number;
  tightSpace?: boolean;
}

interface OrbitSample {
  sampleAz: number;
  sampleEl: number;
  state: CameraLabState;
}

const POSITIONS: StressPosition[] = [
  { name: 'tall pillar (-11, 3)', px: -9.5, pz: 3 },
  { name: 'tall pillar (11.5, 5.5)', px: 10, pz: 5.5 },
  { name: 'tall pillar (-5.6, -10.5)', px: -4.1, pz: -10.5 },
  { name: 'tall pillar (5.6, -10.5)', px: 4.1, pz: -10.5 },
  { name: 'back wall', px: 0, pz: 14.2 },
  { name: 'ramp', px: -7.5, pz: -2 },
  { name: 'NPC', px: 6.5, pz: 1.5 },
  { name: 'arch slot', px: 0, pz: -10.5, tightSpace: true },
];

const ELEVATIONS = [8, 25];
const AZIMUTH_STEP = 15;
const MIN_OUTSIDE_TIGHT_DISTANCE = 1.2;

async function sampleOrbit(page: Page): Promise<OrbitSample[]> {
  return page.evaluate(
    async ({ elevations, step }) => {
      const lab = window.__cameraLab!;
      const samples: OrbitSample[] = [];
      for (const elevation of elevations) {
        for (let azimuth = 0; azimuth < 360; azimuth += step) {
          lab.setRotation(azimuth, elevation);
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          samples.push({
            sampleAz: azimuth,
            sampleEl: elevation,
            state: lab.getState(),
          });
        }
      }
      return samples;
    },
    { elevations: ELEVATIONS, step: AZIMUTH_STEP },
  );
}

function assertFiniteState(sample: OrbitSample, position: StressPosition): void {
  const { state, sampleAz, sampleEl } = sample;
  const label = `${position.name} el=${sampleEl} az=${sampleAz}`;
  for (const [name, value] of [
    ['distance', state.distance],
    ['fovDeg', state.fovDeg],
    ['azimuthDeg', state.azimuthDeg],
    ['elevationDeg', state.elevationDeg],
    ['followTarget.x', state.followTarget.x],
    ['followTarget.y', state.followTarget.y],
    ['followTarget.z', state.followTarget.z],
  ] as const) {
    expect(Number.isFinite(value), `${label} ${name} is not finite: ${value}`).toBe(true);
  }
}

test.describe('camera stress orbit', () => {
  test.describe.configure({ timeout: 120_000 });

  for (const position of POSITIONS) {
    test(`${position.name} survives a full orbit`, async ({ page }) => {
      const url = `/?mode=third&az=0&el=${ELEVATIONS[0]}&px=${position.px}&pz=${position.pz}`;
      await openLab(page, url);

      const player = await playerState(page);
      await expect
        .poll(async () => {
          const state = await cameraState(page);
          return Math.hypot(state.followTarget.x - player.x, state.followTarget.z - player.z);
        })
        .toBeLessThan(0.5);

      if (position.tightSpace) {
        await expect.poll(async () => (await cameraState(page)).tightSpace).toBe(true);
      }

      const samples = await sampleOrbit(page);
      expect(samples.length).toBe((360 / AZIMUTH_STEP) * ELEVATIONS.length);

      for (const sample of samples) {
        assertFiniteState(sample, position);
      }

      if (position.tightSpace) {
        for (const sample of samples) {
          expect(
            sample.state.tightSpace,
            `${position.name} el=${sample.sampleEl} az=${sample.sampleAz} left tight space`,
          ).toBe(true);
        }
        return;
      }

      for (const sample of samples) {
        if (sample.state.distance < MIN_OUTSIDE_TIGHT_DISTANCE) {
          expect(
            sample.state.avatarHidden,
            `${position.name} distance ${sample.state.distance.toFixed(2)} at el=${sample.sampleEl} az=${sample.sampleAz} without hiding the avatar`,
          ).toBe(true);
        }
      }
    });
  }
});
