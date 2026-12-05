// The cleaned export behind every public copy of Prysmix (spec/requirements/packaging): the GitHub
// publish (scripts/publish) and npm run package's source zip (scripts/package) both
//   1. export a commit's files with `git archive`, never the working tree or git-ignored files,
//   2. find this machine's personal details at run time (nothing personal is written down anywhere),
//   3. scrub them out of every text file, and
//   4. verify, failing closed, that none is left in any file's contents or name.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir as osHomedir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';

/** Addresses that are public on purpose, and never scrubbed: GitHub's no-reply ones and the AI co-author's. */
function isPublicEmail(email) {
  const lower = email.toLowerCase();
  return lower.endsWith('@users.noreply.github.com') || lower === 'noreply@anthropic.com';
}

/** Where the cleaned copy is published, and who its commits are by. */
export const GITHUB_URL = 'https://github.com/sckid1108/Prysmix';
export const PUBLISHER = { name: 'Tenuvah Designs', email: 'sckid1108@users.noreply.github.com' };
/** Names that are public on purpose: the GitHub account in GITHUB_URL, and the publisher's. */
const PUBLIC_NAMES = [new URL(GITHUB_URL).pathname.split('/')[1] ?? '', PUBLISHER.name].map((n) => n.toLowerCase());

/** What a profile path such as C:\Users\<name> or /home/<name> becomes. */
const PROFILE_PLACEHOLDER = '~';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const HUMAN_RECORD = new RegExp(`human:(${EMAIL.source})`, 'g');

/**
 * Texts are searched as latin1, which maps each byte to one character and back, so a file's UTF-8
 * survives a replacement; a detail is turned into the same form.
 */
const latin = (text) => Buffer.from(text, 'utf8').toString('latin1');

/**
 * Runs git in cwd and returns its stdout as a Buffer; throws if git exits not 0.
 * `input` is written to its stdin and `env` is added to the environment.
 */
export function gitRunner(cwd) {
  return (args, { input, env } = {}) =>
    execFileSync('git', args, {
      cwd,
      input,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 1024 * 1024 * 1024,
    });
}

/** A tar archive's files as [{ path, mode, data }]. A symlink's data is its target, as git stores it. */
function readTar(buffer) {
  const files = [];
  let longPath = null;
  for (let at = 0; at + 512 <= buffer.length; ) {
    const header = buffer.subarray(at, at + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, length) => header.toString('utf8', start, start + length).replace(/\0.*$/s, '');
    const size = parseInt(field(124, 12).trim() || '0', 8);
    const type = field(156, 1) || '0';
    const data = buffer.subarray(at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      // A pax header: git uses its path= record for paths too long for the ustar fields.
      longPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString('utf8'))?.[1] ?? null;
      continue;
    }
    if (type === 'g') continue; // git's global header, which holds only the commit's hash
    const prefix = field(345, 155);
    const path = longPath ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    longPath = null;
    if (type === '0' || type === '7') files.push({ path, mode: parseInt(field(100, 8), 8) & 0o111 ? 0o100755 : 0o100644, data });
    else if (type === '2') files.push({ path, mode: 0o120000, data: Buffer.from(field(157, 100)) });
  }
  return files;
}

/**
 * Writes the committed files of `ref` (as `git archive` exports them) into `dir`, and returns them as
 * [{ path, mode }] with git's file modes, since a Windows folder can't hold them. Line endings are left
 * as committed, so each file is byte-for-byte its blob; a symlink is written as a file holding its target.
 */
