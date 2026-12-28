// Runs Prysmix through tinyjs.
//   node scripts/tinyjs.js dev   tinyjs dev: the Vite dev server in a tinyjs window (npm start)
//   node scripts/tinyjs.js app   tinyjs build, then start the built app (npm run app)
//   node scripts/tinyjs.js test  tinyjs test: tests/native, in the real window (npm run test:native)
//   node scripts/tinyjs.js guard  fails while dist/data holds a profile, which a build would empty: the
//                                 first step of tinyjs.json's front-end build, so a bare tinyjs build has it too
// tinyjs is taken from tools/tinyjs (the unpacked release, gitignored) if it is there,
// otherwise from the PATH.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, posix, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { reaper } from './reap.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const windows = process.platform === 'win32';

export const MISSING_TINYJS = 'tinyjs not found: unpack its release into tools/tinyjs or put tinyjs on the PATH.';

/**
 * The tinyjs command: the local copy under tools/tinyjs, else the first tinyjs on the PATH
 * (on Windows, tinyjs with each PATHEXT extension), else null.
 */
export function tinyjsCommand(
  base = root,
  isWindows = windows,
  exists = existsSync,
  pathEnv = process.env.PATH ?? '',
  pathExt = process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD',
) {
  const path = isWindows ? win32 : posix;
  const local = path.join(base, 'tools', 'tinyjs', isWindows ? 'tinyjs.cmd' : 'tinyjs');
  if (exists(local)) return local;
  const names = isWindows
    ? pathExt.split(';').filter(Boolean).map((ext) => `tinyjs${ext.toLowerCase()}`)
    : ['tinyjs'];
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      const candidate = path.join(dir.replace(/^"(.*)"$/, '$1'), name);
      if (exists(candidate)) return candidate;
    }
  }
  return null;
}

/** Where `tinyjs build` leaves the app: dist/<name>.exe on Windows, dist/<name> elsewhere. */
export function builtAppPath(base = root, isWindows = windows) {
  const { name } = JSON.parse(readFileSync(join(base, 'tinyjs.json'), 'utf8'));
  return join(base, 'dist', isWindows ? `${name}.exe` : name);
}

/**
 * Where the built app's own data folder (dist/data: recent files, window place, the WebView
 * profile) waits while a build empties dist: beside it, gitignored.
 */
export const DATA_KEEP = '.prysmix-data-keep';

/** Whether anything is at `path`, a broken link included. Throws if that can't be told: it is not to be taken for nothing. */
function isThere(path) {
  try {
    lstatSync(path);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return false;
    throw err;
  }
}

/**
 * The file a build holds from before the profile is moved until it is back, gitignored, so that only one runs at a time:
 * a second would take the first's DATA_KEEP for one a run left behind, and empty dist with the profile back in it. It
 * says which process that is, which the builds it starts know by LOCK_VARIABLE.
 */
export const BUILD_LOCK = '.prysmix-build-lock';
export const LOCK_VARIABLE = 'PRYSMIX_BUILD_LOCK';
/** How many times the lock is tried for, and the wait between, while another process is writing it or letting it go. */
const LOCK_TRIES = 20;
const LOCK_WAIT_MS = 50;

const wait = (ms) => { if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
const messageOf = (err) => (err instanceof Error ? err.message : String(err));

/** Whether a process is running. One that may not be asked is. */
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code !== 'ESRCH';
  }
}

/** What the lock says, or null if there is none. */
function readLock(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}
/** The process that a lock is held by, or NaN while it is still being written. */
const ownerOf = (lock) => Number(/^(\d+) /.exec(lock)?.[1] ?? NaN);

