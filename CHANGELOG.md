# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- `@types/three` as an optional peer dependency, for the types the `camera-lab/three` declarations refer to.

### Changed

- Renamed the Babylon `QueryOcclusionResolver` to `BabylonQueryOcclusionResolver`, so no two entry points export different classes under one name. The core `QueryOcclusionResolver` keeps its name. The unused `EngineOcclusionResolver` alias is removed.
- `ShakeParams.axisMask` is optional. An omitted mask, or an omitted axis in it, moves that axis. Before, omitting the mask left every axis still.
- Peer ranges have upper bounds: `three` and `@types/three` below 0.188, `playcanvas` below 3.
- Removed the `engines` field. `packageManager` pins pnpm.

## [0.2.0] - 2026-11-27

### Added

- Engine-agnostic `CameraRig` core with no engine, DOM or game imports.
- Babylon.js, three.js and PlayCanvas adapters that implement `CameraRigBackend`.
- Subpath exports for the core, each adapter and the player: `camera-lab/core`, `camera-lab/babylon`, `camera-lab/three`, `camera-lab/playcanvas` and `camera-lab/player`.
- Docs guide in `docs/guide` and a TypeDoc API reference generated from TSDoc.
- Multi-page demo build for the Vite site.
