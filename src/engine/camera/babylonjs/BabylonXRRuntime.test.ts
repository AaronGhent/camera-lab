import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebXRDefaultExperience, type Scene } from '@babylonjs/core';
import { BabylonXRRuntime } from './BabylonXRRuntime';

const originalCreateAsync = WebXRDefaultExperience.CreateAsync;

afterEach(() => {
  WebXRDefaultExperience.CreateAsync = originalCreateAsync;
});

describe('BabylonXRRuntime', () => {
  it('starts a Babylon XR session and emits a stereo frame', async () => {
    const endObservers: (() => void)[] = [];
    const experience = {
      baseExperience: {
        camera: {
          globalPosition: { x: 1, y: 1.6, z: 3 },
          rotationQuaternion: { x: 0, y: 0, z: 0, w: 1 },
        },
        sessionManager: {
          onXRSessionEnded: {
            add: (listener: () => void) => {
              endObservers.push(listener);
              return listener;
            },
            remove: vi.fn(),
          },
        },
        enterXRAsync: vi.fn(async () => undefined),
        exitXRAsync: vi.fn(async () => undefined),
      },
      dispose: vi.fn(),
    };
    WebXRDefaultExperience.CreateAsync = vi.fn(async () => experience) as never;
    const frames: unknown[] = [];
    const runtime = new BabylonXRRuntime({} as Scene, {
      onFrame: (frame) => frames.push(frame),
    });

    expect(await runtime.start()).toBe(true);
    expect(runtime.active).toBe(true);
    expect(experience.baseExperience.enterXRAsync).toHaveBeenCalledWith(
      'immersive-vr',
      'local-floor',
      undefined,
      expect.objectContaining({ optionalFeatures: expect.any(Array) }),
    );
    expect(runtime.lastFrame?.headPosition).toEqual({ x: 1, y: 1.6, z: 3 });
    expect(frames).toHaveLength(1);

    await runtime.end();
    expect(experience.baseExperience.exitXRAsync).toHaveBeenCalledTimes(1);
    expect(runtime.active).toBe(false);

    runtime.dispose();
    expect(experience.dispose).toHaveBeenCalledTimes(1);
  });

  it('disposes the experience when creation or entry fails', async () => {
    const experience = {
      baseExperience: {
        enterXRAsync: vi.fn(async () => {
          throw new Error('no headset');
        }),
        exitXRAsync: vi.fn(async () => undefined),
      },
      dispose: vi.fn(),
    };
    WebXRDefaultExperience.CreateAsync = vi.fn(async () => experience) as never;
    const runtime = new BabylonXRRuntime({} as Scene);
    expect(await runtime.start()).toBe(false);
    expect(runtime.lastError?.message).toBe('no headset');
    expect(experience.dispose).toHaveBeenCalledTimes(1);
  });
});
