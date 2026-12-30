---
notion: https://app.notion.com/p/3b68d9b5959f81248884c6f92f6080f5
---

# AVE UI Design

Design spec for a clean, minimal, mobile-first UI for automated-video-editing (ave).

Status: draft v1. Scope: phone UI first. Desktop is a later pass (see "Desktop, later").

---

## 1. Product framing

ave is an *automated* editor, not a manual NLE. The heavy work (transcription, word
emphasis, caption layout, rendering) is done by the pipeline.

There are two very different jobs, and the UI must not charge the price of the second one
for the first:

**A. One clip, one fix.** "Center this", "crop it to 9:16", "burn subtitles on it",
"fix the audio". No project, no naming, no filing. Upload -> tap an action -> get a file
back. This is the majority of sessions and it should take three taps.

**B. Make a piece.** Several clips, ordering, captions, emphasis, a real render. This is
what a **project** is for, and it is the only place the word "project" appears.

So the flow is **upload first, decide later**. Uploading is the front door and is always
useful on its own. A project is something you *promote* clips into once you know you want
one - never a prerequisite for touching a video.

Beyond that, the phone UI optimizes for **review and approve**, not frame-accurate
timeline surgery. Anything that needs a mouse and a big timeline is a desktop concern.

Design north star: *open the app, the upload button is right there; if all you wanted was
one fix, you are already done.*

---

## 2. Principles

- **Phone-first, thumb-reachable.** Primary actions live in the bottom third of the
  screen. Nothing critical in the top corners.
- **One primary action per screen.** Each screen has a single obvious next step as a
  full-width or floating button. Secondary actions are demoted (overflow menu, swipe).
- **Minimal chrome.** No persistent sidebars, no dense toolbars. Content first, controls
  appear on demand.
- **Status is always legible at a glance.** A project's pipeline state is shown as a
  simple stepper, not buried in logs. Logs are one tap away, not in your face.
- **Automation is visible but not blocking.** Stages run in the background; the UI keeps
  working while a render churns. Progress is ambient, never a full-screen spinner you
  cannot escape.
- **Forgiving touch targets.** Minimum 44x44pt tap targets, generous spacing, no tiny
  icon rows.
- **No setup tax.** Nothing is a prerequisite for anything else. You never name, file, or
  create a container before you are allowed to do the thing you opened the app for.
  Projects are opt-in, created only when you actually need multi-clip editing.
- **Fast to nothing.** Empty states are friendly and point at the single next action
  (upload a clip).

---

## 3. Information architecture

Three top-level surfaces, reachable from a bottom tab bar:

```
[ Clips ]   [ Ingest ]   [ Projects ]
```

- **Clips** - **the default landing tab.** Everything you have uploaded, newest first,
  with the upload button pinned. Tapping a clip opens quick actions. This is where the
  one-clip-one-fix flow lives and ends.
- **Ingest** - camera cards landing on the machine: MP4 + `.LRF` pairs waiting in the
  drop dir, and everything already ingested. The ingestor is not a separate app on a
  separate port; it is this tab.
- **Projects** - multi-clip pieces going through the pipeline. Only entered deliberately.

**Ideas** (stickies) are gone as a *top-level* concept but not as a concept: an idea is a
loose group of clips you are not ready to edit yet, which is a genuinely different thing
from a project. They move behind an **Ideas** filter chip on the Clips tab, and stay a
first-class destination when you file a selection.

Everything else is a push screen off one of these. Back is always top-left and always goes
one level up.

Navigation model:

```
Clips tab (landing)
  -> [ Upload ]                       <- always present, primary
  -> Clip detail = quick actions      <- center / crop / trim / audio / subtitles
       -> Result sheet: Save to photos | Share | Use in a project
  -> Select clips -> "New project" or "Add to project..."
Projects tab
  -> Project detail (pipeline stepper)
       -> Subtitles review
       -> Caption/clip editor
       -> Preview + Render
```

The single bridge between the two worlds is **"Use in a project"** / **"New project"**.
It is the only place a project gets created, and it is never on the critical path to a
quick fix.

---

## 4. Visual language

