import {
  CinematicSequencePlayer,
  validateCinematicSequence,
  type CinematicMarker,
  type CinematicSample,
  type CinematicSequence,
  type CinematicShot,
} from '../core/CinematicSequence';
import {
  addCinematicShot,
  duplicateCinematicShot,
  normalizeCinematicSequence,
  removeCinematicShot,
  setSequenceLoop,
  updateCinematicShot,
} from '../core/CinematicSequenceEditor';

export interface CinematicSequenceEditorOptions {
  container: HTMLElement;
  sequence: CinematicSequence;
  autoplay?: boolean;
  onChange?: (sequence: CinematicSequence) => void;
  onPreview?: (sample: CinematicSample, time: number) => void;
  onMarker?: (marker: CinematicMarker) => void;
}

const EDITOR_STYLE_ID = 'camera-lab-cinematic-editor-style';
const EDITOR_STYLE = `
.tpe { display: grid; gap: 10px; padding: 12px; border: 1px solid #2a3438; border-radius: 8px; background: #11171a; color: #d9e4e6; font: 12px/1.4 system-ui, sans-serif; }
.tpe__head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tpe__title { margin: 0; font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: #9fb2b7; }
.tpe__transport { display: flex; align-items: center; gap: 8px; }
.tpe button, .tpe select, .tpe input, .tpe textarea { background: #0b1013; color: #d9e4e6; border: 1px solid #2a3438; border-radius: 5px; padding: 4px 7px; font: inherit; }
.tpe button { cursor: pointer; }
.tpe button:hover { border-color: #6f8f9a; }
.tpe__track { position: relative; height: 42px; border: 1px solid #2a3438; border-radius: 5px; background: #0b1013; overflow: hidden; }
.tpe__shot { position: absolute; top: 5px; bottom: 5px; min-width: 10px; border: 1px solid #3e5b63; border-radius: 4px; background: #1b3a3e; color: #d9e4e6; font-size: 10px; padding: 2px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; text-align: left; }
.tpe__shot.is-selected { border-color: #5ee0b0; background: #24524e; }
.tpe__playhead { position: absolute; top: 0; bottom: 0; width: 1px; background: #f3c04e; pointer-events: none; }
.tpe__grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.tpe__field { display: grid; gap: 2px; color: #91a5aa; font-size: 10px; }
.tpe__field input, .tpe__field select { width: 100%; box-sizing: border-box; }
.tpe__json { width: 100%; min-height: 92px; box-sizing: border-box; font-family: ui-monospace, monospace; font-size: 10px; }
.tpe__row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
`;
const NUMBER_FIELDS = [
  ['start', 'Start'],
  ['duration', 'Duration'],
  ['fovDeg', 'FOV'],
  ['rollDeg', 'Roll'],
] as const;

export class CinematicSequenceEditor {
  private readonly _container: HTMLElement;
  private readonly _root: HTMLElement;
  private readonly _onChange: ((sequence: CinematicSequence) => void) | undefined;
  private readonly _onPreview: ((sample: CinematicSample, time: number) => void) | undefined;
  private readonly _onMarker: ((marker: CinematicMarker) => void) | undefined;
  private _sequence: CinematicSequence;
  private _player: CinematicSequencePlayer;
  private _selectedId: string | null;
  private _playing = false;
  private _raf = 0;
  private _lastTime = 0;
  private _disposed = false;

  constructor(options: CinematicSequenceEditorOptions) {
    this._container = options.container;
    this._onChange = options.onChange;
    this._onPreview = options.onPreview;
    this._onMarker = options.onMarker;
    this._sequence = normalizeCinematicSequence(options.sequence);
    this._player = new CinematicSequencePlayer(this._sequence);
    this._selectedId = this._sequence.shots[0]?.id ?? null;

    if (typeof document !== 'undefined' && !document.getElementById(EDITOR_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = EDITOR_STYLE_ID;
      style.textContent = EDITOR_STYLE;
      document.head.append(style);
    }

    this._root = document.createElement('div');
    this._root.className = 'tpe';
    this._container.append(this._root);
    this._render();
    if (options.autoplay) this.play();
  }

  get sequence(): CinematicSequence {
    return this._sequence;
  }

  get time(): number {
    return this._player.time;
  }

  get playing(): boolean {
    return this._playing;
  }

  play(): void {
    this._playing = true;
    this._player.play();
    this._lastTime = performance.now();
    this._schedule();
  }

  pause(): void {
    this._playing = false;
    this._player.pause();
    cancelAnimationFrame(this._raf);
    this._raf = 0;
  }

  stop(): void {
    this.pause();
    this._player.stop();
    this._updatePlayhead();
  }

  seek(time: number): void {
    this._player.seek(time);
    this._updatePlayhead();
    this._preview();
  }

  dispose(): void {
    this._disposed = true;
    this.pause();
    this._root.remove();
  }

  private _schedule(): void {
    if (!this._playing || this._disposed) return;
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => {
      const now = performance.now();
      const dt = Math.min((now - this._lastTime) / 1000, 0.1);
      this._lastTime = now;
      this._player.update(dt);
      for (const marker of this._player.consumeMarkers()) this._onMarker?.(marker);
      this._updatePlayhead();
      this._preview();
      if (this._player.playing) this._schedule();
      else this._playing = false;
    });
  }

