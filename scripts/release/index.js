// What the release workflow (.github/workflows/release.yml) checks before it builds, and before it
// changes the release:
//   node scripts/release/index.js check <tag>          the tag is the version in package.json and tinyjs.json
//   node scripts/release/index.js upload <tag> <dir>   <dir> holds every zip of that version, each whole, with what a
//                                                      build leaves in it, and made from the commit checked out here,
//                                                      which the tag still names; then all of them go to the release at once
// So a release never gets a zip of another version or commit, or some platforms' new zips beside others' old ones.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FOLDER, headOf, recordName, RELEASE_FILES, requiredBuildFiles, sha256, sourceZipName, zipName } from '../package/index.js';
import { unpack } from '../package/zip.js';
import { gitRunner } from '../publish/clean.js';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** The platforms a release is built for. */
const PLATFORMS = [['windows', 'x64'], ['linux', 'x64'], ['macos', 'arm64']];

/** The zips of a release, as npm run package names them. */
export function assetNames(version) {
  return [...PLATFORMS.map(([os, arch]) => zipName(version, os, arch)), sourceZipName(version)];
}

/** The records of the builds that made them, which aren't uploaded. */
export function recordNames(version) {
  return PLATFORMS.map(([os, arch]) => recordName(version, os, arch));
}

const manifestOf = (base, file) => JSON.parse(readFileSync(join(base, file), 'utf8'));

/** Why `tag` isn't the release of what is checked out, or null if it is. */
function tagProblem(tag, base) {
  const [app, config] = ['package.json', 'tinyjs.json'].map((file) => manifestOf(base, file).version);
  if (app !== config) return `package.json is version ${app} but tinyjs.json is ${config}.`;
  return tag === `v${app}` ? null : `The tag is ${tag || 'missing'}, but what it holds is version ${app}, whose tag is v${app}.`;
}

/** What a platform's zip lacks of what its build leaves and what is put beside that. */
function platformProblems(entries, os, { name, title = name }) {
  const byName = new Map(entries.map((entry) => [entry.name.toLowerCase(), entry]));
  const find = (path) => byName.get(`${FOLDER}/${path}`.toLowerCase());
  const problems = [];
  const programs = [];
  for (const path of requiredBuildFiles(os, name, title)) {
    if (!path.endsWith('/')) {
      programs.push(path);
      continue;
    }
    // A macOS app: a folder that is one by its Info.plist, with the program in it.
    if (!find(`${path}Contents/Info.plist`)?.size) problems.push(`has no ${path}Contents/Info.plist`);
    const inside = `${FOLDER}/${path}Contents/MacOS/`.toLowerCase();
    if (!entries.some((entry) => entry.type === 'file' && entry.size && entry.mode & 0o111 && entry.name.toLowerCase().startsWith(inside))) problems.push(`has no program in ${path}Contents/MacOS`);
  }
  for (const path of [...programs, ...RELEASE_FILES]) if (!find(path)?.size) problems.push(`has no ${path}`);
  // Windows has no permission to run a file. An icon and the app's script aren't run.
  if (os !== 'windows') for (const path of programs) if (!/\.(png|js)$/.test(path) && find(path)?.size && !(find(path).mode & 0o111)) problems.push(`has a ${path} that can't be run`);
  if (entries.some((entry) => entry.name.toLowerCase().startsWith(`${FOLDER}/data/`.toLowerCase()))) problems.push('has a data folder, which is of whoever ran it');
  return problems;
}

/** What the source zip lacks of the commit's files, or has that isn't one. */
function sourceProblems(entries, version, files) {
  const prefix = `${sourceZipName(version).slice(0, -'.zip'.length)}/`;
  const there = new Set(entries.filter((entry) => entry.type !== 'dir').map((entry) => entry.name));
  const wanted = new Set(files.map((path) => `${prefix}${path}`));
  const missing = [...wanted].filter((name) => !there.has(name));
  const extra = [...there].filter((name) => !wanted.has(name));
  const some = (names) => `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${String(names.length - 3)} more` : ''}`;
  return [...(missing.length ? [`has no ${some(missing)}`] : []), ...(extra.length ? [`has ${some(extra)}, which the commit hasn't`] : [])];
}

