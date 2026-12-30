# AI edits

What the AI agent does for an operator, what each entry point means, and where it
stops. Everything here is read from `src/genai-editor`, `src/server/routes/genai.js`,
`src/server/routes/chats.js` and the two Svelte pages that call them. Where the code and
the older docs disagree, this file follows the code and says so.

The agent runs against a local model by default (Ollama, or an MLX/OpenAI-compatible
server; see `docs/functional/ai-editing/genai.md` for the backend table). Every job is a fresh CLI process
(`src/genai-editor/bin/genai-editor`), so there is no service to restart and no
state between runs apart from what is written into the project.

## What it can do

### Answer a question about the project

The first thing a request meets is `readIntent` (`enhance.js`). It classifies the
message as `question`, `change` or `create`. A question is answered from the project's
own facts and nothing is planned, applied or saved. The facts are assembled by
`projectContext`: the project frame, every source with its duration, whether its name
marks it as camera log footage (D-Log M, S-Log, Samsung Log) and what subtitles it has
(the file, the cue count and the span they cover), the current timeline's clip count,
whether subtitles are burned into it, its edit-wide LUT and its per-clip LUTs, and the
LUT ids worth offering. The subtitle state is stated whether or not the transcript text
itself is included, because the question path excludes the text: without it the agent
answered "I don't see any subtitles" for a project that had 277 cues.

The intent prompt also carries how ave grades footage, so "why does the
cinematic LUT look flat?" can be answered correctly for log footage.

The same call also returns `needsFootage`, which decides whether the planner reads
frames. It is true when the cut has to be chosen by what is on screen - a subject or
object ("the parts where the dog appears"), the scenery, the light, composition or
motion - and false when the transcript, the timings or the metadata already decide it:
speech, silences, repeated takes, length, order, text, subtitles, music, beats and
LUTs. A question is always false, because it is answered from the context above rather
than by looking. Measured against the live 27B model, "a reel of the parts where the
dog appears" reads as create + footage, "the spongy brakes and chain rattle bits using
the subtitles" as create without, and "what reels can this project make?" as a
question.

`vision` passed into `runRequest` still wins, so `--vision` and `--no-vision` are
explicit overrides; left out, the intent read decides. This replaced the project
page's "Look at the footage first" checkbox, which asked the operator to predict
something the request already says, and which did nothing at all on a change.

Plain no-edit wording short-circuits the model: `forbidsEdit` matches phrases like
"no editor change", "don't touch the timeline", "no changes" and "just explain", and
the request is treated as a question whatever the model would have said. The regexes
are deliberately narrow, so "don't change the music, make it shorter" is still an
edit.

### Storyboard the request before cutting it

Unless storyboarding is off (`--no-enhance`, `GENAI_ENHANCE=0`), the request goes
through `storyboardRequest` before any cut is planned. One model call turns it into
scenes in playback order, each with a source, the moment it shows, how long it holds,
a LUT or none, a one-line label and how it joins the next scene, plus the frame-wide
decisions: `onScreenText` (text, which scene, height as a percentage from the top),
`labelTop`, `cropRatio`, `music` (`none`/`bed`/`leads`), `cutToBeats`, `subtitles`,
`targetSeconds` and a list of `assumptions` for every gap the request left.

`checkStoryboard` holds that to the project: scenes on real source filenames only,
LUTs from the offered ids only (anything else becomes "as shot" and is recorded as an
assumption), text heights clamped, and any scene carrying text given a readable hold
of at least 1.5 s plus a quarter second per word past five. The storyboard is then
written out as a plain-sentence brief (`briefFrom`) and that brief, not the raw
request, is what the planner reads.

The storyboard is saved with the edit as `storyboard`, the brief as `enhancedPrompt`
and the original request as `prompt`. No screen shows the storyboard or its
assumptions yet (backlog 7.1), and there is no approval step between storyboard and
saved edit (backlog 7.2).

### Cut a whole edit from the transcripts

