# Ready-to-post reels from long DJI rides

Goal: one long ride clip (minutes to tens of minutes, 5-16 GB) in, one or more
9:16 reels out, saved as edits the owner can still open, rendered by melt.
Plus: every account carries a description of what it posts, and the planner
reads it.

## 1. Account description

- Stored with the account in `.ave.json` (`cache.accounts[] = {account, description}`),
  the file accounts already live in. `server/lib/accounts.js` owns the reads and
  writes (moved out of the route) so the genai service can read it too.
  `AVE_ACCOUNTS_FILE` points it elsewhere for tests.
- `PATCH /api/accounts/:account {description}`. A rescan keeps descriptions.
- UI: the account switcher shows the active account's description with an edit
  form; when it is empty a small inline banner under the header asks for it
  (dismissable per account, not a modal). Settings has the same editor.
- Prompts: the account is the `<account>` part of the project name. Its
  description is one "Account:" line in the edit planner's user message, the
  story planner's, the intent/storyboard context, and the reel planner's.

## 2. Clip type, decided before transcription

Ingest used to run whisper over the whole file. On ride footage that is
minutes of decoding wind, and the base model writes "(engine revving)" for 40
minutes (clip 01a1486f-7cc3: 2437 s of 2500 s "kept").

New order inside `ingest.sh` (and the new `index` stage for clips ingested
before this): proxy, audio, peaks, then

1. `vad.json`: silero VAD over `audio.16k.wav` (`whisper-vad-speech-segments`,
   ~5 s for 40 min). Speech seconds, runs.
2. `motion.json`: keyframe-only scene score over the proxy (~10 s for 40 min,
   1 value/s on DJI's 1 s GOP). Visual change per second.
3. `clip-type.json` (`classify.py`), rules:
   - speech ratio = VAD speech seconds / duration
   - `talking` if ratio >= 0.40, or ratio >= 0.25 with a static camera
     (median motion < 0.03)
   - `ride` if ratio < 0.12, or the speech verdict says `neither` and
     ratio < 0.25, or a DJI file longer than 5 min with ratio < 0.18
   - `mixed` otherwise
   - transcription plan: talking -> `full`; mixed -> `speech-only`;
     ride -> `speech-only` when VAD found >= 3 s of speech, else `none`
   - reasons are written out as sentences and logged
4. transcript per plan. `speech-only` cuts the VAD runs (merged, padded) into
   one short wav, transcribes that, maps the times back, and drops bracketed
   annotations. `none` writes an empty transcript with `scope: none`.
5. `segments.json` unchanged.
6. `highlights.json` (`highlights.py`): per-second score from motion, audio
   energy (peaks.json) and speech; candidate moments: speech runs (with words)
   and motion peaks, cut points snapped to the strongest visual change near
   each boundary (cut on action). Ranked, spread across the ride.

Visible: the ingest view shows type, plan and reasons; the stage log prints
them; `GET /api/ingest/sources/:id` carries `clipType`.

## 3. Reel assembly

Reels are made automatically after ingest (section 4), or on request from the
clip's ingest view (`POST /api/library/clips/:clip/reels`, which also
regenerates). Both go through the background queue in `server/lib/reel-jobs.js`;
`GET /api/library/clips/:clip/reels` lists a clip's jobs. Steps, each logged with
timings:

1. index: run the `index` stage if `clip-type.json`/`highlights.json` are
   missing (old clips).
2. project `<date>-<account>-reels-<clip8>` (reused per clip+account), aspect
   9:16, the request (candidates, motion, proxy path) in `.ave/reel-request.json`.
   The master is NOT put in the project: the melt render bakes every framed
   source whole (`framedSource`), and a 9:16 bake of a 25 min 4K ride is tens
   of GB (found the hard way: 500 MB/min, killed).
3. plan: the genai CLI `--reels` mode, run as a normal genai job so it is
   journalled like the others. One text call: the account description plus
   ranked candidates (time, length, motion, loudness, words, vision tag) ->
   reels as ordered candidate ids, name, title. Saved as normal `ave.edits`. Vision tags come from one batch
   of frames at the top candidates, through the existing scenes.js labeller.
   Model unreachable or bad JSON -> deterministic pick (top score, spread,
   chronological), and the edit says so.
4. fit: `server/lib/reels.js` (pure, unit tested) trims/extends to the target
   length, keeps cuts on action, subtitles on only when a reel has speech.
