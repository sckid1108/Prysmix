# Test fixtures

Small files for testing Prysmix: one per v1 format, plus edge cases and a mixed folder.

## Source and licence

Every file here was generated for Prysmix by `make_fixtures.py` in this folder, from synthetic
content only: test cards drawn with Pillow (labels in Pillow's bundled default font, Aileron, which
is CC0), and ffmpeg's `testsrc2` video and `sine` audio sources. No third-party photos, footage or
sounds are used. The files are part of Prysmix and are covered by the project's GPLv3 licence.

Made with Python 3.13.17, Pillow 13.0.0 and ffmpeg version 9.0-full_build-www.gyan.dev.
Run `python tests/fixtures/make_fixtures.py` to remake them and this README. The script decodes each
file again after writing it (Pillow, or ffmpeg for EXR, HDR, JPEG XL and HEIF; PSB, XCF and DNG
are checked by reading back their structure), and fails if any file is over 2 MB.

Most images are a 320x240 test card: a gradient with red (top-left), green (top-right), blue
(bottom-left) and yellow (bottom-right) corners, a white arrow pointing up, "TOP" above it and the
format name below. A decoder that flips, rotates or swaps colour channels shows it at a glance.

## Video (spec/requirements/media)

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `video/sample.mp4` | 60,331 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mov,mp4,m4a,3gp,3g2,mj2: video h264, audio aac) |
| `video/sample.m4v` | 60,319 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mov,mp4,m4a,3gp,3g2,mj2: video h264, audio aac) |
| `video/sample.mov` | 60,386 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mov,mp4,m4a,3gp,3g2,mj2: video h264, audio aac) |
| `video/sample.webm` | 51,810 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (matroska,webm: video vp9, audio opus) |
| `video/sample.mkv` | 59,153 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (matroska,webm: video h264, audio aac) |
| `video/sample.avi` | 148,922 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (avi: video mpeg4, audio mp3) |
| `video/sample.ogv` | 77,918 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (ogg: video theora, audio vorbis) |
| `video/sample.wmv` | 157,607 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (asf: video wmv2, audio wmav2) |
| `video/sample.flv` | 155,082 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (flv: audio mp3, video flv1) |
| `video/sample.ts` | 72,944 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mpegts: video h264, audio aac) |
| `video/sample.mts` | 86,016 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mpegts: video h264, audio ac3) |
| `video/sample.mpg` | 190,464 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mpeg: video mpeg1video, audio mp2) |
| `video/sample.mpeg` | 192,512 B | 2 s 192x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (mpeg: video mpeg2video, audio mp2) |
| `video/xvid.mp4` | 82,049 B | 2 s 192x144 video whose sound (AAC) the WebView can play, but not its picture (MPEG-4 ASP) | ffmpeg testsrc2 + sine (mov,mp4,m4a,3gp,3g2,mj2: video mpeg4, audio aac) |
| `video/snow.avi` | 124,436 B | 2 s 192x144 video in Snow, which Prysmix has no decoder for | ffmpeg testsrc2 + sine (avi: video snow, audio mp3) |
| `video/sample.vob` | 198,656 B | 2 s 176x144 video with a 440 Hz tone, as on a DVD | ffmpeg testsrc2 + sine (mpeg: video mpeg2video, audio ac3) |
| `video/sample.3gp` | 125,961 B | 2 s 176x144 video with a 440 Hz tone, as from an old phone | ffmpeg testsrc2 + sine (mov,mp4,m4a,3gp,3g2,mj2: video h263, audio aac) |
| `video/sample.asf` | 164,007 B | 2 s 176x144 video with a 440 Hz tone | ffmpeg testsrc2 + sine (asf: video wmv2, audio wmav2) |
| `video/sample.m2v` | 168,942 B | 2 s 176x144 bare MPEG-2 video, with no sound, length or index | ffmpeg testsrc2 (mpegvideo: video mpeg2video) |
| `video/sample.divx` | 147,434 B | 2 s 176x144 video with a 440 Hz tone, an AVI by another name | ffmpeg testsrc2 + sine (avi: video mpeg4, audio mp3) |
| `video/sound-only.asf` | 19,744 B | 2 s 440 Hz tone in a video format, with no picture | ffmpeg sine (asf: audio wmav2) |

