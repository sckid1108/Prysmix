---
type: Spec Section
title: Audio and video
status: draft
serves:
- spec/goals/simple-for-anyone
- spec/goals/fast
- spec/goals/light-and-steady
generated:
  by: agent:claude-opus-5-5
  at: '2026-12-04T22:15:03Z'
verified:
- by: human:owner
  at: '2026-12-02T20:28:05Z'
- by: human:owner
  at: '2026-12-04T07:19:25Z'
- by: human:owner
  at: '2026-12-04T07:20:40Z'
- by: human:owner
  at: '2026-12-04T22:15:42Z'
---

# Audio and video (v1)

## Formats

Video: `.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.avi`, `.ogv`, `.wmv`, `.flv`, `.ts`, `.mts`, `.m2ts` (from 1.3.0), `.mpg`, `.mpeg`. Audio: `.mp3`, `.wav`, `.flac`, `.aac`, `.m4a`, `.ogg`, `.opus`, `.aiff`.

They play through the WebView's own `<video>` and `<audio>` player, so what actually plays depends on the computer: WebView2 on Windows plays what Edge plays, WebKitGTK on Linux plays what the installed GStreamer plugins play, and WebKit on macOS plays what Safari plays. A file whose codec the computer can't play gets the codec error card, never a black or silent screen. `.mid` and `.midi` aren't supported: the WebView can't play them.

**Transport streams and FLV (from 1.3.0):** `.ts`, `.mts`, `.m2ts` and `.flv` videos, which the WebView can't open directly, are repackaged in memory into MP4 by mpegts.js and played through the WebView's Media Source Extensions, with the same player and controls. This works for H.264 video with AAC audio, their usual contents. A file whose audio can't be repackaged, such as the AC-3 audio of many camera `.mts` files, plays its video without sound where possible. One whose video can't be handled gets the codec card. These files over 200 MB get the "too large" card, because they're read into memory rather than streamed. `.avi`, `.wmv`, `.mpg` and `.mpeg` still get the codec card where the WebView can't play them; Edit opens them in the default app.

## Playing

- The file streams straight from disk by its file URL, so a multi-gigabyte video opens as fast as a small one. Transport streams and FLV are the exception, as above.
- It **starts playing as soon as it's opened**, with sound.
- The player's own controls are shown: play/pause, the seek bar, time, volume and full screen.
- `Space` plays and pauses. Leaving the file (stepping, opening another, dropping one) stops playback and releases the file.
- Video fills the window, keeping its proportions, with the canvas colour around it.
- Audio shows a centred card with the file name and the player, as the design reference shows.

## Snip

On a video, Snip captures the frame on screen, paused or playing. On audio, Snip is disabled.
