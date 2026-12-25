import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error: plain Node scripts with no type declarations
import { gitRunner, profilePatterns, REDACTED, scrub, verify } from '../../scripts/publish/clean.js';
// @ts-expect-error: plain Node scripts with no type declarations
import { fetchBranch, main, pushCommit } from '../../scripts/publish/index.js';

type Git = (args: string[], options?: { input?: string; env?: Record<string, string> }) => Buffer;
type Fetch = (git: Git, remote: string, branch: string) => void;
type Push = (git: Git, remote: string, commit: string) => void;
interface Details { emails: string[]; names: string[]; profiles: string[] }
const run = main as (options: Record<string, unknown>) => number;
const defaultFetch = fetchBranch as Fetch;
const defaultPush = pushCommit as Push;
const runner = gitRunner as (cwd: string) => Git;
const scrubDir = scrub as (dir: string, files: { path: string; mode: number }[], details: Details) => string[];
const verifyDir = verify as (dir: string, details: Details) => string[];
const profiles = profilePatterns as (homedir: string, username: string) => string[];

/**
 * Made-up details planted in the fixtures. None is anyone's: example.invalid can't be a real domain,
 * and the "machine" these tests pass as homedir and username is not the one they run on.
 */
const OWNER = 'planted.owner@example.invalid';
const APPROVER = 'planted.approver@example.invalid';
const HOME = 'C:\\Users\\planteduser';
const USER = 'planteduser';
const PUBLIC = 'someone@users.noreply.github.com';

/** Spawning git is slow on a loaded Windows check machine; 30 s still fails a real hang. */
const GIT_TEST_TIMEOUT_MS = 30_000;

const text = (buffer: Buffer) => buffer.toString('utf8');

