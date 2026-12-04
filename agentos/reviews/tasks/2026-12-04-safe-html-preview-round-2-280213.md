---
type: Review
title: Review of Safe HTML preview, round 2
description: Changes requested, with 2 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T05:22:00.594Z'
---

# Review of Safe HTML preview, round 2

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/documents/html.ts:75

Unfixed earlier finding: readHtml still parses raw, uncleaned HTML with DOMParser to extract <style> and <link rel="stylesheet"> elements, then calls cleanHtml(html) without WHOLE_DOCUMENT: true (which strips <html>/<body> attributes and forbids <style> and style attributes). This violates the task requirement to first clean the markup with DOMPurify (WHOLE_DOCUMENT, keeping styles), loses document-level styling hooks such as <body class="..."> and inline style attributes on elements, and still extracts <style>/<link> elements from uncleaned containers such as <noscript> or <svg>.

**Fix:** Sanitize the HTML first with DOMPurify using WHOLE_DOCUMENT: true and RETURN_DOM: true while allowing <style>, stylesheet <link>, and style attributes (while still forbidding scripts, event handlers, frames, forms, media, <base>, <meta>, and unsafe attributes like srcset/poster/background/target). Extract <link rel="stylesheet"> and <style> elements from the cleaned document in document order, localize url() references (and drop @import) in linked sheets, <style> blocks, and any kept inline style attributes (including on <body>), and transfer safe <body> attributes and cleaned body content into the iframe. Update unit tests and tests/e2e/html.spec.ts to verify inline style attributes and safe <body> attributes are preserved with url() localized or dropped and zero off-origin requests, and that no on* attributes remain on <body> or its descendants.

### src/frontend/viewers/html.ts:45

Unfixed earlier finding: the ready promise waits only for the iframe's load event and ignores signal. If signal aborts while await ready is pending (for example during rapid file stepping, when ViewerHost.clear() aborts the signal and removes the container and iframe from the DOM), the detached iframe may never fire load, leaving load(), ViewerHost.load(), and openFile() suspended indefinitely and preventing dispose() from releasing pictures.

**Fix:** Wire signal's abort event into the ready promise: if signal.aborted is already true, reject immediately with signal.reason; otherwise register an abort listener ({ once: true }) that rejects with signal.reason and removes the iframe load listener, and remove the abort listener when the iframe load event resolves so an aborted HTML load exits promptly and releases resources.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
