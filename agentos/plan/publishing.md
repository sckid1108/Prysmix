---
type: Plan Part
title: Publishing
status: draft
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T21:57:34Z'
verified:
- by: human:owner
  at: '2026-12-04T21:55:25Z'
- by: human:owner
  at: '2026-12-04T21:57:49Z'
---

# Publishing

The project is public on GitHub at https://github.com/sckid1108/Prysmix (published 2026-12-04). This part keeps what visitors see there: the README and the licence, and a copy free of personal details.

The owner chose (2026-12-04) to keep GPLv3, since Prysmix bundles LibreDWG (GPL-3.0). They then asked to remove all personal details. The only one is their email, in the `agentos/` approval records (which AgentOS rewrites on every approval) and in commit authors. The local repository keeps its full history, as AgentOS needs it. GitHub gets a cleaned snapshot instead:

- **Publish (one click, the human's):** export `master`'s committed files, replace the owner's email everywhere, refuse to publish if any personal detail is still found, and commit as "Tenuvah Designs" with GitHub's no-reply address, with the source commit's hash in the message.
- **First publish:** replaces the current public history once, with a forced push (with lease) that the owner approves by clicking. GitHub may keep the old commits reachable by direct link until its own clean-up.
- **Later publishes:** one new commit on top of GitHub's `master`, never forced.

Agents can't push: each publish is the human's one click.
