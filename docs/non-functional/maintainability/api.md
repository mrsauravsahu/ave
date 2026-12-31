# API reference

Server listens on `http://127.0.0.1:3000`. Override with `HOST` and `PORT`.

```bash
cd ave
npm run dev     # build UI, start server with --watch
npm start       # production
```

## Health

| Method | Path | Does |
|---|---|---|
| GET | `/health` | `{ "app": "ave", "version": "0.1.0" }` — liveness probe |
| GET | `/api/health` | Same payload, behind the API prefix for same-origin clients |

Both are unauthenticated and CORS-open (`cors()` is mounted for all routes), so a
client on another origin — the deployed PWA, for example — can use them to confirm
it is talking to an AVE server before issuing real requests.

### Pointing the PWA at a server

The app defaults to the server on its **own origin** — the first entry is seeded on
first run, pointing at the origin the UI was served from, and probed at
`GET /api/health`. On `ave.mrsauravsahu.in` that is the reverse proxy in front of
the API; in dev it is the Vite `/api` proxy.

Several servers can be listed (Settings → **Add a server**, `ave.servers` in
`localStorage`), but at most one is connected. A radio picks it, and **Off** connects
to none; the choice is kept in `ave.connectedServer` and the page reloads on a change.
A server added while nothing working is connected is connected if it answers. There is
no automatic switch: when the connected one is unreachable, it stays the one picked.

A same-origin server uses relative paths so the proxy handles the hop; a remote one is
mirrored to `ave.serverUrl` and every `/api` call goes to that absolute origin
(`src/ui/src/lib/api.ts` → `apiUrl()`). The registry lives in `src/ui/src/lib/servers.svelte.ts`
and drives both the settings screen and the navigation gate.

With no server connected, the app is Settings-only: the tabs are hidden, other routes
redirect there, and no request is sent to any backend. The on-device gallery server
(Settings → **This device**) is separate and is still asked.

## Projects

| Method | Path | Does |
|---|---|---|
| GET | `/api/projects` | List projects |
| POST | `/api/projects` | Create a project |
| PATCH | `/api/projects/:name` | Rename a project (`{ name }`, the whole new name; the date cannot change). 409 if the name is taken or the project is busy. Its chats move with it |
| GET | `/api/projects/:name` | Project details |
| GET | `/api/projects/:name/status` | Per-video `hasJson` and `segments` |
| POST | `/api/projects/:name/stage` | Run a pipeline stage |
| DELETE | `/api/projects/:name/stage` | Kill the running stage |
| POST | `/api/projects/:name/inputs` | Add an input from the clip pool (`{ source }`) |
| POST | `/api/projects/:name/render` | Start a render |
| POST | `/api/projects/:name/subtitles/part` | Hear `{file, start, end}` (source seconds, 120 at most) again and answer `{words}`. Writes nothing; 409 while the project is busy |
| POST | `/api/projects/:name/editor/new` | Start a new edit: empty the draft, or put the project's one video on it. Answers `{unsaved: true}` and changes nothing when the draft is in no saved edit, unless sent `save: true` or `discard: true` |
| POST | `/api/projects/:name/editor/render` | Render the editor state or a saved edit (`editId`). With `queue: true` it answers 202 `{queued, position}` at once and bakes and renders in the background, one render per project at a time (a failure is recorded as a `failed` render with its `error`). Without it, it answers `{renderId}` once melt has started (409 if one is running) |
| GET | `/api/projects/:name/renders` | List renders |
| GET | `/api/projects/:name/log` | Pipeline log tail |
| GET, PUT | `/api/projects/:name/srt/:video` | Read/write the SRT |
| POST | `/api/projects/:name/reference` | `{ url }` → download a reference reel with yt-dlp (`.ave/references/`), its music into `public/ref-<id>-music.m4a`, and `{ bpm, beats, drop }` (drop = the beat where it hits hardest). Also the genai tool `fetch_reference` and `node src/server/lib/reference.js <project-dir> <url>`; login-walled posts need `AVE_YTDLP_COOKIES_BROWSER` |
| GET | `/api/projects/:name/words/:source` | A source's whisper words and sentences, with indexes |
| POST | `/api/projects/:name/word-cuts` | Rough ranges or picked phrases → clips cut between words; fillers and profanity cut out; a start before the first word (or `lead`/`tail`) keeps the action before a reaction (`apply: "replace"\|"append"` writes the main track) |

