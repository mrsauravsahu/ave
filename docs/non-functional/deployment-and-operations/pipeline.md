---
notion: https://app.notion.com/p/3b68d9b5959f812eb5d4d1204c41eef1
---

# Pipeline

`src/server` (Express) drives the whole workflow over REST. What takes long runs as a
process of its own: `src/project-tasks` (project setup, subtitles),
`src/server/pipeline` (ingest stages) and melt.

```
raw MP4 (+ LRF) in library/inbox/
  -> select in UI, create project
  -> ffmpeg           extract audio
  -> generate-subtitles.py   Whisper -> word-level JSON + .srt
  -> editor render           ave.json -> config.mlt
  -> melt                    render
```

## Stages

Invoked as `src/project-tasks/bin/project-tasks <task> <project-path> ...`.

| Task | Does |
|---|---|
| `project` | Copy a template into a new project directory |
| `subtitles` | ffmpeg audio extract, then Whisper to `.srt` + JSON |

Platform split: `generate-subtitles.darwin.py` on macOS, `generate-subtitles.py`
elsewhere.

## Renderer

melt (MLT) is the only renderer. `POST /api/projects/:name/editor/render`
builds `config.mlt` from ave.json and runs
`melt config.mlt -consumer avformat:out/render-<id>.mp4` (docs/functional/render-and-export/rendering.md).
The project page's Render goes through the same route. Remotion was retired
(docs/plans/deprecate-remotion.md): no renderer switch, no Studio, no npm install
per project.

Output lands in `projects/<name>/out/render-<id>.mp4`.

## Template

New projects copy `.assets/templates/default`, which is only a README: a
project is its `ave.json` and `public/`. The Remotion templates (default,
advercase, bowlbyone, bowlbyone-capitalized, lexend-giga) and
`melt-bowlbyone-capitalized` (generate-mlt.js over config.json) are gone. Older
projects keep those files on disk; nothing reads them.

## Dependencies

FFmpeg, Python + Whisper, Node.js + npm, `melt` (MLT), Ollama on
port 11434.

## Known bugs

- `ave/lib/pipeline.js:93-99` resolves on non-zero exit, so failures look like successes.
- `project-tasks.js` extracts full-rate stereo instead of 16 kHz mono.
- `generate-subtitles.py:35` requests `compute_type="float16"` — a CUDA assumption.

Related: [[architecture]], [[rendering]], [[api]], [[clip-filters]], [[genai]]
