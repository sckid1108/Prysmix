// Ends the processes a launch left behind.
//
// tinyjs quits by killing only the immediate child it started, so what that child started
// (for `npm start`, cmd -> npm -> node running Vite) outlives the window. This follows a
// launch's descendants while it runs and, once it has exited, ends those still alive.
// It works by process IDs and creation times, never by name or path: AgentOS runs a
// process called "launcher" too, and a second Prysmix may be running.
import { execFile } from 'node:child_process';

/** Creation times of the same process differ by up to this between snapshots (ps counts seconds). */
const TIME_SLACK_MS = 2500;

const WINDOWS_LIST =
  'Get-CimInstance Win32_Process | Where-Object { $_.CreationDate } | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$([DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds())" }';

/** Parses `pid,ppid,createdMs` lines into process records; partial or malformed lines are skipped. */
export function parseWindowsList(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(',');
    if (parts.length !== 3 || parts.some((part) => part.trim() === '')) continue;
    const [pid, ppid, created] = parts.map(Number);
    if (Number.isInteger(pid) && Number.isInteger(ppid) && Number.isFinite(created)) {
      out.push({ pid, ppid, created });
    }
  }
  return out;
}

/** Parses `ps -A -o pid=,ppid=,etimes=` output; the creation time is now minus the elapsed seconds. */
export function parsePsList(text, now = Date.now()) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const [pid, ppid, elapsed] = line.trim().split(/\s+/).map(Number);
    if (Number.isInteger(pid) && Number.isInteger(ppid) && Number.isFinite(elapsed)) {
      out.push({ pid, ppid, created: now - elapsed * 1000 });
    }
  }
  return out;
}

/** Every process on the machine as { pid, ppid, created (ms since the epoch) }. */
export function listProcesses(isWindows = process.platform === 'win32') {
  const [command, args, parse] = isWindows
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LIST], parseWindowsList]
    : ['ps', ['-A', '-o', 'pid=,ppid=,etimes='], parsePsList];
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? [] : parse(stdout));
    });
  });
}

/**
 * Adds to `tracked` (pid -> creation time) every process in `processes` descended from
 * `rootPid`, through parents already tracked, even if a parent has since exited. The root
 * is tracked too, once seen. A process counts only if:
 *  - it was created after its parent and not before `since`;
 *  - the PID of its parent has not been reused (a live process at that PID has the
 *    parent's creation time);
 *  - its parent had not yet exited when it was created. `gone` (pid -> when it was first
 *    seen exited) is filled in here, and `now` is the time of this snapshot.
 */
export function track(processes, tracked, rootPid, since, gone = new Map(), now = Date.now()) {
  const byPid = new Map(processes.map((p) => [p.pid, p]));
  const sameProcess = (pid, created) => {
    const live = byPid.get(pid);
    return live !== undefined && Math.abs(live.created - created) <= TIME_SLACK_MS;
  };

  const root = byPid.get(rootPid);
  if (!tracked.has(rootPid) && !gone.has(rootPid)) {
    // The root was started at `since`. Anything at its PID with another creation time is a
    // different process (the root exited and the PID was reused): never adopt it.
    if (root && Math.abs(root.created - since) <= TIME_SLACK_MS) tracked.set(rootPid, root.created);
    else gone.set(rootPid, now);
  }
  for (const [pid, created] of tracked) {
    if (!gone.has(pid) && !sameProcess(pid, created)) gone.set(pid, now);
  }

  let grew = true;
  while (grew) {
    grew = false;
    for (const p of processes) {
      if (p.pid === rootPid || tracked.has(p.pid)) continue;
      const parentCreated = tracked.get(p.ppid) ?? (p.ppid === rootPid ? since : undefined);
      if (parentCreated === undefined) continue;
      if (p.created < since - TIME_SLACK_MS || p.created < parentCreated - TIME_SLACK_MS) continue;
      const liveParent = byPid.get(p.ppid);
      if (liveParent && Math.abs(liveParent.created - parentCreated) > TIME_SLACK_MS) {
        continue; // the parent's PID now belongs to another process
      }
      const parentGone = gone.get(p.ppid);
      if (parentGone !== undefined && p.created > parentGone + TIME_SLACK_MS) continue;
      tracked.set(p.pid, p.created);
      grew = true;
    }
  }
}

/** The tracked processes still alive in `processes` (same PID and creation time). */
export function survivors(processes, tracked) {
  return processes.filter((p) => {
    const created = tracked.get(p.pid);
    return created !== undefined && Math.abs(created - p.created) <= TIME_SLACK_MS;
  });
}

/**
 * Follows the descendants of `rootPid` while it runs; `finish()` ends those still alive
 * once it has exited, and resolves with their PIDs after they are gone (or after `waitMs`).
 * `stop()` just ends the watching. Snapshots run one at a time: the next is scheduled only
 * after the last has settled, so a slow process listing never builds a backlog.
 */
export function reaper(rootPid, {
  list = listProcesses,
  kill = (pid) => process.kill(pid, 'SIGKILL'),
  pollMs = 1500,
  waitMs = 5000,
  since = Date.now(),
} = {}) {
  if (!rootPid) return { stop() {}, async finish() { return []; } };

  const tracked = new Map();
  const gone = new Map();
  let stopped = false;
  let timer = null;
  let inflight = null;

  const snapshot = async () => {
    const processes = await list();
    track(processes, tracked, rootPid, since, gone, Date.now());
    return processes;
  };
  const poll = () => {
    timer = null;
    inflight = snapshot().catch(() => []).then(() => {
      inflight = null;
      if (!stopped) {
        timer = setTimeout(poll, pollMs);
        timer.unref?.();
      }
    });
  };
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    timer = null;
  };
  poll();

  return {
    stop,
    async finish({ rootExited = true } = {}) {
      stop();
      // The caller saw the root exit: its PID may be reused from now on, so never kill it.
      if (rootExited && !gone.has(rootPid)) gone.set(rootPid, Date.now());
      await inflight;
      const ended = [];
      const deadline = Date.now() + waitMs;
      for (;;) {
        const alive = survivors(await snapshot().catch(() => []), tracked)
          .filter((p) => !(rootExited && p.pid === rootPid));
        if (!alive.length) return ended;
        for (const { pid } of alive) {
          try {
            kill(pid);
          } catch {
            // already gone
          }
          if (!ended.includes(pid)) ended.push(pid);
        }
        if (Date.now() >= deadline) return ended;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    },
  };
}
