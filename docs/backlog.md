# ave backlog

The one list of work still to do on ave: product issues, editor bugs, and the
remaining parts of every earlier spec (distributed pipeline, phone sync,
verified source sync, fonts), merged here on 2026-11-14 when `specs/` and
`todo.md` were retired. Their finished parts are under Done at the end; their
design constraints are kept with the stories that need them.

Epics are product capabilities, in the order a user meets them: getting footage in, organising it, editing, words and sound on screen, AI editing, export, the phone app, the self-hosted backend, and reliability. Each story says what is wrong for the
user, what "done" looks like, and where the evidence is. Epics are numbered 1-15, stories `<epic>.<n>`. Priority: **P1** a user
loses work, gets the wrong output or a crash; **P2** a feature is broken or
misleading; **P3** polish, consistency, cleanup. `E:` is
`src/ui/src/routes/project/[name]/editor/+page.svelte`. Review items keep their
original numbers in brackets (R1-R28 from the 2026-11-13 review, A1-A22 from the
editor interaction audit, BUG-n from the old bug list) so nothing is lost.

## How these were found, and what was missed

- **Review 1 (2026-11-13)** looked for saved state the UI hides, UI that says
  one thing while the server does another, and entry points that disagree.
- **Review 2 (2026-11-14)** looked at the editor itself: every element type
  (clip, layer, reference, text, subtitle, audio, shape, gap) against every
  action (select, split, delete, duplicate, trim, move, undo, shortcuts,
  confirm), on desktop and phone.
- The header-toolbar Split/Delete bug (story 4.2) was missed by review 1 because
  its brief never covered in-editor interactions; review 2 was written to cover
  exactly that class. Still not audited: see epic 11.

## Parity

Three promises that cut across every epic: the render looks like the preview,
the phone can do what the desktop can, and an AI agent can do what a person can
in the editor. These tables show where each stands. The
rows come from the stories below, not from a fresh test; a feature with no row
has not been checked.

Status: **same** (checked, matches), **differs** (known gap), **unchecked**,
**not built**. A story that changes the picture or the UI updates its row here,
and is not done while its row says **differs** or **unchecked**.

### Preview and render

| Feature | Status | Gap | Story |
|---|---|---|---|
| Text and subtitle shadow | same | | 7.20 |
| LUT on the phone | differs | no real graded preview that plays and scrubs | 9.8 |
| Repo fonts | differs | can preview in a fallback face, render correctly | 5.7 |
| Free crop on an overlay layer | differs | the crop preview only draws the main clip | 4.24 |
| Grade and framing after undo/redo | differs | preview follows the wrong clip | 4.6 |
| Image overlays | not built | | 4.18 |
| Object tracking and its effects | unchecked | the object goes on its own layer or only its track is kept; blur and outline; not yet tried on a phone | 4.27 |
| Stabilisation | not built | | 4.31 |
| Transitions | not built | | 4.28 |
| Content container and zoom inside it | same | | 4.29 |
| Zoom that moves over time | not built | | 4.30 |

### Mobile and desktop

| Feature | Mobile | Desktop | Gap | Story |
|---|---|---|---|---|
| Bake and render progress | unchecked | unchecked | fixed in code, not yet tried on screen | 8.14 |
| Edit rows on the project page | unchecked | unchecked | fixed in code, not yet tried on screen | 3.5 |
| Remove an audio clip | differs | same | the x is hidden on a phone | 4.3 |
| Close a single gap | differs | same | needs a right-click | 4.33 |
| Reorder timeline clips | unchecked | unchecked | browser drag only, likely fails on a phone | 4.32 |
| Editor layout | same | differs | desktop still stacks vertically | 4.17 |

### Human and agent

| Editor action | Agent | Gap | Story |
|---|---|---|---|
| Plan, change or save a whole edit | unchecked | has tools for it; not compared with what a person can do | 7.7 |
| Split and trim | not built | no tool of its own | 7.7 |
| Add, edit or remove one text | not built | no tool of its own | 7.7 |
| Seek and render | not built | no tool of its own | 7.7 |

---

---

# Epic 1: Import and sync footage

Getting footage into ave from every device it is shot on (action cam, phone, the OBS recording PC), verified and without duplicates, and working from the Pi copy on the Mac.

Phone sync constraints:
- **Ask for files, never media:** `accept="video/*"` routes to the photo picker,
  which may transcode. Omit `accept`, or use `.mp4,.mov,.lrv`.
- **Pick modes, best first:** `directoryHandle` (complete scan, re-scan) >
  `webkitdirectory` (complete) > `documentPicker` > `mediaPicker` (may
  transcode; flag it).
- **Fingerprint:** `sha256(lowercased basename|size|sha256(first 1 MiB)|sha256(last 1 MiB))`,
  one helper shared by server and UI.
- **Presence:** `server.present` is re-derived from the filesystem on every
  read; only a scan with `complete: true` may mark clips absent.
- REST nouns only (`src/server/CLAUDE.md`). Sync feeds the pool
  (`clips/<uuid>/master.mp4` + `source.json`), never `input/`.

Verified source sync constraints:
- One upload protocol (1.4) for the agent, the PWA and the browser. Rejected:
  rsync over ssh (second transport, ssh keys) and Syncthing (no "verified",
  deletes propagate).
- Move, never delete on the Pi. The only deletes are the agent's trash after
  `verified` and the Mac's eviction of a checkout; both re-check first.
- Transfer state lives in files (`upload.json`, `.transfer.json`,
  `.checkout.json`, agent state), not a DB. `input/` only receives verified
  files.

## 1.1 Ingest rejects unreadable media (P1)
- **Problem:** `ingest.sh` creates the output dir (line 93) and probes before
  `trap cleanup EXIT` (line 156); `lib.sh` `probe` hides stderr. A broken file
  leaves an empty `library/` dir and no reason.
- **Done when:** `require_readable <file>` in `lib.sh` (`ffprobe -v error`,
  `die "unreadable media: <first stderr line>"`) runs first for master and
  sidecar; the trap is installed before anything can fail; the last 2 s are
  decoded (`ffmpeg -sseof -2 -i ... -f null -`).
- **Gate:** re-ingest `2026-11-10_16-56-23.mp4`: it lands in `quarantine/`
  with `failure.json` "unreadable media: moov atom not found", an ERROR in the
  log, and no empty `library/` dir.