  private _preview(): void {
    this._onPreview?.(this._player.evaluate(this._player.time), this._player.time);
  }

  private _commit(sequence: CinematicSequence): void {
    this._sequence = normalizeCinematicSequence(sequence);
    const time = Math.min(this._player.time, this._sequence.duration);
    this._player = new CinematicSequencePlayer(this._sequence);
    this._player.seek(time);
    if (this._playing) this._player.play();
    if (this._selectedId && !this._sequence.shots.some((shot) => shot.id === this._selectedId)) {
      this._selectedId = this._sequence.shots[0]?.id ?? null;
    }
    this._onChange?.(this._sequence);
    this._render();
    this._preview();
  }

  private _render(): void {
    const sequence = this._sequence;
    const selected = sequence.shots.find((shot) => shot.id === this._selectedId) ?? null;
    this._root.innerHTML = `
      <div class="tpe__head">
        <h3 class="tpe__title">Cinematic timeline</h3>
        <label class="tpe__row"><input type="checkbox" data-role="loop" ${sequence.loop ? 'checked' : ''}/> Loop</label>
      </div>
      <div class="tpe__transport">
        <button type="button" data-action="play">${this._playing ? 'Pause' : 'Play'}</button>
        <button type="button" data-action="stop">Stop</button>
        <input type="range" data-role="scrub" min="0" max="${Math.max(sequence.duration, 0.001)}" step="0.01" value="${Math.min(this._player.time, sequence.duration)}" aria-label="Timeline position" />
        <output data-role="time">${this._player.time.toFixed(2)}s</output>
      </div>
      <div class="tpe__track" data-role="track">
        ${sequence.shots.map((shot) => this._shotBlock(shot)).join('')}
        <div class="tpe__playhead" data-role="playhead"></div>
      </div>
      <div class="tpe__row">
        <button type="button" data-action="add">Add shot</button>
        <button type="button" data-action="duplicate">Duplicate</button>
        <button type="button" data-action="delete">Delete</button>
      </div>
      ${selected ? this._shotForm(selected) : '<p class="tpe__row">No shots in this sequence.</p>'}
      <div class="tpe__row">
        <button type="button" data-action="export">Export JSON</button>
        <button type="button" data-action="apply-json">Apply JSON</button>
      </div>
      <textarea class="tpe__json" data-role="json" aria-label="Sequence JSON">${JSON.stringify(sequence, null, 2)}</textarea>
    `;
    this._bind();
    this._updatePlayhead();
  }

  private _shotBlock(shot: CinematicShot): string {
    const total = Math.max(this._sequence.duration, 0.001);
    const left = (shot.start / total) * 100;
    const width = Math.max((shot.duration / total) * 100, 1);
    return `<button type="button" class="tpe__shot${shot.id === this._selectedId ? ' is-selected' : ''}" data-shot="${shot.id}" style="left:${left}%;width:${width}%" title="${shot.id}">${shot.id}</button>`;
  }

  private _shotForm(shot: CinematicShot): string {
    const number = (key: string, label: string, value: number): string =>
      `<label class="tpe__field">${label}<input type="number" step="0.1" data-shot-field="${key}" value="${Number.isFinite(value) ? value : 0}" /></label>`;
    const vec = (group: 'position' | 'target', label: string): string =>
      `<label class="tpe__field">${label} X<input type="number" step="0.1" data-vec="${group}" data-axis="x" value="${shot[group].x}" /></label>
       <label class="tpe__field">${label} Y<input type="number" step="0.1" data-vec="${group}" data-axis="y" value="${shot[group].y}" /></label>
       <label class="tpe__field">${label} Z<input type="number" step="0.1" data-vec="${group}" data-axis="z" value="${shot[group].z}" /></label>`;
    return `
      <div class="tpe__grid">
        ${NUMBER_FIELDS.map(([key, label]) => number(key, label, shot[key] ?? 0)).join('')}
        ${vec('position', 'Pos')}
        ${vec('target', 'Target')}
        <label class="tpe__field">Blend in<input type="number" step="0.1" data-shot-field="blendIn" value="${shot.blendIn ?? 0}" /></label>
        <label class="tpe__field">Blend out<input type="number" step="0.1" data-shot-field="blendOut" value="${shot.blendOut ?? 0}" /></label>
        <label class="tpe__field">Curve
          <select data-shot-field="blendCurve">
            ${['smooth', 'linear', 'smoother', 'easeIn', 'easeOut'].map((curve) => `<option value="${curve}" ${(shot.blendCurve ?? 'smooth') === curve ? 'selected' : ''}>${curve}</option>`).join('')}
          </select>
        </label>
      </div>
    `;
  }

