// Only the `snippet` region appears in the guide. The declarations stand in for the canvas and
// the page state. The export after the region counts as a use of `input` for noUnusedLocals.
declare const canvas: HTMLCanvasElement;
declare const dragging: boolean;
declare const aiming: boolean;

// #region snippet
let lookX = 0;
let lookY = 0;

const input = {
  getMouseDeltaX: () => {
    const value = lookX;
    lookX = 0;
    return value;
  },
  getMouseDeltaY: () => {
    const value = lookY;
    lookY = 0;
    return value;
  },
  isAiming: () => aiming,
};

canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  lookX += event.movementX * 0.18;
  lookY += event.movementY * 0.18;
});
// #endregion snippet

export { input };