`proposeSavedEdit` is the main path. It returns a complete editor document: `clips`,
`textOverlays`, `audioClips`, `showSubtitles`, `subtitlePos`, `selectedLut`,
`defaultFont`, a `name` and the `prompt`. The model is given every source with its
duration, its transcript as timed phrases, and the long pauses in each; it returns
cut points, per-clip labels, at most four text overlays, an optional `labelTop` and
an optional `musicVolume`.

The current timeline is deliberately not shown to the model for a whole edit: feeding
it back makes the model echo it, so at temperature 0.2 every request would return the
same cut. Only the incremental clips mode (`proposeEdit`) sees the current clips.

Each run is a fresh proposal and a new entry under Edits. Nothing is overwritten.

### Cut a whole edit from the footage

`proposeStoryEdit` swaps the transcript planner for one that has looked at frames.
See "Transcript-driven vs vision-driven" below.

### Change the edit that is open

`editProject` runs `proposeEdit` and writes only the `clips` array back to the working
timeline through `PUT /editor`, preserving everything else the editor persists
(overlays, audio, LUT, font). In the editor chat this lands as an unsaved change: the
timeline updates, the chat says "Not saved yet", and a Save button appears in the
message.

### Clean up dialogue

Three transcript passes, all without a model:

- `detectSilences` returns the gaps between subtitle cues longer than a threshold
  (default 0.5 s). This is the SRT's gaps, not audio silence.
- `detectRepeatedSpeech` groups cues into phrases at 0.6 s pauses and flags a later
  phrase that shares at least 85% of its words with an earlier one, which catches
  retakes and false starts.
- `analyseTranscript` returns both in one call.

