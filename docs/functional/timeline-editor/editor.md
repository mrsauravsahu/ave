# Editor timeline rules

`src/ui/src/routes/project/[name]/editor/+page.svelte`. What the timeline does and
why, so changes keep it consistent.

## Tracks

- **V1 (track 0), main track**: clips play in sequence; a gap is the next clip's
  `gapBefore`. Timeline position = `clipOffset`.
- **Layers (track >= 1)**: placed in time with `assembledInTime/OutTime`; a higher
  track draws over a lower one (preview and render both sort by track).
- **References** (`reference: {track}`): show a lower track in a box,
  following its cuts; must sit above the track they show. "Webcam on top of a
  screencast" = Add -> Reference layer -> V1, size it with Layout, optionally hide
  V1's picture (its sound keeps playing).
- Layers V2+ reorder with the up/down arrows by their label (`swapLayers`:
  clips, hidden state and reference pointers move together; blocked if a
  reference would end up at/below its target). V1 never swaps.

- **Names**: `layerNames` in the edit, keyed by kind and zero-based number
  (`video:1` = V2, `text:0`, `shape:0`). The number or icon left of a row opens the
  layer's panel (name; for video, Grade layer and Cut out silences). Swapping or inserting video
  layers renumbers the keys, and a layer that no longer exists loses its name.
  `layerGrades` (a grade for a whole video layer, [[clip-filters]]) follows the same rules.

## Edits on the timeline

