import { describe, expect, it } from 'vitest';
import {
  CameraRig,
  type CameraFrame,
  type CameraRigBackend,
  type CameraRigInput,
} from './CameraRig';
import { CameraMode } from './types';

const backend: CameraRigBackend = {
  getFollowPosition: () => ({ x: 0, y: 0, z: 0 }),
  getFollowHeadingDeg: () => 0,
  setFollowVisible: () => {},
  applyFrame: (_frame: CameraFrame) => {},
  resolveOcclusion: (desired) => desired,
};

const input: CameraRigInput = {
  getMouseDeltaX: () => 1,
  getMouseDeltaY: () => 0.5,
  isAiming: () => false,
};

describe('CameraRig soak', () => {
  it('stays finite through repeated mode, profile and plugin changes', () => {
    const rig = new CameraRig(backend, input, { getWaterLevel: () => 2 });
    const modes = [
      CameraMode.ThirdPerson,
      CameraMode.FirstPerson,
      CameraMode.Isometric,
      CameraMode.Cinematic,
      CameraMode.ThirdPerson,
    ];
    for (let i = 0; i < 5000; i += 1) {
      if (i % 120 === 0) rig.setMode(modes[(i / 120) % modes.length], 0.1);
      if (i % 300 === 0) {
        const id = `plugin-${i}`;
        rig.addPlugin({ id, afterPosition: (state) => void state });
        rig.removePlugin(id);
      }
      rig.update(1 / 60);
    }
    expect(rig.events.listenerCount('pluginError')).toBe(0);
    expect(Number.isFinite(rig.getFollowTargetWorldPosition().x)).toBe(true);
    expect(Number.isFinite(rig.isUnderwater() ? 1 : 0)).toBe(true);
    rig.dispose();
  });
});
