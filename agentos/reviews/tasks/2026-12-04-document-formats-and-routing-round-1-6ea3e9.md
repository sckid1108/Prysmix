---
type: Review
title: Review of Document formats and routing, round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T01:35:17.479Z'
---

# Review of Document formats and routing, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/shared/formats.ts:132

`isTransportStream` sets `TS_MIN_PACKETS = 5`, requiring `0x47` at offsets 0, 188, 376, 564, and 752 (at least 753 bytes). The task specifies matching `0x47` at offsets 0, 188, and 376 when the file is long enough (3 packets / > 376 bytes). As written, a 3- or 4-packet MPEG-TS stream or a 377-752 byte prefix returns `false` from `isTransportStream`, and if its remaining bytes are valid UTF-8 without NULs (like `transportStream(4)` in the test), `kindOfTsBytes` misclassifies it as `'code'` (TypeScript) instead of `'video'`. In addition, `tests/unit/formats.test.ts` (line 207) asserts `transportStream(4)` is `false` and does not test UTF-16 text in `kindOfTsBytes`.

**Fix:** Change `TS_MIN_PACKETS` from `5` to `3` in `src/shared/formats.ts` so `0x47` at offsets 0, 188, and 376 (when `bytes.length > 376`) is recognized as a transport stream. Update `tests/unit/formats.test.ts` so 3-packet and 4-packet streams (and a 377-byte prefix) return `true`/`'video'`, fewer than 3 packets (e.g., 2 packets / 376 bytes and `'Go'`) return `false`, and `kindOfTsBytes` also covers UTF-16 with BOM.

### src/frontend/viewers/registry.ts:45

`delegatingViewer` does not pass `signal` to `choose`, and `kindOfTsFile` does not check `signal.aborted` between `await fileSize(path)` and `await readFileBytes(path)`. When a `.ts` load is overtaken while `fileSize` is in flight, `kindOfTsFile` still calls `readFileBytes` and reads up to 50 MiB across the bridge before `delegatingViewer` throws on abort.

**Fix:** Pass `signal: AbortSignal` into `choose(file, signal)` in `delegatingViewer` and into `kindOfTsFile(path, signal)`. Check `if (signal.aborted) return 'video';` after `await fileSize(path)` before calling `readFileBytes(path)`, and assert in the overtaken-`.ts` test in `tests/viewers/registry.test.ts` that `readFileBytes` is not called.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