Separately, `sentences.js` tidies what the model returned whether or not it was asked
to. `tidyCuts` puts every main-track edge on a whole word, carries a clip's end on to
the end of its sentence when that is within 5 s, gives the first and last word a little breath (0.08 s before, 0.25 s after, never into a neighbouring word, because the transcript's word ends run early and a cut on one clips the last sound), drops a run of five or more words
said again within 15 s, and moves the layers timed against the main track so they stay
in sync. A clip whose end faces a close cut from the same source (within 6 s) only
snaps to whole words, because running on to the sentence end there would pull the
cut-out stumble back in.

One caveat the README does not mention: in `proposeSavedEdit` the tidy pass runs only
when the edit is *not* being scored to music. With a music bed present, or a beat
request in the instruction, `retimeToBeats` runs instead and `tidy` is skipped.
`proposeStoryEdit` never tidies.

`checkCuts` reads every main-track cut back as text with the six words either side
and flags cuts that clip a word, start or end mid-sentence, drop a word that starts
before the cut, or keep a false start. A deliberate join is reported as a join rather
than flagged. This is a read-only report for the agent or a human.

### Lay a screencast over a camera recording

`computeSyncOffset` works out how far ahead one source starts relative to another from
embedded `creation_time`, a timestamp in the original filename, or file birth time as a
coarse fallback. Filename timestamps are preferred, because phone metadata is often
UTC. When the preferred readings leave the two recordings with no overlap at all, it
tries the other readings, including `creation_time` read as the *end* of a recording
(some cameras stamp on close), and takes the pair that overlaps most.

`overlayPlan` turns that offset into an overlap interval with a note, or says plainly
that there is no overlap and the screencast should be used as B-roll.

The layout the prompts ask for is three tracks: camera on track 0 for the whole edit
so audio and subtitles stay continuous, a full-screen screencast on track 1 during the
moments the screen matters, and a small muted camera overlay on track 2 so the speaker
stays visible. No overlays when the screen is empty.

### Draw on footage the project does not have

A project ask is scoped to the project's own clips. The whole clip library is offered
only when the request asks for footage from outside the project, matched by
`LIBRARY_ASK_RE` on words like "library", "b-roll", "stock footage" and "other/more
clips". `--library` / `--no-library` force it either way, `GENAI_LIBRARY=1`/`0` does it
for the machine, and `GENAI_LIBRARY_MAX` (default 200, newest first) bounds how many
clips the model is shown.

A library name always resolves to exactly one file: clips already in the project are
excluded, and a name another clip already claimed is skipped. When an edit names a
library clip, the media is copied into the project's `public/` directory, with its
`master.srt` alongside, and the clip is pointed at the copy. The library keeps its own
footage, so re-running or discarding never consumes a clip. A plan (`--plan`) copies
nothing.

Vision mode leaves the library out, because offering clips the vision pass never looked
at would invite timestamps that were never seen.

### Pull the music off a reference reel

`fetch_reference` downloads a reel or video with yt-dlp, extracts its music into the
project's `public/` directory as an `audioClips` filename, and returns the music's
duration, bpm, beat times and the beat where it hits hardest. The reel itself is kept
under `.ave/references/` for study, not as an input. This tool is available to the
agent and is not covered by the service README.

### Cut to the song

When the project has a music bed, or the request asks for it ("cut on the beat", "to
the music", "to the song", and the other words in `BEAT_WORDS`), the cut boundaries are
moved onto the song's own beats. `beats.js` decodes the track to mono PCM with ffmpeg,
builds an onset envelope, takes the tempo from its autocorrelation (preferring the
shortest strong lag so a fast track is not reported as half tempo), picks the phase
that piles the beats on the hits, and nudges each beat onto the nearest local peak.

`retimeToBeats` then moves each cut's end to the nearest beat after the previous cut,
so shots of different lengths stay different rather than being rounded to one common
length. A clip never runs past its source. Detection is a plain onset pass and can be
out by an octave on some tracks, which still lands cuts on a beat of the song, just
coarser or finer. With a beat request and no track to read, the cuts fall back to a
plain grid at `GENAI_BPM` (default 120).

The music bed itself is placed, not chosen: `locateMusic` takes `GENAI_MUSIC_FILE` if
set (and copies it in), else the project's `backgroundMusic`, else the first plausible
track in `public/`. The search is deliberately narrow (it skips `.wav` and
`audio.mp3`) so a reel is never scored with a source video's extracted narration.
The bed sits at `GENAI_MUSIC_VOLUME` (default 0.25), lifted to 1 when the storyboard
says the music leads. A cut asked for to the beats is also capped by the song's length,
so the last cuts never play out in silence.

Known gap: beat snapping moves a clip's end but keeps the next clip's `inTime`, so it
can reuse footage (backlog 7.4).

### Put words on screen

Three sources of on-screen text, in order of authority:

1. With the storyboard on (the default), `holdToStoryboard` *replaces* the edit's
   `textOverlays` outright. Scene n's text and label sit over the nth planned clip (the
   last clip when the planner made fewer), at the heights the storyboard gave. A label
   gives way only to a card in the same place at the same time (within 8% of frame
   height). The planner decides only where the cuts fall. `holdToStoryboard` also
   fixes the edit's name, `showSubtitles`, the music level when the music leads, and
   puts the storyboard's crop ratio on every clip.
2. Without the storyboard, the model's own `textOverlays` are kept (at most 4, each
   trimmed to 60 characters and clamped to the assembled length) and the per-clip
   labels fill the rest: `labelOverlays` builds one card spanning each clip, derived in
   code so the model's timeline arithmetic cannot misplace a card, and `mergeOverlays`
   drops a label that would sit on a card rather than stacking it.
3. In vision mode only, `GENAI_TITLE` and `GENAI_HANDLE` lay a fixed operator title
   card over the opening clip, in `Bowlby One` and `Space Mono`, alongside whatever the
   model wrote.

### Grade and reframe individual clips

`normalizeClipFilters` is the closed vocabulary the renderer can translate: `lut`,
`crop` (one of 9:16, 4:5, 1:1, 4:3, 16:9, with an optional `stretch`), `transition`
(`fade`/`crossfade` with a duration), `animation` (`zoom-in`, `zoom-out`, `pan-left`,
`pan-right`) and `overlay` (another source in a corner, rect or circle). Anything else
the model invents is dropped. See `docs/functional/timeline-editor/clip-filters.md` for what the render does with
each.