const made: string[] = [];
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prysmix-publish-test-'));
  made.push(home);
  // Every git these tests start, the script's included, sees only the fixtures' own config.
  const globalConfig = join(home, 'gitconfig');
  writeFileSync(globalConfig, '');
  vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig);
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
  // An identity in the environment would commit the fixtures as someone else.
  for (const name of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) vi.stubEnv(name, undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A repository at home/name, committed to as `email`, holding `files`. */
function repo(name: string, email: string, files: Record<string, string | Buffer>, options: { bare?: boolean; author?: string; message?: string } = {}): string {
  const dir = join(home, name);
  mkdirSync(dir);
  const git = runner(dir);
  git(['init', '--quiet', '--initial-branch=master']);
  for (const [key, value] of Object.entries({ 'user.name': options.author ?? 'Fixture Committer', 'user.email': email, 'commit.gpgsign': 'false', 'core.autocrlf': 'false' })) {
    git(['config', key, value]);
  }
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  git(['add', '--all']);
  git(['commit', '--quiet', '-m', options.message ?? 'fixture']);
  if (!options.bare) return dir;
  const bare = `${dir}.git`;
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=master', bare], { stdio: 'pipe' });
  runner(bare)(['fetch', '--quiet', bundle(git, 'master'), 'master:refs/heads/master']);
  return bare;
}

/*
 * The fixtures move commits between repositories through bundle files, never git's transport: to a
 * local repository, Git for Windows starts the transport's other half through MSYS sh, which the
 * check machine's sandbox sometimes can't start. Making a bundle and fetching from one need no sh.
 */
let bundles = 0;

/** A bundle file, under home, holding `ref` of the repository `git` runs in. */
function bundle(git: Git, ref: string): string {
  bundles += 1;
  const file = join(home, `${String(bundles)}.bundle`);
  git(['bundle', 'create', '--quiet', file, ref]);
  return file;
}

/** Stands in for the publish's fetch: GitHub's `branch` arrives in the throwaway repository as FETCH_HEAD. */
const fetchFromBundle: Fetch = (git, remote, branch) => {
  git(['fetch', '--quiet', '--no-tags', bundle(runner(remote), branch), branch]);
};

/** Stands in for the publish's push: `commit` becomes GitHub's master, and a non-fast-forward is refused (no +). */
const pushByBundle: Push = (git, remote, commit) => {
  git(['update-ref', 'refs/heads/publish', commit]);
  runner(remote)(['fetch', '--quiet', bundle(git, 'refs/heads/publish'), 'refs/heads/publish:refs/heads/master']);
};

/** The local project: its master holds the planted details, and it has uncommitted work. */
function project(extra: Record<string, string | Buffer> = {}): string {
  const dir = repo('project', OWNER, {
    'README.md': `Mail ${OWNER} or ${OWNER.toUpperCase()}.\nLogs in C:\\Users\\planteduser\\AppData, c:/users/planteduser/x and /home/planteduser/y.\nJSON: "C:\\\\Users\\\\planteduser\\\\z". Not C:\\Users\\planteduser2.\n`,
    'agentos/plan.md': `verified:\n- by: human:${APPROVER}\n- by: human:${OWNER}\nCo-Authored-By: Claude <noreply@anthropic.com>\n`,
    'src/app.ts': 'committed',
    ...extra,
  });
  writeFileSync(join(dir, 'src', 'app.ts'), 'edited after the commit');
  writeFileSync(join(dir, 'untracked.txt'), 'untracked');
  return dir;
}

/** GitHub's side: a bare repository whose master has one earlier publish. */
function github(): string {
  return repo('github', PUBLIC, { 'README.md': 'an earlier publish\n' }, { bare: true, author: 'Tenuvah Designs', message: 'Publish abc1234 of master' });
}

/** What a push was asked to send, read from the throwaway repository while it still exists. */
interface Pushed { remote: string; commit: string; show: (spec: string) => string }

function recorder(): { pushes: Pushed[]; push: Push } {
  const pushes: Pushed[] = [];
  const push: Push = (git, remote, commit) => {
    const files = text(git(['ls-tree', '-r', '--name-only', commit])).trim().split('\n');
    const shown = new Map(files.map((f) => [f, text(git(['show', `${commit}:${f}`]))]));
    const meta = text(git(['show', '--no-patch', '--format=%an <%ae>|%cn <%ce>|%s|%P', commit]));
    shown.set('<meta>', meta.trim());
    shown.set('<files>', files.join('\n'));
    pushes.push({ remote, commit, show: (spec) => shown.get(spec) ?? '' });
  };
  return { pushes, push };
}

function publish(base: string, remote: string, options: Record<string, unknown> = {}) {
  const logs: string[] = [];
  const errors: string[] = [];
  const code = run({
    base, remote, args: [], homedir: HOME, username: USER, fetch: fetchFromBundle, push: pushByBundle,
    log: (l: string) => logs.push(l), fail: (m: string) => errors.push(m), ...options,
  });
  return { code, logs: logs.join('\n'), errors: errors.join('\n') };
}

/** A commit on GitHub's master by someone else, adding or changing `files`, as an edit in GitHub's web editor would be. */
function onGitHub(remote: string, files: Record<string, string>): void {
  const dir = mkdtempSync(join(home, 'web-edit-'));
  const git = runner(dir);
  git(['init', '--quiet', '--initial-branch=web-editor']);
  for (const [key, value] of Object.entries({ 'user.name': 'Someone Else', 'user.email': PUBLIC, 'commit.gpgsign': 'false', 'core.autocrlf': 'false' })) git(['config', key, value]);
  git(['fetch', '--quiet', bundle(runner(remote), 'master'), 'master:refs/heads/master']);
  git(['checkout', '--quiet', 'master']);
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  git(['add', '--all']);
  git(['commit', '--quiet', '-m', 'Edited on GitHub']);
  runner(remote)(['fetch', '--quiet', bundle(git, 'master'), 'master:refs/heads/master']);
}

/** Commits `files` to the local project's master, leaving its other uncommitted work as it was. */
function commitTo(base: string, files: Record<string, string>): void {
  const git = runner(base);
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(base, path)), { recursive: true });
    writeFileSync(join(base, path), data);
  }
  git(['add', '--', ...Object.keys(files)]);
  git(['commit', '--quiet', '-m', 'more work']);
}