Minimal, high-contrast, content-forward. The video thumbnails are the color; the UI is
quiet around them.

**Type**
- One display accent for the wordmark only ("ave").
- UI text: system font stack (SF on iOS, Roboto on Android) for speed and native feel.
- Scale: Title 20/28 semibold, Body 16/24, Caption 13/18 muted.

**Color (tokens, light + dark)**
- `bg` - app background (near-white / near-black).
- `surface` - cards, sheets (one step off bg).
- `text` / `text-muted`.
- `accent` - single brand accent for primary buttons and active states.
- Status colors, used sparingly and only for the stepper/badges:
  - `created` neutral, `uploaded` amber, `configured` blue, `rendered` green,
    `failed` red.
- Dark mode is the default assumption for a phone used on the go; both themes ship.

**Shape & depth**
- 12-16px corner radius on cards and sheets.
- Flat surfaces, hairline dividers, at most one soft shadow layer (bottom sheets).
- No gradients except optional thumbnail scrims for text legibility.

**Motion**
- Short (150-200ms) ease-out transitions for sheets and tab changes.
- Progress uses a slim indeterminate/determinate bar, not a spinning donut.

---

## 5. Core components

- **Bottom tab bar** - 2 tabs, labels + icons, active tint = accent.
- **Upload button** - pinned above the tab bar on the Clips tab. Opens the OS picker
  (camera roll / files / record). Uploads run in the background with a slim progress bar
  on the clip card; the UI never blocks on one.
- **Quick action tile** - a big labelled tile in a 2-up grid on clip detail. One tap =
  run. No options screen unless the action genuinely needs one (crop needs an aspect,
  trim needs handles); everything else picks a sane default and offers "Adjust" *after*
  showing the result.
- **Pipeline stepper** - horizontal, scrollable, one node per stage. States: done
  (filled check), active (pulsing), pending (outline), failed (red). Tapping a node opens
  that stage's screen or its log.
- **Clip card** - thumbnail with duration pill, filename caption, multi-select checkmark.
- **Bottom sheet** - the standard modal on phone. Used for create-project, add-to,
  rename, render options. Drag-to-dismiss.
- **Primary action button** - full-width pinned above the tab bar, or a FAB for "add".
- **Status badge** - small pill using status colors.
- **Log drawer** - a bottom sheet that streams the tail of a running stage's log; collapsed
  by default.

---

## 6. Screens (phone wireframes)

ASCII sketches, not pixel specs.

### 6.1 Clips (home)

The landing screen. Upload is the loudest thing on it.

```
+--------------------------------------+
|  ave                       [select]  |
|  [ All ][ Edited ][ Ideas ][On device]  <- filter chips, "All" default;
|                                      |      "On device" only on the phone's
|                                      |      own server (6.11)
|--------------------------------------|
|  [thumb 0:12]      [thumb 0:08]      |   <- 2-up grid, newest first
|  IMG_4821          IMG_4822          |
|  [====----] 62%                      |   <- in-flight upload
|  [thumb 0:21]      [thumb 0:05]      |
|  ...                                 |
|--------------------------------------|
|         [  +  Upload clips  ]        |   <- pinned primary action
|--------------------------------------|
|      [ Clips ]        [ Projects ]   |
+--------------------------------------+
```

Empty state: the wordmark, one line ("Upload a clip to get started"), and the same
Upload button centred. No mention of projects.

Thumbnails are server-rendered first-frame JPEGs (`.../poster`), not `<video>` elements,
so scrolling a long pool costs kilobytes rather than streaming every clip.

Tap a clip -> Quick actions (6.2). Tap `select` -> multi-select, and the pinned button
becomes `Add N clips to…`, which opens the destination sheet (6.10). That sheet is the
*only* project entry point from this tab.

### 6.2 Clip detail = quick actions

No project, no naming, no save-first. Tap an action, it runs on the uploaded clip and
hands you a file.

