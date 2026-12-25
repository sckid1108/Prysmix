import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
// @ts-expect-error: a plain Node script with no type declarations
import { zip } from '../../scripts/package/zip.js';
// @ts-expect-error: a plain Node script with no type declarations
import { assetNames, main } from '../../scripts/release/index.js';

const run = main as (options: Record<string, unknown>) => number;
const names = assetNames as (version: string) => string[];
const pack = zip as (entries: { name: string; data: Buffer; mode: number }[]) => Buffer;

/** A checkout at `version`, and a folder of downloaded assets, each as a build job leaves it. */
function staged(version = '2.0.0', config = version): { base: string; dir: string } {
  const base = mkdtempSync(join(tmpdir(), 'prysmix-release-'));
  onTestFinished(() => { rmSync(base, { recursive: true, force: true }); });
  writeFileSync(join(base, 'package.json'), JSON.stringify({ version }));
  writeFileSync(join(base, 'tinyjs.json'), JSON.stringify({ version: config }));
  const dir = join(base, 'assets');
  mkdirSync(dir);
  for (const name of names(version)) {
    const folder = name.endsWith('-source.zip') ? `${name.slice(0, -4)}/LICENSE` : 'Prysmix/LICENSE.txt';
    writeFileSync(join(dir, name), pack([{ name: folder, data: Buffer.from('GPL'), mode: 0o644 }]));
  }
  return { base, dir };
}

/** Runs the script with uploads recorded instead of made. */
function release(base: string, ...args: string[]) {
  const uploads: { tag: string; files: string[] }[] = [];
  const errors: string[] = [];
  const code = run({ base, args, log: () => undefined, fail: (m: string) => errors.push(m), upload: (tag: string, files: string[]) => { uploads.push({ tag, files }); } });
  return { code, uploads, errors: errors.join('\n') };
}

describe('the release check', () => {
  it("takes the tag of the version both manifests have, and no other", () => {
    const { base } = staged();
    expect(release(base, 'check', 'v2.0.0').code).toBe(0);
    for (const tag of ['v2.0.1', '2.0.0', 'v2.0.0-rc', '']) expect(release(base, 'check', tag).code, tag).toBe(1);
    expect(release(base, 'check', 'v2.0.1').errors).toContain('2.0.0');
    expect(release(staged('2.0.0', '1.9.0').base, 'check', 'v2.0.0').code).toBe(1);
  });
});

describe('the release upload', () => {
  it('uploads the whole set together', () => {
    const { base, dir } = staged();
    const { code, uploads } = release(base, 'upload', 'v2.0.0', dir);
    expect(code).toBe(0);
    expect(uploads).toEqual([{ tag: 'v2.0.0', files: names('2.0.0').map((name) => join(dir, name)) }]);
    expect(names('2.0.0')).toEqual(['Prysmix-2.0.0-windows-x64.zip', 'Prysmix-2.0.0-linux-x64.zip', 'Prysmix-2.0.0-macos-arm64.zip', 'Prysmix-2.0.0-source.zip']);
  });

  it('replaces nothing if a platform is missing, a zip is broken or empty, there is another file, or the tag is wrong', () => {
    const cases: [string, (dir: string) => void, string?][] = [
      ['macos', (dir) => { rmSync(join(dir, 'Prysmix-2.0.0-macos-arm64.zip')); }],
      ['windows', (dir) => { writeFileSync(join(dir, 'Prysmix-2.0.0-windows-x64.zip'), 'not a zip'); }],
      ['linux', (dir) => { writeFileSync(join(dir, 'Prysmix-2.0.0-linux-x64.zip'), pack([])); }],
      ['stray.zip', (dir) => { writeFileSync(join(dir, 'stray.zip'), 'x'); }],
      ['v2.0.1', () => undefined, 'v2.0.1'],
    ];
    for (const [said, spoil, tag = 'v2.0.0'] of cases) {
      const { base, dir } = staged();
      spoil(dir);
      const { code, uploads, errors } = release(base, 'upload', tag, dir);
      expect(code, said).toBe(1);
      expect(uploads, said).toEqual([]);
      expect(errors, said).toContain(said);
    }
  });
});

describe('the release workflow', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8').replace(/\r\n/g, '\n');
  /** Each job's text, by its name. */
  const jobs = new Map([...workflow.slice(workflow.indexOf('\njobs:\n')).matchAll(/\n {2}(\w+):\n([\s\S]*?)(?=\n {2}\w+:\n|$)/g)].map((m) => [m[1], m[2] ?? '']));

  it('uploads from one job alone, once the tag, the checks and every platform have passed', () => {
    expect([...jobs.keys()]).toEqual(['check', 'package', 'publish']);
    expect(jobs.get('check')).toContain('node scripts/release/index.js check "$TAG"');
    for (const command of ['npm run typecheck', 'npm run lint', 'npm test']) expect(jobs.get('check')).toContain(`run: ${command}`);
    expect(jobs.get('package')).toMatch(/^ {4}needs: check$/m);
    expect(jobs.get('publish')).toMatch(/^ {4}needs: package$/m);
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