- **Trims**: dragging a right edge out fills the gap after it first (V1: next
  clip's `gapBefore` shrinks; layer: stops at the next clip). Trimming a left
  edge in leaves a gap where the footage was (end and later clips stay); growing
  it back uses that gap first. End trims stop at the media's end.
  On a selected video clip, the line on a handle turns into a caret while that
  edge can still reveal footage. Stills have no length limit, so they always show both;
  references show none.
- **Fit to media**: clips/layers/music longer than their media are trimmed to it
  (from `/status mediaDurations`).
- **Split** (per selection) and **Cut all layers** (slice icon): one blade at the
  needle through V1, every layer and reference, text and shapes; music stays
  whole (no in-point in an audio clip, backlog 4.3).
- **Cut out silences** (scissors icon; `src/ui/src/lib/silences.ts`): works on every
  clip of one video layer (V1 or a layer, not a reference). A pause between two
  words of the transcript, or between a word and a clip's edge, of at least "Keep
  pauses under" (0.6 s) moves to a new layer inserted directly above. 0.25 s is
  kept after a word and 0.12 s before one, and cuts land on whole frames.
  - Nothing changes time: the layer keeps gaps, the layers above move up one, and
    the picture and sound play as before until the silences are deleted or hidden
    and the gaps closed. A reference to the cut layer shows its gaps.
  - A clip with no words in it is one silence. Freeze stills are left whole. A
    layer with no speech at all is refused.
  - Fades on a clip that gets cut are dropped, or every piece would dip.
  - A source with no transcript has to be transcribed first; the dialog does it, for
    the parts the layer plays (as Retry subtitles does). A part never transcribed
    counts as silence, so retry subtitles after stretching a clip.
- **Remove all gaps** (fold icon; `src/ui/src/lib/gaps.ts`): closes every gap on one video
  layer and moves nothing else, so other layers, text and music keep their times and may
  no longer line up. V1 closes up to 0:00, a layer to its first clip. Closing a single
  gap (right-click on V1) still brings everything after it along.
- **Delete layer** (the layer's panel): video layers above come down one, keeping their
  names and hidden state; references showing the deleted layer go with it. V1 always
  exists, so it is emptied instead. Asks first unless "Don't ask again" was set.
- **Hidden video layers** are thin rows of plain blocks. They can still be edited, as a
  reference may show them; the layer's panel is back once it is shown.
- **Deselect**: a click on empty timeline clears the selection, if the press began on
  empty timeline too. The ruler and needle keep it, so the needle can be moved for a split.
- **Sync layers** (git-compare icon): pick a clip on the layer to follow (cut,
  e.g. webcam V1), then one on the layer to line up (e.g. screencast); the
  second layer is rebuilt to mirror every cut, gaps where it has no footage,
  after a confirm. Offsets per recording from `GET /source-offsets`
  (src/server/lib/source-sync.js, no model): sound cross-correlation when both have
  audio, else start times from video metadata (`creation_time` read as start OR
  end, whichever makes the recordings overlap; some cameras stamp on close), a
  date-time in the file name, or the imported original name (import record
  matched by import time when it has no `publicName`). File dates never used.
  Errors say why. Known: genai-workspace-intro webcams +1.0 s / +1529 s to the
  screencast; tailscale-vpn webcam +15.38 s.
- **Hover** a video clip: "In clip" and "Source" times (HH:MM:SS.cc).

## On the picture

- A selected clip is outlined in blue (the `info` token) in the preview. There are
  no grab handles on it: a video clip is sized, placed and turned from the
  **Transform** sheet, or dragged straight on the preview. (Shapes keep their
  handles -- resizing is all they do.)
- **Transform** is a floating sheet with three tabs -- Scale, Rotation, Position
  -- one ruler at a time, a value on the right and a check to close, after the
  phone editors' transform panel. The rulers are `src/ui/src/lib/RulerSlider.svelte`:
  the needle stays in the middle and the scale is dragged under it (arrow keys
  step, shift steps by ten). It writes the clip's `layout` (scale about its own
  centre, keeping the box's shape, and the centre's position, both percent of the
  band) and `rotate` (degrees); Reset drops both. The old Layout row of X/Y/W/H sliders above the
  timeline is gone -- this replaced it, and uniform scale is what the sheet
  offers.
- **Zoom** (a tab of the same sheet) zooms the picture inside its box, which keeps
  its size, and slides what shows; on the main track the picture can be dragged on
  the preview. In an edit with a content container of its own it takes the place of
  Scale and Position on the main track. Saved as `zoom` on the clip; see
  "Zoom and the content container" in `docs/functional/timeline-editor/clip-filters.md`.
- **Crop** stages a draft, and nothing is written to the clip until **Apply
  crop**; Cancel leaves it as it was. Pick a ratio (or Project default) and the
  preview shows the whole picture with a crop box over it: a handle on every
  corner and edge (sized for a thumb), the box itself draggable, the outside
  dimmed. A preset keeps its shape while it is resized; **Free** keeps none, and
  Shift locks the shape on a desktop. A box left at its preset's own size is
  saved as the ratio plus offsets (the X/Y rulers still move it); any other box
  is saved as a free `rect`. Reset box puts it back. See `docs/functional/timeline-editor/clip-filters.md`
  for what the render does with it. Free needs the clip to be on the preview
  (the one under the needle); a layer's crop is a preset only.
- **The grade the preview shows** is the clip's own LUT, drawn through WebGL2
  (`LutCanvas.svelte`). There is no edit-wide grade: the project LUT picker is
  gone, a grade belongs to a clip, and an ungraded clip previews and renders as
  its source looks. A **graded HDR clip carries one more step**:
  the render converts an HLG clip to BT.709 before any grade, and the browser
  just plays the raw file, so the preview applies the same conversion as a cube
  (`GET /renderers/mlt/luts/hdr`, built by `src/server/lib/hdr-preview.js` from the
  very filters the producer uses) chained ahead of the grade with `composeCubes`.
  `/status` `hdrSources` says which sources could need it. Without this the
  render came back visibly graded next to a preview that showed nothing of the
  sort. The
  cube is an approximation of the filter chain -- about 33 dB against a melt
  frame -- so it reads the same, not bit for bit.

## Fonts

- The picker lists **one entry per font file** in `.assets/fonts/` -- "Britti Sans Trial
  Bold", "Britti Sans Trial Light Italic" -- not one per family, because a
  family is not something the render can draw: it has to be told which face.
  System fonts stay one entry per family.
- An entry's name is its fontconfig full name, and `resolveFontName`
  (`src/server/lib/fonts.js`) turns it back into family + weight + slant for melt.
  The name cannot be handed to melt as a family: `fc-match "Britti Sans Trial
  Bold"` returns the *italic* file, which is the one carrying that alias.
- The preview registers that one file under the name the picker showed, so the
  editor draws the face the render will use.
- **B** and **I** beside the picker are the subtitles' own weight and slant
  (`defaultFontWeight`, `defaultFontItalic`), and the fallback for a text
  overlay that sets neither. A face picked as Bold is already bold; these are
  for a family whose faces the chooser did not split, and for italic on a face
  that has none.

## Text strip

Font, colour, Highlight (box on/off), Bold, Italic, case (Aa), Y/inset/size/
alignment. Applies to the selected text, all shift-selected texts ("N selected"),
or every text with "All".

## Retrying a part (S1 and S2)

S1 is the transcript's row. **Retry a part** hears a picked stretch of V1 again
(`POST /subtitles/part`, 2 minutes of a source at most) and keeps the words in the edit:
`subtitleRetries` on the clip says which source seconds were heard, and the words are
`subtitleAdded` lines with `layer: 1`, drawn as S2.

- S1 lines whose middle is in a retried part are greyed and not shown or rendered. Their
  own edits stay, and come back when S2 is deleted. The transcript file never changes.
- They are source times, so they follow later cuts. Retrying a part again replaces what
  the last try gave there. Cut out silences counts S2's words as speech.
- The pick is trusted, so nothing is dropped as noise, and it is heard both whole and
  split at its pauses; the way that finds more words wins. The same pick gives the same
  answer, so a word still missing needs a different pick.

## Exporting the timeline's subtitles

**Export Subtitles in timeline** in the subtitle layer's panel downloads an .srt of the
lines on the timeline only (`timelineSrt` in `src/ui/src/lib/srt-edit.ts`): cuts, speed,
this edit's changes and S2 are applied, and clips with subtitles off are left out. Times
count from In, so the file matches the exported video.

## Editing the transcript (.srt)

S1's panel opens the source's `.subtitle.srt` as text. It is the source's file, so every
edit using it changes, and the editor's undo does not cover it.

- Find reads the words as running text, so "gen ai" finds two one-word blocks. Replacing
  with as many words keeps each one's time; with another number, the blocks become one.
- Replace all also runs on what this edit holds: S2's words and reworded lines.
- Saving puts blocks in time order and numbers them.
  Words an old rounding fault put a second late (ending before they start) are put back. It is refused, with the line, when a
  time cannot be read, ends before it starts, or text has no time.
- A word's edits are keyed by its start time; when a save moves it, this edit's follow
  (`movedKeys`). Retry subtitles writes over corrections in what it transcribes.

## Repeats in the transcript

Whisper can return a line once when it was said twice within a stretch, with no words
where the repeat was. `src/server/scripts/subtitle_spans.py` transcribes every voiced part
with no words again on its own (0.5 s or more; `fill_holes`). A segment is thrown away
as noise only when Whisper doubts both that it is speech and its words. Transcripts made
before 2026-12-28 need Retry subtitles. Test: `uv run python3 src/server/scripts/test_subtitle_spans.py`.

## Resetting subtitles

Every subtitle change lives on the clip -- `subtitleShifts` (moved),
`subtitleEdits` (trimmed, reworded, removed) and `subtitleAdded` (the half of a
split line) -- and the transcript beside the source is never written to by the
editor. **Reset subtitles**, beside the Subtitles toggle in the placement strip,
drops those three so each clip shows exactly what its own
`<source>.subtitle.srt` carries. It acts on the selected clip, or on every clip
when nothing is selected, and asks first, because the changes it drops are gone.

## Saving

Autosave writes the working timeline to `ave.json` every change (1 s). Save is
disabled with an empty timeline or a saved edit with no changes (`isDirty`).
Discard does not yet behave as named (backlog 3.1). New Edit empties the working
timeline (backlog 3.2).

Related: [[rendering]], [[clip-filters]], [[DESIGN]], [[feature-map]], [[backlog]]
