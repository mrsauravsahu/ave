---
title: ave feature map
markmap:
  foldLevel: 3
  colorScheme: auto
  wrapWidth: 320
---

# [ave](../README.md)

Long footage to short vertical videos. `TODO:` = not fully implemented yet (open backlog story); open items sit last in each group

## Functional

### Import and sync footage
- Decides clip type before transcribing
- Add gallery clips straight to a project's sources (ellipsis menu), not the main clips
- The gallery is an input when ave runs on the phone
- TODO: Rejects unreadable media
- TODO: Import records name their public file
- TODO: Duplicate detection by content
- TODO: Fingerprints and sync index
- TODO: Devices and scans
- TODO: Sync screen, copy in one tap
- TODO: `ave-agent` Linux package
- TODO: Delete from phone after sync
- TODO: Hash-verified phone copy before removal
- TODO: Check out clips on the Mac
- TODO: Evict checked-out clips safely
- TODO: Gallery clips sync to Pi backup
- TODO: Fingerprint dedupe of clips and project sources
- TODO: Docs and replication check for sync
- TODO: Sync docs and open questions
- TODO: Clip-type thresholds checked on more footage

### Library and projects
- Rename a project (pencil on the project page)
- Clip tiles show the clip's length bottom right, like YouTube
- Sort the clip library and the phone gallery by date or size, either way; tiles show the file size when sorted by size
- Clips waiting in the ingestion drop show in the clip library, marked PROCESSING PENDING; they can be watched and ingested from their page
- Ingest page shows a preview of each waiting clip (same tile picture as the library); it opens the clip's page to play it
- Ingest from the clip page, for any video that has not been through it (dropped or uploaded)
- Clip page "Use in a project" asks: new project or an existing one
- New project button on the Projects page; it can upload its own sources (project-only, not the shared clips)
- Each account says what it posts
- TODO: Project status means the same everywhere
- TODO: Empty idea does not vanish
- TODO: Reference reels visible
- TODO: Ask whether a rendered project was published

### Saved edits
- New Edit starts empty with Add clips open, or with the video when the project has just one; a draft that was never saved can be saved first
- A timeline emptied on purpose stays empty
- Duplicate a saved edit from the project page (saved as "<name> copy")
- TODO: Discard discards
- TODO: Leftover working timeline visible and clearable
- TODO: Project-wide default font

