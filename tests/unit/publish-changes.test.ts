import { describe, expect, it } from 'vitest';
import { commitTo, copyOf, GIT_TEST_TIMEOUT_MS, github, onGitHub, type Outcome, PROJECT, project, publish, runner, text, tipOf, useFixtures } from './publish-fixtures';

/** The project, and GitHub before and after a first run of the publish, which is itself looked at below. */
let base = '';
let before = '';
let after = '';
let first: Outcome;
useFixtures(() => {
  base = project(PROJECT);
  before = github({ 'README.md': 'an earlier publish\n' }, 'Tenuvah Designs', 'Publish abc1234 of master');
  after = copyOf(before);
  first = publish(base, after, [], { keeps: true });
});

describe('a publish after another', () => {
  it('pushes nothing where nothing has changed since the last one landed on GitHub\'s master', () => {
    expect([first.code, first.errors, first.pushes]).toEqual([0, '', [tipOf(after)]]);
    expect(text(runner(after)(['log', '--format=%s|%an', 'master'])).trim().split('\n')).toEqual([expect.stringMatching(/^Publish [0-9a-f]+ of master\|Tenuvah Designs$/), 'Publish abc1234 of master|Tenuvah Designs']);
    const again = publish(base, after);
    expect([again.code, again.pushes]).toEqual([0, []]);
    expect(again.logs).toMatch(/Nothing changed/);
  }, GIT_TEST_TIMEOUT_MS);

  it('refuses to undo a file added or edited on GitHub since the last one, unless told to', () => {
    const [local, remote] = [copyOf(base), copyOf(after)];
    // On GitHub: a funding file added, and the README edited, by someone else. Locally, master moves on without them.
    onGitHub(remote, { '.github/FUNDING.yml': 'github: someone\n', 'README.md': 'edited on GitHub\n' });
    commitTo(local, { 'src/new.ts': 'new' });
    // To say that it is the first publish doesn't get past them.
    const refused = publish(local, remote, ['--first-publish']);
    expect([refused.code, refused.pushes]).toEqual([1, []]);
    expect(refused.errors).toContain('.github/FUNDING.yml');
    expect(refused.errors).toContain('README.md');
    expect(refused.errors).not.toContain('src/new.ts');

    const forced = publish(local, remote, ['--allow-remote-changes']);
    expect([forced.code, forced.pushes.length]).toEqual([0, 1]);
    expect(forced.logs).toContain('.github/FUNDING.yml');
  }, GIT_TEST_TIMEOUT_MS);

  it('goes over changes made on GitHub once the local master holds them too', () => {
    const [local, remote] = [copyOf(base), copyOf(after)];
    onGitHub(remote, { '.github/FUNDING.yml': 'github: someone\n' });
    commitTo(local, { '.github/FUNDING.yml': 'github: someone\n', 'src/new.ts': 'new' });
    const { code, errors, pushes } = publish(local, remote);
    expect([code, errors, pushes.length]).toEqual([0, '', 1]);
  }, GIT_TEST_TIMEOUT_MS);

  it('finds the last one however many commits there have been on GitHub since, and still refuses to undo them', () => {
    const remote = copyOf(before);
    onGitHub(remote, ...Array.from({ length: 520 }, (_, i) => ({ 'CHANGES.md': `change ${String(i)}\n`, ...(i === 519 ? { 'only-on-github.md': 'kept' } : {}) })));
    const { code, errors, pushes } = publish(base, remote);
    expect([code, pushes]).toEqual([1, []]);
    expect(errors).toContain('only-on-github.md');
  }, GIT_TEST_TIMEOUT_MS);

  it('pushes nothing where GitHub has never been published to, unless it is told that this is the first time', () => {
    const remote = github({ 'README.md': 'made by hand\n', 'theirs.md': 'x' }, 'Someone Else', 'Initial commit');
    const refused = publish(base, remote);
    expect([refused.code, refused.pushes]).toEqual([1, []]);
    expect(refused.errors).toContain('--first-publish');
    const told = publish(base, remote, ['--first-publish']);
    expect([told.code, told.pushes.length]).toEqual([0, 1]);
  }, GIT_TEST_TIMEOUT_MS);
});