## Audio (spec/requirements/media)

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `audio/sample.mp3` | 16,528 B | 2 s 440 Hz tone | ffmpeg sine (mp3: audio mp3) |
| `audio/sample.wav` | 176,444 B | 2 s 440 Hz tone | ffmpeg sine (wav: audio pcm_s16le) |
| `audio/sample.flac` | 39,009 B | 2 s 440 Hz tone | ffmpeg sine (flac: audio flac) |
| `audio/sample.aac` | 17,057 B | 2 s 440 Hz tone | ffmpeg sine (aac: audio aac) |
| `audio/sample.m4a` | 17,563 B | 2 s 440 Hz tone | ffmpeg sine (mov,mp4,m4a,3gp,3g2,mj2: audio aac) |
| `audio/sample.ogg` | 6,662 B | 2 s 440 Hz tone | ffmpeg sine (ogg: audio vorbis) |
| `audio/sample.opus` | 10,138 B | 2 s 440 Hz tone | ffmpeg sine (ogg: audio opus) |
| `audio/sample.aiff` | 176,454 B | 2 s 440 Hz tone | ffmpeg sine (aiff: audio pcm_s16be) |
| `audio/sample.wma` | 19,644 B | 2 s 440 Hz tone | ffmpeg sine (asf: audio wmav2) |

## Images shown by the WebView (spec/requirements/images)

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `images/webview/sample.png` | 3,099 B | 320x240 RGB test card | Pillow PNG |
| `images/webview/sample.jpg` | 5,610 B | 320x240 test card | Pillow JPEG, quality 85 |
| `images/webview/sample.jfif` | 5,586 B | 320x240 test card, a JPEG saved as .jfif | Pillow JPEG, quality 85 |
| `images/webview/sample.gif` | 9,999 B | 6-frame animated GIF, 160x120, loops | Pillow GIF, save_all, 120 ms frames |
| `images/webview/sample.apng` | 5,886 B | 6-frame animated PNG, 160x120, loops | Pillow PNG with save_all (APNG), 120 ms frames |
| `images/webview/sample.webp` | 6,868 B | 6-frame animated WebP, 160x120, loops | Pillow WebP (libwebp), save_all, 120 ms frames |
| `images/webview/sample.svg` | 929 B | 320x240 SVG test card (vector) | Written by hand in make_fixtures.py |
| `images/webview/sample.bmp` | 230,454 B | 320x240 24-bit BMP test card | Pillow BMP |
| `images/webview/sample.ico` | 6,397 B | Windows icon with 16, 32, 48 and 256 px images | Pillow ICO |
| `images/webview/sample.avif` | 1,834 B | 320x240 AVIF test card | Pillow AVIF, quality 70 |
| `images/webview/exif-orientation-6.jpg` | 5,653 B | JPEG stored 240x320 on its side with EXIF Orientation 6; shown upright it is 320x240 with TOP up | Pillow JPEG, pixels rotated 90 degrees anticlockwise, EXIF Orientation = 6 |
| `images/webview/transparent.png` | 4,596 B | 320x240 RGBA PNG: alpha ramps left to right, a fully transparent top-left corner, a half-transparent disc | Pillow PNG, RGBA |

