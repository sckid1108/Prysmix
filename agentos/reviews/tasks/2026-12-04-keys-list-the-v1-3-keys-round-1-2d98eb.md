---
type: Review
title: 'Review of Keys list: the v1.3 keys, round 1'
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T01:09:27.618Z'
---

# Review of Keys list: the v1.3 keys, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/help/keys.ts:7

KEY_GROUPS adds two separate groups ('Documents' and 'PDF') instead of putting PDF and document keys together in one 'Documents' group as the task requires ('put PDF and document keys in a Documents group'). This also duplicates the Ctrl + C ('Copy selected text') row across lines 52 and 66.

**Fix:** Remove 'PDF' from KEY_GROUPS and move the PDF rows (F, PageUp/PageDown, Home, End, Ctrl+Wheel, and a single Ctrl+C) into the 'Documents' group, clarifying PDF-only wording in `does` where needed (and combining or clarifying PageUp/PageDown). Update SCOPE_GROUPS in tests/unit/keys.test.ts to map 'PDF' and 'PDF page width' to 'Documents', rebalance COLUMNS in src/frontend/help/keys-list.ts for the 7 groups, update the Ctrl kbd count in tests/e2e/help.spec.ts from 4 to 3, and regenerate tests/e2e/help.spec.ts-snapshots/keys-webview-win32.png.

### tests/e2e/help.spec.ts:None

Acceptance criteria require running the full `npm run test:e2e` suite and reporting it. The test receipt (commit 57dc9ee9ea67) only covers `npm ci`, `typecheck`, `lint`, `test`, and `build` (no receipt for `test:e2e`), and the worker only ran `npx playwright test tests/e2e/help.spec.ts` rather than the full `npm run test:e2e` suite despite modifying shared styles in src/frontend/styles.css and src/frontend/help/keys.ts.

**Fix:** After merging the PDF and Documents rows into the single 'Documents' group and regenerating the Keys snapshot, run the full `npm run test:e2e` suite (along with `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`) and report each result.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
