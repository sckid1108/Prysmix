---
type: Advice
title: team_lead on plan
description: An advisor's opinion on plan.
generated:
  by: agent:claude_cli
  at: '2026-12-02T18:22:13Z'
---

# team_lead on plan

The order of Foundations is sound (prototype, then TypeScript and checks, then the look, then the shell), but the plan isn't ready to hand out yet. I saw only the outline, not the section bodies, so some of this may already be covered there.

1. **Right-click "Open with" has no step.** `spec/requirements/open-with` is in the spec, but no plan step delivers it. It is the riskiest piece so far: it writes per-user registration on Windows and Linux, has a removal path, and sits against the Private and read-only goal. It should be its own step with checks per OS, not folded into "Build the UI shell".

2. **Two open points in Supported libraries block the shell.** The tinyjs licence and source question and WebKitGTK against the "no dependencies" goal are both unresolved. Both decide what the shell is built on, and tinyjs also bears on GPLv3. I'd want them settled, or given an explicit decision step, before `ui-shell` starts; otherwise the team may build on something that has to be torn out.

3. **`import-prototype` looks stale.** It shows `not_started`, but the git history has a commit "Import Prysmix prototype into reference/". If the import is done, the step should be closed so the steps waiting on it can move.

4. **`ui-shell` is too coarse for one hand-out.** It covers the single-screen layout, the look applied, and the window behaviour (1024 × 768, 640 × 480 minimum, sizing grip). I'd suggest splitting it into two or three steps so they can go to different members and be reviewed separately.

5. **`look-design` could run alongside `typescript-and-checks`.** Both are waiting, and the design doesn't appear to depend on the tooling. If they are chained, unchaining them saves time.

6. **The plan stops at Foundations.** The summary promises v1, v1.1 and v1.2, but none has a part yet. That is fine for now, but a placeholder part for v1 would show whether the shell's steps leave what audio/video and images need.

7. **The step-to-spec mapping isn't visible.** The plan says each step names the spec sections it delivers, but the outline doesn't show this. The goals (Fast, Light and steady, Self-contained) need a step that sets how they are checked, ideally in `typescript-and-checks`, or nobody will verify them.

Everything is still draft, so nothing can be handed out until the human approves. I'd fix points 1 to 3 before that approval; the rest can follow.
