import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
// @ts-expect-error: a plain Node script with no type declarations
import { builtAppPath, DATA_KEEP, keepingData, main, MISSING_TINYJS, tinyjsCommand } from '../../scripts/tinyjs.js';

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
const keep = keepingData as (build: () => Promise<number>, base: string) => Promise<number>;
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

  it("keeps the built app's data folder through a rebuild that empties dist, whether it works or fails", async () => {
    const base = mkdtempSync(join(tmpdir(), 'prysmix-keep-'));
    onTestFinished(() => { rmSync(base, { recursive: true, force: true }); });
    const data = join(base, 'dist', 'data');
    mkdirSync(join(data, 'WebView2'), { recursive: true });
    writeFileSync(join(data, 'store.json'), '{"recentFiles":["sentinel"]}');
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
});
