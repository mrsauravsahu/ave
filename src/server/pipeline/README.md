# pipeline

Phase 1 of the homelab pipeline (epic 10 in [docs/backlog.md](../../../docs/backlog.md)): the ave stages as local code. No containers.

```bash
# AVE_MEDIA defaults to the checkout's library/, projects to projects/

bin/fetch-model base.en          # and large-v3, ~3 GB
bin/fetch-model silero-v5.1.2    # VAD model, small; keeps non-speech out
cp /path/to/DJI_*.{MP4,LRF} ../../../library/input/

bin/ave-stage ingest        DJI_20260512221418_0010_D
bin/ave-stage detect-speech DJI_20260512221418_0010_D
bin/ave-stage transcribe    DJI_20260512221418_0010_D
bin/ave-stage reconcile  --once

bin/ave-stage render <project-name>
```

## Run contract

`ave-stage <stage> <arg>` — reads and writes nothing outside `$AVE_MEDIA`, exits non-zero
on failure, idempotent on re-run, logs to stdout. A container entrypoint and a Kubernetes
Job command are this same line, which is why it is fixed before any packaging.

| Var | Default | Notes |
|---|---|---|
| `AVE_MEDIA` | `../../../library` | Becomes `/media` in phases 2 and 3 |
| `AVE_PROJECTS_DIR` | `../../../projects` (`$AVE_MEDIA/projects` when `AVE_MEDIA` is set) | Where `render` finds projects |
| `AVE_MEDIA_INGESTION_DIR` | `$AVE_MEDIA/input` | Where the operator pastes footage. ave stages a pair into `input/` before running `ingest`; the stages themselves only ever read `$AVE_MEDIA`. |
| `AVE_DEVICE` | `metal` on macOS, else `cpu` | `cuda` on the GPU node |
| `AVE_INGEST_LARGE` | `1` unless `AVE_DEVICE=cpu` | Ingest also writes `transcript.large.json` |
| `AVE_ENCODER` | `libx264` | `h264_nvenc` on the GPU node |
| `AVE_FAST_MODEL` | `base.en` | |
| `AVE_LARGE_MODEL` | `large-v3` | |
| `AVE_VAD_MODEL` | `silero-v5.1.2` | Voice-activity detection; whisper decodes speech only |

## Source ids

A source is `staging/<id>/` while it is being ingested, where `<id>` is a UUIDv7 minted
by `ingest` — never the file name. `source.json` in the dir keeps `originalName`,
`sidecarName` and `ingestedAt`. The stages and the API accept either the id or the
original file name, so the drop dir (`DJI_20261009....MP4`) and a URL
(`/api/ingest/sources/<uuid>`) both resolve, but nothing that persists keys off a name.
v7 is time-ordered, so the pool sorts chronologically for free.

**A successful ingest promotes its dir to `sources/<id>/`**, which is where finished clips
live: the same dir-per-clip shape as a pasted-in upload or a quick-action output, so
ingested footage is a clip like any other. `staging/` is therefore staging, not storage —
only in-flight sources are there.

## Originals and failures

A successful ingest keeps its originals: the `.MP4` and the `.LRF` move into the source
dir beside the artifacts, so `input/` is emptied and the full-quality file is one place —
and they travel into the pool with the promotion. An already-ingested source sweeps up
any leftovers on re-run, so the move is idempotent.

A failed ingest has no library dir worth pointing at, so the pair moves to
`quarantine/<file stem>/` instead — one dir per failure, holding the `.MP4`, the `.LRF`
and a `failure.json` with the stage's own error, the exit code and when it happened.
Nothing is deleted. Retrying puts the pair back in `input/` and runs `ingest` again
(`POST /api/ingest/quarantine/:id/retry`), which either ingests it or writes a fresh
failure dir.

## API

The ave server exposes these stages at `/api/ingest` (see `docs/non-functional/maintainability/api.md`), so the
ingestor lives inside the main ave UI. It shells out to `bin/ave-stage` through
`src/server/lib/runner.js`, the only module that spawns anything; it rejects on a non-zero
exit. In phase 2 it becomes `docker run`, in phase 3 a Jobs API call.

## Measured on this Mac (M3 Max, 16 core)

| Source | Work | Time |
|---|---|---|
| 32 s, 138 MB | full ingest | 3.5 s |
| 32 s | `large-v3` transcribe, CPU | 41 s |
| 32 s | melt render, libx264, 2688x1512 | 15-21 s |
| 1910 s, 9.3 GB | full ingest | 2 m 38 s |
| 1910 s | `base.en` within that | ~110 s (~17x realtime) |
| 1910 s | cut 13 segments, 8.9 GB `-c copy` | ~35 s |

The two tested pairs confirm the premise the design rests on: master and `.LRF` durations
match exactly (`31.957333`, `1910.933333`), so proxy timecodes transfer to the master
unchanged. `ingest` asserts this per file and refuses to continue if it ever fails.

Keyframe snapping makes the cut master slightly longer than the sum of its segments
(1775 s of kept 1766 s). Cuts land early, never late, so no kept moment is clipped.

Mean peak level per channel, which is why the waveforms are drawn separately:

| Source | Left | Right |
|---|---|---|
| 32 s | 0.253 | 0.445 |
| 1910 s | 0.369 | 0.361 |

The two files disagree. One shows a strong channel split, the other almost none, so the
voice-vs-exhaust premise in `docs/non-functional/performance/measurements.md` still is not confirmed - and it may
vary by rig or mount rather than being a property of the camera.

This is why `detect-speech` asks the transcriber rather than the meter: it runs the fast
model over each channel separately and compares confident speech, which settles the
question per file instead of assuming a rig. On the 32 s pair it returns `right` - 18.7 s
of speech at p=0.93 on the right, nothing at all on the left - in 4 s.

## Notes

- Models live in `library/models/` (`$AVE_MEDIA/models/`), not `~/.cache`, so nothing about loading them changes
  when the volume becomes a PVC.
- `segments.json` is per source. The old `extract-key-moments.py` wrote a shared
  root file from the first video only and silently dropped the rest of a batch.
- Sources without a `.LRF` sidecar ingest by transcoding the proxy from the master
  (720p, `AVE_ENCODER`). It is the one path that decodes the master, so it is slow -
  prefer the sidecar where the camera writes one.
- Audio is extracted `-vn -ac 1 -ar 16000` for whisper. **Peaks are per channel, taken
  from the stereo source, never from the mono mix** - collapsing them would hide the
  voice-vs-exhaust split the operator is trying to judge.
- Everything except `proxy.mp4` and `master.mp4` re-derives from the library alone, so a
  single artifact can be regenerated without going back to the card: delete it and
  re-run `ingest`.
