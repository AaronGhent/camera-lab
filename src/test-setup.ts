// Silence noisy console output during test runs.
// console.error is left intact so real failures are still visible.
import { vi } from 'vitest';

vi.spyOn(console, 'log').mockImplementation(() => {});
vi.spyOn(console, 'info').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});

// Polyfill requestAnimationFrame and cancelAnimationFrame for test environments
if (typeof globalThis.requestAnimationFrame === 'undefined') {
  globalThis.requestAnimationFrame = (callback: FrameRequestCallback) => {
    return setTimeout(callback, 0);
  };
}

// Polyfill navigator: screens read navigator.userAgent for mobile detection
// and Node < 21 does not expose a global navigator. Desktop UA keeps mobile
// branches (layout scaling, touch handling) inactive under test.
if (typeof globalThis.navigator === 'undefined') {
  (globalThis as { navigator?: unknown }).navigator = {
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) CameraLab/1.0',
  };
}

if (typeof globalThis.cancelAnimationFrame === 'undefined') {
  globalThis.cancelAnimationFrame = (handle: number) => {
    clearTimeout(handle);
  };
}

// Polyfill OffscreenCanvas for Babylon.js GUI tests
// Babylon.js DynamicTexture uses OffscreenCanvas which isn't available in Node.js
if (typeof globalThis.OffscreenCanvas === 'undefined') {
  class OffscreenCanvasMock {
    width: number;
    height: number;
    
    constructor(width: number, height: number) {
      this.width = width;
      this.height = height;
    }
    
    getContext() {
      const gradientMock = {
        addColorStop: () => {},
      };
      
      return {
        canvas: this,
        fillRect: () => {},
        clearRect: () => {},
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
        putImageData: () => {},
        createImageData: () => ({ data: new Uint8ClampedArray(4) }),
        setTransform: () => {},
        drawImage: () => {},
        save: () => {},
        fillText: () => {},
        restore: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        closePath: () => {},
        stroke: () => {},
        translate: () => {},
        scale: () => {},
        rotate: () => {},
        arc: () => {},
        fill: () => {},
        measureText: () => ({ width: 0 }),
        transform: () => {},
        rect: () => {},
        clip: () => {},
        createRadialGradient: () => gradientMock,
        createLinearGradient: () => gradientMock,
        fillStyle: '',
        strokeStyle: '',
      };
    }
    
    convertToBlob() {
      return Promise.resolve(new Blob());
    }
    
    transferToImageBitmap() {
      return {} as ImageBitmap;
    }
  }
  
  (globalThis as any).OffscreenCanvas = OffscreenCanvasMock;
}

// Polyfill HTMLCanvasElement: the mini map binds the renderer's composite
// canvas, and instanceof checks must not throw in Node.
if (typeof globalThis.HTMLCanvasElement === 'undefined') {
  (globalThis as any).HTMLCanvasElement = (globalThis as any).OffscreenCanvas;
}
