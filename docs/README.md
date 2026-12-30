---
notion: https://app.notion.com/p/3b68d9b5959f803193e3fd76c1c94a69
---

# ave docs

Automated editing for long D-Log motorcycle footage, self-hosted on your own hardware. Record, drop the SD card on a Pi,
review key moments in a phone browser, render on the PC's GPU.

| Doc | What it answers |
|---|---|
| [architecture.md](non-functional/deployment-and-operations/architecture.md) | Where each stage runs, and why Kubernetes is the queue |
| [measurements.md](non-functional/performance/measurements.md) | The numbers the design rests on. Read before changing it |
| [pipeline.md](non-functional/deployment-and-operations/pipeline.md) | Stages, renderers, templates, artifact layout |
| [api.md](non-functional/maintainability/api.md) | REST routes and the project tasks CLI |
| [DESIGN.md](functional/phone-app-pwa/DESIGN.md) | Phone-first UI: principles, visual language, wireframes |
| [editor.md](functional/timeline-editor/editor.md) | Timeline rules: tracks, gaps, trims, cut all, sync layers, text strip, saving |
| [rendering.md](functional/render-and-export/rendering.md) | What Render renders, quality and Max bakes, LUT roots, text styling, subtitles |
| [genai.md](functional/ai-editing/genai.md) | GenAI editor: intent, storyboard, planning in parts, local model limits, env |
| [dev-notes.md](non-functional/maintainability/dev-notes.md) | Working on ave: servers, staged WIP, testing safely, git traps |
| [backlog.md](backlog.md) | Everything still to do, as numbered epics and stories |

**Status.** The single-machine pipeline works today. The two-node split in
`architecture.md` is designed, not built.

## Layout

Folders follow [feature-map.md](feature-map.md): `functional/` and `non-functional/`, then one
folder per epic that has a doc. This folder is the Obsidian vault
(`docker compose -f ../docker-compose.obsidian.yml up`), so name notes by their file name:
`[[editor]]` keeps working wherever the file moves.

| Folder | Docs |
|---|---|
| `functional/timeline-editor/` | [[editor]], [[clip-filters]] |
| `functional/render-and-export/` | [[rendering]], `mlt/` |
| `functional/ai-editing/` | [[genai]], [[feature-ai-edits]] |
| `functional/phone-app-pwa/` | [[DESIGN]] |
| `non-functional/performance/` | [[measurements]] |
| `non-functional/deployment-and-operations/` | [[architecture]], [[pipeline]] |
| `non-functional/maintainability/` | [[dev-notes]], [[e2e-tests]], [[api]] |
| `plans/` | Per-feature plans, dated or named for the feature |

[backlog.md](backlog.md) and [feature-map.md](feature-map.md) stay at the top: other files and tools link to them by path.

## Also in this folder

| Doc | What it answers |
|---|---|
| [feature-map.md](feature-map.md) | What ave does, as functional / non-functional epics and features. `TODO:` marks open items |
| [feature-ai-edits.md](functional/ai-editing/feature-ai-edits.md) | What the AI agent does for an operator, entry points, and limits |
| [clip-filters.md](functional/timeline-editor/clip-filters.md) | Per-clip `filters` array |
| [e2e-tests.md](non-functional/maintainability/e2e-tests.md) | End-to-end tests with short real video files |
| `plans/` | Per-feature plans: [[deprecate-remotion]], [[freely-layered-overlays]], [[genai-library-sources]], [[merge-ingest-and-clips]], [[multi-track-pip-finish]], [[ready-to-post-reels]], [[2026-10-27-tailscale-youtube-edit]] |
| [[research-mlt-cli-usage]] | MLT XML research notes (`mlt/`, with runnable `examples/`) |

Wikilinks: [[architecture]] [[measurements]] [[pipeline]] [[api]] [[DESIGN]] [[editor]] [[rendering]] [[genai]] [[dev-notes]] [[backlog]] [[feature-map]]
