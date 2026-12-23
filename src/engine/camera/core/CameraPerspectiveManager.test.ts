import { describe, expect, it, vi } from 'vitest';
import { CameraPerspectiveManager } from './CameraPerspectiveManager';
import { CameraEventEmitter } from './CameraEvents';
import { PerspectivePreferenceStore } from './PerspectivePreferenceStore';
import { CameraMode, type Perspective, type VehicleRootProvider } from './types';

function memoryStore(initial?: Perspective): PerspectivePreferenceStore {
  const values = new Map<string, string>();
  if (initial) values.set('test.perspective', JSON.stringify(initial));
  return new PerspectivePreferenceStore({
    storage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
    },
    storageKey: 'test.perspective',
  });
}

function makeHost() {
  return {
    setMode: vi.fn<(modeName: string, transitionDuration?: number) => void>(),
    setVehicleRootProvider: vi.fn<(provider: VehicleRootProvider | null) => void>(),
  };
}

describe('CameraPerspectiveManager', () => {
  it('loads the persisted perspective and falls back to third person', () => {
    expect(new CameraPerspectiveManager(makeHost(), memoryStore()).getActivePerspective())
      .toBe(CameraMode.ThirdPerson);
    expect(
      new CameraPerspectiveManager(makeHost(), memoryStore(CameraMode.Isometric))
        .getActivePerspective(),
    ).toBe(CameraMode.Isometric);
  });

  it('cycles ThirdPerson -> FirstPerson -> Isometric -> ThirdPerson', () => {
    const host = makeHost();
    const manager = new CameraPerspectiveManager(host, memoryStore());

    manager.cyclePerspective();
    expect(manager.getActivePerspective()).toBe(CameraMode.FirstPerson);
    manager.cyclePerspective();
    expect(manager.getActivePerspective()).toBe(CameraMode.Isometric);
    manager.cyclePerspective();
    expect(manager.getActivePerspective()).toBe(CameraMode.ThirdPerson);

    expect(host.setMode).toHaveBeenCalledTimes(3);
  });

  it('refuses invalid perspective values', () => {
    const host = makeHost();
    const manager = new CameraPerspectiveManager(host, memoryStore());

    expect(manager.setPerspective(CameraMode.Aim)).toBe(false);
    expect(manager.getActivePerspective()).toBe(CameraMode.ThirdPerson);
    expect(host.setMode).not.toHaveBeenCalled();
  });

  it('enters and exits vehicle context, restoring the retained perspective', () => {
    const host = makeHost();
    const manager = new CameraPerspectiveManager(host, memoryStore(CameraMode.FirstPerson));
    const provider: VehicleRootProvider = () => null;

    manager.enterVehicleContext(provider);
    expect(manager.isInVehicleContext).toBe(true);
    expect(host.setVehicleRootProvider).toHaveBeenLastCalledWith(provider);
    expect(host.setMode).toHaveBeenCalledWith(CameraMode.Vehicle, 0.4);

    manager.exitVehicleContext(0.25);
    expect(manager.isInVehicleContext).toBe(false);
    expect(host.setVehicleRootProvider).toHaveBeenLastCalledWith(null);
    expect(host.setMode).toHaveBeenLastCalledWith(CameraMode.FirstPerson, 0.25);
  });

  it('waits for a host transitionCompleted event before applying the queued perspective', () => {
    const events = new CameraEventEmitter();
    let transitioning = false;
    const setMode = vi.fn((_modeName: string, duration = 0) => {
      transitioning = duration > 0;
    });
    const host = {
      setMode,
      events,
      get isTransitioning() {
        return transitioning;
      },
    };
    const manager = new CameraPerspectiveManager(host, memoryStore());

    manager.enterVehicleContext(() => null);
    manager.setPerspective(CameraMode.FirstPerson);
    expect(setMode).toHaveBeenCalledTimes(1);

    transitioning = false;
    events.emit('transitionCompleted', {});
    expect(setMode).toHaveBeenLastCalledWith(CameraMode.FirstPerson, 0);
  });

  it('keeps only the latest request made during a contextual transition', () => {
    let manager: CameraPerspectiveManager;
    const host = makeHost();
    host.setMode.mockImplementation((modeName) => {
      if (modeName !== CameraMode.Vehicle) return;
      // Simulate input arriving while the contextual transition is still open.
      manager.setPerspective(CameraMode.FirstPerson);
      manager.setPerspective(CameraMode.Isometric);
    });

    manager = new CameraPerspectiveManager(host, memoryStore());
    manager.enterVehicleContext(() => null);

    const applied = host.setMode.mock.calls.map(([mode]) => mode);
    expect(applied).toContain(CameraMode.Vehicle);
    expect(applied).toContain(CameraMode.Isometric);
    expect(applied).not.toContain(CameraMode.FirstPerson);
    expect(manager.getActivePerspective()).toBe(CameraMode.Isometric);
  });
});
