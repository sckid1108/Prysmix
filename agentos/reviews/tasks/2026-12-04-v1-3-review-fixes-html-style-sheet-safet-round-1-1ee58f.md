---
type: Review
title: 'Review of v1.3 review fixes: HTML style sheet safety, round 1'
description: Changes requested, with 1 finding. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T06:05:35.932Z'
---

# Review of v1.3 review fixes: HTML style sheet safety, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/documents/html.ts:46

CSS_COMMENT_OR_STRING only treats \n as a string line break ([^"\\\n] / [^'\\\n]) and only consumes one character after a backslash (\\[\s\S]). In CSS Syntax Level 3, \r\n, \r, and \f are also newlines: (1) a valid CRLF multiline string like `a { content: "x\\\r\ny"; } /* @import "a.css"; */` has `\\[\s\S]` consume `\\\r`, stops at `\n`, and then treats the closing `"` as starting a new string that swallows `/* @import "`, leaving the comment unstripped so `CSS_IMPORT` inlines `a.css`; (2) an unclosed string terminated by bare `\r` or `\f` (e.g. `a { content: "x\r } /* @import "a.css"; */`) similarly spans across the line break into the comment's quote and leaves the commented-out `@import` unstripped.

**Fix:** Update CSS_COMMENT_OR_STRING to handle CRLF escapes and all CSS newline characters (`\r`, `\n`, `\f`) in both string branches: `/\/\*[\s\S]*?(?:\*\/|$)|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"?|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'?/g`, and add a unit test in tests/unit/html.test.ts covering a CRLF multiline string and an unclosed string with bare `\r`/`\f` followed by a commented-out `@import`.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