/** Takes the lock, or says why not. One whose process has ended, as a build that was cut short leaves it, is taken over. */
function takeLock(base, { alive = isRunning, waitMs = LOCK_WAIT_MS } = {}) {
  const file = join(base, BUILD_LOCK);
  const own = `${process.pid} ${randomUUID()}`;
  const busy = { problem: `Another build of Prysmix is running here. Wait for it to end and try again. If there is none, delete ${file}. Nothing was built.` };
  for (let i = 0; i < LOCK_TRIES; i++) {
    try {
      // Fails if it exists, in one step with making it.
      writeFileSync(file, own, { flag: 'wx' });
      break;
    } catch (err) {
      // Windows says EPERM of a file that is being deleted.
      if (err?.code !== 'EEXIST' && err?.code !== 'EPERM') throw err;
    }
    const held = readLock(file);
    const owner = held === null ? NaN : ownerOf(held);
    if (!Number.isNaN(owner)) {
      if (alive(owner)) return busy;
      // Moved, which only one of two that find it can do, and looked at again: it may be another's new one by now.
      const old = `${file}.${randomUUID()}`;
      try {
        renameSync(file, old);
        if (readLock(old) === held) rmSync(old, { force: true });
        else renameSync(old, file);
      } catch (err) {
        if (err?.code !== 'ENOENT' && err?.code !== 'EPERM') throw err;
      }
    }
    if (i === LOCK_TRIES - 1) return busy;
    wait(waitMs);
  }
  if (readLock(file) !== own) return busy;
  process.env[LOCK_VARIABLE] = own;
  const release = () => {
    process.off('exit', release);
    if (process.env[LOCK_VARIABLE] === own) Reflect.deleteProperty(process.env, LOCK_VARIABLE);
    if (readLock(file) === own) rmSync(file, { force: true });
  };
  // Also when it is stopped, as by Ctrl+C.
  process.on('exit', release);
  return { problem: null, release };
}

/** How many times a move is tried, and the wait between: a virus scanner may hold a file of it for a moment. */
const MOVE_TRIES = 5;
const MOVE_WAIT_MS = 200;

/**
 * Moves the folder `from` to `to` by its name alone, so it is wholly in one place or the other: a copy
 * of a profile that is in use would be a broken one. Null once it is done, else why it couldn't be.
 */
function moveFolder(from, to, { rename = renameSync, waitMs = MOVE_WAIT_MS } = {}) {
  let error;
  for (let i = 0; i < MOVE_TRIES; i++) {
    if (i > 0) wait(waitMs);
    try {
      rename(from, to);
      return null;
    } catch (err) {
      error = err;
    }
  }
  return messageOf(error);
}

/**
 * Moves dist/data out of a build's way, to DATA_KEEP: `tinyjs build` empties dist. `problem` says why
 * there must be no build: there are two profiles, and only the user can tell which is theirs, or the
 * profile can't be moved. Nothing has changed then. Otherwise `restore` puts it back after the build,
 * and gives null, or why it is still in DATA_KEEP. A profile left there by a run that was cut short
 * stays for this one to put back. No other build can start from here until `restore` is done.
 */
export function setDataAside(base = root, options = {}) {
  let lock;
  try {
    lock = takeLock(base, options);
  } catch (err) {
    return { problem: `${join(base, BUILD_LOCK)}, which keeps two builds apart, couldn't be made (${messageOf(err)}). Nothing was built.`, restore: () => null };
  }
  if (lock.problem) return { problem: lock.problem, restore: () => null };
  let moved;
  try {
    moved = moveDataAside(base, options);
  } catch (err) {
    moved = { problem: `Whether there is Prysmix data in ${join(base, 'dist')} couldn't be told (${messageOf(err)}). Nothing was built.`, restore: () => null };
  }
  const { problem, restore } = moved;
  if (problem) lock.release();
  return {
    problem,
    restore: () => {
      try {
        return restore();
      } catch (err) {
        return `Prysmix's data may still be in ${join(base, DATA_KEEP)} (${messageOf(err)}). Run the build again to put it back.`;
      } finally {
        lock.release();
      }
    },
  };
}

/** setDataAside's own part, once no other build is running. */
function moveDataAside(base, options) {
  const data = join(base, 'dist', 'data');
  const keep = join(base, DATA_KEEP);
  const restore = () => {
    if (!isThere(keep)) return null;
    if (isThere(data)) return `Prysmix's data is still in ${keep}: ${data} exists too, so neither was touched. Keep the one you want as ${data}, and move the other elsewhere.`;
    mkdirSync(join(base, 'dist'), { recursive: true });
    const failed = moveFolder(keep, data, options);
    return failed && `Prysmix's data is still in ${keep}: it couldn't be moved back to ${data} (${failed}). Run the build again to put it back.`;
  };
  if (!isThere(data)) return { problem: null, restore };
  if (isThere(keep)) {
    return { problem: `Both ${data} and ${keep} hold Prysmix data, and a build could lose one of them. Keep the one you want as ${data}, and move the other elsewhere. Nothing was built.`, restore: () => null };
  }
  const failed = moveFolder(data, keep, options);
  if (failed) return { problem: `Prysmix's data in ${data} couldn't be moved out of the build's way (${failed}). Quit Prysmix and try again. Nothing was built.`, restore: () => null };
  return { problem: null, restore };
}

