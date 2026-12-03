import { afterEach, describe, expect, it } from 'vitest';
import type { Scene } from '@babylonjs/core';
import { GAMEPLAY_DOM_SELECTORS, HudVisibility } from './HudVisibility';

interface FakeElement {
  style: { visibility: string };
}

const originalDocument = globalThis.document;

function installDom(selectors: Record<string, FakeElement[]>): void {
  (globalThis as { document?: unknown }).document = {
    querySelectorAll: (selector: string) => selectors[selector] ?? [],
  };
}

afterEach(() => {
  if (originalDocument) {
    globalThis.document = originalDocument;
  } else {
    delete (globalThis as { document?: unknown }).document;
  }
});

describe('HudVisibility DOM overlays', () => {
  it('includes both gameplay overlays by default', () => {
    expect(GAMEPLAY_DOM_SELECTORS).toContain('#minimap-dom-canvas');
    expect(GAMEPLAY_DOM_SELECTORS).toContain('#world-overlay-canvas');
  });

  it('hides and restores both gameplay DOM overlays', () => {
    const minimap: FakeElement = { style: { visibility: 'visible' } };
    const worldOverlay: FakeElement = { style: { visibility: '' } };
    installDom({
      '#minimap-dom-canvas': [minimap],
      '#world-overlay-canvas': [worldOverlay],
    });

    const hud = new HudVisibility({ layers: [] } as unknown as Scene);
    hud.hide({ domSelectors: GAMEPLAY_DOM_SELECTORS });

    expect(minimap.style.visibility).toBe('hidden');
    expect(worldOverlay.style.visibility).toBe('hidden');

    hud.show();

    expect(minimap.style.visibility).toBe('visible');
    expect(worldOverlay.style.visibility).toBe('');
  });
});
