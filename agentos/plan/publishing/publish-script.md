---
type: Plan Step
title: Publish script and hygiene tests
status: draft
delivers:
- spec/requirements/packaging
- spec/summary
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:59:37Z'
verified:
- by: human:owner
  at: '2026-12-04T22:27:00Z'
- by: human:owner
  at: '2026-12-04T22:29:10Z'
- by: human:owner
  at: '2026-12-04T22:59:47Z'
---

# Publish script and hygiene tests

The cleaned publish to https://github.com/sckid1108/Prysmix has so far been two hand-written one-click commands. This step makes it a reviewed, tested script, and adds the README hygiene tests that GitHub README and licence didn't add. The same cleaned export also makes `npm run package`'s source zip (`spec/requirements/packaging`, Building).

- **`scripts/publish/index.js`**, run as `node scripts/publish/index.js` from the project folder, by the human with one click:
  1. **Export:** writes `master`'s committed files (as `git archive` of `master`) to a temp folder. Never the working tree, never git-ignored files.
  2. **Find the personal details on this machine, at run time:**
     - every author and committer email in the local history, plus the email of every `human:<email>` record in `agentos/`. GitHub no-reply addresses (`*@users.noreply.github.com`) and `noreply@anthropic.com` are left out;
     - `git config user.name` and `git config user.email`;
     - the OS user-profile folder and user name (`os.homedir()`, `os.userInfo().username`).
     No personal detail is ever written into the repository, the script or its tests. The publish refuses (exit code not 0) if it finds no email to scrub, since that means it is looking in the wrong place.
  3. **Scrub:** in every text file in the export:
     - `human:<email>` becomes `human:owner`;
     - any other found email becomes `owner`;
     - a profile path (such as `C:\Users\<name>` or `/home/<name>`, with either slash) becomes a neutral placeholder.
     Names aren't scrubbed: they only block the publish, as step 4 says, so a person reviews where a name came from.
  4. **Verify, fail closed:** if any found pattern is still anywhere in the export, in a file's contents or its name, it prints which files hold it (never the pattern itself), pushes nothing and exits not 0. The patterns are:
     - the found emails and profile paths;
     - `git config user.name`, as a whole word, unless it is the public account named in the project's URL (`sckid1108`) or the publisher, `Tenuvah Designs`;
     - the OS user name only inside a profile path, since on its own it may be a common word.
  5. **Commit and push:** fetches GitHub's `master`, replaces its tree with the export, commits one commit on top as "Tenuvah Designs <sckid1108@users.noreply.github.com>" (author and committer) with the message `Publish <short hash> of master`, and pushes without forcing. If nothing changed, it says so and pushes nothing.
  - Only this incremental, non-forced publish is needed: the first, history-replacing publish was done on 2026-12-04. With `--dry-run` it does everything except the push and prints the commit it would push.
  - It changes nothing in the local repository: no new commits, branches, remotes or config.
- **The source zip:** steps 1 to 4 live in functions that `scripts/package` also uses.
  - `npm run package` writes `Prysmix-<version>-source.zip`, under its `Prysmix-<version>-source/` folder, from the scrubbed and verified export of `HEAD`, in place of the raw `git archive`.
  - If the check fails, it writes no source zip and exits not 0.
  - Finding no email doesn't stop the source zip, because on GitHub the cleaned copy has none. The check still runs with whatever details it found.
  - The platform zips don't change.
- **Unit tests (`tests/unit`):** every step runs through injectable git, file and push functions and temp folders, so no test touches the network or the real repository. They cover:
  - a planted email, `human:` record or profile path is scrubbed;
  - a pattern left in a file's contents or name makes it exit not 0 and push nothing;
  - a git user name blocks the publish, and the public account and the publisher don't;
  - finding no email refuses the publish;
  - the commit's author, committer and message are right;
  - an unchanged tree pushes nothing;
  - the source zip holds the scrubbed text under its folder, and none is written when the check fails.
- **Hygiene tests** check that:
  - root `LICENSE` is byte-for-byte `release/LICENSE.txt`;
  - every relative link and every image in `README.md` (`docs/images`) resolves to a tracked file;
  - `README.md`, `LICENSE` and `docs/` hold no `C:\Users\` or `/home/` path;
  - they hold no email address except GitHub no-reply ones and addresses at the reserved example domains (`example.com`, `example.net`, `example.org`, and anything under `.example`, `.invalid` or `.test`; RFC 2606 and RFC 6761), which can't be anyone's real address. The vendored `docs/tinyjs` uses `you@example.com`.
  These fixed rules are separate from the run-time scrubbing, which uses only the details found on the machine.
- **Prerequisites:** GitHub README and licence, and Package on macOS (both write to `tests/unit`, and Package on macOS changes `scripts/package`).
- **Write scope:** `scripts/publish`, `scripts/package`, `tests/unit`.
- **Done when:** the tests above pass, and so does the project's check. The script's first real run is the human's one click in Release 1.5.0, and the source zip's is the release workflow's.