## Images decoded by ImageMagick (spec/requirements/images)

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `images/magick/sample.tif` | 18,800 B | 320x240 RGB TIFF test card | Pillow TIFF, LZW |
| `images/magick/sample.tiff` | 10,400 B | 3-page 320x240 TIFF; page 1 is the upright test card, pages 2 and 3 differ | Pillow TIFF, save_all, deflate |
| `images/magick/sample.psd` | 576,224 B | 320x240 Photoshop document: 2 layers (background, 63% magenta box) + flattened composite | Written by make_fixtures.py (PSD version 1, raw channels) |
| `images/magick/sample.psb` | 230,444 B | 320x240 Photoshop large document (PSB), flattened composite only, no layers | Written by make_fixtures.py (PSD version 2, raw channels) |
| `images/magick/sample.xcf` | 12,615 B | 320x240 GIMP image: RGB background + 63% magenta RGBA box layer at (100, 80) | Written by make_fixtures.py (XCF version 0, RLE tiles) |
| `images/magick/sample.tga` | 5,931 B | 320x240 24-bit Targa test card | Pillow TGA, RLE |
| `images/magick/sample.dds` | 38,528 B | 320x240 DirectDraw Surface, DXT1 (BC1) compressed | Pillow DDS, pixel_format DXT1 |
| `images/magick/sample.exr` | 9,960 B | 320x240 OpenEXR, half-float RGB, ZIP16 compressed | ffmpeg exr encoder from a Pillow test card |
| `images/magick/sample.hdr` | 11,181 B | 320x240 Radiance RGBE HDR | ffmpeg hdr encoder from a Pillow test card |
| `images/magick/sample.heic` | 4,157 B | 320x240 HEIF still, HEVC (x265) coded, brand heic | HEVC frame from ffmpeg libx265, wrapped in a HEIF container by make_fixtures.py |
| `images/magick/sample.heif` | 4,104 B | 320x240 HEIF still, HEVC (x265) coded, brand mif1 | HEVC frame from ffmpeg libx265, wrapped in a HEIF container by make_fixtures.py |
| `images/magick/sample.jxl` | 3,785 B | 320x240 JPEG XL test card | ffmpeg libjxl encoder from a Pillow test card |
| `images/magick/sample.jp2` | 9,948 B | 320x240 JPEG 2000 (JP2 container) test card | Pillow JPEG 2000 (OpenJPEG), lossless |
| `images/magick/sample.qoi` | 3,346 B | 320x240 QOI test card | Pillow QOI |
| `images/magick/sample.pcx` | 12,268 B | 320x240 24-bit PCX test card | Pillow PCX |
| `images/magick/sample.ppm` | 230,415 B | 320x240 binary PPM (P6) test card | Pillow PPM (P6) |
| `images/magick/sample.pgm` | 76,815 B | 320x240 binary PGM (P5) grey test card | Pillow PGM (P5) |
| `images/magick/sample.pbm` | 9,611 B | 320x240 binary PBM (P4) black-and-white test card | Pillow PBM (P4) |
| `images/magick/sample.dng` | 38,908 B | 160x120 camera RAW: DNG 1.4, RGGB Bayer mosaic, 16-bit samples, white level 4095 | Written by make_fixtures.py (uncompressed CFA TIFF with DNG tags, linear sRGB colour matrix) |

## Edge cases

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `edge/damaged.png` | 1,239 B | A PNG cut off part-way through its image data (first 40% of images/webview/sample.png) | Truncated copy made by make_fixtures.py |
| `edge/unsupported.xyz` | 54 B | A file whose extension Prysmix does not support (plain text) | Written by make_fixtures.py |
| `edge/photo #1.png` | 3,099 B | Copy of images/webview/sample.png named with "#" (Windows forbids "?" in file names) | Copied by make_fixtures.py |

## Mixed folder

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `mixed/img1.png` | 3,099 B | Copy of images/webview/sample.png | Copied by make_fixtures.py |
| `mixed/img2.jpg` | 5,610 B | Copy of images/webview/sample.jpg | Copied by make_fixtures.py |
| `mixed/img3.webp` | 6,868 B | Copy of images/webview/sample.webp | Copied by make_fixtures.py |
| `mixed/Img4.gif` | 9,999 B | Copy of images/webview/sample.gif | Copied by make_fixtures.py |
| `mixed/img5.bmp` | 230,454 B | Copy of images/webview/sample.bmp | Copied by make_fixtures.py |
| `mixed/img9.svg` | 929 B | Copy of images/webview/sample.svg | Copied by make_fixtures.py |
| `mixed/img10.png` | 4,596 B | Copy of images/webview/transparent.png | Copied by make_fixtures.py |
| `mixed/img11.mp3` | 16,528 B | Copy of audio/sample.mp3 | Copied by make_fixtures.py |
| `mixed/img12.mp4` | 60,331 B | Copy of video/sample.mp4 | Copied by make_fixtures.py |
| `mixed/IMG20.jpeg` | 5,653 B | Copy of images/webview/exif-orientation-6.jpg | Copied by make_fixtures.py |
| `mixed/img21.wav` | 176,444 B | Copy of audio/sample.wav | Copied by make_fixtures.py |
| `mixed/img100.webm` | 51,810 B | Copy of video/sample.webm | Copied by make_fixtures.py |
| `mixed/img101.avif` | 1,834 B | Copy of images/webview/sample.avif | Copied by make_fixtures.py |
| `mixed/.hidden.png` | 3,099 B | Hidden file (dot-name) among the mixed files: folder listing must skip it | Copy of images/webview/sample.png, by make_fixtures.py |
| `mixed/subfolder/img6.png` | 3,099 B | A file inside a sub-folder of mixed: folder listing must skip the sub-folder | Copy of images/webview/sample.png, by make_fixtures.py |

