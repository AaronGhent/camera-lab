import { describe, expect, it, vi } from 'vitest';
import { CameraPipelineRuntime } from './CameraPipeline';
import type { CameraFrameState, CameraPipelineStage } from './types';

const makeState = (): CameraFrameState => ({
  position: { x: 1, y: 2, z: 3 },
  target: { x: 4, y: 5, z: 6 },
  followTarget: { x: 0, y: 0, z: 0 },
  headPosition: { x: 0, y: 3.2, z: 0 },
  fovDeg: 55,
  mode: 'third-person',
  isCinematic: false,
  isFirstPerson: false,
  underwater: false,
  underwaterDepth: 0,
});

describe('CameraPipelineRuntime', () => {
  it('runs plugins in registration order and named hooks before onStage', () => {
    const runtime = new CameraPipelineRuntime();
    const calls: string[] = [];
    runtime.addPlugin({
      id: 'a',
      afterProfile: () => calls.push('a:named'),
      onStage: (stage) => calls.push(`a:${stage}`),
    });
    runtime.addPlugin({ id: 'b', onStage: (stage) => calls.push(`b:${stage}`) });
    runtime.run('afterProfile', makeState(), 1 / 60);
    expect(calls).toEqual(['a:named', 'a:afterProfile', 'b:afterProfile']);
  });

  it('rolls back state and reports a failing hook once', () => {
    const errors: string[] = [];
    const runtime = new CameraPipelineRuntime({
      onError: (plugin, stage) => errors.push(`${plugin.id}:${stage}`),
    });
    const state = makeState();
    runtime.addPlugin({
      id: 'bad',
      afterPosition: (s) => {
        s.position.x = 99;
        s.underwater = true;
        throw new Error('boom');
      },
    });
    runtime.run('afterPosition', state, 1 / 60);
    runtime.run('afterPosition', state, 1 / 60);
    expect(state.position.x).toBe(1);
    expect(state.underwater).toBe(false);
    expect(errors).toEqual(['bad:afterPosition']);
  });

  it('disposes a replaced plugin but not the same instance', () => {
    const runtime = new CameraPipelineRuntime();
    const dispose = vi.fn();
    const plugin = { id: 'p', dispose };
    runtime.addPlugin(plugin);
    runtime.addPlugin(plugin);
    expect(dispose).not.toHaveBeenCalled();
    runtime.addPlugin({ id: 'p' });
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(runtime.plugins).toHaveLength(1);
  });

  it('runs every stage in the expected order', () => {
    const runtime = new CameraPipelineRuntime();
    const stages: CameraPipelineStage[] = [];
    runtime.addPlugin({ id: 'probe', onStage: (stage) => stages.push(stage) });
    const state = makeState();
    const order: CameraPipelineStage[] = [
      'afterProfile',
      'afterRotation',
      'afterFraming',
      'afterEffects',
      'afterFocus',
      'afterFirstPerson',
      'beforeUpdate',
      'afterSpline',
      'afterOcclusion',
      'afterAnimation',
      'afterDithering',
      'afterGround',
      'afterPosition',
    ];
    for (const stage of order) runtime.run(stage, state, 1 / 60);
    expect(stages).toEqual(order);
  });
});
