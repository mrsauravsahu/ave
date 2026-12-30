# Freely layered overlay videos

## Goal

Replace the fixed 30%-corner PiP preview/render with freely positionable, resizable video layers. Track 0 stays the background/main video. Clips on track > 0 become independent layers the user can move and resize over the output frame. Crop filters still control the source's internal aspect ratio; a new `layout` object controls where and how big the layer appears.

No PiP corner cycling, no fixed PiP size.

## Data model

Add an optional `layout` object to `EditorClip`:

```ts
interface ClipLayout {
  x: number;      // left position, percent of output frame width (0-100)
  y: number;      // top position, percent of output frame height (0-100)
  width: number;  // width, percent of output frame width (0-100)
  height: number; // height, percent of output frame height (0-100)
}
```

Normalize values to 0-100 and clamp. Omit when track === 0.

Defaults for a clip that lands on track > 0 without a layout:
- track 1: right half of frame: `{ x: 50, y: 0, width: 50, height: 100 }`
- track 2: left half of frame: `{ x: 0, y: 0, width: 50, height: 100 }`
- higher tracks: fall back to centered 50% box, then let the user adjust.

## Renderer changes (`server/routes/editor.js`)

Current overlay path builds one playlist per `track` number and one composite transition per track with fixed geometry.

New path:
- Build one playlist per overlay **clip** (with blanks before/after), so each clip has its own multitrack lane.
- For each overlay clip, add a `composite` transition whose `geometry` is the clip's layout converted to the frame.
- Composite transitions stack in track order: main onto background, overlay 0 onto main, overlay 1 onto overlay 0, etc.
- Remove `overlayGeometry` and the fixed 30% 16:9 PiP math.

MLT geometry for a clip layout uses the percentage rect form the MLT composite/affine transitions accept: `x%/y%:w%xh%:100`.

## UI preview changes (`ui/src/routes/project/[name]/editor/+page.svelte`)

- Replace the fixed-corner PiP `<video>` loop with one that renders each track > 0 clip in a `<div>` absolutely positioned by `layout` percentages.
- The video inside the div uses `object-cover` and respects the clip's crop filter via the existing content-box logic.
- When a track > 0 clip is selected, show:
  - a move cursor on the layer;
  - drag-to-move interaction updating `x` and `y`;
  - resize handles on corners/edges updating `width`/`height` (and `x`/`y` for left/top handles).
- Remove `overlayPosition` and the fixed 30%/16:9/corner styling.
- Keep overlay video sync (play/pause/seek) with the main video.

## Clip properties panel

- For track > 0 clips, show numeric inputs for `layout.x`, `layout.y`, `layout.width`, `layout.height`.
- Keep the existing `crop` filter UI so internal aspect ratio can still be changed.

## Normalization / schema

- `services/genai-editor/genai-editor.js`: allow `layout` in schemas and normalize it.
- `server/lib/clip-filters.js`: no change needed for crop; layout lives on the clip.
- `server/routes/editor.js`: validate layout when reading request body for render.

## Tests

- Add tests for layout-to-MLT-rect conversion.
- Update overlay playlist tests if needed.

## Files to touch

- `ui/src/lib/api.ts`
- `ui/src/routes/project/[name]/editor/+page.svelte`
- `server/routes/editor.js`
- `server/routes/editor.test.js`
- `services/genai-editor/genai-editor.js`
- `automated-video-editing/docs/backlog.md` (todo.md was retired into it on 2026-11-14)


Related: [[feature-map]], [[editor]], [[rendering]], [[README]], [[backlog]]
