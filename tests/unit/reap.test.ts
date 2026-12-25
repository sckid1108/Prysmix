import { spawn, type ChildProcess } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error: a plain Node script with no type declarations
import * as reapModule from '../../scripts/reap.js';

interface Proc {
  pid: number;
  ppid: number;
  created: number;
  name?: string;
}

/** What is kept of a process a launch started. */
interface Seen {
  created: number;
  image: string;
}

interface ReaperOptions {
  pollMs?: number;
  since?: number;
  list?: () => Promise<Proc[]>;
  kill?: (pid: number) => void;
  waitMs?: number;
}

const { track, survivors, parseWindowsList, parsePsList, reaper, listProcesses, imageName } = reapModule as unknown as {
  track: (
    processes: Proc[],
    tracked: Map<number, Seen>,
    rootPid: number,
    since: number,
    gone?: Map<number, number>,
    now?: number,
  ) => void;
  survivors: (processes: Proc[], tracked: Map<number, Seen>) => Proc[];
  parseWindowsList: (text: string) => Proc[];
  parsePsList: (text: string, now: number) => Proc[];
  listProcesses: () => Promise<Proc[]>;
  imageName: (name: string) => string;
  reaper: (
    rootPid: number | undefined,
    options?: ReaperOptions,
  ) => { stop: () => void; finish: (options?: { rootExited?: boolean }) => Promise<number[]> };
};

const SLEEP = 'setInterval(() => {}, 1000)';

/**
 * How long `finish()` may take with real processes. It runs at least three process listings
 * in a row (the snapshot in flight, one before killing, one to confirm), and on Windows each
 * listing starts PowerShell: about 0.5 s on an idle machine, but 1.5 s or more on a loaded
 * check machine, where 5 s was too tight (5448 ms seen). A `finish()` that hangs still fails
 * this bound, and a kill that doesn't work fails the checks after it that the orphan is gone.
 */
const FINISH_BOUND_MS = 15000;

describe('track and survivors', () => {
  it('follows descendants through a parent that has already exited', () => {
    const tracked = new Map<number, Seen>();
    // 10 (root) started 11 (npm), which started 12 (vite); then 11 exited.
    track([{ pid: 11, ppid: 10, created: 1000, name: 'node' }, { pid: 12, ppid: 11, created: 1100, name: 'node' }], tracked, 10, 900);
    const after: Proc[] = [{ pid: 12, ppid: 11, created: 1100, name: 'node' }, { pid: 50, ppid: 1, created: 1200, name: 'node' }];
    track(after, tracked, 10, 900);
    expect(survivors(after, tracked).map((p: Proc) => p.pid)).toEqual([12]);
  });

  it('ignores strangers, older processes and a reused parent PID', () => {
    const tracked = new Map<number, Seen>();
    track(
      [
        { pid: 20, ppid: 10, created: 20000, name: 'node' },
        { pid: 21, ppid: 99, created: 20000, name: 'node' }, // another tree
        { pid: 22, ppid: 10, created: 100, name: 'node' }, // started before the launch
        { pid: 23, ppid: 20, created: 10000, name: 'node' }, // PID 20 was reused: this child predates it
      ],
      tracked,
      10,
      9000,
    );
    expect([...tracked.keys()]).toEqual([20]);
  });

  it('does not count a reused PID as a survivor', () => {
    const tracked = new Map([[30, { created: 1000, image: 'node' }]]);
    expect(survivors([{ pid: 30, ppid: 1, created: 90000, name: 'node' }], tracked)).toEqual([]);
  });

  it('does not adopt an unrelated child when a tracked parent PID was reused by a live process', () => {
    const tracked = new Map<number, Seen>();
    const gone = new Map<number, number>();
    track([{ pid: 20, ppid: 10, created: 20000, name: 'node' }], tracked, 10, 19000, gone, 20500);
    // 20 exited; its PID now belongs to an unrelated process created much later, which has a child.
    const later: Proc[] = [
      { pid: 20, ppid: 1, created: 60000, name: 'node' },
      { pid: 77, ppid: 20, created: 61000, name: 'node' },
    ];
    track(later, tracked, 10, 19000, gone, 62000);
    expect([...tracked.keys()]).toEqual([20]);
    expect(survivors(later, tracked)).toEqual([]);
  });

  it('does not adopt a child created after its tracked parent exited, even if the PID is free again', () => {
    const tracked = new Map<number, Seen>();
    const gone = new Map<number, number>();
    track([{ pid: 20, ppid: 10, created: 20000, name: 'node' }], tracked, 10, 19000, gone, 20500);
    track([], tracked, 10, 19000, gone, 25000); // 20 is first seen gone at 25000
    expect(gone.get(20)).toBe(25000);
    // PID 20 is not in this snapshot (so no live reuse is visible), but 78 claims it as parent.
    track([{ pid: 78, ppid: 20, created: 40000, name: 'node' }], tracked, 10, 19000, gone, 41000);
    expect(tracked.has(78)).toBe(false);
  });

  it('does not adopt a child of a reused root PID after the root exited', () => {
    const tracked = new Map<number, Seen>();
    const gone = new Map<number, number>();
    track([{ pid: 10, ppid: 1, created: 19500, name: 'node' }], tracked, 10, 19000, gone, 20000);
    expect(tracked.get(10)?.created).toBe(19500);
    track([], tracked, 10, 19000, gone, 21000); // root exited
    track([{ pid: 10, ppid: 1, created: 50000, name: 'node' }, { pid: 90, ppid: 10, created: 50500, name: 'node' }], tracked, 10, 19000, gone, 51000);
    expect(tracked.has(90)).toBe(false);
  });

  it('never adopts a process that reused a fast-exiting root PID before the first snapshot', () => {
    const tracked = new Map<number, Seen>();
    const gone = new Map<number, number>();
    // The root (pid 10, started at 19000) exited before any snapshot; pid 10 now is another process.
    track([{ pid: 10, ppid: 1, created: 50000, name: 'node' }, { pid: 90, ppid: 10, created: 50500, name: 'node' }], tracked, 10, 19000, gone, 51000);
    expect(tracked.size).toBe(0);
    expect(gone.get(10)).toBe(51000);
    expect(survivors([{ pid: 10, ppid: 1, created: 50000, name: 'node' }], tracked)).toEqual([]);
  });
});

