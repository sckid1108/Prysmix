import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, vi } from 'vitest';
// @ts-expect-error: plain Node scripts with no type declarations
import { gitRunner } from '../../scripts/publish/clean.js';
// @ts-expect-error: plain Node scripts with no type declarations
import { main } from '../../scripts/publish/index.js';

/*
 * A project and its copy on GitHub, for the tests of the publish, which run it with git itself. Every git that is
 * started takes a good part of a second on a Windows machine that scans it, and one after another they were most of
 * what the whole suite took. So the repositories are made once for each test file and copied for each test, and what
 * only sets a test up, such as a commit made on GitHub, is one command or a file written, not the ten git would take.
 */
export type Git = (args: string[], options?: { input?: string; env?: Record<string, string> }) => Buffer;
const run = main as (options: Record<string, unknown>) => number;
export const runner = gitRunner as (cwd: string) => Git;

/**
 * Made-up details planted in the fixtures. None is anyone's: example.invalid can't be a real domain,
 * and the "machine" these tests pass as homedir and username is not the one they run on.
 */
export const OWNER = 'planted.owner@example.invalid';
export const APPROVER = 'planted.approver@example.invalid';
export const HOME = 'C:\\Users\\planteduser';
export const USER = 'planteduser';
export const PUBLIC = 'someone@users.noreply.github.com';

/** Spawning git is slow on a loaded Windows check machine; 30 s still fails a real hang. */
export const GIT_TEST_TIMEOUT_MS = 30_000;

export const text = (buffer: Buffer): string => buffer.toString('utf8');

type Files = Record<string, string | Buffer>;
let home = '';
let count = 0;
/** Where a test keeps something of its own. */
export const scratch = (): string => mkdtempSync(join(home, 'scratch-'));

function writeAll(dir: string, files: Files): void {
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
}

/** Writes who commits in the repository at `dir`, as `git config` would. */
export function setIdentity(dir: string, name: string, email: string): void {
  const file = join(dir, '.git', 'config');
  writeFileSync(file, `${readFileSync(file, 'utf8').replace(/\[user\][^[]*/, '')}[user]\n\tname = ${name}\n\temail = ${email}\n`);
}

/** A repository with a working tree, holding `files`, committed to as `email`. */
export function project(files: Files, email = OWNER): string {
  const dir = join(home, `project-${String(count++)}`);
  mkdirSync(dir);
  const git = runner(dir);
  git(['init', '--quiet', '--initial-branch=master']);
  setIdentity(dir, 'Fixture Committer', email);
  writeAll(dir, files);
  git(['add', '--all']);
  git(['commit', '--quiet', '-m', 'fixture']);
  return dir;
}

/** One commit for `git fast-import`, on top of master if it is there already. */
function commitText(who: string, message: string, files: Files, onTop: boolean): string {
  const data = (value: string | Buffer): string => `data ${String(Buffer.byteLength(value))}\n${value.toString()}\n`;
  return `commit refs/heads/master\ncommitter ${who} <${PUBLIC}> 1700000000 +0000\n${data(message)}${onTop ? 'from refs/heads/master^0\n' : ''}`
    + Object.entries(files).map(([path, value]) => `M 100644 inline ${path}\n${data(value)}`).join('');
}

/** A bare repository, as GitHub's is, whose master has one commit. */
export function github(files: Files, who: string, message: string): string {
  const dir = join(home, `github-${String(count++)}.git`);
  mkdirSync(dir);
  runner(dir)(['init', '--quiet', '--bare', '--initial-branch=master']);
  runner(dir)(['fast-import', '--quiet'], { input: commitText(who, message, files, false) });
  return dir;
}

/** Commits on GitHub's master by someone else, each adding or changing files, as edits in GitHub's web editor would be. */
export function onGitHub(remote: string, ...commits: Files[]): void {
  runner(remote)(['fast-import', '--quiet'], { input: commits.map((files, i) => commitText('Someone Else', 'Edited on GitHub', files, i === 0)).join('') });
}

/** The commit GitHub's master is at. */
export const tipOf = (remote: string): string => readFileSync(join(remote, 'refs', 'heads', 'master'), 'utf8').trim();