Captions: `captionMode: "phrases"` in the timeline joins the word-per-entry
transcript into phrase lines after the cuts (`captionStyle: { maxChars, maxGap, maxDur }`);
`defaultFontWeight` (100–1000) sets the weight of captions and text overlays.
A text overlay may also set `font`, `fontWeight`, `color` (`"#ffd21f"`) and
`background` (`"#000000"` with `backgroundOpacity`, or `null` for no box). `outline` (px at preview scale, default 3; 0 for none) for thin type over a bright picture.
`videoVolume` scales only the footage's own sound; `audioClips` (music) keep their level.

## Tracked objects

Follows something through a stretch of a video. The result is a cutout: data the
editor puts on its own video layer, which shows that object alone, see-through
everywhere else.

| Method | Path | Does |
|---|---|---|
| POST | `/api/projects/:name/tracks/select` | `{ source, t, add?, point \| loop, outline? }` — `{ outline }` of what was tapped or circled |
| POST | `/api/projects/:name/tracks/refine` | `{ cutout }` — starts a finer job on it, `202 { id, state, progress }` |
| POST | `/api/projects/:name/tracks` | `{ source, start, end, seeds: [{ t, outline }] }` — starts a job, `202 { id, state, progress }` |
| GET | `/api/projects/:name/tracks/:id` | `{ id, state: queued\|running\|done\|failed, progress, cutout?, lost?, track?, error? }` |
| DELETE | `/api/projects/:name/tracks/:id` | Cancels the job |
| GET | `/api/projects/:name/tracks/cutouts/:id` | `{ source, seeds, track }` |

