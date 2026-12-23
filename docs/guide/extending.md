# Plugins and collision

## Shared plugin pipeline

The plugin runtime lives in core, so Babylon.js, three.js and PlayCanvas run the same hooks in registration order.

```ts
camera.addPlugin({
  id: 'my-mod',
  afterFraming: (state) => {
    state.radius = Math.max(2, state.radius ?? 0);
  },
  afterPosition: (state) => {
    state.position.y += 0.1;
  },
  dispose: () => {},
});
```

Named hooks run before `onStage` for the same stage. Stages are `afterProfile`, `afterRotation`, `afterFraming`, `afterEffects`, `afterFocus`, `afterFirstPerson`, `beforeUpdate`, `afterSpline`, `afterOcclusion`, `afterAnimation`, `afterDithering`, `afterGround` and `afterPosition`.

A throwing hook is rolled back and skipped for that stage. The failure is reported once per plugin, stage and hook kind through `pluginError` and the host logger. Replacing a plugin by id disposes the old instance unless it is the same object.

## Collision queries

`ICameraSceneQuery` keeps the existing raycast methods and adds optional sweep, layer and tag options:

```ts
const query: ICameraSceneQuery = {
  raycast: (origin, direction, maxDistance) => null,
  raycastCone: () => [],
  findMeshesOnRay: () => [],
  hasLineOfSight: () => true,
  ceilingCheck: () => null,
  sweepSphere: (origin, direction, radius, maxDistance) => null,
};
```

`sweepSphere` is optional. `QueryOcclusionResolver` uses it when present and falls back to raycasts otherwise. Pass `{ layerMask, ignoreTags }` to filter picks. The Babylon, three.js and PlayCanvas render queries implement a five-ray approximate sweep so near-plane protection works without a physics dependency.

`CameraConfiner` clamps a camera position. Built-in confiners are `BoxConfiner`, `SphereConfiner`, `VerticalBandConfiner` and `CompositeConfiner`. Pass one with `options.confiner` or call `setConfiner`.

## Persistence

`serializeCameraDocument` and `parseCameraDocument` handle versioned profile documents with validation and migration. The document contains profiles, the active profile, perspective and accessibility settings. `migrateCameraDocument` converts versionless legacy objects into schema version 1.
