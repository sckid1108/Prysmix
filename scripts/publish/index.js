// node scripts/publish/index.js [--dry-run]: publishes a cleaned copy of master to GitHub
// (spec/requirements/packaging, Publishing). It exports master's committed files, scrubs this
// machine's personal details out of them and checks none is left (scripts/publish/clean.js), then
// commits the result as one commit on top of GitHub's master and pushes it, never forcing.
// All of that happens in a temp folder with its own throwaway repository: the local repository gets
// no commits, branches, remotes or config. With --dry-run it stops before the push and prints the
// commit it would push.
// It refuses to push over changes made on GitHub since the last publish (a file added or edited
// there) that the export would undo, listing them, unless --allow-remote-changes is given: bring
// them into the local master first. What GitHub had at the last publish is what that is told by, so
// where there has been none, it pushes only with --first-publish.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cleanExport, GITHUB_URL, gitRunner, PUBLISHER } from './clean.js';

const root = fileURLToPath(new URL('../..', import.meta.url));

const BRANCH = 'master';

/** The publish commit's message, naming the master commit it was made from. */
function message(shortHash) {
  return `Publish ${shortHash} of master`;
}

/** Fetches the remote's `branch` into the throwaway repository, as its FETCH_HEAD. */
export function fetchBranch(git, remote, branch) {
  git(['fetch', '--quiet', '--no-tags', remote, branch]);
}

/** Pushes `commit` from the throwaway repository to the remote's master, without forcing. */
export function pushCommit(git, remote, commit) {
  git(['push', '--quiet', remote, `${commit}:refs/heads/${BRANCH}`]);
}

/**
 * Commits the export in `dir` (whose files and git modes are `files`) on top of the remote's master,
 * in a new repository at `work`. Returns { commit, parent } where commit is null if the tree is
 * unchanged. Files are hashed as they are, with no line-ending conversion, so a file is its blob.
 */
function commitExport({ git, workGit, fetch, work, remote, dir, files, shortHash }) {
  git(['init', '--quiet', work]);
  fetch(workGit, remote, BRANCH);
  const parent = workGit(['rev-parse', 'FETCH_HEAD']).toString('utf8').trim();
  const hashes = workGit(['hash-object', '-w', '--no-filters', '--stdin-paths'], {
    input: files.map((f) => join(dir, f.path)).join('\n'),
  }).toString('utf8').trim().split('\n');
  const index = files.map((f, i) => `${f.mode.toString(8)} ${hashes[i] ?? ''}\t${f.path}`).join('\n');
  workGit(['update-index', '--add', '--index-info'], { input: `${index}\n` });
  const tree = workGit(['write-tree']).toString('utf8').trim();
  if (tree === workGit(['rev-parse', `${parent}^{tree}`]).toString('utf8').trim()) return { commit: null, parent, tree };
  const env = {
    GIT_AUTHOR_NAME: PUBLISHER.name,
    GIT_AUTHOR_EMAIL: PUBLISHER.email,
    GIT_COMMITTER_NAME: PUBLISHER.name,
    GIT_COMMITTER_EMAIL: PUBLISHER.email,
  };
  const commit = workGit(['commit-tree', tree, '-p', parent, '-m', message(shortHash)], { env }).toString('utf8').trim();
  return { commit, parent, tree };
}

/** Lines of a git command's output, without empty ones. */
const lines = (buffer) => buffer.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);

/**
 * The files GitHub's master (`tip`) changed since the last publish that the export (`tree`)
 * would undo: changed there since that publish, and different in the export from what GitHub
 * has now. Null if no earlier publish is in GitHub's history, all of it, as then there is
 * nothing to compare with. Publishes go straight onto master, so only its first parents are
 * looked through.
 */
export function remoteChangesUndone(workGit, tip, tree) {
  const last = lines(workGit(['log', '--first-parent', `--author=${PUBLISHER.name}`, '--format=%H%x09%an%x09%s', tip]))
    .map((line) => line.split('\t'))
    .find(([, author, subject]) => author === PUBLISHER.name && /^Publish [0-9a-f]+ of master$/.test(subject ?? ''));
  if (!last) return null;
  const changedThere = new Set(lines(workGit(['diff', '--name-only', '--no-renames', last[0], tip])));
  return lines(workGit(['diff', '--name-only', '--no-renames', tip, tree])).filter((path) => changedThere.has(path));
}

