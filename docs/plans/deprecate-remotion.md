# Deprecate Remotion: melt is the only renderer

Backlog 8.5 ("Retire Remotion"). Owner ask, 2026-12-02: "deprecate remotion
entirely".

## Where Remotion was

- `server/lib/pipeline.js`: `runRender` picked Remotion when a project had no
  `generate-mlt.js` (`remotion render --props <tmp>`); `runStudio`,
  `remotionProps`, `writePropsFile` served Remotion Studio.
- `server/routes/renders.js`: `POST /bootstrap` (npm ci), `POST /render`
  (config task + generate-mlt.js or Remotion), `POST /studio`,
  `PATCH /renderer`; the status said `renderer: "remotion"` when
  `node_modules/` existed, plus `hasNodeModules` and `isMelt`.
- `server/routes/projects.js`: new projects copied `assets/templates/default`
  (a Remotion app: package.json, remotion.config.ts, src/, utils/); "rendered"
  meant Remotion's `out/Video.mp4`.
- `server/lib/constants.js`: `DEFAULT_TEMPLATE = "default"`,
  `AI_TEMPLATE` (imported, unused).
- `ave.csx`: `bootstrap` (npm ci) and `config` (runs generate-mlt.js) tasks.
- `assets/templates/`: five Remotion templates (default, advercase, bowlbyone,
  bowlbyone-capitalized, lexend-giga) and `melt-bowlbyone-capitalized`, whose
  generate-mlt.js reads config.json and is only reached via `POST /render`.
- UI: project settings' Remotion/Melt switch, `renderer` gating Quality and
  the LUT preview, `api.bootstrap/startStudio/render/setRenderer`, dead
  `openStudio`.
- Docs: README, docs/non-functional/deployment-and-operations/pipeline.md, docs/functional/phone-app-pwa/DESIGN.md, fonts/README.md, backlog.

The editor's render (`POST /editor/render`, `runRender(..., {forceMelt})`)
already built `config.mlt` from ave.json; the project page's Melt render calls it.

## What goes

- Remotion rendering, Studio, props, bootstrap (npm ci), the renderer switch
  and its route, `hasNodeModules`/`isMelt`, the config task and `POST /render`.
- The five Remotion templates and `melt-bowlbyone-capitalized` (its
  generate-mlt.js path is replaced by the editor render).
- `api.bootstrap`, `api.startStudio`, `api.render`, `api.setRenderer`.

## What stays

- `runRender` (melt only), `POST /editor/render`, every bake.
- `POST /:name/project` and the `project` task: new projects copy
  `assets/templates/melt` (a README only) and get `public/`.
- The `renderer` field read on old ave.json files is ignored, not rewritten.

## Migration

- Existing projects keep their Remotion files on disk (package.json, src/,
  node_modules/); nothing reads them. Projects whose settings say
  `renderer: "remotion"` render with melt from now on: the project page's
  Render always goes through the editor render, which builds config.mlt from
  ave.json.
- Status: "rendered" means a completed render in ave.json (or an
  `out/render-*.mp4`), not `out/Video.mp4`.

## Risks

- A Remotion project's look (its caption style in src/Root.tsx) is not carried
  over: melt renders the edit's own subtitles and styles.
- Old bookmarks to Remotion Studio stop working (it was already unreachable
  from the UI).
- The owner may want to delete per-project node_modules/ to reclaim disk; left
  for them to decide.

Related: [[README]], [[backlog]]