/** What is wrong with the zips in `dir` for a release of `version` made from `commit`, whose files are `files`: one line each. */
function assetProblems(dir, version, { config, commit, files }) {
  const there = readdirSync(dir);
  const wanted = [...assetNames(version), ...recordNames(version)];
  const problems = there.filter((name) => !wanted.includes(name)).map((name) => `${name} is not part of the release.`);
  problems.push(...wanted.filter((name) => !there.includes(name)).map((name) => `${name} is missing.`));

  /** The checksum each zip had when it was built. */
  const built = new Map();
  for (const name of recordNames(version).filter((each) => there.includes(each))) {
    try {
      const record = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (record.commit !== commit) problems.push(`${name} is of commit ${String(record.commit)}, not ${commit}.`);
      // Each platform's build makes the source zip too: the one kept is the one with its own record.
      for (const [file, sum] of Object.entries(record.files)) built.set(file, [...(built.get(file) ?? []), sum]);
    } catch {
      problems.push(`${name} is not a build's record.`);
    }
  }
  for (const name of assetNames(version).filter((each) => there.includes(each))) {
    const bytes = readFileSync(join(dir, name));
    if (!built.get(name)?.includes(sha256(bytes))) problems.push(`${name} is not what a build made.`);
    let entries;
    try {
      entries = unpack(bytes);
    } catch (err) {
      problems.push(`${name} is not a whole zip${err instanceof Error && err.message.endsWith('is damaged') ? `: ${err.message}` : ''}.`);
      continue;
    }
    const platform = PLATFORMS.find(([os, arch]) => zipName(version, os, arch) === name);
    problems.push(...(platform ? platformProblems(entries, platform[0], config) : sourceProblems(entries, version, files)).map((problem) => `${name} ${problem}.`));
  }
  return problems;
}

/** The files of the commit checked out in `base`. */
function committedFiles(base) {
  return gitRunner(base)(['ls-tree', '-r', '-z', '--name-only', 'HEAD']).toString('utf8').split('\0').filter(Boolean);
}

/** The commit a tag names on GitHub now, whatever it named when the run began. */
function commitOnGitHub(tag) {
  return execFileSync('gh', ['api', `repos/${process.env.GITHUB_REPOSITORY ?? ''}/commits/tags/${tag}`, '--jq', '.sha'], { encoding: 'utf8' }).trim();
}

/** Puts the files on the tag's release, in place of any there with their names. */
function uploadToGitHub(tag, files) {
  execFileSync('gh', ['release', 'upload', tag, ...files, '--clobber', '--repo', process.env.GITHUB_REPOSITORY ?? ''], { stdio: 'inherit' });
}

/** Runs `check` or `upload` and returns the exit code. The checkout, GitHub and the upload can be replaced for tests. */
export function main({
  base = root, args = process.argv.slice(2), upload = uploadToGitHub, commitOf = headOf, filesOf = committedFiles, tagCommit = commitOnGitHub,
  log = console.log, fail = console.error,
} = {}) {
  const [mode, tag = '', dir] = args;
  if (mode !== 'check' && !(mode === 'upload' && dir)) {
    fail('usage: node scripts/release/index.js check <tag> | upload <tag> <dir>');
    return 2;
  }
  const wrongTag = tagProblem(tag, base);
  if (wrongTag) {
    fail(wrongTag);
    return 1;
  }
  if (mode === 'check') {
    log(`${tag} is the version checked out.`);
    return 0;
  }
  const version = tag.slice(1);
  const commit = commitOf(base);
  const problems = assetProblems(dir, version, { config: manifestOf(base, 'tinyjs.json'), commit, files: filesOf(base) });
  // Last, so that as little time as can be passes before the upload.
  const named = tagCommit(tag);
  if (named !== commit) problems.push(`${tag} is commit ${named} now, not ${commit}, which these were made from.`);
  if (problems.length) {
    fail(`Nothing was uploaded:\n${problems.map((p) => `  ${p}`).join('\n')}`);
    return 1;
  }
  upload(tag, assetNames(version).map((name) => join(dir, name)));
  log(`Uploaded ${assetNames(version).join(', ')} to ${tag}.`);
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main();
}