The README's claim that the model chooses a grade only in vision mode is not what the
code does: the whole-edit prompt offers per-clip `lut` filters too, and
`normalizeClipFilters` accepts them on every path. What is true is that only vision
mode sets an *edit-wide* `selectedLut`, chosen from the nine everyday `basics/` grades,
because a model picking blind between about 305 film-stock emulations is guessing.
Either way, a clip that carries its own LUT means no edit-wide grade is written
(`gradesItself`), so grades never stack.

### Keep the result renderable

Everything the model returns is validated before anything is written. `normalize` keeps
a clip only if its `source` is one of the project's real files or an offered library
name, both times are finite with at least 0.1 s between them, and both sit inside
`[0, duration]` (duration from ffprobe). A hallucinated filename, an out-of-range time
or a zero-length clip is dropped, not written. Layer layouts are clamped to sane
percentages. `capDuration` then holds the assembled cut under `--max-seconds` /
`GENAI_MAX_SECONDS` deterministically: whole clips while they fit, trim the one that
overruns, drop the rest, so "a 10 second reel" is 10 seconds or less whatever the model
returned.

## The entry points

| Entry point | Call | What it runs | What it writes |
|---|---|---|---|
| Editor chat ("Ask the editor" drawer) | `POST /api/projects/:name/genai` with `{mode:"auto"}` -> CLI `--auto` | `runRequest`: intent, then answer / change / create | a change is written to the working timeline (`ave.json`, unsaved as an edit); a create saves a new edit; an answer writes nothing |
| Project page GenAI chat | `POST /api/projects/:name/chats` (and `/chats/:id/messages`) -> CLI `--auto` | `runRequest` as a detached background job the chat owns: intent, then answer / change / create | per the intent, as in the editor chat; the conversation itself is kept in MongoDB (`projectChats`) |
| Home page chat | `POST /api/chats` -> CLI `--save-edit --library` | creates the project, then `createSavedEdit` over the whole library | a new project with one saved edit |
| CLI | `bin/genai-editor <project> "<ask>" [flags]` | all of the above, plus `--chat` | per flag; `--plan` writes nothing |

### What answer, change and create mean to the operator

`runRequest` routes one message three ways and the reply's `kind` says which.

**answer** (`kind: "answer"`, `answered: true`). The chat shows the answer and nothing
on the timeline moves. The project page shows the answer in place of a saved-edit
message and offers no link.

**change** (`kind: "change"`). The timeline open in the editor is replaced by the new
clips and the chat reports the new duration, the clip count and the change in clip
count, then says "Not saved yet: save to keep it in <name>, or Undo" with a Save
button. Autosave has written the working timeline to `ave.json`, but nothing has been
saved as an edit, so Undo is a real option.

**create** (`kind: "create"`). A new edit is saved under Edits, the edit open in the
editor is left exactly as it was, and the chat offers a "Load edit" button. Loading it
asks first when the open edit has unsaved changes. On the project page the equivalent
message is "Saved <name>" with an "Open the new edit" link.

When unsure between change and create, the intent prompt is told to choose change.

### The project page chat versus the editor chat

The project page chat reads what was asked, like the editor chat does: a question is
answered, a change writes the working timeline and a create saves a new edit. It runs
the work as a detached job journalled under `.ave/genai-jobs/` and polled
every 3 s. The conversation is a document in MongoDB rather than page state, so the
messages and the run they asked for are still there after a reload, and the chat the
page opens is simply the project's most recent one. A second edit asked for while one
is running is answered in the chat rather than queued, and a message typed mid-run is
always kept: only *starting another edit* is refused. The outcome of a run is written
into the chat as the agent's own message the first time the chat is read after it
settles, so a page that was closed for the whole run still shows what came back. A closed page, a sleeping phone or a server restart does not stop it, and the page
picks the job up again when it next loads. It shows the CLI's progress lines, has a
Stop button, and offers Continue on a failed run, which re-runs the same instruction
and skips the vision batches already finished. Its Stop does kill the server-side run,
unlike the editor chat's. It carries three preset prompts (YouTube polish, clean
dialogue, sync screen + camera) on an empty chat. There is no vision checkbox: the
intent read decides whether frames are worth reading (see below).