/** Everything about the local repository that a publish must leave as it was. */
function state(dir: string): string {
  const git = runner(dir);
  return [
    text(git(['for-each-ref', '--format=%(refname) %(objectname)'])),
    text(git(['config', '--local', '--list'])),
    text(git(['remote'])),
    text(git(['status', '--porcelain'])),
  ].join('\n--\n');
}

describe('the publish', () => {
  it('pushes one commit by Tenuvah Designs on top of GitHub master, with master\'s committed files scrubbed', () => {
    const base = project();
    const remote = github();
    const before = state(base);
    const parent = text(runner(remote)(['rev-parse', 'master'])).trim();
    const short = text(runner(base)(['rev-parse', '--short', 'master'])).trim();
    const { pushes, push } = recorder();

    const { code, errors } = publish(base, remote, { push });

    expect(errors).toBe('');
    expect(code).toBe(0);
    expect(pushes).toHaveLength(1);
    const [pushed] = pushes;
    expect(pushed?.remote).toBe(remote);
    expect(pushed?.show('<meta>')).toBe(
      `Tenuvah Designs <sckid1108@users.noreply.github.com>|Tenuvah Designs <sckid1108@users.noreply.github.com>|Publish ${short} of master|${parent}`,
    );
    // master's committed files, not the working tree's edits or untracked files.
    expect(pushed?.show('<files>').split('\n').sort()).toEqual(['README.md', 'agentos/plan.md', 'src/app.ts']);
    expect(pushed?.show('src/app.ts')).toBe('committed');
    expect(pushed?.show('README.md')).toBe(
      'Mail owner or owner.\nLogs in ~\\AppData, ~/x and ~/y.\nJSON: "~\\\\z". Not C:\\Users\\planteduser2.\n',
    );
    // An approver's email is found in agentos/ records though it is in no commit; the AI's stays.
    expect(pushed?.show('agentos/plan.md')).toBe('verified:\n- by: human:owner\n- by: human:owner\nCo-Authored-By: Claude <noreply@anthropic.com>\n');
    expect(state(base)).toBe(before);
  }, GIT_TEST_TIMEOUT_MS);

  it('lands its commit on GitHub\'s master, and the next run with nothing changed pushes nothing', () => {
    const base = project();
    const remote = github();
    const first = publish(base, remote);
    expect(first.errors).toBe('');
    expect(first.code).toBe(0);
    const published = text(runner(remote)(['log', '-1', '--format=%s%n%an', 'master']));
    expect(published).toMatch(/^Publish [0-9a-f]+ of master\nTenuvah Designs\n$/);
    expect(text(runner(remote)(['rev-list', '--count', 'master'])).trim()).toBe('2');

    const { pushes, push } = recorder();
    const again = publish(base, remote, { push });
    expect(again.code).toBe(0);
    expect(pushes).toEqual([]);
    expect(again.logs).toMatch(/Nothing changed/);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses to undo a file added or edited on GitHub since the last publish, unless told to, and pushes nothing', () => {
    const base = project();
    const remote = github();
    expect(publish(base, remote).code).toBe(0);
    // On GitHub: a funding file added, and the README edited, by someone else.
    onGitHub(remote, { '.github/FUNDING.yml': 'github: someone\n', 'README.md': 'edited on GitHub\n' });
    const tip = text(runner(remote)(['rev-parse', 'master'])).trim();
    // Locally, master moves on without those changes.
    commitTo(base, { 'src/new.ts': 'new' });

    const { pushes, push } = recorder();
    const refused = publish(base, remote, { push });
    expect(refused.code).toBe(1);
    expect(pushes).toEqual([]);
    expect(refused.errors).toContain('.github/FUNDING.yml');
    expect(refused.errors).toContain('README.md');
    expect(refused.errors).not.toContain('src/new.ts');
    expect(text(runner(remote)(['rev-parse', 'master'])).trim()).toBe(tip);

    const forced = publish(base, remote, { push, args: ['--allow-remote-changes'] });
    expect(forced.code).toBe(0);
    expect(pushes).toHaveLength(1);
    expect(forced.logs).toContain('.github/FUNDING.yml');
  }, GIT_TEST_TIMEOUT_MS);

  /** Puts `count` commits on GitHub's master, each changing CHANGES.md, the last adding `file`. */
  function busyGitHub(remote: string, count: number, file: string): void {
    const commits = Array.from({ length: count }, (_, i) => {
      const data = `change ${String(i)}\n`;
      const added = i === count - 1 ? `M 100644 inline ${file}\ndata 5\nkept\n\n` : '';
      return `commit refs/heads/master\ncommitter Someone Else <${PUBLIC}> ${String(1_700_000_000 + i)} +0000\ndata 4\nedit\n${i === 0 ? 'from refs/heads/master^0\n' : ''}M 100644 inline CHANGES.md\ndata ${String(data.length)}\n${data}\n${added}`;
    });
    runner(remote)(['fast-import', '--quiet'], { input: commits.join('') });
  }

  it('finds the last publish however many commits there have been on GitHub since, and still refuses to undo them', () => {
    const base = project();
    const remote = github();
    busyGitHub(remote, 520, 'only-on-github.md');
    const { pushes, push } = recorder();
    const { code, errors } = publish(base, remote, { push });
    expect(code).toBe(1);
    expect(errors).toContain('only-on-github.md');
    expect(pushes).toEqual([]);
  }, GIT_TEST_TIMEOUT_MS);

  it('pushes nothing where GitHub has never been published to, unless it is told that this is the first time', () => {
    const base = project();
    const remote = repo('other', PUBLIC, { 'README.md': 'made by hand\n', 'theirs.md': 'x' }, { bare: true });
    const { pushes, push } = recorder();
    const refused = publish(base, remote, { push });
    expect(refused.code).toBe(1);
    expect(refused.errors).toContain('--first-publish');
    expect(pushes).toEqual([]);
    expect(publish(base, remote, { push, args: ['--first-publish'] }).code).toBe(0);
    expect(pushes).toHaveLength(1);
    // A later one needs no telling, and the flag does not get past a change made there.
    expect(publish(base, remote, { args: ['--first-publish'] }).code).toBe(0);
    onGitHub(remote, { 'theirs.md': 'y' });
    expect(publish(base, remote, { args: ['--first-publish'] }).code).toBe(1);
  }, GIT_TEST_TIMEOUT_MS);

  it('publishes over changes made on GitHub once the local master holds them too', () => {
    const base = project();
    const remote = github();
    expect(publish(base, remote).code).toBe(0);
    onGitHub(remote, { '.github/FUNDING.yml': 'github: someone\n' });
    commitTo(base, { '.github/FUNDING.yml': 'github: someone\n', 'src/new.ts': 'new' });
    const { pushes, push } = recorder();
    const { code, errors } = publish(base, remote, { push });
    expect(errors).toBe('');
    expect(code).toBe(0);
    expect(pushes).toHaveLength(1);
  }, GIT_TEST_TIMEOUT_MS);

  it('with --dry-run prints the commit it would push, and pushes nothing', () => {
    const base = project();
    const remote = github();
    const short = text(runner(base)(['rev-parse', '--short', 'master'])).trim();
    const { pushes, push } = recorder();
    const { code, logs } = publish(base, remote, { push, args: ['--dry-run'] });
    expect(code).toBe(0);
    expect(pushes).toEqual([]);
    expect(logs).toMatch(/^commit [0-9a-f]{40}$/m);
    expect(logs).toContain('Author:    Tenuvah Designs <sckid1108@users.noreply.github.com>');
    expect(logs).toContain(`Publish ${short} of master`);
    expect(text(runner(remote)(['rev-list', '--count', 'master'])).trim()).toBe('1');
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses, pushing nothing, when a detail is left in a file it can\'t scrub or in a file\'s name', () => {
    // A binary file (it holds a NUL) is never rewritten, so the email in it stays.
    const base = project({ 'assets/logo.bin': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(OWNER)]), [`notes/to ${OWNER}.txt`]: 'plain' });
    const { pushes, push } = recorder();
    const { code, errors } = publish(base, github(), { push });
    expect(code).toBe(1);
    expect(pushes).toEqual([]);
    expect(errors).toContain('assets/logo.bin');
    // The name's detail is redacted: the report names the file, never the detail.
    expect(errors).toContain(`notes/to ${REDACTED as string}.txt`);
    expect(errors).not.toContain(OWNER);
    // The files it could scrub are not reported.
    expect(errors).not.toContain('README.md');
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses the name git is configured with, in a file or a file\'s name, but not the GitHub account\'s or the publisher\'s', () => {
    const base = project({
      'docs/credits.md': 'By Tenuvah Designs, at https://github.com/sckid1108/Prysmix\n',
      'docs/thanks.md': 'Thanks to Planted Name.\n',
      'notes/Planted Name.txt': 'plain',
    });
    const configure = (name: string) => runner(base)(['config', 'user.name', name]);
    const { pushes, push } = recorder();
    const remote = github();

    // The two public names are never details, though the files hold them.
    for (const name of ['sckid1108', 'Tenuvah Designs']) {
      configure(name);
      expect(publish(base, remote, { push, args: ['--dry-run'] }).code, name).toBe(0);
    }

    configure('Planted Name');
    const { code, errors } = publish(base, remote, { push });
    expect(code).toBe(1);
    expect(errors).toContain('docs/thanks.md');
    expect(errors).toContain(`notes/${REDACTED as string}.txt`);
    expect(errors).not.toContain('docs/credits.md');
    expect(errors).not.toContain('Planted Name');
    expect(pushes).toEqual([]);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses, pushing nothing, when it finds no email to scrub', () => {
    // Only public addresses in the history and config, and no human: records.
    const base = repo('project', PUBLIC, { 'README.md': 'nothing personal\n' });
    const { pushes, push } = recorder();
    const { code, errors } = publish(base, github(), { push });
    expect(code).toBe(1);
    expect(pushes).toEqual([]);
    expect(errors).toMatch(/Found no email address to scrub/);
  }, GIT_TEST_TIMEOUT_MS);
});

