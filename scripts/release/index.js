// What the release workflow (.github/workflows/release.yml) checks before it builds, and before it
// changes the release:
//   node scripts/release/index.js check <tag>          the tag is the version in package.json and tinyjs.json
//   node scripts/release/index.js upload <tag> <dir>   <dir> holds every zip of that version, each whole, and
//                                                      nothing else; then all of them go to the release at once
// So a release never gets a zip of another version, or some platforms' new zips beside others' old ones.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sourceZipName, zipName } from '../package/index.js';
import { list } from '../package/zip.js';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** The zips of a release, as npm run package names them. */
export function assetNames(version) {
  return [zipName(version, 'windows', 'x64'), zipName(version, 'linux', 'x64'), zipName(version, 'macos', 'arm64'), sourceZipName(version)];
}

/** Why `tag` isn't the release of what is checked out, or null if it is. */
function tagProblem(tag, base) {
  const [app, config] = ['package.json', 'tinyjs.json'].map((file) => JSON.parse(readFileSync(join(base, file), 'utf8')).version);
  if (app !== config) return `package.json is version ${app} but tinyjs.json is ${config}.`;
  return tag === `v${app}` ? null : `The tag is ${tag || 'missing'}, but what it holds is version ${app}, whose tag is v${app}.`;
}

/** What is wrong with the zips in `dir` for a release of `version`: one line each. */
function assetProblems(dir, version) {
  const wanted = assetNames(version);
  const there = readdirSync(dir);
  const problems = there.filter((name) => !wanted.includes(name)).map((name) => `${name} is not part of the release.`);
  for (const name of wanted) {
    if (!there.includes(name)) {
      problems.push(`${name} is missing.`);
      continue;
    }
    // Every zip has the licence in its one folder: the last thing the platform zips are given, and in the source.
    const licence = name === sourceZipName(version) ? `${name.slice(0, -'.zip'.length)}/LICENSE` : 'Prysmix/LICENSE.txt';
    let names;
    try {
      names = list(readFileSync(join(dir, name))).map((entry) => entry.name);
    } catch {
      problems.push(`${name} is not a whole zip.`);
      continue;
    }
    if (!names.includes(licence)) problems.push(`${name} has no ${licence}.`);
  }
  return problems;
}

/** Puts the files on the tag's release, in place of any there with their names. */
function uploadToGitHub(tag, files) {
  execFileSync('gh', ['release', 'upload', tag, ...files, '--clobber', '--repo', process.env.GITHUB_REPOSITORY ?? ''], { stdio: 'inherit' });
}

/** Runs `check` or `upload` and returns the exit code. The checkout and the upload can be replaced for tests. */
export function main({ base = root, args = process.argv.slice(2), upload = uploadToGitHub, log = console.log, fail = console.error } = {}) {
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
  const problems = assetProblems(dir, version);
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
