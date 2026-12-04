# Prysmix visual reference

Review the light theme by opening each page directly in a browser. The native title and menu bars are schematic.

| State | What to review |
|---|---|
| [Splash](splash.html) | Supplied artwork, drop instruction and disabled Edit. |
| [File open](file-open.html) | Copper-ring sample print, edge chevrons and enabled HUD. |
| [About](about.html) | Credits and donation card over the open print. Click the dimmed backdrop or press Esc to return to the file. Clicks inside the dialog keep it open, including the coffee link. |
| [Error](error.html) | Filename, plain-language reason and available Edit action. |
| [Loading](loading.html) | Compact status pill over the light canvas. |
| [CAD · light sheet](cad-light.html) | Default fitted drawing. The top-left pill shows pointer X and Y in drawing units and zoom relative to fit. |
| [CAD · dark sheet](cad-dark.html) | The same bearing cover. Colour 7 outlines and lettering switch to white while centrelines keep their layer colour. The controls stay light. |
| [CAD · Layers open](cad-layers.html) | Each layer has a visibility checkbox. All and None apply to the entire list. |

The CAD pages are static references. In the viewer, Fit (F or R) restores 100%, B switches sheets, and L opens or closes Layers. Drag to pan and scroll to zoom toward the pointer. Tab order starts with Fit, Dark / light sheet and Layers. When the drawer is open, All, None and the layer checkboxes follow, ahead of the bottom HUD.