### Timeline editor
- Video, audio, layers, text, subtitles, shapes, gaps
- Split, cut all layers
- Freeze: splits the selected video clip at the needle and adds a 3 s still of that frame between the halves (video clips on the main track or a video layer only); the still is one frame with no length of its own: either edge can be trimmed or stretched to any length, before or after its 3 s file, and it holds that frame
- Trim leaves a gap, growing uses it first
- Pull an overlay (video layer, text, shape, audio) left of 0:00; the timeline scrolls out to the earliest overhang, the ruler counts negative time, and the needle can sit there; Space at 0:00 plays from the earliest start (the render's In)
- In and Out: markers on the ruler and in the clock row set the part Melt renders; by default In is the earliest start (before 0:00 when an overlay hangs there) and Out is the end, both following as items are added; dragging one pins it
- Audio clip volume is a tool: select a clip and open Volume from the Audio strip under the preview (0 to 200%)
- Clip thumbnails on the timeline keep the picture's own shape (portrait stays portrait), follow the clip's crop (a cropped clip shows its cropped picture, at the crop's shape) and new frames appear as you zoom in, loaded as they scroll into view
- Layer reorder, timeline zoom
- Name a layer (video, text or shape): press its number or icon left of the row; the name shows on the row and in the layer menus, stays with the layer when layers are reordered, and is saved with the edit
- Cut out silences on a whole video layer (from the layer's number, or Silences in the tool rail): pauses found from the subtitles' word timings move to a new layer directly above, at the same moment, leaving gaps; asks to create subtitles first when a source has none; "Keep pauses under" sets the shortest one cut (0.6 s by default)
- Hold Shift to keep crop shape
- Everything can be one frame long
- Crop, rotate, placement
- Crop any clip (main track, video layer, freeze still), whatever the needle is on: a crop stage over the preview shows the clip's own picture; pick 9:16, 4:5, 1:1, 4:3, 16:9 or Free and the box appears at once, drag its edges and corners (presets keep their shape; Free keeps none); Apply saves it, Cancel or Escape leaves the clip as it was; "No crop" removes one; layer previews show a saved crop, and applying (or removing) a crop on a layer only trims or restores its edges: the picture keeps its scale and its place on the frame, and the box becomes the part kept; the render cuts the same part (stored as fractions of the picture, never pixels) and fills the layer's box with it, as the preview does
- Zoom any clip inside its box, 100 to 400%, and choose what shows (drag the picture on the main track); the box never changes size
- Deletes ask first, with "Don't ask again" in the dialog (kept on the device; Edit settings turns asking back on)
- Tool rail order: Split, Delete, Duplicate first, then the clip's look, then whole-layer tools
- Remove all gaps on a video layer (from the layer's number, or Gaps in the tool rail): only that layer closes up, nothing on other layers moves, and doing it again changes nothing
- Delete a layer from its panel (video, text or shape): the ones above come down, references to it go too; V1 is emptied instead
- A hidden video layer is a thin row without pictures until it is shown again
- A click on empty timeline (a gap, bare track, between rows, past either end) deselects; the ruler keeps the selection
- Track an object: tap or circle it on one frame (a local model outlines it; + and - adjust), a bar fills while it is tracked over the clip's stretch (30 s cap, 300 s on a capable server), the footage plays with its outline and then either the object moves to a layer of its own, see-through everywhere else, or only the tracking data is kept in the project; effects on that layer act on the object alone; Finer edges outlines it again from its frames in the background, then asks what to do with it; on that layer the blur has an Area that widens it around the object
- Per-clip LUT, from packs the user clones into `.assets/luts/`; ave ships none
- Per-clip colour grading, phone first: Filter (the LUT library as a swipeable strip, with a strength) and Adjust (exposure, contrast, highlights, shadows, saturation, warmth, tint); hold to compare with the original, apply to all clips; main-track clips preview it, the render applies it
- Per-clip effects on the main track and on layers: Blur (strength) and Outline (width, colour) on the whole picture; preview and render
- Freely layered overlays, multi-track PiP
- One dialog per layer kind: a tabbed sheet, a 30% bottom drawer on a phone (text: font, size, outline, shadow, box, layout; clip: scale, rotation, position, crop, filter, adjust, effects; shape: form, blur, fill)
- Item tools (split, freeze, remove, layer order, mute, crop, case) share the bottom tool rail with the general tools; the timeline header keeps add, clock and zoom
- Phone-first controls
- Reorder a project's sources by press and hold on a phone
- Memes & sounds sheet: funny clips and instant sounds land at the playhead (a soundboard while playing)
- TODO: Audition a meme or sound before adding it
- TODO: Audio clips first-class
- TODO: Sync layers by sound, proven on real footage
- TODO: Pull a main-track clip past 0:00 or any item past the project end, hidden at the edge
- TODO: Selection, duplicate and delete behave alike
- TODO: Group selections can be edited
- TODO: Undo / redo keep preview honest
- TODO: Keyboard shortcuts
- TODO: Consistent delete confirms for shapes, audio and subtitle lines
- TODO: Playhead survives a trim
- TODO: Header Split / Duplicate / Delete act on the selected element
- TODO: Controls act on what they show
- TODO: Layers behave alike
- TODO: Drags, Escape, snapping and preview presses are consistent
- TODO: Hidden subtitles behave as hidden
- TODO: Timeline scale and channel choice
- TODO: Trims show their gap changes while dragging
- TODO: One dialog for audio layers
- TODO: Image overlays
- TODO: Track any area or object (a dashboard, a person, a number plate) and attach effects that follow it (blur first), locally, up to a configurable length (`AVE_TRACK_MAX_SECONDS`; default 30 s, 300 s on a capable machine)
- TODO: Stabilise a shaky clip from its own motion or the camera's gyro data, optionally locked to a tracked area, locally, up to a configurable length (`AVE_STABILISE_MAX_SECONDS`, default 30 s)
- TODO: Transitions between clips, with a set duration
- TODO: Zoom that moves over time (a start and an end zoom per clip)
- TODO: Desktop NLE layout
- Apply a clip's zoom, scale, rotation, position, crop or effects to every clip on its layer, after a warning when it replaces their own
- Grade a whole video layer from its panel; clips' own filters and adjustments are removed, after a warning
- TODO: A layer's grade shows in the preview

### Captions, text and fonts
- Subtitles burn into renders (library clips too)
- Export the subtitles in the timeline as an .srt from the subtitle layer's panel, timed to the exported video
- Edit the transcript as raw .srt from S1's panel (or the project page), with find and replace that finds phrases across words, and the browser's spell check
- Retry a part: drag a stretch of the timeline and have just that heard again; the words land on a second subtitle row (S2) and stand in for S1's there, in this edit only; delete S2 to go back
- A line said again within a few seconds is kept each time: voiced parts of the audio with no words are transcribed again on their own
- Trim snaps to clip edges on any layer and the needle
- Click a clip: near an edge goes there, first click focuses, then start/end by half
- Text strip, resetting subtitles
- Text is drawn at the size asked for; a line too big for the frame clips at its edge
- Text shadow: soft 4-copy fade in the render and the preview, on text and subtitles
- Built-in "Soft shadow" text style (always listed, not editable)
- TODO: Subtitle colour and highlight controls
- TODO: Subtitle language setting
- TODO: Add a missing word by hand
- TODO: Caption settings survive autosave
- TODO: Saved font style presets

### Audio and music
- Music pulled off a reference reel
- TODO: Footage volume belongs to the edit
- TODO: Music from the project page
- TODO: Speech audio cleanup on export (noise, gate, compress, level, limit) (backend done, export modal control pending)

### AI editing
- Work in progress: off and hidden unless the server runs with `AVE_AI_FEATURES=1`
- Project page chat (MongoDB history)
- Editor chat
- Answer questions about the project
- Cut an edit from transcripts
- Cut from footage (vision)
- Change the open edit
- Clean up dialogue
- Screencast over camera
- Draw on missing footage
- Cut to the song, beat snapping
- Words on screen
- Grade and reframe clips
- From one long ride
- Automatic after ingest
- One story per reel
- Storyboarded from whole-clip subtitles
- Keep what was said whole, short or medium
- Cut pauses and fillers
- Picks the account per clip
- Reel text fonts and preview
- Default frame: 9:16 reels, 16:9 otherwise
- Moments list on the ingested clip page: every indexed spoken thought and action peak, playable
- Make a reel from ticked moments (added to the clip's reels, no model)
- Moments a reel plays are marked in the list
- Transcribe on an uploaded clip also finds its moments (ingest runs in place; the master is never moved)
- Up to 50 reels a run (reels are unrendered drafts; render on demand)
- Backends: Ollama, MLX, Claude
- TODO: Show how the request was read
- TODO: Approve storyboard before planning
- TODO: Stop stops it
- TODO: Backend badge tells the truth
- TODO: Ready reels on home screen
- TODO: Reels across several files
- TODO: Beat snapping never reuses footage
- TODO: A change can look at the footage too
- TODO: A clip says which account it is for
- TODO: Reel picks judged on more rides
- TODO: Reels with music
- TODO: Drives every editor action
- TODO: Cuts a reel from speech alone
- TODO: Long recordings keep screencast layer
- TODO: Illustrations from a local model or Claude Code
- TODO: Reels from a finished long-form video

### Render and export
- Gear icon in the editor opens edit settings (aspect ratio, content container, quality); they are saved in the edit JSON, so each edit exports at its own ratio and quality
- Export queues the in-memory edit for baking and the Melt render; with unsaved changes it asks whether to save first
- Content container: the box the video sits in, the same as the aspect ratio or a fixed wider shape (4:3 in a 9:16 reel), always full width; no crop or zoom changes it or leaves bars in it
- Changing the ratio re-fits clip and shape boxes so they keep their shape
- Going to a narrower ratio can remove the black bars only (default) or shrink to fit
- Agent cuts keep the last word and finish the sentence
- HDR sources
- Render ends at the last item on the timeline (text card, shape, clip or layer)
- Save to device in installed PWA
- Remotion retired
- TODO: Ratio change re-fits boxes from every entry point (project page, saved edits) and text overlays
- TODO: More export options (quality, range)
- TODO: Render quality is a project setting, or labelled as a device one
- TODO: Spike: Melt + HyperFrames
- TODO: Render renders the edit chosen
- TODO: Bake and render progress shows in the Render card, not the project header
- TODO: Render only an in/out range of the timeline
- TODO: 10-bit edit-wide LUT grade
- TODO: Channel mix download

### Phone app (PWA)
- Every download works installed
- One server and one on-device server connected at a time, each picked by radio in Settings; the type comes from /health; Off disconnects that kind
- Adding a server tests it first and shows its address, version, type and AI features; it is added only on confirm
- Removing a server asks first
- Full screen button for a plain browser tab (not shown in an installed app)
- Suggests adding ave to the home screen on a phone or tablet browser, until dismissed
- Phone editor in the style of Edits: Export and quality chip in the header, undo/redo in the transport row, filmstrip clips with a yellow selection
- TODO: The rest of the Edits look: taller timeline with a full-height needle, + at the end of the main track, X to close, keyframes
- TODO: A real LUT preview on the phone (plays and scrubs, matches the render)
- TODO: Render on the phone's own server, no other machine (Galaxy S26 Ultra)
- TODO: Says when behind the server
- TODO: Profile the phone UI jank (frame-time overlay, DevTools profile)
- TODO: Tune the web editor on the phone (rAF playhead, virtualized timeline, split components)
- TODO: Native Android editor UI (Kotlin + Compose APK, ExoPlayer + GL LUT)
- TODO: A light version that works without a server

## Non-functional

### Parity: preview and render
- Text and subtitle shadow
- TODO: LUT on the phone (9.8)
- TODO: Repo fonts (5.7)
- TODO: Free crop on an overlay layer (4.24)
- TODO: Grade and framing after undo / redo (4.6)

### Parity: mobile and desktop
- TODO: Mobile: bake and render progress covers the project title (8.14)
- TODO: Mobile: Load covers the edit's name and date (3.5)
- TODO: Mobile: remove an audio clip (4.3)
- TODO: Mobile: close a single gap (4.9)
- TODO: Desktop: editor layout still stacks vertically (4.17)

### Parity: human and agent
- TODO: Agent can do every editor action a person can (7.7)

### Performance
- TODO: Verbatim transcription fast enough
- Proxies that scrub well (editor, per project)
- Download proxies to the device, so the editor preview plays them from local storage
- TODO: Long source not baked whole for a short edit
- TODO: First Max render is quick enough
- TODO: General performance pass

### Reliability
- API keeps answering during render
- Project page shows a render that is still baking sources (source, time, size)
- Render from the UI queues and returns at once; bakes and renders run in the background, one per project
- TODO: Center Audio cannot crash server
- TODO: Resumable upload API
- TODO: One job at a time on local model, busy signal
- TODO: Error and empty states
- TODO: Long-running work handling

### Data safety and integrity
- TODO: Verified upload on the Pi
- TODO: Data safety

### Security and privacy
- Self-hosted on your own hardware: no hosted service, no login, for a network you trust
- Local models (Ollama, MLX)
- TODO: Hosted models get only the transcript, from the timeline's exported subtitles
- TODO: HTTPS for the phone

### Accessibility
- TODO: Accessibility pass

### Compatibility
- Android-first, iOS degraded
- TODO: Repo fonts for remote renders
- TODO: Fontconfig cache in repo
- TODO: Font checks

### Deployment and operations
- Temporal: decided not needed yet
- One container image for the server (arm64; the UI is on GitHub Pages)
- Helm chart for the server (`charts/ave`), installable on any cluster
- TODO: Worker and API images
- TODO: Compose stack
- TODO: k3s rehearsal and manifests
- TODO: Homelab scheduling and storage
- TODO: Open questions from phase 1

### Maintainability
- Dev server reloads on change (`node --watch`)
- TODO: Remove orphans

## QA

Issues found by testing `main` (9d93e42 and f8841cb) on 2026-12-31: Linux, headless Chromium at desktop size unless said. P1 loses work or gives wrong output, P2 a feature is broken or misleading, P3 polish and test upkeep. Titles say **regression** where something that worked stopped working.

### Product

#### Preview
- **P1, regression: The preview of a graded clip can stay black**
  - Steps: give a main track clip a filter, an adjustment or a layer grade, then open the editor, a few times over. A new crop rebuilds the same drawing surface
  - Expected: the graded picture
  - Actual: the preview is black and stays black through stepping and playing. Seen about 1 load in 4 to 1 in 12
  - Regression: yes, from the 2026-12-24 change that copies each video frame once to the LUT canvas, made before ave moved here
  - Checked: run in headless Chromium. The first frame upload comes out empty with no error, and every later `texSubImage2D` fails (`LutCanvas.svelte`). Not tried on Safari or a real phone
- **P2: A flat (not colour recovered) DJI clip turns black in the preview on crop and other edits**
  - Steps: add such a clip as a source, open it in the editor, apply a crop
  - Expected: the preview keeps showing the footage
  - Actual: the preview goes black (user report)
  - Regression: not known
  - Checked: not reproduced. Possible causes: the graded preview issue above, or the browser cannot draw the 10-bit HEVC original

#### Layers and transform
- **P2, regression: Scale turns a layer's box into the frame's shape**
  - Steps: on a video layer with a wide box, open Transform, Scale and drag
  - Expected: the box grows or shrinks with the same shape
  - Actual: width and height take the same percentage, so the picture is cropped
  - Regression: yes, since crop started giving boxes other shapes. A fix is on branch `fix-layer-scale-aspect`, not merged
  - Checked: run in browser at phone width
- **P2, new in #26: Apply to layer for Scale reshapes the other clips**
  - Steps: two clips of different shapes on a layer, open one's Scale tab, tap Apply to V2
  - Expected: each clip is scaled and keeps its shape
  - Actual: the others get the first clip's width and height, so a 9:16 picture becomes a wide strip
  - Regression: new with Apply to layer (#26)
  - Checked: run in browser at phone width

#### Timeline
- **P3, regression: The trim handles are rounded again**
  - Steps: select a clip in the timeline
  - Expected: straight bars, as `trim-handles.spec.mjs` asks
  - Actual: rounded ends
  - Regression: yes, from the 2026-12-28 crop stage change made before ave moved here, unless the new look is wanted
  - Checked: run in browser
- **P3: The README still says a second click goes to the start or end of a clip**
  - Steps: click a selected clip away from its edges
  - Expected: as "Timeline behavior" in the README and `needle-edge.spec.mjs` say
  - Actual: the needle stays where it is
  - Regression: a deliberate change of 2026-12-28, so the README and the test are stale
  - Checked: run in browser and read the code

#### Object tracking
- **P2: Tracking a plain coloured object shrinks the outline**
  - Steps: track an evenly coloured shape that moves, move it to a new layer, add blur, export
  - Expected: the blur covers the object to the end
  - Actual: the outline shrinks to a corner of the object within 4 seconds, and Finer edges does not bring it back
  - Regression: no
  - Checked: run on a made-up flat square. A textured patch kept its size. Not tried on real footage

#### Render and export
- **P2: Subtitles are left out of an export without any warning on some installs**
  - Steps: export an edit with subtitles on, on a server with melt 7.22 (Ubuntu 24.04)
  - Expected: subtitles burned in, or an error
  - Actual: the video renders without them, because this melt has no `subtitle` filter
  - Regression: no, depends on the melt version
  - Checked: `render-layers.spec.mjs` fails and `melt -query filters` lists no `subtitle`

#### Projects and clips
- **P3: A missing project gives a blank page, a missing clip gives working-looking buttons**
  - Steps: open `/project/does-not-exist`, then `/clip/does-not-exist`
  - Expected: a message that there is no such thing
  - Actual: the project page stays blank with a "Project not found" script error; the clip page shows its quick actions
  - Regression: not known
  - Checked: run in browser at phone width

#### Setup
- **P3, regression: The README's Running steps skip the Python packages**
  - Steps: start the server as "Running" says, then use tracking
  - Expected: it works
  - Actual: the server uses the system `python3`, which does not have the packages `uv` installs. The "Python" section says to use `uv run npm start`
  - Regression: yes, since the move to uv (#23)
  - Checked: read the README and `lib/tracking.js`

### Tests and CI

#### CI
- **P2: CI runs no tests**
  - Steps: open a pull request
  - Expected: the unit and browser tests run
  - Actual: only lint and the UI build run, so failing tests reach `main` unseen
  - Regression: no, CI has never run them
  - Checked: read `.github/workflows/ci.yml`

#### Browser tests
- **P3: Six chat and home page tests fail without `AVE_AI_FEATURES=1`**
  - Steps: `npm test`
  - Expected: a clean run
  - Actual: five tests in `chats.spec.mjs` and one in `pages-load.spec.mjs` fail, because the test server does not turn the AI features on
  - Regression: the tests did not follow the AI features being turned off by default
  - Checked: run in browser; all pass with the variable set
- **P3: The clip speed preview test uses a selector that matches three buttons**
  - Steps: run `clip-speed.spec.mjs`
  - Expected: passes
  - Actual: fails, as the timecode now also holds the In and Out buttons
  - Regression: stale test, the preview itself is right
  - Checked: run in browser; passes with the selector narrowed
- **P3: The reference layer editor test matches two video elements**
  - Steps: run `reference-layers.spec.mjs`
  - Expected: passes
  - Actual: fails on a layer that now holds two videos
  - Regression: stale test, the layer itself behaves
  - Checked: run in browser; passes with the visible video picked
- **P3: The connected server test expects no Projects link when no server is connected**
  - Steps: run `connected-server.spec.mjs`
  - Expected: passes
  - Actual: fails, as pages can now be looked at without a server
  - Regression: stale test after that change
  - Checked: run in browser

#### Unit tests
- **P3: Three colour grade unit tests fail on a fresh clone**
  - Steps: `node --test src/server/lib/grade.test.js`
  - Expected: passes
  - Actual: fails until `src/server/scripts/generate-basic-luts.py` has been run
  - Regression: no
  - Checked: run both ways

### Not tested

- Safari, a real iPhone or Android phone, and the installed app
- Real footage, including HDR and flat DJI clips
- Making subtitles, ingest and moments, which need whisper
- AI features, which need a local model and MongoDB
- The Docker image, the Helm chart and a Raspberry Pi
- Visuals from subtitles, which is not on `main`

Related: [[backlog]], [[README]], [[editor]], [[rendering]], [[genai]], [[pipeline]]
