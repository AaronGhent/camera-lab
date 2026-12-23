import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { ThreeXRRuntime } from './ThreeXRRuntime';
import type { XRStereoFrame } from '../core/XRRig';

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
});

const installXR = (supported = true): { ended: () => void; sessionEnd: () => void } => {
  const listeners = new Map<string, (() => void)[]>();
  const session = {
    addEventListener: (type: string, listener: () => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    removeEventListener: (type: string, listener: () => void) => {
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== listener));
    },
    end: vi.fn(async () => {
      for (const listener of listeners.get('end') ?? []) listener();
    }),
  };
  const xr = {
    isSessionSupported: vi.fn(async () => supported),
    requestSession: vi.fn(async () => session),
  };
  Object.defineProperty(globalThis, 'navigator', { value: { xr }, configurable: true });
  return {
    ended: () => {
      for (const listener of listeners.get('end') ?? []) listener();
    },
    sessionEnd: () => {
      void session.end();
    },
  };
};

const createRenderer = () => {
  const calls: string[] = [];
  const renderer = {
    xr: {
      enabled: false,
      setReferenceSpaceType: vi.fn((mode: string) => calls.push(`space:${mode}`)),
      setFramebufferScaleFactor: vi.fn((scale: number) => calls.push(`scale:${scale}`)),
      setSession: vi.fn(async () => {
        calls.push('session');
      }),
      getCamera: () => ({
        position: { x: 0, y: 1.6, z: 2 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
      }),
    },
  };
  return { renderer: renderer as unknown as WebGLRenderer, calls, raw: renderer };
};

describe('ThreeXRRuntime', () => {
  it('starts, emits stereo frames, and ends the session', async () => {
    installXR();
    const { renderer, calls, raw } = createRenderer();
    const frames: XRStereoFrame[] = [];
    const onSessionEnd = vi.fn();
    const runtime = new ThreeXRRuntime(renderer, {
      onFrame: (frame) => frames.push(frame),
      onSessionEnd,
      framebufferScaleFactor: 1.5,
    });

    expect(await runtime.isSupported()).toBe(true);
    expect(await runtime.start()).toBe(true);
    expect(runtime.active).toBe(true);
    expect(raw.xr.enabled).toBe(true);
    expect(calls).toContain('space:local-floor');
    expect(calls).toContain('scale:1.5');

    const upright = runtime.update();
    expect(upright?.headPosition).toEqual({ x: 0, y: 1.6, z: 2 });
    expect(upright?.left.position.x).not.toBeCloseTo(upright?.right.position.x ?? 0);

    runtime.snapTurn(1);
    const turned = runtime.update();
    expect(turned?.headPosition.z).toBeLessThan(upright?.headPosition.z ?? 0);
    expect(frames).toHaveLength(3);

    await runtime.end();
    expect(runtime.active).toBe(false);
    expect(raw.xr.enabled).toBe(false);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });

  it('reports unsupported environments without throwing', async () => {
    installXR(false);
    const { renderer } = createRenderer();
    const runtime = new ThreeXRRuntime(renderer);
    expect(await runtime.isSupported()).toBe(false);
    expect(runtime.update()).toBeNull();
  });

  it('handles the browser ending the session', async () => {
    const control = installXR();
    const { renderer } = createRenderer();
    const onSessionEnd = vi.fn();
    const runtime = new ThreeXRRuntime(renderer, { onSessionEnd });
    await runtime.start();
    control.ended();
    expect(runtime.active).toBe(false);
    expect(onSessionEnd).toHaveBeenCalledTimes(1);
  });
});