`mixed/` holds 13 supported files of mixed kinds, plus `.hidden.png` and
`subfolder/`, which folder listing must skip.

Natural, case-insensitive order (what Prysmix steps through):

`img1.png`, `img2.jpg`, `img3.webp`, `Img4.gif`, `img5.bmp`, `img9.svg`, `img10.png`, `img11.mp3`, `img12.mp4`, `IMG20.jpeg`, `img21.wav`, `img100.webm`, `img101.avif`

Plain code-point order, which differs:

`IMG20.jpeg`, `Img4.gif`, `img1.png`, `img10.png`, `img100.webm`, `img101.avif`, `img11.mp3`, `img12.mp4`, `img2.jpg`, `img21.wav`, `img3.webp`, `img5.bmp`, `img9.svg`

## 2D CAD (spec/requirements/cad-2d)

These aren't made by `make_fixtures.py`, and running it rewrites this README without this
section, so put it back after a rerun. Run `node tests/fixtures/cad2d/make_cad2d.mjs` to remake
`entities.dxf` and `entities-binary.dxf`. They're written for Prysmix and covered by the project's GPLv3 licence.

`example_2000.dwg` isn't Prysmix's own: it's LibreDWG's test drawing, copied unchanged from
<https://raw.githubusercontent.com/LibreDWG/libredwg/0.13.4/test/test-data/example_2000.dwg>
(release tag 0.13.4). LibreDWG is GNU software, copyright Free Software Foundation, Inc., under the
GNU GPL version 3 or later, which is compatible with Prysmix's GPLv3. LibreDWG's pinned WASM build,
which Prysmix's tests read it with, can read DWG but can't write it, so the project can't make its
own.

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `cad2d/entities.dxf` | 2,194 B | R12 (AC1009) ASCII DXF with one each of LINE, CIRCLE, ARC, POLYLINE and LWPOLYLINE with bulges, ELLIPSE, SPLINE, SOLID, 3DFACE, POINT, TEXT, MTEXT and an INSERT with an ATTRIB; a colour 7 TEXT ("TITLE") alone on layer Title; nested blocks with base points and BYBLOCK colours; two blocks that insert each other; a paper space LINE; and an XLINE, which Prysmix doesn't draw | Written by `cad2d/make_cad2d.mjs` |
| `cad2d/entities-binary.dxf` | 2,666 B | The same drawing as `entities.dxf`, written as a binary DXF (the `AutoCAD Binary DXF` sentinel, then one-byte group codes and binary values) | Written by `cad2d/make_cad2d.mjs`, which converts the ASCII text it just wrote |
| `cad2d/example_2000.dwg` | 582,572 B | AutoCAD 2000 (AC1015) DWG on layers 0, Tavolo 2 and Tavolo 3: LINE, LWPOLYLINE, POLYLINE, ARC, ELLIPSE, SPLINE, SOLID, 3DFACE, POINT, TEXT, MTEXT, INSERTs of two blocks (one with an ATTRIB), plus dimensions, a hatch, a table and other entities Prysmix skips | LibreDWG 0.13.4's `test/test-data/example_2000.dwg`, GPLv3 or later, © Free Software Foundation, Inc. (URL above) |

## 3D meshes (spec/requirements/models-3d)

These aren't made by `make_fixtures.py` either, and running it rewrites this README without this
section, so put it back after a rerun. Run `node tests/fixtures/model3d/make_model3d.mjs` to remake
them all. Every file is generated from code by that script, with no third-party models or textures,
so they're Prysmix's own and covered by the project's GPLv3 licence. `draco.glb` is compressed with
the Draco encoder that ships in the `three` package (`examples/jsm/libs/draco`, Apache-2.0); only
its output is kept here.

