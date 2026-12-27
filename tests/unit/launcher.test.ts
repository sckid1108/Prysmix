import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
// @ts-expect-error: a plain Node script with no type declarations
import { BUILD_LOCK, builtAppPath, DATA_KEEP, guardData, keepingData, main, MISSING_TINYJS, setDataAside, tinyjsCommand } from '../../scripts/tinyjs.js';

type Pick = (
  base: string,
  isWindows: boolean,
  exists: (path: string) => boolean,
  pathEnv?: string,
  pathExt?: string,
) => string | null;
const pick = tinyjsCommand as Pick;
const built = builtAppPath as (base: string, isWindows: boolean) => string;
const launch = main as (mode: string, tinyjs: string | null) => Promise<number>;
type Rename = (from: string, to: string) => void;
interface Options { rename?: Rename; waitMs?: number; alive?: (pid: number) => boolean }
const keep = keepingData as (build: () => Promise<number>, base: string, options?: Options) => Promise<number>;
const aside = setDataAside as (base: string, options?: Options) => { problem: string | null; restore: () => string | null };
const guard = guardData as (base: string, options?: Options) => number;
const root = new URL('../../', import.meta.url);

/** An exists() that knows only these files. */
const only = (...files: string[]) => (path: string) => files.includes(path);

describe('tinyjs launcher', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('uses tools/tinyjs/tinyjs.cmd on Windows and tools/tinyjs/tinyjs elsewhere when present', () => {
    const winLocal = win32.join('C:\\proj', 'tools', 'tinyjs', 'tinyjs.cmd');
    const posixLocal = posix.join('/proj', 'tools', 'tinyjs', 'tinyjs');
    const onPath = win32.join('C:\\bin', 'tinyjs.cmd');
    expect(pick('C:\\proj', true, only(winLocal, onPath), 'C:\\bin', '.CMD')).toBe(winLocal);
    expect(pick('/proj', false, only(posixLocal, '/usr/bin/tinyjs'), '/usr/bin')).toBe(posixLocal);
  });

  it('finds tinyjs on the Windows PATH with each PATHEXT extension, in PATH order', () => {
    const exe = win32.join('D:\\later', 'tinyjs.exe');
    const cmd = win32.join('D:\\first dir', 'tinyjs.cmd');
    const pathEnv = 'C:\\empty;;"D:\\first dir";D:\\later';
    expect(pick('C:\\proj', true, only(exe, cmd), pathEnv, '.COM;.EXE;.BAT;.CMD')).toBe(cmd);
    expect(pick('C:\\proj', true, only(exe), pathEnv, '.COM;.EXE;.BAT;.CMD')).toBe(exe);
  });

  it('finds tinyjs on the POSIX PATH', () => {
    expect(pick('/proj', false, only('/opt/tinyjs/tinyjs'), '/usr/bin:/opt/tinyjs')).toBe('/opt/tinyjs/tinyjs');
  });

  it('returns null when neither tools/tinyjs nor the PATH has tinyjs', () => {
    expect(pick('C:\\proj', true, only('C:\\bin\\other.exe'), 'C:\\bin', '.EXE;.CMD')).toBeNull();
    expect(pick('/proj', false, only('/usr/bin/other'), '/usr/bin')).toBeNull();
  });

  it('prints the missing-tinyjs message and exits 1 for dev and app when tinyjs is missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(launch('dev', null)).resolves.toBe(1);
    await expect(launch('app', null)).resolves.toBe(1);
    expect(error.mock.calls).toEqual([[MISSING_TINYJS], [MISSING_TINYJS]]);
    expect(MISSING_TINYJS).toContain('tools/tinyjs');
  });

  it('starts the exe named after tinyjs.json, with .exe only on Windows', () => {
    const base = mkdtempSync(join(tmpdir(), 'prysmix-launcher-'));
    made.push(base);
    writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ name: 'demo app' }));
    expect(built(base, true)).toBe(join(base, 'dist', 'demo app.exe'));
    expect(built(base, false)).toBe(join(base, 'dist', 'demo app'));
  });

  it('is what npm start and npm run app run', () => {
    const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.start).toBe('node scripts/tinyjs.js dev');
    expect(pkg.scripts.app).toBe('node scripts/tinyjs.js app');
  });
});