/** Commits `files` to the local project's master, leaving its other uncommitted work as it was. */
export function commitTo(base: string, files: Record<string, string>): void {
  writeAll(base, files);
  runner(base)(['add', '--', ...Object.keys(files)]);
  runner(base)(['commit', '--quiet', '-m', 'more work']);
}

/** The local project's files: they hold the planted details. */
export const PROJECT: Files = {
  'README.md': `Mail ${OWNER} or ${OWNER.toUpperCase()}.\nLogs in C:\\Users\\planteduser\\AppData, c:/users/planteduser/x and /home/planteduser/y.\nJSON: "C:\\\\Users\\\\planteduser\\\\z". Not C:\\Users\\planteduser2.\n`,
  'agentos/plan.md': `verified:\n- by: human:${APPROVER}\n- by: human:${OWNER}\nCo-Authored-By: Claude <noreply@anthropic.com>\n`,
  'src/app.ts': 'committed',
};

export interface Outcome { code: number; logs: string; errors: string; pushes: string[] }
/** What a push was asked to send can be looked at before the throwaway repository goes: `look` is given its git and the commit. */
type Look = (git: Git, commit: string) => void;

/**
 * Publishes `base` to `remote`. git's own transport to GitHub is stood in for, as to a local repository Git for Windows
 * starts its other half through MSYS sh, which the check machine's sandbox sometimes can't start: the throwaway
 * repository is given GitHub's objects to read from, and a push, unless `keeps` is false, copies its own to GitHub.
 */
export function publish(base: string, remote: string, args: string[] = [], { keeps = false, look }: { keeps?: boolean; look?: Look } = {}): Outcome {
  const [logs, errors, pushes]: string[][] = [[], [], []];
  let work = '';
  const code = run({
    base, remote, args, homedir: HOME, username: USER,
    gitIn: (dir: string) => { work = join(dir, '.git'); return runner(dir); },
    fetch: (_git: Git, from: string, branch: string) => {
      mkdirSync(join(work, 'objects', 'info'), { recursive: true });
      writeFileSync(join(work, 'objects', 'info', 'alternates'), `${join(from, 'objects').replaceAll('\\', '/')}\n`);
      writeFileSync(join(work, 'FETCH_HEAD'), `${readFileSync(join(from, 'refs', 'heads', branch), 'utf8').trim()}\t\tbranch '${branch}'\n`);
    },
    push: (git: Git, to: string, commit: string) => {
      pushes?.push(commit);
      look?.(git, commit);
      if (!keeps) return;
      // As GitHub does of a push that isn't forced.
      if (text(git(['rev-parse', `${commit}^`])).trim() !== tipOf(to)) throw new Error('non-fast-forward');
      cpSync(join(work, 'objects'), join(to, 'objects'), { recursive: true, filter: (path) => !/[\\/]info$/.test(path), force: false });
      writeFileSync(join(to, 'refs', 'heads', 'master'), `${commit}\n`);
    },
    log: (line: string) => logs?.push(line), fail: (message: string) => errors?.push(message),
  });
  return { code, logs: (logs ?? []).join('\n'), errors: (errors ?? []).join('\n'), pushes: pushes ?? [] };
}

/** A copy of a repository, for one test to change. */
export function copyOf(dir: string): string {
  const copy = join(home, `copy-${String(count++)}${dir.endsWith('.git') ? '.git' : ''}`);
  cpSync(dir, copy, { recursive: true });
  return copy;
}

/** Sets up what every git these tests start sees, the script's included: only the fixtures' own config, and no identity from outside. */
export function useFixtures(make: () => void): void {
  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), 'prysmix-publish-test-'));
    const globalConfig = join(home, 'gitconfig');
    writeFileSync(globalConfig, '[core]\n\tautocrlf = false\n[commit]\n\tgpgsign = false\n');
    vi.stubEnv('GIT_CONFIG_GLOBAL', globalConfig);
    vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
    for (const name of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) vi.stubEnv(name, undefined);
    make();
  }, 2 * GIT_TEST_TIMEOUT_MS);
  afterAll(() => {
    vi.unstubAllEnvs();
    if (existsSync(home)) rmSync(home, { recursive: true, force: true });
  });
}