Each model is the same vessel: 12 faceted sides in 9 rings, each ring turned a little further, closed
at the foot, 2 units tall and about 1.6 across, in clay red. It's taller than it is wide, so a model
that loads lying on its side shows it.

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `model3d/vessel.glb` | 3,828 B | Binary glTF 2.0 with one animation, a quarter turn a second about Y for four seconds | `make_model3d.mjs` |
| `model3d/textured.gltf` | 1,503 B | glTF 2.0 JSON whose buffer and texture are the two files beside it | `make_model3d.mjs` |
| `model3d/textured.bin` | 3,404 B | `textured.gltf`'s buffer: positions, UVs and indices | `make_model3d.mjs` |
| `model3d/clay.png` | 83 B | 8x8 checks in two clay reds, the texture of `textured.gltf` and `vessel.mtl` | `make_model3d.mjs` (zlib, no image library) |
| `model3d/references.gltf` | 6,411 B | glTF 2.0 with its buffer inline as a `data:` URI and four images that can't be read: `gone.png` (missing), `../outside.png`, `https://example.com/clay.png` and `C:\Windows\clay.png`. Each fills a texture slot (base colour, emissive, normal, occlusion) of the one material the clay vessel wears, so the loader asks for all four and the vessel shows untextured | `make_model3d.mjs` |
| `model3d/draco.glb` | 2,276 B | Binary glTF 2.0 whose geometry is compressed with `KHR_draco_mesh_compression` | `make_model3d.mjs`, with three's Draco encoder |
| `model3d/vessel.obj` | 8,377 B | Wavefront OBJ with UVs, naming `vessel.mtl` with `mtllib` | `make_model3d.mjs` |
| `model3d/vessel.mtl` | 72 B | `vessel.obj`'s material: a diffuse colour and `map_Kd -s 1 1 1 clay.png` | `make_model3d.mjs` |
| `model3d/vessel.fbx` | 4,980 B | ASCII FBX 7.4 with a mesh, a model and a Phong material | `make_model3d.mjs` |
| `model3d/vessel.stl` | 10,284 B | Binary STL with face normals | `make_model3d.mjs` |
| `model3d/vessel.ply` | 6,012 B | ASCII PLY mesh with vertex colours | `make_model3d.mjs` |
| `model3d/splat.ply` | 728 B | ASCII PLY of four Gaussian splats (`f_dc_*`, `opacity`, `scale_*`, `rot_*`), which goes to the splat viewer, whose library reads only binary PLY, so it gets the damaged card | `make_model3d.mjs` |
| `model3d/vessel.dae` | 5,773 B | COLLADA 1.4.1, Y up, with a Lambert material | `make_model3d.mjs` |
| `model3d/vessel.3ds` | 3,460 B | 3D Studio mesh, Z up as 3ds Max writes it, with one material | `make_model3d.mjs` |
| `model3d/vessel.3mf` | 3,140 B | 3MF core package in millimetres, Z up as the 3MF spec has it, with a base material | `make_model3d.mjs`, zipped with three's fflate |
| `model3d/vessel.usdz` | 6,854 B | USDZ: an uncompressed zip holding one ASCII USD layer with a UsdPreviewSurface material | `make_model3d.mjs`, zipped with three's fflate |

## Gaussian splats (spec/requirements/models-3d)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `node tests/fixtures/splats/make_splats.mjs` to remake all four. The
script writes `.splat`, `.ply` and `.spz` itself, and `.ksplat` with the splat library's own writer
(`@mkkellogg/gaussian-splats-3d`, from `node_modules`). Nothing is downloaded, so they're Prysmix's own and
covered by the project's GPLv3 licence.

Every file holds the same 1,600 round splats (0.03 wide, opacity 230 of 255) on a standing ellipsoid
0.6 across and 1 tall, Y up, clay red at the foot and teal at the top. It's taller than it is wide, so
a scene that loads lying on its side shows it.

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `splats/cloud.splat` | 51,200 B | The 32-byte-a-splat `.splat` format: position and scale as float32, RGBA and rotation as bytes | `make_splats.mjs` |
| `splats/cloud.ksplat` | 75,520 B | `.ksplat`, uncompressed (compression level 0), made from `cloud.splat` | `make_splats.mjs`, with the library's `SplatBufferGenerator` |
| `splats/cloud.spz` | 10,419 B | `.spz` version 2: gzip of 24-bit fixed-point positions, alphas, colours, log scales and rotations, with no spherical harmonics | `make_splats.mjs` (zlib) |
| `splats/cloud.ply` | 109,261 B | Binary little-endian PLY as 3D Gaussian Splatting writes it: `x y z nx ny nz f_dc_0..2 opacity scale_0..2 rot_0..3` as float32, with log scales and a logit opacity | `make_splats.mjs` |

