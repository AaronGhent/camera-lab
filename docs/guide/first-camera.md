# First camera

Every adapter follows the same shape: create a camera, create a follow transform, pass an input object, call `update(dt)` once per frame, then render.

## Babylon.js

<<< @/snippets/first-camera-1.ts#snippet{ts}

## three.js

<<< @/snippets/first-camera-2.ts#snippet{ts}

three.js raycasts read `matrixWorld`. Update the scene before `system.update()` when objects moved, because occlusion and dithering run during the update. Calling `query.invalidate()` after adding or removing scene objects drops the candidate cache; it otherwise refreshes within 100 ms.

## PlayCanvas

<<< @/snippets/first-camera-3.ts#snippet{ts}

Keep the camera entity under the application root unless you also account for its parent transform. The system writes a local position and a world look-at rotation.

## Frame cost

The optional scene query adds occlusion and prop fading. Omit `sceneQuery` when you do not need them. The query caches its candidate list for 100 ms; call `invalidate()` when the scene hierarchy changes and the cache would be stale.
