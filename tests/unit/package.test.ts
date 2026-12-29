import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, type Stats, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: plain Node scripts with no type declarations
import { archiveSource, main, patchedRuntimeProblem, plan, platformOf, requiredBuildFiles, sourceZipName, zipName } from '../../scripts/package/index.js';
// @ts-expect-error: plain Node scripts with no type declarations
import { list, zip } from '../../scripts/package/zip.js';

interface Entry { name: string; data?: Buffer; mode: number; link?: boolean }
interface Listed { name: string; type: string; mode: number; size: number }
interface PlanOptions { title?: string; lstat?: (path: string) => Stats; readlink?: (path: string) => string }
type Plan = (buildDir: string, releaseDir: string, os: string, appName: string, options?: PlanOptions) => Entry[];
type Main = (options: Record<string, unknown>) => number;
const planZip = plan as Plan;
const run = main as Main;
const names = (entries: Entry[]) => entries.map((e) => e.name);
const zipOf = zip as (entries: Entry[]) => Buffer;
const listZip = list as (buffer: Buffer) => Listed[];
const zipFile = zipName as (version: string, os: string, arch: string) => string;
const sourceZip = sourceZipName as (version: string) => string;
const archive = archiveSource as (dir: string, file: string, version: string, machine?: { homedir: string; username: string }) => void;
const platform = platformOf as (platform: string, arch: string) => string | null;
const buildFiles = requiredBuildFiles as (os: string, appName: string, title?: string) => string[];

const readJson = (path: string) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')) as { version: string };

describe('release versions', () => {
  it('keeps package.json and tinyjs.json at the same version, 1.12.0', () => {
    expect(readJson('package.json').version).toBe(readJson('tinyjs.json').version);
    expect(readJson('package.json').version).toBe('1.12.0');
  });

  it('has the same version in package-lock.json, and in the README that ships', () => {
    const { version } = readJson('package.json');
    const lock = readJson('package-lock.json') as { version: string; packages: Record<string, { version: string }> };
    expect(lock.version).toBe(version);
    expect(lock.packages['']?.version).toBe(version);
    const readme = readFileSync(new URL('../../release/README.txt', import.meta.url), 'utf8');
    expect(readme).toContain(`Version ${version}.`);
    expect(readme).toContain(`Prysmix-${version}-source.zip`);
  });
});

describe('zip names', () => {
  it('names the zip by version, platform and CPU', () => {
    expect(zipFile('1.0.0', 'windows', 'x64')).toBe('Prysmix-1.0.0-windows-x64.zip');
    expect(zipFile('1.0.0', 'linux', 'x64')).toBe('Prysmix-1.0.0-linux-x64.zip');
    expect(zipFile('1.0.0', 'macos', 'arm64')).toBe('Prysmix-1.0.0-macos-arm64.zip');
    expect(sourceZip('1.0.0')).toBe('Prysmix-1.0.0-source.zip');
  });

  it('releases Windows and Linux on x64 and macOS on arm64, and nothing else', () => {
    expect(platform('win32', 'x64')).toBe('windows');
    expect(platform('linux', 'x64')).toBe('linux');
    expect(platform('darwin', 'arm64')).toBe('macos');
    const refused: [string, string][] = [['darwin', 'x64'], ['linux', 'arm64'], ['win32', 'arm64'], ['freebsd', 'x64']];
    for (const [os, cpu] of refused) {
      expect(platform(os, cpu), `${os} ${cpu}`).toBeNull();
    }
  });

  it('expects the exe, launcher and app files on Windows, those and an icon on Linux, the <title>.app on macOS', () => {
    expect(buildFiles('windows', 'prysmix', 'Prysmix')).toEqual(['prysmix.exe', 'launcher.exe', 'app-files/entry.js']);
    expect(buildFiles('linux', 'prysmix', 'Prysmix')).toEqual(['prysmix', 'launcher', 'icon.png', 'app-files/entry.js']);
    expect(buildFiles('macos', 'prysmix', 'Prysmix Viewer')).toEqual(['Prysmix Viewer.app/']);
  });
});

