# Capability matrix

| Capability | Babylon.js | three.js | PlayCanvas |
| --- | --- | --- | --- |
| Shared core controllers and profiles | yes | yes | yes |
| Plugin pipeline stages | yes | yes | yes |
| Water clearance | yes | yes | yes |
| Cinematic ground clearance | yes | yes | yes |
| Proximity follow hiding | yes | yes | yes |
| Body mount, strain, kick and rhythm | yes | yes | yes |
| Character metrics and crouch | yes | yes | yes |
| Dialogue shots | yes | yes | yes |
| Lens model and roll | yes | yes | yes |
| Scene query, sweep and options | yes | yes | yes |
| Events | yes | yes | yes |
| Cat demo world, cat.glb avatar and shared HUD | yes | yes | yes |
| Debug panel, photo mode, HUD helpers | Babylon extras | no | no |

Babylon keeps its own orchestrator because it owns `ArcRotateCamera` specifics and the legacy interface. The shared controllers, plugin runtime, metrics and clearance modules are used by both orchestrators. Debug and photo tools remain optional extras at `camera-lab/debug` and `camera-lab/game`.

The verification matrix covers Chromium, Chrome, Firefox, WebKit and a mobile Chromium viewport. Adapter parity is tested in unit tests and browser smoke tests.
