# Third-party notices

`LICENSE` (MIT) covers the code and documentation written for this project. The assets and libraries below keep their own licenses and are not covered by the MIT license.

## Cat model

| | |
| --- | --- |
| Work | "Rigged and animated Cat" by JonasDichelle, Blend Swap blend #86110 |
| Source | https://blendswap.com/blend/18519 (checked 2026-11-30). The older address on the saved license page, `http://www.blendswap.com/blends/view/86110`, redirects there. |
| License | Creative Commons Attribution 3.0 Unported, https://creativecommons.org/licenses/by/3.0/ |
| Files | `public/cat/cat.glb` (modified), `assets-src/cat/cat.blend` (the Blender source that `cat.glb` is built from, downloaded from Blend Swap), `public/cat/86110 - LICENSE.html` (the license page saved from Blend Swap) |

`public/cat/cat.glb` is an adaptation of the work. `scripts/rebuild-cat-glb.py` converts the particle hair to skinned strand geometry, bakes an eye texture with explicit UVs, and exports the existing rig and the walk and run actions to glTF. The glTF file carries the credit "Rigged and animated Cat by JonasDichelle (BlendSwap), CC-BY 3.0" in its `asset.copyright` field. Keep that field when the file is regenerated.

## Fonts

Arimo and Rubik Glitch are licensed under the SIL Open Font License 1.1. [`src/assets/fonts/OFL.txt`](src/assets/fonts/OFL.txt) holds the copyright lines and the license text. Each font file also carries its copyright line and license URL in its metadata.

| Font | Files in `src/assets/fonts/` | Copyright line in the files |
| --- | --- | --- |
| Arimo (version 1.341) | `arimo-latin.woff2`, `arimo-latin-ext.woff2` | Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) |
| Rubik Glitch (version 2.200) | `rubik-glitch-latin.woff2`, `rubik-glitch-latin-ext.woff2` | Copyright 2020 The Rubik Filtered Project Authors (https://github.com/NaN-xyz/Rubik-Filtered) |

The `@font-face` rules in `src/style.css` use the Latin and Latin Extended subsets.

## Libraries in the hosted demo

The demo and the examples bundle packages from npm: Babylon.js (`@babylonjs/core`, `@babylonjs/gui` and `@babylonjs/loaders`, Apache-2.0), three.js (MIT), PlayCanvas (MIT) and Tweakpane (MIT). Each keeps its own license. The published `camera-lab` package bundles none of them. They are optional peer dependencies.
