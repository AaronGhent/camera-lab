/**
 * Typed camera lifecycle events.
 *
 * Listeners are synchronous and run inside the frame update. A throwing
 * listener is reported and does not stop the rest of the event dispatch.
 */

export interface CameraEventMap {
  modeChanged: { previous: string; mode: string };
  transitionStarted: { duration?: number };
  transitionCompleted: Record<string, never>;
  profileChanged: { name: string; previous: string | null };
  focusLocked: { targetId: string };
  focusReleased: { targetId: string | null };
  perspectiveChanged: { perspective: string };
  occlusionChanged: { occluded: boolean; distance: number };
  underwaterChanged: { underwater: boolean; depth: number };
  dialogueStarted: { hidePlayer: boolean };
  dialogueEnded: Record<string, never>;
  pluginError: {
    pluginId: string;
    stage: string;
    kind: 'named' | 'onStage';
    error: unknown;
  };
  cinematicMarker: { sequenceId: string; markerId: string; time: number };
  lensChanged: { focalLengthMm: number; focusDistance: number };
}

/** Event name key. */
export type CameraEventName = keyof CameraEventMap;
/** Listener type for one event. */
export type CameraEventListener<K extends CameraEventName> = (
  payload: CameraEventMap[K],
) => void;

/** Typed emitter for camera lifecycle events. */
export class CameraEventEmitter {
  private readonly _listeners = new Map<CameraEventName, Set<CameraEventListener<never>>>();

  on<K extends CameraEventName>(event: K, listener: CameraEventListener<K>): () => void {
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(listener as CameraEventListener<never>);
    return () => this.off(event, listener);
  }

  off<K extends CameraEventName>(event: K, listener: CameraEventListener<K>): void {
    const set = this._listeners.get(event);
    if (!set) return;
    set.delete(listener as CameraEventListener<never>);
    if (set.size === 0) this._listeners.delete(event);
  }

  once<K extends CameraEventName>(event: K, listener: CameraEventListener<K>): () => void {
    const wrapped: CameraEventListener<K> = (payload) => {
      this.off(event, wrapped);
      listener(payload);
    };
    return this.on(event, wrapped);
  }

  emit<K extends CameraEventName>(event: K, payload: CameraEventMap[K]): void {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        (listener as CameraEventListener<K>)(payload);
      } catch (error) {
        console.error(`[camera-lab] listener for "${event}" threw`, error);
      }
    }
  }

  listenerCount<K extends CameraEventName>(event: K): number {
    return this._listeners.get(event)?.size ?? 0;
  }

  clear(): void {
    this._listeners.clear();
  }
}
