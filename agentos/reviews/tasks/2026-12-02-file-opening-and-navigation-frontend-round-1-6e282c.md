---
type: Review
title: 'Review of File opening and navigation: frontend, round 1'
description: Changes requested, with 5 findings. Sent back to the agent.
generated:
  by: agent:antigravity_cli
  at: '2026-12-02T22:03:47.397Z'
---

# Review of File opening and navigation: frontend, round 1

**Changes requested** by antigravity_cli. Sent back to the agent.

### src/frontend/app.ts:173

openFile runs fileExists(path) in prepare before viewer.load() on every open and turns false into ViewerError('not-found'). In src/backend/main.ts (lines 58-67), api.fileExists returns false not only for missing files, but also for unreadable files (EACCES/EPERM, where tjs().open throws) and directories (!stat.isFile). As a result, once real viewers use readFileBytes (which explicitly maps EACCES/EPERM to 'no-permission'), permission-denied files will be intercepted before viewer.load() ever runs, showing the not-found card instead of the no-permission card and wrongly removing them from recentFiles. It also causes an empty dropped folder that falls through openFirstOf (line 204) to show not-found instead of unsupported.

**Fix:** Only run the fileExists pre-check when opening an entry from Open Recent (e.g. via a checkExists option passed from the 'recent:' menu handler, matching acceptance criterion 5), and let viewers report not-found and no-permission themselves for all other opens. Update the loading-pill e2e tests in tests/e2e/shell.spec.ts and tests/e2e/window.spec.ts to hold a slow fake viewer (via installFakeViewers) instead of holdFileChecks.

### src/frontend/viewers/host.ts:54

ViewerHost.load passes the single shared #stage element (this.element) to every factory(this.element). When a slow load is overtaken, its viewer is not disposed until its load() promise settles (lines 57 and 61), after the newer viewer has already mounted on the same this.element. Any DOM node the overtaken viewer appends after an await reaches the screen over the newer viewer, and an overtaken viewer whose dispose() clears its host element will wipe out the newer viewer's DOM. Likewise, a non-overtaken failed load in the catch block (lines 56-58) does not clear partial DOM left on this.element.

**Fix:** Give each load its own dedicated child container element inside this.element (for example a full-bleed <div> created via this.element.ownerDocument.createElement('div') when available, falling back cleanly for the node unit-test stub) and detach that container immediately in clear() as well as on load failure or overtake so an overtaken viewer can never mutate or clear the active viewer's DOM.

### src/frontend/viewers/host.ts:64

ViewerHost.load never clears this.controller when a load finishes (resolves or rejects). When the user later opens another file after the current viewer has already finished loading, clear() calls this.controller?.abort() and fires the abort event on the already-completed load's AbortSignal before calling dispose() (which tests/viewers/host.test.ts line 44 and tests/e2e/navigation.spec.ts line 101 currently assert). Viewers that listen to signal to cancel in-flight work will unexpectedly run their abort cleanup on every normal file switch.

**Fix:** Clear this.controller = null once the load settles when !overtaken() (e.g. in a finally block), so clear() only aborts a load that is actually in flight. Update tests/viewers/host.test.ts line 44 and tests/e2e/navigation.spec.ts line 101 to expect ['load ...', 'dispose ...', 'load ...'] without an abort event after a completed load.

### src/frontend/app.ts:197

openFirstOf awaits listFolder(path) before calling openFile. If another open occurs (drop, open-files, Open..., or Open Recent) while listFolder is still in flight, the newer open finishes and then the earlier openFirstOf resumes and calls openFile, letting an overtaken request replace the newer file on screen.

**Fix:** Track a monotonically increasing open-request counter incremented at the start of both openFirstOf and openFile, and return early from openFirstOf after each await listFolder(path) if the counter no longer matches.

### tests/e2e/navigation.spec.ts:227

The test 'opening from outside the folder lists the new folder afresh' starts with a single-file list ([only.png]) and returns the same static siblings array on the second call, so it does not actually verify acceptance criterion 4 (review finding 4) that state.siblings is reset when a failed or unsupported open happens from outside the current folder so the old folder's list is never left behind.

**Fix:** Extend tests/e2e/tiny-mock.ts so listSiblingFiles can vary by path or fail on demand, and update or add a Playwright test in tests/e2e/navigation.spec.ts that starts in a multi-file folder, then opens an unsupported or failing-listSiblingFiles file from another folder and asserts that chevrons become disabled and arrow keys do not step back into the previous folder.

- Couldn't review: codex_cli: its Windows sandbox hasn't been chosen for this project yet: answer Codex's question once, in a Codex agent's terminal
