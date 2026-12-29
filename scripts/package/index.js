// npm run package: builds the release zip for the platform this runs on.
//   Windows: release-out/Prysmix-<version>-windows-x64.zip
//   Linux:   release-out/Prysmix-<version>-linux-x64.zip
//   macOS:   release-out/Prysmix-<version>-macos-arm64.zip
// It runs `tinyjs build` (tinyjs builds only for the OS it runs on, so each zip is built on its own
// OS) and zips dist/ (on macOS only dist/<title>.app, not the bare binary beside it) with
// release/README.txt, LICENSE.txt and THIRD_PARTY_LICENSES.txt into a Prysmix folder, as
// spec/requirements/packaging describes. Executable bits and symlinks are kept, so the .app opens and
// its signature holds after unzipping. It also writes release-out/Prysmix-<version>-source.zip, the
// GPLv3 source, from the cleaned export of HEAD that the GitHub publish also uses, and a record of which commit
// both were made from, which the release workflow checks before it uploads them (scripts/release).
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanExport, gitRunner } from '../publish/clean.js';
import { MISSING_TINYJS, setDataAside, tinyjsCommand } from '../tinyjs.js';
import { list, zip } from './zip.js';

const root = fileURLToPath(new URL('../..', import.meta.url));

export const FOLDER = 'Prysmix';
export const RELEASE_FILES = ['README.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt'];
export const OUT_DIR = 'release-out';

/** The zip's platform word, or null for an OS and CPU pair there is no release for. */
export function platformOf(platform, arch) {
  return { 'win32/x64': 'windows', 'linux/x64': 'linux', 'darwin/arm64': 'macos' }[`${platform}/${arch}`] ?? null;
}

export function zipName(version, os, arch) {
  return `${FOLDER}-${version}-${os}-${arch}.zip`;
}

/** The GPLv3 Corresponding Source zip shipped next to the platform zips. */
export function sourceZipName(version) {
  return `${FOLDER}-${version}-source.zip`;
}

/** The record that goes with a platform's zip: { commit, files: { <zip>: <its SHA-256> } }. It isn't part of the release. */
export function recordName(version, os, arch) {
  return zipName(version, os, arch).replace(/\.zip$/, '.build.json');
}

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/** The commit checked out in dir. Throws if dir is not in a git checkout. */
export function headOf(dir) {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim();
}

/**
 * Writes the source zip to `file` from the cleaned export of the committed HEAD in dir
 * (scripts/publish/clean.js), so it holds exactly what the build was made from (never uncommitted or
 * git-ignored files) with this machine's personal details scrubbed, under a Prysmix-<version>-source/
 * folder. Finding no details is fine, as in a clone of the cleaned GitHub copy. Throws, writing no zip,
 * if the check finds a detail left in the export. git, homedir and username can be replaced for tests.
 */