describe('the git the publish runs against GitHub', () => {
  it('fetches master, and pushes the commit to refs/heads/master without forcing', () => {
    const calls: string[][] = [];
    const git: Git = (args) => {
      calls.push(args);
      return Buffer.alloc(0);
    };
    const url = 'https://github.com/example/repo.git';
    defaultFetch(git, url, 'master');
    defaultPush(git, url, '0123abc');
    // Exactly these: no --force, and no + on the refspec.
    expect(calls).toEqual([
      ['fetch', '--quiet', '--no-tags', url, 'master'],
      ['push', '--quiet', url, '0123abc:refs/heads/master'],
    ]);
  });
});

describe('scrub and verify', () => {
  it('finds a profile path with either slash, and only for that user', () => {
    const [own = /^$/, ...usual] = profiles(HOME, USER).map((p) => new RegExp(p, 'i'));
    expect(own.test('C:/Users/planteduser/x')).toBe(true);
    expect(usual.some((p) => p.test('/Users/planteduser'))).toBe(true);
    expect([own, ...usual].some((p) => p.test('/home/planteduser2'))).toBe(false);
  });

  it('leaves a file with no details as it was, and a clean folder passes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prysmix-scrub-'));
    made.push(dir);
    const clean = 'Ünïcode text with someone@users.noreply.github.com\r\n';
    writeFileSync(join(dir, 'a.txt'), clean);
    writeFileSync(join(dir, 'b.txt'), `é ${OWNER} é`);
    const details: Details = { emails: [OWNER], names: [], profiles: [] };
    expect(scrubDir(dir, [{ path: 'a.txt', mode: 0o100644 }, { path: 'b.txt', mode: 0o100644 }], details)).toEqual(['b.txt']);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe(clean);
    expect(readFileSync(join(dir, 'b.txt'), 'utf8')).toBe('é owner é');
    expect(verifyDir(dir, details)).toEqual([]);
  });
});