## 3D CAD parts (spec/requirements/models-3d)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `node tests/fixtures/cad3d/make_cad3d.mjs` to remake them all. The
script writes every file as text itself, with no CAD program and no third-party models, so they're
Prysmix's own and covered by the project's GPLv3 licence. It then reads each one back with
occt-import-js from `node_modules`, and fails if a part doesn't give its 8 faces and colours, or if
the damaged file reads.

Each part is the same bracket: an L-shaped profile 40 × 30 mm, 10 mm thick, extruded 20 mm along Z.
That's a planar B-rep solid of 8 faces, 18 edges and 12 vertices. Where faces are coloured, its two
L-shaped ends are clay red (sRGB 0.8, 0.32, 0.22), the two faces of the inside corner gold
(0.93, 0.72, 0.16) and the other four sides steel blue (0.22, 0.46, 0.74).

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `cad3d/bracket.step` | 11,097 B | STEP AP214 (ISO 10303-21) solid, each face coloured by its own `STYLED_ITEM` | `make_cad3d.mjs` |
| `cad3d/bracket.stp` | 8,990 B | The same solid in STEP AP214, coloured green (0.2, 0.62, 0.36) as a whole, so every face takes the part's colour | `make_cad3d.mjs` |
| `cad3d/bracket.iges` | 17,658 B | IGES 5.3: each face a trimmed plane (entity 144) bounded by lines, coloured by a colour definition (314) | `make_cad3d.mjs` |
| `cad3d/bracket.igs` | 16,929 B | The same IGES faces with no colours, so they show grey | `make_cad3d.mjs` |
| `cad3d/bracket.brep` | 2,706 B | OpenCascade's own BREP text format, which has no colours, so it shows grey | `make_cad3d.mjs` |
| `cad3d/bracket.brp` | 2,706 B | The same BREP text as `bracket.brep`, under the other extension | `make_cad3d.mjs` |
| `cad3d/damaged.step` | 4,993 B | The first 45% of `bracket.step`: cut off part-way through its faces, with no end | `make_cad3d.mjs` |

## Text, data, code and tables (spec/requirements/documents)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `node tests/fixtures/documents/make_documents.mjs` to remake them
all. The script writes each file from text in the script itself, so they're Prysmix's own and
covered by the project's GPLv3 licence.

| File | Size | What it is |
| --- | ---: | --- |
| `documents/sample.txt` | 429 B | Plain text, with a long line and an unbroken run of letters, to show wrapping |
| `documents/sample.log` | 132 B | Three log lines |
| `documents/sample.json` | 154 B | One line of JSON, which the viewer lays out, with a number too long for a double (12345678901234567890) that must stay as written |
| `documents/invalid.json` | 42 B | JSON with a trailing comma, shown as it is |
| `documents/sample.xml`, `sample.yaml`, `sample.toml` | 104 B, 64 B, 61 B | A small data file of each type, with a comment |
| `documents/sample.ts` | 137 B | TypeScript, a text `.ts` that must go to the code viewer, not the player |
| `documents/sample.py` | 85 B | Python |
| `documents/inspection_gate.v` | 213 B | The Verilog module from `design/code.html` |
| `documents/sample.vhd` | 312 B | The same gate in VHDL |
| `documents/inspection_register.csv`, `inspection_register.tsv` | 221 B, 219 B | The table from `design/csv.html`, comma- and tab-separated: a header and six rows, one cell with a comma in it |
| `documents/quoted.csv` | 112 B | Quoted fields with a comma, a doubled quote and a line break in them, and a last row with a cell missing |
| `documents/windows-1252.txt` | 11 B | `Café £5 €6` in Windows-1252 (bytes `E9`, `A3`, `80`), which isn't valid UTF-8 |
| `documents/utf16-le.txt` | 44 B | UTF-16 little-endian with a byte-order mark |
| `documents/binary.log` | 12 B | Bytes with zero in them, which are not text: the damaged card |
| `documents/inspection_notes.md` | 484 B | The Markdown page from `design/markdown.html`: headings, a list, a table, a picture beside it (`pictures/bearing-cover.svg`), a web picture and one outside the folder (`../images/webview/sample.jpg`, which must not be read), a web link and a relative link |
| `documents/pictures/bearing-cover.svg` | 278 B | The picture `inspection_notes.md` and `bulletin.html` show from their own folder |
| `documents/bulletin.html` | 1,162 B | The page from `design/html-preview.html`, for the safe preview: a heading, a list, a style sheet (`bulletin.css`) and a picture in its own folder, a web picture and web style sheet, a picture and a style sheet outside the folder (`../images/webview/sample.jpg`, which must not be read, and `../outside.css`), a web link and a relative link, and a script, a body-load handler, a click handler and a picture-load handler that would change the page if they ran |
| `documents/bulletin.css` | 31 B | The style sheet `bulletin.html` takes from its own folder: it colours the heading |