5. excerpts: each reel's cuts (plus 2 s handles, merged when they touch) are
   stream-copied out of the master from the keyframe before them (DJI: 1 s
   GOP), no re-encode, each with its slice of the transcript as
   `<excerpt>.subtitle.srt`; the edit is re-pointed at them.
6. render: no longer part of a run (2026-12-03). A run ends with the reels
   saved as edits; the owner renders the ones they want from the Ready reels
   panel (Render / Render all), a `rerender` job with `restyle: false` that
   renders each edit as saved through the editor's render route.

## 4. Automatic reels after ingest, and keeping them out of the way

Trigger. A scan every 10 s (and at start-up) finds clips that have
`clip-type.json` and `highlights.json` and no `reels.json` journal: freshly
ingested by the new ingest, or indexed by hand. Clips ingested before clip
types have no `clip-type.json`, so switching this on never queues the back
catalogue. The scan does not touch ingest: ingest finishes as before and the
reel job starts behind it. It also catches ingests run by `reconcile` or the
CLI, which never pass through the API.

Whose clip. Footage is global, so the account is: `account` in the clip's
`source.json` if set, else an account pinned in Settings ("New footage is
for"), else the only account. Otherwise GenAI picks (backlog 7.18): an
`account` step after `index` runs `genai-editor --pick-account`, which looks at
a few frames and what was said and weighs them against every account's handle
and description, "none" included. An automatic job then follows the picked
account's switches (undescribed, switched off or none -> skipped with the
reason). No model -> the only described account, else the job fails asking.

Switches (`library/settings.json`, `routes/settings.js`; `AVE_SETTINGS_FILE`
for tests):
- `autoReels` (global, default on) and `autoReelsAccounts[account]`
  (override, set next to the description in Settings). With no override an
  account gets automatic reels only when it has a description. No description
  -> no automatic reels; the empty-description ask says describing it turns
  them on. A clip the rules leave out gets a `skipped` record with the reason.
- `reelsPaused`: the queue waits until resumed; it is a setting, so it
  survives a restart.
- `reelCount` (2), `reelLength` (short 15-30 s | medium 30-60 s | precise), `reelSeconds` (30, precise only), `reelsAccount` (a pin; empty = GenAI picks).
- Speech is indexed and used as whole thoughts, never trimmed (backlog 7.19).

Queue. One job at a time. Before every step (and before each reel's render) it
waits while user work runs: a render or project stage (`runningProjects`), a
render being prepared, an ingest stage, a GenAI run, a clip transcription, a
quick action. Its own render and GenAI run do not count. Each wait is logged
once per reason ("deferred, <reason>") and shown on the job. Children are
niced (`nice -n 15`): the index stage, ffprobe/ffmpeg, the genai CLI, the
render's bakes and melt (`background: true` on the render route).

Per clip (ingest view, "Ready reels" panel): state queued / making / ready /
skipped / failed / cancelled, why it waits, Cancel (kills the child, stops the
genai job or melt, removes this job's edits, excerpts, renders and an empty
project), Skip this clip, Make reels / Regenerate (works with the switch off).
A finished job deletes the clip's earlier reel edits, their renders and any
excerpt nothing uses any more, so a regenerate replaces instead of piling up;
until it finishes the old reels stay.

Where they show: the clip's ingest view (`/ingest/<id>#reels`), linked as
"Ready reels" from the clip page, with Download mp4 and Open in editor per
reel; the queue in Settings > Ready reels. Chosen because the clip is what the
owner just ingested and that view already shows its type and moments; the
reels themselves are saved edits in `<date>-<account>-reels-<clip8>`, already
rendered, so they also appear on the Projects list for that account.

Size guard: past 1 hour or 5 GB the stage logs "large clip" and stays on the
proxy and the 16 kHz wav (it never decodes the master anyway); past 1 hour
the motion pass reads every 2nd keyframe.

## Deliberately not doing

- No music. The beat snapper only runs with a bed, and choosing a track is an
  owner call (open question).
- No reframing beyond the centre crop to 9:16 (no subject tracking).
- No multi-clip rides yet: one clip per run.
- No dense vision index of the whole ride; vision reads only the top
  candidates.
- No change to the general GenAI planner's vision path (it still samples the
  first 40 frames); backlog story added.
- No home-page shelf of ready reels yet (backlog).
- No per-clip account picker in the UI yet: `source.json.account` is read but
  only Settings sets the default.

Related: [[README]], [[backlog]]
