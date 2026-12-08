# Controls

> Applies when: changing input, movement, keybindings or the HUD hint.

## Current bindings

| Action | Binding |
| --- | --- |
| Move | W/A/S/D or arrows |
| Sprint | Shift (held) |
| Jump | Space |
| Look | Pointer drag on the canvas |
| Focus mesh | Double-click a pickable mesh |
| HUD actions | Mode, preset, focus, release, shake and reset buttons |

Movement is camera-relative: forward follows the camera azimuth. Keep `LabInputManager` as the only DOM listener owner; dispose listeners when the demo tears down.

## Rules

- Keep the HUD hint and README controls in sync with the code.
- Do not capture keys while focus is in an input, textarea, select or contenteditable element.
- Clear held keys on window blur so the player does not drift.
- Prefer frame-rate independent smoothing (rates in 1/s) over per-frame constants.
- Add a new binding only if the HUD or README tells the player about it. A hidden control is a dead control.
- Gamepad support is not implemented. Do not claim it in docs.
