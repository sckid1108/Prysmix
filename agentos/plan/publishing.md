---
type: Plan Part
title: Publishing
status: draft
generated:
  by: the Evaluator
  at: '2026-12-04T22:11:32Z'
verified:
- by: human:owner
  at: '2026-12-04T21:55:25Z'
- by: human:owner
  at: '2026-12-04T21:57:49Z'
- by: human:owner
  at: '2026-12-04T22:12:29Z'
---

# Publishing

The project is public on GitHub at https://github.com/sckid1108/Prysmix (published 2026-12-04). This part keeps what visitors see there—the README, the licence, release downloads and release notices—and maintains a repeatable, tested workflow that publishes a copy free of personal details.

The owner chose (2026-12-04) to keep GPLv3, since Prysmix bundles LibreDWG (GPL-3.0). They also asked to remove all personal details from public outputs. The local repository keeps its full history and `agentos/` approval records as AgentOS needs them, while every public output (the GitHub snapshot and each release's `Prysmix-<version>-source.zip`) is exported through one cleaned, verified pipeline:

- **What gets scrubbed and blocked:** the owner's email address(es) (including inside `agentos/` approval records), any personal name, and local OS user-profile paths (such as `C:\Users\<name>` or `/home/<name>`) across all exported files, plus git commit author/committer metadata (committed as "Tenuvah Designs" with GitHub's no-reply address and the source commit's hash in the message).
- **Publish script and hygiene tests (planned step):** a reviewed, version-controlled script in `scripts/` that exports `master`'s committed files, applies scrubbing, refuses to proceed (non-zero exit) if any configured personal-detail pattern remains anywhere in the export, and creates either the initial history-replacing commit (`--force-with-lease`, approved once by the human) or one incremental non-forced commit on top of GitHub's `master` for later publishes. The same cleaned export feeds `npm run package`'s `Prysmix-<version>-source.zip`. Unit tests verify fail-closed personal-detail refusal, root `LICENSE` parity with `release/LICENSE.txt`, and resolution of every in-repo relative link and `docs/images` image in `README.md`.
- **Release docs and GitHub Releases (planned step):** update `release/README.txt` to include `https://github.com/sckid1108/Prysmix` as the public source URL (matching `spec/requirements/packaging`), and publish each release's Windows zip and cleaned source zip as GitHub Release assets so `README.md`'s download instructions resolve to real downloads.
- **Human one-click publish:** agents never push or upload releases; after code and checks merge, the human runs the tested publish script with one click and verifies the rendered README and release assets on GitHub.
