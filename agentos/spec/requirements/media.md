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

Video: `.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.avi`, `.ogv`, `.wmv`, `.flv`, `.ts`, `.mts`, `.m2ts` (from 1.3.0), `.mpg`, `.mpeg`, and from 1.9.0 `.vob`, `.3gp`, `.asf`, `.m2v`, `.divx`. Audio: `.mp3`, `.wav`, `.flac`, `.aac`, `.m4a`, `.ogg`, `.opus`, `.aiff`, and from 1.9.0 `.wma`.

They play through the WebView's own `<video>` and `<audio>` player, so what actually plays depends on the computer: WebView2 on Windows plays what Edge plays, WebKitGTK on Linux plays what the installed GStreamer plugins play, and WebKit on macOS plays what Safari plays. A file it can't play is converted as it plays (from 1.8.0, below), and one that can't be converted either gets the codec error card, never a black or silent screen. `.mid` and `.midi` aren't supported: the WebView can't play them.

**Transport streams and FLV (from 1.3.0):** `.ts`, `.mts`, `.m2ts` and `.flv` videos, which the WebView can't open directly, are repackaged in memory into MP4 by mpegts.js and played through the WebView's Media Source Extensions, with the same player and controls. This works for H.264 video with AAC audio, their usual contents. A file whose audio can't be repackaged, such as the AC-3 audio of many camera `.mts` files, plays its video without sound where possible. One whose video can't be handled, or that is over 200 MB (mpegts.js needs it in memory), is converted instead.

**Everything else (from 1.8.0):** a video or sound the WebView can't play, by its container (as `.avi`, `.wmv`, `.mpg` and `.mpeg` on Windows) or by its codecs (as the Theora of most `.ogv`), is converted as it plays. FFmpeg, built to WASM and bundled, reads and decodes it in a worker of its own; the WebView's own encoders (WebCodecs) make H.264 and Opus of it; and Media Source Extensions feed those to the same player, so its controls, seeking, full screen, looping, `Space` and Snip are the same.

- It is read in 1 MB blocks and converted about 20 s ahead of where it is playing, so a large film starts in a second or two and never fills memory. Nothing is written to disk or fetched.
- A video whose sound the WebView can play but not its picture (such as Xvid in an `.mp4`) is converted too: it must not show a blank picture with sound. One with no picture in it at all plays its sound.
- HEVC isn't converted (it plays where the WebView itself can). A film with a picture codec FFmpeg isn't built with gets the codec card, never its sound alone. The formats and codecs are listed in `scripts/ffmpeg/build.sh`.
- A seek starts from a picture that stands alone, before the place asked for if need be, so the first picture shown is the one that belongs there. A gap in the sound is filled with silence no further ahead than the rest is converted.
- A damaged file plays as far as it can be read. Seeking past the end of one that was cut short starts it again.
- It needs WebCodecs and Media Source Extensions. A WebView without them (WebKitGTK may lack them) shows the codec card as before.

## Playing

- The file streams straight from disk by its file URL, so a multi-gigabyte video opens as fast as a small one. Transport streams, FLV and converted files are the exception, as above.
- It **starts playing as soon as it's opened**, with sound.
- The player's own controls are shown: play/pause, the seek bar, time, volume and full screen.
- `Space` plays and pauses. Leaving the file (stepping, opening another, dropping one) stops playback and releases the file.
- Video fills the window, keeping its proportions, with the canvas colour around it.
- Audio shows a centred card with the file name and the player, as the design reference shows.
- At its end a file stops, unless one of the HUD's two switches is on, which are shown only for video and audio: **Repeat** plays it again, and **Play next** opens the next video or audio file in the folder's order, past other files, and stops after the last. Turning one on turns the other off. Both start off, and the choice is remembered.
- Where the WebView has `captureStream` (WebView2), the audio card shows the sound's level in ten octave bands, 32 Hz to 16 kHz, from 0 to -60 dB of a full-scale sine, with a peak mark. It listens to a copy: the player's own sound never goes through Web Audio.

## Snip

On a video, Snip captures the frame on screen, paused or playing. On audio, Snip is disabled.