describe('zip files', () => {
  it('round-trips names, types, sizes and permissions', () => {
    const data = Buffer.from('hello hello hello hello');
    const out = listZip(zipOf([
      { name: 'a/', mode: 0o755 },
      { name: 'a/run', data, mode: 0o755 },
      { name: 'a/Current', data: Buffer.from('A'), mode: 0o755, link: true },
      { name: 'ü.txt', data: Buffer.alloc(0), mode: 0o644 },
    ]));
    expect(out).toEqual([
      { name: 'a/', type: 'dir', mode: 0o755, size: 0 },
      { name: 'a/run', type: 'file', mode: 0o755, size: data.length },
      { name: 'a/Current', type: 'link', mode: 0o755, size: 1 },
      { name: 'ü.txt', type: 'file', mode: 0o644, size: 0 },
    ]);
  });

  it('stores a symlink target uncompressed, so unzip recreates the link', () => {
    const target = Buffer.from('Versions/A/Resources/a-long-enough-target-target-target');
    const buffer = zipOf([{ name: 'Current', data: target, mode: 0o755, link: true }]);
    // The local header's method field (offset 8) is 0 (stored), and the target follows the header and name.
    expect(buffer.readUInt16LE(8)).toBe(0);
    expect(buffer.subarray(30 + 'Current'.length, 30 + 'Current'.length + target.length)).toEqual(target);
  });
});