describe('tinyjs dev server address', () => {
  it('serves Vite on IPv4 127.0.0.1 and points devUrl there, which txiki.js can reach', () => {
    const manifest = JSON.parse(readFileSync(new URL('tinyjs.json', root), 'utf8')) as {
      frontend: { dev: string; devUrl: string };
    };
    expect(manifest.frontend.dev).toBe('npm run dev -- --host 127.0.0.1');
    expect(manifest.frontend.devUrl).toBe('http://127.0.0.1:5173');
  });
});

describe("the built app's data folder", () => {
  /** A project folder with a profile in dist/data, in the folder it is kept in, or both. */
  function project(data: string | null, kept: string | null = null): { base: string; data: string; kept: string } {
    const base = mkdtempSync(join(tmpdir(), 'prysmix-keep-'));
    onTestFinished(() => { rmSync(base, { recursive: true, force: true }); });
    const paths = { base, data: join(base, 'dist', 'data'), kept: join(base, DATA_KEEP as string) };
    for (const [dir, text] of [[paths.data, data], [paths.kept, kept]] as const) {
      if (text === null) continue;
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'store.json'), text);
    }
    return paths;
  }
  const stored = (dir: string): string => readFileSync(join(dir, 'store.json'), 'utf8');
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => { vi.restoreAllMocks(); });

  it("keeps the built app's data folder through a rebuild that empties dist, whether it works or fails", async () => {
    const { base, data } = project('sentinel');
    /** A build as tinyjs's: it empties dist first, and may fail. */
    const build = (code: number) => (): Promise<number> => {
      expect(existsSync(data)).toBe(false);
      rmSync(join(base, 'dist'), { recursive: true, force: true });
      mkdirSync(join(base, 'dist'));
      writeFileSync(join(base, 'dist', 'prysmix.exe'), '');
      return code ? Promise.reject(new Error('build failed')) : Promise.resolve(0);
    };
    expect(await keep(build(0), base)).toBe(0);
    expect(readFileSync(join(data, 'store.json'), 'utf8')).toContain('sentinel');
    await expect(keep(build(1), base)).rejects.toThrow('build failed');
    expect(readFileSync(join(data, 'store.json'), 'utf8')).toContain('sentinel');
    expect(existsSync(join(base, DATA_KEEP as string))).toBe(false);
  });

  it('is never at risk from a build while a second copy is kept beside it: nothing is built and both stay', async () => {
    const error = quiet();
    const { base, data, kept } = project('active', 'stale');
    const build = vi.fn(() => Promise.resolve(0));
    expect(await keep(build, base)).toBe(1);
    expect(build).not.toHaveBeenCalled();
    expect([stored(data), stored(kept)]).toEqual(['active', 'stale']);
    expect(error.mock.calls.join()).toContain(DATA_KEEP);
  });

  it('is never at risk from a second build while the first is running, which then has it back', async () => {
    const error = quiet();
    const { base, data, kept } = project('active');
    const lock = join(base, BUILD_LOCK as string);
    let finish: () => void = () => undefined;
    const first = keep(() => {
      // As tinyjs build runs it: the first has seen to the profile.
      expect(guard(base)).toBe(0);
      return new Promise((resolve) => { finish = () => { resolve(0); }; });
    }, base);
    const second = vi.fn(() => { rmSync(join(base, 'dist'), { recursive: true, force: true }); return Promise.resolve(0); });
    expect(await keep(second, base)).toBe(1);
    expect(second).not.toHaveBeenCalled();
    expect(error.mock.calls.join()).toContain('Another build of Prysmix is running');
    expect([existsSync(data), stored(kept)]).toEqual([false, 'active']);
    finish();
    expect(await first).toBe(0);
    expect(stored(data)).toBe('active');
    expect([existsSync(kept), existsSync(lock)]).toEqual([false, false]);
    // And after it, another can.
    expect(await keep(() => Promise.resolve(0), base)).toBe(0);
    expect(stored(data)).toBe('active');
  });

  it('is put back by the next build after one that was killed, whose lock is taken over', async () => {
    const { base, data } = project(null, 'active');
    const lock = join(base, BUILD_LOCK as string);
    writeFileSync(lock, '4242 abc');
    const asked = vi.fn(() => false);
    expect(await keep(() => Promise.resolve(0), base, { alive: asked, waitMs: 0 })).toBe(0);
    expect(asked).toHaveBeenCalledWith(4242);
    expect(stored(data)).toBe('active');
    expect(existsSync(lock)).toBe(false);
    // One that is running, or is only starting, keeps it.
    quiet();
    for (const held of ['4242 abc', '']) {
      writeFileSync(lock, held);
      expect(aside(base, { alive: () => true, waitMs: 0 }).problem).toContain(BUILD_LOCK);
      expect(readFileSync(lock, 'utf8')).toBe(held);
    }
    expect(stored(data)).toBe('active');
  });

  it('is taken for missing only where nothing is there, not where that can\'t be told', () => {
    const { base } = project('active');
    // A path no system takes, in place of one a disk error or a permission is in the way of.
    expect(aside(`${base}\0`).problem).toContain('Nothing was built');
  });

  it('stops the build when it cannot be moved out of the way, as while Prysmix is running', async () => {
    quiet();
    const { base, data, kept } = project('active');
    const build = vi.fn(() => Promise.resolve(0));
    const rename = vi.fn(() => { throw Object.assign(new Error('locked'), { code: 'EPERM' }); });
    expect(await keep(build, base, { rename, waitMs: 0 })).toBe(1);
    expect(rename.mock.calls.length).toBeGreaterThan(1);
    expect(build).not.toHaveBeenCalled();
    expect(stored(data)).toBe('active');
    expect(existsSync(kept)).toBe(false);
  });

  it('left behind by a run that was cut short is put back after the next build', async () => {
    const { base, data, kept } = project(null, 'active');
    expect(await keep(() => { mkdirSync(join(base, 'dist'), { recursive: true }); return Promise.resolve(0); }, base)).toBe(0);
    expect(stored(data)).toBe('active');
    expect(existsSync(kept)).toBe(false);
  });

  it('that cannot be put back fails the run, so the new app never starts on an empty one, and stays kept', async () => {
    const error = quiet();
    const { base, data, kept } = project('active');
    const madeOne = (): Promise<number> => { mkdirSync(data, { recursive: true }); writeFileSync(join(data, 'store.json'), 'new'); return Promise.resolve(0); };
    expect(await keep(madeOne, base)).toBe(1);
    expect([stored(data), stored(kept)]).toEqual(['new', 'active']);
    expect(error.mock.calls.join()).toContain(DATA_KEEP);
  });

  it('is guarded in a bare tinyjs build too: its front-end step fails while a profile is in dist', () => {
    const error = quiet();
    const { base } = project('active');
    expect(guard(base)).toBe(1);
    expect(error.mock.calls.join()).toContain('npm run app');
    const { problem, restore } = aside(base);
    expect(problem).toBeNull();
    expect(guard(base)).toBe(0);
    expect(restore()).toBeNull();
    // One that is still to be put back, or a build that is running, is in a bare build's way as well.
    const cut = project(null, 'active');
    expect(guard(cut.base)).toBe(1);
    const other = project(null);
    writeFileSync(join(other.base, BUILD_LOCK as string), '4242 abc');
    expect(guard(other.base, { alive: () => true })).toBe(1);
    expect(guard(other.base, { alive: () => false })).toBe(0);
    const manifest = JSON.parse(readFileSync(new URL('tinyjs.json', root), 'utf8')) as { frontend: { build: string; dist: string } };
    expect(manifest.frontend.build).toBe('node scripts/tinyjs.js guard && npm run build');
    // Vite empties its own folder, never dist.
    expect(manifest.frontend.dist).toBe('dist-frontend');
    expect(readFileSync(new URL('vite.config.ts', root), 'utf8')).not.toContain("'./dist'");
  });
});
