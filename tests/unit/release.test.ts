import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
// @ts-expect-error: a plain Node script with no type declarations
import { sha256 } from '../../scripts/package/index.js';
// @ts-expect-error: a plain Node script with no type declarations
import { zip } from '../../scripts/package/zip.js';
// @ts-expect-error: a plain Node script with no type declarations
import { assetNames, main, recordNames } from '../../scripts/release/index.js';

const run = main as (options: Record<string, unknown>) => number;
const names = assetNames as (version: string) => string[];
const records = recordNames as (version: string) => string[];
interface Entry { name: string; data?: Buffer; mode: number }
const pack = zip as (entries: Entry[]) => Buffer;
const sum = sha256 as (data: Buffer) => string;

const COMMIT = 'c0ffee';
/** The files of the commit. */
const SOURCE = ['LICENSE', 'package.json', 'src/app.ts'];
const file = (name: string, mode = 0o644, data = `what ${name} holds`): Entry => ({ name, data: Buffer.from(data), mode });
const NOTES = ['README.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt'].map((name) => file(`Prysmix/${name}`));
/** The least each zip of a release has in it. */
const CONTENTS: Record<string, (version: string) => Entry[]> = {
  windows: () => [file('Prysmix/prysmix.exe'), file('Prysmix/launcher.exe'), file('Prysmix/app-files/entry.js'), ...NOTES],
  linux: () => [file('Prysmix/prysmix', 0o755), file('Prysmix/launcher', 0o755), file('Prysmix/icon.png'), file('Prysmix/app-files/entry.js'), ...NOTES],
  macos: () => [{ name: 'Prysmix/Prysmix.app/', mode: 0o755 }, file('Prysmix/Prysmix.app/Contents/Info.plist'), file('Prysmix/Prysmix.app/Contents/MacOS/prysmix', 0o755), ...NOTES],
  source: (version) => SOURCE.map((name) => file(`Prysmix-${version}-source/${name}`)),
};
const platformOf = (name: string): string => /windows|linux|macos|source/.exec(name)?.[0] ?? '';

/** Writes one zip, and its build's record as if that is what the build made. */
function put(dir: string, name: string, bytes: Buffer, commit = COMMIT): void {
  writeFileSync(join(dir, name), bytes);
  // The source zip is in the Linux build's record.
  const record = records(/\d+\.\d+\.\d+/.exec(name)?.[0] ?? '').find((each) => each.includes(platformOf(name) === 'source' ? 'linux' : platformOf(name))) ?? '';
  let files: Record<string, string> = {};
  try { ({ files } = JSON.parse(readFileSync(join(dir, record), 'utf8')) as { files: Record<string, string> }); } catch { /* The first of them. */ }
  writeFileSync(join(dir, record), JSON.stringify({ commit, files: { ...files, [name]: sum(bytes) } }));
}

/** A checkout at `version`, and a folder of downloaded assets, each as a build job leaves it. */
function staged(version = '2.0.0', config = version): { base: string; dir: string } {
  const base = mkdtempSync(join(tmpdir(), 'prysmix-release-'));
  onTestFinished(() => { rmSync(base, { recursive: true, force: true }); });
  writeFileSync(join(base, 'package.json'), JSON.stringify({ version }));
  writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', title: 'Prysmix', version: config }));
  const dir = join(base, 'assets');
  mkdirSync(dir);
  for (const name of names(version)) put(dir, name, pack(CONTENTS[platformOf(name)]?.(version) ?? []));
  return { base, dir };
}

/** Runs the script with uploads recorded instead of made, and the tag on `tagged`. */
function release(base: string, args: string[], tagged = COMMIT) {
  const uploads: { tag: string; files: string[] }[] = [];
  const errors: string[] = [];
  const code = run({
    base, args, commitOf: () => COMMIT, filesOf: () => SOURCE, tagCommit: () => tagged,
    log: () => undefined, fail: (m: string) => errors.push(m), upload: (tag: string, files: string[]) => { uploads.push({ tag, files }); },
  });
  return { code, uploads, errors: errors.join('\n') };
}