```
+--------------------------------------+
| <- Back        IMG_4821         ...  |
|--------------------------------------|
|        [   preview player   ]        |
|              0:12                    |
|--------------------------------------|
|  Quick actions                       |
|  +-------------+  +-------------+    |
|  |   Center    |  |Remove channel|   |   <- centred mono / silence one side
|  +-------------+  +-------------+    |
|  +-------------+  +-------------+    |
|  |    Crop     |  |    Trim     |    |   <- 9:16, 1:1, 16:9
|  +-------------+  +-------------+    |
|  +-------------+  +-------------+    |
|  |    Mute     |  |  Subtitles  |    |
|  +-------------+  +-------------+    |
|  +-------------+                     |
|  |   Extract   |                     |   <- audio-only
|  +-------------+                     |
|--------------------------------------|
|       [  Use in a project  ]         |   <- demoted, secondary style
+--------------------------------------+
```

"Center" here means what it means everywhere else in ave: *audio* centering, collapsing a
one-sided stereo recording to a centred mono image. Framing is what Crop is for.

**Actions stack.** Every action writes a new clip rather than mutating the original, so
the result sheet offers **Keep editing this result** - which simply points this screen at
the output. "Remove left channel, then center" is two taps of that loop, and each action
stays small and single-purpose instead of growing combined variants. The chain is visible
as a trail under the clip name (`drop channel -> center`), read back out of the filename,
and every intermediate survives so you can go back to one.

Actions that need one parameter (crop aspect, trim handles) show it inline on this screen
as a small control that appears under the tile - not a pushed configuration screen.

Running an action swaps the tiles for a slim progress bar in place; the preview stays
playable and Back still works. Finished work lands in the result sheet.

### 6.3 Result sheet

```
+--------------------------------------+
|         Centered - IMG_4821      x   |
|--------------------------------------|
|        [ before | after ]            |   <- toggle, same frame
|--------------------------------------|
|  [ Save to photos ]   [ Share ]      |   <- the two normal exits
|                                      |
|  Adjust                          v   |   <- reopen the one parameter
|  Use in a project                    |   <- text link, not a button
+--------------------------------------+
```

The result is kept as a new clip in the Clips tab (tagged `Edited`, original preserved)
so nothing is lost, but the user is never asked to name or file it. Dismissing the sheet
is a valid ending.

### 6.4 Projects (tab)

```
+--------------------------------------+
|  Projects                        12  |
|--------------------------------------|
|  +--------------------------------+  |
|  | [/][/][/]+2  wrong-side-road   |  |   <- clips inside, as a stacked deck
|  |              rendered  5 clips |  |
|  +--------------------------------+  |
|  +--------------------------------+  |
|  | [/][/]       cop-car           |  |
|  |              configured  run.. |  |   <- ambient progress
|  +--------------------------------+  |
|--------------------------------------|
|      [ Clips ]        [ Projects ]   |
+--------------------------------------+
```

Each card shows the project's own clips as a small fanned stack of first frames (up to
three, with a `+N` badge), so a project is recognisable by its footage rather than by a
date-prefixed slug. Like the Clips grid these are cached JPEG posters, so a list of fifty
projects stays cheap.

No FAB here. Projects are born from clips, so the empty state reads "Pick clips in the
Clips tab to start a project" with a button that switches tabs into select mode.

### 6.5 New project (bottom sheet)

Reached only from a clip selection. The clips are already decided, so the sheet asks for
as little as possible and both fields have defaults - `Create` works on first tap.

```
+--------------------------------------+
|      New project - 3 clips       x   |
|--------------------------------------|
|  Name  [ explorewithsahu-______ ]    |
|  (date is prefixed automatically)    |
|                                      |
|  Template   [ default        v ]     |
|                                      |
|            [   Create   ]            |   <- single primary action
+--------------------------------------+
```

### 6.6 Project detail (the hub)

The most important screen. Shows the pipeline as a stepper and the current best preview.

