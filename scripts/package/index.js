// npm run package: builds the release zip for the platform this runs on.
//   Windows: release-out/Prysmix-<version>-windows-x64.zip
//   Linux:   release-out/Prysmix-<version>-linux-x64.zip
// It runs `tinyjs build` (tinyjs builds only for the OS it runs on, so each zip is built on its own
// OS) and zips dist/ with release/README.txt, LICENSE.txt and THIRD_PARTY_LICENSES.txt into a
// Prysmix folder, as spec/requirements/packaging describes. It also writes
// release-out/Prysmix-<version>-source.zip, the GPLv3 source, with `git archive` of HEAD.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MISSING_TINYJS, tinyjsCommand } from '../tinyjs.js';
import { list, zip } from './zip.js';

const root = fileURLToPath(new URL('../..', import.meta.url));

export const FOLDER = 'Prysmix';
export const RELEASE_FILES = ['README.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt'];
export const OUT_DIR = 'release-out';

/** The zip's platform word, or null for an OS or CPU there is no release for. */
export function platformOf(platform, arch) {
  if (arch !== 'x64') return null;
  return { win32: 'windows', linux: 'linux' }[platform] ?? null;
}

export function zipName(version, os) {
  return `${FOLDER}-${version}-${os}-x64.zip`;
}

/** The GPLv3 Corresponding Source zip shipped next to the platform zips. */
export function sourceZipName(version) {
  return `${FOLDER}-${version}-source.zip`;
}

/**
 * Writes the source zip to `file` with `git archive` of the committed HEAD in dir, so it holds exactly
 * what the build was made from (never uncommitted or git-ignored files), under a
 * Prysmix-<version>-source/ folder.
 */
export function archiveSource(dir, file, version, exec = execFileSync) {
  const prefix = `${sourceZipName(version).replace(/\.zip$/, '')}/`;
  exec('git', ['archive', '--format=zip', `--prefix=${prefix}`, '-o', file, 'HEAD'], { cwd: dir, stdio: 'inherit' });
}

/** What `tinyjs build` must have left at the top of dist/ for this platform, case-insensitively. */
export function requiredBuildFiles(os, appName) {
  return os === 'windows' ? [`${appName}.exe`, 'launcher.exe'] : [appName, 'launcher', 'icon.png'];
}

/** The files and folders under `dir`, as relative paths with "/" (folders end in "/"), sorted. */
function walk(dir, prefix = '') {
  const found = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(`${prefix}${name}/`, ...walk(path, `${prefix}${name}/`));
    else found.push(`${prefix}${name}`);
  }
  return found;
}

/**
 * The zip's entries: the Prysmix folder, everything the build made, and the release files.
 * Throws if the build lacks a required file or already holds a file of a release file's name.
 */
export function plan(buildDir, releaseDir, os, appName) {
  const built = walk(buildDir);
  const present = new Set(built.map((p) => p.toLowerCase()));
  const missing = requiredBuildFiles(os, appName).filter((f) => !present.has(f.toLowerCase()));
  if (missing.length) throw new Error(`tinyjs build left no ${missing.join(', ')} in ${buildDir}`);
  const clash = RELEASE_FILES.filter((f) => present.has(f.toLowerCase()));
  if (clash.length) throw new Error(`the build output already has ${clash.join(', ')}`);

  const entries = [{ name: `${FOLDER}/`, mode: 0o755 }];
  for (const path of built) {
    const full = join(buildDir, path);
    const mode = statSync(full).mode & 0o777;
    entries.push(path.endsWith('/')
      ? { name: `${FOLDER}/${path}`, mode }
      : { name: `${FOLDER}/${path}`, data: readFileSync(full), mode });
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

/** Builds the zip and resolves with the exit code. Everything it touches can be replaced for tests. */
export function main({
  base = root,
  platform = process.platform,
  arch = process.arch,
  tinyjs = tinyjsCommand(base),
  isClean = gitClean,
  runBuild = build,
  archive = archiveSource,
  log = console.log,
  fail = console.error,
} = {}) {
  const os = platformOf(platform, arch);
  if (!os) {
    fail(`There is no Prysmix release for ${platform} ${arch}: zips are for Windows and Linux on x64.`);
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
  let clean;
  try {
    clean = isClean(base);
  } catch {
    fail(`${base} is not a git checkout (or git is missing): a release and its source zip are built from a git commit.`);
    return 1;
  }
  if (!clean) {
    fail('There are uncommitted changes. Commit or discard them first: a release is built from what is committed.');
    return 1;
  }
  if (!runBuild(tinyjs, base)) {
    fail('tinyjs build failed.');
    return 1;
  }
  let entries;
  try {
    entries = plan(join(base, 'dist'), join(base, 'release'), os, config.name);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
    return 1;
  }
  const out = join(base, OUT_DIR);
  mkdirSync(out, { recursive: true });
  const file = join(out, zipName(pkg.version, os));
  writeFileSync(file, zip(entries));
  const names = list(readFileSync(file)).map((e) => e.name);
  log(`${file}: ${String(names.length)} entries, ${String(statSync(file).size)} bytes`);
  const source = join(out, sourceZipName(pkg.version));
  try {
    archive(base, source, pkg.version);
  } catch (err) {
    fail(`git archive failed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  }
  log(`${source}: ${String(statSync(source).size)} bytes`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main();
}
