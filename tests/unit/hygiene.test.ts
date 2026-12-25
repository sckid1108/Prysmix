import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** What visitors see on GitHub: the README, the licence and docs/ (spec/requirements/packaging). */
const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (path: string): Buffer => readFileSync(new URL(`../../${path}`, import.meta.url));
const readme = read('README.md').toString('utf8');

/**
 * The tracked files, from git when the project folder is a checkout of its own. The checks runner works
 * on a plain copy of the commits, which is no checkout (or sits inside another one): there every file
 * outside what npm ci and the build add is a committed one, so the files on disk stand in.
 */
function trackedFiles(): string[] {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  try {
    if (resolve(git('rev-parse', '--show-toplevel').trim()) === resolve(root)) return git('ls-files', '-z').split('\0').filter(Boolean);
  } catch {
    // Not a checkout.
  }
  const skip = new Set(['.git', 'node_modules', 'dist', 'dist-backend', 'dist-frontend', '.build', 'release-out', 'tools', 'data', '.prysmix-data-keep']);
  const walk = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = dir ? `${dir}/${entry.name}` : entry.name;
    if (skip.has(path)) return [];
    return entry.isDirectory() ? walk(path) : [path];
  });
  return walk('');
}
const tracked = trackedFiles();

/** The relative targets of README.md's links and images, without any #fragment. */
function targets(images: boolean): string[] {
  const found = [...readme.matchAll(/(!?)\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)]
    .filter((m) => (m[1] === '!') === images)
    .map((m) => m[2] ?? '');
  return found.filter((t) => !/^[a-z][a-z0-9+.-]*:/i.test(t) && !t.startsWith('#')).map((t) => decodeURI(t.replace(/[#?].*$/, '')));
}

/** True if path is a tracked file, or a folder holding one. */
const resolves = (path: string): boolean => {
  const clean = posix.normalize(path).replace(/^\.\//, '').replace(/\/$/, '');
  return tracked.includes(clean) || tracked.some((f) => f.startsWith(`${clean}/`));
};

describe('LICENSE', () => {
  it('is byte for byte release/LICENSE.txt', () => {
    expect(read('LICENSE').equals(read('release/LICENSE.txt'))).toBe(true);
  });
});

describe('README.md', () => {
  it('links only to files in the repository, wherever a link is relative', () => {
    const links = targets(false);
    // A guard, so a broken scan can't pass on nothing: the README links to LICENSE and release/README.txt.
    expect(links).toEqual(expect.arrayContaining(['LICENSE', 'release/README.txt']));
    for (const link of links) expect(resolves(link), link).toBe(true);
  });

  it('shows only images that are tracked files in docs/images', () => {
    const images = targets(true);
    expect(images.length).toBeGreaterThan(0);
    for (const image of images) {
      expect(image, image).toMatch(/^docs\/images\/[^/]+$/);
      expect(tracked, image).toContain(image);
    }
  });
});

/** Addresses that are fine in public: GitHub's no-reply ones. */
const isNoReply = (email: string): boolean => email.toLowerCase().endsWith('@users.noreply.github.com');
/**
 * The example domains reserved by RFC 2606 and RFC 6761, which can't belong to anyone: tinyjs's copied
 * docs show `you@example.com` in a command line.
 */
const isExample = (email: string): boolean => /@(?:(?:[^@]+\.)?example(?:\.(?:com|net|org))?|[^@]+\.(?:invalid|test))$/i.test(email);

/**
 * A path in a Windows user's folder, unless the user is the placeholder `me`: tinyjs's copied docs show
 * `C:\Users\me\AppData\Roaming` as an example (docs/tinyjs/docs/docs/portable-apps.md).
 */
const usersPath = /[A-Za-z]:[\\/]+Users[\\/]+(?![\\/]|me[\\/])/i;

describe('README.md, LICENSE and docs/', () => {
  const files = tracked.filter((f) => f === 'README.md' || f === 'LICENSE' || f.startsWith('docs/'));
  // Text files only: an image's compressed bytes are not addresses.
  const texts = files.map((f): [string, string] => [f, read(f).toString('utf8')]).filter(([, t]) => !t.includes('\0'));

  it('reads the files it checks', () => {
    expect(texts.map(([f]) => f)).toEqual(expect.arrayContaining(['README.md', 'LICENSE', 'docs/dev/README.md']));
  });

  it('hold no email address but GitHub no-reply ones', () => {
    for (const [file, text] of texts) {
      const emails = [...text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((m) => m[0]);
      expect(emails.filter((e) => !isNoReply(e) && !isExample(e)), file).toEqual([]);
    }
  });

  it('hold no C:\\Users\\ or /home/ path', () => {
    for (const [file, text] of texts) {
      expect(text, file).not.toMatch(usersPath);
      expect(text, file).not.toMatch(/\/home\//);
    }
  });

  it('lets through only the placeholder user me in a C:\\Users\\ path', () => {
    for (const placeholder of ['C:\\Users\\me\\AppData\\Roaming', 'C:\\\\Users\\\\me\\\\AppData', 'c:/Users/me/']) {
      expect(placeholder, placeholder).not.toMatch(usersPath);
    }
    for (const real of ['C:\\Users\\alice\\AppData', 'c:/Users/meg/', 'D:\\\\Users\\\\me2\\', 'C:\\Users\\']) {
      expect(real, real).toMatch(usersPath);
    }
  });

  it('lets through only GitHub no-reply addresses and the reserved example domains', () => {
    expect(isNoReply('someone@users.noreply.github.com')).toBe(true);
    expect(isNoReply('someone@gmail.com')).toBe(false);
    for (const reserved of ['you@example.com', 'a@example.net', 'a@example.org', 'a@host.example', 'a@x.invalid', 'a@x.test']) {
      expect(isExample(reserved), reserved).toBe(true);
    }
    expect(isExample('someone@gmail.com')).toBe(false);
    expect(isExample('someone@example.company.com')).toBe(false);
    expect(isExample('someone@notexample.com')).toBe(false);
  });
});
