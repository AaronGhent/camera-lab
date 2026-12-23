import type { SplinePath } from '../core/types';
import {
  addSplineControlPoint,
  cloneSplinePath,
  createPlanarSplineProjection,
  removeSplineControlPoint,
  sampleSplinePath,
  updateSplineControlPoint,
  type SplineGizmoProjection,
} from '../core/SplinePathEditor';

export interface SplinePathGizmoOptions {
  container: HTMLElement;
  path: SplinePath;
  width?: number;
  height?: number;
  /** Optional 3D projection. Without it the gizmo uses a top-down XZ projection. */
  projection?: SplineGizmoProjection | null;
  padding?: number;
  onChange?: (path: SplinePath) => void;
  onSelect?: (index: number) => void;
}

const GIZMO_STYLE_ID = 'camera-lab-spline-gizmo-style';
const GIZMO_STYLE = `
.spg { display: grid; gap: 8px; padding: 10px; border: 1px solid #2a3438; border-radius: 8px; background: #11171a; color: #d9e4e6; font: 12px/1.4 system-ui, sans-serif; }
.spg__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.spg__title { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #9fb2b7; }
.spg__row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.spg button, .spg input { background: #0b1013; color: #d9e4e6; border: 1px solid #2a3438; border-radius: 5px; padding: 4px 7px; font: inherit; }
.spg button { cursor: pointer; }
.spg button:hover { border-color: #6f8f9a; }
.spg__stage { position: relative; width: 100%; background: #0b1013; border: 1px solid #2a3438; border-radius: 6px; overflow: hidden; }
.spg__canvas { display: block; width: 100%; height: auto; touch-action: none; cursor: crosshair; }
.spg__field { display: inline-flex; align-items: center; gap: 4px; color: #91a5aa; font-size: 10px; }
.spg__field input { width: 64px; }
`;

const HIT_RADIUS = 14;

/** Canvas spline gizmo with draggable control handles and pluggable 3D projection. */
export class SplinePathGizmo {
  private readonly _root: HTMLElement;
  private readonly _canvas: HTMLCanvasElement;
  private readonly _onChange: ((path: SplinePath) => void) | undefined;
  private readonly _onSelect: ((index: number) => void) | undefined;
  private readonly _width: number;
  private readonly _height: number;
  private readonly _padding: number;
  private _path: SplinePath;
  private _projection: SplineGizmoProjection | null;
  private _planar: SplineGizmoProjection | null = null;
  private _selected = 0;
  private _dragging = -1;
  private _disposed = false;

