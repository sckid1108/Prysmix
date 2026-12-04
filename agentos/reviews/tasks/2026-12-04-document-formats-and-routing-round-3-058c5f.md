---
type: Review
title: Review of Document formats and routing, round 3
description: Changes requested, with 2 findings.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T02:01:40.795Z'
---

# Review of Document formats and routing, round 3

**Changes requested** by antigravity_cli.

### src/shared/formats.ts:132

TS_MIN_PACKETS is set to 3 (and isTransportStream on line 138 uses Math.ceil(bytes.length / TS_PACKET_BYTES)), so 3-packet and 4-packet streams and a 377-byte prefix are classified as MPEG transport streams ('video'). The current task specification requires 0x47 at the start of every 188-byte packet for at least 5 packets in a row (checking up to 32) and states that a file shorter than 5 packets (940 bytes) is never a transport stream. (The task specification has been updated to 5 packets since the earlier review findings.)

**Fix:** Set TS_MIN_PACKETS = 5 (and update the comment on line 131) and use Math.floor(bytes.length / TS_PACKET_BYTES) on line 138 so any file shorter than 5 complete 188-byte packets (940 bytes) returns false from isTransportStream, while 5 or more packets starting with 0x47 (checking up to 32) return true.

### tests/unit/formats.test.ts:195

The .ts check unit tests assert that 3-packet, 4-packet, and 377-byte inputs are transport streams (true / 'video') and only check files shorter than 377 bytes as non-transport-streams. The current task acceptance criteria require verifying 5 or more packets -> video and 2 to 4 packets -> not a transport stream.

**Fix:** Update the .ts tests at lines 195-218 so 5 or more packets (e.g., transportStream(5) and transportStream(100, 50)) return true / 'video', and 2, 3, and 4 packets as well as files shorter than 5 packets (such as 4 packets plus a partial 5th packet with 0x47 at offset 752) return false from isTransportStream (and 'code' from kindOfTsBytes when the filler has no NUL byte), while keeping the short 'Go' -> 'code' test.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