describe('parsers', () => {
  it('reads the PowerShell and ps listings, with each process\'s image name', () => {
    expect(parseWindowsList('4,0,1700000000000,System\r\nnoise\r\n8,4,1700000000500,node.exe\r\n')).toEqual([
      { pid: 4, ppid: 0, created: 1700000000000, name: 'System' },
      { pid: 8, ppid: 4, created: 1700000000500, name: 'node.exe' },
    ]);
    expect(parsePsList('  7   1  60 node\n  9 7 5 /Applications/Visual Studio Code.app/Contents/MacOS/Electron\n', 100000)).toEqual([
      { pid: 7, ppid: 1, created: 40000, name: 'node' },
      { pid: 9, ppid: 7, created: 95000, name: '/Applications/Visual Studio Code.app/Contents/MacOS/Electron' },
    ]);
  });

  it('skips lines with empty or missing CSV fields instead of reading them as 0', () => {
    expect(parseWindowsList('0,0,,x\n5,,100,x\n,5,100,x\n6,5\n7,5,100\n8,5,100,\n9,5,100,a,b.exe\n')).toEqual([
      { pid: 9, ppid: 5, created: 100, name: 'a,b.exe' },
    ]);
  });
});

describe('which survivors are ended', () => {
  it('ends only the kinds of process a launch runs, never an editor a launch process started', () => {
    const tracked = new Map<number, Seen>();
    const tree: Proc[] = [
      { pid: 10, ppid: 1, created: 1000, name: 'cmd.exe' },
      { pid: 11, ppid: 10, created: 1100, name: 'node.exe' }, // the dev server
      { pid: 12, ppid: 11, created: 1200, name: 'launcher.exe' },
      { pid: 13, ppid: 12, created: 1300, name: 'msedgewebview2.exe' },
      { pid: 14, ppid: 12, created: 1400, name: 'Code.exe' }, // opened by Edit
      { pid: 15, ppid: 14, created: 1500, name: 'node.exe' }, // the editor's own helper
      { pid: 16, ppid: 12, created: 1600, name: 'notepad.exe' },
    ];
    track(tree, tracked, 10, 1000);
    expect(survivors(tree, tracked).map((p) => p.pid)).toEqual([10, 11, 12, 13]);
    expect(imageName('C:\\Windows\\System32\\CMD.EXE')).toBe('cmd');
  });

  it("leaves an editor's terminal, build and language server running, and what a file opens in, beside a Vite it ends", () => {
    const tracked = new Map<number, Seen>();
    const tree: Proc[] = [
      { pid: 10, ppid: 1, created: 1000, name: 'cmd.exe' },
      { pid: 11, ppid: 10, created: 1010, name: 'tjs.exe' },
      { pid: 12, ppid: 11, created: 1020, name: 'cmd.exe' },
      { pid: 13, ppid: 12, created: 1030, name: 'node.exe' }, // npm
      { pid: 14, ppid: 13, created: 1040, name: 'node.exe' }, // Vite
      { pid: 15, ppid: 14, created: 1050, name: 'esbuild.exe' },
      { pid: 20, ppid: 11, created: 1060, name: 'launcher.exe' },
      { pid: 21, ppid: 20, created: 1070, name: 'msedgewebview2.exe' },
      { pid: 22, ppid: 21, created: 1080, name: 'msedgewebview2.exe' },
      { pid: 30, ppid: 20, created: 1090, name: 'Code.exe' }, // Edit
      { pid: 31, ppid: 30, created: 1100, name: 'node.exe' }, // its language server
      { pid: 32, ppid: 30, created: 1110, name: 'bash.exe' }, // its terminal
      { pid: 33, ppid: 32, created: 1120, name: 'node.exe' }, // a build in it
      { pid: 34, ppid: 30, created: 1130, name: 'msedgewebview2.exe' },
      { pid: 40, ppid: 20, created: 1140, name: 'cmd.exe' }, // Edit on a type that opens in a console
      { pid: 41, ppid: 40, created: 1150, name: 'node.exe' },
    ];
    track(tree, tracked, 10, 1000);
    expect(survivors(tree, tracked).map((p) => p.pid)).toEqual([10, 11, 12, 13, 14, 15, 20, 21, 22]);
    // Nor is one taken in later, once the editor has gone and only its children are left.
    const later = tree.filter(({ pid }) => pid !== 30 && pid !== 40);
    track(later, tracked, 10, 1000);
    expect(survivors(later, tracked).map((p) => p.pid)).toEqual([10, 11, 12, 13, 14, 15, 20, 21, 22]);
  });

  it('kills the dev server but leaves the editor running, on a normal exit and on an interrupt', async () => {
    const now = Date.now();
    const tree: Proc[] = [
      { pid: 20, ppid: 1, created: now, name: 'cmd.exe' },
      { pid: 21, ppid: 20, created: now + 100, name: 'node.exe' },
      { pid: 22, ppid: 21, created: now + 200, name: 'notepad.exe' },
    ];
    for (const rootExited of [true, false]) {
      const killed: number[] = [];
      const alive = new Set(tree.map((p) => p.pid));
      const list = (): Promise<Proc[]> => Promise.resolve(tree.filter((p) => alive.has(p.pid)));
      const watch = reaper(20, { pollMs: 1000, since: now, list, kill: (pid) => { killed.push(pid); alive.delete(pid); }, waitMs: 100 });
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (rootExited) alive.delete(20);
      await watch.finish({ rootExited });
      expect(killed.sort()).toEqual(rootExited ? [21] : [20, 21]);
      expect(alive.has(22)).toBe(true);
    }
  });
});