describe('the release check', () => {
  it("takes the tag of the version both manifests have, and no other", () => {
    const { base } = staged();
    expect(release(base, ['check', 'v2.0.0']).code).toBe(0);
    for (const tag of ['v2.0.1', '2.0.0', 'v2.0.0-rc', '']) expect(release(base, ['check', tag]).code, tag).toBe(1);
    expect(release(base, ['check', 'v2.0.1']).errors).toContain('2.0.0');
    expect(release(staged('2.0.0', '1.9.0').base, ['check', 'v2.0.0']).code).toBe(1);
  });
});

describe('the release upload', () => {
  it('uploads the whole set together', () => {
    const { base, dir } = staged();
    const { code, uploads } = release(base, ['upload', 'v2.0.0', dir]);
    expect(code).toBe(0);
    expect(uploads).toEqual([{ tag: 'v2.0.0', files: names('2.0.0').map((name) => join(dir, name)) }]);
    expect(names('2.0.0')).toEqual(['Prysmix-2.0.0-windows-x64.zip', 'Prysmix-2.0.0-linux-x64.zip', 'Prysmix-2.0.0-macos-arm64.zip', 'Prysmix-2.0.0-source.zip']);
  });

  /** One zip's entries without, or with others in place of, some of them. */
  const without = (platform: string, ...parts: string[]): Entry[] => (CONTENTS[platform]?.('2.0.0') ?? []).filter(({ name }) => !parts.some((part) => name.includes(part)));
  const WINDOWS = 'Prysmix-2.0.0-windows-x64.zip';
  const LINUX = 'Prysmix-2.0.0-linux-x64.zip';
  const MACOS = 'Prysmix-2.0.0-macos-arm64.zip';
  const SOURCE_ZIP = 'Prysmix-2.0.0-source.zip';

  it.each<[said: string, spoil: (dir: string) => void, tag?: string]>([
    // The set.
    ['macos-arm64.zip is missing', (dir) => { rmSync(join(dir, MACOS)); }],
    ['stray.zip is not part', (dir) => { writeFileSync(join(dir, 'stray.zip'), 'x'); }],
    ['The tag is v2.0.1', () => undefined, 'v2.0.1'],
    // A zip that is none, has nothing in it, or has a part that is damaged behind a list that isn't.
    ['windows-x64.zip is not a whole zip', (dir) => { put(dir, WINDOWS, Buffer.from('not a zip')); }],
    ['linux-x64.zip has no prysmix', (dir) => { put(dir, LINUX, pack([])); }],
    ['prysmix.exe is damaged', (dir) => {
      const bytes = readFileSync(join(dir, WINDOWS));
      bytes.writeUInt8(bytes.readUInt8(60) ^ 0xff, 60);
      put(dir, WINDOWS, bytes);
    }],
    // What a build leaves, and what is put beside it.
    ['windows-x64.zip has no prysmix.exe', (dir) => { put(dir, WINDOWS, pack(without('windows', '.exe'))); }],
    ['windows-x64.zip has no launcher.exe', (dir) => { put(dir, WINDOWS, pack([...without('windows', 'launcher.exe'), file('Prysmix/launcher.exe', 0o644, '')])); }],
    ['windows-x64.zip has a data folder', (dir) => { put(dir, WINDOWS, pack([...without('windows'), file('Prysmix/data/store.json')])); }],
    ['linux-x64.zip has a launcher that can\'t be run', (dir) => { put(dir, LINUX, pack([...without('linux', 'launcher'), file('Prysmix/launcher')])); }],
    ['linux-x64.zip has no THIRD_PARTY_LICENSES.txt', (dir) => { put(dir, LINUX, pack(without('linux', 'THIRD'))); }],
    ['macos-arm64.zip has no program in Prysmix.app/Contents/MacOS', (dir) => { put(dir, MACOS, pack(without('macos', 'MacOS'))); }],
    ['macos-arm64.zip has no Prysmix.app/Contents/Info.plist', (dir) => { put(dir, MACOS, pack(without('macos', 'Info.plist'))); }],
    ['source.zip has no Prysmix-2.0.0-source/src/app.ts', (dir) => { put(dir, SOURCE_ZIP, pack(without('source', 'app.ts'))); }],
    ['source.zip has Prysmix-2.0.0-source/notes.txt, which the commit hasn\'t', (dir) => { put(dir, SOURCE_ZIP, pack([...without('source'), file('Prysmix-2.0.0-source/notes.txt')])); }],
    // Where it came from.
    ['windows-x64.zip is not what a build made', (dir) => { writeFileSync(join(dir, WINDOWS), pack([...without('windows'), file('Prysmix/more.txt')])); }],
    ['macos-arm64.build.json is of commit beef', (dir) => { put(dir, MACOS, readFileSync(join(dir, MACOS)), 'beef'); }],
    ['linux-x64.build.json is missing', (dir) => { rmSync(join(dir, 'Prysmix-2.0.0-linux-x64.build.json')); }],
    ['linux-x64.build.json is not a build\'s record', (dir) => { writeFileSync(join(dir, 'Prysmix-2.0.0-linux-x64.build.json'), '{'); }],
  ])('uploads nothing when %s', (said, spoil, tag = 'v2.0.0') => {
    const { base, dir } = staged();
    spoil(dir);
    const { code, uploads, errors } = release(base, ['upload', tag, dir]);
    expect(code).toBe(1);
    expect(uploads).toEqual([]);
    expect(errors).toContain(said);
  });

  it('uploads nothing if the zips hold only a licence', () => {
    const { base, dir } = staged();
    for (const name of names('2.0.0')) put(dir, name, pack([file(platformOf(name) === 'source' ? `${name.slice(0, -4)}/LICENSE` : 'Prysmix/LICENSE.txt')]));
    const { code, uploads, errors } = release(base, ['upload', 'v2.0.0', dir]);
    expect([code, uploads]).toEqual([1, []]);
    for (const name of names('2.0.0')) expect(errors).toContain(`${name} has no `);
  });

  it('uploads nothing if the tag was moved while they were built', () => {
    const { base, dir } = staged();
    const { code, uploads, errors } = release(base, ['upload', 'v2.0.0', dir], 'beef');
    expect([code, uploads]).toEqual([1, []]);
    expect(errors).toContain('v2.0.0 is commit beef now');
  });
});

