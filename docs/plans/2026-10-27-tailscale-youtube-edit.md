# Tailscale YouTube edit + genai-editor improvements

## Done

1. Updated the saved edit `edit-1792952051605.json` and the working timeline in
   `projects/2026-10-25-explorewithsahu-tailscale-vpn/ave.json`:
   - Cut the camera recording (`45996.mp4`) down to clean takes at sentence
     boundaries, removing repeated intros, false starts, duplicate phrases, long
     silences, and the hand-over-lens segment.
   - Added a title card text overlay for the first 3 seconds.
   - Kept `showSubtitles: true` so subtitles burn in.
   - Used a three-track layout during demo moments:
     - `track: 0` talking-head camera full frame (carries audio + subtitles).
     - `track: 1` screencast full-screen overlay (fills the project's video band
       and hides the camera visually).
     - `track: 2` small muted talking-head overlay so the speaker stays visible.
   - When the screen is empty, no overlays are used; the camera on track 0 fills
     the frame.
   - Final main-track length: ~226s (~3.8 min), 15 camera clips + 10 overlay clips.

2. Taught the local genai-editor to do this itself:
   - New tools: `get_source_meta`, `compute_sync_offset`, `overlay_plan`,
     `detect_silences`, `detect_repeated_speech`, `analyse_transcript`.
   - New `services/genai-editor/sync.js` aligns sources from creation_time
     metadata and filename timestamps.
   - New `services/genai-editor/clean.js` finds silence gaps and repeated phrases.
   - Prompts updated to ask for title cards, subtitles, sync, cleaning, the
     sentence-boundary rule, and the three-track talking-head + screencast layout.
   - `services/genai-editor/genai-editor.js` `normalize()` now preserves
     `clip.muted`.
   - UI quick-preset buttons added for "YouTube polish", "Clean dialogue", and
     "Sync screen + camera".

3. Preserved original filenames:
   - `server/routes/projects.js` now writes `__ingestion/<uuid>/source.json` on
     direct uploads and stores `ave.json.sourceNames`.
   - Existing source metadata updated for the tailscale project.

4. UI preview hardening:
   - Added `controls={false}` to all `<video>` elements in the editor so native
     browser controls never appear.
   - Multi-track overlay preview already supports resize/move; main-track clips
     can be cropped/reframed with the Frame/Grade inspector.
   - Made overlay resize handles larger, added edge handles, and added a track
     badge so layers are easier to select and resize.
   - Clicking the main video now selects the current main-track clip and shows
     a selection ring.

5. Renderer fixes found while testing this edit:
   - `server/lib/aspects.js` `bandFor()` now returns even width/height so
     YUV420 pad/crop filters do not fail on odd output dimensions.
   - `server/lib/aspects.js` added `outputFrameFor()` and `outputBandFor()` so a
     16:9 project renders as a true 3840x2160 landscape file instead of a
     vertical canvas with black bars; other ratios use their natural 4K boxes.
   - `server/routes/editor.js` now interprets overlay `layout` percentages as
     relative to the project's video band, matching the UI preview for all
     project ratios.
   - `server/routes/editor.js` now writes a dynamic `ave.profile` and uses it
     in the MLT so the output resolution matches the project ratio.
   - `server/routes/editor.js` fixed an undefined `overlayTrackNumbers`
     reference in the multi-track MLT path.
   - `server/routes/editor.js` now applies overlay `muted` flags as per-track
     volume filters, so muting a picture-in-picture layer no longer silences the
     main talking-head audio.
   - `server/routes/editor.js` `framedSource()` now encodes audio into the
     intermediate (`-c:a aac -b:a 192k`) instead of stripping it with `-an`,
     so the final render actually has audible camera audio. Screencast overlay
     clips are marked `muted: true` to avoid mixing unwanted system audio.

## Sync note

The screencast (`2026-10-25 16-54-40.webm`) starts ~474s before the camera
(`creation_time` 2026-10-25 17:02:34 IST), so there is no real overlap. The
edit uses the screen recording as B-roll / picture-in-picture over matching
topics; the user can fine-tune which screencast moment appears where.

Related: [[README]], [[backlog]]
