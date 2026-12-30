# Merge ingestion into the landing page, and rework quarantine

## Goal

One landing page for bringing footage in. Ingestion is the first section; the clip
pool is below it. The Ingest tab is gone.

Alongside that, two changes to what happens to the originals:

1. A **successful** ingest keeps the originals. `master.mp4` (the auto-cut clip) stays
   as it is, and the original `.MP4` plus its `.LRF` sidecar move into the library
   source dir instead of being quarantined. The master is playable in the UI.
2. **Quarantine** now means a failed ingest. One directory per source, holding the
   `.MP4`, the `.LRF`, and a `failure.json` explaining why it failed.

## Decisions (from the user)

- Merge into the landing page `/`: ingestion sections first, then the clip pool.
  Nav becomes Clips + Projects.
- Keep the cut `master.mp4` AND keep the original in the library dir.
- Clip pool moved into the media root: `library/inbox` is now
  `distributed/media/clips`, done by the user. `library/` still holds the app state
  (`.edits`, `.posters`, `.subtitles`, `.stickies`, `trash`).

## Layout

```
distributed/media/
  input/                     staged pairs, emptied by a successful ingest
  library/<uuid>/            a source still being ingested; promoted to clips/<uuid>/
  quarantine/<stem>/         <original>.MP4, <original>.LRF, failure.json
  clips/<uuid>/              the pool: master.<ext>, source.json, and for an ingested
                             clip proxy.mp4, audio, peaks, transcripts,
                             segments.json, <original>.MP4, <original>.LRF
  projects/ models/
```

## What changed

### Stages

- `lib.sh`: `die()` records the message in `AVE_ERROR`.
- `ingest.sh`:
  - success: `keep_originals` moves `master_in` and `proxy_in` into `$out_dir`.
  - already-ingested early return also sweeps any leftovers (idempotent).
  - failure: the EXIT trap runs `quarantine_originals`, moving whatever is still in
    `input/` into `quarantine/<stem>/` and writing `failure.json`.
  - the old flat "move to quarantine" step is gone.

### Server

- `lib/ingest.js`: `listQuarantine()` reads the directory layout;
  `restoreFromQuarantine(id)` puts a failed pair back in `input/`.
- `routes/ingest.js`: `master.mp4` added to `SERVABLE`; new
  `POST /api/ingest/quarantine/:id/retry`.
- `lib/clip-edits.js`: `CLIPS_DIR` re-exported from `lib/ingest.js`, so the pool is
  `$AVE_MEDIA/clips` and there is one definition of it.

### UI

- `lib/IngestPanel.svelte`: the ingest page's sections, extracted.
- `routes/+page.svelte`: renders `IngestPanel` first, then the clip pool.
- `routes/ingest/+page.svelte`: redirects to `/`.
- `routes/+layout.svelte`: two tabs; on `md` and up they move into the app bar as a
  traditional top nav and the bottom tab bar hides.
- Ingested tile: playable `master.mp4` (held at `preload="none"`).
- Failed section (was "Quarantined"): reason, files, Retry.

## Caveats

- `master.mp4` is HEVC Main 10; the proxy is H.264. The master plays where the browser
  can decode 10-bit HEVC (Safari; Chrome when it can hardware-decode). The proxy stays
  the universally playable copy.
- Import-to-project still maps `segments.json` in/out over the cut `master.mp4`, whose
  timeline is already trimmed. Unchanged here; flagged separately.

## Phase 2: one clip format

The pool and the ingest output were still two shapes — loose files named by file name in
`clips/`, `library/<uuid>/` for an ingested source — so the same thing had two
identities. Closed by making one shape the only shape: **`clips/<uuid>/master.<ext>` plus
`source.json`**, for an upload, a finished ingest, a quick-action result and the migration
alike.

- **A successful ingest moves its source into the pool.** `promote_to_clips` runs in
  `ingest.sh` after `keep_originals`, and in the already-ingested early return, so it is
  idempotent and a crash cannot leave a source ingested but unpromoted. Non-fatal on
  failure: the source stays in `library/` and the next run promotes it.
- **The uuid is the identity; the name is a label.** `name` in the API is the uuid,
  `originalName` is what the tile shows, and nothing that persists keys off the name.
  `saveName` is the two combined for saving and sharing - the original name with the
  extension the bytes actually have, which an `extract-audio` output changes.
- **Quick actions stay first class.** Each output mints its own clip dir with
  `source.json` carrying `origin: "action"`, the action, `derivedFrom` and the chain, so
  `edited`, `keepEditing`, sharing and trashing keep working without parsing a name.
- **Subtitles follow the clip**: `master.srt` and the `silent` marker `.master.nosubs`
  live inside the dir.
- **Filing is still a move.** Sticky and project import move `master.<ext>` out under the
  original name and leave provenance in `<dest>/__ingestion/<id>/`.
- The pool's `library/inbox` aliases were kept as endpoints (`/api/library/inbox`,
  `inbox-to-sticky`) because the filing sheets call them, but they now read `clips/`.
- `distributed/bin/migrate-clips-to-dirs` brings an existing root over: promote complete
  `library/<uuid>/` dirs, file loose videos into `clips/<uuid>/master.mp4` with their
  sidecars, write `source.json`. Idempotent, `--dry-run` aware.
- The server sweeps empty `clips/<uuid>/` dirs at startup - the wreck of an action
  interrupted by a restart, which nothing will ever finish.
- The landing page's "Ingested" section is gone: a finished source is a clip in the pool,
  and the stage console it linked to moved to the clip page's "Kept moments" link.


Related: [[README]], [[backlog]]
