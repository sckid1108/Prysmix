// Ends the processes a launch left behind.
//
// tinyjs quits by killing only the immediate child it started, so what that child started
// (for `npm start`, cmd -> npm -> node running Vite) outlives the window. This follows a
// launch's descendants while it runs and, once it has exited, ends those still alive.
// It finds a launch's processes by process IDs and creation times, never by name or path alone:
// AgentOS runs a process called "launcher" too, and a second Prysmix may be running. Of
// those, it follows only the chains a launch itself makes (OWNED_IMAGES and mayStart: the
// shell, Node and Vite, tinyjs, its launcher and WebView). An editor that Prysmix's Edit
// started is a descendant too, and it and everything it runs must outlive the app.
import { execFile } from 'node:child_process';

/** Creation times of the same process differ by up to this between snapshots (ps counts seconds). */
const TIME_SLACK_MS = 2500;

const WINDOWS_LIST =
  'Get-CimInstance Win32_Process | Where-Object { $_.CreationDate } | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$([DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds()),$($_.Name)" }';

/** The shell and package runner that start the dev server, and Node running Vite and esbuild. */
const TOOLS = ['cmd', 'conhost', 'sh', 'bash', 'dash', 'zsh', 'node', 'npm', 'npx', 'esbuild'];
/** tinyjs: its command and the app's backend under `tinyjs dev`, which start the dev server and the window. */
const RUNNERS = ['tinyjs', 'tjs', 'txiki'];
/** The app's window, and the built app's backend. */
const APP = ['launcher', 'launcher-win', 'launcher-linux', 'launcher-mac', 'prysmix'];
/** The WebView's own processes. */
const WEBVIEW = ['msedgewebview2', 'webkitwebprocess', 'webkitnetworkprocess', 'webkitgpuprocess'];

/**
 * The programs a launch runs itself, by image name (lower case, no .exe): only these are
 * ended. Anything else a launch's process started (an editor opened by Edit, a browser
 * opened by a link) is the user's, and so is all that it starts in turn.
 */
export const OWNED_IMAGES = new Set([...TOOLS, ...RUNNERS, ...APP, ...WEBVIEW]);

/**
 * Whether a launch's process called `parent` starts one called `child` for the launch itself.
 * The window opens the user's files (Edit), so a shell or a Node under it is what a file opened
 * in, not the dev server. `parent` is null for a root that had gone before it was seen.
 */
function mayStart(parent, child) {
  if (!OWNED_IMAGES.has(child)) return false;
  if (parent === null || RUNNERS.includes(parent)) return true;
  if (TOOLS.includes(parent)) return !WEBVIEW.includes(child);
  if (APP.includes(parent)) return APP.includes(child) || WEBVIEW.includes(child) || child === 'conhost';
  return WEBVIEW.includes(child);
}

/** A process's image name as OWNED_IMAGES has it: the file name, lower case, without .exe. */
export function imageName(name) {
  return String(name ?? '').trim().split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
}

/** Whether `p` is one of the kinds of process a launch runs itself (OWNED_IMAGES). */
export function isOwned(p) {
  return OWNED_IMAGES.has(imageName(p.name));
}

/** Parses `pid,ppid,createdMs,name` lines into process records; partial or malformed lines are skipped. */
export function parseWindowsList(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(',');
    if (parts.length < 4) continue;
    const name = parts.slice(3).join(',').trim();
    if (parts.slice(0, 3).some((part) => part.trim() === '') || name === '') continue;
    const [pid, ppid, created] = parts.slice(0, 3).map(Number);
    if (Number.isInteger(pid) && Number.isInteger(ppid) && Number.isFinite(created)) {
      out.push({ pid, ppid, created, name });
    }
  }
  return out;
}

/**
 * Parses `ps -A -o pid=,ppid=,etimes=,comm=` output; the creation time is now minus the
 * elapsed seconds, and the name is the rest of the line (macOS gives the whole path).
 */
export function parsePsList(text, now = Date.now()) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const [pid, ppid, elapsed] = match.slice(1, 4).map(Number);
    out.push({ pid, ppid, created: now - elapsed * 1000, name: match[4] });
  }
  return out;
}

/** Every process on the machine as { pid, ppid, created (ms since the epoch) }. */
export function listProcesses(isWindows = process.platform === 'win32') {
  const [command, args, parse] = isWindows
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_LIST], parseWindowsList]
    : ['ps', ['-A', '-o', 'pid=,ppid=,etimes=,comm='], parsePsList];
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? [] : parse(stdout));
    });
  });
}

/**
 * Adds to `tracked` (pid -> { created, image }) every process in `processes` descended from
 * `rootPid`, through parents already tracked, even if a parent has since exited. The root
 * is tracked too, once seen. A process counts only if:
 *  - it is one a launch's process starts for the launch (mayStart): a branch ends where it
 *    enters another program, so nothing an editor runs is ever followed;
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
    if (root && Math.abs(root.created - since) <= TIME_SLACK_MS) tracked.set(rootPid, { created: root.created, image: imageName(root.name) });
    else gone.set(rootPid, now);
  }
  for (const [pid, { created }] of tracked) {
    if (!gone.has(pid) && !sameProcess(pid, created)) gone.set(pid, now);
  }

  let grew = true;
  while (grew) {
    grew = false;
    for (const p of processes) {
      if (p.pid === rootPid || tracked.has(p.pid)) continue;
      const parent = tracked.get(p.ppid) ?? (p.ppid === rootPid ? { created: since, image: null } : undefined);
      if (parent === undefined || !mayStart(parent.image, imageName(p.name))) continue;
      const parentCreated = parent.created;
      if (p.created < since - TIME_SLACK_MS || p.created < parentCreated - TIME_SLACK_MS) continue;
      const liveParent = byPid.get(p.ppid);
      if (liveParent && Math.abs(liveParent.created - parentCreated) > TIME_SLACK_MS) {
        continue; // the parent's PID now belongs to another process
      }
      const parentGone = gone.get(p.ppid);
      if (parentGone !== undefined && p.created > parentGone + TIME_SLACK_MS) continue;
      tracked.set(p.pid, { created: p.created, image: imageName(p.name) });
      grew = true;
    }
  }
}

/**
 * The tracked processes still alive in `processes` (same PID and creation time) that are
 * the launch's own kind (`owned`, OWNED_IMAGES by default). Only the root can be another kind:
 * nothing else is tracked.
 */
export function survivors(processes, tracked, owned = isOwned) {
  return processes.filter((p) => {
    const seen = tracked.get(p.pid);
    return seen !== undefined && Math.abs(seen.created - p.created) <= TIME_SLACK_MS && owned(p);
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
