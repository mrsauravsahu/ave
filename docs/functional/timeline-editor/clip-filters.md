# Per-clip filters

A clip in an edit can carry its own `filters` array. Each filter applies to just
that cut — on its playlist entry in the generated MLT document — so one shot can
be graded or reframed without touching its neighbours.

```json
{
  "id": "clip-3",
  "source": "IMG_6169.mp4",
  "inTime": 12.5,
  "outTime": 15.0,
  "filters": [
    { "type": "lut", "lut": "basics/cinematic.cube" },
    { "type": "crop", "aspectRatio": "4:3", "stretch": false }
  ]
}
```

A filter is `{ "type": ... , ...options }`. The vocabulary is **closed**: the
renderer has to know how to turn each one into MLT, so anything else is dropped
rather than guessed at. The three picture types are below.

## `lut`

The clip's filter in the editor.

| field | required | meaning |
|---|---|---|
| `lut` | yes | A LUT id that resolves under one of the roots in `src/server/lib/luts.js`, e.g. `basics/cinematic.cube`. |
| `strength` | no | 0..100, how much of the LUT is mixed in. Omitted = 100. |

## `color`

The clip's Adjust sliders: `exposure`, `contrast`, `highlights`, `shadows`,
`saturation`, `temperature` (warmth) and `tint`, each -100..100 with 0 (or
absent) untouched.

A clip's `lut` and `color` are rendered as one `avfilter.lut3d` on its playlist
entry (in the bake under Max). A plain full-strength LUT uses its own file;
anything else is computed into a cube in `<project>/.ave/grades/`
(`src/server/lib/grade.js`). Exposure, warmth and tint are applied before the LUT,
the rest after it. The editor preview computes the same cube in the browser
(`src/ui/src/lib/grade.ts`); `grade.test.mjs` holds the two together, so change both
and bump `GRADE_VERSION`.

### A whole layer

`layerGrades` in the edit grades a video layer: `lut` and `color` filters keyed by
zero-based track, e.g. `{ "1": [{ "type": "color", "saturation": -20 }] }` for V2.
**Grade layer** in the layer's panel sets it. `withLayerGrade`
(`src/server/lib/layer-grade.js`, `src/ui/src/lib/layer-grade.ts`) puts it on each
clip of the layer before references are expanded, so a reference shows it too.

- A clip's own `lut` or `color` replaces the layer's whole grade; they never stack.
- So that the grade reaches every clip, Grade layer removes the `lut` and `color` of
  the clips on the layer, and asks first when any has one. Crops and effects stay.
- The grade stays with its layer: it follows a reorder, goes when the layer is
  deleted, and a clip moved to another layer takes that layer's grade.

There is no edit-wide grade: a clip with neither, on a layer with none, renders exactly as its source
looks. An HDR source is converted to BT.709 ahead of a grade, and only then
(docs/functional/render-and-export/rendering.md).

## `crop`

Reframe this clip.

| field | required | meaning |
|---|---|---|
| `aspectRatio` | yes | One of `9:16`, `4:5`, `1:1`, `4:3`, `16:9` (the same set the project band uses). |
| `stretch` | no | `false` (default) crops to the ratio at the band's width, cutting off the overhang. `true` squeezes the whole frame into the ratio, distorting it. |
| `offsetX` | no | Where the crop box sits across the picture, `-1..1` of the slack the crop leaves: `0` (default) centred, `-1` flush left, `+1` flush right. Ignored by a stretch, which keeps every pixel. |
| `offsetY` | no | The same down the picture: `-1` flush to the top, `+1` flush to the bottom. |
| `rect` | no | A free crop: `{ x, y, width, height }`, fractions (0..1) of the picture after the source's own crop. When present it is the box the clip keeps, whatever its shape; `stretch` and the offsets are ignored and `aspectRatio` only names the nearest preset. A rectangle covering the whole picture is dropped. |

A free crop is baked like a ratio crop: `crop` to the rectangle, then `scale` with
`force_original_aspect_ratio=decrease` and `pad` into the band, so a box of any
shape is centred and never stretched. Its bake is cached under a name that carries
the rectangle's pixels (`free_sc…`), and its producer key carries the rectangle, so
two clips with different boxes get different files.

