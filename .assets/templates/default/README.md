# Project template: default

What a new project starts from: nothing but this file. A project is its
`ave.json` (settings, edits, renders) and `public/` (sources, subtitles,
music), both created by the server. The editor render builds `config.mlt` from
ave.json and melt renders it (`src/server/routes/editor.js`, `src/server/lib/pipeline.js`).

Remotion templates (package.json, src/, remotion.config.ts) were retired:
see `docs/plans/deprecate-remotion.md`. Older projects may still carry those
files; nothing reads them.
