import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: plain Node scripts with no type declarations
import { cleanExport, profilePatterns, REDACTED, scrub, verify } from '../../scripts/publish/clean.js';
// @ts-expect-error: plain Node scripts with no type declarations
import { fetchBranch, pushCommit } from '../../scripts/publish/index.js';
import { type Git, GIT_TEST_TIMEOUT_MS, github, HOME, OWNER, PROJECT, project, PUBLIC, publish, runner, scratch, setIdentity, text, tipOf, useFixtures, USER } from './publish-fixtures';

type Remote = (git: Git, remote: string, what: string) => void;
interface Details { emails: string[]; names: string[]; profiles: string[] }
const defaultFetch = fetchBranch as Remote;
const defaultPush = pushCommit as Remote;
const scrubDir = scrub as (dir: string, files: { path: string; mode: number }[], details: Details) => string[];
const verifyDir = verify as (dir: string, details: Details) => string[];
const profiles = profilePatterns as (homedir: string, username: string) => string[];
const exportClean = cleanExport as (options: Record<string, unknown>) => { leftIn: string[] };

let base = '';
let remote = '';
useFixtures(() => {
  base = project(PROJECT);
  writeFileSync(join(base, 'src', 'app.ts'), 'edited after the commit');
  writeFileSync(join(base, 'untracked.txt'), 'untracked');
  remote = github({ 'README.md': 'an earlier publish\n' }, 'Tenuvah Designs', 'Publish abc1234 of master');
});

/** Everything about the local repository that a publish must leave as it was. */
const state = (dir: string): string => [
  text(runner(dir)(['for-each-ref', '--format=%(refname) %(objectname)'])), text(runner(dir)(['status', '--porcelain'])), readFileSync(join(dir, '.git', 'config'), 'utf8'),
].join('\n--\n');

describe('the publish', () => {
  it('pushes one commit by Tenuvah Designs on top of GitHub master, with master\'s committed files scrubbed', () => {
    const before = state(base);
    const short = text(runner(base)(['rev-parse', '--short', 'master'])).trim();
    let meta = '';
    let files: Record<string, string> = {};
    const { code, errors, pushes } = publish(base, remote, [], { look: (git, commit) => {
      meta = text(git(['show', '--no-patch', '--format=%an <%ae>|%cn <%ce>|%s|%P', commit])).trim();
      const names = text(git(['ls-tree', '-r', '--name-only', commit])).trim().split('\n');
      files = Object.fromEntries(names.map((name) => [name, text(git(['show', `${commit}:${name}`]))]));
    } });
    expect([code, errors, pushes.length]).toEqual([0, '', 1]);
    expect(meta).toBe(`Tenuvah Designs <sckid1108@users.noreply.github.com>|Tenuvah Designs <sckid1108@users.noreply.github.com>|Publish ${short} of master|${tipOf(remote)}`);
    // master's committed files, not the working tree's edits or untracked files.
    expect(files).toEqual({
      'README.md': 'Mail owner or owner.\nLogs in ~\\AppData, ~/x and ~/y.\nJSON: "~\\\\z". Not C:\\Users\\planteduser2.\n',
      // An approver's email is found in agentos/ records though it is in no commit; the AI's stays.
      'agentos/plan.md': 'verified:\n- by: human:owner\n- by: human:owner\nCo-Authored-By: Claude <noreply@anthropic.com>\n',
      'src/app.ts': 'committed',
    });
    expect(state(base)).toBe(before);
  }, GIT_TEST_TIMEOUT_MS);

  it('with --dry-run prints the commit it would push, and pushes nothing', () => {
    const { code, logs, pushes } = publish(base, remote, ['--dry-run']);
    expect([code, pushes]).toEqual([0, []]);
    expect(logs).toMatch(/^commit [0-9a-f]{40}$/m);
    expect(logs).toContain('Author:    Tenuvah Designs <sckid1108@users.noreply.github.com>');
    expect(logs).toMatch(/Publish [0-9a-f]+ of master/);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses, pushing nothing, when a detail is left in a file it can\'t scrub or in a file\'s name', () => {
    // A binary file (it holds a NUL) is never rewritten, so the email in it stays.
    const held = project({ ...PROJECT, 'assets/logo.bin': Buffer.concat([Buffer.from([0, 1, 2]), Buffer.from(OWNER)]), [`notes/to ${OWNER}.txt`]: 'plain' });
    const { code, errors, pushes } = publish(held, remote);
    expect([code, pushes]).toEqual([1, []]);
    expect(errors).toContain('assets/logo.bin');
    // The name's detail is redacted: the report names the file, never the detail.
    expect(errors).toContain(`notes/to ${REDACTED as string}.txt`);
    expect(errors).not.toContain(OWNER);
    // The files it could scrub are not reported.
    expect(errors).not.toContain('README.md');
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses, pushing nothing, when it finds no email to scrub', () => {
    // Only public addresses in the history and config, and no human: records.
    const { code, errors, pushes } = publish(project({ 'README.md': 'nothing personal\n' }, PUBLIC), remote);
    expect([code, pushes]).toEqual([1, []]);
    expect(errors).toMatch(/Found no email address to scrub/);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses the name git is configured with, in a file or a file\'s name, but not the GitHub account\'s or the publisher\'s', () => {
    const named = project({
      'docs/credits.md': `By Tenuvah Designs, at https://github.com/sckid1108/Prysmix\n${OWNER}\n`, 'docs/thanks.md': 'Thanks to Planted Name.\n', 'notes/Planted Name.txt': 'plain',
    });
    const leftIn = (name: string): string[] => {
      setIdentity(named, name, OWNER);
      return exportClean({ git: runner(named), ref: 'master', dir: scratch(), homedir: HOME, username: USER }).leftIn;
    };
    // The two public names are never details, though the files hold them.
    expect([leftIn('sckid1108'), leftIn('Tenuvah Designs')]).toEqual([[], []]);
    expect(leftIn('Planted Name')).toEqual(['docs/thanks.md', `notes/${REDACTED as string}.txt`]);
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
    const dir = scratch();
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