/**
 * Publishes and resolves with the exit code. Everything it touches can be replaced for tests: git (for
 * the local repository), gitIn (a runner for the throwaway repository's folder), fetch, push, the temp
 * folder, the remote and the details' sources.
 */
export function main({
  base = root,
  args = process.argv.slice(2),
  remote = GITHUB_URL,
  git = gitRunner(base),
  gitIn = gitRunner,
  fetch = fetchBranch,
  push = pushCommit,
  makeTemp = () => mkdtempSync(join(tmpdir(), 'prysmix-publish-')),
  homedir,
  username,
  log = console.log,
  fail = console.error,
} = {}) {
  const dryRun = args.includes('--dry-run');
  const allowRemoteChanges = args.includes('--allow-remote-changes');
  const firstPublish = args.includes('--first-publish');
  const temp = makeTemp();
  try {
    const hash = git(['rev-parse', '--verify', `${BRANCH}^{commit}`]).toString('utf8').trim();
    const shortHash = git(['rev-parse', '--short', hash]).toString('utf8').trim();
    const dir = join(temp, 'export');
    const { files, details, scrubbed, leftIn } = cleanExport({ git, ref: hash, dir, homedir, username });
    if (details.emails.length === 0) {
      fail('Found no email address to scrub in the history, git config or agentos/: this is the wrong place to publish from. Nothing was pushed.');
      return 1;
    }
    log(`Exported ${String(files.length)} files of ${BRANCH} (${shortHash}); scrubbed ${String(scrubbed.length)}.`);
    if (leftIn.length) {
      fail(`Personal details are still in these files, so nothing was pushed:\n${leftIn.map((p) => `  ${p}`).join('\n')}`);
      return 1;
    }
    const work = join(temp, 'work');
    const workGit = gitIn(work);
    const { commit, parent, tree } = commitExport({ git, workGit, fetch, work, remote, dir, files, shortHash });
    const undone = commit ? remoteChangesUndone(workGit, parent, tree) : [];
    if (undone === null) {
      if (!firstPublish) {
        fail(`No earlier publish is in GitHub's ${BRANCH}, so there is no telling which of its files this one would undo changes to. If it has never been published to, run again with --first-publish. Nothing was pushed.`);
        return 1;
      }
      log(`No earlier publish is in GitHub's ${BRANCH}: this is the first (--first-publish).`);
    }
    if (undone?.length) {
      const list = undone.map((p) => `  ${p}`).join('\n');
      if (!allowRemoteChanges) {
        fail(`These files were changed on GitHub since the last publish, and this publish would undo that:\n${list}\nBring the changes into the local ${BRANCH}, or run again with --allow-remote-changes to replace them. Nothing was pushed.`);
        return 1;
      }
      log(`Replacing changes made on GitHub since the last publish (--allow-remote-changes):\n${list}`);
    }
    if (!commit) {
      log(`Nothing changed: GitHub's ${BRANCH} already holds this export. Nothing was pushed.`);
      return 0;
    }
    const shown = workGit(['show', '--no-patch', '--format=commit %H%nAuthor:    %an <%ae>%nCommitter: %cn <%ce>%n%n    %s', commit]).toString('utf8');
    const stat = workGit(['diff', '--shortstat', parent, commit]).toString('utf8').trim();
    if (dryRun) {
      log(`Dry run: this commit would be pushed to ${remote} ${BRANCH}:\n${shown}\n${stat}`);
      return 0;
    }
    push(workGit, remote, commit);
    log(`Pushed to ${remote} ${BRANCH}:\n${shown}\n${stat}`);
    return 0;
  } catch (err) {
    fail(`Publish failed, and nothing was pushed: ${err instanceof Error ? err.message : String(err)}`);
    return 1;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main();
}