  constructor(options: SplinePathGizmoOptions) {
    this._path = cloneSplinePath(options.path);
    this._path.segmentDurations = options.path.segmentDurations
      ? [...options.path.segmentDurations]
      : undefined;
    this._path.lookAtTargets = options.path.lookAtTargets
      ? [...options.path.lookAtTargets]
      : undefined;
    this._path.fixedLookAtPoints = options.path.fixedLookAtPoints?.map((point) => ({
      x: point.x,
      y: point.y,
      z: point.z,
    }));
    this._onChange = options.onChange;
    this._onSelect = options.onSelect;
    this._width = Math.max(160, Math.round(options.width ?? 360));
    this._height = Math.max(120, Math.round(options.height ?? 240));
    this._padding = Math.max(0, options.padding ?? 24);
    this._projection = options.projection ?? null;

    if (typeof document !== 'undefined' && !document.getElementById(GIZMO_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = GIZMO_STYLE_ID;
      style.textContent = GIZMO_STYLE;
      document.head.append(style);
    }

    this._root = document.createElement('div');
    this._root.className = 'spg';
    this._root.innerHTML = `
      <div class="spg__head">
        <h3 class="spg__title">Spline path</h3>
        <div class="spg__row">
          <button type="button" data-action="add">Add point</button>
          <button type="button" data-action="remove">Remove</button>
        </div>
      </div>
      <div class="spg__stage">
        <canvas class="spg__canvas" width="${this._width}" height="${this._height}"></canvas>
      </div>
      <div class="spg__row" data-role="inspector"></div>
    `;
    options.container.append(this._root);
    this._canvas = this._root.querySelector('canvas') as HTMLCanvasElement;
    this._canvas.addEventListener('pointerdown', this._onPointerDown);
    this._canvas.addEventListener('pointermove', this._onPointerMove);
    this._canvas.addEventListener('pointerup', this._onPointerUp);
    this._canvas.addEventListener('pointercancel', this._onPointerUp);
    this._root
      .querySelector('[data-action="add"]')
      ?.addEventListener('click', this._onAdd);
    this._root
      .querySelector('[data-action="remove"]')
      ?.addEventListener('click', this._onRemove);
    this._renderInspector();
    this.update();
  }

  get path(): SplinePath {
    return this._path;
  }

  get selectedIndex(): number {
    return this._selected;
  }

  setPath(path: SplinePath): void {
    this._path = path;
    this._planar = null;
    if (this._selected >= this._path.controlPoints.length) {
      this._selected = Math.max(0, this._path.controlPoints.length - 1);
    }
    this._renderInspector();
    this.update();
  }

  setProjection(projection: SplineGizmoProjection | null): void {
    this._projection = projection;
    this.update();
  }

  update(): void {
    if (this._disposed) return;
    const canvas = this._canvas;
    const context = canvas.getContext('2d');
    if (!context) return;
    const projection = this._projection ?? this._planarProjection();
    context.clearRect(0, 0, this._width, this._height);

    const samples = sampleSplinePath(this._path, 16);
    context.beginPath();
    let drawing = false;
    for (const sample of samples) {
      const point = projection.project(sample);
      if (!point) {
        drawing = false;
        continue;
      }
      if (!drawing) {
        context.moveTo(point.x, point.y);
        drawing = true;
      } else {
        context.lineTo(point.x, point.y);
      }
    }
    context.strokeStyle = '#5ee0b0';
    context.lineWidth = 2;
    context.stroke();

    this._path.controlPoints.forEach((controlPoint, index) => {
      const point = projection.project(controlPoint);
      if (!point) return;
      const selected = index === this._selected;
      context.beginPath();
      context.arc(point.x, point.y, selected ? 7 : 5, 0, Math.PI * 2);
      context.fillStyle = selected ? '#f3c04e' : '#1b3a3e';
      context.fill();
      context.strokeStyle = selected ? '#fff1c2' : '#9fb2b7';
      context.lineWidth = 1.5;
      context.stroke();
      context.fillStyle = '#d9e4e6';
      context.font = '10px ui-monospace, monospace';
      context.fillText(String(index), point.x + 9, point.y - 8);
    });
  }

  dispose(): void {
    this._disposed = true;
    this._canvas.removeEventListener('pointerdown', this._onPointerDown);
    this._canvas.removeEventListener('pointermove', this._onPointerMove);
    this._canvas.removeEventListener('pointerup', this._onPointerUp);
    this._canvas.removeEventListener('pointercancel', this._onPointerUp);
    this._root
      .querySelector('[data-action="add"]')
      ?.removeEventListener('click', this._onAdd);
    this._root
      .querySelector('[data-action="remove"]')
      ?.removeEventListener('click', this._onRemove);
    this._root.remove();
  }

  private _planarProjection(): SplineGizmoProjection {
    if (!this._planar) {
      this._planar = createPlanarSplineProjection(
        this._path,
        { width: this._width, height: this._height },
        this._padding,
      );
    }
    return this._planar;
  }

  private _projectionNow(): SplineGizmoProjection {
    return this._projection ?? this._planarProjection();
  }

  private _canvasPoint(event: PointerEvent): { x: number; y: number } {
    const rect = this._canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? this._width / rect.width : 1;
    const scaleY = rect.height > 0 ? this._height / rect.height : 1;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  private _handleAt(
    screen: { x: number; y: number },
  ): { index: number; distance: number } | null {
    const projection = this._projectionNow();
    let best: { index: number; distance: number } | null = null;
    this._path.controlPoints.forEach((point, index) => {
      const projected = projection.project(point);
      if (!projected) return;
      const distance = Math.hypot(projected.x - screen.x, projected.y - screen.y);
      if (best === null || distance < best.distance) best = { index, distance };
    });
    return best;
  }

  private _select(index: number): void {
    if (index < 0 || index >= this._path.controlPoints.length) return;
    this._selected = index;
    this._onSelect?.(index);
    this._renderInspector();
  }

  private _commit(path: SplinePath): void {
    this._path = path;
    this._planar = null;
    this._onChange?.(this._path);
    this._renderInspector();
    this.update();
  }

  private _renderInspector(): void {
    const inspector = this._root.querySelector('[data-role="inspector"]');
    if (!inspector) return;
    const selected = this._path.controlPoints[this._selected];
    inspector.innerHTML = selected
      ? `<span class="spg__field">Point ${this._selected}</span>
         <label class="spg__field">X <input type="number" step="0.1" data-axis="x" value="${selected.x.toFixed(2)}" /></label>
         <label class="spg__field">Y <input type="number" step="0.1" data-axis="y" value="${selected.y.toFixed(2)}" /></label>
         <label class="spg__field">Z <input type="number" step="0.1" data-axis="z" value="${selected.z.toFixed(2)}" /></label>`
      : '<span class="spg__field">No control points</span>';
    inspector.querySelectorAll<HTMLInputElement>('input[data-axis]').forEach((input) => {
      input.addEventListener('change', () => {
        const axis = input.dataset.axis as 'x' | 'y' | 'z';
        const value = Number(input.value);
        if (!Number.isFinite(value)) return;
        this._commit(
          updateSplineControlPoint(this._path, this._selected, { [axis]: value }),
        );
      });
    });
  }

  private readonly _onAdd = (): void => {
    const path = addSplineControlPoint(this._path);
    this._selected = path.controlPoints.length - 1;
    this._onSelect?.(this._selected);
    this._commit(path);
  };

  private readonly _onRemove = (): void => {
    if (this._path.controlPoints.length <= 2) return;
    const path = removeSplineControlPoint(this._path, this._selected);
    this._selected = Math.min(this._selected, path.controlPoints.length - 1);
    this._onSelect?.(this._selected);
    this._commit(path);
  };

  private readonly _onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const screen = this._canvasPoint(event);
    const hit = this._handleAt(screen);
    if (!hit || hit.distance > HIT_RADIUS) return;
    this._dragging = hit.index;
    this._select(hit.index);
    this._canvas.setPointerCapture?.(event.pointerId);
    this.update();
  };

  private readonly _onPointerMove = (event: PointerEvent): void => {
    if (this._dragging < 0) return;
    const screen = this._canvasPoint(event);
    const current = this._path.controlPoints[this._dragging];
    if (!current) return;
    const projected = this._projectionNow().unproject(screen, current.y, current);
    if (!projected) return;
    this._commit(
      updateSplineControlPoint(this._path, this._dragging, {
        x: projected.x,
        z: projected.z,
      }),
    );
  };

  private readonly _onPointerUp = (event: PointerEvent): void => {
    if (this._dragging < 0) return;
    this._dragging = -1;
    this._canvas.releasePointerCapture?.(event.pointerId);
  };
}
