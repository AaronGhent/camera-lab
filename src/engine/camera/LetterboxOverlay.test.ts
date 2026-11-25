// Unit tests for LetterboxOverlay
// Validates: Requirements 5.1

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// BabylonJS GUI stubs
// ---------------------------------------------------------------------------

vi.mock('@babylonjs/gui', () => {
  class MockControl {
    static VERTICAL_ALIGNMENT_TOP = 0;
    static VERTICAL_ALIGNMENT_CENTER = 2;
    static VERTICAL_ALIGNMENT_BOTTOM = 1;
    static HORIZONTAL_ALIGNMENT_CENTER = 1;
  }

  class MockRectangle {
    name: string;
    width = '';
    height = '';
    background = '';
    thickness = 0;
    color = '';
    cornerRadius = 0;
    verticalAlignment = 0;
    horizontalAlignment = 0;
    top = '';
    isVisible = true;
    isHitTestVisible = true;
    _disposed = false;

    constructor(name: string) {
      this.name = name;
    }
    dispose() {
      this._disposed = true;
    }
  }

  class MockAdvancedDynamicTexture {
    _controls: unknown[] = [];
    addControl(control: unknown) {
      this._controls.push(control);
    }
    removeControl(control: unknown) {
      const idx = this._controls.indexOf(control);
      if (idx !== -1) this._controls.splice(idx, 1);
    }
  }

  return {
    AdvancedDynamicTexture: MockAdvancedDynamicTexture,
    Rectangle: MockRectangle,
    Control: MockControl,
  };
});

import { AdvancedDynamicTexture } from '@babylonjs/gui';
import { LetterboxOverlay } from './LetterboxOverlay';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeGui(): AdvancedDynamicTexture {
  return new AdvancedDynamicTexture() as unknown as AdvancedDynamicTexture;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('LetterboxOverlay', () => {
  let gui: AdvancedDynamicTexture;
  let overlay: LetterboxOverlay;

  beforeEach(() => {
    gui = makeGui();
    overlay = new LetterboxOverlay(gui);
  });

  // 1. Constructor creates two Rectangle controls and adds them to the GUI
  describe('constructor', () => {
    it('adds exactly two controls to the GUI texture', () => {
      expect((gui as any)._controls).toHaveLength(2);
    });

    it('creates a top bar named "letterboxTop"', () => {
      const controls = (gui as any)._controls as Array<{ name: string }>;
      expect(controls.some(c => c.name === 'letterboxTop')).toBe(true);
    });

    it('creates a bottom bar named "letterboxBottom"', () => {
      const controls = (gui as any)._controls as Array<{ name: string }>;
      expect(controls.some(c => c.name === 'letterboxBottom')).toBe(true);
    });

    it('starts with isVisible false', () => {
      expect(overlay.isVisible).toBe(false);
    });
  });

  // 2. show() sets isVisible to true and starts animation
  describe('show()', () => {
    it('sets isVisible to true', () => {
      overlay.show(13);
      expect(overlay.isVisible).toBe(true);
    });

    it('remains visible after calling show() multiple times', () => {
      overlay.show(12);
      overlay.show(15);
      expect(overlay.isVisible).toBe(true);
    });

    it('animates bar height toward the target after update()', () => {
      overlay.show(13);
      // After a full animation duration update the bars should reach target
      overlay.update(0.3);
      const controls = (gui as any)._controls as Array<{ height: string }>;
      // Both bars should have the target height applied
      for (const ctrl of controls) {
        expect(ctrl.height).toBe('13%');
      }
    });

    it('partially animates bar height for a partial delta', () => {
      overlay.show(10);
      // Half-way through the 0.3 s animation
      overlay.update(0.15);
      const controls = (gui as any)._controls as Array<{ height: string }>;
      // Height should be ~5% (half of 10%)
      for (const ctrl of controls) {
        const pct = parseFloat(ctrl.height);
        expect(pct).toBeGreaterThan(0);
        expect(pct).toBeLessThan(10);
      }
    });
  });

  // 3. hide() sets isVisible to false
  describe('hide()', () => {
    it('sets isVisible to false after show()', () => {
      overlay.show(13);
      overlay.hide();
      expect(overlay.isVisible).toBe(false);
    });

    it('animates bars back to 0% after hide() + full update', () => {
      overlay.show(13);
      overlay.update(0.3); // fully shown
      overlay.hide();
      overlay.update(0.3); // fully hidden
      const controls = (gui as any)._controls as Array<{ height: string }>;
      for (const ctrl of controls) {
        expect(ctrl.height).toBe('0%');
      }
    });

    it('isVisible is false even before animation completes', () => {
      overlay.show(13);
      overlay.hide();
      // No update called yet — isVisible should already be false
      expect(overlay.isVisible).toBe(false);
    });
  });

  // 4. update() advances animation
  describe('update()', () => {
    it('does nothing when not animating', () => {
      // No show/hide called — update should be a no-op
      const controls = (gui as any)._controls as Array<{ height: string }>;
      const heightsBefore = controls.map(c => c.height);
      overlay.update(1.0);
      const heightsAfter = controls.map(c => c.height);
      expect(heightsAfter).toEqual(heightsBefore);
    });

    it('clamps animation at target when deltaTime exceeds duration', () => {
      overlay.show(14);
      overlay.update(999); // way beyond duration
      const controls = (gui as any)._controls as Array<{ height: string }>;
      for (const ctrl of controls) {
        expect(ctrl.height).toBe('14%');
      }
    });
  });

  // 5. dispose() removes controls from the GUI and disposes them
  describe('dispose()', () => {
    it('removes both controls from the GUI texture', () => {
      overlay.dispose();
      expect((gui as any)._controls).toHaveLength(0);
    });

    it('disposes the top bar Rectangle', () => {
      const controls = (gui as any)._controls as Array<{ name: string; _disposed: boolean }>;
      const topBar = controls.find(c => c.name === 'letterboxTop')!;
      overlay.dispose();
      expect(topBar._disposed).toBe(true);
    });

    it('disposes the bottom bar Rectangle', () => {
      const controls = (gui as any)._controls as Array<{ name: string; _disposed: boolean }>;
      const bottomBar = controls.find(c => c.name === 'letterboxBottom')!;
      overlay.dispose();
      expect(bottomBar._disposed).toBe(true);
    });
  });
});
