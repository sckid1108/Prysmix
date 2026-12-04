# Prysmix — Project & Technical Specification

## 1. Overview

- **Project Name:** Prysmix
- **Bundle ID:** `com.tenuvahdesigns.prysmix`
- **Creator:** Tenuvah Designs (`https://buymeacoffee.com`)
- **Runtime & Shell:** [tinyjs](https://github.com) (`txiki.js` backend + native OS WebView frontend, ~6 MB footprint)
- **Design Philosophy:** Ultra-lightweight, single-screen, zero-clutter universal media & CAD viewer. Media occupies 100% of the viewport with minimal floating HUD controls.

---

## 2. Supported Engines & Format Coverage (232 Extensions)

| Category               | Classifier (`formats.js`) | Engine / Library                                        | Supported Extensions                                                                                                                                                                                                                                                                                                                                                                    |
|:---------------------- |:------------------------- |:------------------------------------------------------- |:--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **2D Raster & Vector** | `native2d` / `magick2d`   | Browser `<img>` fast-path + `@imagemagick/magick-wasm`  | `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.apng`, `.svg`, `.avif`, `.heic`, `.jxl`, `.jp2`, `.bmp`, `.ico`, `.tif`, `.tiff`, `.psd`, `.psb`, `.xcf`, `.ora`, `.tga`, `.dds`, `.ktx`, `.ktx2`, `.exr`, `.hdr`, `.fits`, `.dcm`, `.qoi`, `.pdf`, `.eps`, `.ai`, camera RAWs (`.dng`, `.cr2`, `.cr3`, `.nef`, `.arw`, `.orf`, `.raf`, `.rw2`, `.pef`, etc.), and 100+ ImageMagick formats |
| **3D Meshes & Splats** | `mesh3d`                  | `Three.js` (`OrbitControls` + studio lighting)          | `.glb`, `.gltf`, `.obj`, `.mtl`, `.fbx`, `.stl`, `.ply`, `.dae`, `.3ds`, `.usdz`, `.usd`, `.3mf`, `.amf`, `.wrl`, `.x3d`, `.bvh`, `.md2`, `.lwo`, `.xyz`, `.vtk`, `.nrrd`, `.splat`, `.ksplat`, `.spz`                                                                                                                                                                                  |
| **3D CAD (B-Rep)**     | `cad3d`                   | `occt-import-js` (OpenCascade WASM) → `Three.js`        | `.step`, `.stp`, `.iges`, `.igs`, `.brep`, `.brp`                                                                                                                                                                                                                                                                                                                                       |
| **2D CAD Drawings**    | `cad2d`                   | `@mlightcad/libredwg-web` → `Three.js` Orthographic     | `.dxf`, `.dwg`                                                                                                                                                                                                                                                                                                                                                                          |
| **Audio & Video**      | `video` / `audio`         | Native HTML5 `<video>` / `<audio>` (`readAccess: true`) | `.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.avi`, `.wmv`, `.flv`, `.ogv`, `.ts`, `.mts`, `.mpg`, `.mpeg`, `.mp3`, `.wav`, `.flac`, `.aac`, `.m4a`, `.ogg`, `.opus`, `.aiff`, `.alac`, `.mid`, `.midi`                                                                                                                                                                                    |

---

## 3. Core User Workflows & Features

### Entry Points & Navigation

- **File Associations & CLI:** Double-clicking any registered file in Finder/Explorer or passing a path via CLI launches Prysmix directly to that file (`onOpenFiles`, single-instance enforced).
- **Empty-State Splash Screen:** Launching Prysmix with no file displays the centered `splash.png` graphic on a dark canvas (`#0f1116`) ready for drag-and-drop or `File -> Open`.
- **Drag & Drop:** Dragging any supported file onto the window immediately loads and displays it (`tiny.win.onDrop`).
- **Directory Stepping (`Left` / `Right` Arrows):** Pressing `ArrowLeft` / `ArrowRight` or clicking the inline SVG edge chevrons scans the active file's parent directory (`tjs.readDir`) and loads the previous/next supported file alphabetically.

### Native Menu Bar (`tiny.menu.set`)

- **File -> Open… (`Cmd/Ctrl + O`):** Opens the native OS file dialog (`tiny.dialog.openFile`).
- **File -> Open Recent:** Displays up to **10 most recently opened files** persisted via `tiny.store`, plus a **Clear Recent** action.
- **Help / App -> About Prysmix:** Opens the native macOS About panel (`assets/Credits.html`) or cross-platform HTML modal with library credits and the Tenuvah Designs donation link.

### Viewport Actions & HUD

- **2D Snip Tool:** Crosshair selection overlay allowing mouse-drag rectangle capture across 2D images, 3D/CAD canvases (`preserveDrawingBuffer: true`), or paused video frames, copying the cropped PNG directly to the OS clipboard (`tiny.clipboard.write`).
- **External Edit Button:** Opens the currently viewed file in the operating system's default registered editor (`tiny.app.shell.open`).
- **Buy Me a Coffee Support Button:** Inline SVG cup button in the bottom HUD wired to open `https://buymeacoffee.com` in the user's default browser.

---

## 4. 2D CAD Subsystem (`.dxf` & `.dwg`)

- **Parser & Entity Converter (`cad2d-loader.js`):** Parses binary `.dwg` and ASCII/binary `.dxf` files via `@mlightcad/libredwg-web`, converting `LINE`, `LWPOLYLINE`/`POLYLINE` (including arc bulge interpolation), `CIRCLE`, `ARC`, `ELLIPSE`, `SPLINE`, `SOLID`/`3DFACE`, `POINT`, nested `INSERT` blocks, and `TEXT`/`MTEXT`/`ATTRIB` canvas sprite labels into per-layer `THREE.Group` hierarchies.
- **Top-Down Orthographic Camera (`cad2d-camera.js`):** Locks out 3D orbit tilt (`enableRotate = false`), maps left-drag to pan, zooms toward the cursor (`zoomToCursor = true`), records `camera.userData.baseFitZoom`, and supports `F` / `R` shortcuts to snap back to center-fit.
- **CAD HUD & Layer Controls (`cad2d-controls.js`):**
  - **Top-Left Readout Pill:** Live cursor coordinates (`X`, `Y` in CAD units) and zoom percentage (`100%` = fit-to-extents).
  - **Top-Right Toolbar:**
    - **Fit (`F`):** Zooms and centers the drawing to the viewport.
    - **Dark / Light Sheet (`B`):** Toggles background between `#111318` and `#f4f6f9` while automatically inverting AutoCAD Color 7 neutral strokes and `recolorText` sprites for contrast.
    - **Layers (`L`):** Collapsible drawer listing every CAD layer with individual visibility checkboxes plus **All** / **None** quick toggles.

---

## 5. Project File Structure

```text
prysmix/
├── SPEC.md                     # This specification
├── package.json                # Dependencies (three, @imagemagick/magick-wasm, occt-import-js, @mlightcad/libredwg-web, vite)
├── tinyjs.json                 # App manifest, OS icons, readAccess: true, 232 fileExtensions
├── assets/
│   ├── icon.png                # 1024x1024 macOS & fallback app icon
│   ├── icon.ico                # Multi-resolution Windows icon (16px–256px)
│   ├── icon-512.png            # 512x512 Linux .desktop icon
│   └── Credits.html            # Native macOS About dialog credits & donation link
└── src/
    ├── shared/
    │   └── formats.js          # Extension-to-engine classifier (native2d, magick2d, mesh3d, cad3d, cad2d, video, audio)
    ├── backend/
    │   └── main.js             # txiki.js directory scanner, file open forwarder, native bridge
    └── frontend/
        ├── index.html          # Single-screen viewport, inline SVG chevrons, 2D Snip / Edit / Support HUD
        ├── styles.css          # Dark-mode layout, glassmorphic HUD, CAD overlays
        ├── splash.png          # Transparent Prysmix logo for empty launch state
        ├── app.js              # Main viewer lifecycle, WASM memory disposal, 2D/3D/CAD/Media orchestration
        ├── cad2d-loader.js     # LibreDWG WASM -> Three.js layer groups + TEXT/MTEXT canvas sprites
        ├── cad2d-camera.js     # Orthographic 2D CAD camera, cursor zoom, F/R fit shortcuts
        └── cad2d-controls.js   # CAD X/Y/Zoom readout, Fit (F), Dark/Light sheet (B), Layers drawer (L)
```

---

## 6. Critical Runtime & Memory Rules

1. **Strict WASM Disposal:** Every file transition executes `disposeCurrentView()` to call `MagickImage.dispose()`, `libredwg.dwg_free()`, `THREE.BufferGeometry.dispose()`, `THREE.Material.dispose()`, and `URL.revokeObjectURL()` so linear WASM heap and GPU VRAM never leak during rapid directory browsing.
2. **Direct Disk Streaming (`readAccess: true`):** HTML5 `<video>` and `<audio>` load `file://` URLs directly from disk without buffering large media files into memory.
3. **WebGL Buffer Preservation:** `THREE.WebGLRenderer` initializes with `preserveDrawingBuffer: true` so the **2D Snip** tool captures 3D and CAD canvases accurately.
