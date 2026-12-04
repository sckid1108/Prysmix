---
type: Agent review
title: Review of UI/UX Designer
description: 8 findings and 7 proposals.
generated:
  by: agent:claude_cli
  at: '2026-12-02T22:34:00.507095+00:00'
---

# Review of UI/UX Designer

Why: Reviews found design/viewer.css at fault in 3 of its last 5 tasks.

## What it found

- **Major.** First submissions miss what the task spells out literally: page names are replaced by the agent's own, and instructions outside the numbered criteria are skipped. The lesson already in the definition ('Use every file name ... exactly') only checks at the end and is recorded as having made no difference.
  - Design the look, round 1: design/open.html delivered instead of file-open.html; credits list held txiki.js, WebView2 and WebKitGTK instead of the five named libraries
  - v1 design additions, round 1: four of seven pages misnamed (snip-selection.html, copied.html, only-file.html, long-error.html), with screenshots, README links, hrefs and states.js all following the wrong names
  - v1 design additions, round 1: summary said 'fourteen screenshots' and named none, though criterion 5 asks for them listed
  - Run Prysmix with tinyjs, round 1: the worker's account omitted the requested npm ci run
  - Changes already made: 'check each criterion literally ... keep the task's exact names' — made no difference
- **Major.** The README's token and contrast tables fall out of step with viewer.css in every design task. The agent patches a row or adds prose instead of rebuilding the tables from the stylesheet, and one such finding survived into a second round.
  - Design the look, round 1: no contrast pairs (criterion 7), no token table or state descriptions (criterion 9)
  - Light theme, round 1: 'Used for' cells for --blur, --shadow and --button-radius not updated; only --panel was
  - v1 design additions, round 1: neither table changed, only two prose paragraphs added; round 2: 'Used for' cells of about 14 existing tokens still not extended
  - Buy Me a Coffee button, round 1: --measure-74px, --accent and --on-accent rows stale
  - Changes already made: memory note 'bring the README tables and screenshots up to date with every CSS change' — made no difference
- **Major.** Raw values and stray token definitions keep reaching review in a stylesheet whose criterion is 'only tokens'. The agent never searches its own CSS for them before submitting.
  - Design the look, round 1: ten hard-coded colours, font stacks, font sizes, radii, a box-shadow and most paddings in viewer.css lines 19-54; --unit defined but unused
  - v1 design additions, round 1: five new tokens defined in a new v1.css instead of viewer.css; raw 100%, 100vmax and an rgb() repeating --ink
  - Buy Me a Coffee button, round 1: literal `transparent` where the sheet uses var(--clear), and a dead `.actions a` rule left behind
  - Changes already made: memory note 'keep tokens in viewer.css' — made no difference
- **Major.** A launcher and runtime task was given to the UI/UX Designer. It cost more than all its design work together and still ended with a criterion unmet. Nothing in the definition covers Node launcher scripts, PATH lookup or unit tests.
  - Run Prysmix with tinyjs: 7,377,636 tokens against 4,389,354 for the three measured design tasks together; 3 review rounds, sent back 2 times
  - Round 1: scripts/tinyjs.js missing-tinyjs message never printed on Windows (shell: true hides ENOENT), no launcher tests
  - Round 3: 'npm start (tinyjs dev) still opens no window on the human's machine'
  - The task text says the root cause was found by the Systems Programmer
- **Major.** The project has no test or type-check commands set, so no review gets a receipt. On the one code task this produced the same finding in three rounds, which the worker cannot fix, and used up both send-backs.
  - Run Prysmix with tinyjs: 'No test receipt was provided' in rounds 1, 2 and 3, each asking to 'configure the project's test and type-check commands'
  - Design the look round 1, v1 design additions round 1 and Buy Me a Coffee round 1 each note 'no test receipt, because the project has no test commands set'
  - The worker never raised it with the Coordinator or the human in the record
- **Minor.** The agent resubmitted for merge with a criterion it knew was unmet, leaving the reviewer to ask the human for a deferral, instead of asking for it before submitting.
  - Run Prysmix with tinyjs, round 3: criterion 5 not met; the worker's own summary says tinyjs dev opens no window, with follow-up task cadb88995e86 already existing but no recorded human acceptance
  - requests_to_you shows one request in the whole record (write_scope_change on Design the look), none on this task
