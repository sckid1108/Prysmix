---
type: Review
title: Review of Play .ts and .mts videos (quick patch), round 1
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T07:35:12.017Z'
---

# Review of Play .ts and .mts videos (quick patch), round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/viewers/transport.ts:115

In the sourceopen catch block, mediaSource.endOfStream('decode') is called without first aborting any SourceBuffer that is already updating. When playable contains two tracks (video and audio) and the second track's addSourceBuffer or appendBuffer throws (such as QuotaExceededError on a large file), the first buffer still has updating === true, so endOfStream('decode') throws an uncaught InvalidStateError instead of signalling a decode error to <video>; the codec card is not shown and pending never reaches 0.

**Fix:** Abort any updating SourceBuffers before calling mediaSource.endOfStream('decode') in the catch block, or extract a shared helper used by both catch and dispose() that checks mediaSource.readyState === 'open', calls buffer.abort() on each updating buffer in mediaSource.sourceBuffers, and then calls mediaSource.endOfStream(...).

### tests/e2e/media.spec.ts:77

After removing 'ts' from UNPLAYABLE, the comment '// A .ts file is looked inside first, so it needs its real bytes.' and the 'await serveFileBytes(page);' call in the unplayable test loop are stale dead code because none of the remaining formats in UNPLAYABLE read file bytes over the bridge.

**Fix:** Remove the stale comment on line 77 and the unused 'await serveFileBytes(page);' call on line 78.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
