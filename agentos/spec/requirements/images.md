---
type: Spec Section
title: Images
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/fast
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T01:16:43Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-04T01:20:11Z'
---

# Images (v1)

## Formats

- **Shown by the WebView directly:** `.png`, `.jpg`, `.jpeg`, `.gif`, `.apng`, `.webp`, `.svg`, `.bmp`, `.ico`, `.avif`, and from v1.3 JPEG's other extensions: `.jfif`, `.jpe`, `.pjpeg`, `.pjp`, and from v1.7 `.svgz` (a gzipped SVG, which Prysmix unpacks).
- **Decoded by ImageMagick (WASM):** `.tif`, `.tiff`, `.psd`, `.psb`, `.xcf`, `.tga`, `.dds`, `.exr`, `.hdr`, `.heic`, `.heif`, `.jxl`, `.jp2`, `.qoi`, `.pcx`, `.ppm`, `.pgm`, `.pbm`, and camera RAWs: `.dng`, `.cr2`, `.cr3`, `.nef`, `.arw`, `.orf`, `.raf`, `.rw2`, `.pef`.
  From v1.7 also `.pnm`, `.pam`, `.pfm`, `.cur`, `.mng`, `.jng`, `.pct`, `.pict`, `.pcd`, `.sgi`, `.ras`, `.xbm`, `.xpm`, `.wbmp`, `.dpx`, `.cin`, and the RAWs `.crw`, `.nrw`, `.srw`, `.rwl`, `.srf`, `.erf`, `.3fr`, `.fff`, `.iiq`, `.kdc`, `.mef`, `.mos`, `.mrw`, `.x3f`.
- **Camera RAWs** show the picture the camera itself put in the file, the largest JPEG in it, where its longer side is at least 1,200 pixels: it's what the camera's screen showed, and it shows at once. Otherwise the sensor data is developed; if that fails, a smaller picture in the file stands in (v1.7).
- ImageMagick runs in a background worker, so a slow picture never freezes the window, and moving on stops it (v1.7).
- If the WebView fails to decode a format in the first group (for example `.avif` on an older WebKitGTK), Prysmix tries ImageMagick before showing the error card.
- Camera RAWs and the rarer formats are **best effort**: a file ImageMagick can't read gets the "looks damaged or unreadable version" card.
- DICOM (`.dcm`), FITS, Sony `.sr2` and Kodak `.dcr` files aren't supported: this ImageMagick build fails on ordinary CT and MR scans, shows 16-bit FITS images black, and gets those two RAWs' colours badly wrong.
- EPS and AI aren't supported: they need Ghostscript, which isn't available in the WASM build. PDF is shown by the PDF viewer from v1.3 (`spec/requirements/documents`), not as an image.

## Showing

- On opening, the image is **fitted**: a large image is scaled down to fit the window, and one smaller than the window is shown at actual size, centred.
- The photo's EXIF orientation is honoured, so phone pictures show the right way up.
- A TIFF's camera details (its EXIF and GPS fields) aren't read, as nothing shows them, and one whose pointers to them are broken still opens. Which way up it is comes from a field of the TIFF itself.
- Animated GIF, APNG and WebP play their animation. Multi-page TIFF and layered PSD show the first page or the flattened image.
- Transparent areas show a subtle checkerboard.

## Zoom and pan

- The mouse wheel (or a touchpad pinch) zooms toward the pointer, from 5% to 3200%.
- Dragging pans the image while it's larger than the window.
- `F` or a double-click fits it again. `1` shows actual size.
- A small zoom readout in the HUD shows the current percentage, as the design reference shows.
- Resizing the window keeps a fitted image fitted, and keeps a zoomed image's centre where it was.

## Limits

An image whose decoded size exceeds 16,384 pixels on a side, or 256 megapixels, gets the "too large" card. ImageMagick's memory for each image is freed when the user moves on.
