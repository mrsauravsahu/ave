# AVE Project Instructions

## API Design

All backend API routes must be REST compliant:
- Use nouns for resource paths (not verbs)
- Use HTTP methods to express actions: GET (read), POST (create), PUT/PATCH (update), DELETE (remove)
- Resource collections use plural nouns (e.g. `/ave-edits`, not `/ave-edit`)
- Nested resources follow the pattern `/:resource/:id/sub-resource`

## MLT Authoring

These constrain the `config.mlt` generator in `routes/editor.js` and the `melt` invocation in `lib/pipeline.js`.

### Element IDs

Prefix each element's `id` with its type name to prevent collisions (e.g. `producer0`, `playlist0`, `tractor0`). Melt segfaults on duplicate IDs across different element types, so the counters must be per-type, never shared.

### Working Directory

`melt` must always run with the project directory as its cwd. `runRender` already spawns with `{ cwd: projDir }` — keep it that way, and never pass absolute output paths that assume otherwise.

### File Paths

All paths written into a `.mlt` file must be relative to the project directory (e.g. `editor-subtitles.srt`, `public/clip.mp4`), not absolute and not relative to the server process.

### Reference Examples

Hand-written MLT examples covering basic clips, cuts, LUT filters, mixed frame rates, SRT subtitles, and custom subtitle fonts live in `docs/functional/render-and-export/mlt/examples/`. Consult them before adding a new filter or producer type to the generator.

### HDR Sources

Sources carrying an explicit HLG/PQ transfer are HDR — Samsung and iPhone clips
usually are. The grade LUTs assume an SDR BT.709 signal, so an HDR clip that
reaches them unconverted renders flat and washed. The producer adds a one-way
conversion first, a LUT computed by `src/server/lib/hlg-lut.js` (written to
the temp dir), detected per source by `getColorRaw`. Keep the
conversion ahead of the grade; it is a colour-space fix, not a look. BT.2020
primaries with an unknown transfer are not enough to assume HLG: Samsung Log
also uses BT.2020 and its `SamsungLog_to_Rec709` LUT handles the input curve.