function exportTree(git, ref, dir) {
  const tar = git(['-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', ref]);
  const files = readTar(tar);
  for (const { path, data } of files) {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  return files.map(({ path, mode }) => ({ path, mode }));
}

function escape(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The output of a git command as trimmed lines, or none if git fails (an unset config key, say). */
function lines(git, args) {
  try {
    return git(args).toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

/** Every text file's contents under `dir/agentos`, for the human:<email> approval records. */
function agentosTexts(dir, files) {
  return files.filter((f) => f.path.startsWith('agentos/')).map((f) => readFileSync(join(dir, f.path)))
    .filter((data) => !data.includes(0)).map((data) => data.toString('utf8'));
}

/**
 * Finds the personal details on this machine: every author and committer email in the local history,
 * the email of every human:<email> record in the export's agentos/, git's user.email and user.name,
 * and the OS profile folder and user name. Public addresses and names are left out.
 * Returns { emails, names, profiles }, where profiles are regex sources for the profile paths.
 */
function findDetails({ git, dir, files, homedir = osHomedir(), username = userInfo().username }) {
  const found = [
    ...lines(git, ['log', '--all', '--format=%ae%n%ce']),
    ...lines(git, ['config', 'user.email']),
    ...agentosTexts(dir, files).flatMap((text) => [...text.matchAll(HUMAN_RECORD)].map((m) => m[1] ?? '')),
  ];
  const emails = [...new Map(found.filter((e) => EMAIL.test(e) && !isPublicEmail(e)).map((e) => [e.toLowerCase(), e])).values()]
    // Longest first, so an address inside a longer one can't break it in two.
    .sort((a, b) => b.length - a.length);
  const names = lines(git, ['config', 'user.name']).filter((n) => !PUBLIC_NAMES.includes(n.toLowerCase()));
  return { emails, names, profiles: profilePatterns(homedir, username) };
}

/**
 * Regex sources for this machine's profile folder and the usual profile paths of its user, with either
 * slash (and doubled ones, as in JSON) between the parts: C:\Users\<name>, /home/<name>, /Users/<name>.
 */
export function profilePatterns(homedir, username) {
  const sep = '[\\\\/]+';
  const end = '(?![A-Za-z0-9._-])';
  const patterns = [];
  const parts = homedir.split(/[\\/]+/).filter(Boolean).map((p) => escape(latin(p)));
  // A home folder deeper than the root of a drive or of the file system, so the pattern means one user.
  if (parts.length >= 2) {
    const drive = /^[A-Za-z]:$/.test(parts[0] ?? '');
    patterns.push(`${drive ? '' : sep}${parts.join(sep)}${end}`);
  }
  if (username) {
    const user = escape(latin(username));
    patterns.push(`[A-Za-z]:${sep}Users${sep}${user}${end}`, `${sep}home${sep}${user}${end}`, `${sep}Users${sep}${user}${end}`);
  }
  return patterns;
}

/**
 * The scrub's [regex, replacement] pairs, in the order they are applied. An email becomes owner, which
 * makes a human:<email> record human:owner.
 */
function rules({ emails, profiles }) {
  return [
    ...emails.map((e) => [new RegExp(escape(latin(e)), 'gi'), 'owner']),
    ...profiles.map((p) => [new RegExp(p, 'gi'), PROFILE_PLACEHOLDER]),
  ];
}

/**
 * Replaces the details in every text file (one without a NUL byte) of the export: human:<email> becomes
 * human:owner, another found email becomes owner, and a profile path becomes PROFILE_PLACEHOLDER.
 * Names are not replaced, only refused by verify(). Returns the paths of the files it changed.
 */
export function scrub(dir, files, details) {
  const changed = [];
  const replacements = rules(details);
  for (const { path } of files) {
    const file = join(dir, path);
    const data = readFileSync(file);
    if (data.includes(0)) continue;
    const before = data.toString('latin1');
    const after = replacements.reduce((text, [pattern, by]) => text.replace(pattern, by), before);
    if (after !== before) {
      writeFileSync(file, Buffer.from(after, 'latin1'));
      changed.push(path);
    }
  }
  return changed;
}

/** Every path under dir, relative and with "/", folders left out. */
function walk(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]);
}

/** What stands in for a detail in a path verify() reports, so the report never prints one. */
export const REDACTED = '<personal detail>';

/**
 * The paths of the files under dir whose contents (text or not) or path still hold a detail, sorted,
 * with any detail in a path replaced by REDACTED. Empty means the export is clean.
 */
export function verify(dir, details) {
  const patterns = [
    ...rules(details).map(([pattern]) => pattern.source),
    ...details.names.map((n) => `(?<![A-Za-z0-9])${escape(latin(n))}(?![A-Za-z0-9])`),
  ].map((source) => new RegExp(source, 'gi'));
  const holds = (text) => patterns.some((p) => text.search(p) >= 0);
  const redact = (text) => patterns.reduce((t, p) => t.replace(p, REDACTED), text);
  return walk(dir)
    .map((path) => [path, latin(path)])
    .filter(([path, name]) => holds(name) || holds(readFileSync(join(dir, path)).toString('latin1')))
    .map(([, name]) => Buffer.from(redact(name), 'latin1').toString('utf8'))
    .sort();
}

/**
 * Steps 1 to 4 for `ref`: exports it into dir, finds the details, scrubs and verifies.
 * Returns { files, details, scrubbed, leftIn }; leftIn lists the files that failed the check.
 */
export function cleanExport({ git, ref, dir, homedir, username }) {
  const files = exportTree(git, ref, dir);
  const details = findDetails({ git, dir, files, homedir, username });
  const scrubbed = scrub(dir, files, details);
  return { files, details, scrubbed, leftIn: verify(dir, details) };
}