export function archiveSource(dir, file, version, { git = gitRunner(dir), homedir, username } = {}) {
  const prefix = `${sourceZipName(version).replace(/\.zip$/, '')}/`;
  const temp = mkdtempSync(join(tmpdir(), 'prysmix-source-'));
  try {
    const exported = join(temp, 'export');
    const { files, leftIn } = cleanExport({ git, ref: 'HEAD', dir: exported, homedir, username });
    if (leftIn.length) throw new Error(`personal details are still in ${leftIn.join(', ')}`);
    const folders = new Set(files.flatMap(({ path }) => path.split('/').slice(0, -1).map((_, i, parts) => `${parts.slice(0, i + 1).join('/')}/`)));
    const entries = [
      { name: prefix, mode: 0o755 },
      ...[...folders].sort().map((folder) => ({ name: `${prefix}${folder}`, mode: 0o755 })),
      ...files.map(({ path, mode }) => ({
        name: `${prefix}${path}`,
        data: readFileSync(join(exported, path)),
        mode: mode === 0o120000 ? 0o777 : mode & 0o777,
        link: mode === 0o120000,
      })),
    ];
    writeFileSync(file, zip(entries));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** The app itself, beside its exe since tinyjs v0.86.0 (once packed inside it): the exe doesn't start without that folder. */
const APP_ENTRY = 'app-files/entry.js';

/**
 * What `tinyjs build` must have left in dist/ for this platform, case-insensitively.
 * On macOS that is the <title>.app folder (named with a trailing "/").
 */
export function requiredBuildFiles(os, appName, title = appName) {
  if (os === 'macos') return [`${title}.app/`];
  return os === 'windows' ? [`${appName}.exe`, 'launcher.exe', APP_ENTRY] : [appName, 'launcher', 'icon.png', APP_ENTRY];
}

/**
 * The files, folders and symlinks under `dir`, as relative paths with "/" (folders end in "/"),
 * sorted. Symlinks are listed, never followed.
 */
function walk(dir, lstat, prefix = '') {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (lstat(path).isDirectory()) found.push(`${prefix}${name}/`, ...walk(path, lstat, `${prefix}${name}/`));
    else found.push(`${prefix}${name}`);
  }
  return found;
}

/**
 * The zip's entries: the Prysmix folder, everything the build made (on macOS only the .app), and the
 * release files. Each keeps its permission bits; a symlink is stored as a link to its target.
 * Throws if the build lacks a required file or already holds a file of a release file's name.
 * `title` names the macOS .app (tinyjs.json "title"); lstat and readlink can be replaced for tests.
 */
export function plan(buildDir, releaseDir, os, appName, { title = appName, lstat = lstatSync, readlink = readlinkSync } = {}) {
  const all = walk(buildDir, lstat);
  const present = new Set(all.map((p) => p.toLowerCase()));
  const required = requiredBuildFiles(os, appName, title);
  const missing = required.filter((f) => !present.has(f.toLowerCase()));
  if (missing.length) throw new Error(`tinyjs build left no ${missing.join(', ')} in ${buildDir}`);
  // On macOS only the .app ships, so the bare dist/<name> binary and anything else is left out.
  const app = os === 'macos' ? all.find((p) => p.toLowerCase() === required[0].toLowerCase()) : '';
  // On Windows a run of dist/prysmix.exe makes dist/data, its portable data folder (patched tinyjs,
  // patches/tinyjs): the store with recent paths and a WebView2 profile. It must never ship.
  const built = all.filter((p) => p.startsWith(app) && !(os === 'windows' && /^data\//i.test(p)));
  const clash = RELEASE_FILES.filter((f) => built.some((p) => p.toLowerCase() === f.toLowerCase()));
  if (clash.length) throw new Error(`the build output already has ${clash.join(', ')}`);

  const entries = [{ name: `${FOLDER}/`, mode: 0o755 }];
  for (const path of built) {
    const full = join(buildDir, path);
    const stats = lstat(full);
    const mode = stats.mode & 0o777;
    const name = `${FOLDER}/${path}`;
    if (path.endsWith('/')) entries.push({ name, mode });
    else if (stats.isSymbolicLink()) entries.push({ name, data: Buffer.from(readlink(full)), mode, link: true });
    else entries.push({ name, data: readFileSync(full), mode });
  }
  for (const file of RELEASE_FILES) {
    entries.push({ name: `${FOLDER}/${file}`, data: readFileSync(join(releaseDir, file)), mode: 0o644 });
  }
  return entries;
}

/** True if dir's checkout has no changes; throws if dir is not in a git checkout. */
function gitClean(dir) {
  return execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8', stdio: 'pipe' }).trim() === '';
}

/** Runs `tinyjs build` in dir; true if it succeeded. tinyjs is a .cmd file on Windows. */
function build(tinyjs, dir) {
  const shell = /\.(cmd|bat)$/i.test(tinyjs);
  const result = shell
    ? spawnSync(`"${tinyjs}" build`, { cwd: dir, stdio: 'inherit', shell: true })
    : spawnSync(tinyjs, ['build'], { cwd: dir, stdio: 'inherit' });
  return result.status === 0;
}

/**
 * What in Prysmix's own tinyjs patch (patches/tinyjs) a built runtime must hold, on Windows:
 * the bridge's portable data folder, the launcher's WebView2 recovery, both sides of giving a
 * folder grant back, a log file that stays in the data folder, the page's picture in memory, and
 * the backend's own storage in the data folder.
 */
export const PATCH_MARKERS = [
  { file: join('runtime', 'bridge.js'), text: 'windowsPortableDir' },
  { file: join('native', 'launcher-win.exe'), text: 'recreating the webviews' },
  { file: join('runtime', 'bridge.js'), text: 'FREVOKE' },
  { file: join('native', 'launcher-win.exe'), text: 'FREVOKE' },
  { file: join('runtime', 'log.js'), text: 'builtPortableDir' },
  { file: join('runtime', 'bridge.js'), text: 'snapshotData' },
  { file: 'cli.js', text: 'devPortable' },
];

/**
 * Why the tinyjs at `tinyjs` can't build a Windows release, or null if it can: a stock tinyjs
 * (from the PATH, or a release unpacked without the patch) writes under AppData\Roaming and
 * doesn't recover WebView2, so it must never be packaged.
 */
export function patchedRuntimeProblem(tinyjs, os) {
  if (os !== 'windows') return null;
  const dir = dirname(tinyjs);
  for (const { file, text } of PATCH_MARKERS) {
    let bytes;
    try {
      bytes = readFileSync(join(dir, file));
    } catch {
      return `${join(dir, file)} is missing: a Windows release needs tinyjs built with patches/tinyjs (patches/tinyjs/README.md).`;
    }
    if (!bytes.includes(text)) {
      return `${join(dir, file)} is stock tinyjs, or without all of Prysmix's patch: build it with patches/tinyjs (patches/tinyjs/README.md) before packaging for Windows.`;
    }
  }
  return null;
}

/** Builds the zip and resolves with the exit code. Everything it touches can be replaced for tests. */
export function main({
  base = root,
  platform = process.platform,
  arch = process.arch,
  tinyjs = tinyjsCommand(base),
  checkRuntime = patchedRuntimeProblem,
  isClean = gitClean,
  commitOf = headOf,
  runBuild = build,
  archive = archiveSource,
  log = console.log,
  fail = console.error,
} = {}) {
  const os = platformOf(platform, arch);
  if (!os) {
    fail(`There is no Prysmix release for ${platform} ${arch}: zips are for Windows on x64, Linux on x64 and macOS on arm64.`);
    return 1;
  }
  const pkg = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'));
  const config = JSON.parse(readFileSync(join(base, 'tinyjs.json'), 'utf8'));
  if (pkg.version !== config.version) {
    fail(`package.json is version ${pkg.version} but tinyjs.json is ${config.version}: make them equal.`);
    return 1;
  }
  if (!tinyjs) {
    fail(MISSING_TINYJS);
    return 1;
  }
  const problem = checkRuntime(tinyjs, os);
  if (problem) {
    fail(problem);
    return 1;
  }
  let clean;
  let commit;
  try {
    clean = isClean(base);
    commit = commitOf(base);
  } catch {
    fail(`${base} is not a git checkout (or git is missing): a release and its source zip are built from a git commit.`);
    return 1;
  }
  if (!clean) {
    fail('There are uncommitted changes. Commit or discard them first: a release is built from what is committed.');
    return 1;
  }
  // A profile in dist/data, from a run of the built app, is kept through the build and put back once
  // the zip's files have been read, so it is never in the zip.
  const { problem: dataProblem, restore } = setDataAside(base);
  if (dataProblem) {
    fail(dataProblem);
    return 1;
  }
  let entries = null;
  let left;
  try {
    if (runBuild(tinyjs, base)) entries = plan(join(base, 'dist'), join(base, 'release'), os, config.name, { title: config.title ?? config.name });
    else fail('tinyjs build failed.');
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  } finally {
    left = restore();
    if (left) fail(left);
  }
  if (!entries || left) return 1;
  const out = join(base, OUT_DIR);
  mkdirSync(out, { recursive: true });
  const file = join(out, zipName(pkg.version, os, arch));
  writeFileSync(file, zip(entries));
  const names = list(readFileSync(file)).map((e) => e.name);
  log(`${file}: ${String(names.length)} entries, ${String(statSync(file).size)} bytes`);
  const source = join(out, sourceZipName(pkg.version));
  // One left from an earlier run must not pass for this one if the check fails.
  rmSync(source, { force: true });
  try {
    archive(base, source, pkg.version);
  } catch (err) {
    fail(`No source zip was written: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  log(`${source}: ${String(statSync(source).size)} bytes`);
  // What was checked out when the build began is what it was made from only if that is still so.
  if (commitOf(base) !== commit) {
    fail('Another commit was checked out while this one was built. Build it again.');
    return 1;
  }
  const files = Object.fromEntries([file, source].map((path) => [basename(path), sha256(readFileSync(path))]));
  writeFileSync(join(out, recordName(pkg.version, os, arch)), `${JSON.stringify({ commit, files }, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main();
}