  private _bind(): void {
    const root = this._root;
    root.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((button) => {
      button.addEventListener('click', () => {
        this._selectedId = button.dataset.shot ?? null;
        this._render();
      });
    });
    root.querySelector<HTMLButtonElement>('[data-action="play"]')?.addEventListener('click', () => {
      if (this._playing) this.pause();
      else this.play();
      this._render();
    });
    root.querySelector<HTMLButtonElement>('[data-action="stop"]')?.addEventListener('click', () => this.stop());
    root.querySelector<HTMLInputElement>('[data-role="scrub"]')?.addEventListener('input', (event) => {
      this.seek(Number((event.target as HTMLInputElement).value));
    });
    root.querySelector<HTMLInputElement>('[data-role="loop"]')?.addEventListener('change', (event) => {
      this._commit(setSequenceLoop(this._sequence, (event.target as HTMLInputElement).checked));
    });
    root.querySelector<HTMLButtonElement>('[data-action="add"]')?.addEventListener('click', () => {
      const result = addCinematicShot(this._sequence);
      this._selectedId = result.shotId;
      this._commit(result.sequence);
    });
    root.querySelector<HTMLButtonElement>('[data-action="duplicate"]')?.addEventListener('click', () => {
      if (!this._selectedId) return;
      const result = duplicateCinematicShot(this._sequence, this._selectedId);
      if (!result) return;
      this._selectedId = result.shotId;
      this._commit(result.sequence);
    });
    root.querySelector<HTMLButtonElement>('[data-action="delete"]')?.addEventListener('click', () => {
      if (!this._selectedId) return;
      this._commit(removeCinematicShot(this._sequence, this._selectedId));
    });
    root.querySelectorAll<HTMLInputElement>('[data-shot-field]').forEach((input) => {
      input.addEventListener('change', () => this._applyField(input));
    });
    root.querySelectorAll<HTMLSelectElement>('select[data-shot-field]').forEach((select) => {
      select.addEventListener('change', () => this._applyField(select));
    });
    root.querySelectorAll<HTMLInputElement>('[data-vec]').forEach((input) => {
      input.addEventListener('change', () => this._applyVec(input));
    });
    root.querySelector<HTMLButtonElement>('[data-action="export"]')?.addEventListener('click', () => {
      const area = root.querySelector<HTMLTextAreaElement>('[data-role="json"]');
      if (!area) return;
      area.value = JSON.stringify(this._sequence, null, 2);
      area.focus();
      area.select();
    });
    root.querySelector<HTMLButtonElement>('[data-action="apply-json"]')?.addEventListener('click', () => {
      const area = root.querySelector<HTMLTextAreaElement>('[data-role="json"]');
      if (!area) return;
      try {
        const parsed: unknown = JSON.parse(area.value);
        if (!validateCinematicSequence(parsed)) throw new Error('Invalid cinematic sequence');
        this._commit(normalizeCinematicSequence(parsed));
      } catch {
        area.setAttribute('aria-invalid', 'true');
      }
    });
  }

  private _applyField(input: HTMLInputElement | HTMLSelectElement): void {
    if (!this._selectedId) return;
    const key = input.dataset.shotField as keyof CinematicShot | undefined;
    if (!key) return;
    const patch: Partial<CinematicShot> = {};
    if (key === 'blendCurve') {
      patch.blendCurve = input.value as CinematicShot['blendCurve'];
    } else {
      const value = Number(input.value);
      if (!Number.isFinite(value)) return;
      (patch as Record<string, number>)[key] = value;
    }
    this._commit(updateCinematicShot(this._sequence, this._selectedId, patch));
  }

  private _applyVec(input: HTMLInputElement): void {
    if (!this._selectedId) return;
    const group = input.dataset.vec as 'position' | 'target' | undefined;
    const axis = input.dataset.axis as 'x' | 'y' | 'z' | undefined;
    const shot = this._sequence.shots.find((candidate) => candidate.id === this._selectedId);
    if (!group || !axis || !shot) return;
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    const point = { ...shot[group], [axis]: value };
    this._commit(updateCinematicShot(this._sequence, this._selectedId, { [group]: point }));
  }

  private _updatePlayhead(): void {
    const total = Math.max(this._sequence.duration, 0.001);
    const time = Math.min(this._player.time, this._sequence.duration);
    const playhead = this._root.querySelector<HTMLElement>('[data-role="playhead"]');
    if (playhead) playhead.style.left = `${(time / total) * 100}%`;
    const scrub = this._root.querySelector<HTMLInputElement>('[data-role="scrub"]');
    if (scrub) scrub.value = String(time);
    const output = this._root.querySelector<HTMLElement>('[data-role="time"]');
    if (output) output.textContent = `${time.toFixed(2)}s`;
  }
}