Rendered as a **baked file**, not as MLT filters. The band is a single affine on
the tractor and cannot vary per clip, so a clip's ratio has to be applied before
the band — and ffmpeg is used for it rather than MLT's `avfilter.*`, for the
reason in the next section. Producers are keyed by `(source, ratio, stretch, offset)`, and
each key gets its own file under `<project>/.ave/framed/`, cached until the source
or the filter chain changes. The chain is identified by `FRAMING_VERSION`, which
is in the filename for that reason: bump it whenever `framingFilter`'s output
changes, or the cache keeps serving files made by the old chain.

The chain ffmpeg runs is `crop` (centred, then slid by `offsetX`/`offsetY` over
whatever slack is left, never off the picture) to the ratio, `scale` to the band
with `force_original_aspect_ratio=decrease`, then `pad` to the band's exact size.
The producer then points at that file and carries no framing filter, so the
affine draws it 1:1.

The crop fills the band's **width**. A 4:3 clip in a 9:16 project is a 4:3 picture
spanning the band edge to edge with bars above and below, not a 4:3 picture
shrink-wrapped to its own size in the middle. The one case it cannot fill is a
clip **taller than the band** (a 9:16 clip in a 4:3 project): the picture's
height runs out first, so the width stops short too and the pad centres it on
both axes.

### Why ffmpeg and not `avfilter.crop`

This used to be `avfilter.crop` + `avfilter.pad` lines on the producer. That is
not portable across pixel formats. On a **10-bit BT.2020** source melt refits the
cropped frame to the profile between the filters and squashes it: a 1:1 crop came
out about 58% of the band's width instead of filling it, and `avfilter.pad` then
refused the frame outright —

```
[pad] Padded dimensions cannot be smaller than input dimensions.
[filter avfilter.pad] Cannot configure the filter graph
```

The same MLT document on an 8-bit BT.709 source rendered correctly, which is what
made this hard to see: the failure tracked the footage, not the geometry. Only the
crop box was ever in question, and the box was right. ffmpeg's `crop`/`scale` is
exact for every pixel format, so the framing moved there and the producer plays a
plain band-sized file.

Details worth keeping:

- The crop box is taken at the band's width and grown vertically to hold the
  ratio, which is what trims top and bottom. It is capped at the source: a ratio
  taller than the footage can cover (9:16 from 16:9 wants 3840px of height from
  2160px) shrinks the box instead of running off the edge. `cropBox()` in
  `src/server/routes/editor.js` is the one place this is computed.
- The baked file is always encoded `yuv420p`. The render is 8-bit H.264 anyway, so
  nothing is lost, and copying a 10-bit source's format through (`yuv420p10le`)
  makes x264's `veryfast` profile refuse the file.
- `scale` uses `force_original_aspect_ratio=decrease` so the picture keeps the
  ratio the crop gave it; the `pad` then centres it on the band and supplies the
  bars. The `stretch` variant skips the crop and scales straight to the band, so
  the picture is distorted rather than trimmed.

## Where this lives

| Concern | File |
|---|---|
| The vocabulary, validation, and MLT translation | `src/server/lib/clip-filters.js` |
| `cropBox`, `framingFilter`, `framedSource`, producers, playlist entries | `src/server/routes/editor.js` |
| The band, the ratios, and the 9:16 default | `src/server/lib/aspects.js` |
| The clip type and `ClipFilter` union | `src/ui/src/lib/api.ts` |
| Clip inspector Crop / Transform / Grade buttons and sheets | `src/ui/src/routes/project/[name]/editor/+page.svelte` |
| The vision planner's filter schema and prompt | `src/genai-editor/genai-editor.js` |

The genai service runs standalone with no dependencies, so it keeps its own copy
of the ratio list (`CROP_RATIOS`) rather than importing the server's. Keep the two
in step by hand.

## Applying a setting to the whole layer

**Apply to V1** in the clip sheet copies the open tab's setting (Zoom, Scale,
Rotation, Position, Crop or Effects) to every other clip on the layer
(`src/ui/src/lib/layer-settings.ts`). It is a copy made once: the clips stay separate
and a clip added later does not get it. It asks first when a clip has a value of its
own that would be replaced. Scale keeps each clip's centre and Position keeps its size;
a crop on V2 and up refits each clip's box to its own picture. Speed is left out: it
changes how long clips are, so a layer's clips could run into each other.

