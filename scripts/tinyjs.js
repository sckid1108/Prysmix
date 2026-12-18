// Runs Prysmix through tinyjs.
//   node scripts/tinyjs.js dev   tinyjs dev: the Vite dev server in a tinyjs window (npm start)
//   node scripts/tinyjs.js app   tinyjs build, then start the built app (npm run app)
// tinyjs is taken from tools/tinyjs (the unpacked release, gitignored) if it is there,
// otherwise from the PATH.
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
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

/** Moves `from` to `to`, copying where a rename can't (another drive), and never over something already at `to`. */
function moveFolder(from, to) {
  if (!existsSync(from) || existsSync(to)) return false;
  try {
    renameSync(from, to);
  } catch {
    cpSync(from, to, { recursive: true });
    rmSync(from, { recursive: true, force: true });
  }
  return true;
}

/**
 * Runs `build` with dist/data kept out of its way, and puts it back afterwards, whether the
 * build worked or not: `tinyjs build` and Vite both empty dist. A folder kept by a run that
 * was cut short goes back first.
 */
export async function keepingData(build, base = root) {
  const data = join(base, 'dist', 'data');
  const keep = join(base, DATA_KEEP);
  const restore = () => {
    if (!existsSync(keep)) return;
    mkdirSync(join(base, 'dist'), { recursive: true });
    if (!moveFolder(keep, data)) console.error(`Prysmix's data was kept in ${keep}: ${data} exists too, so it was left there.`);
  };
  restore();
  moveFolder(data, keep);
  try {
    return await build();
  } finally {
    restore();
  }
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

/** Runs `dev` or `app` and resolves with the exit code; tinyjs is the command tinyjsCommand found. */
export async function main(mode, tinyjs = tinyjsCommand()) {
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
