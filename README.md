# ave

Automated video editing: turns long footage into short vertical videos. Ingest
the card, transcribe it, cut on the transcript in a phone-first editor, render
with melt. For vlogs, tutorials, talks, travel, rides, or anything else you
record long and publish short.

**ave is self-hosted.** You run the server on your own hardware (a Mac, a Linux box,
a Raspberry Pi) and open it from your own devices; your footage stays there, and
there is no hosted service or account. It has no login: whoever can reach the server
can use it, including its files. Run it on a network you trust, reach it from
elsewhere through a private tunnel such as Tailscale, and never put it on the public
internet.

`src/server/` + `src/ui/` are the Express API and the SvelteKit UI that drives it
over REST.

## Running

Install once, from the repo root:

```bash
npm --prefix src/server ci
npm --prefix src/ui ci
npm --prefix src/genai-editor ci   # only for the AI features
```

Then two processes, two terminals:

```bash
npm --prefix src/server run dev   # API — http://localhost:3000 (node --watch)
cd src/ui && npm run dev                   # UI  — http://localhost:5173
```

Open the **UI** port; Vite proxies `/api` to 3000. Both bind every interface, so
a phone on the same network reaches `http://<lan-ip>:5173`
(`ipconfig getifaddr en0`). For the installable PWA, the server registry and the
rest, see [docs/non-functional/maintainability/dev-notes.md](docs/non-functional/maintainability/dev-notes.md).

The app shows a connect screen until a server answers; enter the server's
address there. It can be an `http://` address, including when the app itself is
served over HTTPS. To have the server serve the app too, run `npm run build:ui`
and open the server's own address.

## Timeline behavior

Clicking a clip in the timeline does not always jump to its start:

- near its start or end (the outer 28 px or 20%, whichever is smaller) the needle
  goes to that edge;
- elsewhere on a clip that is not selected, it is only focused (selected); the
  needle stays;
- elsewhere on a clip that is already focused, the needle goes to the start or
  the end, whichever half was clicked or tapped.

Trimming a clip's edge snaps to the start or end of any other clip on any layer,
and to the needle (8 px).

## AI features (off by default)

The AI features (chats, AI Edit, ready reels, clip categories) are work in progress,
so they are hidden and their routes answer 404. To try them, start the server with
`AVE_AI_FEATURES=1`. Subtitles, ingest and moments do not need it.

The editor's **AI Edit** chat runs `src/genai-editor` per request, so no
second service to start — but it does need a model: Ollama on :11434 by default,
or set `GENAI_BACKEND` / `AVE_GENAI_MODEL`
([docs/functional/ai-editing/genai.md](docs/functional/ai-editing/genai.md#env)). Project chats and agent chat history need Mongo
(`docker compose up -d mongo`).

## LUTs

ave ships no LUT files. Install a pack by cloning it from GitHub into `.assets/luts/`, which
git ignores; its `.cube` files show up in the editor's grade picker, no restart needed:

```bash
# one pack: DJI D-Log M looks and film stocks
# (-c: its submodule has an SSH address, and this fetches it over HTTPS)
git -c url."https://github.com/".insteadOf="git@github.com:" \
  clone --recurse-submodules https://github.com/mrsauravsahu/withsahu-editing.git .assets/luts

# or any other repo with .cube files, as a pack of its own
git clone https://github.com/<owner>/<repo>.git .assets/luts/<repo>
```

Clone the first one before adding packs: it needs `.assets/luts/` to be empty.
`uv run python3 src/server/scripts/generate-basic-luts.py` writes a few everyday grades to
`.assets/luts/basics/`. An edit whose LUT is not installed renders ungraded.

## Python

asdf installs every language tool at the versions in `.tool-versions`, uv among them,
and uv installs the Python packages listed in `pyproject.toml` into `.venv/`:

```bash
asdf plugin add python
asdf plugin add nodejs
asdf plugin add uv
asdf install
uv sync
uv run npm start   # start the server this way, so its python3 and yt-dlp are the ones in .venv
```

Add a package with `uv add <name>`, and commit `pyproject.toml` with `uv.lock`. yt-dlp
breaks when sites change: update it with `uv lock --upgrade-package yt-dlp`.

## Ingest

The ingestion drop dir is `AVE_MEDIA_INGESTION_DIR` (see `example.envrc`).

## Layout

```
src/
  server/         Express API (scripts/: subtitles, LUT generators, start/vision servers)
    pipeline/     Ingest stages (bin/ave-stage), run as local scripts or worker jobs
  genai-editor/   The AI editing agent (CLI, run per request)
  project-tasks/  Creates a project from its template, generates subtitles (CLI)
  ui/             SvelteKit UI; `npm run build:ui` writes build/, which the API serves (gitignored)
.assets/
  templates/      Project template (melt only)
  luts/           LUT packs you install (gitignored)
  fonts/          Fonts you add (gitignored)
projects/       Output projects: public/, out/, logs/
library/        Media root: sources/, staging/, input/, models/, quarantine/, ingestion-drop/
.tests/         Playwright tests; results/ holds the last run's screenshots and traces (gitignored)
.skills/        Agent skills for working with ave
docs/           Obsidian vault: docs by epic, plus the MLT authoring reference and examples
```

## Feature map

[docs/feature-map.md](docs/feature-map.md) is the source of truth for what ave does,
laid out as functional / non-functional > epic > feature. An item marked
`TODO:` is not fully implemented yet. The HTML view is generated and gitignored, so
rebuild it after editing the markdown:

```bash
npm run docs   # builds docs/feature-map.html and opens it
```

## Install on Kubernetes

The server has a Helm chart: see [charts/ave](charts/ave/README.md).

## Docs

Start at [docs/README.md](docs/README.md).

| Doc | What it answers |
|---|---|
| [architecture.md](docs/non-functional/deployment-and-operations/architecture.md) | Where each stage runs; Kubernetes as the job queue |
| [pipeline.md](docs/non-functional/deployment-and-operations/pipeline.md) | Stages, renderers, templates, artifact layout |
| [editor.md](docs/functional/timeline-editor/editor.md) | Timeline rules, transform and crop, fonts, subtitles |
| [rendering.md](docs/functional/render-and-export/rendering.md) | What Render renders: quality, LUTs, HDR, text |
| [api.md](docs/non-functional/maintainability/api.md) | REST routes and the project tasks CLI |
| [dev-notes.md](docs/non-functional/maintainability/dev-notes.md) | Servers, the PWA, testing safely, git traps |
| [backlog.md](docs/backlog.md) | Everything still to do |

## Dependencies

FFmpeg, Python + Whisper, Node.js + npm, `melt` (MLT). Tracking an area also uses
OpenCV's contrib trackers, which `uv sync` installs ([Python](#python)). Tapping or
circling something to track also uses a 48 MB selection model, which the server fetches the first time. The AI features
also need a local model (Ollama on :11434, or MLX on `MLX_BASE_URL`) and MongoDB.

## License

[WTFPL](LICENSE): do what the fuck you want to. Copyright (c) 2026 mrsauravsahu.
