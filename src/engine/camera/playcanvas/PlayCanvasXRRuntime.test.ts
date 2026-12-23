import { describe, expect, it, vi } from 'vitest';
import type { AppBase, Entity } from 'playcanvas';
import { PlayCanvasXRRuntime } from './PlayCanvasXRRuntime';

const createEntity = (x = 0.4, y = 1.7, z = -1) => ({
  getPosition: () => ({ x, y, z }),
  getRotation: () => ({ x: 0, y: 0, z: 0, w: 1 }),
});

const createApp = () => {
  const listeners = new Map<string, (() => void)[]>();
  const xr = {
    active: false,
    camera: createEntity(0, 1.6, 0) as Entity | null,
    isAvailable: vi.fn(() => true),
    start: vi.fn(
      (
        _camera: unknown,
        _type: string,
        _space: string,
        options?: { callback?: (error: Error | null) => void },
      ) => {
        options?.callback?.(null);
      },
    ),
    end: vi.fn(() => {
      for (const listener of listeners.get('end') ?? []) listener();
    }),
    on: vi.fn((event: string, listener: () => void) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return {};
    }),
    off: vi.fn((event: string, listener: () => void) => {
      listeners.set(event, (listeners.get(event) ?? []).filter((entry) => entry !== listener));
    }),
  };
  return { app: { xr } as unknown as AppBase, xr };
};

describe('PlayCanvasXRRuntime', () => {
  it('starts through XrManager and samples the active XR camera', async () => {
    const { app, xr } = createApp();
    const camera = { entity: createEntity() } as unknown as Entity;
    const frames: unknown[] = [];
    const runtime = new PlayCanvasXRRuntime(app, camera, {
      framebufferScaleFactor: 1.25,
      onFrame: (frame) => frames.push(frame),
    });

    expect(await runtime.isSupported()).toBe(true);
    expect(await runtime.start()).toBe(true);
    expect(runtime.active).toBe(true);
    expect(xr.start).toHaveBeenCalledTimes(1);
    expect(xr.start.mock.calls[0]?.[1]).toBe('immersive-vr');
    expect(xr.start.mock.calls[0]?.[2]).toBe('local-floor');
    expect(xr.start.mock.calls[0]?.[3]?.framebufferScaleFactor).toBe(1.25);

    expect(runtime.lastFrame?.headPosition).toEqual({ x: 0, y: 1.6, z: 0 });
    expect(frames).toHaveLength(1);

    await runtime.end();
    expect(xr.end).toHaveBeenCalledTimes(1);
    expect(runtime.active).toBe(false);
  });

  it('reports a failed session start', async () => {
    const { app, xr } = createApp();
    xr.start.mockImplementation((_camera, _type, _space, options) => {
      options?.callback?.(new Error('denied'));
    });
    const runtime = new PlayCanvasXRRuntime(app, createEntity() as unknown as Entity);
    expect(await runtime.start()).toBe(false);
    expect(runtime.active).toBe(false);
    expect(runtime.lastError?.message).toContain('failed');
  });
});
