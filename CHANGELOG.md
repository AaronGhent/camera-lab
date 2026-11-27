# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-11-27

### Added

- Engine-agnostic `CameraRig` core with no engine, DOM or game imports.
- Babylon.js, three.js and PlayCanvas adapters that implement `CameraRigBackend`.
- Subpath exports for the core, each adapter and the player: `camera-lab/core`, `camera-lab/babylon`, `camera-lab/three`, `camera-lab/playcanvas` and `camera-lab/player`.
- Docs guide in `docs/guide` and a TypeDoc API reference generated from TSDoc.
- Multi-page demo build for the Vite site.

### Changed

- Renamed the package from `babylon-camera-lab` to `camera-lab`.
