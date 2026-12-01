# Third-party notices

`LICENSE` (MIT) covers the code and documentation written for this project. The assets and libraries below keep their own licenses and are not covered by the MIT license.

## Cat model

| | |
| --- | --- |
| Work | "Rigged and animated Cat" by JonasDichelle, Blend Swap blend #86110 |
| Source | https://blendswap.com/blend/18519 (checked 2026-11-30). The older address on the saved license page, `http://www.blendswap.com/blends/view/86110`, redirects there. |
| License | Creative Commons Attribution 3.0 Unported, https://creativecommons.org/licenses/by/3.0/ |
| Files | `public/cat/cat.glb` (modified and compressed), `assets-src/cat/cat.blend` (the Blender source that `cat.glb` is built from, downloaded from Blend Swap), `public/cat/86110 - LICENSE.html` (the license page saved from Blend Swap) |

`public/cat/cat.glb` is an adaptation of the work. `scripts/rebuild-cat-glb.py` converts the particle hair to skinned strand geometry, bakes an eye texture with explicit UVs, and exports the existing rig and the walk and run actions to glTF. The glTF file carries the credit "Rigged and animated Cat by JonasDichelle (BlendSwap), CC-BY 3.0" in its `asset.copyright` field. Keep that field when the file is regenerated.

The exported file is then compressed with glTF Transform (`@gltf-transform/cli` 4.5.1, MIT, Copyright (c) 2024 Don McCurdy). The textures are converted from PNG to WebP, near-lossless. The geometry is compressed with `EXT_meshopt_compression` and stored as quantized integers (`KHR_mesh_quantization`), with positions at 16 bits. The file went from 10,389,212 bytes to 2,571,080 bytes. No node, joint, mesh or animation name and no vertex count changed, but the stored textures, vertex attributes and animation keyframes are rounded to the precision of those formats. The exact commands are in the docstring of `scripts/rebuild-cat-glb.py`. Because of the meshopt compression, the demo needs the decoder listed under Libraries below.

## Fonts

Arimo and Rubik Glitch are licensed under the SIL Open Font License 1.1. [`src/assets/fonts/OFL.txt`](src/assets/fonts/OFL.txt) holds the copyright lines and the license text. Each font file also carries its copyright line and license URL in its metadata.

| Font | Files in `src/assets/fonts/` | Copyright line in the files |
| --- | --- | --- |
| Arimo (version 1.341) | `arimo-latin.woff2`, `arimo-latin-ext.woff2` | Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo) |
| Rubik Glitch (version 2.200) | `rubik-glitch-latin.woff2`, `rubik-glitch-latin-ext.woff2` | Copyright 2020 The Rubik Filtered Project Authors (https://github.com/NaN-xyz/Rubik-Filtered) |

The `@font-face` rules in `src/style.css` use the Latin and Latin Extended subsets.

The SIL OFL 1.1 license text, copied from `src/assets/fonts/OFL.txt`:

```text
Copyright 2020 The Arimo Project Authors (https://github.com/googlefonts/arimo)
Copyright 2020 The Rubik Filtered Project Authors (https://github.com/NaN-xyz/Rubik-Filtered)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://openfontlicense.org


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## Libraries in the hosted demo

The demo and the examples bundle packages from npm: Babylon.js (`@babylonjs/core`, `@babylonjs/gui` and `@babylonjs/loaders`, Apache-2.0), three.js (MIT), PlayCanvas (MIT) and Tweakpane (MIT). Each keeps its own license. The published `camera-lab` package bundles none of them. They are optional peer dependencies.

### Meshopt decoder

`public/cat/cat.glb` is compressed with `EXT_meshopt_compression`, so the demo needs a meshopt decoder at runtime. Babylon.js loads one from `https://cdn.babylonjs.com` unless told otherwise. The demo sets its own URL in `CatModelAsset.load` (`src/engine/player/babylonjs/CatModel.ts`) and serves the decoder itself, so the page fetches no code from a third-party host.

| | |
| --- | --- |
| Work | meshoptimizer decoder by Arseny Kapoulkine, https://github.com/zeux/meshoptimizer |
| Version | The file's header says it was built from meshoptimizer 0.20. It is the copy that `@babylonjs/core` 9.37.1 ships in `assets/meshopt/meshopt_decoder.js`. |
| License | MIT. The file header reads "Copyright (C) 2016-2024, by Arseny Kapoulkine". The license file that ships beside it in `@babylonjs/core` reads "Copyright (c) 2016-2026 Arseny Kapoulkine", and that text is below and in `public/vendor/meshopt_decoder.LICENSE.txt`. |
| File | `public/vendor/meshopt_decoder.js`, 25,486 bytes, unmodified. sha256 `a706bbac4cfbea66798936a2c35d1036f594fec955514508e9c14ec329f020fd`, the same as the file Babylon.js 9.37.1 serves from its CDN. |

The file is vendored as published, so its tab indentation and missing final newline do not follow `.editorconfig`. When `@babylonjs/core` is upgraded, copy `node_modules/@babylonjs/core/assets/meshopt/meshopt_decoder.js` over it and update the version and checksum above.

```text
MIT License

Copyright (c) 2016-2026 Arseny Kapoulkine

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