```
+--------------------------------------+
| <- Back        cop-car          ...  |   <- overflow: rename, delete, renderer
|--------------------------------------|
|  Inputs  Subtitles  Emphasis  Render |   <- stepper (scrolls)
|   (v)       (v)       (o)      ( )    |       done / active / pending
|--------------------------------------|
|                                      |
|        [   video preview   ]         |   <- latest render or first input
|              0:14                     |
|                                      |
|--------------------------------------|
|  Next: Generate subtitles            |   <- plain-language next step
|                                      |
|         [  Run subtitles  ]          |   <- primary action = the next stage
|                                      |
|  Logs                            v   |   <- collapsed log drawer
+--------------------------------------+
```

- The primary button always reflects the next pending stage. When everything is done it
  becomes **Render**, then **Export/Share**.
- Tapping a completed stepper node opens its review screen (e.g. Subtitles).
- Long-running stages show ambient progress on the node and in the button; the screen
  stays interactive.

### 6.7 Subtitles review

Automated first pass, human correction second. Read the transcript, fix words inline.

```
+--------------------------------------+
| <- Back     Subtitles: video.mp4     |
|--------------------------------------|
|  [ waveform / scrubber ]      0:03   |
|--------------------------------------|
|  0:00  So this is the *wrong* side   |   <- emphasized words marked
|  0:02  of the road near [Sarjapur]   |   <- tap a word to edit / toggle emphasis
|  0:05  and nobody seems to care      |
|  ...                                 |
|--------------------------------------|
|  Language [ auto v ]  [ Re-run ]     |
|            [   Looks good   ]        |
+--------------------------------------+
```

Tapping a word: edit text, or toggle emphasis on/off (feeds `.emphasis.json`). Keep it to
tap-and-type; no drag selection needed on phone.

### 6.8 Caption / clip editor (light-touch)

Phone editing is trims and caption style, not multi-track. Clips stack vertically; drag
the handle to reorder, pinch is not required.

```
+--------------------------------------+
| <- Back           Editor             |
|--------------------------------------|
|        [   preview player   ]        |
|--------------------------------------|
|  Clips                               |
|  == [thumb] intro          0:04  ::  |   <- :: = drag handle to reorder
|  == [thumb] main           0:11  ::  |
|  == [thumb] outro          0:03  ::  |
|--------------------------------------|
|  Trim  [ |----[====]----| ]          |   <- selected clip in/out
|  Caption style [ bowlbyone  v ]      |
|            [   Save   ]              |
+--------------------------------------+
```

Anything heavier (keyframes, multi-track audio, precise transitions) is explicitly *out
of scope for phone* and lives on desktop.

### 6.9 Preview + Render

```
+--------------------------------------+
| <- Back           Render             |
|--------------------------------------|
|        [   full-bleed preview   ]    |
|--------------------------------------|
|  Quality   ( ) Standard ( ) Max      |
|  Renders                             |
|   render-3   rendered   [ open ]     |
|   render-2   failed     [ log ]      |
|--------------------------------------|
|            [   Render   ]            |
|         [  Export / Share  ]         |   <- native share sheet
+--------------------------------------+
```

Post-processing (audio-centered mono mix) shows up here as a small "Fix audio" action on a
finished render, not as a first-class stage.

### 6.10 Clip selection and the destination sheet

Select mode on the Clips tab replaces desktop drag-and-drop with an explicit,
thumb-friendly select-then-act pattern. Filing is one question - *where do these go?* - so
it is one sheet rather than competing buttons.

```
+--------------------------------------+
|      Add 3 clips to             x    |
|  [ Search projects and ideas    ]    |
|--------------------------------------|
|  [+]  New project                    |
|       Start editing these clips      |
|  [+]  New idea                       |
|       Just group them for later      |
|                                      |
|  IDEAS                               |
|   monsoon ride         4 clips · 2d  |
|   airport run          9 clips · 1w  |
|  PROJECTS                            |
|   2026-08-09-...-overtake  configured|
|   2026-08-01-...-tirepressure        |
+--------------------------------------+
```

The search box filters ideas and projects together; with 50-odd projects, scrolling is not
a realistic way to find one. The two "new" rows always stay pinned at the top, so creating
is never buried under the list of existing things.

Order of selection becomes the initial clip order in the project; it is reorderable later
in the editor (6.8), so this is a hint, not a commitment.

