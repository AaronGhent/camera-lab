import { describe, expect, it, vi } from 'vitest';
import { CameraEventEmitter } from './CameraEvents';

describe('CameraEventEmitter', () => {
  it('delivers typed payloads and supports once and off', () => {
    const events = new CameraEventEmitter();
    const seen: string[] = [];
    const off = events.on('modeChanged', (payload) => seen.push(`${payload.previous}->${payload.mode}`));
    events.once('transitionCompleted', () => seen.push('done'));
    events.emit('modeChanged', { previous: 'third-person', mode: 'first-person' });
    events.emit('transitionCompleted', {});
    events.emit('transitionCompleted', {});
    off();
    events.emit('modeChanged', { previous: 'first-person', mode: 'third-person' });
    expect(seen).toEqual(['third-person->first-person', 'done']);
    expect(events.listenerCount('modeChanged')).toBe(0);
  });

  it('isolates a throwing listener', () => {
    const events = new CameraEventEmitter();
    const seen: number[] = [];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    events.on('underwaterChanged', () => {
      throw new Error('listener failed');
    });
    events.on('underwaterChanged', () => seen.push(1));
    events.emit('underwaterChanged', { underwater: true, depth: 1 });
    expect(seen).toEqual([1]);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