The difference is no longer what they do but how they run it. The editor chat holds one
HTTP request open for the whole run, so it suits short requests only. Its Stop button aborts the browser's request, which ends the chat
message, but it does not kill the server-side CLI process, and that run can still write
the timeline afterwards (backlog 7.6). Its "Local model" badge on the project page is
hard-coded text rather than read from the backend (backlog 7.5), though the editor
chat's own header does show the real backend, base URL and model from
`GET /api/projects/:name/genai`.

### The tool-calling agent is CLI-only

The full tool list below is reached through `--chat` or the service's own HTTP front
(`POST /agent/chat` on port 3010), not from either ave UI. In that mode every request
is first broken into numbered subtasks with time estimates, the operator replies with
the numbers to run (`1`, `1, 3`, `all`, `skip`), and the agent executes the chosen ones
with tool calling, at most ten tool steps per subtask, summarising the result in plain
language. Estimates come from a live benchmark call against the configured model, so
they track the actual local model's speed. Chat history and the pending plan live in
MongoDB (`docker compose up -d mongo`).

Note that `planner.js` only tells the planning model about eleven of the tools, so a
plan rarely proposes the cleaning, sync, `check_cuts`,
`get_source_meta` or `fetch_reference` tools even though the executing agent can call
them.

## The tools

From `src/genai-editor/tools.js`, in the order they are declared.

| Tool | What it is for |
|---|---|
| `list_projects` | Name every ave project on disk. |
| `get_project` | One project's sources, durations, original upload names, aspect ratio, current clips and overlays, and transcripts (8000 characters per source). |
| `list_clips` | Just the video files in a project's `public/`, with durations. |
| `list_library_clips` | Footage in the clip library that is not in this project, with durations and transcripts; default 50. |
| `list_subtitles` | Which sources have subtitles, with each one's cue count and the span it covers. `none` (never transcribed) and `empty` (transcribed, nobody spoke) are different answers. |
| `get_subtitles` | One source's subtitles as SRT, or every source's. |
| `search_transcripts` | Find a phrase across the project's transcripts and return up to ten matching lines per source. |
| `get_source_meta` | The original upload filename and ingestion metadata for one source, for timestamp sync and for talking about a clip the way the operator named it. |
| `compute_sync_offset` | How far ahead one source starts relative to another, from metadata or filename timestamps. |
| `overlay_plan` | Turn that offset into a picture-in-picture plan, with the overlap interval or a note that there is none. |
| `detect_silences` | Gaps between subtitle cues longer than a threshold (default 0.5 s). |
| `detect_repeated_speech` | Repeated phrases and false starts in one source's transcript. |
| `analyse_transcript` | Both of the above for one source in a single call. |
| `check_cuts` | Read every main-track cut of the timeline, or of a saved edit, as text with its context, and flag the ones that clip a word, start or end mid-sentence, or keep a false start. |
| `get_scene_index` | Build or load the vision scene index for a project. Slow the first time, cached after. |
| `propose_edit` | Propose cut points for the working timeline and write nothing. |
| `propose_saved_edit` | Propose a complete saved edit (clips, overlays, name) and save nothing. |
| `propose_story_edit` | Propose a complete saved edit after looking at the frames. Slower, grounded in what was on screen. |
| `edit_timeline` | Apply a proposed cut to the working timeline. `apply=false` returns a preview instead. |
| `create_saved_edit` | Create and save a complete edit under Edits, optionally with the vision pass. |
| `fetch_reference` | Download a reference reel with yt-dlp, extract its music into `public/`, and return the music's duration, bpm, beat times and hardest-hitting beat. |

## Transcript-driven vs vision-driven planning

### Transcript-driven (the default)

