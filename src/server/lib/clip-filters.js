// Per-clip filters.
//
// A clip carries `filters: [...]` — an ordered list of effects applied to just
// that cut, so they cover exactly the frames that clip contributes and never
// bleed into its neighbours. Anything a clip does not ask for is left to the
// timeline-wide settings.
//
// A filter is `{ type, ...options }`. The vocabulary is deliberately small and
// closed: the renderer has to know how to translate each one into MLT, so an
// unknown type is dropped rather than guessed at.
//
//   { "type": "lut",  "lut": "basics/cinematic.cube", "strength": 70 }
//   { "type": "color", "exposure": 20, "saturation": -10 }  (see grade.js)
//   { "type": "crop", "aspectRatio": "4:3", "stretch": false }
//   { "type": "blur", "strength": 30, "area": 20 }    px at 1080 lines; `area` widens
//                                                     the blur on a tracked object
//   { "type": "outline", "width": 8, "color": "ff3b30" }
//
// Where each one lands in the MLT document:
//   lut  -> a filter on the clip's playlist entry (avfilter.lut3d), so it grades
//           only that cut.
//   blur, outline -> filters on the clip's playlist entry: the whole picture is
//           blurred, or framed along its edges. A clip that shows a tracked object
//           alone (`cutout`) gets both baked into its see-through file instead, so
//           they apply to the object only (lib/cutout.js)
//   crop -> the producer for that clip's source (an avfilter.crop followed by a
//           fit-and-pad into the band), because the band is a single affine on
//           the tractor and cannot vary per clip. A crop *overrides* the project
//           band for that clip rather than stacking on top of it. It has to be
//           avfilter.crop, not MLT's own crop filter: the latter leaves the frame
//           declaring the profile's size, so the tractor affine stretches the
//           crop back out to fill the band and the new ratio never shows. The
//           pad that follows is what pins the new ratio in place.
//
// crop's options:
//   aspectRatio — one of ASPECTS ("9:16", "4:5", "1:1", "4:3", "16:9").
//   stretch     — false (default) centre-crops to the ratio; true squeezes the
//                 whole frame into it. Only false is implemented so far.
//   rect        — a free crop: { x, y, width, height }, fractions (0..1) of the
//                 picture after the source's own crop. When present it is the
//                 box the clip keeps, whatever its shape; the ratio, stretch and
//                 offsets are ignored, and `aspectRatio` only names the nearest
//                 preset. Dragging the handles in the editor writes this.
//   offsetX/Y   — where the crop box sits, -1..1 of the slack the crop leaves on
//                 that axis. 0 (default) is centred, -1 flush left/top, +1 flush
//                 right/bottom. Ignored by a stretch, which keeps every pixel.

import { ASPECTS } from './aspects.js'
import { normalizeSourceCrop } from './source-crop.js'
import { resolveLut } from './luts.js'
import { normalizeColor, normalizeStrength } from './grade.js'

/** A crop offset clamped to -1..1; anything unusable reads as centred. */
const clampOffset = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0
}

const clamp = (v, lo, hi) => (Number(v) > 0 ? Math.min(hi, Math.max(lo, Number(v))) : 0)

/** A clip's blur strength and outline, both px at 1080 lines. */
export function clipEffects(filters) {
  const effects = (Array.isArray(filters) ? filters : []).filter((f) => f?.type === 'blur' || f?.type === 'outline')
  const clean = normalizeFilters(effects)
  const blur = clean.find((f) => f.type === 'blur')
  return { blur: blur?.strength, area: blur?.area, outline: clean.find((f) => f.type === 'outline') }
}

/** The filter types the renderer understands. Anything else is ignored. */
export const FILTER_TYPES = ['lut', 'color', 'crop', 'blur', 'outline', 'transition', 'animation', 'overlay']

/**
 * Clean one filter into its canonical shape, or null if it is unusable.
 * `id` is assigned by the caller; this is about the effect and its options.
 */