describe('the release workflow', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8').replace(/\r\n/g, '\n');
  /** Each job's text, by its name. */
  const jobs = new Map([...workflow.slice(workflow.indexOf('\njobs:\n')).matchAll(/\n {2}(\w+):\n([\s\S]*?)(?=\n {2}\w+:\n|$)/g)].map((m) => [m[1], m[2] ?? '']));

  it('builds and uploads from the commit that was checked, whatever the tag names by then', () => {
    expect(workflow.match(/refs\/tags\//g)).toHaveLength(1);
    expect(jobs.get('check')).toMatch(/ref: refs\/tags\/\$\{\{ env\.TAG \}\}/);
    expect(jobs.get('check')).toContain('commit: ${{ steps.commit.outputs.commit }}');
    expect(jobs.get('check')).toMatch(/id: commit\n +run: echo "commit=\$\(git rev-parse HEAD\)" >> "\$GITHUB_OUTPUT"/);
    for (const job of ['package', 'publish']) expect(jobs.get(job)?.match(/ref: .*/g), job).toEqual(['ref: ${{ needs.check.outputs.commit }}']);
    // Each platform's record goes with its zip.
    expect(jobs.get('package')).toContain('release-out/Prysmix-*-${{ matrix.zip_os }}-${{ matrix.arch }}.build.json');
  });

  it('uploads from one job alone, once the tag, the checks and every platform have passed', () => {
    expect([...jobs.keys()]).toEqual(['check', 'package', 'publish']);
    expect(jobs.get('check')).toContain('node scripts/release/index.js check "$TAG"');
    for (const command of ['npm run typecheck', 'npm run lint', 'npm test']) expect(jobs.get('check')).toContain(`run: ${command}`);
    expect(jobs.get('package')).toMatch(/^ {4}needs: check$/m);
    expect(jobs.get('publish')).toMatch(/^ {4}needs: \[check, package\]$/m);
    expect(jobs.get('publish')).toContain('node scripts/release/index.js upload "$TAG" "$RUNNER_TEMP/zips"');
    // Downloaded outside the checkout: the upload refuses a folder with anything else in it.
    expect(jobs.get('publish')).toContain('path: ${{ runner.temp }}/zips');
    expect(workflow).not.toContain('gh release upload');
    // Only that job may write to the repository.
    expect(workflow.match(/contents: write/g)).toHaveLength(1);
    expect(jobs.get('publish')).toContain('contents: write');
    // The workflow is wrong if a failed platform doesn't stop it.
    expect(workflow).not.toMatch(/continue-on-error|always\(\)/);
  });
});