/**
 * Runs `build` with dist/data out of its way (setDataAside), and puts it back afterwards, whether the
 * build worked or not. Resolves with the build's exit code, or 1 if there was no build, or the data
 * couldn't be put back: the new app must not start then, as it would make itself an empty profile.
 */
export async function keepingData(build, base = root, options = {}) {
  const { problem, restore } = setDataAside(base, options);
  if (problem) {
    console.error(problem);
    return 1;
  }
  let code;
  let left;
  try {
    code = await build();
  } finally {
    left = restore();
    if (left) console.error(left);
  }
  return left ? code || 1 : code;
}

/**
 * 1, saying why, while a profile is in dist/data for a build to empty, or may be before it ends: one is still to be put
 * back there, or another build is running. Else 0. A build that npm run app or npm run package started has seen to that.
 */
export function guardData(base = root, { alive = isRunning } = {}) {
  const data = join(base, 'dist', 'data');
  const keep = join(base, DATA_KEEP);
  const refuse = (why) => { console.error(`${why}: use npm run app or npm run package, which keep it.`); return 1; };
  if (isThere(data)) return refuse(`${data} holds Prysmix's data, which tinyjs build would delete`);
  const held = readLock(join(base, BUILD_LOCK));
  if (held !== null && held === process.env[LOCK_VARIABLE]) return 0;
  if (held !== null && !(ownerOf(held) > 0 && !alive(ownerOf(held)))) {
    console.error('Another build of Prysmix is running here. Wait for it to end and try again.');
    return 1;
  }
  return isThere(keep) ? refuse(`${keep} holds Prysmix's data, which is still to be put back in dist after a build that was cut short`) : 0;
}

/** Runs a command in the project folder and resolves with its exit code. */
function run(command, args) {
  return new Promise((resolve, reject) => {
    // tinyjs is a .cmd file on Windows, which only runs through the shell, so quote it for cmd.exe.
    // Through the shell, the arguments (fixed words like `dev`) go in the one command line.
    const child = windows && /\.(cmd|bat)$/i.test(command)
      ? spawn([`"${command}"`, ...args].join(' '), { cwd: root, stdio: 'inherit', shell: true })
      : spawn(command, args, { cwd: root, stdio: 'inherit' });
    // A failed spawn has no pid (the reaper then does nothing) and never emits 'exit'.
    const watch = reaper(child.pid);
    child.on('error', (err) => {
      watch.stop();
      reject(err);
    });
    // If this script is itself interrupted (Ctrl+C, a terminated terminal) while the launch hangs,
    // end the launch's whole tree, root included, then leave.
    const interrupted = () => {
      watch.finish({ rootExited: false }).finally(() => process.exit(130));
    };
    process.once('SIGINT', interrupted);
    process.once('SIGTERM', interrupted);
    // tinyjs ends only the process it started, so end what that left running (Vite, the launcher).
    child.on('exit', (code, signal) => {
      process.off('SIGINT', interrupted);
      process.off('SIGTERM', interrupted);
      watch.finish().then(() => resolve(code ?? (signal ? 1 : 0)), reject);
    });
  });
}

/** Runs `dev`, `app` or `guard` and resolves with the exit code; tinyjs is the command tinyjsCommand found. */
export async function main(mode, tinyjs = tinyjsCommand()) {
  if (mode === 'guard') return guardData();
  if (mode !== 'dev' && mode !== 'app' && mode !== 'test') {
    console.error('usage: node scripts/tinyjs.js dev|app|test');
    return 2;
  }
  if (!tinyjs) {
    console.error(MISSING_TINYJS);
    return 1;
  }
  if (mode === 'dev') return run(tinyjs, ['dev']);
  if (mode === 'test') return run(tinyjs, ['test', 'tests/native']);
  const built = await keepingData(() => run(tinyjs, ['build']));
  if (built !== 0) return built;
  const app = builtAppPath();
  if (!existsSync(app)) {
    console.error(`tinyjs build finished but ${app} is missing`);
    return 1;
  }
  return run(app, []);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = await main(process.argv[2]);
}
