# GenAI edits can draw on the whole clip library

Status: done (2026-10-17)

## The ask

"expand the genai to get more clips from the entire library"

Scoped by the operator to: the genai planner draws candidate footage from the
whole clip pool, not only from what has already been imported into the project;
and a library clip an edit picks is copied into the project, never moved.

## Before

`services/genai-editor` planned only against the project's own sources
(`listSources(project)` = videos in `<project>/public/`). To use a clip from the
pool the operator had to import it into the project first, and that import moves
the media out of the pool.

## After

Both planners that do not use the vision pass (`proposeEdit` for the working
timeline, `proposeSavedEdit` for a saved edit) are given the whole pool as extra
candidate footage.

### The catalogue

`library.js` lists every `clips/<uuid>/master.<ext>` from the same helpers the UI
uses (`listClipDirs`, `masterOf`, `readSourceMeta`, `saveNameFor`), newest first,
and turns each into one line for the model:

    - sunset-drone.mp4 (12s)
      transcript: ...        (only when master.srt exists)

Decisions:

- **Name, not uuid.** A clip is offered under the name it arrived under, because
  that is the only content signal the model has for most of the pool. The uuid is
  not shown; nothing is keyed off the name outside this module.
- **Video only.** `masterOf` also returns audio clips; an mp3 cannot be cut into
  an edit, so it is not offered.
- **Collisions collapse to the newest.** Two clips in the pool share a name
  (`DJI_20260513181223_0013_D.MP4`). A name the model uses must resolve to exactly
  one file, so a later clip claiming a name already offered is skipped. The pool
  therefore offers 67 of 68 clips today.
- **Already in the project means not offered.** Names in `<project>/public/` are
  excluded, so a name can never mean two different files. After a copy-in, the
  same name is a project source and is not offered again.
- **Only `master.srt` as text.** It is written by the transcribe action against
  the clip's own media, so its times are the clip's times. The ingest artifacts
  (`transcript.*.json`) sit on the original, uncut timeline, which no longer lines
  up with the trimmed `master.mp4`, so they are deliberately not used. Today only
  one clip carries `master.srt`, so the catalogue is mostly name plus duration.
- **Bounded.** `GENAI_LIBRARY_MAX` (default 200) caps the list so a library that
  grows to thousands cannot blow the model's context.

### The copy-in

`bringInLibraryClips(project, clips, byName)` runs only where the edit is
actually written:

- one copy per library clip however many times it is cut, under a name free in
  `public/` (suffixed `-2`, `-3`, ... on a clash), plus the SRT sidecar when there
  is one;
- the clip in the edit is pointed at the copy, so the render finds it;
- the name is appended to `ave.json` `inputOrder`, so the project lists it like a
  manual import (the renderer discovers files by listing `public/`, so this is
  ordering only);
- the pool keeps its own footage.

A plan (`--plan`, or `--save-edit --plan`) writes and copies nothing; the returned
clips still name the library clips.

### Prompts

`CLIPS_SYSTEM` and `EDIT_SYSTEM` now say a `source` may be a project file or a
library clip name, and that the project's own sources come first: reach for the
library when they do not hold enough to fill the edit, or when the request asks
for other footage. The user message gains a "Library clips" section after the
project's own source block, and the section is empty when the library is off, so
that run reads exactly as it did before.

### Vision mode stays out

`proposeStoryEdit` plans against a scene index of the project's own footage.
Offering clips the vision pass never looked at would invite timestamps that were
never seen, so it calls `gather(project, { library: false })`. Use the transcript
planner to draw on the pool. Indexing the pool for vision is a separate, heavier
piece.

### Empty projects

`gather` used to throw when a project had no sources. It now needs sources or a
library, so a fresh project can be filled entirely from the pool.

## Files

- `services/genai-editor/library.js` (new): `listLibraryClips`, `libraryBlock`,
  `copyIntoProject`, `bringInLibraryClips`.
- `services/genai-editor/genai-editor.js`: library in `gather`, the new
  `renderable` merge (project sources plus library names and durations, for
  `normalize`), prompt rules and the library block, copy-in in `editProject` and
  `createSavedEdit`, `library: false` in `proposeStoryEdit`.
- `services/genai-editor/README.md`: intro, validation bullet, new "The clip
  library" section, layout, environment table.

No server or UI change: the route runs the CLI with the library on by default,
and `AVE_MEDIA` is the same knob the stages use.

## Scope, and the landing generator

Added after the operator's next request: the project's own GenAI box should be
scoped to the project's clips, and there should be a library-wide generator on
the landing page. Scoped by the operator to: *project scoped unless the user
prompt asks it to be library scoped*, and the landing generator is deliberately
"generic, eventually" - for now it just gets to see all possible clips.

### Scope

`libraryAskedFor(instruction)` decides whether a request reaches outside the
project. It matches the library by name and, more loosely, b-roll / other /
additional / more / any footage, because that is how a request for outside
footage is actually phrased. Deliberately narrow: a bare "footage" or "clip"
would match nearly every ask.

The scope is applied before `gather`, so an out-of-scope run never pays the
context of the pool at all - the request reaches the model reading exactly as it
did before the library existed. Three ways to override:

- `--library` / `--no-library` on the CLI,
- `library: true|false` in the request body of `POST /api/projects/:name/genai`,
- `GENAI_LIBRARY=1` / `0` for every run on a machine.

Vision mode ignores all three; it stays on the project's own footage.

### The landing generator

`ui/src/lib/GeneratePanel.svelte` sits on the home page under the ingest panel.
One prompt box and an optional project name (defaulted from the prompt's first
five words); pressing the button creates the project, asks the model for a whole
edit with `library: true`, and opens the project.