Help → **Buy Me A Coffee** and the About button open [Tenuvah Designs on Buy Me a Coffee](https://www.buymeacoffee.com/tenuvahdesigns) in the browser. The HUD keeps its Support button. About displays a local copy of the [official yellow button](https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png) beside the QR code. See the About screenshots at [640 × 480](screenshots/about-640x480.png) and [1024 × 768](screenshots/about-1024x768.png).

Tab traverses the available arrows and HUD controls. About makes the underlying viewer inert. The diagonal grip reserves the bottom-right corner in every state. Snip, Edit and resizing illustrate native shell actions.

## v1.2 reference states

| State | Review | 1024 × 768 | 640 × 480 |
|---|---|---|---|
| [Mesh](mesh.html) | Fitted fluted vessel with spiral facets. | [Screenshot](screenshots/mesh-1024x768.png) | [Screenshot](screenshots/mesh-640x480.png) |
| [Gaussian splat](splat.html) | Fitted ammonite scan with soft, discrete samples. | [Screenshot](screenshots/splat-1024x768.png) | [Screenshot](screenshots/splat-640x480.png) |
| [3D CAD](cad-part.html) | Machined mount with a coloured collar, neutral base and visible face edges. | [Screenshot](screenshots/cad-part-1024x768.png) | [Screenshot](screenshots/cad-part-640x480.png) |
| [Model loading](loading.html) | The shared loading pill while assembly.step opens. | [Screenshot](screenshots/loading-1024x768.png) | [Screenshot](screenshots/loading-640x480.png) |
| [Too large](model-too-large.html) | File size or graphics memory limit. Edit remains available. | [Screenshot](screenshots/model-too-large-1024x768.png) | [Screenshot](screenshots/model-too-large-640x480.png) |
| [Graphics unavailable](graphics-unavailable.html) | A 3D file on a computer without WebGL 2. | [Screenshot](screenshots/graphics-unavailable-1024x768.png) | [Screenshot](screenshots/graphics-unavailable-640x480.png) |
| [Help menu](help-menu.html) | Menu order and tinyjs icon strings. Each item uses an emoji glyph. | [Screenshot](screenshots/help-menu-1024x768.png) | [Screenshot](screenshots/help-menu-640x480.png) |
| [Keys](keys.html) | Keyboard shortcuts and 3D mouse controls, grouped by view. | [Screenshot](screenshots/keys-1024x768.png) | [Screenshot](screenshots/keys-640x480.png) |
| [Make Default](make-default.html) | Both Windows routes and the link to Default apps settings. | [Screenshot](screenshots/make-default-1024x768.png) | [Screenshot](screenshots/make-default-640x480.png) |

The three model pages are fitted stills. Fit (F) restores this framing in the viewer. Help on the file-open page leads to the menu, and F1 opens Keys. Both popups keep the viewer inert and dismiss on Escape or a click outside. The settings link targets Windows Default apps.

## v1.3 reference states

| State | Review | 1024 × 768 | 640 × 480 |
|---|---|---|---|
| [PDF](pdf.html) | Page 3, zoom controls and fit to page width. | [Screenshot](screenshots/pdf-1024x768.png) | [Screenshot](screenshots/pdf-640x480.png) |
| [Markdown](markdown.html) | Rendered notes with a skipped web picture. | [Screenshot](screenshots/markdown-1024x768.png) | [Screenshot](screenshots/markdown-640x480.png) |
| [HTML safe preview](html-preview.html) | Workshop bulletin in a sandboxed frame. | [Screenshot](screenshots/html-preview-1024x768.png) | [Screenshot](screenshots/html-preview-640x480.png) |
| [JSON and disabled Snip](json.html) | Indented data with the copy tooltip visible. | [Screenshot](screenshots/json-1024x768.png) | [Screenshot](screenshots/json-640x480.png) |
| [Source code](code.html) | Verilog keywords and a comment. | [Screenshot](screenshots/code-1024x768.png) | [Screenshot](screenshots/code-640x480.png) |
| [CSV](csv.html) | Header row and a quoted comma in the description. | [Screenshot](screenshots/csv-1024x768.png) | [Screenshot](screenshots/csv-640x480.png) |
| [Protected PDF](protected-pdf.html) | Password-protection message and Edit action. | [Screenshot](screenshots/protected-pdf-1024x768.png) | [Screenshot](screenshots/protected-pdf-640x480.png) |
| [3D · light](model-light.html) | Default light canvas and full toolbar. | [Screenshot](screenshots/model-light-1024x768.png) | [Screenshot](screenshots/model-light-640x480.png) |
| [3D · grey](model-grey.html) | Grey background with light controls. | [Screenshot](screenshots/model-grey-1024x768.png) | [Screenshot](screenshots/model-grey-640x480.png) |
| [3D · black](model-black.html) | Black background with light controls. | [Screenshot](screenshots/model-black-1024x768.png) | [Screenshot](screenshots/model-black-640x480.png) |
| [Keys](keys.html) | Documents and 3D shortcuts from the application key list. | [Screenshot](screenshots/keys-1024x768.png) | [Screenshot](screenshots/keys-640x480.png) |

The static toolbar studies show the control order from left to right. Brightness uses the focused slider’s arrow keys. Textures and Brightness are unavailable for splats. The document content scrolls independently of the HUD. PDF supports Snip. On the other document types, select text and press Ctrl+C to copy it.

## Contrast

Ratios use sRGB relative luminance. Glass is 92% white. A black backing gives the darkest composite (#ebebeb) and the lowest contrast for the dark labels, including menu labels.

| Foreground | Background | Ratio |
|---|---|---:|
| Text and icons (#202c30) | Glass (#ebebeb) | 12.03:1 |
| Secondary text, About dismissal hint and disabled Edit (#4d5e63) | Glass (#ebebeb) | 5.69:1 |
| Accent (#00685f) | Glass (#ebebeb) | 5.60:1 |
| Grip stripes (#46575a) | Glass (#ebebeb) | 6.36:1 |
| Text and icons (#202c30) | Hover (#dce7e7) | 11.35:1 |
| About donation lettering (#000000) | Yellow button (#ffdd00) | 15.6:1 |
| Window title (#202c30) | Title bar (#e5ebed) | 11.91:1 |
| Text and icons (#202c30) | Canvas (#f0f3f4) | 12.86:1 |
| Drop hint (#4d5e63) | Canvas (#f0f3f4) | 6.08:1 |
| Dimmed chevrons (#4d5e63) | Canvas (#f0f3f4) | 6.08:1 |
| Zoom readout, Snip hint and Copied note (#202c30) | Glass (#ebebeb) | 12.03:1 |
| CAD coordinates, toolbar and layer labels (#202c30) | Glass (#ebebeb) | 12.03:1 |
| CAD active toolbar label (#202c30) | Hover (#dce7e7) | 11.35:1 |
| Colour 7 outlines and text (#000000) | Light sheet (#ffffff) | 21.00:1 |
| Colour 7 outlines and text (#ffffff) | Dark sheet (#202c30) | 14.34:1 |
| Centrelines (#398f96) | Light sheet (#ffffff) | 3.79:1 |
| Centrelines (#398f96) | Dark sheet (#202c30) | 3.79:1 |
| Shortcut labels and mouse actions (#202c30) | Glass (#ebebeb) | 12.03:1 |
| Shortcut descriptions and menu icon annotations (#4d5e63) | Glass (#ebebeb) | 5.69:1 |
| Key caps (#202c30) | Canvas (#f0f3f4) | 12.86:1 |
| Settings button (#ffffff) | Accent (#00685f) | 6.68:1 |
| Document text (#202c30) | Paper (#ffffff) | 14.34:1 |
| Keywords (#00685f) | Paper (#ffffff) | 6.68:1 |
| Skipped picture and comments (#4d5e63) | Paper (#ffffff) | 6.78:1 |
| JSON strings (#223d44) | Paper (#ffffff) | 11.54:1 |

## Design tokens

| Name | Value | Used for |
|---|---|---|
| `--canvas` | `#f0f3f4` | `body`, `.keys-dialog kbd` |
| `--panel` | `rgba(255,255,255,.92)` | `nav`, `.glass`, `.splash img`, `.grip`, `.cad-sheet .chev:disabled` |
| `--ink` | `#202c30` | `body`, `dialog`, `.selection`, `.hint`, `.cad-dark` |
| `--muted` | `#4d5e63` | `button:disabled`, `p`, `dd`, `.chev:disabled`, `.help-menu small`, `.skipped`, `.source i` |
| `--accent` | `#00685f` | `:focus-visible`, `.eyebrow`, `.pill::before`, `.actions a`, `.cad-layers input`, `.source b`, `.brightness input` |
| `--line` | `#c2ced0` | `.glass`, `.credits`, `.chev:disabled`, `.key-groups section`, `.keys-dialog kbd`, `.paper, .source, .frame-paper, .document table`, `.paper footer`, `.document :is(th,td)` |
| `--glass-radius` | `16px` | `.glass` |
| `--control` | `40px` | `.hud :is(button,a)`, `--media-footer` |
| `--edge` | `20px` | `.hud`, `.prev`, `.next`, `--media-footer`, `audio`, `.hint`, `.cad-viewport`, `.cad-readout`, `.cad-tools`, `.key-groups`, `.document`, `.paper h2`, `.skipped`, `.pdf-pages .paper + .paper` |
| `--blur` | `16px` | `nav`, `.glass`, `.grip` |
| `--body` | `15px/1.5 "Segoe UI", system-ui, sans-serif` | `body` |
| `--chrome-height` | `68px` | `main` |
| `--title-bar` | `#e5ebed` | `header`, `.document th` |
| `--menu-line` | `#ccd6d8` | `nav` |
| `--hover` | `#dce7e7` | `:is(button,a):hover`, `.cad-toolbar [aria-expanded="true"], .cad-toolbar [aria-pressed="true"]` |
| `--grip-ink` | `#46575a` | `.grip` |
| `--print-paper` | `#e8d8b5` | `.print` |
| `--print-ink` | `#223d44` | `.disc`, `.source em` |
| `--print-copper` | `#e0a165` | `.disc` |
| `--on-accent` | `#ffffff` | `.actions a`, `.selection`, `.cad-sheet`, `.paper, .source, .frame-paper, .document table` |
| `--scrim` | `#34494e42` | `.shade` |
| `--shadow` | `0 8px 28px #263c421c` | `.glass`, `.splash img` |
| `--mono` | `12px/1.5 Consolas,monospace` | `kbd,small`, `.hud output`, `.cad-readout`, `.paper footer`, `.source` |
| `--caption` | `12px Consolas,monospace` | `.eyebrow` |
| `--clear` | `transparent` | `button,.actions a,.hud a`, `button:disabled`, `.actions .coffee`, `.chev:disabled` |
| `--icon-stroke` | `1.7` | `svg` |
| `--caption-tracking` | `.08em` | `.eyebrow` |
| `--semibold` | `600` | `.hud :is(button,a)`, `.actions a,.actions button` |
| `--type-small` | `13px` | `header`, `nav`, `.credits`, `.actions a,.actions button`, `#dismiss-hint`, `body:has(.long-error) header`, `.key-groups dl`, `.snip-tip`, `.brightness` |
| `--type-label` | `14px` | `.hud :is(button,a)`, `.source` |
| `--type-body-size` | `15px` | `h2` |
| `--type-heading` | `24px` | `h1` |
| `--round` | `50%` | `.disc`, `.pill::before` |
| `--logo-radius` | `4px` | `header img`, `.keys-dialog kbd` |
| `--button-radius` | `8px` | `button,.actions a,.hud a`, `.splash img`, `.help-menu li a` |
| `--brand-radius` | `12px` | `.brand img` |
| `--pill-radius` | `99px` | `.pill`, `.cad-readout` |
| `--measure-660px` | `660px` | `.splash img`, `.keys-dialog`, `.paper, .source` |
| `--measure-350px` | `350px` | `.splash img` |
| `--measure-480px` | `480px` | `dialog` |
| `--measure-440px` | `440px` | `.card` |
| `--measure-198px` | `198px` | `.print`, `.cad-sheet:has(.cad-layers) .cad-viewport` |
| `--measure-18px` | `18px` | `svg`, `.grip` |
| `--measure-58vw` | `58vw` | `.splash img` |
| `--measure-58px` | `58px` | `dialog`, `.brand img` |
| `--measure-32px` | `32px` | `nav`, `.print` |
| `--measure-40px` | `40px` | `.splash`, `.chev`, `.cad-viewport` |
| `--measure-44vh` | `44vh` | `.splash img` |
| `--measure-100pct` | `100%` | `.grip`, `audio`, `video`, `.cad-drawing`, `.help-menu ul`, `.plate`, `.frame-paper iframe`, `.document table`, `.snip-tip` |
| `--measure-36px` | `36px` | `header` |
| `--measure-24px` | `24px` | `.card`, `dialog`, `.help-menu li a`, `.paper, .source` |
| `--measure-12px` | `12px` | `header`, `button,.actions a,.hud a`, `dialog`, `nav`, `dl`, `.hud output`, `.cad-readout`, `.cad-layers`, `.help-menu li a`, `.skipped`, `.document :is(th,td)`, `.snip-tip` |
| `--measure-10px` | `10px` | `.disc`, `.pill::before` |
| `--measure-74px` | `74px` | `.actions > img`, `.brightness input` |
| `--measure-48px` | `48px` | `.chev` |
| `--measure-88vw` | `88vw` | `.card`, `dialog`, `.keys-dialog` |
| `--measure-16px` | `16px` | `.pill`, `.brand`, `.hint`, `.cad-readout`, `.frame-paper` |
| `--measure-20px` | `20px` | `header img`, `nav` |
| `--measure-65vw` | `65vw` | `.print` |
| `--measure-5px` | `5px` | `button,.actions a,.hud a`, `.hud`, `.grip`, `.disc`, `.help-menu ul`, `.snip-tip` |
| `--measure-1px` | `1px` | `nav`, `.glass`, `.credits`, `.chev:disabled`, `.selection`, `.key-groups section`, `.keys-dialog kbd`, `.paper, .source, .frame-paper, .document table`, `.skipped`, `.paper footer`, `.document :is(th,td)` |
| `--measure-3px` | `3px` | `.grip`, `dl` |
| `--measure-66pct` | `66%` | `.disc`, `.cad-sheet:has(.cad-layers) .chev` |
| `--measure-90pct` | `90%` | `.splash` |
| `--measure-78pct` | `78%` | `.disc` |
| `--measure-25pct` | `25%` | `.disc` |
| `--measure-2px` | `2px` | `:focus-visible`, `.hud`, `.selection`, `.keys-dialog kbd` |
| `--measure-4px` | `4px` | `.grip`, `h1`, `.cad-layers`, `.help-menu ul`, `.key-groups`, `.key-groups section`, `.key-groups dl div`, `.keys-dialog kbd` |
| `--measure-8px` | `8px` | `header,nav,.hud,.actions,.brand`, `nav`, `.splash img`, `p`, `.hud :is(button,a)`, `.pill::before`, `.credits`, `.hint`, `.cad-tools`, `.cad-layers label`, `.help-menu li a`, `.key-groups`, `.key-column`, `.paper footer`, `.brightness` |
| `--measure-9px` | `9px` | `.pill`, `.cad-readout` |
| `--measure-50pct` | `50%` | `.chev` |
| `--measure-6px` | `6px` | `.disc`, `dl` |
| `--zoom-scale` | `1.5` | `:is(.image-zoom,.snip-selection,.copied) .print` |
| `--selection-size` | `34%` | `.selection` |
| `--shade-spread` | `100vmax` | `.selection` |
| `--snip-shade` | `rgb(32 44 48 / 55%)` | `.selection` |
| `--media-footer` | `calc(var(--control) + var(--edge) * 2)` | `video`, `.cad-viewport`, `.document`, `.pdf-pages` |
| `--model-grey` | `#777777` | `.model-grey` |
| `--model-black` | `#000000` | `.model-black` |

## v1 reference states

| Page | Review |
|---|---|
| [Audio](audio.html) | Centred filename and native transport. Snip is disabled. |
| [Playing video](video.html) | Looping motion study with native playback controls above the HUD. |
| [Zoomed image](image-zoom.html) | Cropped print and 150% readout before the tools in the HUD. |
| [Snip selection](snip.html) | Clear selection inside a dimmed canvas. Release or press Enter to preview confirmation. Esc or right-click returns to the image. |
| [Copied](snip-copied.html) | The HUD returns and a status note appears. This page holds the transient state for inspection. |
| [Only file in folder](single-file.html) | Both edge controls are disabled and skipped during Tab navigation. |
| [Decode error](error-long.html) | A long unbroken filename wraps above the full decode reason. Edit remains available. |

The new pages inherit the contrast pairs above. The selection uses a white inner edge and dark outer edge over variable content. Native players use the browser’s own control palette. These standalone studies use local media samples. Snip illustrates the selection and confirmation without writing to the clipboard.
