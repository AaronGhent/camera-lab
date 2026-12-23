import { describe, expect, it } from 'vitest';
import {
  DEFAULT_XR_STEREO_RIG_SETTINGS,
  XRStereoRig,
  resolveXRStereoRigSettings,
} from './XRRig';
import { CameraRig } from './CameraRig';
import type { XRStereoFrame } from './XRRig';

const identity = { x: 0, y: 0, z: 0, w: 1 };
const yaw90 = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };

describe('XRStereoRig', () => {
  it('resolves defaults and clamps settings', () => {
    expect(resolveXRStereoRigSettings()).toEqual(DEFAULT_XR_STEREO_RIG_SETTINGS);
    const resolved = resolveXRStereoRigSettings({
      ipdMeters: 9,
      worldScale: 0,
      snapTurnDegrees: -5,
      vignetteStrength: 4,
      fovDeg: 500,
    });
    expect(resolved.ipdMeters).toBe(0.2);
    expect(resolved.worldScale).toBe(0.01);
    expect(resolved.snapTurnDegrees).toBe(0);
    expect(resolved.vignetteStrength).toBe(1);
    expect(resolved.fovDeg).toBe(179);
  });

  it('creates left and right eye frames with IPD separation', () => {
    const rig = new XRStereoRig({ ipdMeters: 0.064 });
    const frame = rig.frameFromHeadPose({
      position: { x: 0, y: 1.6, z: 0 },
      orientation: identity,
    });
    expect(frame.left.position.x).toBeCloseTo(-0.032, 6);
    expect(frame.right.position.x).toBeCloseTo(0.032, 6);
    expect(frame.left.target.z).toBeCloseTo(-1, 6);
    expect(frame.right.up).toEqual({ x: 0, y: 1, z: 0 });
    expect(frame.ipd).toBeCloseTo(0.064, 6);
  });

  it('rotates eye frames and head position with snap turn', () => {
    const rig = new XRStereoRig({ snapTurnDegrees: 90 });
    rig.snapTurn(1);
    const frame = rig.frameFromHeadPose({
      position: { x: 0, y: 1.6, z: 1 },
      orientation: identity,
    });
    expect(frame.headPosition.x).toBeCloseTo(1, 5);
    expect(frame.headPosition.z).toBeCloseTo(0, 5);
    expect(frame.left.target.x - frame.left.position.x).toBeCloseTo(-1, 5);
    expect(frame.left.target.z - frame.left.position.z).toBeCloseTo(0, 5);
  });

  it('rotates forward and up from a head quaternion', () => {
    const rig = new XRStereoRig();
    const frame = rig.frameFromHeadPose({
      position: { x: 0, y: 0, z: 0 },
      orientation: yaw90,
    });
    expect(frame.left.target.x - frame.left.position.x).toBeCloseTo(-1, 5);
    expect(frame.left.up.x).toBeCloseTo(0, 6);
    expect(frame.left.up.y).toBeCloseTo(1, 6);
    expect(frame.left.up.z).toBeCloseTo(0, 6);
  });

  it('recenters the head position and resets on reset', () => {
    const rig = new XRStereoRig();
    rig.frameFromHeadPose({ position: { x: 5, y: 1.6, z: 5 }, orientation: identity });
    rig.snapTurn(1);
    rig.recenter({ x: 1, y: 0, z: 2 });
    const frame = rig.frameFromHeadPose({
      position: { x: 5, y: 1.6, z: 5 },
      orientation: identity,
    });
    expect(frame.headPosition.x).toBeCloseTo(1, 5);
    expect(frame.headPosition.z).toBeCloseTo(2, 5);
    rig.reset();
    expect(rig.yawOffsetDeg).toBe(0);
  });

  it('forwards stereo frames through an optional backend', () => {
    const frames: XRStereoFrame[] = [];
    const backend = {
      getFollowPosition: () => ({ x: 0, y: 0, z: 0 }),
      getFollowHeadingDeg: () => 0,
      setFollowVisible: () => {},
      applyFrame: () => {},
      applyStereoFrame: (frame: XRStereoFrame) => frames.push(frame),
    };
    const rig = new CameraRig(backend, {
      getMouseDeltaX: () => 0,
      getMouseDeltaY: () => 0,
      isAiming: () => false,
    });
    const frame = new XRStereoRig().frameFromHeadPose({
      position: { x: 0, y: 1.6, z: 0 },
      orientation: identity,
    });
    expect(rig.applyStereoFrame(frame)).toBe(true);
    expect(frames).toHaveLength(1);

    const noStereo = new CameraRig(
      { ...backend, applyStereoFrame: undefined },
      { getMouseDeltaX: () => 0, getMouseDeltaY: () => 0, isAiming: () => false },
    );
    expect(noStereo.applyStereoFrame(frame)).toBe(false);
  });
});