describe('reaper loop', () => {
  it('does nothing without a root pid (a failed spawn)', async () => {
    let calls = 0;
    const watch = reaper(undefined, { list: () => (calls++, Promise.resolve([])) });
    expect(await watch.finish()).toEqual([]);
    expect(calls).toBe(0);
  });

  it('stop() ends the polling', async () => {
    let calls = 0;
    const watch = reaper(4242, { pollMs: 10, list: () => (calls++, Promise.resolve([])) });
    await new Promise((resolve) => setTimeout(resolve, 60));
    watch.stop();
    const seen = calls;
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(seen).toBeGreaterThan(1);
    expect(calls).toBeLessThanOrEqual(seen + 1);
  });

  it('runs one snapshot at a time even when listing is slower than the poll interval', async () => {
    let running = 0;
    let peak = 0;
    let calls = 0;
    const list = async (): Promise<Proc[]> => {
      calls++;
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 50));
      running--;
      return [];
    };
    const watch = reaper(4242, { pollMs: 5, list, waitMs: 100 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await watch.finish();
    expect(calls).toBeGreaterThan(1);
    expect(peak).toBe(1);
  });

  it('does not kill a root PID reused after the root exited, but kills a hung root on interrupt', async () => {
    const now = Date.now();
    // Root 10 was seen alive, then its PID was reused by a process created within the slack.
    const list = (): Promise<Proc[]> => Promise.resolve([{ pid: 10, ppid: 1, created: now + 1000, name: 'node' }]);
    const first = [{ pid: 10, ppid: 1, created: now, name: 'node' }];
    let n = 0;
    const seq = (): Promise<Proc[]> => (n++ === 0 ? Promise.resolve(first) : list());
    const killed: number[] = [];
    const watch = reaper(10, { pollMs: 1000, since: now, list: seq, kill: (p) => killed.push(p), waitMs: 50 });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await watch.finish()).toEqual([]);
    expect(killed).toEqual([]);

    const hung = reaper(10, {
      pollMs: 1000,
      since: now,
      list: () => Promise.resolve(first),
      kill: (p) => killed.push(p),
      waitMs: 50,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await hung.finish({ rootExited: false })).toEqual([10]);
    expect(killed).toContain(10);
  });

  it('keeps polling and finishes after a listing that rejects', async () => {
    let calls = 0;
    const list = (): Promise<Proc[]> =>
      calls++ === 0 ? Promise.reject(new Error('powershell failed')) : Promise.resolve([]);
    const watch = reaper(4242, { pollMs: 10, list });
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(calls).toBeGreaterThan(1);
    expect(await watch.finish()).toEqual([]);
  });
});