## Rotation and placement are not filters

A clip's `rotate` (degrees) and `layout` (percent of the band) sit on the clip
itself, not in `filters`, because they are about where the clip's picture goes
rather than what it looks like.

- `layout` is the rectangle the clip is composited into (`composite`'s geometry).
- `rotate` is `avfilter.rotate` on the clip's playlist entry: it turns the picture
  about the centre of its own frame, keeps the frame's size and fills the corners
  it opens with black. qtblend's `rotation` would be the natural fit, but the Qt
  module renders black on the build this project uses (the same reason
  `mask_apply` is told to composite with `affine`), so the turn is done in the
  picture. The preview rotates the picture inside the clip's box for that reason,
  rather than rotating the box.

## Notes

- Filters are applied in array order.
- The preview keeps the **project** band fixed and frames the clip's picture
  inside it, which is what the render does. So a 4:3 clip in a 9:16 project shows
  as a 4:3 picture spanning the canvas' full width, with bars above and below, on
  screen and in the file. Its geometry is computed the same way `cropBox()`
  computes the crop, and in the same order, so the two cannot drift.
- The preview follows the **clip under the playhead**, not the selection
  (`previewClip` in `src/ui/src/routes/project/[name]/editor/+page.svelte`). The
  preview is showing what the render will put at this instant of the timeline, so
  scrubbing across a cut changes the grade and the framing even with nothing
  selected. Selecting a clip seeks the playhead to its start, so the clip you
  picked is the one the preview shows.
- A project that has never chosen a ratio renders at **9:16**. `readAspect` in
  `src/server/lib/aspects.js` returns `DEFAULT_ASPECT` rather than null, so the band
  and the ratio the editor displays always name the same shape. The old hard-coded
  2:1 fallback band is gone; it was what made a square clip look half-width, since
  a 1:1 box can never fill a 2:1 band.
- Existing projects have no `filters` key on their clips and render exactly as
  before, apart from the band change above.
- Existing projects have no `filters` key on their clips and render exactly as
  before, apart from the band change above.

## Zoom and the content container (not a filter)

An edit's ratio key names two settings: the aspect ratio (the file) and the content
container (the band the video sits in). `4:3-in-9:16` is a 4:3 container in a 9:16
file; a plain `9:16` has the container the same as the file. Containers are always
the frame's full width, so only shapes wider than the frame exist.

A clip's `zoom` is `{ scale, x, y }`: `scale` 1 to 4, `x` and `y` -1..1 of the room
the window has to slide (0 centred, -1 flush left or top). It picks a **window** of
the picture; the box the picture plays in does not change. `pictureWindow` in
`src/server/lib/clip-zoom.js` and `src/ui/src/lib/clip-zoom.ts` is the one calculation, and
`clip-zoom.test.mjs` holds the two together. The window stays inside what the clip's
crop keeps.

- **With a container of its own**, a main-track clip always fills it: the window
  takes the container's shape, so a crop of another shape loses its overhang instead
  of leaving bars. The clip has no Scale or Position tab; a `layout` saved earlier
  is still honoured until it is reset.
- **Without one**, a crop keeps its shape and its bars, and the zoom stays inside
  that shape. A stretched crop cannot be zoomed.
- **A layer** zooms inside its own box.

`mainFraming` and `layerRegion` in `src/server/routes/editor.js` decide this for the
render. A window that fills its box is baked by `coverSource`; a clip with neither
zoom nor a crop in a container takes the framing path above, unchanged.

## Speed (not a filter)

A clip plays faster or slower with its own `speed` field, 0.25 to 4 (omitted = 1).
`inTime` and `outTime` stay seconds of the source, so the clip takes
`(outTime - inTime) / speed` on the timeline. A layer clip's `assembledOutTime` is
written to match. `src/server/lib/clip-speed.js` and `src/ui/src/lib/clip-speed.ts` hold the
arithmetic; use `clipLen` rather than subtracting the two.

Rendered as a baked file: ffmpeg writes just the clip's stretch of its source at the
new speed and the edit's frame rate to `<project>/.ave/speed/` (`setpts` for the
picture, `atempo` for the sound, which keeps its pitch). The rest of the render sees
an ordinary source. References and subtitles follow the clip's speed.

Related: [[rendering]], [[editor]], [[pipeline]]