**Needs** an `.srt` sidecar beside each source (`<base>.subtitle.srt` or
`<base>.srt`), which ave's subtitle stage writes. Transcripts reach the prompt as
timed phrases, not one line per word: `phrases` groups words at sentence boundaries
(end punctuation, or a 0.5 s pause) and splits again past 10 s, so a 23-minute talking
head becomes about 172 phrases and 18.7k characters instead of thousands of lines.
`GENAI_TRANSCRIPT_BUDGET` (default 24000 characters per source) caps it, and the cut
point is marked in the prompt so a partial transcript is never mistaken for the whole
recording.

**Good at** everything that lives in the words: finding the through-line, dropping
pauses, tangents and repeated takes, cutting on sentence boundaries, and reordering
spoken material into a structure. This is the `video-editing` skill's Layer 2 approach,
and the value is compression rather than generation.

**Limits.** With no transcript the model works from durations alone, and the prompt
pushes it to spread across several sources rather than take one whole, but it is
guessing about content. It cannot tell you what is in a shot. Nothing in the current
code turns a source into speech-run timings, and there is no transcript *state* per
source, so a source with no speech is indistinguishable from one never transcribed
(backlog 7.9).

**Long recordings** are planned in parts. Past `GENAI_WINDOW_TRIGGER` characters of
phrase lines across all transcripts (default 10000), `planInWindows` splits each
source's phrases into parts of about `GENAI_WINDOW_CHARS` characters (default 6000, a
few minutes of speech; a tail under 30% of a budget joins the part before it) and asks
the model, per part, only which spans to keep. The last three kept lines carry into the
next part so a take repeated across a boundary is still dropped. The parts are joined
in order and the usual tidy pass runs on the result.

Two things to know about windowed plans: the parts plan the spoken main track only, so
a request to sync a screencast places no screencast layer (backlog 7.8; the editor's
Sync layers tool is the manual path), and the per-part prompt returns bare spans, so
the title, labels and on-screen text come from the storyboard rather than the planner.

### Vision-driven (`--vision`)

**Needs** a vision-capable endpoint. `mlx_lm.server` is text-only, so the MLX setup
runs `src/server/scripts/vision-server.sh` in its place, or keeps the text server on another port
and points `AVE_VISION_BASE_URL` (and `AVE_VISION_MODEL`) at the vision one. The
legacy `opencode` backend has no image input and cannot do this at all.

**How it works.** `extractFrames` pulls one still every `interval` seconds with a
separate ffmpeg input seek per frame, so timestamps are exact, scaled to 448 px wide
and centre-cropped to the project's clip ratio first, so the model judges the shot that
survives the render. The stills go to the vision model in batches of 12 with their
timestamps, and it returns one line per frame: a short description and exactly one tag
from `gloves, ride, coffee, food, scenery, people, other`. The planner then reads that
index as text, picks for each beat in the request the source and second where the index
shows it, cuts there with about a second of lead-in, and chooses a grade from the nine
`basics/` LUTs.

**Good at** requests that name what should be on screen. "The part where they put the
gloves on" becomes a second the model actually saw rather than an inference from a
filename.

**Limits, and they matter.**

- **Coverage.** The defaults are `interval = 4` and `max = 40` frames per source, and
  `extractFrames` samples from t=0 forward, so the index covers only the first
  160 seconds of each source. Anything later in a long recording is invisible to the
  vision planner, and its timestamps can only come from the transcript block that is
  also in the prompt.
- **Vocabulary.** The seven tags are hard-coded and plainly fitted to the cafe-run
  project. Anything outside them lands in `other`, so a request phrased around
  something the tag list does not cover is leaning entirely on the free-text `desc`.
- **Cost.** The README measures about 5 minutes to index the cafe-run project (47
  frames across 5 sources) on an M3 Max, then 15 to 45 s per plan once the index is
  cached. The index is cached in `.ave/scene-index.json` and reused until the sources,
  model, sampling interval or clip ratio change; `GENAI_INDEX=refresh` forces a
  re-index. A failed run is resumable because every finished batch is written to
  `.ave/scene-index.partial.json`, but the planner is one model call and cannot resume
  partway, so it is streamed and `GENAI_TIMEOUT_MS` limits silence rather than the
  length of the reply.
