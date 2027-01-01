# genai-editor

A local GenAI agent that edits an AVE project. You give it a project and a
request in plain language ("make a tight 45 second cafe-run edit, open with a
title card"); it can read project files, clips, transcripts, and the clip library
through tools, then propose or write an edit. It cuts the project's own sources
— and, when the request asks for footage from outside the project, the whole clip
library as well, so an ask can draw on clips that were never imported into it.

With `--vision` it also **looks at the footage first**: frames are pulled from
each source, the model indexes what is on screen and when, and the cut is planned
against those timestamps — so "the part where they put the gloves on" is a second
the model actually saw, not an inference from a filename.

The model layer uses the official **OpenAI SDK**, so it works with any
OpenAI-compatible endpoint: local MLX (`mlx-lm.server`), Ollama
(`/v1/chat/completions`), LM Studio, vLLM, or the real OpenAI API. Chats are
persisted per project in a local **MongoDB** container.

### Hosted models

A model server counts as local only when its address is visibly yours:
loopback, a private or Tailscale address, a name with no dot (a container or
Kubernetes service), or a `.local`, `.internal` or `.svc` name. Name any other
server of yours in `AVE_LOCAL_MODEL_HOSTS`. Everything else is hosted, as are
Ollama's `-cloud` models and the opencode backend.

A hosted model is sent the timeline's subtitles (what the editor's `.srt` export
holds), fixed instructions and your request. It gets no frames, file names,
sources, durations or library. So it can answer from the subtitles and cut or
reorder the timeline, and it needs clips with subtitles on the timeline. Layers,
text and music stay where they were on a change; a new edit leaves layers and
text out. Looking at footage, `--chat`, model-planned reels, choosing a clip's
account and clip categories need a local model.

## Jobs

| Job | Command | Writes |
|---|---|---|
| Agent chat turn (planned, tool-based, MongoDB history) | `bin/genai-editor <project> "<ask>" --chat` | chat log in MongoDB |
| Cut the working timeline | `bin/genai-editor <project> "<ask>"` | `editor.json` via `PUT /editor` |
| Make a whole saved edit | `bin/genai-editor <project> "<ask>" --save-edit` | a new entry under "Edits" |
| Make one from the footage | `bin/genai-editor <project> "<ask>" --save-edit --vision` | a new entry under "Edits" |

### Agent mode

With `--chat` (or `POST /agent/chat`) every request is first broken into
subtasks with a time estimate. The user picks which subtasks to run (`1`,
`1, 3`, `all`, or `skip`), and the agent executes them with tool calling.
Estimates are based on a quick benchmark of the currently configured model, so
they reflect the actual local model speed.

The saved edit is the interesting one. It is a complete editor document —
`clips`, `textOverlays`, `showSubtitles`, `subtitlePos`, `selectedLut`,
`defaultFont`, a `name`, and the `prompt` it was made from — saved as
`.ave/edit-<epoch>.json`, which is exactly what the project detail page lists
under **Edits** (`GET /ave-edits`). The prompt is carried with the edit so it
survives reloads and re-saves, and the project page and editor both show it.

## Visuals from a transcript

```bash
bin/genai-editor <project> --visuals                          # first transcribed source, first 60 s
bin/genai-editor <project> --visuals "only the numbers" --source ride.mp4 --max-seconds 30
bin/genai-editor <project> --visuals --plan                   # scenes only, no render
```

