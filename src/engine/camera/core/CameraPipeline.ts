import type {
  CameraFrameState,
  CameraPipelinePlugin,
  CameraPipelineStage,
  Vector3Like,
} from './types';

interface PoseSnapshot {
  position: Vector3Like;
  target: Vector3Like;
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
  fovDeg: number;
  underwater: boolean;
  underwaterDepth: number;
  azimuthDeg?: number;
  elevationDeg?: number;
  radius?: number;
  heightOffset?: number;
  lateralOffset?: number;
  rollDeg?: number;
}

/** Options for the plugin runtime. */
export interface CameraPipelineRuntimeOptions {
  onError?: (
    plugin: CameraPipelinePlugin,
    stage: CameraPipelineStage,
    kind: 'named' | 'onStage',
    error: unknown,
  ) => void;
}

const defaultOnError = (
  plugin: CameraPipelinePlugin,
  stage: CameraPipelineStage,
  kind: 'named' | 'onStage',
  error: unknown,
): void => {
  console.error(`[camera-lab] plugin "${plugin.id}" failed at ${stage} (${kind})`, error);
};

/**
 * Runs per-frame plugins in registration order with fault isolation.
 * A plugin that throws is rolled back and skipped for the rest of that hook.
 */
export class CameraPipelineRuntime {
  private readonly _plugins: CameraPipelinePlugin[] = [];
  private readonly _failureLog = new Set<string>();
  private readonly _onError: NonNullable<CameraPipelineRuntimeOptions['onError']>;

  constructor(options: CameraPipelineRuntimeOptions = {}) {
    this._onError = options.onError ?? defaultOnError;
  }

  get plugins(): readonly CameraPipelinePlugin[] {
    return this._plugins;
  }

  addPlugin(plugin: CameraPipelinePlugin): void {
    if (!plugin || typeof plugin.id !== 'string' || plugin.id.length === 0) {
      throw new Error('CameraPipelineRuntime: plugin id must be a non-empty string');
    }
    const index = this._plugins.findIndex((entry) => entry.id === plugin.id);
    if (index >= 0) {
      const previous = this._plugins[index];
      this._plugins[index] = plugin;
      if (previous !== plugin) {
        try {
          previous.dispose?.();
        } catch (error) {
          this._onError(previous, 'afterPosition', 'named', error);
        }
      }
    } else {
      this._plugins.push(plugin);
    }
    this._clearFailureLog(plugin.id);
  }

  removePlugin(id: string): void {
    const index = this._plugins.findIndex((plugin) => plugin.id === id);
    if (index < 0) return;
    const [removed] = this._plugins.splice(index, 1);
    this._clearFailureLog(id);
    try {
      removed.dispose?.();
    } catch (error) {
      this._onError(removed, 'afterPosition', 'named', error);
    }
  }

  run(stage: CameraPipelineStage, state: CameraFrameState, deltaTime: number): void {
    for (const plugin of this._plugins) {
      if (plugin[stage]) this._runHook(plugin, stage, 'named', state, deltaTime);
      if (plugin.onStage) this._runHook(plugin, stage, 'onStage', state, deltaTime);
    }
  }

  dispose(): void {
    for (const plugin of this._plugins) {
      try {
        plugin.dispose?.();
      } catch (error) {
        this._onError(plugin, 'afterPosition', 'named', error);
      }
    }
    this._plugins.length = 0;
    this._failureLog.clear();
  }

  private _runHook(
    plugin: CameraPipelinePlugin,
    stage: CameraPipelineStage,
    kind: 'named' | 'onStage',
    state: CameraFrameState,
    deltaTime: number,
  ): void {
    const snapshot = this._snapshot(state);
    try {
      if (kind === 'named') {
        (plugin[stage] as (s: CameraFrameState, dt: number) => void).call(
          plugin,
          state,
          deltaTime,
        );
      } else {
        plugin.onStage!(stage, state, deltaTime);
      }
    } catch (error) {
      this._restore(state, snapshot);
      const key = `${stage}:${kind}:${plugin.id}`;
      if (!this._failureLog.has(key)) {
        this._failureLog.add(key);
        this._onError(plugin, stage, kind, error);
      }
    }
  }

  private _snapshot(state: CameraFrameState): PoseSnapshot {
    const position = state.position;
    const target = state.target;
    return {
      position,
      target,
      px: position.x,
      py: position.y,
      pz: position.z,
      tx: target.x,
      ty: target.y,
      tz: target.z,
      fovDeg: state.fovDeg,
      underwater: state.underwater,
      underwaterDepth: state.underwaterDepth,
      azimuthDeg: state.azimuthDeg,
      elevationDeg: state.elevationDeg,
      radius: state.radius,
      heightOffset: state.heightOffset,
      lateralOffset: state.lateralOffset,
      rollDeg: state.rollDeg,
    };
  }

  private _restore(state: CameraFrameState, snapshot: PoseSnapshot): void {
    state.position = snapshot.position;
    state.target = snapshot.target;
    snapshot.position.x = snapshot.px;
    snapshot.position.y = snapshot.py;
    snapshot.position.z = snapshot.pz;
    snapshot.target.x = snapshot.tx;
    snapshot.target.y = snapshot.ty;
    snapshot.target.z = snapshot.tz;
    state.fovDeg = snapshot.fovDeg;
    state.underwater = snapshot.underwater;
    state.underwaterDepth = snapshot.underwaterDepth;
    state.azimuthDeg = snapshot.azimuthDeg;
    state.elevationDeg = snapshot.elevationDeg;
    state.radius = snapshot.radius;
    state.heightOffset = snapshot.heightOffset;
    state.lateralOffset = snapshot.lateralOffset;
    state.rollDeg = snapshot.rollDeg;
  }

  private _clearFailureLog(id: string): void {
    const suffix = `:${id}`;
    for (const key of [...this._failureLog]) {
      if (key.endsWith(suffix)) this._failureLog.delete(key);
    }
  }
}
