// Measures the CameraRig frame cost with a deterministic mock backend.
// Run `pnpm build:lib` before this script.

import { performance } from 'node:perf_hooks';
import { CameraRig } from '../lib/core.js';

const backend = {
  getFollowPosition: () => ({ x: 0, y: 0, z: 0 }),
  getFollowHeadingDeg: () => 0,
  setFollowVisible: () => {},
  applyFrame: () => {},
  resolveOcclusion: (desired) => desired,
};
const input = {
  getMouseDeltaX: () => 0.1,
  getMouseDeltaY: () => 0.05,
  isAiming: () => false,
};

const FRAMES = 3000;
const SAMPLES = 7;

function measure() {
  const rig = new CameraRig(backend, input);
  for (let i = 0; i < 300; i += 1) rig.update(1 / 60);
  const start = performance.now();
  for (let i = 0; i < FRAMES; i += 1) rig.update(1 / 60);
  return ((performance.now() - start) * 1000) / FRAMES;
}

for (let i = 0; i < 3; i += 1) measure();
const samples = Array.from({ length: SAMPLES }, measure).sort((a, b) => a - b);
const median = samples[Math.floor(samples.length / 2)];
const budget = 200;
console.log(
  `CameraRig frame: ${median.toFixed(2)} us median, ${samples[0].toFixed(2)} us best, ${samples.at(-1).toFixed(2)} us worst (budget ${budget} us)`,
);
if (median > budget) {
  console.error(`CameraRig benchmark regressed: ${median.toFixed(2)} us exceeds ${budget} us`);
  process.exit(1);
}