`select` outlines the thing at `point` (`[x, y]`) or inside `loop` (a list of
them) on the frame at second `t`, and adds it to `outline`, or takes it away when
`add` is false. An outline is rings of `[x, y]` fractions of the upright picture;
a ring inside another is a hole. The model is EfficientSAM-Ti (Apache-2.0, from
OpenCV's model zoo), run on the server and fetched to `AVE_SEGMENT_MODEL` on
first use.

Seeds are selections at a second of the source. The first is tracked backwards
and forwards from the box around it; each later one restarts the tracker there,
to correct it. The outline moves and scales with the tracked box.

`refine { cutout }` starts a finer job on a saved cutout: the selection model
looks at every `AVE_OUTLINE_EVERY`th frame (default 5, 1 for every frame) and
moves the outline's edge onto what it sees there, giving a new cutout with those
outlines as more `seeds`. That is slow on a CPU (about 4 s a frame on four
cores), so finer jobs queue apart from tracking ones.

The stretch `start`..`end` is capped at
`AVE_TRACK_MAX_SECONDS`. Unset, it is 300 s on a machine with 8 or more cores
and 16 GB or more of memory, and 30 s otherwise. Jobs are held in memory and run
one at a time; what a finished job tracked is a file in the project's
`.ave/tracks`, and a clip that keeps it lists its id in `tracking`.

`lost` lists the stretches the tracker knows it lost, where the outline stays
where it last was. It does not always know: watch the whole stretch.

A clip with `cutout: { id }` renders as that object alone. Its `blur`
(`{ strength, area? }`, `area` widening what is blurred past the outline, as a
percent of the followed box's short side) and `outline` (`{ width, color }`) filters then apply to the
object; on any other clip they blur or frame the whole picture. Both are px at
1080 lines.

## Ingest

The distributed pipeline's drop dir and library, surfaced through the same server as
everything else so the ingestor lives in the main UI. Rooted at `AVE_MEDIA`
(default `library/`); stages are spawned via `src/server/lib/runner.js`.

| Method | Path | Does |
|---|---|---|
| GET | `/api/ingest` | Resolved media root, input dir, whether it exists |
| GET | `/api/ingest/inbox` | MP4 + `.LRF` pairs waiting, with `ready` per pair |
| GET | `/api/ingest/sources` | Ingested sources with artifact status and speech verdict |
| GET | `/api/ingest/quarantine` | Sources whose ingest failed, one dir each |
| POST | `/api/ingest/quarantine/:id/retry` | Move a failed pair back to `input/` and ingest it again |
| GET | `/api/ingest/sources/:id` | One source |
| GET | `/api/ingest/sources/:id/transcript?pass=base\|large` | Normalised transcript |
| GET | `/api/ingest/sources/:id/:artifact` | `master.mp4`, `proxy.mp4`, `peaks.json`, `speech.json`, `segments.json` only |
| POST | `/api/ingest/runs` | `{ stage, arg, force }` — `ingest`, `detect-speech`, `transcribe`; 202 with a run |
| GET | `/api/ingest/runs`, `/api/ingest/runs/:id` | State, exit code, log tail |

`force` re-runs a stage that already produced its output by deleting what it
re-derives first — `speech.json` for `detect-speech`, the base transcript and
segments for `ingest` (a re-transcribe, not a re-ingest: the master and proxy
stay), and the large transcript for `transcribe`.

A source is usually the **pair**, but a master without its `.LRF` ingests too — the
proxy is transcoded down from the master instead of remuxed, which is slower. `ready`
is `false` only while a file is still being copied. Only the five artifacts above
are servable — an open file server over the media root would expose the multi-GB
originals sitting beside them, and the failure tree.

A source's `:id` is a UUIDv7 minted at ingest, not the file name. `source.json` in
the source dir holds `originalName`, which the API returns as `name` so the UI can
show both.

**On success the source joins the clip pool.** The finished dir is promoted, intact,
from `library/<id>/` to `clips/<id>/` — the same shape every other clip has, so
ingested footage, pasted-in uploads and quick-action results are one list rather than
three. The originals come along: `master.mp4` is the camera file itself, and the
`.LRF` sidecar sits beside it, no longer in `input/`. Promotion is done by the stage as its last step, so a source cannot
end up ingested but unpromoted, and it is idempotent.

Because a source is promoted, `/api/ingest/sources/:id` and the artifact endpoints above
still resolve it by id — that is what the "kept moments, speech and stage history" link
on a clip page opens. Nothing in `library/` is a finished source any more; it holds the
app's own state (`.edits`, `.posters`, `.stickies`, `.subtitles`, `trash`).

**On failure the pair is quarantined.** A failed ingest moves the `.MP4` and `.LRF`
into `quarantine/<file stem>/` and writes `failure.json` there with the stage's own
words, the exit code, and when it happened. Each item is self-contained: what it was,
why it stopped, and what to retry. `POST .../retry` moves the pair back into `input/`
and starts the ingest again.

`render` and `reconcile` are not exposed: rendering belongs to a project, and reconcile
auto-ingests everything, which would take the choice away from the operator.

## Clips

**The pool**: one list holding every clip, whatever put it there. A pasted-in upload, a
finished ingest and a quick-action result are all the same thing — a dir named by a uuid
holding `master.<ext>` and a `source.json` recording where it came from. That is what
lets `:clip` be one identifier across every endpoint below. Uploading creates nothing
else - no sticky, no project - and quick actions run against a single clip with no
project involved.

| Method | Path | Does |
|---|---|---|
| GET | `/api/library/clips` | List the pool, plus footage waiting in the ingestion drop. `offset`, `limit`, `q`, `filter=edited\|original` |
| POST | `/api/library/clips` | Upload videos straight into the pool (`videos[]`, `timestamps`) |
| GET | `/api/library/clips/:clip` | One clip's metadata |
| DELETE | `/api/library/clips/:clip` | Discard a clip |
| GET | `/api/library/clips/:clip/content` | Stream the media |
| GET | `/api/library/clips/:clip/poster` | Cached first-frame JPEG for grid thumbnails |
| GET | `/api/library/clips/:clip/content/download` | Same bytes as an attachment |
| PUT | `/api/library/clips/:clip/rotation` | Turn the clip in place; `{ degrees }` absolute (0/90/180/270) |
| GET | `/api/library/clips/:clip/edits` | Quick actions run against this clip |
| POST | `/api/library/clips/:clip/edits` | Run one quick action; 202 with a job |
| GET | `/api/library/clips/:clip/edits/:id` | Poll one action |
| POST | `/api/library/clips/:clip/subtitles` | Transcribe one clip to a sidecar `.srt`; `{ force }` re-runs |
| POST | `/api/library/clips/subtitles/backfill` | Transcribe every clip with no transcript yet |
| GET | `/api/settings` | Library-wide switches |
| PUT | `/api/settings` | Patch `autoSubtitleClips`, `subtitleLanguage` |

Footage waiting in the ingestion drop (or staged in `input/`) is listed with
`dropped: true`, and `copying: true` while it is still landing. It has no uuid yet, so
its `name` is the file stem. Metadata, `content`, `content/download` and `poster` work on
it; everything else answers 404 until `POST /api/ingest/runs` has ingested it. The stem
still resolves afterwards, to the clip in the pool. A dropped file whose clip is already
in the pool is not listed again.

Rotation is the one clip operation that is **not** a new clip. A quarter turn
rewrites the display matrix (`ffmpeg -display_rotation`, `-c copy`), which every
player, ffmpeg and melt honour, so it costs no quality, takes a remux rather
than an encode, and undoes by turning back. It is applied to the clip's media
**and its `proxy.mp4`** together, so the ingest view scrubs what the render will
draw. `degrees` is where the clip should end up, not how far to turn.

Clip subtitles are a **sidecar**, not a new clip — the `subtitles` quick action
burns them into a copy, this writes `master.srt` inside the clip dir. Every
upload is transcribed unless `autoSubtitleClips` is off, one clip at a time.
`subtitles` in a clip's metadata is `ready`, `silent` (whisper ran and heard
nothing — recorded, so it is not retried), `queued`, `running` or `none`.

Posters are also served for project inputs and sticky videos, so every list in the UI can
use stills instead of `<video>`:

| Method | Path | Does |
|---|---|---|
| GET | `/api/projects/:name/public/:file/poster` | First frame of a project input |
| GET | `/api/projects/:name/proxies` | Each source and its preview proxy: `state` none, queued, running (`progress` 0..1), ready or failed. `version` changes with the source, so a copy kept on a device can be checked |
| POST | `/api/projects/:name/proxies` | Make the missing proxies, one at a time (202) |
| DELETE | `/api/projects/:name/proxies/queue` | Stop making them; finished ones stay |
| GET | `/api/projects/:name/proxies/:file` | Play a source's proxy (540p H.264). The render never reads it |
| GET | `/api/library/:sticky/videos/:filename/poster` | First frame of a sticky video |

They are cached under `library/.posters/` keyed by source path and invalidated by mtime;
a cold poster costs about a second, a warm one is a static file. Audio-only files have no
frame and answer 404.

Clips live in `clips/<uuid>/`. `name` in a clip's metadata is that uuid — the
identifier every endpoint takes — and `originalName` is the file it arrived as, which
is what the UI labels the tile with. `saveName` is the two combined for saving or
sharing: the original name with the extension the media actually has, since an
`extract-audio` output inherits the source's name but not its container. A quick
action's result is a new clip dir of its own, with `source.json` recording
`origin: "action"`, the action, the clip it derived from and the chain so far; that is
what `edited`, `chain` and `derivedFrom` report. Edit jobs are journalled to
`library/.edits/<id>.json`, so results survive a restart.

`POST .../edits` takes `{ action, params }`:

| Action | Params | Does |
|---|---|---|
| `center` | - | Collapse stereo to centred mono audio (video stream-copied) |
| `drop-channel` | `channel`: `left`, `right` | Silence one side, leaving the other where it is |
| `crop` | `aspect`: `9:16`, `1:1`, `16:9` | Centre crop to the largest rectangle of that ratio |
| `trim` | `start`, `end` (seconds) | Keyframe-accurate cut, stream-copied |
| `mute` | - | Drop the audio track |
| `extract-audio` | - | Write the audio as MP3 |
| `subtitles` | `language` (optional) | Transcribe with whisper and burn the SRT in |

`subtitles` shells out to three tools in sequence: ffmpeg extracts a 16kHz mono WAV,
`generate-subtitles.darwin.py` transcribes it with whisper, and **melt** burns the
resulting SRT into the picture. Burn-in uses melt rather than ffmpeg's `subtitles`
filter because that filter requires libass, which a stock Homebrew ffmpeg is not built
with; melt is already a hard dependency of the render pipeline.

Bad params answer 400, a missing clip 404, and a second edit on a clip that is
already running answers 409. A clip with an edit in flight reports `busy: true`.

**Actions stack.** An output is an ordinary clip in the pool, so running an action
against it composes: `drop-channel` then `center` on the result gives a clip whose
`derivedFrom` is the first output and whose `chain` is `["drop-channel", "center"]`.
Each step is kept, so any intermediate can be downloaded or thrown away on its own,
and `source.json` records the whole chain rather than encoding it in a file name.

## Device gallery

**Only on the phone's own server.** ave can run in userland on the Android phone
(`src/server/scripts/start-server.sh`, Termux), and then it can read the camera folder directly,
so footage reaches a project without going through the photo picker. That server is a
**file source and nothing else**:

- **Read-only.** It lists a folder and streams a file. No import, no pool, no ingest, no
  whisper, no melt. Nothing is moved and nothing is deleted — deleting from the camera
  roll is not an action ave has.
- **The work stays on the Mac.** A gallery clip becomes a pool clip because the *PWA*
  reads the bytes from `localhost` and uploads them to the active ave server, which is the
  ordinary upload path. The phone never owns a project. (This is also why the device
  routes are not reachable through the active-server base URL: they are a second server.)
- **One folder, by configuration.** `AVE_DEVICE_GALLERY` is a comma-separated list of
  dirs; unset, it tries `~/storage/dcim/DJI`, `~/storage/shared/DCIM/DJI`,
  `/storage/emulated/0/DCIM/DJI` and `/sdcard/DCIM/DJI` and keeps the ones that exist. The
  camera's folder only — the gallery at large is screen recordings and every other app's
  video.
- **Loopback only.** Every route but `GET /api/device` answers 403 unless the request came
  from the same device (`127.0.0.1` / `::1`), whatever `HOST` the server was started with.
  The one client allowed to read a phone's camera folder is a browser on that phone.
- **Not clips.** A gallery entry has an opaque `id`, not a uuid. It becomes an ordinary
  pool clip on upload, which is why no other route had to learn about the gallery.

| Method | Path | Does |
|---|---|---|
| GET | `/api/device` | `{ onDevice, available, local, roots }` — the UI's gate for the On device tab |
| GET | `/api/device/clips` | List the gallery, newest first. `offset`, `limit`, `q`; `deleted=1` lists the soft-deleted ones instead |
| GET | `/api/device/clips/:id/poster` | Cached first-frame JPEG, as for a pool clip |
| GET | `/api/device/clips/:id/content` | Stream the file (byte ranges, so it previews and seeks) |
| DELETE | `/api/device/clips/:id` | Soft delete: hide the clip from the list. The file stays on the phone; the ledger is `~/.ave/device-deleted.json` (`AVE_DEVICE_DELETED_FILE`) |
| POST | `/api/device/clips/:id/restore` | Undo the soft delete |

`onDevice` is `available && local`: the server can see a gallery *and* this client may read
it. The UI shows nothing device-shaped when it is false, so a Mac server, an unreachable
`localhost` and an older server (which 404s the route) all behave the same.

Ids are base64url absolute paths, re-validated against the configured roots on every
request, so an id cannot name a file outside them.

Env on the phone: `AVE_MEDIA` and `AVE_PROJECTS_DIR` point inside `~/storage/downloads`
(shared storage, visible to a file manager, survives a reinstall) rather than Termux's
private dir. The UI finds the device server at `http://localhost:3000`, or at
`localStorage['ave.deviceUrl']` for another port.

## Library (stickies)

| Method | Path | Does |
|---|---|---|
| GET | `/api/library` | List stickies |
| POST | `/api/library` | Upload files into a new sticky |
| GET | `/api/library/inbox` | The clip pool in the shape the filing sheets read |
| GET | `/api/library/inbox/:clip` | Serve one of those clips' media |
| POST | `/api/library/inbox-to-sticky` | Move clips out of the pool into a sticky |

## Planned

`GET /api/projects/:name/mlt-preview` (parse `config.mlt` to
`{ in_seconds, out_seconds, subtitles }`) and `GET /api/projects/:name/source-video`, for
an in-browser clip-window preview that needs no render. Requires a new
`ave/lib/mlt-parser.js`.

## CLI

```
src/project-tasks/bin/project-tasks project   <project-path> --template <template-path>
src/project-tasks/bin/project-tasks subtitles <project-path> [--language <lang>] [video...]
```

- `subtitles` takes files of the project's `public/`, all of its videos when none is named.

## Project layout

```
projects/<name>/
  public/
    <base>.MP4
    <base>.wav                extracted audio
    <base>.srtPath            word-level JSON transcript
    <base>.subtitle.srt       standard SRT, used by the melt subtitle filter
    <base>.segments.json
  segments.json               root, consumed by generate-mlt.js
  ave.json                    the project's state: settings, inputOrder, clips,
                              textOverlays, audioClips, edits, renders
                              (older config.json/editor.json/clips.json and
                              .ave/edit-<epoch>.json are folded in on first
                              read and parked under .ave/legacy/)
  config.mlt
  out/render-<id>.mp4
  logs/
```

Related: [[pipeline]], [[architecture]], [[e2e-tests]]