The source needs subtitles. The model follows `skills/hyperframes/SKILL.md` and
picks scenes (title, keyword, list, stat) by transcript line; `visuals.js` draws
them, [HyperFrames](https://github.com/heygen-com/hyperframes) renders them and
ffmpeg lays them over the footage. Everything lands in the project's
`.ave/visuals/<source>/`: `scenes.json`, `composition/`, `overlay.mov`
(see-through) and `preview.mp4`. Nothing is added to the edit.

The first render downloads HyperFrames (through `npx`) and a headless Chrome.
It needs Node 22.19+ and ffmpeg.

## The method is a skill

The editing approach is the `video-editing` skill — `affaan-m/ecc@video-editing`,
Layer 2: transcribe, find the dead sections (pauses, tangents, repeated takes),
plan structure, emit an edit decision list. The value is compression, not
generation:

> stop asking it to create the whole video and start using it to compress,
> structure, and augment real footage.

The service encodes that as the system prompt. It was fetched without installing
it with `npx skills use affaan-m/ecc@video-editing`, so nothing is added to the
workspace.

## What it can and cannot change

The model decides **cut points and short on-screen text**, and in vision mode
also which grade to apply. Sources, audio and font come from the project and go
back untouched — except a library clip it names, which is copied in (see below).
Everything the model returns is validated:

- a clip's `source` must be one of the project's real video files or a library
  clip name,
- `inTime` / `outTime` must be finite numbers with `outTime > inTime`,
- both are clamped into `[0, duration]` (duration from `ffprobe`),
- clip lengths are re-timed onto the song's beats when the project has a music
  bed (or the request asks for it), and capped by `--max-seconds` in every case,
- per-clip labels are trimmed to 60 chars and become on-screen overlays, kept
  alongside the model's own title cards (a label on a card is dropped, not stacked),
- overlay text is trimmed, capped at 4 overlays / 60 chars, and clamped to the
  total cut length (overlays sit on the assembled timeline, not a source),
- the chosen LUT must be one of the curated `basics/` grades; anything else falls
  back to `basics/cinematic.cube`,

so a hallucinated filename, an out-of-range time or a zero-length clip is
dropped, not written.

## The clip library

A project ask is scoped to the project's own clips. The library is offered
**only when the request asks for footage from outside the project** — naming the
library, or asking for b-roll / other / more clips — so a normal cut never pays
the context of the whole pool's filenames, and a request for outside footage is
not quietly answered with what happened to be imported. `--library` and
`--no-library` force either way; `GENAI_LIBRARY=1` / `GENAI_LIBRARY=0` do it for
the whole machine.

The home page's **Generate a project** panel is the other case: it always asks
for the whole library, because the project it is building has no footage of its
own.

When the library is in play, the planner is offered every clip in ave's pool —
the `clips/<uuid>/master.<ext>` dirs shown on the home page — each under the
name it arrived under, with its duration and its transcript when it has one.
That is what lets an ask like "open on the sunset drone shot" cut footage that
was never imported into the project. A project with no sources at all can be
edited this way too.

A name always resolves to exactly one file: library clips already in the project
are left out (the project's copy wins), and a clip whose name another clip already
claimed is skipped, so the model can never name something ambiguous.

When an edit names a library clip, its media is **copied** into the project's
`public/` dir under that name before the edit is written, and the clip in the
edit is pointed at the copy. The library keeps its own footage, so re-running an
ask or discarding an edit never consumes a clip. A plan (`--plan`) writes nothing
and copies nothing. Because the same name is already in `public/` afterwards, a
second ask sees it as a project source and does not copy it again.

Only the clip's `master.srt` is read as text: the transcribe action writes it
against the clip's own media, so its times are the clip's times. The ingest
artifacts (`transcript.*.json`) are on the original, uncut timeline, which no
longer lines up with the trimmed `master.mp4`, so they are deliberately not used.

Vision mode (`--vision`) plans against a scene index of the project's own
footage, so the library is left out of it: offering clips the vision pass never
looked at would invite timestamps that were never seen. Use the transcript
planner to draw on the library.

`GENAI_LIBRARY_MAX` bounds how many clips the model is shown (default 200, newest
first).

## Seeing the footage

`--vision` swaps the transcript-driven planner for one that has looked at the
frames. `mlx_lm.server` is text-only, so on the MLX setup run
`src/server/scripts/vision-server.sh` in its place: it serves text and frames on 8080 from the
same weights, in about half the time Ollama takes on the same batch of frames. To
keep `mlx_lm.server` for text, run it on another port with `AVE_VISION_PORT=8081` and
set `AVE_VISION_BASE_URL=http://localhost:8081` (and `AVE_VISION_MODEL` if that
server names the model differently).

1. **Extract** — `ffmpeg` pulls a still every 4 s from each source (448 px wide —
   enough to recognise a scene, not enough to blow up the context), each with an
   input seek so the timestamps are exact. The stills are centre-cropped to the
   project's clip ratio first, so the model judges the shot that survives the
   render, not the whole source frame.
2. **Index** — the stills go to the vision model in batches of 12 with their
   timestamps, and it returns one line per frame: a short description and a tag
   (`gloves`, `ride`, `coffee`, `food`, `scenery`, `people`, `other`).
3. **Plan** — the index is handed to the planner as text. It picks, for each beat
   in the request, the source and second where the index shows it, cuts there
   with about a second of lead-in, and chooses a grade.

The index is cached in the project's `.ave/scene-index.json` and reused until the
sources, model, interval or clip ratio change, so a re-plan is seconds rather
than minutes. `GENAI_INDEX=refresh` forces a re-index.

### Long runs

The project page runs an edit as a job (`/api/projects/:name/genai-jobs`): a
detached CLI process journalled under `.ave/genai-jobs/`, polled by the page. A
closed page, a sleeping phone or a server restart does not stop it, and the page
picks it up again when it next loads.

The vision pass saves `.ave/scene-index.partial.json` after every batch, so a run
that fails and is asked again repeats only the batch it was on. The planner is one
model call and cannot resume partway; it is streamed instead, so
`GENAI_TIMEOUT_MS` limits silence rather than the length of the reply.

## Framing

A project's clip ratio is a real setting (`ave.json` → `aspectRatio`, editable on
the project page — 9:16, 4:5, 1:1, 4:3, 16:9). The output canvas is always
vertical 9:16; the clips play inside a band of the project's ratio, centred in
that canvas. At render time each source is centre-cropped to the band's ratio
before it is scaled in, so footage shot at a different ratio fills the band
instead of being stretched (the two 16:9 sources native to `cafe run` are cropped
to the project's 4:3).

The planner is told the framing and the vision stills are read through it, so a
requested "dusk cafe" beat is cut on the second the index shows it, with the
subject inside the crop — not on the edges the viewer will never see.

## Text on every clip

Every clip a story edit proposes carries a short `label` — one or two words the
viewer reads while that clip plays. These become the edit's `textOverlays`,
derived deterministically in code: one card spanning each clip on the assembled
timeline, so every clip gets its text and none of the model's own timeline math
can misplace a card.

The model's own `textOverlays` are kept, not overwritten by the labels: when the
request asks for a title screen, the model writes it there (wording of its own
choosing) and it survives as the opening card. A label that would sit on a card
is dropped rather than stacked on it, so a title and the per-clip labels never
collide. `GENAI_TITLE`/`GENAI_HANDLE` still lay on a fixed operator title card
for a story edit, alongside whatever the model wrote.

## Cutting to the song

When the project has a music bed, the edit is scored to it, so the cuts are laid
on that song's beats. The same happens when the request asks for it — say "cut on
the beat", "to the music", "to the song", or "in time with the track". Without a
bed and without that ask, the model's lengths stand.

The song is read, not assumed: beats.js detects the tempo from the track's onset
envelope and takes the phase that lines the beats up with its hits, then returns
the beat times. Each cut boundary is moved onto the nearest beat of the track, so
the cuts follow the song rather than a fixed grid. The model still decides what
each shot shows and roughly how long it holds — a shot of a few seconds lands on
a beat a few seconds in — so shots of different lengths stay different instead of
all being rounded to one common length. A clip never extends past its source:
when a beat would overrun, it takes the nearest earlier beat.

Detection is a plain onset/autocorrelation pass over ffmpeg-decoded PCM, so it
can be off by an octave on some tracks; that still lands cuts on a beat of the
song, just coarser or finer. With no track to read but a beat request to honour,
the cuts fall back to a plain grid at `GENAI_BPM` (default 120); `GENAI_BPM` sets
that fallback tempo and nothing else.

Music is expected to already be in the project's `public/` directory (that is
where the renderer reads `audioClips` from); point `GENAI_MUSIC_FILE` at a track
and it is copied in. Nothing is downloaded — the machine has no music library, so
the field is left empty rather than filled with someone's narration. The bed sits
at `GENAI_MUSIC_VOLUME` (default `0.25`), low enough to sit under the footage;
raise it when the track leads the edit.

## Layout

```
src/genai-editor/
  bin/genai-editor   one-shot CLI, no server
  server.js          HTTP front: editing routes + /agent/chat + /agent/sessions
  agent.js           OpenAI SDK agent loop with tool calling
  tools.js           tool schemas and handlers (projects, clips, edits, ...)
  db.js              MongoDB chat persistence
  genai-editor.js    core: prompts, method, validate; editProject + createSavedEdit
  library.js         the clip pool as candidate footage: catalogue, copy-in
  scenes.js          vision pass: index what the footage shows, and when
  frames.js          pull stills out of a source with ffmpeg
  backend.js         model layer via the OpenAI SDK (MLX / Ollama / OpenAI)
  opencode.js        legacy OpenCode backend (GENAI_BACKEND=opencode)
  http.js            HTTP helper for the legacy opencode backend
  ave.js             the only place that writes
  projects.js        reads project files + ffprobe durations
```

## Running it

Reads project files directly; writes through the ave API so the server stays the
one that validates and derives `clips.json`.

Start MongoDB first:

```bash
cd automated-video-editing
docker compose up -d mongo
```

Then:

```bash
cd automated-video-editing/src/genai-editor

# CLI — agent chat turn: plan, choose, then execute
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "what clips are in this project?" --chat
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "1" --chat
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "make a 30 second saved edit with a title card" --chat
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "all" --chat

# CLI — cut the timeline
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "cut a 45s version" --plan
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "cut a 45s version"

# CLI — make a saved edit under "Edits"
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run \
  "tight edit, open with a title card" --save-edit --plan
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run \
  "tight edit, open with a title card" --save-edit

# CLI — a 10 second Reel (hard length cap)
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run \
  "10 second Instagram Reel, hook in the first second, burn subtitles on" --save-edit --max-seconds 10

# CLI — look at the footage, tell a story, grade it
bin/genai-editor 2026-10-11-explorewithsahu-cafe-run \
  "Tell a story: putting on gloves, then the ride, then coffee. 10 second Instagram Reel." \
  --save-edit --vision --max-seconds 10

# HTTP
node server.js                 # http://127.0.0.1:3010
curl -s localhost:3010/health
curl -s localhost:3010/create-edit -H 'content-type: application/json' \
  -d '{"project":"2026-10-11-explorewithsahu-cafe-run","instruction":"10 second Instagram Reel","maxSeconds":10}'
curl -s localhost:3010/create-edit -H 'content-type: application/json' \
  -d '{"project":"2026-10-11-explorewithsahu-cafe-run","instruction":"tell a story: gloves, ride, coffee","vision":true,"maxSeconds":10}'

# HTTP agent — returns a plan first; user replies with chosen subtask numbers
curl -s localhost:3010/agent/chat -H 'content-type: application/json' \
  -d '{"project":"2026-10-11-explorewithsahu-cafe-run","instruction":"list my clips and suggest a 20 second hook"}'
curl -s localhost:3010/agent/chat -H 'content-type: application/json' \
  -d '{"project":"2026-10-11-explorewithsahu-cafe-run","instruction":"all"}'
curl -s 'localhost:3010/agent/sessions?project=2026-10-11-explorewithsahu-cafe-run'
```

`--plan` / `POST /plan` never writes; it returns the edit it would apply.
`--max-seconds` / `maxSeconds` cap the assembled cut — the model can propose
whatever, and the result is trimmed to fit. `GENAI_MAX_SECONDS` sets the same cap
for every run.

## Model backend

`GENAI_BACKEND` picks which OpenAI-compatible endpoint the OpenAI SDK talks to:

| `GENAI_BACKEND` | Endpoint | Default URL |
|---|---|---|
| `ollama` | Ollama's OpenAI-compatible path | `OLLAMA_BASE_URL/v1` |
| `mlx` | Local MLX server | `MLX_BASE_URL` |
| `openai` | OpenAI API | `https://api.openai.com/v1` |

`AVE_OPENAI_COMPATIBLE_API_BASE_URL` overrides everything, so you can point the
service at any vLLM, LM Studio, or custom server without touching `GENAI_BACKEND`.

Examples:

```bash
# Local MLX server
GENAI_BACKEND=mlx GENAI_MODEL=Qwen3.8-27B-Q4_K_M \
  bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "10 second Reel" --plan

# Ollama
GENAI_BACKEND=ollama GENAI_MODEL=qwen3.8:27b-mlx \
  bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "10 second Reel" --plan

# OpenAI
GENAI_BACKEND=openai OPENAI_API_KEY=sk-... GENAI_MODEL=gpt-4o \
  bin/genai-editor 2026-10-11-explorewithsahu-cafe-run "10 second Reel" --plan
```

Local servers that do not require an API key still need a non-empty string for
the SDK; the service sends `not-needed` unless you set `OPENAI_API_KEY` or
`GENAI_API_KEY`.

### Legacy OpenCode backend

`GENAI_BACKEND=opencode` keeps the previous path through a running OpenCode
server. It does not support tool calling or vision, so the agent/chat mode and
`--vision` fall back to the OpenAI SDK backends.

Three things are worth knowing about the `opencode` backend. It calls
`POST /api/experimental/generate`, which takes one prompt string and returns
assistant text, so there is no schema-constrained decoding — the JSON schema goes
into the prompt and the reply is parsed, with one repair attempt. There is no
image input, so `--vision` cannot use it. And it reads the address and password of
the server's background service from the registration file the CLI writes, so
that server has to be running (`opencode serve`).

## Environment

| Var | Default | Notes |
|---|---|---|
| `GENAI_MODEL` | `qwen3.8:27b-mlx` | Model id for the active backend |
| `GENAI_BACKEND` | `ollama` | `ollama`, `mlx`, `openai`, or legacy `opencode` |
| `OPENAI_API_KEY` | `not-needed` | Required by the SDK; use a real key for OpenAI |
| `GENAI_API_KEY` | `not-needed` | Fallback API key if `OPENAI_API_KEY` is unset |
| `AVE_OPENAI_COMPATIBLE_API_BASE_URL` | unset | Overrides every backend's base URL |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | |
| `MLX_BASE_URL` | `http://localhost:8080` | |
| `AVE_VISION_BASE_URL` | unset | a separate server for requests carrying frames, when the main one is text-only |
| `AVE_VISION_MODEL` | the active model | model id on that server |
| `GENAI_TIMEOUT_MS` | `1800000` (30 min) | how long the model may stay silent before a call fails; a reply still arriving never times out |
| `OPENCODE_BASE_URL` | from `service.json` | the OpenCode server, when not the registered background one |
| `OPENCODE_PASSWORD` | from `service.json` | overrides the password the server's registration file holds |
| `MONGODB_URL` | `mongodb://localhost:27017/ave` | Chat persistence |
| `GENAI_THINK` | off | `1` re-enables the model's reasoning pass |
| `GENAI_MAX_SECONDS` | unset | cap the cut length (e.g. `10` for a Reel) |
| `GENAI_INDEX` | unset | `refresh` re-runs the vision pass instead of the cache |
| `GENAI_LIBRARY` | per ask | `0` never offers the library, `1` always offers it |
| `GENAI_LIBRARY_MAX` | `200` | most library clips shown to the model |
| `GENAI_BPM` | detected | tempo to fall back to when the song's beats cannot be detected |
| `GENAI_MUSIC_FILE` | unset | a track to copy into the project and lay under the edit |
| `GENAI_MUSIC_VOLUME` | `0.25` | music bed level; raise it when the track leads the edit |
| `AVE_BASE_URL` | `http://localhost:3000` | the ave server |
| `AVE_WRITE` | `api` | `file` writes in place, for when ave is down |
| `AVE_PROJECTS_DIR` | `../../projects` | |
| `PORT` / `HOST` | `3010` / `127.0.0.1` | HTTP front only |

## Syncing a screencast with a camera recording

Use the sync tools when a project has both a screen recording and a talking-head
source:

- `compute_sync_offset` returns the start-time offset between two sources, using
  `creation_time` metadata or the timestamps embedded in original filenames.
- `overlay_plan` builds a picture-in-picture plan from that offset and reports
  whether the recordings overlap.

For a polished 16:9 YouTube cut, use this three-track layout:

- `track: 0` — talking-head camera for the whole edit (carries audio + subtitles).
- `track: 1` — full-screen screencast overlay (e.g.
  `{ x: 0, y: 0, width: 100, height: 100 }`) during moments when the screen has
  something to show. It hides the track-0 camera visually while its audio keeps
  playing.
- `track: 2` — small muted talking-head overlay (e.g.
  `{ x: 72, y: 68, width: 25, height: 25 }`) during the same moments, so the
  speaker stays visible.

When the screen is empty, use no overlays so the track-0 camera fills the frame.

## Cleaning dialogue

The editor can cut silences and repeated takes automatically:

- `detect_silences` returns long gaps in the subtitle transcript.
- `detect_repeated_speech` finds duplicate/false-start phrases.
- `analyse_transcript` returns both in one call.
- `check_cuts` reads every main-track cut of the timeline (or a saved edit) as
  text with its context, and flags cuts that clip a word, start or end
  mid-sentence, or keep a false start. Every edit the model proposes is also
  tidied by `sentences.js` before it is saved: whole words, sentence-end runs
  on, false starts dropped, and layers moved to stay in sync.

Ask for a "clean dialogue" edit and the agent will call these tools before
building the cut.

## Source filenames

The original upload filename is now preserved in `__ingestion/<uuid>/source.json`
(as `originalName`) and in `ave.json`'s `sourceNames` map. The agent sees this
via `get_source_meta` and uses it for timestamp-based sync and for referring to
clips the way the operator named them.

## Notes

- An edit is a document, not a file. Loading one from the project page and
  hitting Render (or `POST /api/projects/:name/render`) produces the video.
- Short-form length: the sweet spot for a Reel is roughly 7–15 s (highest
  completion), with the hook inside the first ~3 s — so `--max-seconds 10` is a
  sensible default for a Reel. The cap trims the cut deterministically, so the
  result is the requested length even if the model overshoots.
- A saved edit is a fresh proposal each time. The model runs at temperature 0.2,
  so two runs on the same request give two different (both valid) cuts. Nothing
  is overwritten; each save is a new entry. The current timeline is deliberately
  not shown to the model for a whole edit: feeding it back makes the model echo
  it, so every request would return the same cut. Only the incremental clips mode
  sees the current timeline.
- Reasoning is off by default: for structured JSON output a thinking pass only
  adds minutes, not quality. `GENAI_THINK=1` if you want it back.
- The LUT library has ~305 entries. Vision mode offers only the nine everyday
  `basics/` grades as an edit-wide grade, because a model picking blind between
  three hundred film stocks is guessing. Without `--vision` an edit keeps whatever
  LUT the project already selects.
- Vision mode can also give a single clip its own `filters`, which the renderer
  applies to just that cut. Only two filter types exist — `lut` (grade this clip)
  and `crop` (reframe it: `aspectRatio` plus an optional `stretch`) — because the
  renderer has to translate each one, so the vocabulary is closed. Anything the
  model invents is dropped in `normalize`. See `docs/functional/timeline-editor/clip-filters.md`.
- Transcripts are read from the `.srt` sidecars ave already writes next to each
  source. With none, the model works from durations alone; the prompt tells it to
  spread across several sources rather than take one whole.
- One edit is a single model call: 25–40 s for `cafe run` on this machine
  (M3 Max, `qwen3.8:27b-mlx`). Vision mode costs minutes, not seconds — about
  5 min to index `cafe run` (47 frames across 5 sources), then 15–45 s per plan
  once the index is cached.