## PDF documents (spec/requirements/documents)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `node tests/fixtures/documents/make_pdfs.mjs` to remake them all. The
script writes each PDF itself, object by object, with text in standard fonts or a CID font it doesn't
embed (so pdf.js draws it with its bundled standard fonts and character maps) and no third-party
content, so they're Prysmix's own and covered by the project's GPLv3 licence. It then reads each one
back with pdfjs-dist from `node_modules`, and fails if a file doesn't open (or refuse to) as described here.

| File | Size | What it is | How it was made |
| --- | ---: | --- | --- |
| `documents/multipage.pdf` | 1,878 B | Four Letter pages (612 × 792 pt), each with a coloured band at the top (red, green, blue, yellow), the heading "Page N of 4" and a line of text | `make_pdfs.mjs` |
| `documents/links.pdf` | 1,999 B | One Letter page with a link to `https://example.com/`, a link to the top of the same page (a link within the PDF), a note (a red square annotation with its own appearance and the text "A note on this page") and a text form field filled in with "Read-only value" | `make_pdfs.mjs` |
| `documents/fonts.pdf` | 1,024 B | One Letter page with a 36 pt line in each of Helvetica, Times-Roman and Courier, none embedded, so pdf.js draws them with its bundled `LiberationSans-Regular.ttf`, `FoxitSerif.pfb` and `FoxitFixed.pfb` | `make_pdfs.mjs` |
| `documents/cjk.pdf` | 1,072 B | One Letter page with the Japanese line "日本語のテキスト" in a CID font (Adobe-Japan1) that isn't embedded, encoded with the predefined CMap `UniJIS-UCS2-H`, so pdf.js needs its bundled character maps to read it | `make_pdfs.mjs` |
| `documents/password.pdf` | 1,055 B | One page encrypted with the Standard security handler (RC4 40-bit, revision 2), user password `prysmix`: it doesn't open without it | `make_pdfs.mjs` |
| `documents/damaged.pdf` | 64 B | The start of `multipage.pdf`, cut off after its catalog, before any page exists | `make_pdfs.mjs` |

## Comics, e-books and more pictures (spec/requirements/books, images)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `python tests/fixtures/books/make_books.py` to remake them all. The pages
are drawn with Pillow and the text was written for Prysmix, so they're its own and covered by the
project's GPLv3 licence. RAR 7, 7-Zip, ImageMagick and Calibre write the formats Python can't.

| File | Size | What it is |
| --- | ---: | --- |
| `books/sample.cbz` | 8,895 B | A comic: three 300 x 450 PNG pages, each a flat colour with its number, stored out of order and named `page1`, `page2` and `page10`, with a `ComicInfo.xml` and a `__MACOSX` file that must be left out |
| `books/sample.cbr` | 8,384 B | The same comic as a solid RAR 5 archive |
| `books/sample.cb7` | 8,316 B | The same comic as a 7-Zip archive |
| `books/sample.cbt` | 20,480 B | The same comic as a TAR archive |
| `books/protected.cbr` | 9,097 B | The same comic with a password |
| `books/protected-names.cbr` | 9,422 B | The same, with its file names encrypted too |
| `books/protected.cb7` | 8,345 B | The same as a 7-Zip archive with a password |
| `books/sample.epub` | 14,118 B | An EPUB 3 book: an SVG cover, two chapters and notes, with a style sheet, a picture whose name has a space, nested contents, links inside the book and to the web, and a script that would change the title if it ran |
| `books/protected.epub` | 14,436 B | The same book with an `encryption.xml` that says a chapter is encrypted (it is not) |
| `books/sample.mobi` | 86,911 B | The same book as a Kindle MOBI 6 file |
| `books/sample.azw3` | 33,625 B | The same book as a Kindle KF8 file |
| `books/protected.azw` | 86,911 B | `sample.mobi` with the encryption type of a protected book in its header (its text is not encrypted) |
| `books/sample.fb2` | 17,623 B | A FictionBook in Windows-1251, with a cover, an epigraph, verse, a table, a note and pictures |
| `books/sample.fbz` | 11,029 B | The same FictionBook, zipped |
| `images/magick/sample.pnm` | 230,415 B | 320x240 test card |
| `images/magick/sample.pam` | 230,463 B | 320x240 test card |
| `images/magick/sample.pfm` | 230,415 B | 160x120 test card |
| `images/magick/sample.cur` | 79,262 B | 160x120 Windows cursor |
| `images/magick/sample.mng` | 3,207 B | 320x240 test card, one frame |
| `images/magick/sample.jng` | 3,833 B | 320x240 test card |
| `images/magick/sample.pct` | 9,404 B | 320x240 QuickDraw picture |
| `images/magick/sample.pict` | 9,404 B | Copy of `sample.pct` |
| `images/magick/sample.sgi` | 15,661 B | 320x240 test card |
| `images/magick/sample.ras` | 230,432 B | 320x240 Sun raster |
| `images/magick/sample.xbm` | 60,086 B | 320x240 black and white |
| `images/magick/sample.xpm` | 41,749 B | 160x120 test card |
| `images/magick/sample.wbmp` | 9,606 B | 320x240 black and white |
| `images/magick/sample.dpx` | 65,792 B | 160x120 test card |
| `images/magick/sample.cin` | 59,648 B | 160x120 test card |
| `images/magick/preview.nef` | 31,243 B | What Prysmix reads of a camera RAW that holds its own preview: TIFF data with orientation 8, then a 1600x1200 JPEG, red on its left and blue on its right. It holds no sensor data |

