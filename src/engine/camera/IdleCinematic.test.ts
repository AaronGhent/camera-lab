/** Validates: Requirements 11.4, 11.5 */
import { describe, expect, it } from 'vitest';
import { CINEMATIC_IDLE_TIMEOUT_SECONDS, stepIdleCinematic } from './IdleCinematic';

const base = { idleSeconds: 0, dt: 1 / 60, hasInput: false, cycleRequested: false, cinematicActive: false };

describe('stepIdleCinematic', () => {
  it('starts the cinematic after about 30 s with no input, and resets the timer on entry', () => {
    expect(CINEMATIC_IDLE_TIMEOUT_SECONDS).toBe(30);
    let idle = 0;
    let action = 'none';
    let frames = 0;
    while (action === 'none' && frames < 60 * 40) {
      const r = stepIdleCinematic({ ...base, idleSeconds: idle });
      idle = r.idleSeconds;
      action = r.action;
      frames++;
    }
    expect(action).toBe('enter');
    expect(frames / 60).toBeGreaterThanOrEqual(29.9);
    expect(frames / 60).toBeLessThanOrEqual(30.1);
    expect(idle).toBe(0);
  });

  it('does not start while input is held, and input resets the accumulated time', () => {
    const r = stepIdleCinematic({ ...base, idleSeconds: 29.99, hasInput: true });
    expect(r).toEqual({ idleSeconds: 0, action: 'none' });
  });

  it('does not retrigger every frame while the cinematic is already running', () => {
    const r = stepIdleCinematic({ ...base, idleSeconds: 40, cinematicActive: true });
    expect(r.action).toBe('none');
  });

  it('any gameplay input ends a running cinematic', () => {
    const r = stepIdleCinematic({ ...base, idleSeconds: 5, hasInput: true, cinematicActive: true });
    expect(r).toEqual({ idleSeconds: 0, action: 'exit' });
  });

  it('a camera press while the cinematic runs is a cycle (near), not an input break, and resets the timer', () => {
    const r = stepIdleCinematic({ ...base, idleSeconds: 12, hasInput: true, cycleRequested: true, cinematicActive: true });
    expect(r).toEqual({ idleSeconds: 0, action: 'cycle' });
  });

  it('a camera press held together with movement still cycles instead of breaking out first', () => {
    const r = stepIdleCinematic({ ...base, hasInput: true, cycleRequested: true, cinematicActive: true });
    expect(r.action).toBe('cycle');
  });

  it('a camera press outside the cinematic resets the timer', () => {
    const r = stepIdleCinematic({ ...base, idleSeconds: 25, hasInput: true, cycleRequested: true });
    expect(r).toEqual({ idleSeconds: 0, action: 'cycle' });
  });
});
