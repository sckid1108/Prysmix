---
type: Review
title: Review of TypeScript and checks, round 1
description: Changes requested, with 6 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T19:01:50.054Z'
---

# Review of TypeScript and checks, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### vite.config.ts:24

The frontend Vite config does not configure optimizeDeps.exclude for the WASM packages (@imagemagick/magick-wasm, occt-import-js, @mlightcad/libredwg-web), missing acceptance criterion 9.

**Fix:** Add optimizeDeps: { exclude: ['@imagemagick/magick-wasm', 'occt-import-js', '@mlightcad/libredwg-web'] } to the frontend configuration object in vite.config.ts.

### package.json:17

The "test" script runs both unit and Playwright e2e tests ("npm run test:unit && npm run test:e2e"), whereas acceptance criterion 6 specifies "test" as "vitest run" and "test:e2e" as "playwright test" separately.

**Fix:** Set "test": "vitest run" in package.json (removing the redundant "test:unit" script or keeping "test:e2e": "playwright test" separate) and report each of the five commands separately.

### src/frontend/index.html:115

index.html loads ./main.ts (from src/frontend/main.ts) instead of ./app.ts, violating acceptance criterion 1 ("index.html loads app.ts").

**Fix:** Rename src/frontend/main.ts to src/frontend/app.ts and change the script tag on line 115 of src/frontend/index.html to <script type="module" src="./app.ts"></script>.

### assets/Credits.html:None

assets/Credits.html was not copied from reference/assets/Credits.html, missing acceptance criterion 2, which explicitly lists icon.png, icon.ico, icon-512.png, and Credits.html.

**Fix:** Copy reference/assets/Credits.html to assets/Credits.html (removing macOS-only fonts like -apple-system and BlinkMacSystemFont from its CSS if desired).

### tests/unit/formats.test.ts:38

The isSupportedFile test checks lower-case extensions and file.docx, but does not test upper-case extensions or a file with no extension as required by acceptance criterion 7.

**Fix:** Add assertions for isSupportedFile with upper-case extensions (for example, 'file.PNG' and 'file.PSD') and a file with no extension (for example, 'noextension' returning false).

### REVIEW.md:None

There is no daemon test receipt for commit a91747a00ee7 (REVIEW.md reports no test or type-check commands are configured for this project yet), so none of the five scripts in acceptance criterion 6 (build, typecheck, lint, test, test:e2e) are independently verified.

**Fix:** Once the fixes above are applied, ensure the five scripts pass on a clean checkout after npm ci and have the project's test and type-check commands configured so a receipt is produced for the submitted commits.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