describe('reaper with real processes', () => {
  const spawned: ChildProcess[] = [];
  const orphans: number[] = [];
  afterEach(() => {
    for (const child of spawned.splice(0)) child.kill();
    for (const pid of orphans.splice(0)) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }
  });

  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };

  const until = async (condition: () => boolean, ms = 20000): Promise<void> => {
    const end = Date.now() + ms;
    while (!condition()) {
      if (Date.now() > end) throw new Error('timed out waiting');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  };

  it('ends what a quit launch left behind within a bound, and nothing else', async () => {
    // The "launch": a parent that starts a grandchild through an intermediate and reports the
    // grandchild's PID. Parent and intermediate stay alive until the test writes to stdin, so the
    // test controls when they exit (as tinyjs ends only the process it started).
    const middle = `const { spawn } = require('node:child_process');
      const c = spawn(process.execPath, ['-e', ${JSON.stringify(SLEEP)}], { stdio: 'ignore', detached: true });
      c.unref();
      console.log(c.pid);
      process.stdin.on('data', () => process.exit(0));`;
    const parent = `const { spawn } = require('node:child_process');
      const m = spawn(process.execPath, ['-e', ${JSON.stringify(middle)}], { stdio: ['pipe', 'pipe', 'inherit'] });
      m.stdout.on('data', (d) => console.log(String(d).trim()));
      m.on('exit', () => process.exit(0));
      process.stdin.on('data', () => m.stdin.write('go'));`;
    const launch = spawn(process.execPath, ['-e', parent], { stdio: ['pipe', 'pipe', 'inherit'] });
    // An unrelated process of the same name (node), as a second Prysmix or AgentOS would be.
    const other = spawn(process.execPath, ['-e', SLEEP], { stdio: 'ignore' });
    spawned.push(launch, other);

    let out = '';
    launch.stdout.on('data', (d: Buffer) => (out += String(d)));
    const closed = new Promise((resolve) => launch.on('close', resolve));

    // Record what the reaper sees, to know when it has observed the grandchild.
    const seen = new Set<number>();
    const list = async (): Promise<Proc[]> => {
      const processes = await listProcesses();
      for (const p of processes) seen.add(p.pid);
      return processes;
    };
    const watch = reaper(launch.pid, { pollMs: 100, since: Date.now() - 1000, list });

    await until(() => /^\d+/.test(out.trim()));
    const orphan = Number(out.trim().split(/\s+/)[0]);
    orphans.push(orphan);
    expect(Number.isInteger(orphan)).toBe(true);
    await until(() => seen.has(orphan));

    launch.stdin.write('go');
    await closed;
    expect(alive(orphan)).toBe(true);

    const started = Date.now();
    const ended: number[] = await watch.finish();
    expect(Date.now() - started).toBeLessThan(FINISH_BOUND_MS);
    expect(ended).toContain(orphan);
    expect(alive(orphan)).toBe(false);
    expect(alive(other.pid as number)).toBe(true);
  }, 40000);
});