- **No library.** Vision mode plans against the project's own footage only.
- **No tidy pass.** `proposeStoryEdit` does not run `tidyCuts`, so a vision-planned cut
  can sit mid-word or mid-sentence where a transcript-planned one would not.

## What it cannot do yet

**Edit by discrete action.** Every tool is a whole-edit operation. There is no split,
trim, single text add/edit/remove, seek or render as a tool the agent can call, so
"shorten the third clip by a second" is answered by re-planning the whole timeline.
The editor MCP entry point referenced for this (`./scripts/editor-mcp`) does not exist
(backlog 7.7).

**Write a saved edit from the editor chat's change path.** A `change` writes the
working timeline. The chat's Stop aborts the browser request but not the server-side
run, which can then overwrite the timeline after the operator thinks they stopped it
(backlog 7.6).

**Queue work.** One model serves every job, and nothing queues them. Two runs on one
MLX server slow each other badly and there is no busy signal (backlog 7.3). The project
page does refuse a second *job* for the same project with a 409, but that is per
project, not per machine.

**Show its reasoning.** The storyboard, the enhanced prompt and the assumptions are all
saved with the edit, and no screen displays any of them (backlog 7.1). There is no
approval gate between the storyboard and the saved edit either, so a 6 to 10 minute
local run commits to its own reading of the request (backlog 7.2).

**Cut a reel from speech alone.** The agent can read transcripts and find SRT gaps, but
nothing turns a source into speech-run timings it can assemble, nothing lets it
transcribe a source that has none, and a transcript that comes back empty is
indistinguishable from one that was never made. An ask for "only the cuts where I am
talking" can therefore come back as a reel of silence picked at random rather than as
no edit and an explanation (backlog 7.9).

**Keep the screencast layer on a long recording.** See the windowed-planning limit
above (backlog 7.8).

**Choose music.** Nothing is downloaded and nothing is generated. The bed must already
be in `public/`, or be named by `GENAI_MUSIC_FILE`, or be pulled off a reference reel
with `fetch_reference`.

**Reuse-safe beat snapping.** `retimeToBeats` can reuse footage across a cut
(backlog 7.4).

**Pick from the whole LUT library.** Only the nine `basics/` grades are offered as an
edit-wide grade, plus the conversion LUTs for any log profile the storyboard detected.
The other ~295 film-stock emulations are not offered to a model at all.

**Hold a conversation in the editor.** The project page chat is kept on the server
(MongoDB: `projectChats`, `chatMessages`, `chatJobs`), but the editor chat's messages
still live in the page's state and are gone on reload. The `chats` collection belongs
to the `--chat` agent mode, which neither UI uses. And a project chat is a record of what was asked, not context the
model reads: each run is still planned from the one instruction that started it, so
"make that shorter" does not refer back to the edit before it.

**Work without a model.** Every path needs a reachable backend. The intent read falls
back to treating the request as a change when the model errors (unless the wording
forbids an edit, in which case the error is raised), and storyboarding falls back to the
request as written when the model returns no usable scene, so neither of those blocks
an edit outright. But the planner call itself has no fallback: no model means no edit.

## Where to look next

- `docs/functional/ai-editing/genai.md` for the request flow in brief, the local model limits and the full
  environment table.
- `docs/functional/timeline-editor/editor.md` for what the timeline itself does with the clips, layers, text and
  subtitles an edit contains.
- `docs/functional/timeline-editor/clip-filters.md` for how the renderer applies a per-clip LUT or crop.
- `src/genai-editor/README.md` for the service's own account, including the
  running instructions, the backend table and the measured timings.
- `docs/backlog.md` Epic 7 for the known gaps, with their numbers as cited above.

Related: [[genai]], [[editor]], [[feature-map]], [[backlog]]