describe('the release zip contents', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  /** A small fake base: a build folder for the platform and the three release files. */
  function fake(os: 'windows' | 'linux', extra: string[] = []): { build: string; release: string } {
    const base = mkdtempSync(join(tmpdir(), 'prysmix-package-'));
    made.push(base);
    const build = join(base, 'dist');
    const release = join(base, 'release');
    mkdirSync(join(build, 'resources', 'sub'), { recursive: true });
    mkdirSync(join(build, 'executables'));
    mkdirSync(join(build, 'app-files'));
    mkdirSync(release);
    const files = os === 'windows' ? ['prysmix.exe', 'launcher.exe'] : ['prysmix', 'launcher', 'icon.png'];
    for (const f of [...files, 'app-files/entry.js', 'resources/sub/data.bin', ...extra]) writeFileSync(join(build, f), f);
    for (const f of ['README.txt', 'LICENSE.txt', 'THIRD_PARTY_LICENSES.txt']) writeFileSync(join(release, f), f);
    return { build, release };
  }

  it('is the build output plus the three release files, all under Prysmix/ (Windows)', () => {
    const { build, release } = fake('windows');
    expect(names(planZip(build, release, 'windows', 'prysmix'))).toEqual([
      'Prysmix/',
      'Prysmix/app-files/',
      'Prysmix/app-files/entry.js',
      'Prysmix/executables/',
      'Prysmix/launcher.exe',
      'Prysmix/prysmix.exe',
      'Prysmix/resources/',
      'Prysmix/resources/sub/',
      'Prysmix/resources/sub/data.bin',
      'Prysmix/README.txt',
      'Prysmix/LICENSE.txt',
      'Prysmix/THIRD_PARTY_LICENSES.txt',
    ]);
  });

  it('leaves out the data folder a run of dist/prysmix.exe makes (Windows)', () => {
    const { build, release } = fake('windows');
    mkdirSync(join(build, 'data', 'WebView2'), { recursive: true });
    writeFileSync(join(build, 'data', 'store.json'), '{"recentFiles":["C:/x.png"]}');
    expect(names(planZip(build, release, 'windows', 'prysmix')).filter((n) => /data/i.test(n) && !n.includes('resources'))).toEqual([]);
  });

  it('holds the launcher and icon.png on Linux, and the written zip lists the same names', () => {
    const { build, release } = fake('linux');
    const entries = planZip(build, release, 'linux', 'prysmix');
    expect(names(entries)).toEqual(expect.arrayContaining(['Prysmix/prysmix', 'Prysmix/launcher', 'Prysmix/icon.png']));
    expect(listZip(zipOf(entries)).map((e) => e.name)).toEqual(names(entries));
  });

  it('fails when the build lacks the launcher, or already holds a release file', () => {
    const missing = fake('windows');
    rmSync(join(missing.build, 'launcher.exe'));
    expect(() => planZip(missing.build, missing.release, 'windows', 'prysmix')).toThrow(/launcher\.exe/);
    const bare = fake('windows');
    rmSync(join(bare.build, 'app-files'), { recursive: true });
    expect(() => planZip(bare.build, bare.release, 'windows', 'prysmix')).toThrow(/app-files\/entry\.js/);
    const clash = fake('windows', ['readme.TXT']);
    expect(() => planZip(clash.build, clash.release, 'windows', 'prysmix')).toThrow(/README\.txt/);
  });

  /**
   * A fake macOS base: dist/<title>.app with an executable, an Info.plist and a framework whose
   * Versions/Current is a symlink to A, the bare dist/prysmix binary beside it, and the release files.
   * There is no Mac here and Windows has no Unix modes or easy symlinks, so `Current` is a real folder
   * holding a file (what following the link would find), and the returned lstat and readlink report it
   * as a link to "A" and the executable as 0755.
   */
  function fakeMac(title: string): { base: string; build: string; release: string; options: PlanOptions } {
    const base = join(fake('linux').build, '..');
    const build = join(base, 'dist');
    rmSync(build, { recursive: true });
    const contents = join(build, `${title}.app`, 'Contents');
    const versions = join(contents, 'Frameworks', 'Kit.framework', 'Versions');
    mkdirSync(join(contents, 'MacOS'), { recursive: true });
    mkdirSync(join(versions, 'A'), { recursive: true });
    mkdirSync(join(versions, 'Current'));
    writeFileSync(join(contents, 'MacOS', 'prysmix'), 'macho');
    writeFileSync(join(contents, 'Info.plist'), 'plist');
    writeFileSync(join(versions, 'A', 'Kit'), 'kit');
    writeFileSync(join(versions, 'Current', 'Kit'), 'followed');
    writeFileSync(join(build, 'prysmix'), 'bare binary');
    const isLink = (path: string) => path.endsWith(join('Versions', 'Current'));
    const lstat = (path: string): Stats => {
      const real = lstatSync(path);
      if (isLink(path)) return Object.assign(real, { mode: 0o120755, isDirectory: () => false, isSymbolicLink: () => true });
      if (path.endsWith(join('MacOS', 'prysmix'))) return Object.assign(real, { mode: 0o100755 });
      return real;
    };
    const readlink = (path: string) => { if (!isLink(path)) throw new Error(`not a link: ${path}`); return 'A'; };
    return { base, build, release: join(base, 'release'), options: { title, lstat, readlink } };
  }

  it('on macOS zips only the .app, keeping the executable 0755 and the symlink as a link', () => {
    const { build, release, options } = fakeMac('Prysmix');
    const entries = planZip(build, release, 'macos', 'prysmix', options);
    const app = 'Prysmix/Prysmix.app/Contents';
    expect(names(entries)).toEqual([
      'Prysmix/',
      'Prysmix/Prysmix.app/',
      `${app}/`,
      `${app}/Frameworks/`,
      `${app}/Frameworks/Kit.framework/`,
      `${app}/Frameworks/Kit.framework/Versions/`,
      `${app}/Frameworks/Kit.framework/Versions/A/`,
      `${app}/Frameworks/Kit.framework/Versions/A/Kit`,
      `${app}/Frameworks/Kit.framework/Versions/Current`,
      `${app}/Info.plist`,
      `${app}/MacOS/`,
      `${app}/MacOS/prysmix`,
      'Prysmix/README.txt',
      'Prysmix/LICENSE.txt',
      'Prysmix/THIRD_PARTY_LICENSES.txt',
    ]);
    const current = entries.find((e) => e.name.endsWith('Versions/Current'));
    expect(current).toEqual({ name: `${app}/Frameworks/Kit.framework/Versions/Current`, data: Buffer.from('A'), mode: 0o755, link: true });

    const listed = listZip(zipOf(entries));
    expect(listed.find((e) => e.name === `${app}/MacOS/prysmix`)).toMatchObject({ type: 'file', mode: 0o755 });
    expect(listed.find((e) => e.name === current?.name)).toMatchObject({ type: 'link', mode: 0o755, size: 1 });
  });

  it('on macOS fails when the build left no <title>.app', () => {
    const { build, release, options } = fakeMac('Prysmix');
    expect(() => planZip(build, release, 'macos', 'prysmix', { ...options, title: 'Other' })).toThrow(/Other\.app/);
  });

  it('on macOS arm64 writes Prysmix-<version>-macos-arm64.zip, finding the .app by tinyjs.json "title"', () => {
    const { base } = fakeMac('Prysmix Viewer');
    writeFileSync(join(base, 'package.json'), JSON.stringify({ version: '2.3.4' }));
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', title: 'Prysmix Viewer', version: '2.3.4' }));
    const errors: string[] = [];
    const code = run({
      base, platform: 'darwin', arch: 'arm64', tinyjs: 'tinyjs', isClean: () => true, commitOf: () => 'c0ffee', runBuild: () => true, log: () => undefined,
      archive: (_dir: string, file: string) => { writeFileSync(file, ''); }, fail: (m: string) => errors.push(m),
    });
    expect(errors).toEqual([]);
    expect(code).toBe(0);
    const listed = listZip(readFileSync(join(base, 'release-out', 'Prysmix-2.3.4-macos-arm64.zip'))).map((e) => e.name);
    expect(listed).toContain('Prysmix/Prysmix Viewer.app/Contents/MacOS/prysmix');
    expect(listed).not.toContain('Prysmix/prysmix');
  });

  const inRepo = (base: string) => (...args: string[]) => execFileSync('git', args, { cwd: base, stdio: 'pipe' });
  const COMMITTED = {
    'package.json': JSON.stringify({ version: '2.3.4' }),
    'tinyjs.json': JSON.stringify({ name: 'prysmix', version: '2.3.4' }),
    'src/app.ts': 'committed',
    'src/notes.md': 'Ask planted.owner@example.invalid.\n',
  };

  /** A fake base with COMMITTED in it. */
  function fakeProject(): string {
    const base = join(fake('windows').build, '..');
    mkdirSync(join(base, 'src'));
    for (const [path, data] of Object.entries(COMMITTED)) writeFileSync(join(base, path), data);
    return base;
  }

  let repo = '';
  /** The same, as a git repo with those files committed; dist/ is not. git makes the repo once, and each test has a copy. */
  function fakeRepo(): string {
    const base = fakeProject();
    if (!repo) {
      const git = inRepo(base);
      git('init', '-q');
      // A throwaway repo: keep it independent of the user's git config.
      appendFileSync(join(base, '.git', 'config'), '[user]\n\tname = Test\n\temail = planted.owner@example.invalid\n[commit]\n\tgpgsign = false\n[core]\n\tautocrlf = false\n');
      git('add', ...Object.keys(COMMITTED));
      git('commit', '-q', '-m', 'fixture');
      repo = mkdtempSync(join(tmpdir(), 'prysmix-package-repo-'));
      cpSync(join(base, '.git'), repo, { recursive: true });
    } else cpSync(repo, join(base, '.git'), { recursive: true });
    return base;
  }
  afterAll(() => { if (repo) rmSync(repo, { recursive: true, force: true }); });

  /**
   * Per-test timeout for the tests that spawn real git processes (init, config, commit, status, archive).
   * Each git spawn is slow on a loaded Windows check machine, so vitest's 5 s default trips there though
   * the tests pass locally. 20 s still fails a real hang.
   */
  const GIT_TEST_TIMEOUT_MS = 20_000;

  it('writes release-out/Prysmix-<version>-<os>-x64.zip and the source zip from the export of HEAD, scrubbed', () => {
    const base = fakeRepo();
    // Uncommitted edits and untracked files must not reach the source zip.
    writeFileSync(join(base, 'src', 'app.ts'), 'edited after the commit, so longer');
    writeFileSync(join(base, 'src', 'untracked.ts'), 'untracked');
    const lines: string[] = [];
    const code = run({
      base, platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, isClean: () => true, commitOf: () => 'c0ffee', runBuild: () => true, log: (l: string) => lines.push(l),
    });
    expect(code).toBe(0);
    const zipPath = join(base, 'release-out', 'Prysmix-2.3.4-windows-x64.zip');
    expect(listZip(readFileSync(zipPath)).map((e) => e.name)).toContain('Prysmix/launcher.exe');
    expect(lines.join('\n')).toContain('Prysmix-2.3.4-windows-x64.zip');

    const sourcePath = join(base, 'release-out', 'Prysmix-2.3.4-source.zip');
    const source = listZip(readFileSync(sourcePath));
    expect(source.map((e) => e.name).sort()).toEqual([
      'Prysmix-2.3.4-source/',
      'Prysmix-2.3.4-source/package.json',
      'Prysmix-2.3.4-source/src/',
      'Prysmix-2.3.4-source/src/app.ts',
      'Prysmix-2.3.4-source/src/notes.md',
      'Prysmix-2.3.4-source/tinyjs.json',
    ]);
    const zipped = readFileSync(sourcePath);
    expect(unzipFile(zipped, 'Prysmix-2.3.4-source/src/app.ts')).toBe('committed');
    // The email of the history is taken out.
    expect(unzipFile(zipped, 'Prysmix-2.3.4-source/src/notes.md')).toBe('Ask owner.\n');
    expect(lines.join('\n')).toContain('Prysmix-2.3.4-source.zip');
  }, GIT_TEST_TIMEOUT_MS);

  /** A file's contents in a zip made by zip(), read from its local header. */
  function unzipFile(buffer: Buffer, name: string): string | undefined {
    for (let at = 0; buffer.readUInt32LE(at) === 0x04034b50; ) {
      const size = buffer.readUInt32LE(at + 18);
      const nameLength = buffer.readUInt16LE(at + 26);
      const start = at + 30 + nameLength + buffer.readUInt16LE(at + 28);
      const body = buffer.subarray(start, start + size);
      if (buffer.toString('utf8', at + 30, at + 30 + nameLength) === name) {
        return (buffer.readUInt16LE(at + 8) === 8 ? inflateRawSync(body) : body).toString('utf8');
      }
      at = start + size;
    }
    return undefined;
  }

  /** Made up, as the machine the source zip is built on would be: none of it is anyone's. */
  const machine = { homedir: '/home/planteduser', username: 'planteduser' };

  it('writes no source zip, and fails, when a detail is left in the export', () => {
    const base = fakeRepo();
    const git = inRepo(base);
    // A binary file (it holds a NUL) is never rewritten, so the path in it stays.
    writeFileSync(join(base, 'src', 'data.bin'), Buffer.concat([Buffer.from([0]), Buffer.from('/home/planteduser/x')]));
    git('add', 'src/data.bin');
    git('commit', '-q', '-m', 'data');
    const out = join(base, 'release-out');
    mkdirSync(out);
    // A source zip left from an earlier run must not survive as this run's.
    writeFileSync(join(out, 'Prysmix-2.3.4-source.zip'), 'stale');
    const errors: string[] = [];
    const code = run({
      base, platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, isClean: () => true, commitOf: () => 'c0ffee', runBuild: () => true, log: () => undefined,
      fail: (m: string) => errors.push(m),
      archive: (dir: string, file: string, version: string) => { archive(dir, file, version, machine); },
    });
    expect(code).toBe(1);
    expect(errors).toEqual(['No source zip was written: personal details are still in src/data.bin']);
    expect(existsSync(join(out, 'Prysmix-2.3.4-source.zip'))).toBe(false);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses to run outside a git checkout, and with uncommitted changes, using git itself', () => {
    const errors: string[] = [];
    const options = {
      platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, runBuild: () => true, log: () => undefined, fail: (m: string) => errors.push(m),
    };
    const notRepo = join(fake('windows').build, '..');
    writeFileSync(join(notRepo, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    writeFileSync(join(notRepo, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', version: '1.0.0' }));
    // The temp folder may itself sit inside a git checkout (as on the checks runner): stop git looking above it.
    vi.stubEnv('GIT_CEILING_DIRECTORIES', dirname(notRepo));
    try {
      expect(run({ ...options, base: notRepo })).toBe(1);
    } finally {
      vi.unstubAllEnvs();
    }

    const edited = fakeRepo();
    writeFileSync(join(edited, 'src', 'app.ts'), 'edited');
    expect(run({ ...options, base: edited })).toBe(1);

    expect(errors[0]).toMatch(/not a git checkout/);
    expect(errors[1]).toMatch(/uncommitted/);
  }, GIT_TEST_TIMEOUT_MS);

  it('fails when the source export fails', () => {
    const base = fakeProject();
    const errors: string[] = [];
    const code = run({
      base, platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, isClean: () => true, commitOf: () => 'c0ffee', runBuild: () => true, log: () => undefined,
      archive: () => { throw new Error('no HEAD'); }, fail: (m: string) => errors.push(m),
    });
    expect(code).toBe(1);
    expect(errors).toEqual(['No source zip was written: no HEAD']);
  });

  it("keeps a profile in dist/data through the build, out of the zip, and builds nothing if it can't", () => {
    const { build } = fake('windows');
    const base = join(build, '..');
    writeFileSync(join(base, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', version: '1.0.0' }));
    const data = join(build, 'data');
    const kept = join(base, '.prysmix-data-keep');
    mkdirSync(data);
    writeFileSync(join(data, 'store.json'), 'active');
    let built = 0;
    const errors: string[] = [];
    const options = {
      base, platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, isClean: () => true, commitOf: () => 'c0ffee', log: () => undefined,
      runBuild: () => { built++; expect(existsSync(data)).toBe(false); return true; },
      archive: (_dir: string, file: string) => { writeFileSync(file, 'x'); }, fail: (m: string) => errors.push(m),
    };
    expect(run(options)).toBe(0);
    expect(readFileSync(join(data, 'store.json'), 'utf8')).toBe('active');
    expect(run({ ...options, runBuild: () => false })).toBe(1);
    expect(readFileSync(join(data, 'store.json'), 'utf8')).toBe('active');

    mkdirSync(kept);
    writeFileSync(join(kept, 'store.json'), 'stale');
    errors.length = 0;
    expect(run(options)).toBe(1);
    expect(built).toBe(1);
    expect(errors.join()).toContain('.prysmix-data-keep');
    expect([data, kept].map((dir) => readFileSync(join(dir, 'store.json'), 'utf8'))).toEqual(['active', 'stale']);
  });

  it('refuses uncommitted changes, a missing tinyjs and unequal versions, without building', () => {
    const { build } = fake('windows');
    const base = join(build, '..');
    writeFileSync(join(base, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', version: '1.0.0' }));
    let built = 0;
    const options = { base, platform: 'win32', arch: 'x64', tinyjs: 'tinyjs', checkRuntime: () => null, isClean: () => true, commitOf: () => 'c0ffee', runBuild: () => { built++; return true; } };
    const errors: string[] = [];
    const fail = (m: string) => errors.push(m);

    expect(run({ ...options, isClean: () => false, fail })).toBe(1);
    expect(run({ ...options, tinyjs: null, fail })).toBe(1);
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', version: '1.0.1' }));
    expect(run({ ...options, fail })).toBe(1);
    expect(run({ ...options, platform: 'darwin', arch: 'x64', fail })).toBe(1);

    expect(built).toBe(0);
    expect(errors[0]).toMatch(/uncommitted/);
    expect(errors[1]).toMatch(/tinyjs not found/);
    expect(errors[2]).toMatch(/1\.0\.1/);
    expect(errors[3]).toMatch(/no Prysmix release for darwin x64: zips are for Windows on x64, Linux on x64 and macOS on arm64/);
  });
});

describe('the tinyjs a Windows release is built with', () => {
  const problem = patchedRuntimeProblem as (tinyjs: string, os: string) => string | null;
  const temps: string[] = [];
  afterEach(() => { for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true }); });
  /** A tinyjs folder with the given bridge, launcher and log.js text, and its tinyjs.cmd. */
  function tinyjsDir(bridge: string | null, launcher: string | null, log = 'builtPortableDir'): string {
    const dir = mkdtempSync(join(tmpdir(), 'prysmix-tinyjs-'));
    temps.push(dir);
    mkdirSync(join(dir, 'runtime'));
    mkdirSync(join(dir, 'native'));
    if (bridge !== null) writeFileSync(join(dir, 'runtime', 'bridge.js'), bridge);
    writeFileSync(join(dir, 'runtime', 'log.js'), log);
    writeFileSync(join(dir, 'cli.js'), 'devPortable');
    if (launcher !== null) writeFileSync(join(dir, 'native', 'launcher-win.exe'), Buffer.concat([Buffer.from([0, 1]), Buffer.from(launcher), Buffer.from([0])]));
    writeFileSync(join(dir, 'tinyjs.cmd'), '');
    return join(dir, 'tinyjs.cmd');
  }

  it("takes Prysmix's patched tinyjs", () => {
    expect(problem(tinyjsDir('function windowsPortableDir() {} FREVOKE snapshotData', 'WebView2 browser process lost; recreating the webviews FREVOKE '), 'windows')).toBeNull();
  });

  it('refuses a stock tinyjs, or one missing a file, for Windows, and packages nothing', () => {
    expect(problem(tinyjsDir('stock bridge', 'recreating the webviews'), 'windows')).toMatch(/stock tinyjs/);
    expect(problem(tinyjsDir('windowsPortableDir', 'stock launcher'), 'windows')).toMatch(/stock tinyjs/);
    // An older patch of Prysmix's.
    expect(problem(tinyjsDir('windowsPortableDir FREVOKE', 'recreating the webviews'), 'windows')).toMatch(/without all of Prysmix's patch/);
    expect(problem(tinyjsDir('windowsPortableDir FREVOKE snapshotData', 'recreating the webviews FREVOKE', 'stock log'), 'windows')).toMatch(/log\.js is stock tinyjs/);
    expect(problem(tinyjsDir(null, 'recreating the webviews'), 'windows')).toMatch(/missing/);
    let built = 0;
    const errors: string[] = [];
    const base = mkdtempSync(join(tmpdir(), 'prysmix-package-'));
    temps.push(base);
    writeFileSync(join(base, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'prysmix', version: '1.0.0' }));
    expect(run({
      base, platform: 'win32', arch: 'x64', tinyjs: tinyjsDir('stock', 'stock'), isClean: () => true, commitOf: () => 'c0ffee',
      runBuild: () => { built++; return true; }, log: () => undefined, fail: (m: string) => errors.push(m),
    })).toBe(1);
    expect(built).toBe(0);
    expect(errors[0]).toMatch(/stock tinyjs/);
  });

  it('checks nothing on Linux and macOS, where tinyjs is used as released', () => {
    expect(problem('/nowhere/tinyjs', 'linux')).toBeNull();
    expect(problem('/nowhere/tinyjs', 'macos')).toBeNull();
  });
});