export function normalizeFilter(f, i = 0) {
  if (!f || typeof f !== 'object') return null
  const type = typeof f.type === 'string' ? f.type.trim().toLowerCase() : ''
  if (type === 'lut') {
    // Only keep a LUT that actually resolves on disk; a name the model invented
    // must not reach the MLT document.
    const lut = typeof f.lut === 'string' ? f.lut.trim() : ''
    if (!lut || !resolveLut(lut)) return null
    const strength = normalizeStrength(f.strength)
    return { id: `filter-${i}`, type: 'lut', lut, ...(strength < 100 ? { strength } : {}) }
  }
  if (type === 'color') {
    const color = normalizeColor(f)
    return color ? { id: `filter-${i}`, type: 'color', ...color } : null
  }
  if (type === 'blur') {
    const strength = clamp(f.strength, 1, 100)
    const area = clamp(f.area, 1, 100)
    return strength ? { id: `filter-${i}`, type: 'blur', strength, ...(area ? { area } : {}) } : null
  }
  if (type === 'outline') {
    const width = clamp(f.width, 1, 40)
    const color = /^[0-9a-f]{6}$/i.test(f.color) ? f.color.toLowerCase() : 'ff3b30'
    return width ? { id: `filter-${i}`, type: 'outline', width, color } : null
  }
  if (type === 'crop') {
    const aspectRatio = Object.hasOwn(ASPECTS, f.aspectRatio) ? f.aspectRatio : null
    if (!aspectRatio) return null
    // A free crop. Dropped when it is malformed or covers the whole picture, in
    // which case the ratio and offsets above are what the clip asks for.
    const rect = normalizeSourceCrop(f.rect)
    return {
      id: `filter-${i}`,
      type: 'crop',
      aspectRatio,
      ...(rect ? { rect } : {}),
      // Squeeze the frame into the ratio instead of cropping it. Default false:
      // the project band's behaviour, which never distorts the picture.
      stretch: rect ? false : f.stretch === true,
      // Where the crop box sits in the picture, -1..1 of the slack the crop
      // leaves on that axis (0 = centred, the old behaviour).
      offsetX: clampOffset(f.offsetX),
      offsetY: clampOffset(f.offsetY),
    }
  }
  if (type === 'transition' && typeof f.kind === 'string' && f.kind.trim()) {
    return {
      id: `filter-${i}`,
      type: 'transition',
      kind: f.kind.trim(),
      duration: Number(f.duration) || 0.3,
    }
  }
  if (type === 'animation' && typeof f.kind === 'string' && f.kind.trim()) {
    return {
      id: `filter-${i}`,
      type: 'animation',
      kind: f.kind.trim(),
      start: Number(f.start) || 0,
      end: Number(f.end) || 1,
    }
  }
  if (type === 'overlay' && typeof f.source === 'string' && f.source.trim()) {
    const position = ['bottom-right', 'bottom-left', 'top-right', 'top-left'].includes(f.position)
      ? f.position
      : 'bottom-right'
    return {
      id: `filter-${i}`,
      type: 'overlay',
      source: f.source.trim(),
      position,
      size: Math.min(Math.max(Number(f.size) || 0.3, 0.1), 0.8),
      shape: f.shape === 'circle' ? 'circle' : 'rect',
    }
  }
  return null
}

/** Clean a clip's whole filter list. Empty in, empty out. */
export function normalizeFilters(list) {
  const out = []
  for (const f of Array.isArray(list) ? list : []) {
    const clean = normalizeFilter(f, out.length)
    if (clean) out.push(clean)
  }
  return out
}

/** The clip's crop filter, if it has one, else null. */
export function clipFiltersCrop(filters) {
  return (Array.isArray(filters) ? filters : []).find((f) => f?.type === 'crop') ?? null
}

/**
 * LUT, blur and outline filters -> MLT filter elements, for a playlist entry.
 * `px` is the output frame's size against 1080 lines.
 */
export function clipFiltersMlt(filters, { px = 1 } = {}) {
  const lines = []
  for (const f of Array.isArray(filters) ? filters : []) {
    if (f?.type !== 'lut') continue
    // `file` is the cube resolveGrade settled on (lib/grade.js).
    const p = f.file ?? resolveLut(f.lut)
    if (!p) continue
    lines.push(
      `<!-- Clip LUT: ${f.lut} -->`,
      `<filter mlt_service="avfilter.lut3d">`,
      `  <property name="av.file">${p}</property>`,
      `</filter>`,
    )
  }
  const { blur, outline } = clipEffects(filters)
  if (blur)
    lines.push(
      `<filter mlt_service="avfilter.gblur">`,
      `  <property name="av.sigma">${Math.round(blur * px * 100) / 100}</property>`,
      `</filter>`,
    )
  if (outline)
    lines.push(
      `<filter mlt_service="avfilter.drawbox">`,
      `  <property name="av.x">0</property>`,
      `  <property name="av.y">0</property>`,
      `  <property name="av.w">iw</property>`,
      `  <property name="av.h">ih</property>`,
      `  <property name="av.t">${Math.round(outline.width * px)}</property>`,
      `  <property name="av.color">0x${outline.color}</property>`,
      `</filter>`,
    )
  return lines
}
