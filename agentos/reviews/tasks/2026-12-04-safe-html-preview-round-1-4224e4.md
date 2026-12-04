---
type: Review
title: Review of Safe HTML preview, round 1
description: Changes requested, with 4 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-04T05:05:36.242Z'
---

# Review of Safe HTML preview, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/documents/pictures.ts:62

Style sheets loaded with load(ref, 'stylesheet') are turned into a Blob directly from raw bytes, and <style> blocks in src/frontend/viewers/html.ts (lines 62-65) are injected verbatim, without rewriting or dropping CSS url() (or @import) references. The task requires url() references inside style sheets to be rewritten through the shared loader into in-memory copies or dropped, and acceptance requires zero off-origin page.on('request') events for refused references. Currently, in-folder url() pictures inside linked .css files or <style> blocks fail to load, and web URLs in CSS still trigger off-origin requests before CSP blocks them (as shown in tests/e2e/html.spec.ts lines 140-159).

**Fix:** Decode loaded .css files as text and rewrite or drop CSS url() references (and drop @import rules) in both linked style sheets and inline <style> blocks (plus any kept inline style attributes) before creating the stylesheet Blob or inserting CSS into the frame. Resolve each url() relative to the stylesheet's path while staying within the HTML document's folder via resolveSibling and the shared picture loader, substituting the returned blob:/data: URL or dropping/neutralizing the reference when null. Update unit tests and tests/e2e/html.spec.ts to verify in-folder CSS url() images load and refused CSS url()/@import references produce zero off-origin page.on('request') events.

### src/frontend/documents/html.ts:36

readHtml parses raw, uncleaned HTML with DOMParser to extract <style> and <link rel="stylesheet"> elements, then calls cleanHtml(html) without WHOLE_DOCUMENT: true (which strips <html>/<body> attributes and forbids <style> and style attributes). This misses the task requirement to first clean the markup with DOMPurify (WHOLE_DOCUMENT, keeping styles), loses document-level styling hooks such as <body class="..."> and inline style attributes, and can extract <style>/<link> elements from uncleaned containers like <noscript> or <svg>.

**Fix:** Sanitize the HTML first with DOMPurify using WHOLE_DOCUMENT: true and RETURN_DOM: true while keeping <style>, stylesheet <link>, and style attributes (and still forbidding scripts, event handlers, frames, forms, media, <base>, <meta>, and unsafe attributes like srcset/poster/target). Extract <link rel="stylesheet"> and <style> from the cleaned document, rewrite/drop url() in <style> and any kept inline style attributes, and transfer safe <body> attributes and cleaned body content into the iframe.

### tests/fixtures/documents/bulletin.html:16

Acceptance requires a fixture whose inline script and onload handler would change the page to show unchanged. bulletin.html (and tests/fixtures/documents/make_documents.mjs) includes an inline <script> and an onclick handler on <p>, but no onload handler is present in the fixture or tested in tests/e2e/html.spec.ts.

**Fix:** Add an onload handler that would mutate the page (for example on <body> and/or on the in-folder <img>) to tests/fixtures/documents/bulletin.html and tests/fixtures/documents/make_documents.mjs (updating tests/fixtures/README.md to match), and assert in tests/e2e/html.spec.ts that neither the inline script nor the onload handler modifies the page and that no on* attributes remain on <body> or its descendants.

### src/frontend/viewers/html.ts:47

The ready promise waits only for the iframe's load event and ignores signal. If signal aborts while await ready is pending (such as during rapid file stepping, when ViewerHost.clear() aborts the signal and dispose() removes the iframe from the DOM), the detached iframe may never fire load, leaving load(), ViewerHost.load(), and openFile() suspended indefinitely.

**Fix:** Reject ready with signal.reason on signal's abort event (and remove the abort listener when the iframe's load event fires) so an aborted HTML load exits promptly.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