## 1.2 Duplicate uploads are detected by content (P3) [todo]
- **Problem:** clip and idea uploads only check the name.
- **Done when:** name + size match (or 1.3's fingerprint once it exists).

## 1.3 Fingerprints and the sync index (P2)
- `src/server/lib/sync-index.js` with `<AVE_MEDIA>/.sync/devices.json` and
  `<AVE_MEDIA>/.sync/index.json` (not `library/.sync`; `library/` is ingest
  staging). Backfill fingerprints over the pool, cached by size + mtime.
- **Gate:** curl lists every pool clip with a stable fingerprint.

## 1.4 Resumable upload API (P2)
- `POST /api/sync/uploads {fingerprint,name,size,capturedAt}` -> 201 +
  Location, 303 if already on the server or uploading. `GET` list and one
  (`chunkSize`, `received`, `missing`). `PUT .../chunks/{n}` idempotent 204.
  `PATCH {status:"completed"}` seals, 409 with `missing` if chunks are absent.
  `DELETE` abandons. 400/404/413/507 as appropriate.
- Partials in `<AVE_MEDIA>/.sync/uploads/{id}/{n}.part` (inside the media root
  so sealing is a rename, not an EXDEV copy); `received` rebuilt from disk after
  a restart; a janitor clears partials older than 48 h. 8 MiB chunks, 2
  concurrent PUTs.
- Seal: concatenate, verify size, set mtime to `capturedAt`, move to
  `clips/<uuid>/`, index. Factor this out of the clips upload route
  (`src/server/routes/clips.js`), do not copy it.
- **Gate:** a multi-GB push killed mid-transfer resumes and completes.

## 1.5 Devices and scans (P2)
- `GET/POST /api/sync/devices`, `GET/PUT/DELETE /api/sync/devices/{id}`,
  `GET /api/sync/devices/{id}/clips`; `POST /api/sync/devices/{id}/scans
  {complete, folder, items[]}` returns the diff with counts and per-item
  links; `GET /api/sync/clips` returns the whole index.
- The server mints the device id; the client keeps it in `localStorage`. A
  capability probe picks the mode; only `mediaPicker` falls back to basename +
  capturedAt with a "looks like a duplicate" hint.

## 1.6 Sync screen (P2)
- `src/ui/src/routes/sync/`, reached from "Sync from phone" on the home screen.
- Pick step: "Choose your cam folder", or "Rescan <folder>" from a handle kept
  in IndexedDB; document picker with its own copy; the photo picker behind
  "can't find them?" with a re-encode warning.
- Fingerprinting in a worker ("Reading N clips"). Clip grid with the pool
  poster or a canvas thumbnail, a Lucide icon pair for state, chips All / Not
  copied / Synced / Server only, "last scanned N days ago".

## 1.7 Copy in one tap (P2)
- "Copy N clips to laptop" with a sticky progress bar ("3 of 12, 62%, 1.2 GB
  left"), `navigator.wakeLock`, the queue in `localStorage`, resuming from the
  server's `missing`. A failed permission re-grant falls back to a fresh pick
  without losing state (keyed by fingerprint). Background Fetch is later.
- **Gate:** 12 clips copy in one tap and survive a screen lock.

## 1.8 Delete from the phone after sync (P3, deferred)
- `dirHandle.removeEntry()` on a readwrite handle, behind a confirm showing
  count, bytes and "permanent", only after a server re-verify (present, same
  size). Fallback "Mark as deleted from phone" flips presence only. No browser
  delete on iOS. Readwrite over DCIM is unproven: never the only path.

## 1.9 Docs and replication check (P3)
- Sync section in `docs/non-functional/maintainability/api.md`, sync screen wireframe in `docs/functional/phone-app-pwa/DESIGN.md`.
- Media replication must include `clips/` and `.sync/*.json`, and exclude
  `.sync/uploads/`.

## 1.10 Verified upload on the Pi (P2)
- Extend 1.4 uploads with `destination: "input" | "clips"` and a declared
  full-file `sha256`, hashed as chunks land. Stage in
  `media/incoming/<upload-id>/{data,upload.json}`, never in `input/`.
- Sealing runs `ave-stage verify <upload-id>`: sha256, `require_readable`, end
  decode. Pass: rename to `input/<name>` plus `<name>.transfer.json
  {sha256,size,device,sentAt,verifiedAt}`, which ingest copies into
  `source.json` as `transfer`. Fail: stays in `incoming/` as `verify-failed`.
- Only the seal response `{state:"verified", sha256, input}` may trigger a
  source delete. A sha256 already in the pool answers `verified` with that clip.
  No full decode on the Pi. Upload create reports free space.
- **Gate:** matching hash verifies; one flipped byte gives `verify-failed`;
  kill and resume completes.

## 1.11 `ave-agent` Linux package (P2)
- Go binary (fsnotify, stdlib sha256 + HTTP), systemd user service, source in
  `src/agent/` (to confirm). Commands `pair <url>`, `status`,
  `send <file>`; config `~/.config/ave-agent/config.toml` (`server`, `watch`,
  `include`, `settle=30s`, `after=trash|delete|keep`).
- Per file: inotify `CLOSE_WRITE`/`MOVED_TO` plus rescans; settle (size/mtime
  stable, not open in `/proc/*/fd`); ffprobe plus full GPU decode (broken files
  are not sent or deleted; notify); streaming sha256; resumable upload with
  state in `~/.local/state/ave-agent/<sha256>.json`; wait for `verified`; then,
  only if unchanged, move to the freedesktop trash. One file at a time, oldest
  first; D-Bus notifications; last-seen and queue length shown in ave.
- `.deb` first (nfpm or GoReleaser); snap later.
- **Gate:** install, pair, record 2 min in OBS: verified on the Pi, in the
  trash; a network cut resumes; a damaged file is refused and kept.

## 1.12 Proxies that scrub well (P2)
- Transcoded proxies: `-g <fps> -keyint_min <fps>` (plus `-force_key_frames`),
  source fps kept, proxy and master durations equal within a frame. Measure
  `.LRF` GOP; re-encode only if they scrub badly.
- **Gate:** `ffprobe -skip_frame nokey` shows a keyframe at least every 1 s;
  deleting `proxy.mp4` and re-ingesting regenerates it.

## 1.13 Check out clips from the Pi on the Mac (P2)
- `GET /api/remote/clips`, `POST /api/checkouts {clipIds | project, tier:
  proxy|master}`, `GET /api/checkouts`, `DELETE /api/checkouts/:clipId`.
- Proxy tier pulls `proxy.mp4`, `peaks.json`, `source.json`, transcripts,
  `segments.json`, `master.srt`; master tier adds `master.mp4`; the original
  never. Byte-range pulls resume. `.checkout.json` records tier, time, server,
  `transfer.sha256`.
- The editor shows "proxy only"; render offers "pull masters" (default) or
  "render on the Pi". After a render, evict and push the project dir.

## 1.14 Evict checked-out clips safely (P2)
- Free the Mac copy only after the Pi confirms the same `transfer.sha256` (or
  `master.mp4` size without one). Refuse local-only clips and refuse while the
  Pi is unreachable. Never delete on the Pi.

## 1.15 Docs and open questions (P3)
- Update `src/server/pipeline/README.md`; one line on how the Pi is replicated, since
  it becomes the only copy.
- Open: trash vs delete; Pi replication; pointing the phone PWA at the Pi;
  HTTPS on the Pi (agent pins a self-signed cert at pair time, PWA needs real
  HTTPS); where the agent's source lives.

## 1.16 Import records name their public file (P2) [new]
- **Problem:** `__ingestion/*/source.json` can lack `publicName`, so a source's
  original (time-stamped) name is only found by matching import time to the
  file's birth time (lib/source-sync.js `importedName`).
- **Done when:** every import writes `publicName` (and ideally `capturedAt`).

## 1.17 The gallery is an input when ave runs on the phone (P2) [done]
- ave in userland under Termux (`src/server/scripts/start-server.sh`) reads the camera
  folder: `GET /api/device` + `/clips` + `/clips/:id/{poster,content}`,
  loopback-only, read-only, `AVE_DEVICE_GALLERY` (comma-separated, DJI folder by
  default). `AVE_MEDIA`/`AVE_PROJECTS_DIR` sit in `~/storage/downloads`.
- UI: an "On device" filter chip with an `ON DEVICE` chip per tile. The PWA reads
  the bytes from `localhost` and uploads them to the active ave server, so the
  phone stores and processes nothing and every existing flow is unchanged.
- Deletion is explicit: after a copy whose size matches on the server, the page offers "Remove from phone" (`DELETE /api/device/clips/:id`, loopback-only, confirmed). It is a soft delete: the clip is recorded in `~/.ave/device-deleted.json` and hidden from the list, the file stays on the phone (an unlink skips Android's trash and cannot be undone). `POST .../restore` undoes it. The chip never appears off-device. Copy progress is a banner pinned to the top with a Cancel button. Still open: a UI to list and restore hidden clips, and the offer is lost when the copy goes to a new project (the page navigates away).
- **Gate:** on the phone, three gallery clips become a project without touching
  the photo picker; from the LAN the same routes answer 403 and the chip is gone.

## 1.18 Gallery clips sync to the Pi backup (P2) [todo]
- The on-device server is what makes this possible without a browser picker: it
  can walk the gallery itself, so sync becomes a background job over the upload
  protocol (1.4) keyed by the shared fingerprint, not a screen the user babysits.
- Supersedes most of the pick-mode ladder above *for Android with ave installed*;
  the picker path stays for iOS and for a phone with no server on it.
- Deleting from the phone after sync stays deferred (1.8). The gallery is the
  user's, and the on-device server does not change that.

## 1.19 Ingest decides the clip type before it transcribes (P2) [done]
- **Problem:** ingest ran whisper over every clip end to end. A long DJI ride
  is wind and engine with the odd remark: clip 01a1486f-7cc3 (41 min) came back
  as "(engine revving)" for 2437 s of 2500 s, and that "transcript" fed the
  moments and the planners.
- **Built:** `stages/classify.sh`, run by `ingest` after peaks and by a new
  `index` stage for clips ingested before it: silero VAD over
  `audio.16k.wav` (`vad.json`, ~4 s for 25 min), keyframe scene scores over the
  proxy (`motion.json`, ~7 s), then `classify.py` -> `clip-type.json`:
  `talking` (speech >= 40%, or >= 25% on a static camera), `ride` (speech
  < 12%, or verdict `neither` and < 25%, or a long DJI file under 18%),
  `mixed` otherwise; reasons written out. The transcript follows the type:
  `full`, `speech-only` (the VAD runs cut into one short wav, transcribed,
  mapped back, annotations dropped) or `none`. `highlights.py` then writes the
  moment index (speech runs + action peaks, cuts snapped to visual change).
  The ingest view shows the type, what was transcribed and why;
  `GET /api/ingest/sources/:id` carries `clipType`, `transcriptScope`, `indexed`.
- **Measured:** a 24.5 min DJI ride ingested in 56 s, whisper on 180 s of
  speech windows (21 s on CPU) instead of 24.5 min; the 41 min clip above now
  reads as real commentary.
- **Gate:** ingest of a ride logs `clip type: ride (transcribe: speech-only)`
  with its reasons, and its transcript has no bracketed annotations.

## 1.20 Clip-type thresholds checked on more footage (P3) [new]
- **Problem:** the thresholds were set on four DJI rides (4-22% speech) and no
  real talking head; a desk recording, a phone vlog or a ride with music may
  land in the wrong bucket.
- **Done when:** the decision is run over every clip in the pool
  (`ave-stage index` per id), the misfiles are listed, and the thresholds (or a
  sampled-frame check with the vision model) are adjusted to fix them.

## 1.21 Phone copy is hash-verified before "Remove from phone" (P3) [todo]
- **Problem:** the removal offer (1.17) only checks that the server stored as
  many bytes as the phone holds. A same-size but wrong copy (bad write on the
  server disk) would pass, and removal from the phone is the irreversible step.
- **Done when:** the on-device server hashes the file with a streaming SHA-256
  as it serves it, the ave server hashes what it stores, and the offer appears
  only when the two match. Neither side holds the whole file in memory; no
  `crypto.subtle` in the browser (no streaming, needs the full blob).
- **Cost:** about 1-2 s per 2 GB on the Mac, tens of seconds on the phone
  (a second read of the file from phone storage). Build it together with the
  fingerprints in 1.3 and `transfer.sha256` in 1.13 so one hash serves all.
- **Gate:** a copy corrupted to the same length is refused and the clip stays on
  the phone.

---

## 1.22 Gallery clips go straight into a project's sources (P2) [done]
- Sources card on the project page has an ellipsis menu with "Add from gallery"
  (only when ave runs on the phone). The picked clips are copied phone -> that
  project's `public/` through the normal project upload. They never enter the
  main clips pool.

## 1.23 Fingerprint clips to deduplicate them (P2) [todo]
- **Problem:** the same clip can be added twice: pool uploads and project
  sources check nothing but the name (1.2), and gallery -> project (1.22) has no
  check at all.
- **Done when:** the 1.3 fingerprint is computed for pool uploads, project source
  uploads and gallery copies, and a match is flagged ("already in the clips" /
  "already in this project") before bytes are copied.
- **Gate:** adding the same gallery clip to a project twice, or one already in
  the pool, is flagged and skipped.

# Epic 2: Library and projects

Finding, organising and tracking footage, ideas and projects through to published.

## 2.1 Project status means the same everywhere (P2) [R11]
- **Problem:** the list checks Remotion's `out/Video.mp4`, so Melt renders never
  show as Rendered; "configured" just means uploaded.
- **Partly done** (with 8.5): "rendered" now means a completed render in
  ave.json or an `out/render-*.mp4`. "configured" is unchanged.

## 2.2 An empty idea does not vanish (P2) [BUG-001]
- **Problem:** `POST /api/library/new-sticky` and `POST /api/library` without
  timestamps write no `meta.json`, and the list only shows stickies that have
  one (`src/server/routes/library.js`).
- **Done when:** a default `meta.json` is always written, titled "unnamed
  exciting idea - N" with an auto-incremented N.

## 2.3 Ask whether a rendered project was published (P3) [todo]
- On revisiting a rendered, unpublished project, ask and mark it published.

## 2.4 Reference reels are visible (P3) [R19]
- **Problem:** reels saved under `.ave/references/` are never shown.

## 2.5 Each account says what it posts (P2) [done]
- **Problem:** accounts were names only, so every planner treated a road-safety
  ride channel and a coding channel the same.
- **Built:** `description` on each account in `.ave.json`
  (`src/server/lib/accounts.js`, `AVE_ACCOUNTS_FILE` for tests; rescans keep it),
  `PATCH /api/accounts/:account`. While the account in scope has none, a small
  inline ask sits above the page ("Later" hides it per account); Settings has
  an Accounts card and the switcher shows the description with an edit link.
  The edit planner, story planner, intent/storyboard context and the reel
  planner get an `Account: @<a> posts ...` line for projects of that account.
- **Gate:** with a description set, a GenAI edit's request (`AVE_DEBUG=1`)
  carries the Account line; without one the prompt is unchanged.

## 2.6 Create a project with its own sources (P2) [done]
- **Problem:** New Project only took sources already on the server (idea, clips
  pool, ingested source), so starting from fresh files meant creating an empty
  project and then finding the Upload card.
- **Built:** a Sources picker on the New Project screen (`src/ui/src/routes/create`).
  Create makes the project, waits for its folder, uploads each file through
  `POST /api/projects/:name/inputs` with per-file progress, then opens the
  project page. Files stay in that project's `public/`, never in the clips pool.
  A failed file keeps you on the screen with the project already created.
- **Gate:** pick two videos, Create: both appear in the project's sources and
  neither in the Clips tab.

---

# Epic 3: Saved edits

An edit you save, open, discard or start fresh behaves the way the buttons say. Today a hidden working timeline in `ave.json`, autosaved by the editor, quietly decides what you get.

## 3.1 Discard discards (P1) [R2]
- **Problem:** autosave writes every change after 1s, so "Discard" in the
  unsaved-changes dialog keeps the changes and the next Render uses them.
- **Done when:** discarding restores the timeline to the last saved edit.
- **Evidence:** E:1601-1611 autosave, `discardAndLeave` E:773-779.

## 3.2 New Edit starts fresh (P1) [R3] [done]
- **Problem:** "+ New Edit" opens the last edit you had open; Save forks it.
- **Done:** `POST /editor/new` empties the draft (fonts and the subtitles' look stay), or
  starts it with the project's one video, and the editor opens on Add clips. A draft with
  work in no saved edit is asked about first: save it, discard it, or cancel. A timeline
  emptied in the editor stays empty (`draftStarted` in `ave.json`).
- **Gate:** `src/server/lib/new-edit.test.js`, `src/server/routes/new-edit.test.js`.

## 3.3 The leftover working timeline is visible and clearable (P2) [new]
- **Problem:** a project with no saved edits can still carry an old cut in
  `ave.json`; render now ignores it, but the editor opens it and nothing shows it.
- **Done when:** the project page shows "unsaved working timeline" with Save as
  edit / Discard.

## 3.4 Project default font is project-wide (P3) [R10]
- **Problem:** opening an edit overwrites the project font with that edit's.

## 3.5 Edit rows fit on a phone (P3) [new]
- **Problem:** in the project page's Edits list on a phone, the Load button sits
  against the edit's name and covers the end of it: an unnamed edit's timestamp
  ("28/12/2026, 17:41:17") runs under Load, and a named edit's date wraps onto a
  second line.
- **Done when:** at phone width the name, date and every row action (Load, Render,
  duplicate, rename, delete) are fully visible with nothing overlapping, for named
  and unnamed edits.
- **Evidence:** screenshot 2026-12-28 (phone, @codewithsahu project).
- **Built, not yet tried on screen:** under 640 px the buttons take their own
  line below the name and date.

---

# Epic 4: Timeline editor

Cutting on the timeline: every element type (clip, layer, reference, text, subtitle, audio, shape, gap) supports the same actions from every control, on desktop and phone, in a layout that suits each screen.

## 4.1 Selecting one thing deselects everything else (P1) [A1, A9, A20]
- **Problem:** pressing a text on the preview, inline-editing it, adding text or
  adding a reference keeps the selected clip; the rail shows clip tools and
  **Delete removes the clip**. Box selection keeps an old subtitle/shape
  selected. Deleted items stay counted in "N selected".
- **Done when:** every selection path goes through `clearTimelineSelection`;
  deletes prune the selection; undo/redo reset it.
- **Evidence:** E:294, E:315, E:2521, E:2585 (no clear) vs `selectText` E:2404;
  E:2377-2378; E:2530/1302/2847/2047.

## 4.2 Header Split / Duplicate / Delete act on the selected element (P1) [reported]
- **Problem:** the timeline header's Split, Duplicate and Delete only know clips:
  with a text or subtitle selected, Delete is disabled and Split cuts the clip
  under the needle. (The left rail already does it per type.)
- **Done when:** header buttons follow the selection's type, with labels and
  tooltips that name it ("Delete text").
- **Evidence:** E:4075-4083, `splitDisabledReason` E:3215.

## 4.3 Audio clips are first-class (P1) [A2, A13]
- **Problem:** audio can't be selected, has no rail actions, can't be removed on
  a phone (the x is hidden) and can only be added by dropping a file. Trimming
  audio from the left delays it instead of cutting its head.
- **Done when:** audio selects like any element, has Split/Delete/Volume in the
  rail, an "Audio" item in Add, and a source in-offset for left trims.
- **Evidence:** E:4472, E:4489, E:2822, E:4065-4072; `AudioClip` in lib/api.ts.

## 4.4 Duplicate does what it says, for every type (P1) [A3]
- **Problem:** duplicating a clip after a gap adds a phantom gap; a layer clip's
  copy lands on top of the original; later items do not shift. Text and shapes
  have no duplicate.
- **Evidence:** `duplicateSelectedClip` E:2502-2507.

## 4.5 Deletes are confirmed the same way, and the dialog tells the truth (P2) [A4, A5]
- **Problem:** clip deletes always confirm; text only from the rail; subtitle,
  shape, audio never. The clip dialog says "cannot be undone" (it can) and does
  not mention it also removes text on that stretch.
- **Done when:** one rule for all types (confirm, or delete with an Undo toast),
  honest dialog text.

## 4.6 Undo and redo keep the preview and history honest (P2) [A6, A19]
- **Problem:** undo/redo do not re-seek, so the preview grade, framing and
  handles follow the wrong clip; main-track split leaves the playhead clip
  stale; adding a video/text layer can't be undone.
- **Evidence:** `applyHistory` E:717-724, split E:3258-3264, `EditDoc` E:653-683.

## 4.7 Keyboard shortcuts for editing (P2) [A8, A11]
- **Problem:** no Delete/Backspace, S (split), Cmd+D, copy/paste for any type;
  Cmd+Z and Space do nothing while a slider or checkbox has focus.
- **Evidence:** `onKeyDown` E:2773-2817, typing guard E:2799.

## 4.8 Group selections can be edited, not just moved (P3) [A10]
- **Problem:** no group delete/duplicate; a tapped subtitle group gets no line
  actions. (Texts in a group can now be styled together: font, placement, case,
  colour, highlight, bold, italic.)

## 4.9 Gaps can be closed on every device (P2) [A12] [done]
- **Problem:** only right-click closes a gap; nothing on touch or keyboard.
- **Done:** Remove all gaps, on the layer's panel and the tool rail
  (`docs/functional/timeline-editor/editor.md`). A single gap still takes a right-click.
- **Gate:** `src/ui/src/lib/gaps.test.mjs`, `.tests/gaps.spec.mjs`.

## 4.10 Controls act on what they show (P3) [A14, A15]
- **Problem:** "Subs" shows on layer clips where it does nothing; mute reads
  "Volume" when unmuted; V1's track-head mute/subs act on layers and references
  (and unmute references made muted on purpose); V2+ have no mute.
- **Evidence:** E:4561, E:4564, E:2485-2499, E:4157-4180.

## 4.11 Layers behave alike (P3) [A16, A21]
- **Problem:** moving text to another layer can stack it on other text (no
  settle); text can't be dragged between layers; text and shape layers can't be
  hidden; the audio track can't be muted.
- (Partly done: V2+ layers reorder with up/down arrows, docs/functional/timeline-editor/editor.md.)
## 4.12 Drags, Escape, snapping and preview presses are consistent (P3) [A17, A18, A22]
- **Problem:** Escape cancels some drags only and never a single selection or
  the remove dialogs; snapping differs per type and nothing snaps to audio; a
  layer clip moves on first press while the main clip and shapes need two.

## 4.13 The playhead survives a trim (P2) [BUG-002]
- **Problem:** after trimming a clip the playhead time is not adjusted (only
  `removeClip` clamps it).
- **Done when:** it keeps its time if still inside the timeline, else clamps to
  the nearest valid point. Evidence: trim commit E:1915-1967.

## 4.14 Hidden subtitles behave as hidden (P3) [BUG-006]
- **Problem:** with subtitles off, blocks are dimmed but still select, edit and
  hover (E:4335).
- **Decide:** make them inert when hidden, or keep editing on purpose and close.

## 4.15 A setting to skip delete confirmations (P3) [BUG-004] [done]
- **Done:** "Don't ask again" in the delete dialogs (clip, text, group) and "Ask before
  deleting" in Edit settings; `localStorage` `ave:confirm-deletes`, per device. Pairs with 4.5.

## 4.16 Timeline scale and channel choice, if still wanted (P3) [BUG-003, BUG-007]
- Fixed px/sec timeline scale so clip widths stay stable (zoom already exists;
  close if zoom covers it).
- Per-timeline-clip channel select needs a Melt-side solution
  (`avfilter.channelmap` in XML and `avfilter.pan` as a `-filter` had no
  effect); close if the clip quick actions (center, drop-channel) cover it.

## 4.17 Desktop editor laid out like an NLE (P2) [todo]
- **Problem:** the editor stacks everything vertically on large screens (almost
  no `lg:`/`xl:` layout).
- **Done when:** on desktop the preview, timeline and panels sit side by side,
  persistent, with little vertical scrolling; the phone layout stays usable.

## 4.18 Image overlays on the timeline (P3) [idea]
- **Problem:** there is no image layer type (only video, reference, text,
  shapes).
- **Done when:** an image can be placed on the timeline over the video, in the
  preview and in the Melt render. The idea still needs refining.

## 4.19 Trims show their gap changes while dragging (P3) [new]
- **Problem:** filling or leaving a gap on trim (fillGapAfter,
  keepEndOnLeftTrim) applies on release; the drag outline still shows later
  clips at their old place.
- **Done when:** the ghost shows the gap being used or opened as you drag.

## 4.20 Sync layers by sound, proven on real footage (P3) [new]
- **Problem:** source-sync's audio cross-correlation is written but untested:
  every screencast so far had silent audio, so syncs came from start times
  (accurate to ~1 s).
- **Done when:** a pair with both mics recorded syncs by sound, and the match
  threshold (0.35) is checked against it.

## 4.21 Reorder sources by press and hold (P2) [done]
- On a phone, press and hold a source row on the project page (about 0.35 s, with a
  short buzz) and drag it over another row; releasing drops it there. Moving
  before the hold is up scrolls instead. A mouse keeps the native drag.
- **Gate:** `.tests/phone-extras-reorder.spec.mjs` (touch events through CDP).

## 4.22 Memes and sounds, dropped at the playhead (P2) [done]
- **Source:** loose media files in `<media root>/clips/` (the funny clips and the
  instant sounds; the footage pool is `sources/`). `GET /api/library/extras` lists
  them; `POST /api/projects/{name}/extras {file}` copies one into the project.
- **Editor:** Add > Memes & sounds opens a sheet (the 30% drawer on a phone). Tapping
  a sound puts an audio clip at the playhead; tapping a clip puts it on a new layer
  at the playhead. The sheet stays open, so with the timeline playing it is a
  soundboard (instants).
- **Not yet:** hearing or seeing one before adding it, and tapping an instant to
  *record* it at the time you tapped while the timeline plays (today it lands at
  the playhead of the moment, which is the same time but one tap late on a slow
  phone). See 4.23.

## 4.23 Audition a meme or sound before adding it (P3) [todo]
- A play button on each tile (video poster, audio level), so the right woosh is
  found without adding and deleting three.

## 4.24 Crop by dragging handles (P2) [done]
- **Problem:** the clip's Crop tab only offered preset ratios and X/Y rulers; there
  was no way to cut a box of your own shape the way every photo and video app does.
- **Done:** the Crop tab shows the whole picture with a box over it and a handle on
  each edge and corner; drag the box or the handles. The ratio chips stay: a preset
  keeps its shape while resized, and a new **Free** chip keeps none. A free box is
  saved as `rect` in the crop filter (fractions of the picture) and baked by the
  render like a ratio crop (`docs/functional/timeline-editor/clip-filters.md`).
- **Gate:** `.tests/free-crop.spec.mjs` (drag two corners, apply, the saved rect;
  a 1:1 preset stays 1:1 when resized) and `routes/editor.test.js` (the filter, and
  an ffmpeg run that fills the band).
- **Not yet:** Free on an overlay layer (the preview only draws the main clip), and
  a per-source crop, which already has its own dialog (`SourceCropModal`).

## 4.25 Cut out silences on a layer (P2) [done]
- **Ask:** cut every silence out of a video layer, from the word timings of its
  subtitles (asking for subtitles first), and move the silences to a layer above.
- **Done:** see "Cut out silences" in `docs/functional/timeline-editor/editor.md`.
- **Gate:** `src/ui/src/lib/silences.test.mjs` and `.tests/silences.spec.mjs` (the cut, a
  render with no black frame, the subtitles gate, undo).
- Remove all gaps (4.9) then closes what it leaves.

## 4.26 Name layers (P2) [done]
- **Done:** video, text and shape layers take a name from the control left of their row;
  saved with the edit as `layerNames`. The one audio row has no name.
- **Gate:** `.tests/silences.spec.mjs` (names shift with their layer, survive undo and reload).

## 4.27 Track an area or object and attach effects to it (P2) [new]
- **Ask:** pick any area of a clip, such as a bike's dashboard, a person or a
  number plate, have ave follow it through the clip, and put an effect on just
  that area, such as blur. Not only for rides: any footage, any moving thing.
  (Saurav, 2026-12-29)
- **Why first:** this is the one Edits feature ave has to match.
- **Local only:** tracking and its effects run on the ave server with local
  models and tools; no frame leaves the machine.
- **Problem:** shapes can blur, but they stay where they are put, so a moving
  dashboard, face, number plate or screen cannot be kept covered.
- **Done when:**
  - the user draws a box around an area on the preview, at any frame, and ave
    tracks it forwards and backwards through the clip in the background, with
    progress, the way a render runs;
  - the track is saved with the edit (a box per frame: position, size, rotation,
    stored as fractions of the picture like crops) and survives a reload;
  - an effect is attached to the track and moves and scales with it, blur first
    (reusing the shape layer's blur and fill);
  - the track can be corrected where it drifts: move the box on one frame and
    ave re-tracks from there;
  - the effect hides, or holds its last box, while the object is out of frame;
  - the render matches the preview (parity row "Object tracking and its effects");
  - the length of video that can be tracked is capped by a setting,
    `AVE_TRACK_MAX_SECONDS` (30 by default, Edits' own limit, and 300 on a
    capable machine), since it runs on local hardware; a longer clip asks for an in/out range inside the cap, and
    the message names the cap and the setting;
  - a clip at the default cap, in 4K, tracks on the home server in a time that is
    measured and written down.
- **Approach to evaluate:** a box tracker (OpenCV CSRT or a learned tracker) for
  rigid areas such as a dashboard or a screen; SAM 2 mask propagation, run
  locally, when the effect should follow a person's or object's outline. Track on
  the proxy and scale to the master.
- **Shares work with:** 4.31 (stabilising follows the same motion).
- **Built (first cut):** Track object on a clip takes a tap or a circled area,
  outlines it with a local model (EfficientSAM, `scripts/outline.py`), tracks it
  both ways with OpenCV's CSRT, then either moves the object to its own video
  layer, see-through everywhere else, or only keeps the tracking data
  (`lib/cutout.js`, `scripts/track.py`), capped by `AVE_TRACK_MAX_SECONDS`.
  Blur and outline on that layer act on the object alone.
- **Not yet:** the outline moves and scales with the tracker but does not turn
  or change form, and the tracker can slide onto something else without
  noticing (seen on a walking person passing a signpost);
  VitTrack, a learned tracker with a confidence score, held one of those cases and
  is worth a try. Time on the home server is not measured (a 30 s 4K clip took
  27 s to track and 54 s to bake on a 4-core x86 machine, synthetic footage).
  Other effects, and several areas at once (blur the copy again for now).
- **To decide:** which effects come after blur (pixelate, fill, outline,
  highlight, grade only inside or outside the area), one track or several per
  clip, and whether the mask is a box or the object's outline.

## 4.28 Transitions between clips, with timing (P2) [new]
- **Ask:** transitions between clips, and control over their timing.
- **Problem:** clips only meet in a hard cut.
- **Done when:** the user picks a transition where two clips meet, sets its
  duration, and can change or remove it later; it shows on the timeline, is saved
  with the edit, and the render matches the preview.
- **To decide:** the first set of transitions, whether audio crossfades with the
  picture, and what happens when a clip has no spare footage to overlap.

---

## 4.29 A fixed content container, and zoom inside it (P2) [done]
- **Ask:** zoom into the video for effect without the box it sits in growing. A
  reel or short is always 9:16; the content container is its own option, the same
  as the aspect ratio or a fixed shape such as 4:3, always full width.
- **Done:** Aspect ratio and Content container are two pickers, in the edit
  settings and on the project page. They are still stored as one key
  (`4:3-in-9:16`), so older edits open as the matching pair. Every clip has a Zoom
  tab (100 to 400%, X and Y), saved as `zoom` on the clip; on the main track,
  dragging the picture pans it. With a container of its own, a main-track clip has
  no Scale or Position, and a crop of any shape fills the container
  (`docs/functional/timeline-editor/clip-filters.md`, "Zoom and the content container").
- **Changed for older edits:** in a `x-in-y` edit, a crop of another shape used to
  leave bars inside the container and now fills it. A saved scale or position is
  kept until "Fill the container" or Reset.
- **Gate:** `.tests/content-container.spec.mjs` (renders and preview),
  `src/ui/src/lib/clip-zoom.test.mjs` (the preview and the render use one window) and
  `src/server/routes/editor.test.js`.

## 4.30 Zoom that moves over time (P2) [new]
- **Ask:** the zoom as an effect: a slow push in, or a punch-in on a word.
- **Problem:** a clip's zoom (4.29) is the same from its first frame to its last. A
  punch-in works by splitting the clip and zooming the second half; a slow zoom
  cannot be done.
- **Done when:** a clip has a start and an end zoom, eased between them inside the
  same container, and the render matches the preview.

## 4.31 Stabilise shaky footage (P2) [new]
- **Ask:** raw ride footage, shot with no stabilisation in the camera, comes out
  steady. Not only rides: any shaky clip. (Saurav, 2026-12-29)
- **Problem:** a clip shot without in-camera stabilisation (or with it off, as
  for D-Log) shakes, and ave has nothing to steady it.
- **Local only:** analysis and the stabilised bake run on the ave server; no
  frame leaves the machine.
- **Done when:**
  - Stabilise is a clip tool with a strength, and shows how much it crops (a
    steadier picture is a tighter one);
  - it runs in the background on the server, and the stabilised clip previews
    and renders the same (parity row "Stabilisation");
  - it can lock to a tracked area from 4.27, such as keeping a dashboard or a
    person still in frame;
  - the length of video that can be stabilised is capped by a setting,
    `AVE_STABILISE_MAX_SECONDS` (default 30), with the same in/out range and
    message as tracking;
  - it is checked on a real raw ride clip against the camera's own stabilisation.
- **Approach to evaluate:** FFmpeg's two-pass `vidstabdetect` / `vidstabtransform`
  first, since ffmpeg is already in the stack; the camera's gyro data (as
  Gyroflow reads it) when the action cam records it, which suits rides better;
  a learned stabiliser only if both fall short.
- **To decide:** whether it is baked once as a stabilised proxy at ingest or a
  per-clip filter baked at render, like LUTs.

## 4.32 Timeline clips can be reordered by touch (P2) [new]
- **Problem:** the editor's Reorder mode uses the browser's own drag only, which
  may not work on an iPhone. (suspected, not tried on a device)
- **Done when:** press and hold a clip and drag it on a phone, as source rows do
  (4.21); a mouse keeps the native drag.
- **Evidence:** E: `draggable={reorderMode}`, `onClipDragStart`.

## 4.33 A single gap can be removed by touch (P3) [new]
- **Problem:** removing one gap takes a right-click. Remove all gaps (4.9) still
  works on a phone.
- **Done when:** tapping or holding a gap offers Remove gap.
- **Evidence:** E: `openGapMenu`.

# Epic 5: Captions, text and fonts

Words on screen: subtitles that match the speech, captions styled the way you set them, and every font rendering as previewed.

Fonts in `.assets/fonts/` are no longer installed into the system: `src/server/lib/fonts.js`
writes `.assets/fonts/.fonts.conf` and `meltFontEnv` sets `FONTCONFIG_FILE`,
`PANGOCAIRO_BACKEND=fc`, `MLT_REPOSITORY_DENY=libmltqt6`. Rule: nothing outside
the repo is written to make a font work.

## 4.34 Tracking and outlining run on the GPU (P2) [new]
- **Ask:** object outlining and tracking use the graphics hardware where the
  server has it, such as a 1070 Ti or a Mac's Neural Engine. (Saurav, 2026-12-30)
- **Problem:** the selection model runs through OpenCV on the CPU, about 4 s a
  frame on four cores, so outlining a 30 s clip frame by frame takes about an hour.
- **Done when:**
  - the server uses CUDA or Core ML when it finds it, and the CPU otherwise;
  - the same outlines come out, and the time per frame is measured on both;
  - the container image and the capabilities API (10.9) say what a server has.
- **Approach to evaluate:** ONNX Runtime with its CUDA and Core ML providers for
  the same EfficientSAM model; SAM 2.1, which carries a mask from frame to frame,
  if outlines made one frame at a time flicker.

## 5.1 Subtitles from library clips burn into renders (P1) [R5] -- DONE
- **Problem:** projects built from library clips get `<name>.srt`; page and
  editor read it, the Melt render only reads `<name>.subtitle.srt`. (checked)
- **Evidence:** `src/server/routes/projects.js` import, `src/server/routes/editor.js`.
- **Fixed:** `srtPathFor` in `src/server/routes/editor.js` picks `.subtitle.srt`
  then `.srt`, the order `GET /srt/:video` already used.

## 5.x Font styles are saved as presets (P2) [new]
- **Ask:** build a style once in the project's common settings - family, size,
  bold, italic, underline, shadow - and save it as a preset to apply to text and
  subtitles.
- **Problem:** every text overlay carries its own font, weight, italic, colour
  and background; a look has to be rebuilt per overlay (the text strip's
  "apply to all" is the only spread, and it is all-or-nothing). Shadows
  render since 7.20 (text overlays and subtitles); presets apply (editor Style picker). A built-in "Soft shadow" style (the 4 px bottom-left fade, `soft-shadow`) is always listed; moving the shadow around is a later ask.
- **Shadow:** melt has none. `dynamictext` and `subtitle` take `olcolour` +
  `outline` and a `bgcolour` box, and this build has no `avfilter.drawtext` and
  no libass, so a shadow is several copies of the text at falling alpha, stepped
  one pixel per copy, drawn before the face. Verified at 4 px bottom-left in
  Britti Sans Trial Bold. The offset only applies with `halign: left` /
  `valign: top`: centred text ignores the geometry's x/y, so the generator has
  to place the box itself.
- **Done when:** presets are created and edited in the project detail page's
  common settings, saved with the project, and applied to a text overlay or to
  the subtitles from the editor; the render matches the preview, shadow included.

## 5.2 Verbatim transcription is fast enough (P2) [R25]
- **Problem:** stretch-by-stretch Whisper takes ~2x real time on CPU (8 min for
  a 4-min take); auto-subtitles queue behind it.
- **Done when:** under real time (MPS, or batching short stretches).

## 5.3 Subtitle language is a setting with a UI (P3) [R15]
- **Problem:** library `subtitleLanguage` is JSON-only; the project's language
  picker is not saved.

## 5.4 Caption settings have a UI and survive autosave (P2) [R9]
- **Problem:** `captionMode` and `captionStyle` are JSON-only, and the editor's
  autosave deletes them (it sends a state without those keys, and
  `writeTimeline` drops every TIMELINE_KEY the state leaves out).
- **Done so far:** `defaultFontWeight` has a UI (the B badge beside the project
  font) and is carried through every save, load and undo, with
  `defaultFontItalic` beside it.

## 5.5 Keep the fontconfig cache inside the repo (P3) [todo.md]
- **Problem:** the generated conf has no `<cachedir>`, so fontconfig caches
  `.assets/fonts/` in the user's cache dir.
- **Done when:** `<cachedir>` points at an absolute `.assets/fonts/.fontcache`,
  `fc-cache -f` runs under the AVE env, `/.assets/fonts/.fontcache` is gitignored.
  Optionally honour an existing `FONTCONFIG_FILE` and try
  `/usr/local/etc/fonts/fonts.conf` when finding the system conf.

## 5.6 Remote renders use the repo fonts (P2) [todo.md]
- **Problem:** `src/server/pipeline/stages/render.sh` has no font handling, so remote
  Melt renders fall back to a default face.
- **Done when:** the stage gets `.assets/fonts/` and the same three env vars.

## 5.7 Font checks (P3) [todo.md]
- `fc-match "Bebas Neue"` resolves to `.assets/fonts/` only under the AVE env.
- A Melt render with three families gives three different text widths.
- `~/Library/Fonts` is unchanged after a render.
- The picker says repo fonts preview in a fallback face but render correctly.

## 5.8 Subtitles get colour and highlight controls too (P3) [new]
- **Problem:** text overlays now have a colour picker and a Highlight toggle;
  subtitles still always draw white on the dark box.
- **Done when:** the subtitle panel has the same two controls, stored once for
  the edit, honoured by preview and render.

## 5.9 Retry a part of the subtitles (P2) [done]
- **Ask:** a word was missed; pick that part of the timeline, have it heard again, and get
  the result on a new subtitle layer.
- **Done:** S1's panel (or Subtitles in the tool rail), Retry a part. The words land on S2
  and stand in for S1's there. See `docs/functional/timeline-editor/editor.md`.
- **Gate:** `src/server/lib/subtitle-lines.test.js`, `src/server/scripts/test_subtitle_spans.py`.

## 5.10 Add a missing word by hand (P2) [todo]
- **Problem:** when a retry still does not hear a word, there is no way to type it in: the
  editor can reword, move, split and delete a line but not add one, and the raw .srt page
  needs exact times, one word per block.
- **Done when:** Add word puts an editable word at the needle on S2.
- **Later:** save S2 into the transcript, so other edits get it.

## 5.11 Edit the transcript as raw .srt, find and replace (P2) [done]
- **Ask:** fix spellings across a transcript without retyping each word.
- **Done:** S1's panel, Edit transcript (`src/ui/src/lib/SrtEditor.svelte`, `srt-edit.ts`); the
  project page's Edit subtitles uses the same editor. See
  `docs/functional/timeline-editor/editor.md`.
- **Gate:** `src/ui/src/lib/srt-edit.test.mjs`.
- **Not yet:** other saved edits' changes to a word are not carried over when its time is
  moved here, only the open edit's.

---

# Epic 6: Audio and music

The sound of an edit: footage level, music, channel fixes.

## 6.1 Footage volume belongs to the edit (P2) [R4, A7]
- **Problem:** the Volume slider (default 50%) changes renders but is not saved
  with a named edit, not restored on load and not undoable.
- **Done when:** volume is saved/loaded with each edit, in undo history, and
  defaults to 100%.
- **Evidence:** E:340, E:626/640, E:650-652, E:1638-1653, E:3271.

## 6.2 Center Audio can't take the server down (P1) [R6] [done]
- **Problem:** it spawned a dotfiles script with no `error` listener, so where the
  script was missing, ENOENT crashed Node.
- **Done:** it runs ffmpeg with a centred mono mix and logs a failure to start.
- **Evidence:** `src/server/routes/renders.js` audio-center.

## 6.3 Music can be added from the project page (P3) [R14]
- **Problem:** upload takes video only; the editor's audio upload silently
  overwrites a same-name file.

## 6.4 Speech audio cleanup on export (P2) [backend done, UI pending]
- A project setting, `settings.audioClean`: `off` (default), `voice` (rumble
  filter, noise reduction, gate, compressor, loudness to -16 LUFS, limiter) or
  `gentle` (no denoise or gate). A render runs it as an ffmpeg pass after melt
  (`src/server/lib/audio-clean.js`): video copied, audio re-encoded, same file.
- **Built (backend):** `PATCH /api/projects/:name/audio-clean` `{ preset }`,
  `GET .../audio-clean/presets`, `audioClean` on `/status`; each render record
  keeps the preset it used and `audioCleanError` if the pass failed (the render
  then keeps its original audio). Tests in `lib/audio-clean.test.js`.
- **Not tuned:** the filter numbers are standard speech defaults, never run on
  real codewithsahu or ride tracks. Tune them in the `STAGE` table. Ride audio
  (wind, exhaust) may want its own preset; the voice-versus-exhaust premise is
  unconfirmed (`docs/non-functional/performance/measurements.md`).
- **Done when:** the edit settings (gear, 8.12) has an audio
  cleanup control that reads and writes this setting; a render's row says which
  preset it used; the settings are checked by ear on real footage.
- Sox was considered and not used: one ffmpeg filtergraph needs no extract and
  remux round trip, and sox's denoise wants a noise-only profile.

---

# Epic 7: AI editing

Work in progress as a whole: off unless the server runs with `AVE_AI_FEATURES=1`
(`src/server/lib/features.js`).

Describe an edit in plain words and get it: storyboarded, shown for approval, planned, and saved as an edit you can open.

## 7.1 Show how the request was read (P2) [R21]
- **Problem:** each edit saves `storyboard`, `enhancedPrompt` and assumptions;
  no screen shows them.

## 7.2 Approve the storyboard before the edit is planned (P2) [R22]
- **Problem:** a run takes 6-10 min on the local model and goes straight from
  storyboard to saved edit.

## 7.3 One job at a time on the local model, with a busy signal (P2) [R23]
- **Problem:** parallel jobs on one MLX server slow each other badly; no queue.
- **Partly done:** a project's runs are one at a time and the project page chat
  says so. `POST /projects/:name/chats` and `/chats/:id/messages` start a run
  only when nothing is running, and otherwise answer in the chat ("an edit is
  already running... ask again once it finishes"); the chat shows the running
  job's progress and a Stop that kills the run. Still open: there is no queue, a
  refused ask has to be repeated by hand, and the editor chat path
  (`POST /projects/:name/genai`) has no busy signal of its own.

## 7.10 A change can look at the footage too (P3) [new]
- **Problem:** the intent read now says whether a cut has to be chosen by what
  is on screen (`needsFootage`), and `createSavedEdit` honours it. `editProject`
  cannot: it plans from the transcript and the current clips, and there is no
  frame-reading change path, so `runRequest` returns `visionSkipped: true` and
  the change is planned blind.
- **Done when:** a change asked in visual terms ("keep only the shots where the
  dog is in frame") reads frames for the clips it is changing, or says plainly
  that it cannot and what it did instead.

## 7.4 Beat snapping never reuses footage (P3) [R24]
- **Problem:** `retimeToBeats` moves a clip's end but keeps the next `inTime`.

## 7.26 Start chat hides when the AI is offline, and loses its logo (P3) [new]
- **Ask:** hide the Start chat button on the project page's GenAI card when the AI
  is offline; remove the AI (sparkles) logo from the button.
- **Done when:** with the model unreachable, Start chat is not shown, and it comes
  back when the model does; the button is text only.
- **Related:** 7.5 (the card says "Local model" whatever the state), 11.1.
- **Built, not yet tried on screen:** `GET /api/projects/:name/genai` answers
  `online`; the project page asks every 10 s and hides the button (also when it
  reads Send or Continue) while it is false. The prompt chips keep their icons.

## 7.5 The backend badge tells the truth (P3) [R17]
- **Problem:** "Local model - nothing leaves this machine" is hard-coded.

## 7.6 GenAI changes saved edits, and Stop stops it (P2) [R12, R13]
- **Problem:** GenAI tools read and write the working timeline; the editor chat
  Stop does not stop the server run, which later overwrites the timeline.
- **Done when:** GenAI writes a saved edit; Stop kills the run.

## 7.7 An agent can drive every editor action (P3) [idea]
- **Problem:** GenAI tools cover whole edits (`edit_timeline`,
  `create_saved_edit`, `propose_*`) but not split, trim,
  single text add/edit/remove, seek or render as discrete actions. The editor
  MCP entry points at `./scripts/editor-mcp`, which does not exist (ENOENT).
- **Done when:** every editor action is an API/MCP tool, and the MCP server
  starts.
- **Ask:** parity between a person and an AI agent in the editor (owner,
  2026-12-31). Tracked in the "Human and agent" table under Parity.
- **Open questions:**
  - Which agents: the in-app editor chat, outside ones such as Claude Code, or
    both?
  - Does parity include what the agent sees (selection, playhead, preview), and
    a person reviewing or undoing what the agent did?
  - Priority: still P3.

## 7.9 The agent cuts a reel from speech alone (P2) [new]
- **Ask:** "a 10 second reel of the best riding moments using subtitles, lots of
  cuts, no quiet moments; take only the cuts where I am talking."
- **Problem:** the agent can read transcripts (`search_transcripts`,
  `analyse_transcript`) and find the gaps (`detect_silences`, which is the SRT's
  gaps, not audio silence), but nothing turns a source into speech-run timings
  it can assemble, and nothing lets it transcribe a source that has none.
  Project sources also have no transcript state: `POST /subtitles` fires and
  forgets, and unlike a library clip there is no "heard nothing" marker, so a
  source with no speech is indistinguishable from one never transcribed.
- **Done when:**
  - `GET /projects/:name/sources` lists each source with its transcript state
    (`ready` | `empty` | `running` | `none`).
  - `GET /projects/:name/sources/:source/speech-segments` returns the talking
    stretches as clip timings (gap bridging, pad and minimum length as query
    params), and `empty` when the transcript has no cues.
  - `POST /projects/:name/sources/:source/transcript` queues the whisper pass
    for one source, and the state reports it.
  - Agent tools wrap the three, so the agent transcribes what is missing, reads
    the segments and assembles them.
  - A transcript that comes back empty means nobody spoke: an ask for talking
    cuts only then ends with no clips, no edit saved, and a reply saying why -
    never a reel of silence picked at random.

## 7.11 Ready-to-post reels from one long ride (P2) [done]
- **Problem:** a 25-40 min DJI ride had no path to a reel short of editing by
  hand: the planner's vision pass reads the first 40 frames (160 s) of a
  source and a run takes 6-10 min per edit.
- **Built:** `src/server/lib/reel-jobs.js` (index, project, plan, excerpts,
  render), the genai CLI's `--reels` mode (`src/genai-editor/reels.js`:
  one vision batch at the 12 best action moments, one planning call over the
  ranked moment index with the account description), `src/server/lib/reels.js`
  (pick, fit, cut on action, edit state; unit tested). Reels are saved edits in
  `<date>-<account>-reels-<clip8>`, 9:16, captions only when speech made it in,
  rendered through the editor's render route. Each cut plays a keyframe-aligned
  stream copy of the master (plus 2 s handles), because the render bakes a
  framed source whole (8.9). No model -> picks by score, and the reel says so.
- **Measured (2 x 30 s, 24.5 min 10 GB ride, Standard):** plan 86 s (vision
  12/12 tagged, Qwen3.8-27B on MLX), excerpts 4.7 s (11 files, 744 MB), render
  437 s (bakes 37 s + 123 s, melt 92 s + 182 s); 2160x3840 mp4s of 28.8 s and
  30.0 s.

## 7.12 Reels are made automatically after ingest, out of the way (P2) [done]
- **Built:** a scan (10 s) queues reels for freshly ingested, indexed clips
  with no reel record; accounts with a description get them unless switched
  off (global `autoReels`, per-account override beside the description,
  `reelsPaused`, count/length in Settings). One job at a time; it waits while a
  render, ingest stage, GenAI run, transcription or quick action runs, and
  logs each deferral; every child is niced. Per clip: queued / making / ready
  / skipped / failed / cancelled, Cancel (kills children, removes partial
  output), Skip, Make reels / Regenerate (a finished run replaces the earlier
  reels). Queue and Pause all in Settings > Ready reels.
- **Gate:** switch off -> a `skipped` record and no job; paused -> "deferred,
  paused"; a user render -> "deferred, a render or stage is running"; cancel ->
  the job's edits, excerpts and renders are gone, the earlier reels remain.

## 7.13 Reels for a ride told across several files (P2) [new]
- **Problem:** DJI splits long rides into ~4 GB chapters, and a ride is often
  several clips; a reel job reads one clip.
- **Done when:** a reel job can take clips shot within N minutes of each other
  as one ride, with one moment index across them.

## 7.14 Reels with music, and the beat snapper on them (P3) [new]
- **Problem:** reels have only the camera audio. The beat snapper (`retimeToBeats`)
  runs only with a bed, and nothing picks a track.
- **Done when:** an account can name a music folder or track list; a reel gets
  a bed, ducked under speech, cuts on its beats.

## 7.15 A clip says which account it is for (P3) [new]
- **Problem:** footage is global. 7.18 has GenAI pick the account from the
  footage, but the owner still cannot say it for one clip ahead of time.
- **Done when:** the ingest view (and the phone's import) sets the clip's
  account, and the reel job uses it (it already reads `source.json.account`).

## 7.19 Reels keep what was said whole; short / medium length (P1) [done]
- **Problem:** reels cut the rider off mid-sentence. The moment index split
  speech at every 0.8 s pause and every 10 s, fitting trimmed spoken moments
  to 10 s and cut the last one to fill the length, and the planner could play
  a reply before what it answered. On a 32 min commentary ride 37 of 40
  spoken moments ended mid-sentence (38 started mid-thought).
- **Built:**
  - `highlights.py` (schema 2) indexes whole thoughts: a thought ends at a
    sentence end or where the speaker stopped (> 1.5 s); a comma-joined
    run-on ends at a clause break past 30 s, at its last one past 45 s.
    Whisper annotations ("(engine revving)", "[crickets chirping]") are not
    speech. Action cuts never overlap a spoken thought. An older index is
    rebuilt on the next reel run. Same ride: 0 of 40 end mid-sentence.
  - Fitting (`src/server/lib/reels.js`) never trims speech: a thought that does
    not fit is left out, only action is trimmed; spoken moments play in the
    order they were said.
  - The planner is told what was said is the story: whole thoughts, in order,
    one point told start to finish; a thought that runs on into the next is
    marked, and the continuation is added when the model leaves it out.
  - Length is Short (15-30 s) or Medium (30-60 s), a range a reel may run
    into so a thought can finish; "Precise timing" (radio) keeps the old
    exact-seconds control. On the clip's Ready reels panel and in Settings.

## 7.20 Reel text: fonts, sizes, shadows per account and per run; preview (P2) [done]
- **Ask:** font, subtitle size and title size options on ready reels; each
  account keeps default title font / size and subtitle font / size; the same
  shadow options for title and subtitle; preview a reel once it is finished.
- **Built:**
  - `src/server/lib/reels.js` `REEL_STYLE_DEFAULT` / `resolveReelStyle`: built-in
    (title 72 px, subtitles 96 px, no shadow) <- the account's style <- the
    run's. A run's single font sets both. `reelEditState` puts the title's
    font, size and shadow on the title overlay and the subtitles' on
    `defaultFont`, `subtitlePos.size` and `subtitleShadow`.
  - Accounts store `style` beside the description (`.ave.json`), set with
    `PATCH /api/accounts/:account {style}`; Settings > Accounts > "Reel text
    defaults". The Ready reels panel has a "Text style" section for the run
    and a Preview that plays the finished reel inline.
  - Shadows now render (closes the open half of 5.x): `shadowFilters` in
    routes/editor.js draws the text four times behind the face, stepping along
    (dx, dy) and fading by the verified weights (0x8c..0x30 at 55%), for text
    overlays (`o.shadow`) and subtitles (`state.subtitleShadow`). Shifting
    the box moves centred text too (checked; the earlier note that it does not
    was wrong). The editor preview draws the same steps as CSS text-shadow;
    `subtitleShadow` is a timeline key so an edit keeps it.
  - Outline and box are settable too (account and run): `titleOutline` /
    `subtitleOutline` (px at 1080 lines, 0 = none; default 3 / 2) and
    `titleBox` / `subtitleBox` (colour + opacity, or none; default black 35%),
    which were fixed before. They land in the edit's own fields (overlay
    `outline` / `background`, `subtitleBackground`, and the new
    `subtitleOutline` timeline key, also in the editor's subtitle bar).

## 7.25 Every indexed moment is visible, and reels can be made from them (P2) [done]
- **Problem:** `highlights.json` keeps every spoken thought and action peak, but the
  clip page showed only the reels the planner picked, capped at 5 a clip (the
  UI offered 3). A moment a reel left out was invisible, and more reels meant a
  whole new run that replaced the earlier ones.
- **Built:**
  - A Moments list on the ingested clip page (`MomentsList.svelte`): all moments
    with time, length, score and what was said; filter spoken / action, order by
    time or score; each plays from the proxy and stops at its end.
  - Tick moments and "Make a reel from N moments": `POST /api/library/clips/:clip/reels`
    with `moments: [ids]` (400 for none or ids not in the index). One reel, cut
    from exactly those moments in clip order, no model and no vision; it is added
    to the clip's reels (the earlier ones are carried, nothing is replaced) and
    is for their account.
  - Each row shows both sides of the moment: a frame from the middle of it
    (`GET /api/ingest/sources/:id/frames/:time`, a small cached JPEG from the
    proxy) and the audio: what was said, or for an action peak its sound and
    motion levels.
  - A moment a reel plays is marked "in a reel". Each reel records its cuts in the
    clip's own time (`ranges`), because a model-cut spoken span has its own id,
    not the index moment's; a moment counts as used when a reel plays half of it.
  - Lifecycle: a clip uploaded in the UI is a clip with only its master. Its
    page shows the Moments card with a Transcribe button (and the Transcribe tile
    does the same). That runs the `ingest` stage in place on the clip dir
    (`src/server/pipeline/stages/ingest.sh`, `in_place`): proxy transcoded from the
    master, audio, peaks, clip type, transcript (whisper.cpp on Metal), segments
    and moments, and then `master.srt` is written from that transcript. The
    captions queue's PyTorch whisper is not used for these: on the CPU it ran an
    hour over a 7 minute clip. The master is never moved, and a failed run never
    quarantines it. Audio-only clips are left out. Clips dropped in the ingestion
    folder still ingest as before.
  - The reel count goes up to 50 (`REEL_COUNT_MAX`; the UI offers 1, 2, 3, 5, 10,
    20, 50). Reel runs already stop after the excerpts and render on demand, so
    more reels cost planning output and excerpt files, not renders.
- **Not measured:** a local model asked for dozens of reels in one call. The
  prompt already says to make fewer when the clip has fewer units.

## 7.24 First subtitles are the good ones; reels cut pauses and fillers (P1) [done]
- **Why first subtitles were worse than "Retry subtitles":** ingest wrote only
  the fast pass (`base.en`, ~74M params) and, with `AVE_DEVICE` unset, ran it
  on CPU (`-ng`); the retry runs `large-v3`. Everything already preferred
  `transcript.large.json`, but nothing wrote it unless the transcribe stage was
  run by hand, and that stage decoded the whole 40 min wav.
- **Built:**
  - `AVE_DEVICE` defaults to `metal` on macOS (cpu elsewhere, cuda on the GPU
    node); beam search is stated (`-bs 5 -bo 5`).
  - The large pass follows the clip type like the fast one (a ride's speech
    runs only; `transcribe_plan` in classify.sh), and ingest runs it whenever
    a GPU is there (`AVE_INGEST_LARGE`). Reel jobs run it first for older
    clips (new `transcribe` step). Auto-rickshaw ride (43 min): 11.8 s on
    Metal; 286 words vs 226, 39 storyboard lines vs 56, and e.g. "this place
    needs a coordinated signal that sort of works across these lights" where
    the fast pass had "It works | across, it's in the neighborhood".
  - `tightenSpeech` (src/genai-editor/reels.js) cleans each spoken cut
    from its word timings: pauses over 0.6 s, fillers (um, uh, erm, hmm) and
    immediate repeats are cut out; the lead-in and tail stay. Same rant:
    36.9 s -> 30.6 s in 7 pieces.

## 7.23 Default frames: reels contained in 9:16, everything else 16:9 (P2) [done]
- Ready reels were made at 9:16, centre-cropping a landscape ride to a
  vertical slice. They now keep the whole picture in the vertical file:
  `reelAspectFor` (src/server/lib/reels.js) picks `16:9-in-9:16` for landscape
  footage, `4:3-in-9:16` for 4:3, and `9:16` only for footage that is already
  upright (display rotation counted).
- New projects default to the `youtube-16-9` template (16:9); the reel
  templates follow it in the list. Before, the default was 4:3-in-9:16.
  Existing projects keep the ratio they have.

## 7.22 Reels are one story, rant or observation each (P1) [done]
- **Problem:** on a ride (`DJI_20261008160021_0017_D`) the storyboard
  planner made a "Traffic Discipline" reel of eight riding shots around one
  word ("Hence,") of a 30 s rant, and another that jumped from L31-L32 to L41
  to L54 with riding cut in between, while the rider was still talking. Whisper
  splits a rider's halting speech into fragments, and nothing showed what a
  late reaction was reacting to.
- **Built** (`src/genai-editor/reels.js`):
  - Lines are grouped into passages (`P1..`, no pause over 6 s): one stretch
    of talk. The storyboard shows each passage with its lines.
  - Vision labels a frame 3 s before the 12 biggest passages ("just before:")
    as well as the top action, so the model sees what was reacted to and can
    set `lead` (0-8 s) to start the reel on it.
  - The model finds units (story, rant, observation, or action where nothing
    worth using is said) and writes one per reel, with `kind` and `why`.
  - Enforced: a passage's spans merge into one continuous cut; spans widen to
    whole sentences (6 s reach); a fragment under 3 s becomes its passage
    (or grows back from it up to the max); talk is used once and a reel whose
    talk is all used elsewhere is dropped; a talk reel keeps at most one hook
    before and one shot after, from within 90 s of the talk, and only in the
    room the talk leaves; it is never padded with riding from elsewhere.
  - The no-model fallback storyboards the same way: the passages with the
    most said (12+ words over 5+ s), one per reel, then riding reels from
    action not under talk. Same ride: `L31-L40` (30 s) and `L21-L29` (32 s)
    instead of two montages of ten 2 s riding shots.

## 7.21 Reels are storyboarded from the whole clip's subtitles (P1) [done]
- **Problem:** the planner saw only the top 36 indexed moments, each a speech
  run the index had already cut, so where a spoken cut started and ended was
  decided before the model read anything.
- **Built:** `reel-request.json` carries the clip's whole subtitles. The
  planner (`src/genai-editor/reels.js`) groups them into numbered phrase
  lines (`sentences.js` `phrases`, merged pairwise past 400), interleaves the
  top action moments by time, and the model writes each reel as beats: a span
  of lines it cuts in and out on (`"L12-L15"`) or an action moment (`"m3"`).
  A span plays whole, from just before its first word to just after its last,
  never into a neighbouring line; a line is used once across all reels and an
  action over a chosen span is dropped. Fitting, top-up and the no-model
  fallback are unchanged. Tractor ride (50 min): 49 lines + 36 actions,
  ~5k characters of prompt.

## 7.18 GenAI picks which account a clip's reels are for (P2) [done]
- **Ask:** "genai service can figure out based on source which account it
  makes more sense" (owner, 2026-12-02).
- **Built:** fixed rules first (`clipAccountRule` in `src/server/lib/reels.js`, unit
  tested): the clip's `source.json.account`, else an account pinned in Settings,
  else the only account. Otherwise the reel job runs an `account` step after
  `index`: `genai-editor --pick-account <clip-dir> --accounts a,b`
  (`src/genai-editor/account-pick.js`) reads 6 frames at the top action
  moments (vision labeller) and the top speech lines, and weighs them against
  every account's handle and description; "none" is an answer. The pick and its
  reason are on the job (`accountPick`) and shown with the reels.
- An automatic job then follows the picked account's switches: a pick of an
  undescribed or switched-off account, or "none", ends the job as skipped with
  the reason, so a coding clip never gets the biking account's reels.
- No model: the only described account among the choices, else the job fails
  asking to choose one.
- Settings' "New footage is for" now defaults to "GenAI picks from the
  footage"; choosing an account pins it. "Make reels" has the same option.
- Checked on the 41 min DJI ride: picked @explorewithsahu ("first-person
  motorcycle ride ... matching the biking videos") in 44 s; with only
  @codewithsahu and @test offered it answered none (19 s).

## 7.16 Ready reels on the home screen (P3) [new]
- **Problem:** ready reels are on each clip's ingest view and in their project;
  there is no single "ready to post" list.
- **Done when:** the Clips screen shows a "Ready reels" strip, newest first, with
  download and a published mark (2.3).

## 7.17 Reel picks judged on more rides (P3) [new]
- **Problem:** action moments are scored on keyframe scene change and loudness
  only; turns into a dark tunnel or a pothole jolt score like an overtake.
- **Done when:** ten rides' reels are reviewed by the owner, and the scoring
  (or the number of frames the vision model sees) is tuned from what was cut.

## 7.8 Long recordings keep their screencast layer (P2) [new]
- **Problem:** long recordings are planned in parts (windows.js) so no prompt
  outgrows a local model's prefill; the parts plan only the spoken main track,
  so "sync the screencast with the camera" places no screencast layer.
- **Done when:** after the parts are joined, a small pass (or the sync tool)
  lays the screencast over the assembled timeline at the synced offset.
- (Manual path today: the editor's Sync layers tool rebuilds the screencast
  layer to follow the webcam's cuts; GenAI could call the same source-offsets.)

## 7.27 Illustrations from a local model or Claude Code (P3) [idea]
- **Ask:** use a local model or Claude Code to make illustrations (owner,
  2026-12-31).
- **Today:** nothing on `main` makes illustrations. `src/genai-editor/backend.js`
  talks to Ollama, MLX, other OpenAI-compatible servers and the legacy opencode;
  it has no Claude Code backend. The feature map lists Claude as a backend, but
  there is no dedicated one in this file.
- **Started:** branch `feat-hyperframes-visuals`, not merged.
  `genai-editor <project> --visuals` has the model pick moments by transcript
  line and HyperFrames draw title, keyword, list and number graphics as a
  see-through overlay. Not yet run with a real model, and nothing is added to the
  edit.
- **Open questions:**
  - What counts as an illustration: graphics like that branch's, drawings,
    animations or generated images?
  - Is Claude Code a choice beside the local model, or for different work?
  - Claude Code normally uses a hosted model, so it would get only the
    transcript (7.29). Is that enough for the illustrations you have in mind?
  - Should an illustration land on a timeline layer you can edit?
- **Related:** 8.4 (HyperFrames spike), 10.9.

## 7.28 Reels from a finished long-form video (P3) [idea]
- **Ask:** create reels from the output of long-form content (owner,
  2026-12-31).
- **Today:** ready reels start from one library clip's footage (7.11, 7.25), not
  from a long edit you made or its render. Uploading a render as a clip has not
  been tried.
- **Open questions:**
  - Is the "output" the rendered file, or the saved long edit with its timeline
    and subtitles? A render may already have captions burned in.
  - Made automatically after a render (as 7.12 does after ingest), or on ask?
- **Related:** 7.11, 7.13, 7.25.

## 7.29 Hosted models get only the transcript (P2) [new]
- **Ask:** "for hosted models, ave should use the export subtitles in timeline
  so only transcription is passed, no other data" (owner, 2026-12-31).
- **Done when:** whatever ave sends a hosted model is the transcription, taken
  from the timeline's exported subtitles (Export Subtitles in timeline,
  `timelineSrt`), and no other data. Frames are never sent to one.
- **Today:** not met. The code treats local and hosted models the same: whatever
  `GENAI_BACKEND` or `AVE_OPENAI_COMPATIBLE_API_BASE_URL` points at gets the same
  requests. The default, Ollama on this machine, is local. Once a hosted one is
  set, it can get:
  - video frames as images (vision pass, reel planning, account pick), unless
    `AVE_VISION_BASE_URL` sends them elsewhere;
  - project, source and clip file names, durations, camera log type, current
    clips, grades and LUT names;
  - account handles and descriptions;
  - the typed request, ave's own instructions and the agent's tool results;
  - transcripts read from each source's subtitles, not the timeline's export.
- **Note:** the export is built in the browser (`src/ui/src/lib/srt-edit.ts`)
  and models are called from the server. Claude Code can read files on the
  machine it runs on, so it would have to be given the transcript and nothing
  else.
- **Open questions:**
  - Do your typed request and ave's instructions to the model count as other
    data? A model cannot tell what to do from a transcript alone.
  - Before anything is on the timeline (a first cut, ready reels from a clip)
    there is nothing to export. Use a local model then, or the clip's own
    subtitles?
- **Related:** 7.5, 7.27, 10.9.
---

# Epic 8: Render and export

Turning the edit you mean into a file at the quality you chose, and getting it out.

## 8.1 Render renders the edit I chose (P1) [R1]
- **Problem:** with saved edits, project-page Render uses whatever the editor
  last autosaved; render rows do not say which edit they came from.
- **Done when:** Render asks "which edit" (or renders the sources when there are
  none), each render row names its edit, and the render uses exactly that edit.
- **Evidence:** `src/server/routes/editor.js` render handler / `ensureClips`;
  project page Render and Edits list.

## 8.2 Render quality is a project setting, or labelled as a device one (P3) [R18]
- (Max now really applies, with near-lossless bakes and 10-bit clip LUTs;
  the choice is still per device. docs/functional/render-and-export/rendering.md.)
## 8.3 A channel mix can be downloaded (P2) [R8]
- **Problem:** Mix -> Apply writes `render-<id>.mixed.mp4`; no link reaches it.

## 8.4 Spike: Melt + HyperFrames (P2) [R28]
- **Idea:** Melt keeps the footage (cuts, layers, LUTs, framing, audio, encode);
  HyperFrames renders the graphics layer (text, word-timed captions, title
  cards) from the same `ave.json` as a transparent overlay Melt composites.
- **Answer:** alpha format Melt reads (ProRes 4444 / VP9 alpha / PNG seq) and its
  cost; frame-accurate sync over 3 min; one font source for both; render time on
  Mac and Pi; can one composition drive both preview and render; what GenAI
  authors; can Remotion go.
- **Deliverable:** numbered spec dir (README.md + index.html), one project
  rendered both ways, timings, recommendation.

## 8.5 Retire Remotion (P3) [R16] [done]
- **Problem:** still offered and sometimes the default; `openStudio` is dead.
- **Built** (2026-12-02, plan: docs/plans/deprecate-remotion.md): melt is the only
  renderer. Gone: Remotion render/Studio/props in `src/server/lib/pipeline.js`;
  `POST /bootstrap`, `POST /render`, `POST /studio`, `PATCH /renderer` and the
  status's `renderer`/`hasNodeModules`/`isMelt`; ave.csx `bootstrap` (npm ci)
  and `config` tasks; the five Remotion templates and
  `melt-bowlbyone-capitalized`; the UI's Remotion/Melt switch and dead
  `openStudio`. New projects copy `.assets/templates/default` (a README only).
  The project page's Render always uses the editor render; the LUT preview is
  no longer gated on the renderer.
- Old projects keep their Remotion files (package.json, src/, node_modules/);
  nothing reads them. A project whose settings say `renderer: "remotion"` now
  renders with melt.

## 8.6 First Max render is quick enough (P3) [new]
- **Problem:** Max bakes every clip/LUT combination with x264 slow CRF 10 before
  melt runs: a 9.6 s reel with 7 looks took ~9 min (Standard 19 s).
- **Done when:** bakes run in parallel or at a faster preset with the same
  quality, and the UI shows bake progress.

## 8.7 The edit-wide LUT is graded in 10-bit too (P3) [new]
- **Problem:** under Max, clip LUTs are baked in 10-bit but the edit-wide LUT
  (`selectedLut`) still runs in melt on 8-bit pictures.
- **Done when:** for Max, the edit-wide LUT is folded into each clip's bake
  (after its own LUT), and melt applies none.

## 8.8 The API keeps answering after Render (P1) [done]
- **Problem:** after pressing Render in the editor timeline, the backend logged
  no error but no API call answered until the render had started.
- **Cause:** `POST /editor/render` baked each source (framing, layer cover,
  retime, LUT grade) with `execSync` ffmpeg, a full x264 re-encode per clip,
  which froze the event loop for the whole bake (minutes under Max).
- **Fix:** the bakes run async; a second press while baking gets a 409, and a
  failed bake deletes its half-written file so the cache never serves it.

## 8.9 A long source is not baked whole for a short edit (P2) [new]
- **Problem:** `framedSource` (routes/editor.js) bakes the whole source to the
  band before melt runs. A 9:16 edit of a few seconds from a 25 min 4K ride
  started a full-length x264 encode at 2160x3840, about 500 MB per minute of
  output, and would have filled the disk (found while building 7.11; killed).
  Reels sidestep it with excerpts; any project with a long source does not.
- **Done when:** a bake covers only the ranges the edit plays (plus handles), or
  framing moves into melt for long sources; a 10 s edit of a 40 min source
  bakes seconds of footage.

## 8.10 The render ends at the last item on the timeline (P1) [done]
- **Problem:** a closing card made only of text over black ("Full Video on
  YouTube") was in the editor but missing from the render.
- **Cause:** the render's end was the last video clip or layer; text overlays and
  shapes did not count, and text was clamped to that end. The editor's timeline
  counts every item.
- **Fix:** the last text, shape, clip or layer sets the end, with a black
  background behind any tail past the last clip. Music does not extend it.

## 8.11 Render only an in/out range of the timeline (P2) [new]
- Set an in point and an out point on the timeline; Render (and Export) cover only
  that range, the rest is left out. With no marks the whole timeline renders as now.
- **Done when:** marks are set from the needle and shown on the timeline; the
  render, its bakes and its subtitles start at the in point and stop at the out
  point; a render record says which range it covers.
- Not built yet.

## 8.12 Export options, and a ratio change keeps boxes their shape (P2) [partly done]
- **Done (editor):** a gear icon opens the edit settings (aspect ratio, quality)
  and they are saved in the edit JSON (`aspectRatio`, `quality`); the server
  renders at the edit's ratio, falling back to the project's. Export no longer
  holds a modal: it queues the in-memory edit and asks to save first when it has
  unsaved changes. Changing the ratio there re-fits every clip and shape layout box
  (`src/ui/src/lib/relayout.ts`): same pixel shape, same centre, instead of keeping
  the band percentages, which stretched a 16:9 layer into a sliver in 9:16.
  An option, "Remove black bars" (default) or "Shrink to fit", picks what a move to a
  narrower ratio does: the first maps the centre strip (a 9:16 picture centred in a
  16:9 band) onto the whole new band, so only the bars go (`cropBars`).
- **Open:** the project page's ratio picker does not re-fit boxes (do it in the
  aspect route so every path agrees); text overlays and subtitles are not
  re-fitted (text-fit only shrinks them); more export options (quality, range
  with 8.11); the modal sits bottom-left on desktop in other popups.
- **Done when:** any ratio change, from anywhere, leaves every box the shape it
  had, and a saved edit opened under another ratio is not stretched.

## 8.13 Agent cuts keep the last word and finish the sentence (P1) [done]
- **Problem:** in an agent-made edit (Reel A) clips ended exactly on a word's end
  time, which whisper puts early, so the last sound was clipped; one ended
  mid-sentence ("...amounts of code | that is not really required") because the
  sentence end was over 2.5 s away. It broke the flow.
- **Fix:** `snapToSentences` and `word-cuts` give the first and last word breath
  (0.08 s before, 0.25 s after, never into a neighbouring word) and a clip's end
  runs on to its sentence end within 5 s.
- **Not covered:** `proposeStoryEdit` and cuts retimed to beats skip the tidy
  pass; saved edits are not re-cut.

## 8.14 Bake and render progress shows in the Render card, not the header (P2) [new]
- **Problem:** on a phone, while a render bakes or runs, the project page's header
  shows "baking <long filename> 6:30, 1.3 GB written" beside the title. The title is
  squeezed to a sliver, the date wraps, and the status is drawn over the account
  name. The Render Video card, where you look for it, only says "Rendering...".
- **Cause:** the header's status span has no width limit and the filename has no
  break point, so the title block (`min-w-0`) gives up all its width.
- **Done when:** the Render Video card shows the stage (baking or rendering), the
  source (truncated), time and size; the header keeps the full title and at most a
  short status, and no long filename can squeeze or overlap it.
- **Evidence:** screenshot 2026-12-28 (phone, @codewithsahu project);
  `src/ui/src/routes/project/[name]/+page.svelte` `busyLabel` (427), header status
  (1032-1033), Render card (1398-1418).
- **Gate:** at phone width, with a bake running on a long-named source, the title is
  readable, nothing overlaps, and the progress is in the Render card.
- **Built, not yet tried on screen:** the header says only "baking" or
  "rendering"; the Render card shows stage, time, size and the truncated source.

---

# Epic 9: Phone app (PWA)

ave installed on an Android phone: up to date, able to save files, and on a connection the phone trusts.

## 9.1 Every download works in the installed app (P1) [R7] [done]
- **Problem:** source-video Download, clip "Save to device" and clip-edit "Save"
  used cross-origin `download`, which the PWA ignores. Renders were fixed first.
- **Fixed 2026-12-09:** those three, plus the reel Download mp4 and Thumbnail
  links in `ReelMaker.svelte`, now go through `saveDownload` (`src/ui/src/lib/api.ts`),
  which fetches the bytes and saves them from a same-origin blob.
- **Still open:** `saveDownload` holds the whole file in memory, so a multi-GB
  master may fail on a phone and falls back to opening the URL in a tab. Not
  tested in the installed app yet.

## 9.2 The app says when it is behind the server (P2) [R26]
- **Problem:** GitHub Pages only updates on `npm run publish`; nothing shows the
  app is stale.

## 9.3 HTTPS for the phone (P2)
- Serve the UI and API over a certificate the phone trusts (mkcert, Caddy, or a
  CA installed on the phone). Without it there is no `showDirectoryPicker` and
  no PWA install. Plain HTTP with `webkitdirectory` still transfers, so this is
  a quality gate, not a blocker.
- **For the dev server (no `npm run publish` to see a change):** put an HTTPS
  tunnel in front of Vite so the phone installs and runs the live dev UI with
  hot reload. `vite.config.ts` already accepts `*.ts.net` and `*.trycloudflare.com`
  hosts; the recipe is in `docs/non-functional/maintainability/dev-notes.md`.

## 9.4 Profile the phone UI jank before choosing a fix (P2) [todo]
- **Problem:** the phone UI is janky enough that the PWA is not used on the
  phone. A native shell (Capacitor/WebView) runs the same engine and would not
  fix it; the cause is unmeasured.
- **Done when:** a frame-time and long-task overlay in the editor, and a
  recorded Chrome DevTools profile (USB) of a scrub and a timeline drag on the
  phone, say whether the time goes to scripting, layout, paint or decode.
- **Gate:** a written finding names the top 3 costs, with numbers.

## 9.5 Tune the web editor on the phone (P2) [todo]
- **Done when:** playhead updates run on `requestAnimationFrame` and stay out
  of state that re-renders the timeline; timeline clips are virtualized or
  simplified; panels use `content-visibility`/`contain`; E is split into
  smaller components; touch listeners are passive.
- **Gate:** a scrub and a drag hold 60 fps on the phone profile from 9.4.

## 9.6 Native Android UI (P3) [todo, decide after 9.5]
- **Problem:** if a tuned web UI still janks, only a native UI removes it.
- **Scope:** an APK (Kotlin + Jetpack Compose), Android only, talking to the
  same server API. Start with the editor screen (timeline, preview, tool rail),
  not the whole app; the rest stays the web UI. Preview plays through
  ExoPlayer/MediaCodec with a GL shader for the LUT, replacing the per-frame
  WebGL canvas copy (`LutCanvas.svelte`).
- **Constraints:** no second copy of server logic; one API (REST nouns, see
  `src/server/CLAUDE.md`). Install by APK, no Play Store. Linux and Mac stay on the
  browser UI; Waydroid is a bonus path, not a target (weak hardware decode,
  GPU support depends on the driver, Linux only).
- **Rejected for now:** a Capacitor shell alone (same engine, same jank); full
  Compose rewrite of every screen plus a separate Linux app (two UIs to keep in
  step).
- **Done when:** the editor screen opens a project, plays it with the clip's LUT
  graded, scrubs, splits and trims, and saves the same edit file the web UI
  reads.
- **Gate:** the same edit scrubs and plays at 60 fps on the phone, with the LUT
  preview matching the render.

## 9.7 Full screen without installing (P2) [done]
- A header button (the editor's header too) calls the Fullscreen API, hiding the
  browser's bars for a plain tab, which is how the dev server runs on a phone. It
  is not shown in an installed app, which already has no bars.

## 9.8 A real LUT preview on the phone (P2) [todo]
- **Problem:** the grade in the preview is drawn through WebGL2 per frame
  (`LutCanvas.svelte`), which is unreliable on Android and falls back to the
  plain picture. A server-rendered still is not enough: the owner wants to see
  the grade as the clip plays.
- **Done when:** a graded preview that plays and scrubs on the phone and matches
  the render's colours. Candidates, to be measured on the S26 Ultra before one is
  built: a graded proxy baked by the server per clip + LUT; the WebGL2 path made
  reliable (context loss, 3D texture limits, a 2D-texture LUT fallback); a native
  GL surface (9.6).
- **Gate:** the same clip with the same LUT, preview next to a Melt render frame,
  visually identical on the phone, with playback at the clip's frame rate.

## 9.9 Render on the phone's own server, no other machine (P2) [todo]
- **Goal:** with the phone alone (test device: Galaxy S26 Ultra), open a project,
  press Export, and get the same edit back as a file, using the on-device server
  that already serves the gallery (`/api/device`).
- **Constraint to settle first:** that server runs in a Linux userland on the
  phone, which has no access to the phone's hardware video encoder, so Melt and
  ffmpeg encode in software. Measure before choosing: a 60 s 1080p edit with two
  layers, a LUT and subtitles, rendered on the phone, with time, heat and battery.
- **Options after the measurement:** (a) software render in the userland if it is
  fast enough; (b) a small native companion that renders with the hardware encoder
  (Media3 Transformer can trim, join, overlay, apply a 3D LUT and mix audio), fed
  the same edit file by the same server; this is 9.6's renderer without its UI.
- **Done when:** Export on the phone, with no other machine on, produces a video
  that matches the Mac render for the same edit.

## 9.10 The phone editor looks like Edits (P2) [first pass done]
- **Why:** the owner uses Instagram's Edits app every day and wants ave's phone
  editor to feel the same. Reference: the App Store screenshots of Edits (a header
  with close, project name, quality and Export; a transport row with play, time,
  undo and redo; clips as filmstrips under a full-height needle; track icons on the
  left; a bottom row of tools that becomes the selected clip's tools).
- **Done (first pass):**
  - Header on a phone: Export is a pill in the header (it was desktop-only), a
    quality chip (Std / Max) opens the edit settings, and AI Edit and Source are
    icon-only to make room.
  - Undo and redo sit at the right of the transport row, as in Edits.
  - Clips on the timeline are filmstrips: thumbnails of what the clip plays, as many
    as fit at the zoom. `GET /api/projects/{name}/public/{file}/filmstrip?frames=N`
    returns N 128x72 thumbnails side by side in one cached JPEG (keyframes only,
    with a full decode for sources that have too few). The file name is no longer
    drawn over the picture.
  - The selected clip, and its trim handles, are yellow; audio is magenta (text was
    already violet).
- **Still different from Edits:** a taller timeline with a needle through every
  track; a + at the end of the main track that adds a clip; a close (X) instead of
  back in the header;
  keyframes; waveforms on the audio track; and the time ruler inside the transport
  row. Pick these off one at a time.
- **Gate:** the editor on a 390 px screen next to the Edits screenshots, and
  `.tests/layer-sheet.spec.mjs`, `.tests/trim-handles.spec.mjs` still pass.

## 9.11 A light version that works without a server (P3) [new]
- **Why:** with no server the app only shows its screens; a visitor cannot try
  anything. The owner wants a light version that does things on its own, later.
- **Done when:** with no server connected, a person can do a first small edit in
  the browser and keep the result. Which actions make the cut is still to be
  decided.

## 9.12 Share says when it can't (P3) [new]
- **Problem:** Share on a clip's result does nothing and shows no message over
  plain http. On an iPhone a large clip may also never open the share sheet.
  (the second is suspected)
- **Done when:** Share either opens the sheet or says why not and offers Save.
- **Evidence:** `src/ui/src/routes/clip/[name]/+page.svelte` `share()`.

---

# Epic 10: Self-hosted processing

Run ingest, transcribe and render as Kubernetes Jobs on a Pi plus a GPU PC.
Phase 1 (the stages as local scripts, `src/server/pipeline/stages/*.sh`,
`src/server/pipeline/bin/ave-stage`, runner `src/server/lib/runner.js`) is done.

Constraints that must hold in every phase:
- **Run contract:** `ave-stage <ingest|transcribe|render|reconcile> <source-id>`;
  reads and writes only under `$AVE_MEDIA`; non-zero exit on failure;
  idempotent; logs to stdout only.
- **Env, not code paths:** `AVE_DEVICE` (cpu|cuda), `AVE_ENCODER`
  (libx264|h264_nvenc), `AVE_FAST_MODEL`, `AVE_LARGE_MODEL`, `AVE_VAD_MODEL`.
- **Storage:** artifacts are the state, never a status DB; move, never delete;
  only `ingest` creates a source dir; models live in `$AVE_MEDIA/models/`,
  never in images.
- **One spawner:** the runner is the only module that spawns; each phase changes
  only that file.

Also here: the developer setup and dead code that slow down work on ave itself.

## 10.1 Worker and API images (P2)
- **Done so far:** `src/server/Dockerfile` builds one image with everything but the UI (API, ffmpeg,
  melt, whisper.cpp, faster-whisper), and the `charts/ave` Helm chart installs it,
  CPU only (kube-homelab holds the values for `pi`). The split below, and Jobs, are still to do.
- `ave-worker` (arm64: ffmpeg, whisper.cpp, python3, `stages/`),
  `ave-worker-gpu` (plus melt; arm64 dev, amd64 CUDA prod), `ave-api` (arm64:
  server with the SPA built in). Entrypoint `bin/ave-stage`, unchanged.
- One Dockerfile per image with a `BASE` build arg (Debian locally, CUDA in the
  homelab). Build natively on Colima arm64, never emulate. Do not split
  `ave-ui` out yet (known divergence from `docs/non-functional/deployment-and-operations/architecture.md`).

## 10.2 Compose stack (P2)
- `api` (port 3000, `media/` at `/media`, Docker socket so the runner can
  `docker run` workers), `reconcile` looping on the same volume, `worker` and
  `worker-gpu` under `profiles: [manual]`.
- The runner switches to `docker run`; the socket is a stand-in for 10.3's RBAC.
- **Gate:** the phase 1 gates re-run through Compose give the same artifacts,
  exit codes and paths. Measure virtiofs inside the VM before optimising.

## 10.3 k3s rehearsal and manifests (P2)
- `colima start --kubernetes`; `src/server/pipeline/k8s/`: `namespace.yaml`,
  `pvc.yaml` (`ave-media`, RWX), `api.yaml` (Deployment + Service + Role on
  `batch/jobs` only), `ingress.yaml` (`ave.local`), `reconcile.yaml`
  (CronJob), `jobs/` templates rendered by the API. The runner uses the Jobs API.
- k3s proves manifests, RBAC, Job lifecycle, `ttlSecondsAfterFinished`, PVC
  paths. It cannot prove multi-node labels, Pending-until-PC-joins, RWX across
  nodes or NVENC: do not fake those.

## 10.4 Homelab scheduling and storage (P2)
- Node labels, no custom scheduler. GPU Jobs: `nodeSelector {ave.io/role: gpu,
  kubernetes.io/arch: amd64}`, toleration `ave.io/gpu` NoSchedule,
  `nvidia.com/gpu: 1`; the PC is tainted `ave.io/gpu=true:NoSchedule`. No
  `activeDeadlineSeconds` on GPU Jobs; reap with `ttlSecondsAfterFinished`.
  GPU pods set `AVE_DEVICE=cuda`, `AVE_ENCODER=h264_nvenc`.
- Storage: one RWX volume via `csi-driver-smb` on the Pi SSD's Samba share at
  `/media`.
- **Gates:** ingest a real pair with only the Pi on; with the PC off a large
  transcribe Job sits Pending and starts when the PC joins (test it on
  purpose); a render matches the phase 1 CPU output, faster.

## 10.5 Open questions from phase 1 (P3)
- Benchmark `base.en` on the real Pi before fixing the fast-pass model.
- Verify the `.LRF` audio is the same take as the master and check the channel
  split across rigs (the 1.2 dB gap in `docs/non-functional/performance/measurements.md` does not prove
  voice vs exhaust).
- Capacity: the Pi's USB3 SSD is the limit (~20 GB per 50-min ride trimmed,
  ~60 GB keeping the original).
- Decide: split `ave-ui` from `ave-api` (about a day); deleting from
  `quarantine/`.
- Fix the stale link in `src/server/pipeline/README.md` (points at `../plan/`).

## 10.6 The dev server reloads on change (P3) [done] [R27]
- **Built:** `npm --prefix src/server run dev` is `node --watch`; the unused
  `nodemon.json` is gone.

## 10.7 Remove orphans (P3) [R19]
- `/project/[name]/preview`, ~10 unused `api.ts`
  functions.

## 10.8 Temporal.io: not needed yet (P3) [decided 2026-12-06]
- **Question:** does ave need Temporal for durable, retryable jobs? **No, not
  now.** Nothing in the repo uses it.
- **Why not:** the need is already met or planned. `src/server/lib/runner.js` is the
  one spawn point, and its header plans `docker run` then Kubernetes Jobs as
  one-file swaps. Stages are idempotent (`ave-stage <stage> <arg>`, non-zero on
  failure), so retry is safe. `docs/non-functional/deployment-and-operations/architecture.md` makes Kubernetes the job
  queue: a GPU Job sits Pending until the PC is Ready, with `backoffLimit` for
  retry and `ttlSecondsAfterFinished` for cleanup. The reel and category queues
  (`reel-jobs.js`, `category-jobs.js`) are one-at-a-time, pause across restarts
  and journal to the clip dir; `genai-jobs.js` runs detached and journals under
  `.ave/`. Temporal would add a server, a database and workers on a Pi and
  duplicate all of that.
- **Do first instead:** finish 10.1-10.4 (Jobs on k3s, then the homelab); check
  whether `pipeline.js:93-99` still resolves on non-zero exit (see
  `docs/non-functional/deployment-and-operations/pipeline.md` known bugs); if the three queues keep drifting, merge them
  into one job table in the Mongo ave already runs.
- **Revisit if:** the stage chain (ingest, detect-speech, transcribe, reels,
  render) becomes a branching, resumable workflow with partial failure and
  human-in-the-loop steps; the queues keep growing the same retry, cancel and
  resume code; or more than one user or machine shares the work.
- **Not checked:** Temporal's current resource needs and ARM support on the Pi,
  since the decision does not hinge on them.

## 10.9 The server says what it can do (P2) [new]
- **Problem:** machines differ. A Pi would not have object tracking or the AI
  features, while a Mac or the PC with the 1070 Ti should. Today `/api/health`
  reports only the server's type and whether the AI features are on.
- **Done when:** a capabilities API advertises what is available on the server,
  such as object tracking (4.27) and the AI features.
- **To decide:** whether it extends `/api/health` or has its own route, and how a
  server works out each one (installed tools, GPU or a setting).
- **Evidence:** `src/server/index.js` `health()`.

---

# Epic 11: Reliability, accessibility and performance

ave behaves well when things go wrong, on slow devices and with big projects. Each story starts with an audit of that class (none has been run yet), then fixes what it finds.

## 11.1 Error and empty states (P2)
- **Audit and fix:** what every screen shows with no server, no sources, a failed upload, a failed render, a model that is down.

## 11.2 Long-running work (P2)
- **Audit and fix:** every job (render, subtitles, GenAI, ingest) shows progress, survives a reload, can be stopped, and reports failure clearly.

## 11.3 Accessibility (P3)
- **Audit and fix:** focus order, labels on icon buttons, contrast, touch target sizes on the phone rail.

## 11.4 Performance (P3)
- **Audit and fix:** editor with a 30-minute source and 200 clips; library with 1,000 clips; PWA cold start on Android.

## 11.5 Data safety (P2)
- **Audit and fix:** concurrent editing in two tabs, autosave races, ave.json corruption recovery, delete/restore of sources.

---

# Done

- No-edit render plays the sources in order with `backgroundMusic` (b6d528b);
  background music picker stored as `"public/<file>"` (ec53bdb, 4b773f3).
- Render downloads work in the installed app (4b7c660).
- Max render quality: picker (6d342cc), but it only reached the encoder from
  545745c (melt's command-line consumer overrides config.mlt's); Max also bakes
  sources near-lossless with clip LUTs in 10-bit.
- LUT library is its own repo in `.assets/luts/` (mrsauravsahu/withsahu-editing, MIT,
  Film-Luts submodule, DJI looks in `dji/`; Samsung pack on disk only), read by
  ave through `LUT_ROOTS` (1224868, 3fa3264; luts.js root staged with WIP).
- Upload in the app bar, FAB on phones (a72b034, 43188f9).
- Create Clips step removed (97cc091).
- Verbatim subtitles that keep repeated takes in place (3c4d760).
- GenAI: text placement, music level, project music, no LUT stacking (8b2cd8c);
  storyboard before planning, JSON-only on MLX/Ollama, readable text holds
  (2f4eac7, 16ba496).

From the retired specs and todo lists:
- Distributed phase 1: the stages as local scripts with one runner
  (`src/server/pipeline/stages/`, `src/server/pipeline/bin/ave-stage`, `src/server/lib/runner.js`),
  including the proxy transcode when there is no `.LRF`.
- LUT preview in the editor: WebGL2 canvas with a `sampler3D` LUT
  (`src/ui/src/lib/LutCanvas.svelte`, `parseCube.ts`), per-clip LUTs. Research
  conclusion kept: ffmpeg.wasm (32 MB, not real-time) and a server-side preview
  clip (too slow) were rejected. One optional check left: compare preview
  colours with a Melt render once.
- Clips display rearchitecture (Escape cancel, `?clip=` seek, edits listed on
  the project page).
- Saved edits (`/ave-edits`) and subtitle editing as per-clip `subtitleEdits`;
  direct SRT editing on the subtitles page.
- Fonts in `.assets/fonts/` are no longer installed into the system (generated
  fontconfig, `meltFontEnv`); `.assets/fonts/README.md` rewritten.
- webm/matroska uploads converted to real mp4; multi-track/PiP layers in the
  Melt generator.
- Preview aspect ratio follows the project (BUG-005); clip removal uses a
  Lucide icon and a confirm (BUG-004); timeline zoom (BUG-003); timeline clip
  reordering; projects page status filters and the Published flag.
- Text overlays: colour picker and Highlight toggle for the dark box, following
  "All", drawn the same in preview and render (4ecd6b6).
- Text overlays: Bold and Italic toggles (weight 700 / `style` italic in the
  Melt text filter). Single-face fonts (Bowlby One) render italic slanted but
  cannot get bolder; the preview does not fake bold either (`font-synthesis:
  style`), so it matches the render.
- Timeline elements are as long as their media: `/status` reports each file's
  playable length (video stream), the editor fits clips, video layers and
  music that run past their media on load, and end trims stop at the media's
  end. (Found: a layer in tailscale-vpn drawn 3.4s past its 15.27s source.)
- GenAI reads intent first: a question (or "no editor change", "just
  explain") is answered from the project's facts (sources and their log
  profile, the timeline's edit-wide and clip LUTs, how ave stacks grades) and
  nothing is planned, applied or saved; the editor chat and the project page
  show the answer.
- Trimming a clip's left edge leaves a gap where the footage was (its end and
  everything after stay put); growing it back uses that gap first.
- Dragging a clip's right edge out fills the gap after it first: on the main
  track the gap shrinks before later clips move; on a layer the clip stops at
  the next clip instead of jumping to another track.
- Sync layers (git-compare icon): pick a clip on the cut layer, then one on the
  layer to line up; the server finds the clock offset per recording without a
  model (sound when both have it, else start times from metadata, file names
  or the imported name; creation_time read as start or end, whichever makes the
  recordings overlap), and after a confirm the second layer is rebuilt to
  mirror every cut, with gaps where it has no footage. Errors say why.
- Hovering a video clip (V1 and layers) shows "In clip" and "Source" times
  (HH:MM:SS.cc) under the pointer, to line layers up by source time after cuts.
- Cut all layers (slice icon next to Split): one blade at the needle through
  the main clip, every video layer and reference, text and shape; music stays
  whole (no in-point in its file, see the audio story); one undo.
- Video layers can be reordered: up/down arrows by each layer's label (V2 and
  up) swap it with its neighbour, moving clips, hidden state and references;
  blocked when a reference would end up at or below the layer it shows.
- Long recordings are planned in parts: past ~10k characters of phrases the
  main track is planned a few minutes at a time (windows.js), each part a
  ~2k-token prompt, joined in order; a 23-minute talking head is 3 parts.
- GenAI prompts carry transcripts as timed phrases, not one line per word: a
  23-minute talking head went from 33k characters covering its first 4 minutes
  (and a 600s MLX prefill timeout) to 19k characters covering all of it.
  `GENAI_TRANSCRIPT_BUDGET` caps it per source.
- GenAI routes each request (CLI `--auto`, `POST /genai {mode:"auto"}`):
  answer a question, change the open edit's timeline, or create a new saved
  edit. The editor chat says which: a change is applied unsaved with a "Save
  this edit" button, a new edit gets "Load edit" (asking first if there are
  unsaved changes), and the project page offers "Open the new edit".
- Save is disabled when there is nothing to save (an unchanged saved edit, or
  an empty timeline), with a tooltip saying why.
- Shift-selected texts are edited together from the text strip ("N selected"):
  font, Y/inset/size/alignment, case (new Aa menu in the strip), colour,
  highlight, bold, italic.
- Obsolete and dropped: Remotion symlink and Remotion font steps (Remotion is
  deprecated).

Related: [[feature-map]] (kept in step: a story's status tag and the map's TODO prefix agree), [[dev-notes]], [[editor]], [[rendering]], [[genai]], [[architecture]]
