// Runs Prysmix through tinyjs.
//   node scripts/tinyjs.js dev   tinyjs dev: the Vite dev server in a tinyjs window (npm start)
//   node scripts/tinyjs.js app   tinyjs build, then start the built app (npm run app)
//   node scripts/tinyjs.js guard  fails while dist/data holds a profile, which a build would empty: the
//                                 first step of tinyjs.json's front-end build, so a bare tinyjs build has it too
// tinyjs is taken from tools/tinyjs (the unpacked release, gitignored) if it is there,
// otherwise from the PATH.
import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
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

/** Whether anything is at `path`, a broken link included. */
function isThere(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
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
    if (i > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
    try {
      rename(from, to);
      return null;
    } catch (err) {
      error = err;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Moves dist/data out of a build's way, to DATA_KEEP: `tinyjs build` empties dist. `problem` says why
 * there must be no build: there are two profiles, and only the user can tell which is theirs, or the
 * profile can't be moved. Nothing has changed then. Otherwise `restore` puts it back after the build,
 * and gives null, or why it is still in DATA_KEEP. A profile left there by a run that was cut short
 * stays for this one to put back.
 */
export function setDataAside(base = root, options = {}) {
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

/** 1, saying why, while a profile is in dist/data for a build to empty; else 0. */
export function guardData(base = root) {
  const data = join(base, 'dist', 'data');
  if (!isThere(data)) return 0;
  console.error(`${data} holds Prysmix's data, which tinyjs build would delete: use npm run app or npm run package, which keep it.`);
  return 1;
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
  if (mode !== 'dev' && mode !== 'app') {
    console.error('usage: node scripts/tinyjs.js dev|app');
    return 2;
  }
  if (!tinyjs) {
    console.error(MISSING_TINYJS);
    return 1;
  }
  if (mode === 'dev') return run(tinyjs, ['dev']);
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
