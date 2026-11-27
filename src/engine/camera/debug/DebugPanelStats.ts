import { SceneInstrumentation } from '@babylonjs/core';
import type { Scene } from '@babylonjs/core';
import { Pane } from 'tweakpane';

export interface DebugPanelStatsDeps {
  scene: Scene;
  container?: HTMLElement;
  getFps: () => number;
  getFrameMs: () => number;
  getPlayerSpeed: () => number;
  getCameraDistance: () => number;
}

interface StatsSnapshot {
  fps: number;
  frameMs: number;
  drawCalls: number;
  activeMeshes: number;
  playerSpeed: number;
  cameraDistance: number;
}

interface MonitorOptions {
  label: string;
  readonly: true;
  view?: 'graph';
  min?: number;
  max?: number;
  interval?: number;
  bufferSize?: number;
  format?: (value: number) => string;
}

interface StatsBinding {
  label: string;
}

interface StatsPane {
  addBinding(target: object, key: string, options: MonitorOptions): StatsBinding;
  dispose(): void;
}

const round = (value: number, places: number): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

const finite = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback;

export class DebugPanelStats {
  private readonly _deps: DebugPanelStatsDeps;
  private readonly _pane: StatsPane;
  private readonly _instrumentation: SceneInstrumentation;
  private readonly _fpsBinding: StatsBinding;
  private readonly _snapshot: StatsSnapshot = {
    fps: 0,
    frameMs: 0,
    drawCalls: 0,
    activeMeshes: 0,
    playerSpeed: 0,
    cameraDistance: 0,
  };

  constructor(deps: DebugPanelStatsDeps) {
    this._deps = deps;
    this._instrumentation = new SceneInstrumentation(deps.scene);
    this._pane = new Pane({
      container: deps.container,
      title: 'Stats',
    }) as unknown as StatsPane;

    this._fpsBinding = this._pane.addBinding(this._snapshot, 'fps', {
      label: 'FPS',
      readonly: true,
      view: 'graph',
      min: 0,
      max: 120,
      interval: 100,
      bufferSize: 120,
      format: (value) => value.toFixed(0),
    });
    this._pane.addBinding(this._snapshot, 'frameMs', {
      label: 'Frame (ms)',
      readonly: true,
      interval: 100,
      format: (value) => value.toFixed(1),
    });
    this._pane.addBinding(this._snapshot, 'drawCalls', {
      label: 'Draw calls',
      readonly: true,
      interval: 200,
      format: (value) => value.toFixed(0),
    });
    this._pane.addBinding(this._snapshot, 'activeMeshes', {
      label: 'Active meshes',
      readonly: true,
      interval: 200,
      format: (value) => value.toFixed(0),
    });
    this._pane.addBinding(this._snapshot, 'playerSpeed', {
      label: 'Player speed',
      readonly: true,
      interval: 100,
      format: (value) => value.toFixed(2),
    });
    this._pane.addBinding(this._snapshot, 'cameraDistance', {
      label: 'Camera dist',
      readonly: true,
      interval: 100,
      format: (value) => value.toFixed(2),
    });

    if (deps.container) {
      let index = 0;
      for (const input of deps.container.querySelectorAll<HTMLElement>(
        'input, select, textarea',
      )) {
        if (!input.id) input.id = `stats-field-${index}`;
        input.setAttribute('name', input.id);
        index += 1;
      }
    }
  }

  update(): void {
    this._snapshot.fps = round(finite(this._deps.getFps()), 0);
    this._fpsBinding.label = `FPS ${this._snapshot.fps.toFixed(0)}`;
    this._snapshot.frameMs = round(finite(this._deps.getFrameMs()), 1);
    this._snapshot.drawCalls = finite(this._instrumentation.drawCallsCounter.current);
    this._snapshot.activeMeshes = finite(this._deps.scene.getActiveMeshes().length);
    this._snapshot.playerSpeed = round(finite(this._deps.getPlayerSpeed()), 2);
    this._snapshot.cameraDistance = round(finite(this._deps.getCameraDistance()), 2);
  }

  dispose(): void {
    this._instrumentation.dispose();
    this._pane.dispose();
  }
}