Filing **moves** clips out of the pool into the project or idea, so the grid reloads
afterwards rather than trusting local state.

### 6.11 On device (the phone's gallery)

A fourth filter chip, and the only part of the UI that exists conditionally. It appears
when there is an ave server **on this phone** - userland under Termux, reached over
`localhost` - and then the camera folder is just there, so footage can go into a project
without the photo picker.

```
+--------------------------------------+
|  ave                       [select]  |
|  [ All ][ Edited ][ Ideas ][*On device*]
|  Straight from this phone's gallery  |
|  (37). Opening or filing one copies  |
|  it to the ave server as a clip; the |
|  original stays in the gallery, and  |
|  editing and rendering still happen  |
|  on the server.                      |
|--------------------------------------|
|  [ON DEVICE]       [ON DEVICE]       |   <- chip on every tile
|  DJI_0043.MP4      DJI_0042.MP4      |
|  DJI                DJI              |   <- the gallery folder
+--------------------------------------+
```

Rules the design commits to:

- **The phone is a file source, not a node.** The on-device server lists the camera folder
  and streams a file. The pool, transcription, the editor and rendering stay where they
  are today: on the machine that can afford them. A gallery tile becomes a clip because
  the PWA reads the bytes from `localhost` and uploads them to the ave server - the same
  upload path as always, with the same progress and the same result.
- **The chip is the contract.** An `ON DEVICE` tile is not a clip. It has no uuid, no
  quick actions and no detail screen of its own, because the file is the gallery's, not
  ave's.
- **Copying is implicit, and it is a copy.** Tapping a tile copies it over and opens the
  resulting clip; filing a selection copies each one first and then behaves exactly like
  filing pool clips (6.10). The user is told once, in the line above the grid, rather than
  being asked each time.
- **No deletion, by design.** Nothing in the UI removes a file from the camera roll. The
  gallery is the user's, and ave has no business emptying it. If reclaiming space ever
  becomes a feature it will be deliberate and separately confirmed (backlog 1.8).
- **One folder.** Only the camera's own folder is offered (`DJI`, by configuration), so
  the tab is footage rather than screen recordings and chat videos.
- **Never offered off-device.** The tab is gated on the device server's own answer
  (`GET /api/device`), not on a guess from the URL, so a Mac server, an unreachable
  `localhost` and a server too old to know the route all look the same: no chip.
- **Why this is the only sane reach.** A browser cannot list the gallery; the file picker
  hands over one selection at a time and may transcode on the way. A server on the same
  device reads the folder directly, which is what makes "put the last three rides in a
  project" a tap instead of an upload queue.

Next, not now: the same on-device server is how clips will sync from the gallery to the Pi
backup (backlog 1.18). That is a background job, not a screen, and deliberately out of
this pass.

---

## 7. Interaction notes

- **Upload is never gated.** The Upload button works from a cold start with zero prior
  state. Uploaded clips are usable immediately - no naming, no project, no filing step in
  between.
- **Quick actions are projectless and non-destructive.** They read one uploaded clip and
  write one new clip. The original is untouched, and no project record is created. If the
  user later taps "Use in a project", the edited clip is what gets promoted.
- **Select-then-act over drag-and-drop.** The current desktop UI relies on dragging
  inbox clips onto stickies/projects. On touch that is fiddly; replace with multi-select +
  an action bar. (Keep drag-and-drop as a desktop enhancement.)
- **Background stages.** Kicking off a stage returns you to the project hub immediately.
  A subtle running indicator sits on the stepper node and the tab bar badge.
- **Optimistic + reconciled.** Show the intended state instantly, reconcile against the
  server (`/api/projects/:name`) poll. Failures surface as a red node + a toast with
  "View log".
- **Log access is progressive.** Collapsed drawer -> expand to tail -> full-screen log
  only if the user asks. Never lead with a wall of log text.
- **Empty states** always name the one next action and show the button for it.

---

## 8. Mapping to existing pipeline

The project half of the app maps onto existing routes / project tasks. The projectless
half does not - see "New backend work" below.

