---
type: Review
title: Review of Document formats and routing, round 2
description: Changes requested, with 1 finding. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T01:50:19.344Z'
---

# Review of Document formats and routing, round 2

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/shared/formats.ts:132

TS_MIN_PACKETS is still 5 instead of 3, so isTransportStream still requires 0x47 at offsets 0, 188, 376, 564, and 752 (at least 753 bytes). The task specification requires matching 0x47 at offsets 0, 188, and 376 when the file is long enough (3 packets / > 376 bytes); a 3- or 4-packet stream or a 377-752 byte prefix returns false and, if free of NUL bytes (such as transportStream(4)), is misclassified as 'code' by kindOfTsBytes. tests/unit/formats.test.ts:207 also still asserts isTransportStream(transportStream(4)) is false. Although the unverified worker account states the Coordinator chose 5 packets, the task specification was not changed and this earlier finding remains unfixed.

**Fix:** Change TS_MIN_PACKETS from 5 to 3 in src/shared/formats.ts so 0x47 at offsets 0, 188, and 376 (when bytes.length > 376) is recognized as a transport stream, and update tests/unit/formats.test.ts so 3-packet and 4-packet streams (and a 377-byte prefix) return true/'video' while fewer than 3 packets (e.g., 2 packets / 376 bytes and 'Go') return false.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