- **Major.** Four instruction lessons and one memory note are all recorded as making no difference, and the same classes of miss recur across tasks at medium thinking. More wording alone is unlikely to work, so another lever is needed.
  - Round-1 finding counts: 9 (Design the look), 2 (Light theme), 7 (v1 design additions), 2 (Run Prysmix with tinyjs); only the smallest task passed first time
  - Sizing grip wrong under an overlay twice: about.html (Design the look) and the Snip page (v1 design additions)
  - v1 design additions, round 2: dimmed-chevron fix 'only restates what .glass already gives', one round after being told how to fix it
  - All five entries under 'Changes already made' read 'this made no difference'; every task ran on gpt-6.2-astra with medium thinking
- **Minor.** The record has gaps that hide cost: one merged, reviewed task shows no usage at all, so the cheapest-looking task cannot be compared with the rest.
  - Buy Me a Coffee button: design — merged after 1 review round with '0 tokens, 0 s of working time'
  - Other agents on the same definition: none finished a task, so there is no baseline

## What it proposed

- **Instructions.** The end-only check made no difference: names were still invented while the files were written. The agent should now fix the names before the first file exists, compare the folder listing mechanically, and treat trailing instructions (npm ci, listing screenshots) as criteria.

  > - Before writing anything, copy out every file name, page name, label and list item the task spells out, and create your files under exactly those names: never rename, substitute or add entries. Before `submit_task_for_merge`, list the folder and compare it name by name with that copy, and check each listed set (libraries, pages, buttons) has exactly those items. Then go through the acceptance criteria one by one against your files, and through every instruction outside the numbered criteria too (such as 'run X and give how each ended' or 'list them in your summary').

- **Instructions.** The memory note saying 'bring the tables up to date' was too vague to act on and made no difference. This gives a search-and-rewrite step per token, so stale 'Used for' cells and missing contrast rows are found by the agent, not the reviewer.

  > - When a README table documents what a stylesheet holds (tokens, values, 'used for' selectors, contrast pairs), rebuild it from the file on every submission and don't patch single rows. For each token, search the stylesheet for `var(--name)` and write its row from the selectors found. For each new text or icon colour, add its pair and computed ratio to the table. Put facts in the tables, not in prose beside them.

- **Instructions.** Raw values, tokens in a second file and dead rules reached review in three tasks although a memory note said to keep tokens in viewer.css. A concrete search of its own CSS replaces a reminder that didn't work.

  > - When a task says every value must be a design token, search your stylesheets before submitting. Outside the token file's `:root`, any hex colour, `rgb(`, `px`, `%`, `vw`/`vh`/`vmax`, font name or keyword such as `transparent` is a fix. So is a `--name:` definition in any other file, a token defined but never used, and a rule your change left with no visible effect.

- **Instructions.** On Run Prysmix with tinyjs the agent submitted with tinyjs dev still not opening a window, and round 3 was spent telling it to get the human's acceptance. Asking first costs one request and saves a review round.

  > - If a criterion still can't be met after you've tried, don't submit as though the work were complete. Say what blocks it with `post_message`, ask with `request_human_approval` whether to defer it, and quote the answer and any follow-up task in your summary.

- **Memory.** Two of three review rounds on the code task repeated a finding only the owner can clear. Raising it at the start gets the commands set, or the human's check arranged, before the review.

  > Prysmix has no test or type-check commands set, so reviews get no receipt, and on code tasks the reviewer sends work back for unverified checks (Run Prysmix with tinyjs: the same finding in rounds 1, 2 and 3). A worker can't fix this. On any task that asks for npm checks, tell the Coordinator with post_message when you start that the owner needs to set the project's commands (npm run typecheck, npm run lint, npm test, npm run build, npm run test:e2e), and give each command's exit result in your summary.

- **Memory.** The costliest task in the record was outside this definition's domain, and the Systems Programmer had already found the root cause. Routing it there, or having the designer flag the mismatch, avoids the spend.

  > For the Coordinator: launcher, build and runtime-startup work (scripts/, src/shared, tinyjs.json, npm scripts, unit tests) goes to a programmer role, not the UI/UX Designer. 'Run Prysmix with tinyjs' on the designer cost 7.4M tokens and 3 review rounds and ended with tinyjs dev still opening no window. The designer's tasks are design/ pages, tokens, README tables and screenshots. If the designer is assigned such a task, it should say so with post_message before starting.

- **Thinking.** Five wording changes made no difference at medium thinking, and round-1 reviews carry 7 to 9 findings on misses a careful pass over the criteria would catch. Higher thinking tries a different lever. It may raise tokens per turn, so judge it by review rounds and send-backs.

  > high