| UI action                | Backend                                             |
|--------------------------|-----------------------------------------------------|
| Upload clips             | `POST /api/library`                                  |
| Clips tab listing        | `GET /api/library`, `GET /api/library/inbox`         |
| Create project (sheet)   | `POST /api/projects` (task `project`) |
| Run subtitles            | `POST /api/projects/:name/stage` (`subtitles`)      |
| Toggle emphasis          | `emphasize` stage / `.emphasis.json`                |
| Save clip order / trim   | `PUT /editor`, `PUT /reorder` -> `ave.json`          |
| Render                   | `POST /api/projects/:name/render`                   |
| Fix audio                | `audio-centered` post-process                        |
| Stepper node states      | project `status`: created/empty/uploaded/configured/rendered |
| Use in a project         | `POST /api/projects` + `POST /api/projects/:name/inputs` |

**Backend added for this flow.** Quick actions were the one genuinely new capability:
every transform used to be scoped to a project directory, and the upload-first flow needs
transforms scoped to a single library clip. Shipped as a `clips` resource - see
`docs/non-functional/maintainability/api.md` for the full table:

| Method | Path | Does |
|---|---|---|
| GET, POST | `/api/library/clips` | The pool: list it, or upload straight into it |
| POST | `/api/library/clips/:clip/edits` | `{ action, params }` - run one action, returns a job |
| GET  | `/api/library/clips/:clip/edits/:id` | Poll status, returns the output clip when done |

No scratch project is created: each action is one ffmpeg invocation - `subtitles` also
shells out to whisper and then to melt for burn-in - writing a new clip beside the
original, so nothing a user did not ask for can appear in the Projects tab.

---

## 9. Accessibility & performance

- Heights use `dvh`, not `vh`, so the pinned Upload button and tab bar are not shoved
  under the mobile browser's collapsing URL bar.
- Installable: a web manifest plus SvelteKit's built-in `src/service-worker.js` (no extra
  dependency) precache the app shell and serve it offline. `/api/*` is deliberately never
  cached - the library and running edits are live state, and a stale one would lie.
  Note that service workers only register on `localhost` or HTTPS, so testing over a
  plain LAN IP gives you the manifest and standalone display but no offline shell.
- Respect OS text-size and reduced-motion settings.
- Contrast AA minimum for text on surfaces and on thumbnail scrims.
- Lazy-load thumbnails; virtualize the clips/project lists.
- Preview player uses the render when available, else the first input; never block the UI
  waiting for a preview to buffer.

---

## 10. Desktop, later

Deferred until the phone experience is solid. Desktop is the place for the heavy timeline:

- Multi-track timeline with drag-and-drop, precise trims, transitions, keyframes.
- Side-by-side stepper + log console.
- Keyboard shortcuts and drag-to-import from the file system.
- Batch operations across projects.

The phone IA (Clips / Projects) maps cleanly onto a desktop left rail, so the
component vocabulary defined here is meant to scale up, not be thrown away.

---

## 11. Open questions

- Which actions earn a tile? The shipped set is seven (center, remove channel, crop, trim,
  mute, subtitles, extract audio) - already one past the six the grid was sized for. Usage
  should decide what gets dropped before anything else is added.
- Stacked edits keep every intermediate clip. Good for undo, but three steps leave three
  near-identical clips in the pool. Should intermediates be collapsible once the chain is
  saved?
- Do quick-action outputs need to live forever in the Clips tab, or should they expire
  once saved/shared, to stop the tab silting up with near-duplicates? (The result sheet
  offers Discard, but nothing expires on its own.)
- `trim` stream-copies, so its cut lands on the nearest keyframe - off by up to a second
  on some clips. Worth a re-encode option when the user drags the handles precisely?
- How much clip trimming is realistically needed on phone vs left to automation?
- Should emphasis be fully automated with an "undo" rather than a review step?
- Is a single "smart" primary button (next-stage) clearer than showing all stages, or do
  power users want every stage tappable at once? (Current design: both - smart button plus
  a tappable stepper.)
- Offline behavior: is the phone always on the same network as the server, or do we need a
  queued/remote mode?

Related: [[editor]], [[feature-map]], [[backlog]]