Two client calls rather than a new server endpoint: `POST /api/projects` runs the
project stage, and its `runStage` creates the project dir synchronously, so the
project is guaranteed to exist by the time the genai call arrives. The template
copy runs asynchronously and cannot clobber the result - templates carry no
`ave.json` and no `public/`, so nothing the generator writes is touched. If the
model run fails after the project was created, the error carries a link to it
rather than leaving an unnamed project behind.

No vision option here: the project has no footage to look at.

## Verification

Run against a throwaway media root and project (`AVE_MEDIA`, `AVE_PROJECTS_DIR`),
so the real pool was never written to.

- Catalogue: newest first, duplicate name collapsed to the newest, audio clip
  excluded, project source excluded, real durations, SRT parsed to text.
- Copy-in: one copy for a clip cut twice, unusable names left alone, `public/`
  and `inputOrder` updated.
- End to end with the local model (`qwen3.8:27b-mlx`), project with one source
  and a pool of three: the ask "open on the sunset drone shot" returned
  `sunset-drone.mp4` as clip 0, and the file was copied into `public/` and
  appended to `inputOrder`. The edit saved under "Edits".
- Plan mode on an empty project picked a library clip and copied nothing.
- `GENAI_LIBRARY=0` offered no pool clips.
- `node --check` clean; real pool still 68 clips, no stray projects.

Scope (same throwaway root, an empty project, and a deliberately bogus model so
nothing writes - the point is which path `gather` takes):

- plain ask, no flag -> `no source videos ... add footage, or ask for footage from
  the clip library`: the pool is off,
- "use the whole library to make a montage", no flag -> reaches the model, so the
  pool was offered,
- `--library` on a plain ask -> pool offered; `--no-library` on a library ask ->
  pool refused,
- `GENAI_LIBRARY=1` / `0` override in both directions.
- `libraryAskedFor` unit-checked against eight phrasings.
- Real-model plan on an existing project with `--no-library`: cut only that
  project's own sources. Same project, ask naming the library, no flag: cut pool
  clips.

The landing flow, end to end through HTTP against the running server: `POST
/api/projects` created `2026-10-17-genaitest-*` (template copied in
asynchronously, `ave.json` not touched by it), then `POST /:name/genai` with
`library: true` saved a "Quick Ride Highlights" edit naming a pool clip, which was
copied into `public/` with its `.srt` and appended to `inputOrder`. Test project
removed afterwards; the pool was 68 clips before and after.

`svelte-check` holds at its 57-error baseline (none in `GeneratePanel.svelte`,
`api.ts`, or the landing page); `node --check` clean on the route and the CLI.

## The dev server restarted mid-request

The landing generator failed once with `Unexpected end of JSON input`. Ollama was
not the cause: the app's dev server runs under `npx nodemon server/index.js` with
no ignore list, so nodemon watched the whole app dir. A genai run writes
`projects/<name>/ave.json`, nodemon saw a watched `.json` change, and restarted
the server in the middle of the request. The browser's `fetch` then resolved with
an empty body, and `r.json()` threw that message. The same restart killed the
project stage that copies the template, so a clip copy-in landed in a project with
no `public/` dir and died with a bare `ENOENT`.

Three fixes:

- `nodemon.json` watches only `server` and `distributed/api`. Writes under
  `projects/` and `distributed/media/` no longer restart the API. Needs a nodemon
  restart to take effect.
- `library.js`'s `copyIntoProject` creates `public/` before copying, instead of
  assuming the template stage has run.
- `ui/src/lib/api.ts` reads the response body as text, so an empty or non-JSON
  body says so rather than leaking `JSON.parse`'s message.

## A second model backend

Ollama is not the only thing that can answer a plan. `backend.js` picks between
`ollama.js` and a new `opencode.js` on `GENAI_BACKEND`, and `http.js` holds the
one transport both share. `opencode.js` calls
`POST /api/experimental/generate` with `{prompt, model}`, authenticated with Basic
auth built from the address and password in the OpenCode background service's
registration file (`~/.local/state/opencode/service.json`), overridable with
`OPENCODE_BASE_URL` / `OPENCODE_PASSWORD`.

Two consequences fall out of that route's shape: it has no schema-constrained
decoding, so the JSON schema is part of the prompt and the reply is parsed (with a
brace-balanced extractor and one repair attempt), and it takes no images, so the
vision pass refuses it with a clear message. The model is named `provider/model`,
the way the OpenCode CLI names it.

Verified against the local server with the local model
(`GENAI_MODEL=ollama/qwen3.8:27b-mlx`, so nothing was spent): a direct `chat()`
returned parsed JSON, three `--plan` runs all returned usable clips, and a full
`--save-edit` on a throwaway root listed the pool, chose four clips, copied them
with their `.srt` sidecars, updated `inputOrder`, and saved a 10 s edit. The
extractor was unit-checked on fenced, prose-wrapped, repeated, truncated and
brace-in-string replies. The default backend was re-run afterwards to confirm the
`http.js` extraction changed nothing.

## Limits

- Most of the pool is unlabelled long footage (`DJI_2026....MP4`, 40 min), so the
  model often has only a name and a length to choose from. A pool vision index
  would help and is not built.
- Building the catalogue ffprobes each offered clip (about 2 s for the 68-clip
  pool), once per run, since each server-driven run is a fresh process.
- Ingested clips have `master.mp4` already trimmed to their kept moments, so their
  whisper timings are not reused; only `master.srt` is trusted.
- A repeated ask on the same project accumulates copies (the second ask sees the
  first copy as a project source). Same as repeated manual imports.

Related: [[README]], [[backlog]]
