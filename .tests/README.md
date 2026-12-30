# AVE end-to-end tests

Run with Playwright:

```bash
npm test              # headless run
npm run test:ui       # interactive UI mode
npm run test:debug    # step-through debugging
```

The Playwright config starts its own AVE Express server (port 3100) and Vite dev
server (port 5174, proxying to 3100), so the tests always run the checked-out
code and never touch the dev servers on 3000 and 5173. Override the ports with
`AVE_TEST_API_PORT` and `AVE_TEST_UI_PORT`.

## Run one at a time on a desktop machine

Do not run several copies of the suite at once, least of all the render tests
(`render-layers`, `render-output`, `reference-layers`): each copy is a browser, a
Vite server, an API server, ffmpeg and melt. melt is the large one: a 4K render of a
few seconds peaked at 5.5 GB (3.4 GB since `threads=4 buffer=2`, `render-quality.js`).

On 2026-12-23 three copies at once, on a 15 GB Ubuntu desktop, took the desktop down:

- 15:49:01 the three runs start, each with a melt of that size. Memory pressure for the user's session reaches 80%.
- 15:49:52 `systemd-oomd` acts on more than 50% for 20 s and kills a part of the
  session. It picks by memory reclaim activity, not by who caused it: it chose GNOME
  Shell (528 MB), then Thunderbird. With GNOME Shell gone, the login ends and gdm
  shows its greeter. gdm did not crash.
- After that melt aborts (SIGABRT) on render after render: "Failed to create
  wl_display", "Could not load the Qt platform plugin". Its Qt modules needed a
  display and the desktop was gone. The aborts were a result of the crash; melt's
  memory use was the cause. The server now has melt draw offscreen, so renders work
  with no desktop.

Run one file at a time. A cap makes the tests the first to go when they use too much,
though it does not rule out memory pressure on the rest of the session:

```bash
systemd-run --user --scope -p MemoryMax=7G -p MemorySwapMax=0 \
  npx playwright test -c .tests render-output
```

To see whether this happened: `journalctl -u systemd-oomd | grep Killed`.

## Test account

All test projects are created under the `test` account listed in `.ave.json`.
Project names look like `2026-10-27-test-<label>-<random>` and are cleaned up
after each run.

## Test fixtures

- `fixtures/videos.mjs` generates solid-colour MP4s with ffmpeg (red, green,
  yellow, blue). Generated files are cached under `.tests/.cache/videos/`.
- `fixtures/projects.mjs` creates and deletes test projects via the API and the
  filesystem.
- `fixtures/render.mjs` uploads videos, renders an edit with melt and waits for
  it, and reads the output back: the colour under given points on every frame
  (`frameColors`, `runs`), the peak audio level (`peakDb`), the frame rate.

## Current coverage

`editor-preview.spec.mjs` covers the video preview path:

1. Upload a 2-second solid-red video and play it on `/project/<name>/preview`.
2. Upload several solid-colour videos and verify the preview loads the first one.
3. Open `/project/<name>/editor` and verify the source video preview is visible.

`render-output.spec.mjs` renders edits made of solid-colour sources and checks
every output frame, so a frame where the wrong layer is on top fails the test:
layers that touch, layers that start at a cut, timing across many cuts, a layer
longer than its source, sound from a source at another frame rate, a layer
filling a box of any shape, fades on layers and on main-track clips, and the
edit's frame rate.

`render-layers.spec.mjs` renders one edit per layer kind in a 16:9 project
and checks where and when each draws: a video layer in its box and a higher
track over a lower one; text and subtitles in their place during their range
only (and no subtitles when they are off); a blur shape blurring only inside
the rectangle or ellipse and only during its range, over layers too, and also
when the edit uses a font from `.assets/fonts/` (melt then runs without Qt); a fill
shape; text over a blur staying sharp. Blur is measured on a checkerboard
source (`generateCheckerVideo`) with `grabFrame` and `regionStats`.

`preview-playback.spec.mjs` plays edits in the editor with network latency and
samples every animation frame: layers have a picture from their first frame and
across a change, stay in step with the main track, the main video keeps a
picture across a cut to another source, layers wait while the main video
loads, play does not jump back while the page finishes loading, and fades show.

`editor-editing.spec.mjs` covers editing actions: undo straight after an edit.

`editor-timeline.spec.mjs` covers the timeline at frame level: arrow keys and
the frame buttons step one frame, the clock reads frames, clicking a clip that
is already selected leaves the needle alone, pinch (ctrl + scroll) zooms in
to single-frame ticks, pressing the ruler or typing into the clock puts the
needle on a frame, and while playing the clock steps a whole frame at a time.

`editor-subtitles.spec.mjs` covers subtitle lines edited like text overlays:
retyped on the frame (the transcript is left alone), trimmed by an edge, moved
by the body, split at the needle and deleted, and, zoomed out on a word-level
transcript, short words sharing a tile instead of drawing over each other.

`preview-frame.spec.mjs` covers a 4:3 picture in a 9:16 frame in the preview; `render-layers.spec.mjs`
covers it in the render.
`edits.spec.mjs` covers renaming a saved edit and saving over one with no prompt.
`preview-fonts.spec.mjs` covers the preview drawing text in the chosen font from the
server's file. `chats.spec.mjs` covers the home input opening a chat and the chat page; `templates.spec.mjs` the
Reels and YouTube templates and the default font on the create page. `src/server/lib/chat-agent.test.js` covers which question comes when.

`pages-load.spec.mjs` checks ingestion is on `/ingest` and off the home page, and
opens every page and fails on any page error or an
error shown in place of the page.
