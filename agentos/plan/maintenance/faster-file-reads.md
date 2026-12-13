---
type: Plan Step
title: Faster file reads
status: draft
delivers:
- spec/architecture
- spec/interfaces
- spec/requirements/documents
- spec/goals/fast
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-13T20:27:42Z'
verified:
- by: human:owner
  at: '2026-12-13T20:09:37Z'
- by: human:owner
  at: '2026-12-13T20:28:53Z'
---

# Faster file reads

Large PDFs are slow to open today. Before pdf.js starts, the backend reads the whole file, base64-encodes it, sends it over the bridge, and the page decodes it again. This step makes that faster in two parts, done as three small tasks in order, each by Front End Programmer:

## Task 1: PDFs read in pieces

- **Backend:** a new call, `readFileRange({ path, offset, length })`, returns up to `length` bytes from `offset`, base64 as `readFileBytes` does. Near the end of the file it returns fewer, and past the end none. It rejects as `readFileBytes` does.
- **Frontend:** a small *file source*, `{ size, read(offset, length) }`, built in `src/shared/bridge.ts` from `fileSize` and `readFileRange`.
- **PDF:** `openPdf` takes a file source, not the bytes. It gives pdf.js a `PDFDataRangeTransport` over it (with `disableAutoFetch` and `disableStream`), so pdf.js asks for only the ranges it needs. The PDF viewer passes a file source in place of the whole file.
- **Limit:** the PDF "too large" limit goes from 200 MB to 1 GB. The owner's 305.7 MB test book must open. `README.md` (the PDF row) and `release/README.txt` (section 4) say 1 GB.
- **Tests:**
  - Unit tests for `readFileRange`: middle, end and past-end reads.
  - Opening a multi-page fixture PDF through a counting file source, with a small chunk size: the first page renders, and fewer bytes are read than the file holds.
  - A damaged PDF still gives the damaged card.
  - The too-large test moves to the 1 GB line: just over 1 GB is refused without reading, and 300 MB isn't refused.
  - The browser-test mock (`tests/e2e/tiny-mock.ts`) answers `readFileRange`.
- **Scope:** `src/backend/main.ts`, `src/shared/bridge.ts`, `src/frontend/documents/pdfjs.ts`, `src/frontend/viewers/pdf.ts`, `tests/unit`, `tests/viewers`, `tests/e2e/tiny-mock.ts`, `README.md`, `release/README.txt`.

## Task 2: serve the window from app://

tinyjs's direct file reading (`tiny.files`) only works on a page served at `app://localhost/` (`"pageOrigin": "app"`).

- `tinyjs.json` gets `"pageOrigin": "app"`, and Vite builds with `base: '/'`.
- Pictures and media load from `tiny.fileURL(path)` (reached through `bridge.ts`), in place of the hand-made `file://` URL from `paths.ts`. The mock returns the old `file://` form, so the browser tests are unchanged. A `paths.ts` `fileUrl` nothing uses any more is removed.
- Bundled engines and assets (pdf.js fonts and character maps, WASM decoders, workers) still load offline from the app.
- Prysmix keeps nothing in `localStorage` or IndexedDB (recent files and the window are in tinyjs's store), so the origin change loses nothing. The task confirms that.
- **Tests:** a unit test that pictures and media take their URL from `tiny.fileURL`. The existing suites pass.
- **Scope:** `tinyjs.json`, `vite.config.ts`, `src/shared/bridge.ts`, `src/shared/paths.ts`, `src/frontend/viewers/image.ts`, `src/frontend/viewers/media.ts`, `tests/unit`, `tests/e2e/tiny-mock.ts`.
- **Owner check:** a built app shows a picture, a video, a PDF, a 3D model and an HTML page.

## Task 3: the page reads files itself

- **Backend:** a new call, `grantFileRead({ path })`, returns a token from `app.files.grant(window, path, { kind: 'file', mode: 'read' })`: read-only access to that one file, for the window that asked. It rejects with `not-found` or `no-permission`.
- **Frontend:**
  - `readFileBytes(path)` and the file source open the file with `tiny.files.fromGrant(token)`, then read from `getFile({ lazy: true })` (whole, or by `slice`).
  - Where `tiny.files` isn't available (`tinyjs dev` and the browser-test mock, whose pages aren't on `app://`), they fall back to the backend calls, with no other change.
  - Every viewer that calls `readFileBytes` gets the faster path with no change of its own.
- **Tests:** unit tests with a fake `tiny.files` covering:
  - the grant path is used when it's there;
  - range reads come from `slice`;
  - `NotSupportedError` falls back to the backend;
  - a missing file still rejects as `not-found`.
- **Scope:** `src/backend/main.ts`, `src/shared/bridge.ts`, `tests/unit`.
- **Owner check:** the owner's test book (Signal and Power Integrity Simplified, 2nd Edition, 305.7 MB) opens in the built app, and opens faster than a large PDF did in 1.5.0.

## Order

Task 2 waits for Task 1, and Task 3 waits for Task 2. Each touches `src/shared/bridge.ts`.
