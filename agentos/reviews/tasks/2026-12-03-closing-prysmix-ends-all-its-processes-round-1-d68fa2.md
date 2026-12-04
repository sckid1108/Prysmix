---
type: Review
title: Review of Closing Prysmix ends all its processes, round 1
description: Changes requested, with 6 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-03T02:17:38.949Z'
---

# Review of Closing Prysmix ends all its processes, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### scripts/tinyjs.js:61

Acceptance criteria 1 and 2 are not met: the launcher.exe survivor has not been reproduced or confirmed, direct launches of dist\prysmix.exe are not covered at all, and even for npm run app / npm start the reaper only runs inside child.on('exit'), so if dist\prysmix.exe or a child awaited by tinyjs (such as launcher.exe) hangs on close, child.on('exit') never fires and nothing is cleaned up.

**Fix:** Use the human probe results to confirm which process IDs survive each launch (dist\prysmix.exe, npm run app, npm start) and close method (X, File > Exit, Alt+F4), and fix the lifecycle that owns any surviving process (including direct dist\prysmix.exe runs and any hanging root/launcher process) rather than relying solely on post-exit descendant cleanup in scripts/tinyjs.js.

### scripts/reap.js:58

track() does not guard against PID reuse of an already-tracked parent (or rootPid) by a newer unrelated process. If a tracked child exits and the OS reuses its PID for an unrelated process (such as AgentOS's launcher or another Prysmix instance) which then spawns a child, tracked.get(p.ppid) still holds the old parent's earlier creation time, so p.created passes the >= parentCreated check and the unrelated child is adopted and sent SIGKILL in finish(). The same applies to rootPid during finish() (line 115), which keeps calling snapshot()/track() after rootPid has already exited.

**Fix:** Index processes by PID inside track(). Before adopting p via p.ppid, check whether a live process exists at p.ppid with a creation time differing from parentCreated by more than TIME_SLACK_MS (if so, the PID was reused—skip it). Also record when each tracked PID (and rootPid when finish() begins) was first seen exited, and only adopt children created on or before that exit time plus TIME_SLACK_MS. Add a unit test in tests/unit/reap.test.ts covering a reused tracked parent PID that spawns an unrelated child.

### scripts/reap.js:101

reaper() schedules poll() with setInterval every 1500ms and unconditionally chains busy = busy.then(snapshot). On Windows, spawning powershell.exe to run Get-CimInstance Win32_Process frequently takes longer than 1500ms under load; over a session this builds an unbounded backlog of queued PowerShell runs that finish() must sequentially await at line 111 before killing any survivor, breaking the requirement to end processes within a few seconds. Additionally, if list() ever rejects, busy stays permanently rejected and polling silently stops.

**Fix:** Replace setInterval and promise chaining with a single-flight loop: track a stopped flag, run one snapshot() at a time with error handling, and schedule the next setTimeout(poll, pollMs) only after the current snapshot() settles. In finish(), set stopped = true, clear any pending timer, and await at most the single in-flight snapshot.

### scripts/tinyjs.js:58

run() starts reaper(child.pid) unconditionally before confirming the spawn succeeded and attaches child.on('error', reject) without stopping the reaper. If spawn() fails, child.pid is undefined and Node never emits 'exit', leaking the polling interval (and repeatedly spawning powershell.exe/ps if the process remains alive).

**Fix:** Expose a stop() method on reaper (and make reaper a no-op when !rootPid), only start watching when child.pid !== undefined, and call watch.stop() in the child.on('error', ...) handler before rejecting.

### scripts/reap.js:14

WINDOWS_LIST calls [DateTimeOffset]::new($_.CreationDate) on every Win32_Process entry, which throws PowerShell errors for system processes with a null CreationDate (such as PID 0) and emits lines with an empty third field like '0,0,'. parseWindowsList (lines 20-21) then coerces empty CSV fields to 0 via Number(''), silently accepting malformed or partial lines as PID/PPID/created=0.

**Fix:** Filter out null CreationDate entries in WINDOWS_LIST (e.g., Where-Object { $_.CreationDate }), and in parseWindowsList split each trimmed line into parts, require parts.length === 3 with every part non-empty before parsing with Number, and add a unit test for empty/partial CSV fields.

### tests/unit/reap.test.ts:82

The real-process regression test is timing-sensitive and leaks an orphan process on failure: middle exits 300ms after spawning the detached grandchild, racing against powershell.exe cold-starting Get-CimInstance Win32_Process; if middle exits before the first snapshot completes, the grandchild is never tracked and the test fails. Line 98 also waits on 'exit' instead of 'close' (so stdout may not be drained before parsing orphan), and orphan is not cleaned up in afterEach.

**Fix:** Keep middle and parent alive until the reaper has observed middle (or signal them via stdin/IPC after a snapshot confirms tracking) instead of using fixed 300ms/500ms sleeps, wait for launch's 'close' event (or for stdout to deliver the PID plus exit), and record the parsed orphan PID so afterEach kills it if still alive.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
