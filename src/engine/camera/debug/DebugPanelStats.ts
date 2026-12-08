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

interface StatsHero {
  root: HTMLElement;
  value: HTMLElement;
  average: HTMLElement;
  minimum: HTMLElement;
  frameMs: HTMLElement;
  chart: HTMLCanvasElement;
}

const FPS_HISTORY_SIZE = 120;
const HERO_REFRESH_MS = 100;

const round = (value: number, places: number): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};

const finite = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback;

const fpsColor = (fps: number): string => {
  if (fps < 30) return '#f06a6a';
  if (fps < 50) return '#e3b341';
  return '#7dd3a6';
};

function createStatsHero(container: HTMLElement): StatsHero {
  const root = document.createElement('div');
  root.className = 'stats-hero';
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Frame rate');
  root.innerHTML = `
    <div class="stats-hero__fps">
      <span class="stats-hero__label">FPS</span>
      <strong class="stats-hero__value">--</strong>
    </div>
    <div class="stats-hero__meta">
      <span>avg <b>--</b></span>
      <span>min <b>--</b></span>
      <span>frame <b>-- ms</b></span>
    </div>
    <canvas class="stats-hero__chart" role="img" aria-label="FPS history"></canvas>
  `;
  container.prepend(root);

  return {
    root,
    value: root.querySelector('.stats-hero__value')!,
    average: root.querySelector('.stats-hero__meta span:nth-child(1) b')!,
    minimum: root.querySelector('.stats-hero__meta span:nth-child(2) b')!,
    frameMs: root.querySelector('.stats-hero__meta span:nth-child(3) b')!,
    chart: root.querySelector('canvas')!,
  };
}

export class DebugPanelStats {
  private readonly _deps: DebugPanelStatsDeps;
  private readonly _pane: StatsPane;
  private readonly _instrumentation: SceneInstrumentation;
  private readonly _fpsBinding: StatsBinding | undefined;
  private readonly _hero: StatsHero | undefined;
  private readonly _fpsHistory: number[] = [];
  private _lastHeroRefresh = 0;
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

    this._hero = deps.container ? createStatsHero(deps.container) : undefined;
    this._fpsBinding = this._hero
      ? undefined
      : this._pane.addBinding(this._snapshot, 'fps', {
          label: 'FPS',
          readonly: true,
          view: 'graph',
          min: 0,
          max: 120,
          interval: 100,
          bufferSize: FPS_HISTORY_SIZE,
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
    if (this._snapshot.fps > 0) {
      this._fpsHistory.push(this._snapshot.fps);
      if (this._fpsHistory.length > FPS_HISTORY_SIZE) this._fpsHistory.shift();
    }

    this._snapshot.frameMs = round(finite(this._deps.getFrameMs()), 1);
    this._snapshot.drawCalls = finite(this._instrumentation.drawCallsCounter.current);
    this._snapshot.activeMeshes = finite(this._deps.scene.getActiveMeshes().length);
    this._snapshot.playerSpeed = round(finite(this._deps.getPlayerSpeed()), 2);
    this._snapshot.cameraDistance = round(finite(this._deps.getCameraDistance()), 2);

    if (this._hero) {
      const now = performance.now();
      if (now - this._lastHeroRefresh >= HERO_REFRESH_MS) {
        this._lastHeroRefresh = now;
        this._updateHero();
      }
    } else if (this._fpsBinding) {
      this._fpsBinding.label = `FPS ${this._snapshot.fps.toFixed(0)}`;
    }
  }

  dispose(): void {
    this._hero?.root.remove();
    this._instrumentation.dispose();
    this._pane.dispose();
  }

  private _updateHero(): void {
    if (!this._hero) return;

    const fps = this._snapshot.fps;
    const history = this._fpsHistory;
    const average = history.length
      ? history.reduce((sum, value) => sum + value, 0) / history.length
      : 0;
    const minimum = history.length ? Math.min(...history) : 0;

    this._hero.value.textContent = fps.toFixed(0);
    this._hero.average.textContent = average.toFixed(0);
    this._hero.minimum.textContent = minimum.toFixed(0);
    this._hero.frameMs.textContent = `${this._snapshot.frameMs.toFixed(1)} ms`;
    this._hero.root.classList.toggle('is-warn', fps < 50 && fps >= 30);
    this._hero.root.classList.toggle('is-bad', fps < 30);
    this._drawChart();
  }

  private _drawChart(): void {
    if (!this._hero) return;
    const chart = this._hero.chart;
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    if (width <= 0 || height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (chart.width !== pixelWidth || chart.height !== pixelHeight) {
      chart.width = pixelWidth;
      chart.height = pixelHeight;
    }

    const ctx = chart.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const history = this._fpsHistory;
    if (history.length < 2) return;

    const padding = 4;
    const plotWidth = width - padding * 2;
    const plotHeight = height - padding * 2;
    const maxFps = Math.max(60, ...history);
    const yOf = (fps: number): number =>
      padding + (1 - Math.min(fps, maxFps) / maxFps) * plotHeight;
    const offset = FPS_HISTORY_SIZE - history.length;
    const xOf = (index: number): number =>
      padding + ((offset + index) / (FPS_HISTORY_SIZE - 1)) * plotWidth;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (const guide of [30, 60]) {
      if (guide > maxFps) continue;
      const y = yOf(guide);
      ctx.beginPath();
      ctx.moveTo(padding, y);
      ctx.lineTo(width - padding, y);
      ctx.stroke();
    }

    const color = fpsColor(this._snapshot.fps);
    const lastX = xOf(history.length - 1);
    const firstX = xOf(0);

    ctx.beginPath();
    history.forEach((value, index) => {
      const x = xOf(index);
      const y = yOf(value);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(lastX, height - padding);
    ctx.lineTo(firstX, height - padding);
    ctx.closePath();

    const gradient = ctx.createLinearGradient(0, padding, 0, height - padding);
    gradient.addColorStop(0, `${color}66`);
    gradient.addColorStop(1, `${color}00`);
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    history.forEach((value, index) => {
      const x = xOf(index);
      const y = yOf(value);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(lastX, yOf(history[history.length - 1]), 2.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    chart.setAttribute(
      'aria-label',
      `FPS history, current ${this._snapshot.fps.toFixed(0)}, average ${this._hero.average.textContent}, minimum ${this._hero.minimum.textContent}`,
    );
  }
}
