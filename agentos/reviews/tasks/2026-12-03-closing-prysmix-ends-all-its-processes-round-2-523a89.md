---
type: Review
title: Review of Closing Prysmix ends all its processes, round 2
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:31:01.066Z'
---

# Review of Closing Prysmix ends all its processes, round 2

**Changes requested** by antigravity_cli. Sent back to the agent.

### scripts/tinyjs.js:72

Acceptance criteria 1 and 2 are still not met: the GUI close probes (X, File > Exit, Alt+F4) for dist\prysmix.exe, npm run app, and npm start have not been run (and no path-filtered one-click PowerShell probe commands were provided for the Coordinator to give the human), so the launcher.exe survivor remains unconfirmed. Direct launches of dist\prysmix.exe are not covered at all because cleanup only runs in scripts/tinyjs.js, and even under scripts/tinyjs.js watch.finish() runs only on child.on('exit') or when the wrapper receives SIGINT/SIGTERM, so a root or launcher process that hangs on a normal window close is never cleaned up unless the user interrupts the wrapper.

**Fix:** Provide the exact path-filtered PowerShell probe commands (ending in one summary line) to the Coordinator where GUI launches cannot run in the sandbox, use the human probe results to confirm which process IDs survive each launch (dist\prysmix.exe, npm run app, npm start) and close method (X, File > Exit, Alt+F4), and fix the lifecycle that owns any surviving or hanging process (including direct dist\prysmix.exe runs) rather than relying solely on post-exit or interrupt-triggered cleanup in scripts/tinyjs.js.

### scripts/reap.js:72

PID-reuse protection for rootPid is still incomplete and can send SIGKILL to an unrelated process (such as AgentOS's launcher or another Prysmix instance) that reuses rootPid. First, line 72 accepts any process at rootPid with root.created >= since - TIME_SLACK_MS with no upper bound, and lines 75-77 only record gone timestamps for PIDs already in tracked; if rootPid exits before the first snapshot completes (common when PowerShell cold-starts), a newer unrelated process reusing rootPid is added to tracked, has its children adopted, and is killed by finish(). Second, when child.on('exit') calls watch.finish(), rootPid has already exited, yet finish() does not mark rootPid exited or exclude it from kill targets, so if rootPid is reused within TIME_SLACK_MS, survivors() matches the new unrelated process and kills it.

**Fix:** In track(), only record rootPid in tracked if !gone.has(rootPid) and Math.abs(root.created - since) <= TIME_SLACK_MS; otherwise, when rootPid is absent or its creation time differs from since by more than TIME_SLACK_MS, record gone.set(rootPid, now) so later processes at rootPid or their children are never adopted. Also drop the tracked.has(p.ppid) guard on line 88 so live-parent creation-time mismatch applies to rootPid even when rootPid was never added to tracked. In finish(), accept an option (e.g. { rootExited = true }) so callers that already observed child exit mark rootPid as gone and exclude rootPid from kill targets, while the SIGINT/SIGTERM handler can pass { rootExited: false } to still kill a hung root. Add unit tests in tests/unit/reap.test.ts for a fast-exiting rootPid reused before the first snapshot and for rootPid reused after child exit.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