## Office files (spec/requirements/documents)

Not made by `make_fixtures.py` either, and running it rewrites this README without this section, so
put it back after a rerun. Run `python tests/fixtures/make_office_fixtures.py` to remake them all. The text,
figures and pictures were made for Prysmix, so they're its own and covered by the project's GPLv3 licence.

| File | Size | What it is |
| --- | ---: | --- |
| `office/sample.docx` | 38,961 B | A Word document: headings, text styles, lists, a table with a merged cell, a picture, an equation, links to a bookmark and to the web, a picture that is a link to the web (never fetched), a header and footer, and two pages |
| `office/sample.docm` | 38,968 B | The same document as one with macros (it has none) |
| `office/sample.dotx` | 38,964 B | The same document as a template |
| `office/sample.dotm` | 38,973 B | The same document as a template with macros (it has none) |
| `office/sample.rtf` | 34,824 B | The same document as RTF, from LibreOffice |
| `office/sample.odt` | 24,365 B | The same document as an OpenDocument text, from LibreOffice |
| `office/altchunk.docx` | 36,723 B | A Word document with a web page in it whole, whose script, handlers and web picture must do nothing |
| `office/sample.xlsx` | 46,758 B | A workbook: a budget with formulas, number formats and dates, 3,000 readings with a cell far to the right, and a hidden sheet |
| `office/sample.xls` | 134,656 B | The same workbook as an Excel 97 file, from LibreOffice |
| `office/sample.ods` | 37,503 B | The same workbook as an OpenDocument spreadsheet, from LibreOffice |
| `office/sample.pptx` | 38,380 B | A presentation of four slides: a title, bullets with a web link, a table with a chart and pictures (one a link to the web, never fetched), and shapes that link to the web and to the first slide |
| `office/film.pptx` | 87,850 B | A presentation of one slide with `video/sample.mp4` in it |
| `office/protected.docx` | 44,544 B | `sample.docx` with a password |
| `office/protected.xlsx` | 52,224 B | `sample.xlsx` with a password |
| `office/protected.pptx` | 43,520 B | `sample.pptx` with a password |
| `office/protected.odt` | 19,144 B | `sample.odt` with a password, from LibreOffice |
| `office/protected.xls` | 134,656 B | `sample.xls` with a password, from LibreOffice |

## Not included

Camera RAWs other than DNG (`.cr2`, `.cr3`, `.nef`, `.arw`, `.orf`, `.raf`, `.rw2`, `.pef`) are
proprietary formats that only the cameras themselves write, and no tool on the build machine can
make them. Samples of unknown licence weren't downloaded. `sample.dng` and `preview.nef` are the camera RAW
fixtures. For 1.7.0, one to three real files of each RAW type, from raw.pixls.us, were tried by hand and not kept.

A file name with `?` isn't included: Windows doesn't allow it, and the repository must check out
on Windows. `edge/photo #1.png` covers the URL-encoding case with `#`.
